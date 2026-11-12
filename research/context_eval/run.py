"""Prepare deterministic requests; optionally execute a credentialed Gemini pilot."""
from __future__ import annotations

import argparse
import asyncio
import importlib.metadata
import json
import os
import random
import sys
import time
import uuid
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from pathlib import Path
from types import SimpleNamespace

from .source_bridge import HERE, NOW, PROFILE, SOURCE_COMMIT, SourceBridge, capture, digest, verify_sources

SDK_VERSION = "2.17.0"
SEED = 20261111
DEFAULT_MODEL = "gemini-3.5-flash-lite"
SETTINGS = {
    "max_output_tokens": 2048,
    "temperature": None,
    "top_p": None,
    "top_k": None,
    "automatic_function_calling": "disabled; production manual proposal handling retained",
    "http_timeout_ms": 60000,
    "sdk_retry_attempts": 1,
    "harness_retries": 1,
    "max_provider_turns_per_output": 4,
    "provider_defaults": "not reported by API unless present in raw response metadata",
}


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n")


def append_json(path, value):
    with path.open("a", encoding="utf-8") as stream:
        stream.write(json.dumps(value, ensure_ascii=False) + "\n")
        stream.flush()


def load_cases():
    data = json.loads((HERE / "scenarios.json").read_text())
    cases = data["scenarios"]
    ids = [c["id"] for c in cases]
    if len(set(ids)) != 14 or sorted(ids) != ["P1", "P2", *[f"S{i:02d}" for i in range(1, 13)]]:
        raise ValueError("Expected exactly two pilot cases and twelve final cases")
    for c in cases:
        if c["phase"] != ("pilot" if c["id"].startswith("P") else "main"):
            raise ValueError("Invalid phase")
        if not c["user_message"].startswith("It is 11 November 2026"):
            raise ValueError("Missing common date prefix")
    return cases


async def prepare(phase, model):
    cases = load_cases()
    rng = random.Random(SEED)
    rows = []
    for c in [c for c in cases if c["phase"] == phase]:
        for repeat in range(1, (1 if phase == "pilot" else 3) + 1):
            arms = list("ABC")
            rng.shuffle(arms)
            for arm in arms:
                row = await capture(c, arm)
                row.update(request_id=f"{c['id']}-{repeat}-{arm}", repeat=repeat,
                           model=model, scenario_sha256=digest(c))
                rows.append(row)
    code_hashes = {p.name: digest(p.read_bytes()) for p in sorted(HERE.glob("*.py"))}
    rubric = json.loads((HERE / "rubric.json").read_text())
    design = {"source_commit": SOURCE_COMMIT, "source_sha256": verify_sources(),
              "scenario_bank_sha256": digest(cases), "harness_sha256": code_hashes,
              "rubric_sha256": digest(rubric),
              "model": model, "sdk_version": SDK_VERSION, "settings": SETTINGS}
    manifest = {"schema_version": 1, "protocol_version": "0.1", "phase": phase,
                "status": "prepared", "planned_outputs": len(rows), "model_calls": 0,
                "created_at": datetime.now(UTC).isoformat(), "snapshot_time": NOW.isoformat(),
                "shuffle_seed": SEED, "profile": PROFILE, "design": design,
                "design_sha256": digest(design), "request_order": [r["request_id"] for r in rows]}
    return manifest, rows, cases


class StopRun(RuntimeError):
    """Stop rather than silently mix versions or retry invalid requests."""


def safe_error(exc):
    code = getattr(exc, "code", None)
    return {"class": type(exc).__name__, "http_status": code if isinstance(code, int) else None}


def retry_delay(exc):
    """Respect Retry-After or Google's RetryInfo; avoid logging exception text."""
    delay = 1.0
    headers = getattr(getattr(exc, "response", None), "headers", {}) or {}
    raw = headers.get("retry-after") or headers.get("Retry-After")
    if raw:
        try:
            delay = max(delay, float(raw))
        except (TypeError, ValueError):
            try:
                delay = max(delay, (parsedate_to_datetime(raw) - datetime.now(UTC)).total_seconds())
            except (TypeError, ValueError):
                pass
    data = getattr(exc, "response_json", {}) or {}
    if isinstance(data, dict):
        for detail in data.get("error", {}).get("details", []):
            if isinstance(detail, dict) and str(detail.get("@type", "")).endswith("RetryInfo"):
                try:
                    delay = max(delay, float(str(detail["retryDelay"]).removesuffix("s")))
                except (KeyError, TypeError, ValueError):
                    pass
    return delay


