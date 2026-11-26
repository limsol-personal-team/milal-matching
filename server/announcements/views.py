import hmac
import logging
import os
from datetime import date, timedelta

from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from announcements import schedule
from announcements.emails import preview as render_preview
from announcements.models import SATURDAY, AnnouncementSettings, WeeklyAnnouncement
from announcements.sending import run_trigger, send_test, send_week, upcoming_saturday
from announcements.serializers import (
    AnnouncementSettingsSerializer,
    WeeklyAnnouncementSerializer,
    WeeklyOverridesSerializer,
)
from authz.permissions import HasAdminPermission

logger = logging.getLogger(__name__)

UPCOMING_WEEKS = 6
RECENT_WEEKS = 4
TRIGGER_TOKEN_HEADER = "HTTP_X_MILAL_TRIGGER_TOKEN"  # X-Milal-Trigger-Token, set by the EventBridge connection


def _parse_saturday(value):
    try:
        saturday = date.fromisoformat(str(value))
    except ValueError:
        return None
    return saturday if saturday.weekday() == SATURDAY else None


def _week_status(week):
    if week is None:
        return "standard"
    if week.sent_at:
        return "sent"
    if week.skipped_at:
        return "skipped"
    if week.last_error:
        return "failed"
    if week.no_milal:
        return "no_milal"
    if any(getattr(week, field) is not None for field in WeeklyAnnouncement.OVERRIDE_FIELDS if field != "no_milal"):
        return "custom"
    return "standard"


def _week_payload(announcement_settings, saturday, week):
    data = WeeklyAnnouncementSerializer(week).data if week else {"saturday": saturday.isoformat()}
    data["send_at"] = announcement_settings.send_datetime(saturday).isoformat()
    data["status"] = _week_status(week)
    return data


def _actor(request):
    """Who did it, for the sent log: the client sends the Auth0 user's email; fall back to the token subject"""
    name = request.data.get("sent_by") or (request.auth or {}).get("sub", "admin")
    return str(name)[:60]


