import logging
from datetime import datetime, time, timedelta

from django.core.mail import send_mail
from django.conf import settings as django_settings
from django.db import transaction
from django.utils import timezone

from announcements.emails import build_message
from announcements.models import SATURDAY, AnnouncementSettings, WeeklyAnnouncement

logger = logging.getLogger(__name__)

# Auto-send stops trying at noon on the Saturday itself: an announcement after class is worse than none
AUTO_SEND_CUTOFF = time(12, 0)


def upcoming_saturday(today=None):
    today = today or timezone.localdate()
    return today + timedelta(days=(SATURDAY - today.weekday()) % 7)


def send_week(saturday, sent_by, resend=False):
    """Sends `saturday`'s announcement to the group. Returns (week, sent). Raises if the send fails.

    The row lock makes overlapping calls (EventBridge retries a slow request) send at most once."""
    announcement_settings = AnnouncementSettings.load()
    week, _ = WeeklyAnnouncement.objects.get_or_create(saturday=saturday)
    now = timezone.now()
    try:
        with transaction.atomic():
            week = WeeklyAnnouncement.objects.select_for_update().get(pk=week.pk)
            if week.sent_at and not resend:
                return week, False
            build_message(announcement_settings, saturday, week).send()
            week.sent_at = now
            week.sent_by = sent_by
            week.last_attempt_at = now
            week.last_error = ""
            week.save()
            return week, True
    except Exception as error:
        WeeklyAnnouncement.objects.filter(pk=week.pk).update(last_attempt_at=now, last_error=str(error)[:2000])
        raise


def send_test(saturday, to, week=None):
    announcement_settings = AnnouncementSettings.load()
    build_message(announcement_settings, saturday, week, to=to, subject_prefix="[Test] ").send()


def notify_failure(week, error):
    """Emails the test recipient once per week about a failed auto-send (best effort: SMTP may be what failed)"""
    if week.failure_notified_at:
        return
    announcement_settings = AnnouncementSettings.load()
    try:
        send_mail(
            subject=f"Milal announcement for {week.saturday:%b} {week.saturday.day} failed to send",
            message=(
                f"The weekly announcement didn't send: {error}\n\n"
                "It keeps retrying for up to 24 hours. To send it by hand, open https://milal-app.com/ops/email "
                "and use Send now."
            ),
            from_email=django_settings.EMAIL_HOST_USER or django_settings.DEFAULT_FROM_EMAIL,
            recipient_list=[announcement_settings.test_recipient],
        )
        WeeklyAnnouncement.objects.filter(pk=week.pk).update(failure_notified_at=timezone.now())
    except Exception:
        logger.exception("Couldn't send the announcement failure alert")


class TriggerResult:
    """What the scheduled trigger did. `retry` = respond with an error so EventBridge tries again"""

    def __init__(self, outcome, retry=False, detail=""):
        self.outcome, self.retry, self.detail = outcome, retry, detail


def run_trigger(now=None):
    now = timezone.localtime(now)
    announcement_settings = AnnouncementSettings.load()
    if not announcement_settings.auto_send:
        return TriggerResult("auto_send_off")

    saturday = upcoming_saturday(now.date())
    send_at = announcement_settings.send_datetime(saturday)
    cutoff = timezone.make_aware(datetime.combine(saturday, AUTO_SEND_CUTOFF))
    if now >= cutoff:
        return TriggerResult("too_late", detail=str(saturday))
    if now < send_at:
        # The schedule fired early (e.g. it drifted from the app's send time): retry until it's time
        return TriggerResult("too_early", retry=True, detail=send_at.isoformat())

    if WeeklyAnnouncement.objects.filter(saturday=saturday, skipped_at__isnull=False).exists():
        return TriggerResult("skipped", detail=str(saturday))

    try:
        week, sent = send_week(saturday, sent_by="auto")
    except Exception as error:
        logger.exception("Weekly announcement send failed")
        notify_failure(WeeklyAnnouncement.objects.get(saturday=saturday), error)
        return TriggerResult("failed", retry=True, detail=str(error))
    return TriggerResult("sent" if sent else "already_sent", detail=str(saturday))