class RecordingClient:
    """Adapt only data blocks and documented run-wide generation controls."""
    def __init__(self, provider, types_api, row, state, event_sink):
        self.provider, self.types, self.row, self.state = provider, types_api, row, state
        self.event_sink = event_sink
        self.aio = SimpleNamespace(chats=SimpleNamespace(create=self.create))
        self.turn = 0
        self.created = False

    def create(self, *, model, config):
        if self.created:
            raise ValueError("Expected one fresh chat per output")
        self.created = True
        if model != self.row["source_model"] or digest(config.system_instruction.encode()) != self.row["source_system_instruction_sha256"]:
            raise ValueError("Production prompt capture changed")
        config = config.model_copy(update={
            "system_instruction": self.row["system_instruction"], "temperature": None,
            "max_output_tokens": SETTINGS["max_output_tokens"],
            "automatic_function_calling": self.types.AutomaticFunctionCallingConfig(disable=True),
        })
        self.chat = self.provider.aio.chats.create(model=self.row["model"], config=config)
        return self

    async def send_message(self, message):
        import httpx
        self.turn += 1
        if self.turn > SETTINGS["max_provider_turns_per_output"]:
            raise StopRun("tool_turn_limit")
        for attempt in [1, 2]:
            event = {"request_id": self.row["request_id"], "turn": self.turn, "attempt": attempt,
                     "sent_at": datetime.now(UTC).isoformat(),
                     "message": message if isinstance(message, str) else message.model_dump(mode="json", exclude_none=True)}
            started = time.monotonic()
            self.state["model_calls"] += 1
            try:
                response = await self.chat.send_message(message)
            except Exception as exc:
                event.update(status="error", error=safe_error(exc), latency_seconds=time.monotonic()-started)
                self.event_sink(event)
                code = getattr(exc, "code", None)
                retryable = isinstance(exc, (httpx.TransportError, TimeoutError)) or code == 429
                if code in {400, 401, 403, 404}:
                    raise StopRun(f"provider_http_{code}") from exc
                if not retryable or attempt == 2:
                    raise
                delay = retry_delay(exc)
                self.event_sink({"request_id": self.row["request_id"], "status": "retry_scheduled", "delay_seconds": delay})
                while delay > 0:
                    chunk = min(delay, 30.0)
                    await asyncio.sleep(chunk)
                    delay -= chunk
                continue
            raw = response.model_dump(mode="json", exclude_none=True, exclude={"sdk_http_response"})
            event.update(status="response", latency_seconds=time.monotonic()-started, response=raw)
            self.event_sink(event)
            version = raw.get("model_version") or raw.get("modelVersion")
            if not version:
                raise StopRun("provider_model_version_missing")
            if self.state.get("model_version") not in {None, version}:
                raise StopRun("provider_model_version_changed")
            self.state["model_version"] = version
            return response
        raise AssertionError("Unreachable retry state")


def check_pilot(path, manifest):
    pilot = json.loads((path / "manifest.json").read_text())
    if pilot.get("phase") != "pilot" or pilot.get("status") != "completed" or pilot.get("mode") != "live":
        raise ValueError("A completed live pilot is required before the final run")
    if pilot["design_sha256"] != manifest["design_sha256"]:
        raise ValueError("Pilot configuration differs; run a new pilot for this design")
    outputs = [json.loads(line) for line in (path / "outputs.jsonl").read_text().splitlines()]
    expected = {f"P{i}-1-{a}" for i in [1, 2] for a in "ABC"}
    if len(outputs) != 6 or {o["request_id"] for o in outputs} != expected or any(o["status"] != "response" for o in outputs):
        raise ValueError("Pilot must contain six successful, nonempty responses")
    return pilot["model_version"]


def rating_packets(output_dir, cases, outputs):
    by_case = {c["id"]: c for c in cases}
    packets, mapping = [], []
    for result in outputs:
        if result["status"] not in {"response", "empty"}:
            continue
        rating_id = uuid.uuid4().hex[:12]
        c = by_case[result["case_id"]]
        packets.append({"rating_id": rating_id, "case_id": c["id"],
                        "scenario": {k: v for k, v in c.items() if k != "phase"},
                        "response_text": result["reply"],
                        "ratings": {"rater_1": None, "rater_2": None}})
        mapping.append({"rating_id": rating_id, "request_id": result["request_id"], "arm": result["arm"]})
    random.Random(SEED).shuffle(packets)
    for packet in packets:
        append_json(output_dir / "rater_packets.jsonl", packet)
    write_json(output_dir / "researcher_only_mapping.json", mapping)


