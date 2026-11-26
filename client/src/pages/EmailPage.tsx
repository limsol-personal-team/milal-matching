import {
  Alert, Box, Button, Chip, IconButton, List, ListItemButton, ListItemText, Paper, Snackbar, Stack, Switch, Tooltip,
  Typography,
} from '@mui/material';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import RefreshIcon from '@mui/icons-material/Refresh';
import SettingsIcon from '@mui/icons-material/Settings';
import { useAuth0 } from '@auth0/auth0-react';
import React, { useCallback, useEffect, useState } from 'react';
import AnnouncementSettingsDialog from '../components/AnnouncementSettingsDialog';
import AnnouncementWeekDialog from '../components/AnnouncementWeekDialog';
import {
  AnnouncementOverview, AnnouncementWeek, formatEasternDateTime, formatSaturday, formatSendTime, WEEKDAYS, WeekStatus,
} from '../types/announcements';
import { getAnnouncementOverview, putAnnouncementSettings, syncAnnouncementSchedule } from '../utils/serverFunctions';

type Toast = { message: string; severity: 'success' | 'error' };

const STATUS_CHIP: Record<WeekStatus, { label: string; color: 'default' | 'primary' | 'success' | 'error' | 'warning' }> = {
  standard: { label: 'Standard', color: 'default' },
  custom: { label: 'Changed', color: 'primary' },
  no_milal: { label: 'No Milal', color: 'warning' },
  skipped: { label: 'Skipped', color: 'default' },
  sent: { label: 'Sent', color: 'success' },
  failed: { label: 'Failed', color: 'error' },
};

const weekSummary = (week: AnnouncementWeek) => {
  if (week.sent_at) return `Sent ${formatEasternDateTime(week.sent_at)}${week.sent_by ? ` · ${week.sent_by}` : ''}`;
  if (week.skipped_at) return `Won't auto-send · skipped by ${week.skipped_by || 'admin'}`;
  if (week.status === 'failed') return `Failed ${formatEasternDateTime(week.last_attempt_at!)}`;
  if (week.no_milal) return week.no_milal_message || 'Cancellation email';
  return week.notice ?? `Sends ${formatEasternDateTime(week.send_at)}`;
};

