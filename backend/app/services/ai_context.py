from app.schemas.dashboard import DashboardResponse


def build_triage_prompt(dashboard_data: DashboardResponse) -> str:
    if not dashboard_data.upcoming_deadlines:
        assignments_text = "No upcoming deadlines."
    else:
        assignments_text = "\n".join(
            f"- Assignment: {asg.title}, Due: {asg.deadline}, Module: {asg.module}"
            for asg in dashboard_data.upcoming_deadlines
        )

    if not dashboard_data.calendar_events:
        calendar_text = "No upcoming classes or events."
    else:
        calendar_text = "\n".join(
            f"- {event.title}: {event.start_time.isoformat()} to "
            f"{event.end_time.isoformat() if event.end_time else 'unspecified'} "
            f"at {event.location or 'Unknown'}"
            for event in dashboard_data.calendar_events
        )

    return f"""
        You are the FlowStudy AI Assistant. Analyze the student's current workload and timetable to suggest a prioritized study plan.

        === ACTIVE WORKLOAD ===
        {assignments_text}

        === UPCOMING TIMETABLE (7 DAYS) ===
        {calendar_text}

        Based on this data, what should the student focus on today?
        """