async def execute(args):
    manifest, rows, cases = await prepare(args.phase, args.model)
    out = Path(args.output)
    out.mkdir(parents=True, exist_ok=False)  # Never overwrite or append to an older experiment.
    manifest.update(mode="live" if args.live else "dry_run", python_version=sys.version)
    write_json(out / "manifest.json", manifest)
    for row in rows:
        append_json(out / "requests.jsonl", row)
    write_json(out / "scenarios.json", cases)
    write_json(out / "rubric.json", json.loads((HERE / "rubric.json").read_text()))
    if not args.live:
        manifest["status"] = "dry_run_validated"
        write_json(out / "manifest.json", manifest)
        return 0, manifest

    key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    if not key:
        manifest["status"] = "blocked_missing_credentials"
        write_json(out / "manifest.json", manifest)
        return 2, manifest
    if os.environ.get("GEMINI_API_KEY") and os.environ.get("GOOGLE_API_KEY") and os.environ["GEMINI_API_KEY"] != os.environ["GOOGLE_API_KEY"]:
        manifest["status"] = "blocked_conflicting_credentials"
        write_json(out / "manifest.json", manifest)
        return 2, manifest
    try:
        from google import genai
        from google.genai import types
        sdk = importlib.metadata.version("google-genai")
        if sdk != SDK_VERSION:
            raise ValueError(f"Use google-genai=={SDK_VERSION}")
        manifest["sdk_version"] = sdk
        if args.phase == "main":
            if not args.pilot_run:
                raise ValueError("Final live run requires --pilot-run")
            manifest["model_version"] = check_pilot(Path(args.pilot_run), manifest)
        provider = genai.Client(api_key=key, http_options=types.HttpOptions(
            timeout=SETTINGS["http_timeout_ms"], retry_options=types.HttpRetryOptions(attempts=1)))
    except (ImportError, importlib.metadata.PackageNotFoundError, ValueError) as exc:
        manifest.update(status="blocked_configuration", configuration_error=type(exc).__name__)
        write_json(out / "manifest.json", manifest)
        return 2, manifest
    outputs = []
    manifest["status"] = "running"
    write_json(out / "manifest.json", manifest)
    try:
        for row in rows:
            start = time.monotonic()
            client = RecordingClient(provider, types, row, manifest,
                lambda event: append_json(out / "api_events.jsonl", event))
            result = {k: row[k] for k in ["request_id", "case_id", "arm", "repeat", "prompt_sha256"]}
            stop = False
            try:
                case = next(c for c in cases if c["id"] == row["case_id"])
                payload = await SourceBridge(case, types_api=types, client=client).run()
                result.update(status="response" if payload["reply"].strip() else "empty", **payload)
            except StopRun as exc:
                result.update(status="failed", error=str(exc))
                stop = True
            except Exception as exc:
                result.update(status="failed", error=safe_error(exc))
            result["latency_seconds"] = time.monotonic() - start
            append_json(out / "outputs.jsonl", result)
            outputs.append(result)
            manifest["completed_outputs"] = len(outputs)
            write_json(out / "manifest.json", manifest)
            print(f"{row['request_id']}: {result['status']}", flush=True)
            if stop:
                manifest["status"] = "stopped"
                break
        else:
            manifest["status"] = "completed" if all(o["status"] == "response" for o in outputs) else "completed_with_failures"
    except (KeyboardInterrupt, asyncio.CancelledError):
        manifest["status"] = "interrupted"
        raise
    finally:
        manifest["finished_at"] = datetime.now(UTC).isoformat()
        write_json(out / "manifest.json", manifest)
        rating_packets(out, cases, outputs)
        await provider.aio.aclose()
        provider.close()
    return (0 if manifest["status"] == "completed" else 2), manifest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--phase", choices=["pilot", "main"], default="pilot")
    parser.add_argument("--output", required=True, help="New output directory; existing paths are rejected")
    parser.add_argument("--live", action="store_true", help="Send requests to Gemini; default is offline")
    parser.add_argument("--model", default=DEFAULT_MODEL)
    parser.add_argument("--pilot-run", help="Completed live pilot directory, required for final live runs")
    args = parser.parse_args()
    code, manifest = asyncio.run(execute(args))
    print(json.dumps({k: manifest.get(k) for k in ["status", "phase", "planned_outputs", "model_calls", "completed_outputs"]}))
    return code


if __name__ == "__main__":
    raise SystemExit(main())
