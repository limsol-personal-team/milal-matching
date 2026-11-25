from django.contrib import admin

from announcements.models import AnnouncementSettings, WeeklyAnnouncement

admin.site.register(AnnouncementSettings)
admin.site.register(WeeklyAnnouncement)
