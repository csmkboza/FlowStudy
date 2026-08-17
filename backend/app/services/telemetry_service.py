from datetime import datetime, timedelta, timezone
from typing import Dict
from sqlalchemy.orm import Session
from app.models.telemetry import TelemetryEvent
from app.schemas.dashboard import HealthStats

def calculate_user_health_stats(user_id: int, db: Session) -> HealthStats:
    cutoff_14 = datetime.now(timezone.utc) - timedelta(days=14)
    events_14 = db.query(TelemetryEvent).filter(
        TelemetryEvent.user_id == user_id,
        TelemetryEvent.timestamp >= cutoff_14
    ).all()

    completed_sessions = 0
    aborted_sessions = 0
    failed_topics: Dict[str, int] = {}
    completion_days = []

    for event in events_14:
        data = event.event_data or {}
        if event.event_type == "session_completed":
            completed_sessions += 1
        elif event.event_type == "session_aborted":
            aborted_sessions += 1
        elif event.event_type == "question_answered":
            if not data.get("is_correct", True):
                topic = data.get("concept") or data.get("topic") or data.get("module")
                if topic:
                    failed_topics[topic] = failed_topics.get(topic, 0) + 1
        elif event.event_type == "task_completed":
            days = data.get("days_until_deadline")
            if days is not None:
                try:
                    completion_days.append(int(days))
                except (ValueError, TypeError):
                    pass

    total_sessions = completed_sessions + aborted_sessions
    stamina_rate = int((completed_sessions / total_sessions) * 100) if total_sessions > 0 else 0
    top_failed = sorted(failed_topics.items(), key=lambda x: x[1], reverse=True)[:3]
    weak_topics_list = [topic for topic, _ in top_failed]

    if completion_days:
        avg_days = sum(completion_days) / len(completion_days)
        velocity_str = f"Ahead (~{avg_days:.1f}d early)" if avg_days > 1 else "On-time" if avg_days >= 0 else "Late"
    else:
        velocity_str = "Analyzing..."

    cutoff_30 = datetime.now(timezone.utc) - timedelta(days=30)
    meaningful_events = db.query(TelemetryEvent).filter(
        TelemetryEvent.user_id == user_id,
        TelemetryEvent.timestamp >= cutoff_30,
        TelemetryEvent.event_type.in_(["session_completed", "challenge_completed", "task_completed"])
    ).all()

    active_dates = set(event.timestamp.date() for event in meaningful_events)
    today = datetime.now(timezone.utc).date()
    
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
        active_days_this_week=active_days_this_week
    )