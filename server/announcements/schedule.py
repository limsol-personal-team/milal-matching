"""Keeps the EventBridge Scheduler schedule (infra/cdk MilalApp) on the send day/time chosen in the app.

Unset ANNOUNCEMENT_SCHEDULE_NAME (local dev) = no schedule; everything else still works."""
import os

CRON_DAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]  # index = date.weekday()
TIMEZONE = "America/New_York"


def schedule_name():
    return os.getenv("ANNOUNCEMENT_SCHEDULE_NAME", "")


def expression_for(announcement_settings):
    t = announcement_settings.send_time
    return f"cron({t.minute} {t.hour} ? * {CRON_DAYS[announcement_settings.send_weekday]} *)"


def _client():
    import boto3

    return boto3.client("scheduler", region_name=os.getenv("AWS_REGION", "us-east-1"))


def status(announcement_settings):
    """{configured, expression, in_sync, error}"""
    name = schedule_name()
    if not name:
        return {"configured": False, "expression": None, "in_sync": None, "error": None}
    try:
        current = _client().get_schedule(Name=name)
    except Exception as error:
        return {"configured": True, "expression": None, "in_sync": None, "error": str(error)}
    expression = current["ScheduleExpression"]
    in_sync = expression == expression_for(announcement_settings) and current.get("ScheduleExpressionTimezone") == TIMEZONE
    return {"configured": True, "expression": expression, "in_sync": in_sync, "error": None}


def sync(announcement_settings):
    """Points the schedule at the settings' day/time. Raises on AWS errors; no-op when not configured"""
    name = schedule_name()
    if not name:
        return False
    client = _client()
    current = client.get_schedule(Name=name)
    # UpdateSchedule replaces the whole definition, so carry everything else over unchanged
    update = {
        key: current[key]
        for key in ("GroupName", "Description", "State", "FlexibleTimeWindow", "Target", "StartDate", "EndDate", "KmsKeyArn", "ActionAfterCompletion")
        if current.get(key) is not None
    }
    client.update_schedule(
        Name=name,
        ScheduleExpression=expression_for(announcement_settings),
        ScheduleExpressionTimezone=TIMEZONE,
        **update,
    )
    return True
