import asyncio
import ipaddress
import logging
import socket
from collections.abc import AsyncIterator
from urllib.parse import urljoin, urlsplit, urlunsplit

import httpx

# Feed URLs are bearer credentials. HTTPX's INFO log includes the complete URL.
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)

MAX_ICS_BYTES = 2 * 1024 * 1024
MAX_REDIRECTS = 3
REQUEST_TIMEOUT = httpx.Timeout(15.0, connect=5.0)


class UnsafeICSURLError(ValueError):
    """Raised when a calendar URL could reach a non-public network resource."""


async def _resolve_host(hostname: str) -> set[ipaddress.IPv4Address | ipaddress.IPv6Address]:
    loop = asyncio.get_running_loop()
    try:
        records = await loop.getaddrinfo(
            hostname,
            443,
            family=socket.AF_UNSPEC,
            type=socket.SOCK_STREAM,
        )
    except socket.gaierror as exc:
        raise UnsafeICSURLError("Calendar host could not be resolved") from exc

    return {ipaddress.ip_address(record[4][0]) for record in records}


async def validate_ics_url(url: str) -> str:
    """Normalize an HTTPS calendar URL and reject private-network destinations."""
    if len(url) > 2048:
        raise UnsafeICSURLError("Calendar URL is too long")

    candidate = url.strip()
    if candidate.lower().startswith("webcal://"):
        candidate = f"https://{candidate[len('webcal://') :]}"
    parsed = urlsplit(candidate)
    if parsed.scheme.lower() != "https":
        raise UnsafeICSURLError("Calendar URL must use HTTPS")
    if not parsed.hostname or parsed.username is not None or parsed.password is not None:
        raise UnsafeICSURLError("Calendar URL has an invalid host")
    try:
        port = parsed.port
    except ValueError as exc:
        raise UnsafeICSURLError("Calendar URL has an invalid port") from exc
    if port not in (None, 443):
        raise UnsafeICSURLError("Calendar URL must use the standard HTTPS port")

    hostname = parsed.hostname.rstrip(".").lower()
    if hostname == "localhost":
        raise UnsafeICSURLError("Calendar host must be public")

    try:
        literal_ip = ipaddress.ip_address(hostname)
        addresses = {literal_ip}
    except ValueError:
        addresses = await _resolve_host(hostname)

    if not addresses or any(not address.is_global for address in addresses):
        raise UnsafeICSURLError("Calendar host must resolve only to public IP addresses")

    netloc = hostname if port is None else f"{hostname}:{port}"
    if parsed.fragment:
        raise UnsafeICSURLError("Calendar URL must not contain a fragment")
    return urlunsplit(("https", netloc, parsed.path or "/", parsed.query, ""))


def _require_public_peer(response: httpx.Response) -> None:
    stream = response.extensions.get("network_stream")
    server_address = (
        stream.get_extra_info("server_addr")
        if stream is not None and hasattr(stream, "get_extra_info")
        else None
    )
    if not server_address:
        raise UnsafeICSURLError("Calendar connection could not be verified")
    raw_address = server_address[0] if isinstance(server_address, tuple) else server_address
    try:
        peer = ipaddress.ip_address(str(raw_address).split("%", 1)[0])
    except ValueError as exc:
        raise UnsafeICSURLError("Calendar connection could not be verified") from exc
    if not peer.is_global:
        raise UnsafeICSURLError("Calendar connection reached a non-public address")


async def _bounded_body(response: httpx.Response) -> bytes:
    content_length = response.headers.get("content-length")
    if content_length:
        try:
            if int(content_length) > MAX_ICS_BYTES:
                raise UnsafeICSURLError("Calendar feed is too large")
        except ValueError:
            pass

    body = bytearray()
    iterator: AsyncIterator[bytes] = response.aiter_bytes()
    async for chunk in iterator:
        body.extend(chunk)
        if len(body) > MAX_ICS_BYTES:
            raise UnsafeICSURLError("Calendar feed is too large")
    return bytes(body)


async def fetch_ics(url: str, *, client: httpx.AsyncClient | None = None) -> bytes:
    """Fetch a small public ICS feed, revalidating every redirect target."""
    owns_client = client is None
    if client is None:
        client = httpx.AsyncClient(
            timeout=REQUEST_TIMEOUT,
            follow_redirects=False,
            trust_env=False,
        )

    current_url = url
    try:
        for redirect_count in range(MAX_REDIRECTS + 1):
            current_url = await validate_ics_url(current_url)
            async with client.stream(
                "GET",
                current_url,
                headers={"Accept": "text/calendar, text/plain;q=0.9"},
            ) as response:
                _require_public_peer(response)
                if response.is_redirect:
                    location = response.headers.get("location")
                    if not location or redirect_count == MAX_REDIRECTS:
                        raise UnsafeICSURLError("Calendar feed redirected too many times")
                    current_url = urljoin(current_url, location)
                    continue

                response.raise_for_status()
                body = await _bounded_body(response)

            if b"BEGIN:VCALENDAR" not in body[:4096].upper():
                raise UnsafeICSURLError("URL did not return an ICS calendar")
            return body
    except UnsafeICSURLError:
        raise
    except httpx.TimeoutException:
        raise UnsafeICSURLError("Calendar feed request timed out") from None
    except httpx.HTTPError:
        # HTTPX exception strings include the token-bearing request URL.
        raise UnsafeICSURLError("Calendar feed request failed") from None
    finally:
        if owns_client:
            await client.aclose()

    raise UnsafeICSURLError("Calendar feed could not be fetched")