export default function EmailPage() {
  const { getAccessTokenSilently } = useAuth0();
  const [overview, setOverview] = useState<AnnouncementOverview | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [editing, setEditing] = useState<AnnouncementWeek | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToastState] = useState<Toast | null>(null);
  const [toastOpen, setToastOpen] = useState(false);
  const setToast = (next: Toast | null) => {
    if (next) setToastState(next);
    setToastOpen(!!next);
  };

  const load = useCallback(async () => {
    const authToken = await getAccessTokenSilently();
    const res = await getAnnouncementOverview(authToken);
    setLoadError(!!res.error);
    if (res.error) return;
    const data: AnnouncementOverview = res.data;
    setOverview(data);
    // An open week dialog follows the reloaded data, so it shows what was just saved
    setEditing((open) => (open && [...data.weeks, ...data.recent].find((week) => week.saturday === open.saturday)) || open);
  }, [getAccessTokenSilently]);

  useEffect(() => {
    load();
  }, [load]);

  if (loadError && !overview) {
    return <Alert severity="error" action={<Button onClick={load}>Retry</Button>}>Couldn't load the Email page.</Alert>;
  }
  if (!overview) return <Typography color="text.secondary">Loading…</Typography>;

  const { settings, schedule, weeks, recent } = overview;
  const nextWeek = weeks.find((week) => !week.sent_at && !week.skipped_at);

  const toggleAutoSend = async () => {
    const turningOn = !settings.auto_send;
    if (turningOn && nextWeek && !window.confirm(
      `Turn on auto-send?\n\nThe ${formatSaturday(nextWeek.saturday)} email goes to ${settings.recipient} on ` +
      `${formatEasternDateTime(nextWeek.send_at)}, and every week after that.`,
    )) return;
    const authToken = await getAccessTokenSilently();
    const res = await putAnnouncementSettings(authToken, { auto_send: turningOn });
    if (res.error) setToast({ message: "Couldn't change auto-send.", severity: 'error' });
    else setToast({ message: turningOn ? 'Auto-send is on' : 'Auto-send is off', severity: 'success' });
    load();
  };

  const fixSchedule = async () => {
    const authToken = await getAccessTokenSilently();
    const res = await syncAnnouncementSchedule(authToken);
    setToast(res.error ? { message: "Couldn't update the AWS schedule.", severity: 'error' } : { message: 'Schedule updated', severity: 'success' });
    load();
  };

  const handleChanged = (message: string) => {
    if (message) setToast({ message, severity: 'success' });
    load();
  };
  const handleError = (message: string) => setToast({ message, severity: 'error' });

  const weekRow = (week: AnnouncementWeek) => {
    const chip = STATUS_CHIP[week.status];
    return (
      <ListItemButton
        key={week.saturday}
        onClick={() => setEditing(week)}
        divider
        sx={{ minHeight: 56, opacity: week.skipped_at ? 0.6 : 1 }}
      >
        <ListItemText
          primary={
            <Stack direction="row" spacing={1} alignItems="center">
              <Typography fontWeight={600}>{formatSaturday(week.saturday)}</Typography>
              <Chip size="small" label={chip.label} color={chip.color} variant={week.status === 'standard' ? 'outlined' : 'filled'} />
            </Stack>
          }
          secondary={weekSummary(week)}
          secondaryTypographyProps={{ noWrap: true }}
        />
        <ChevronRightIcon color="action" />
      </ListItemButton>
    );
  };

  return (
    <Box sx={{ maxWidth: 720 }}>
      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
        <Box sx={{ flexGrow: 1 }}>
          <Typography variant="h6">Weekly announcement</Typography>
          <Typography variant="body2" color="text.secondary">
            {WEEKDAYS[settings.send_weekday]}s {formatSendTime(settings.send_time)} (New York) → {settings.recipient}
          </Typography>
        </Box>
        <Tooltip title="Refresh">
          <IconButton onClick={load}><RefreshIcon /></IconButton>
        </Tooltip>
        <Tooltip title="Template settings">
          <IconButton onClick={() => setSettingsOpen(true)}><SettingsIcon /></IconButton>
        </Tooltip>
      </Stack>

      <Paper variant="outlined" sx={{ p: 1.5, mb: 2 }}>
        <Stack direction="row" alignItems="center">
          <Box sx={{ flexGrow: 1 }}>
            <Typography fontWeight={600}>Auto-send {settings.auto_send ? 'on' : 'off'}</Typography>
            <Typography variant="body2" color="text.secondary">
              {settings.auto_send
                ? 'Each week sends by itself at the time above, using that week\'s changes.'
                : 'Nothing goes out on its own. Use Copy for Gmail or Send now on a week.'}
            </Typography>
          </Box>
          <Switch checked={settings.auto_send} onChange={toggleAutoSend} />
        </Stack>
      </Paper>

      {schedule.configured && (schedule.error || schedule.in_sync === false) && (
        <Alert severity="warning" sx={{ mb: 2 }} action={<Button onClick={fixSchedule}>Fix</Button>}>
          {schedule.error
            ? `Couldn't read the AWS schedule: ${schedule.error}`
            : `The AWS schedule (${schedule.expression}) doesn't match the send time.`}
        </Alert>
      )}

      <Typography variant="overline" color="text.secondary">Upcoming</Typography>
      <Paper variant="outlined" sx={{ mb: 2 }}>
        <List disablePadding>{weeks.map(weekRow)}</List>
      </Paper>

      {recent.length > 0 && (
        <>
          <Typography variant="overline" color="text.secondary">Recent</Typography>
          <Paper variant="outlined">
            <List disablePadding>{recent.map(weekRow)}</List>
          </Paper>
        </>
      )}

      <AnnouncementWeekDialog
        week={editing}
        settings={settings}
        onClose={() => setEditing(null)}
        onChanged={handleChanged}
        onError={handleError}
      />
      <AnnouncementSettingsDialog
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSaved={(message) => {
          setSettingsOpen(false);
          handleChanged(message);
        }}
        onError={handleError}
      />
      <Snackbar
        open={toastOpen}
        autoHideDuration={4000}
        onClose={() => setToastOpen(false)}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      >
        {toast ? <Alert severity={toast.severity} onClose={() => setToastOpen(false)}>{toast.message}</Alert> : undefined}
      </Snackbar>
    </Box>
  );
}
