// Weekly announcement email (server: announcements app). Keep in sync with announcements/models.py + serializers.py

export interface AnnouncementSettings {
  auto_send: boolean;
  send_weekday: number; // 0 = Monday … 6 = Sunday
  send_time: string; // "HH:MM:SS", America/New_York
  recipient: string;
  test_recipient: string;
  from_name: string;
  subject: string;
  class_name: string;
  default_start_time: string;
  default_location: string;
  default_notice: string;
  default_closing: string;
  default_no_milal_message: string;
  ground_rules: string;
  contacts: string;
  verse: string;
  last_updated: string;
}

// Per-week changes from the defaults. null = use the default; "" = deliberately blank this week
export interface WeekOverrides {
  no_milal: boolean;
  no_milal_message: string | null;
  start_time: string | null;
  location: string | null;
  notice: string | null;
  closing: string | null;
}

export type WeekStatus = 'standard' | 'custom' | 'no_milal' | 'skipped' | 'sent' | 'failed';

export interface AnnouncementWeek extends Partial<WeekOverrides> {
  saturday: string; // YYYY-MM-DD
  send_at: string; // ISO datetime
  status: WeekStatus;
  skipped_at?: string | null; // set = auto-send leaves this week alone
  skipped_by?: string;
  sent_at?: string | null;
  sent_by?: string;
  last_attempt_at?: string | null;
  last_error?: string;
}

export interface ScheduleStatus {
  configured: boolean;
  expression: string | null;
  in_sync: boolean | null;
  error: string | null;
}

export interface AnnouncementOverview {
  settings: AnnouncementSettings;
  schedule: ScheduleStatus;
  weeks: AnnouncementWeek[];
  recent: AnnouncementWeek[];
}

export interface AnnouncementPreview {
  subject: string;
  html: string;
  text: string;
  recipient: string;
}

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

// "2026-11-28" -> "Sat 11/28" (parsed as a local date, not UTC midnight)
export const formatSaturday = (saturday: string) => {
  const [year, month, day] = saturday.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric' });
};

// Send times are New York times whatever the viewer's time zone
export const formatEasternDateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

// "10:00:00" -> "10:00 AM"
export const formatSendTime = (time: string) => {
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(2000, 0, 1, hours, minutes).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
};
