from rest_framework import serializers

from announcements.models import AnnouncementSettings, WeeklyAnnouncement


class AnnouncementSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = AnnouncementSettings
        exclude = ["id"]
        read_only_fields = ["last_updated"]


class WeeklyOverridesSerializer(serializers.ModelSerializer):
    """The per-week fields an admin edits. Omitted/null = use the default"""

    class Meta:
        model = WeeklyAnnouncement
        fields = WeeklyAnnouncement.OVERRIDE_FIELDS
        extra_kwargs = {field: {"required": False} for field in WeeklyAnnouncement.OVERRIDE_FIELDS}


class WeeklyAnnouncementSerializer(serializers.ModelSerializer):
    class Meta:
        model = WeeklyAnnouncement
        fields = WeeklyAnnouncement.OVERRIDE_FIELDS + [
            "saturday",
            "skipped_at",
            "skipped_by",
            "sent_at",
            "sent_by",
            "last_attempt_at",
            "last_error",
        ]