class AnnouncementViewSet(viewsets.ViewSet):
    """Weekly announcement email to the Milal Google Group (Email page)"""

    permission_classes = [HasAdminPermission]

    def _draft(self, request):
        """(saturday, unsaved week with the request's overrides) for preview/test, or (None, error response)"""
        saturday = _parse_saturday(request.data.get("saturday"))
        if saturday is None:
            return None, Response({"error": "saturday (a Saturday, YYYY-MM-DD) is required"}, status=400)
        overrides = WeeklyOverridesSerializer(data=request.data.get("overrides") or {})
        if not overrides.is_valid():
            return None, Response(overrides.errors, status=400)
        week = WeeklyAnnouncement(saturday=saturday, **overrides.validated_data)
        return saturday, week

    @action(detail=False, methods=["get"])
    def overview(self, request):
        announcement_settings = AnnouncementSettings.load()
        first = upcoming_saturday()
        saturdays = [first + timedelta(weeks=i) for i in range(UPCOMING_WEEKS)]
        stored = {w.saturday: w for w in WeeklyAnnouncement.objects.filter(saturday__in=saturdays)}
        recent = WeeklyAnnouncement.objects.filter(saturday__lt=first, last_attempt_at__isnull=False).order_by("-saturday")[
            :RECENT_WEEKS
        ]
        return Response(
            {
                "settings": AnnouncementSettingsSerializer(announcement_settings).data,
                "schedule": schedule.status(announcement_settings),
                "weeks": [_week_payload(announcement_settings, s, stored.get(s)) for s in saturdays],
                "recent": [_week_payload(announcement_settings, w.saturday, w) for w in recent],
            }
        )

    @action(detail=False, methods=["put"], url_path="settings")
    def update_settings(self, request):
        announcement_settings = AnnouncementSettings.load()
        serializer = AnnouncementSettingsSerializer(announcement_settings, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        old_expression = schedule.expression_for(announcement_settings)
        updated = serializer.save()
        schedule_error = None
        if schedule.expression_for(updated) != old_expression:
            try:
                schedule.sync(updated)
            except Exception as error:
                # Saved anyway: the trigger checks the app's time, so a stale schedule fires early (retried) or late
                logger.exception("Couldn't update the announcement schedule")
                schedule_error = str(error)
        return Response(
            {
                "settings": AnnouncementSettingsSerializer(updated).data,
                "schedule": schedule.status(updated),
                "schedule_error": schedule_error,
            }
        )

    @action(detail=False, methods=["post"], url_path="sync_schedule")
    def sync_schedule(self, request):
        announcement_settings = AnnouncementSettings.load()
        try:
            schedule.sync(announcement_settings)
        except Exception as error:
            return Response({"error": str(error)}, status=status.HTTP_502_BAD_GATEWAY)
        return Response({"schedule": schedule.status(announcement_settings)})

    @action(detail=False, methods=["put"], url_path=r"weeks/(?P<saturday>\d{4}-\d{2}-\d{2})")
    def update_week(self, request, saturday=None):
        saturday = _parse_saturday(saturday)
        if saturday is None:
            return Response({"error": "Not a Saturday"}, status=400)
        week, _ = WeeklyAnnouncement.objects.get_or_create(saturday=saturday)
        if week.sent_at:
            return Response({"error": "Already sent"}, status=status.HTTP_409_CONFLICT)
        serializer = WeeklyOverridesSerializer(week, data=request.data)
        serializer.is_valid(raise_exception=True)
        # Fields left out go back to the defaults
        for field in WeeklyAnnouncement.OVERRIDE_FIELDS:
            setattr(week, field, serializer.validated_data.get(field, False if field == "no_milal" else None))
        week.save()
        return Response(_week_payload(AnnouncementSettings.load(), saturday, week))

    @action(detail=False, methods=["post"])
    def skip(self, request):
        """{saturday, skip}: skip = auto-send leaves the week alone; false undoes it. Send now still works"""
        saturday = _parse_saturday(request.data.get("saturday"))
        if saturday is None:
            return Response({"error": "saturday (a Saturday, YYYY-MM-DD) is required"}, status=400)
        week, _ = WeeklyAnnouncement.objects.get_or_create(saturday=saturday)
        if week.sent_at:
            return Response({"error": "Already sent"}, status=status.HTTP_409_CONFLICT)
        skip = bool(request.data.get("skip", True))
        week.skipped_at = timezone.now() if skip else None
        week.skipped_by = _actor(request) if skip else ""
        week.save(update_fields=["skipped_at", "skipped_by", "last_updated"])
        return Response(_week_payload(AnnouncementSettings.load(), saturday, week))

    @action(detail=False, methods=["post"])
    def preview(self, request):
        saturday, week = self._draft(request)
        if saturday is None:
            return week
        return Response(render_preview(AnnouncementSettings.load(), saturday, week))

    @action(detail=False, methods=["post"])
    def send_test(self, request):
        saturday, week = self._draft(request)
        if saturday is None:
            return week
        to = request.data.get("to") or AnnouncementSettings.load().test_recipient
        try:
            send_test(saturday, to, week)
        except Exception as error:
            return Response({"error": str(error)}, status=status.HTTP_502_BAD_GATEWAY)
        return Response({"to": to})

    @action(detail=False, methods=["post"])
    def send_now(self, request):
        """Sends a saved week to the group now (auto-send setting doesn't matter). {saturday, resend?}"""
        saturday = _parse_saturday(request.data.get("saturday"))
        if saturday is None:
            return Response({"error": "saturday (a Saturday, YYYY-MM-DD) is required"}, status=400)
        try:
            week, sent = send_week(saturday, sent_by=_actor(request), resend=bool(request.data.get("resend")))
        except Exception as error:
            return Response({"error": str(error)}, status=status.HTTP_502_BAD_GATEWAY)
        if not sent:
            return Response({"error": "Already sent. Pass resend to send again."}, status=status.HTTP_409_CONFLICT)
        return Response(_week_payload(AnnouncementSettings.load(), saturday, week))

    @action(
        detail=False,
        methods=["post"],
        permission_classes=[AllowAny],
        authentication_classes=[],
        throttle_classes=[],
    )
    def trigger(self, request):
        """Called by EventBridge (weekly schedule → API destination). An error response makes it retry (≤24h)"""
        expected = os.getenv("ANNOUNCEMENT_TRIGGER_TOKEN", "")
        given = request.META.get(TRIGGER_TOKEN_HEADER, "")
        if not expected or not hmac.compare_digest(expected, given):
            return Response(status=status.HTTP_403_FORBIDDEN)
        result = run_trigger()
        logger.info("Announcement trigger: %s %s", result.outcome, result.detail)
        body = {"outcome": result.outcome, "detail": result.detail}
        return Response(body, status=status.HTTP_503_SERVICE_UNAVAILABLE if result.retry else status.HTTP_200_OK)
