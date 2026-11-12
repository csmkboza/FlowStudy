"""Execute pinned production prompt functions without importing the application.

Only selected function definitions are compiled. Database, calendar and model
clients are injected. No app startup, dotenv, database engine or real feeds load.
This is prompt replay, not an integration test of SQL queries or ICS ingestion.
"""
from __future__ import annotations

import ast
import asyncio
import hashlib
import json
import logging
from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SOURCE_COMMIT = "b93b4738d76884cf0f4147c367373eb55117af0b"
SOURCE_HASHES = {
    "backend/app/services/ai_service.py": "298267b3ab2cd1f05a82ea661d00ffefb2e99cec8868b040404d0808b783fcee",
    "backend/app/services/telemetry_service.py": "f958b4a361ad2d633f897c90ef3ffb355762f29828c17e30e00d554a2a4fcefe",
    "backend/app/schemas/assignment.py": "7f703b71826f4003af7e72f8e44c64b2b39789601f531c965a9b595d59f92a08",
    "backend/app/schemas/event.py": "1d5140c12bc206d98210d9a365ff53090a5f8d151580312cd30e2aea7f39680f",
}
NOW = datetime(2026, 11, 11, 13, tzinfo=UTC)
PROFILE = {"id": 1, "name": "Student A", "university_name": "Example University"}
MISSING_TELEMETRY = "--- ACADEMIC BEHAVIOR PROFILE ---\nStudy activity information is not available.\n\n"
MISSING_WORKLOAD = "--- ACTIVE WORKLOAD ---\nAssignment information is not available.\n"
MISSING_TIMETABLE = "\n--- WEEKLY TIMETABLE ---\nTimetable information is not available.\n"


def digest(value):
    if not isinstance(value, bytes):
        value = json.dumps(value, sort_keys=True, ensure_ascii=False).encode()
    return hashlib.sha256(value).hexdigest()


def verify_sources(root=ROOT):
    for name, expected in SOURCE_HASHES.items():
        if digest((root / name).read_bytes()) != expected:
            raise ValueError(f"Source changed: {name}; freeze a new protocol before using it")
    return dict(SOURCE_HASHES)


def _selected(source, names, namespace, class_methods=None):
    tree = ast.parse(source)
    selected = []
    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name in names:
            selected.append(node)
        elif isinstance(node, ast.ClassDef) and node.name == "AIService" and class_methods:
            node.body = [n for n in node.body if getattr(n, "name", None) in class_methods]
            selected.append(node)
    code = ast.Module(body=[ast.ImportFrom(module="__future__", names=[ast.alias(name="annotations")], level=0), *selected], type_ignores=[])
    ast.fix_missing_locations(code)
    exec(compile(code, "<pinned-production-functions>", "exec"), namespace)


class CaptureTypes:
    GenerateContentConfig = SimpleNamespace
    Part = SimpleNamespace(from_function_response=lambda **kw: kw)


class CaptureClient:
    def __init__(self):
        self.calls = []
        self.aio = SimpleNamespace(chats=SimpleNamespace(create=self.create))

    def create(self, **kwargs):
        self.settings = kwargs
        return self

    async def send_message(self, message):
        self.calls.append(message)
        # This sentinel captures a request. It is never saved as a model output.
        return SimpleNamespace(text="", function_calls=[])


class SourceBridge:
    def __init__(self, case, root=ROOT, *, types_api=CaptureTypes, client=None):
        verify_sources(root)
        self.case = case
        self.client = client or CaptureClient()
        assignment_ns, event_ns = {}, {}
        for path, ns in [("backend/app/schemas/assignment.py", assignment_ns), ("backend/app/schemas/event.py", event_ns)]:
            exec(compile((root / path).read_text(), path, "exec", dont_inherit=True), ns)
        self.assignments = [assignment_ns["AssignmentResponse"](**{
            "description": "", "module": "Synthetic", "priority": "medium", **a
        }) for a in case["assignments"]]
        self.assignments.sort(key=lambda a: (a.deadline, a.id))
        self.events = [event_ns["CalendarEvent"](**e) for e in case["calendar_events"]]
        self.events = sorted([e for e in self.events if e.start_time >= NOW], key=lambda e: e.start_time)[:10]
        self.telemetry = [SimpleNamespace(user_id=1, event_type=e["event_type"],
            event_data=e["event_data"], timestamp=datetime.fromisoformat(e["timestamp"]))
            for e in case["telemetry"]]
        self.user = SimpleNamespace(**PROFILE)

        def recent(user_id, _db, days):
            return [e for e in self.telemetry if e.user_id == user_id and e.timestamp >= NOW - timedelta(days=days)]

        async def assignments(_user, _db):
            return self.assignments

        async def timetable(_user, _db):
            return self.events

        ns = {"__name__": "flowstudy_evaluation_source", "_recent_events": recent,
              "types": types_api, "logger": logging.getLogger(__name__),
              "fetch_canvas_assignments": assignments, "fetch_calendar_events": timetable,
              "get_genai_client": lambda: self.client}
        _selected((root / "backend/app/services/telemetry_service.py").read_text(),
                  {"_safe_label", "_safe_integer", "build_telemetry_insights"}, ns)
        _selected((root / "backend/app/services/ai_service.py").read_text(),
                  {"update_kanban_status"}, ns,
                  {"_get_telemetry_insights", "get_dashboard_context", "generate_chat_response"})
        self.namespace = ns
        self.service = ns["AIService"]

    async def run(self):
        return await self.service.generate_chat_response(self.user, None, self.case["user_message"])

    async def context(self):
        return await self.service.get_dashboard_context(self.user, None)


def ablate(context, arm):
    if arm not in {"A", "B", "C"}:
        raise ValueError("Unknown context arm")
    if arm == "C":
        return context
    prefix, data = context.split("\n\n", 1)
    _, academic = data.split("--- ACTIVE WORKLOAD ---\n", 1)
    workload, timetable = academic.split("\n--- WEEKLY TIMETABLE ---\n", 1)
    if arm == "B":
        return prefix + "\n\n" + MISSING_TELEMETRY + "--- ACTIVE WORKLOAD ---\n" + workload + "\n--- WEEKLY TIMETABLE ---\n" + timetable
    return prefix + "\n\n" + MISSING_TELEMETRY + MISSING_WORKLOAD + MISSING_TIMETABLE


async def capture(case, arm):
    bridge = SourceBridge(case)
    full = await bridge.context()
    await bridge.run()
    original = bridge.client.settings["config"].system_instruction
    if original.count(full) != 1:
        raise ValueError("Expected exactly one production context block")
    prompt = original.replace(full, ablate(full, arm), 1)
    tool = bridge.namespace["update_kanban_status"]
    return {
        "case_id": case["id"], "arm": arm,
        "system_instruction": prompt, "user_message": case["user_message"],
        "source_model": bridge.client.settings["model"],
        "source_temperature": bridge.client.settings["config"].temperature,
        "tool_name": tool.__name__, "tool_docstring": tool.__doc__,
        "prompt_sha256": digest(prompt.encode()),
        "source_system_instruction_sha256": digest(original.encode()),
        "source_context_sha256": digest(full.encode()),
        "coaching_template_sha256": digest(original.replace(full, "<CONTEXT>").encode()),
    }


def capture_sync(case, arm):
    return asyncio.run(capture(case, arm))
