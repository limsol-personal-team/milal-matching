from datetime import datetime, time, timedelta

from django.db import models
from django.utils import timezone

from common.models import BaseModel

SATURDAY = 5  # date.weekday()

DEFAULT_GROUND_RULES = "\n".join(
    [
        "Let us know in !!advance (ASAP)!! if you will be ==absent==. Come on time, we are monitoring tardiness!",
        "==Dress Code==: NO shorts shorter than your arm length, crop tops (no stomach showing), low cut tops, "
        "strap tops (nothing shorter than short-sleeves), open-toe shoes, etc. !!WE WILL MAKE YOU CHANGE OR SEND "
        "YOU HOME!! if you break any of these rules.",
        'Be engaged. Participate in ALL activities WITH your friends (don\'t just stand around "watching" your '
        "friends).",
        "Minimize side conversations with other volunteers. You're primarily coming to serve, not to socialize.",
    ]
)

DEFAULT_CONTACTS = "Larry: 201-543-3330\nSol: 201-321-6010\nYeain: 201-577-1827"


class AnnouncementSettings(models.Model):
    """Single row (pk=1): the weekly email's fixed text, defaults, and send schedule"""

    auto_send = models.BooleanField(
        default=False, help_text="Send automatically at the scheduled time. Off = nothing goes out on its own"
    )
    send_weekday = models.PositiveSmallIntegerField(default=3, help_text="0=Monday … 6=Sunday (default Thursday)")
    send_time = models.TimeField(default=time(10, 0), help_text="America/New_York")
    recipient = models.EmailField(default="milalagape@googlegroups.com")
    test_recipient = models.EmailField(default="saturdayagape@gmail.com", help_text="Test sends and failure alerts")
    from_name = models.CharField(max_length=60, default="Milal Love")
    subject = models.CharField(max_length=120, default="Milal Weekly Announcements")

    class_name = models.CharField(max_length=80, default="Saturday Agape Class")
    default_start_time = models.CharField(max_length=20, default="10:30am")
    default_location = models.CharField(
        max_length=200, default="Milal Dream Center (30 Legregni St, Saddle Brook, NJ 07663)"
    )
    default_notice = models.TextField(
        blank=True, default="DRESS CODE. Abide by modest dress code attire. See below."
    )
    default_closing = models.TextField(blank=True, default="Please see the ground rules below. See you all Saturday!")
    default_no_milal_message = models.TextField(
        blank=True, default="There's no Milal this Saturday. We'll see you all next week!"
    )
    ground_rules = models.TextField(
        blank=True,
        default=DEFAULT_GROUND_RULES,
        help_text="One rule per line. !!text!! = red, ==text== = highlighted",
    )
    contacts = models.TextField(blank=True, default=DEFAULT_CONTACTS, help_text='One per line, "Name: phone"')
    verse = models.TextField(
        blank=True,
        default="Be devoted to one another in love. Honor one another above yourselves. <Romans 12:10>",
    )
    last_updated = models.DateTimeField(auto_now=True)

    @classmethod
    def load(cls):
        settings, _ = cls.objects.get_or_create(pk=1)
        return settings

    def send_datetime(self, saturday):
        """When the email for `saturday` goes out: the configured weekday on or before that Saturday"""
        days_before = (SATURDAY - self.send_weekday) % 7
        naive = datetime.combine(saturday - timedelta(days=days_before), self.send_time)
        return timezone.make_aware(naive)


class WeeklyAnnouncement(BaseModel):
    """One Saturday's changes from the defaults, plus its send status. Null fields use the default"""

    saturday = models.DateField(unique=True)
    no_milal = models.BooleanField(default=False, help_text="Send the short cancellation email instead")
    no_milal_message = models.TextField(null=True, blank=True)
    start_time = models.CharField(max_length=20, null=True, blank=True)
    location = models.CharField(max_length=200, null=True, blank=True)
    notice = models.TextField(null=True, blank=True, help_text='"" hides the notice this week')
    closing = models.TextField(null=True, blank=True)

    skipped_at = models.DateTimeField(
        null=True, blank=True, help_text="Set = auto-send leaves this week alone (e.g. it was sent by hand from Gmail)"
    )
    skipped_by = models.CharField(max_length=60, blank=True, default="")
    sent_at = models.DateTimeField(null=True, blank=True)
    sent_by = models.CharField(max_length=60, blank=True, default="", help_text='"auto" or the admin who sent it')
    last_attempt_at = models.DateTimeField(null=True, blank=True)
    last_error = models.TextField(blank=True, default="")
    failure_notified_at = models.DateTimeField(null=True, blank=True)

    OVERRIDE_FIELDS = ["no_milal", "no_milal_message", "start_time", "location", "notice", "closing"]

    def __str__(self):
        return f"Announcement for {self.saturday}"
