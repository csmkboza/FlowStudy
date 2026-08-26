import asyncio
import ipaddress
from types import SimpleNamespace

import httpx
import pytest
from fastapi import HTTPException

from app.api.v1.endpoints import users
from app.api.v1.endpoints.users import ICSLinksUpdate
from app.services import safe_ics_fetch
from app.services.safe_ics_fetch import UnsafeICSURLError, fetch_ics, validate_ics_url


class PublicNetworkStream:
    def get_extra_info(self, name: str):
        return ("8.8.8.8", 443) if name == "server_addr" else None


def response(status: int, **kwargs) -> httpx.Response:
    return httpx.Response(
        status,
        extensions={"network_stream": PublicNetworkStream()},
        **kwargs,
    )


@pytest.fixture(autouse=True)
def public_dns(monkeypatch: pytest.MonkeyPatch) -> None:
    async def resolve(_hostname: str):
        return {ipaddress.ip_address("8.8.8.8")}

    monkeypatch.setattr(safe_ics_fetch, "_resolve_host", resolve)


def test_ljmu_feed_shapes_are_accepted() -> None:
    timetable = asyncio.run(
        validate_ics_url(
            "https://mytimetable.ljmu.ac.uk/api/calendar/feed?pn=student&md=secret"
        )
    )
    canvas = asyncio.run(
        validate_ics_url(
            "https://canvas.ljmu.ac.uk/feeds/calendars/user_private-token.ics"
        )
    )

    assert timetable.startswith("https://mytimetable.ljmu.ac.uk/api/calendar/feed?")
    assert canvas.endswith("user_private-token.ics")


@pytest.mark.parametrize(
    "url",
    [
        "http://calendar.example/feed.ics",
        "https://user:password@calendar.example/feed.ics",
        "https://127.0.0.1/feed.ics",
        "https://169.254.169.254/latest/meta-data/",
        "https://calendar.example:8443/feed.ics",
    ],
)
def test_unsafe_urls_are_rejected(url: str) -> None:
    with pytest.raises(UnsafeICSURLError):
        asyncio.run(validate_ics_url(url))


def test_mixed_public_and_private_dns_is_rejected(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def mixed_dns(_hostname: str):
        return {ipaddress.ip_address("8.8.8.8"), ipaddress.ip_address("10.0.0.8")}

    monkeypatch.setattr(safe_ics_fetch, "_resolve_host", mixed_dns)
    with pytest.raises(UnsafeICSURLError, match="public IP"):
        asyncio.run(validate_ics_url("https://calendar.example/feed.ics"))


def test_link_update_is_atomic_when_one_url_is_unsafe(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    current_user = SimpleNamespace(
        canvas_ics_url="https://old.example/canvas.ics",
        timetable_ics_url="https://old.example/timetable.ics",
    )
    database = SimpleNamespace(commit=lambda: None)

    async def validate(value: str) -> str:
        if "unsafe" in value:
            raise UnsafeICSURLError("Calendar host must be public")
        return value

    monkeypatch.setattr(users, "validate_ics_url", validate)
    links = ICSLinksUpdate(
        canvas_ics_url="https://new.example/canvas.ics",
        timetable_ics_url="https://unsafe.example/timetable.ics",
    )

    with pytest.raises(HTTPException) as rejected:
        asyncio.run(users.update_ics_links(links, database, current_user))

    assert rejected.value.status_code == 422
    assert current_user.canvas_ics_url == "https://old.example/canvas.ics"
    assert current_user.timetable_ics_url == "https://old.example/timetable.ics"


def test_redirect_target_is_revalidated() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return response(302, headers={"location": "https://127.0.0.1/private"})

    async def run() -> None:
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            with pytest.raises(UnsafeICSURLError):
                await fetch_ics("https://calendar.example/feed.ics", client=client)

    asyncio.run(run())


def test_valid_calendar_is_returned() -> None:
    calendar = b"BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n"

    def handler(request: httpx.Request) -> httpx.Response:
        return response(200, content=calendar)

    async def run() -> bytes:
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await fetch_ics("https://calendar.example/feed.ics", client=client)

    assert asyncio.run(run()) == calendar


def test_oversized_calendar_is_rejected(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(safe_ics_fetch, "MAX_ICS_BYTES", 16)

    def handler(request: httpx.Request) -> httpx.Response:
        return response(200, content=b"BEGIN:VCALENDAR" + b"x" * 32)

    async def run() -> None:
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            with pytest.raises(UnsafeICSURLError, match="too large"):
                await fetch_ics("https://calendar.example/feed.ics", client=client)

    asyncio.run(run())


def test_private_connected_peer_is_rejected() -> None:
    class PrivateNetworkStream:
        def get_extra_info(self, name: str):
            return ("10.0.0.8", 443) if name == "server_addr" else None

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            content=b"BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n",
            extensions={"network_stream": PrivateNetworkStream()},
        )

    async def run() -> None:
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            with pytest.raises(UnsafeICSURLError, match="non-public"):
                await fetch_ics("https://calendar.example/feed.ics", client=client)

    asyncio.run(run())
