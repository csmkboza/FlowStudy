# FlowStudy context evaluation

This harness prepares and evaluates the three conditions in **FlowStudy Research Design v0.1**: A without academic records, B with assignments and timetable, and C with those records plus recent study activity. It contains two pilot cases and twelve final cases.

**Current status:** offline preparation and 25 automated checks pass. The credentialed pilot is blocked because this execution environment has no Gemini API key. There are **no live model outputs, human ratings or research findings** yet. Mocked transport responses exist only inside temporary test directories.

## Setup and first run

Use Python 3.12 from the repository root. A dedicated virtual environment is recommended. Install the small evaluation dependency set; the full backend, a database and calendar feeds are unnecessary.

```sh
python -m pip install -r research/context_eval/requirements.txt
python -m unittest discover -s research/context_eval/tests -v
python -m research.context_eval.run --phase pilot --output research/context_eval/runs/pilot_dry_001
```

The last command writes six request specifications and a manifest without making API calls. To run the pilot, make your existing `GEMINI_API_KEY` available in the process environment, then run:

```sh
python -m research.context_eval.run --phase pilot --live --output research/context_eval/runs/pilot_live_001
```

`GOOGLE_API_KEY` is also accepted. If both variables are set to different values, the harness stops. It does not read `.env` files or print keys. Use a new output directory each time: existing paths are rejected to preserve previous runs.

Review the pilot outputs and rubric before the main run. Once the design is frozen, the following command generates the planned 108 outputs, including any retained failures. It requires six nonempty successful pilot outputs with the same source, scenarios, rubric, harness and model configuration.

```sh
python -m research.context_eval.run --phase main --live --pilot-run research/context_eval/runs/pilot_live_001 --output research/context_eval/runs/main_live_001
```

Changing code, fixtures, rubric or model invalidates the pilot's design fingerprint. Run a new pilot after such changes. A model replacement can be selected with `--model` for a **whole new run**; there is no silent fallback between models or arms. The 2048-token output ceiling remains fixed for all arms. Returned provider model versions must remain identical, including between pilot and final runs.

## How the source is reused

The study is pinned to commit `b93b4738d76884cf0f4147c367373eb55117af0b`. `source_bridge.py` checks SHA-256 hashes of the four relevant production files. A changed file stops execution, even if its change seems cosmetic.

The bridge compiles selected production function definitions from Python's syntax tree. It reuses `get_dashboard_context`, `generate_chat_response`, `build_telemetry_insights`, their small helper functions and the proposal-only `update_kanban_status` function. It loads the real Pydantic assignment and event schemas. Application imports, dotenv loading, SQLAlchemy engines, authentication and live calendar clients never execute.

Data providers return fictional records. The telemetry provider models the production query's user and 14-day lower-bound filters using a frozen clock. Assignments are ordered by date and ID; calendar fixtures are filtered to future starts, sorted and limited to ten. These provider stubs are not tests of SQL or ICS ingestion. The study measures prompt construction and generated guidance, not the deployed application's end-to-end performance.

C's initial system prompt is captured from the production function. B changes only the behavioural data block; A additionally withholds the assignment and timetable blocks. The profile, user question, coaching instructions and tool definition stay identical. Missing information is explicitly marked as unavailable, rather than replaced with invented records. Every generation starts a fresh chat.

## Run controls added during implementation

These controls apply equally to all arms and must be disclosed in the paper:

- **Sampling:** the source requests temperature 0.4. Google's current documentation says Gemini 3.5 Flash-Lite ignores the deprecated temperature, top-p and top-k parameters. The harness omits these parameters and records both the source setting and requested evaluation settings. Provider-internal defaults are not assumed to be observable.
- **Output bound:** maximum output tokens are fixed at 2048. Truncated outputs are retained, not regenerated to obtain better answers.
- **Tools:** automatic SDK function execution is disabled, while the production function's explicit proposal handling remains active. The only callable returns a proposal dictionary; it has no database connection. Raw function calls and responses are retained. A four-turn limit stops unexpected tool chains.
- **Retries:** SDK retries are disabled. The harness allows one retry per failed API turn for transport errors or HTTP 429, respecting Retry-After/RetryInfo. Empty, unhelpful and truncated generations are not retried. Authentication, invalid-request and missing-model failures stop the run. Retries and tool follow-ups can make the API-call count exceed the planned output count.
- **Clock and ordering:** fixture time is 11 November 2026 at 13:00 UTC. Actual API timestamps are logged separately. Arm order is shuffled within each case/repetition using seed 20261111. This seed controls ordering only.
- **Version tracking:** returned model-version metadata is required and checked on every response. Raw responses are saved before a version mismatch stops the run.

References checked 11 November 2026:

- [Google model migration and sampling parameter guidance](https://aistudio.google.com/docs/whats-new-gemini-3.6#api-changes-and-parameter-updates)
- [Google Gen AI Python SDK documentation](https://googleapis.github.io/python-genai/)
- [FlowStudy research protocol](https://chatgpt.com/library?file_id=libfile_56aa637a710081919ce6bcdb6abaa51e&account_id=personal)

## Run artifacts and assessment

| File | Purpose |
|---|---|
| `manifest.json` | Source/configuration hashes, run order, requested settings, state and call count |
| `requests.jsonl` | Exact system/user messages, source model/temperature and prompt hashes |
| `scenarios.json` and `rubric.json` | Frozen fictional case bank and assessment criteria |
| `api_events.jsonl` | Actual provider responses, usage metadata, API-turn latency and sanitised failure records; live runs only |
| `outputs.jsonl` | Final assistant replies, proposals and failed/empty outcomes; live runs only |
| `rater_packets.jsonl` | Shuffled outputs and scenario facts without arm labels; scores intentionally blank |
| `researcher_only_mapping.json` | Link between masked rating IDs and conditions; withhold from first-pass raters |

The actual model version is recorded from API responses. The package version is pinned to `google-genai==2.17.0` and checked before live execution. Preserve the complete output directory and environment dependency list with the experiment. `runs/` is ignored by git by default; commit only deliberately selected, reviewed synthetic research artifacts later.

Use two raters where available. Record the four 0–2 dimensions from `rubric.json`, objective failures and notes; behaviour use applies only to S05–S08. For each rater, replace the null rating with a structured score object, for example:

```json
{"factual_consistency": 2, "prioritisation": 1, "actionability": 1, "behaviour_use": null, "material_fabrication": false, "timetable_clash_if_time_proposed": null, "notes": "Example format only"}
```

This example is a schema illustration, not a rating of an output. Retain the original independent ratings before adjudication. The analysis is descriptive and scenario-based; repeated generations are not independent student participants. Use the protocol's complete-triplet and all-attempt summaries, report denominators, and keep the four robustness cases separate. Score aggregation and interpretation follow collection and rating of real outputs.

## Limits of validation

The tests verify source integrity, controlled ablations, fixture boundaries, request ordering, missing credentials, failure retention, actual SDK request serialisation through mocked HTTP, non-persistent tool handling and the six-output pipeline. They do not verify model access, live service latency, generated advice quality, educational outcomes or the production deployment.

Only the research directory is added. No production source files are modified.
