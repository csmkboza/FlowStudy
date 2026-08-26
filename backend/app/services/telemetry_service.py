from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from app.models.telemetry import TelemetryEvent
from app.schemas.dashboard import HealthStats


def _safe_label(data: dict, *keys: str) -> str | None:
    for key in keys:
        value = data.get(key)
        if not isinstance(value, str):
            continue
        normalized = " ".join(value.split()).strip()
        if normalized:
            return normalized[:120]
    return None


def _safe_integer(value: object, *, minimum: int, maximum: int) -> int | None:
    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    result = int(value)
    if result < minimum or result > maximum:
        return None
    return result


def _recent_events(user_id: int, db: Session, days: int) -> list[TelemetryEvent]:
    cutoff = datetime.now(UTC) - timedelta(days=days)
    return (
        db.query(TelemetryEvent)
        .filter(
            TelemetryEvent.user_id == user_id,
            TelemetryEvent.timestamp >= cutoff,
        )
        .all()
    )


def calculate_user_health_stats(user_id: int, db: Session) -> HealthStats:
    events_14 = _recent_events(user_id, db, 14)

    completed_sessions = 0
    aborted_sessions = 0
    failed_topics: dict[str, int] = {}
    completion_days: list[int] = []

    for event in events_14:
        data = event.event_data or {}
        if event.event_type == "session_completed":
            completed_sessions += 1
        elif event.event_type == "session_aborted":
            aborted_sessions += 1
        elif event.event_type == "question_answered" and data.get("is_correct") is False:
            topic = _safe_label(data, "concept", "topic", "module")
            if topic:
                failed_topics[topic] = failed_topics.get(topic, 0) + 1
        elif event.event_type == "task_completed":
            days = _safe_integer(
                data.get("days_until_deadline"),
                minimum=-365,
                maximum=365,
            )
            if days is not None:
                completion_days.append(days)

    total_sessions = completed_sessions + aborted_sessions
    stamina_rate = (
        int((completed_sessions / total_sessions) * 100)
        if total_sessions > 0
        else 0
    )
    top_failed = sorted(failed_topics.items(), key=lambda x: x[1], reverse=True)[:3]
    weak_topics_list = [topic for topic, _ in top_failed]

    if completion_days:
        avg_days = sum(completion_days) / len(completion_days)
        if avg_days > 1:
            velocity_str = f"Ahead (~{avg_days:.1f}d early)"
        elif avg_days >= 0:
            velocity_str = "On-time"
        else:
            velocity_str = "Late"
    else:
        velocity_str = "Analyzing..."

    meaningful_events = (
        db.query(TelemetryEvent)
        .filter(
            TelemetryEvent.user_id == user_id,
            TelemetryEvent.timestamp >= datetime.now(UTC) - timedelta(days=30),
            TelemetryEvent.event_type.in_(
                ["session_completed", "challenge_completed", "task_completed"]
            ),
        )
        .all()
    )

    active_dates = {event.timestamp.date() for event in meaningful_events}
    today = datetime.now(UTC).date()

    last_7_days = [today - timedelta(days=i) for i in range(7)]
    active_days_this_week = sum(1 for d in last_7_days if d in active_dates)

    current_streak = 0
    check_date = today

    if today not in active_dates and (today - timedelta(days=1)) in active_dates:
        check_date = today - timedelta(days=1)

    while check_date in active_dates:
        current_streak += 1
        check_date -= timedelta(days=1)

    return HealthStats(
        focus_stamina=stamina_rate,
        weak_topics=weak_topics_list,
        task_velocity=velocity_str,
        current_streak=current_streak,
        active_days_this_week=active_days_this_week,
    )


def build_telemetry_insights(user_id: int, db: Session) -> str:
    events = _recent_events(user_id, db, 14)
    if not events:
        return "--- ACADEMIC BEHAVIOR PROFILE ---\nNo telemetry data available yet."

    completed_sessions = 0
    aborted_sessions = 0
    failed_topics: dict[str, int] = {}
    completion_days: list[int] = []

    for event in events:
        data = event.event_data or {}
        if event.event_type == "session_completed":
            completed_sessions += 1
        elif event.event_type == "session_aborted":
            aborted_sessions += 1
        elif event.event_type == "question_answered" and data.get("is_correct") is False:
            topic = _safe_label(data, "concept", "topic", "module") or "Unknown"
            failed_topics[topic] = failed_topics.get(topic, 0) + 1
        elif event.event_type == "task_completed":
            days = _safe_integer(
                data.get("days_until_deadline"),
                minimum=-365,
                maximum=365,
            )
            if days is not None:
                completion_days.append(days)

    insights = "--- ACADEMIC BEHAVIOR PROFILE (Last 14 Days) ---\n"
    total_sessions = completed_sessions + aborted_sessions
    if total_sessions > 0:
        completion_rate = int((completed_sessions / total_sessions) * 100)
        insights += (
            f"- Focus Stamina: {completion_rate}% session completion rate "
            f"({completed_sessions}/{total_sessions} focus blocks finished without "
            "breaking).\n"
        )
    else:
        insights += "- Focus Stamina: No focus blocks recorded recently.\n"

    if failed_topics:
        top_failed = sorted(
            failed_topics.items(),
            key=lambda item: item[1],
            reverse=True,
        )[:3]
        gap_text = ", ".join(
            f"'{topic}' ({count} mistakes)" for topic, count in top_failed
        )
        insights += (
            f"- Knowledge Gaps: Frequently struggles with {gap_text} in the "
            "Challenge Arena.\n"
        )
    else:
        insights += "- Knowledge Gaps: Insufficient challenge data.\n"

    if completion_days:
        average_days = sum(completion_days) / len(completion_days)
        if average_days > 1:
            velocity = (
                "Highly Proactive "
                f"(completes tasks ~{average_days:.1f} days early)."
            )
        elif average_days >= 0:
            velocity = "On-Time (completes tasks by the deadline)."
        else:
            velocity = "Last-Minute / Overdue (finishes tasks after deadlines)."
        insights += f"- Workload Velocity: {velocity}\n"
    else:
        insights += "- Workload Velocity: No completed assignments tracked yet.\n"

    return insights


def get_user_weak_topics(
    user_id: int,
    module_name: str,
    db: Session,
    limit: int = 3,
) -> list[str]:
    events = (
        db.query(TelemetryEvent)
        .filter(
            TelemetryEvent.user_id == user_id,
            TelemetryEvent.event_type == "question_answered",
            TelemetryEvent.timestamp >= datetime.now(UTC) - timedelta(days=30),
        )
        .all()
    )

    failed_counts: dict[str, int] = {}
    normalized_module = " ".join(module_name.split()).lower()[:120]
    for event in events:
        data = event.event_data or {}
        event_module = _safe_label(data, "module")
        if (
            event_module is None
            or event_module.lower() != normalized_module
            or data.get("is_correct") is not False
        ):
            continue
        topic = _safe_label(data, "concept", "topic")
        if topic:
            failed_counts[topic] = failed_counts.get(topic, 0) + 1

    sorted_weaknesses = sorted(
        failed_counts.items(),
        key=lambda item: item[1],
        reverse=True,
    )
    return [topic for topic, _ in sorted_weaknesses[:limit]]
