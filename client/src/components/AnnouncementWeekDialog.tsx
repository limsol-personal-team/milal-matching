import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Stack, Switch, TextField,
  Typography, useMediaQuery, useTheme,
} from '@mui/material';
import { useAuth0 } from '@auth0/auth0-react';
import React, { useEffect, useMemo, useState } from 'react';
import {
  AnnouncementPreview, AnnouncementSettings, AnnouncementWeek, formatEasternDateTime, formatSaturday, WeekOverrides,
} from '../types/announcements';
import {
  postAnnouncementPreview, postAnnouncementSendNow, postAnnouncementSkip, postAnnouncementTest, putAnnouncementWeek,
} from '../utils/serverFunctions';

type EditableField = 'start_time' | 'location' | 'notice' | 'closing' | 'no_milal_message';

// Each week field and the template default it falls back to
const DEFAULT_FOR: Record<EditableField, keyof AnnouncementSettings> = {
  start_time: 'default_start_time',
  location: 'default_location',
  notice: 'default_notice',
  closing: 'default_closing',
  no_milal_message: 'default_no_milal_message',
};

type Form = { no_milal: boolean } & Record<EditableField, string>;

// Fields show the effective text; only values that differ from the default are saved as overrides
const toForm = (week: AnnouncementWeek, settings: AnnouncementSettings): Form => {
  const form = { no_milal: !!week.no_milal } as Form;
  (Object.keys(DEFAULT_FOR) as EditableField[]).forEach((field) => {
    const override = week[field];
    form[field] = override ?? (settings[DEFAULT_FOR[field]] as string);
  });
  return form;
};

const toOverrides = (form: Form, settings: AnnouncementSettings): WeekOverrides => {
  const overrides = { no_milal: form.no_milal } as WeekOverrides;
  (Object.keys(DEFAULT_FOR) as EditableField[]).forEach((field) => {
    overrides[field] = form[field] === settings[DEFAULT_FOR[field]] ? null : form[field];
  });
  return overrides;
};

// Gmail drops pasted data: images, so the copy points at the logo served with the app
const withHostedLogo = (html: string) =>
  html.replace(/src="data:image\/png;base64,[^"]+"/, `src="${window.location.origin}/milal-email-logo.png"`);

interface Props {
  week: AnnouncementWeek | null;
  settings: AnnouncementSettings;
  onClose: () => void;
  onChanged: (message: string) => void;
  onError: (message: string) => void;
}

export default function AnnouncementWeekDialog({ week, settings, onClose, onChanged, onError }: Props) {
  const { getAccessTokenSilently, user } = useAuth0();
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));

  const [form, setForm] = useState<Form | null>(null);
  const [savedForm, setSavedForm] = useState<Form | null>(null);
  const [preview, setPreview] = useState<AnnouncementPreview | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const sent = !!week?.sent_at;
  const skipped = !!week?.skipped_at;
  const dirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(savedForm), [form, savedForm]);

  useEffect(() => {
    if (!week) return;
    const initial = toForm(week, settings);
    setForm(initial);
    setSavedForm(initial);
    setPreview(null);
  }, [week, settings]);

  // Re-render the preview shortly after typing stops
  useEffect(() => {
    if (!week || !form) return;
    const timer = setTimeout(async () => {
      const authToken = await getAccessTokenSilently();
      const res = await postAnnouncementPreview(authToken, week.saturday, toOverrides(form, settings));
      if (!res.error) setPreview(res.data);
    }, 400);
    return () => clearTimeout(timer);
  }, [week, form, settings, getAccessTokenSilently]);

  if (!week || !form) return null;

  const set = (field: keyof Form) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [field]: field === 'no_milal' ? event.target.checked : event.target.value });

  const save = async () => {
    const authToken = await getAccessTokenSilently();
    const res = await putAnnouncementWeek(authToken, week.saturday, toOverrides(form, settings));
    if (res.error) {
      onError("Couldn't save. Try again.");
      return false;
    }
    setSavedForm(form);
    return true;
  };

  const handleSave = async () => {
    setBusy('save');
    if (await save()) onChanged(`Saved ${formatSaturday(week.saturday)}`);
    setBusy(null);
  };

  const handleTest = async () => {
    setBusy('test');
    const authToken = await getAccessTokenSilently();
    const res = await postAnnouncementTest(authToken, week.saturday, toOverrides(form, settings), user?.email);
    setBusy(null);
    if (res.error) onError("Test email didn't send. Check the Gmail account.");
    else onChanged(`Test sent to ${res.data.to}`);
  };

  const handleCopy = async () => {
    if (!preview) return;
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([withHostedLogo(preview.html)], { type: 'text/html' }),
          'text/plain': new Blob([preview.text], { type: 'text/plain' }),
        }),
      ]);
      onChanged(`Copied. Subject: ${preview.subject}`);
    } catch {
      onError("Couldn't copy in this browser.");
    }
  };

  const handleSendNow = async () => {
    const subject = preview?.subject || settings.subject;
    const verb = sent ? 'Send again' : 'Send';
    if (!window.confirm(`${verb} "${subject}" for ${formatSaturday(week.saturday)} to ${settings.recipient} now?\n\nEveryone in the group gets it.`)) {
      return;
    }
    setBusy('send');
    if (!sent && dirty && !(await save())) {
      setBusy(null);
      return;
    }
    const authToken = await getAccessTokenSilently();
    const res = await postAnnouncementSendNow(authToken, week.saturday, user?.email, sent);
    setBusy(null);
    if (res.error) {
      onError("Didn't send. The error is shown on the week.");
      onChanged('');
      return;
    }
    onChanged(`Sent to ${settings.recipient}`);
    onClose();
  };

  const handleSkip = async () => {
    setBusy('skip');
    const authToken = await getAccessTokenSilently();
    const res = await postAnnouncementSkip(authToken, week.saturday, !skipped, user?.email);
    setBusy(null);
    if (res.error) {
      onError("Couldn't change this week. Try again.");
      return;
    }
    onChanged(skipped ? `${formatSaturday(week.saturday)} will auto-send again` : `Skipped ${formatSaturday(week.saturday)}`);
  };

  const handleClose = () => {
    if (dirty && !sent && !window.confirm('Discard your changes?')) return;
    onClose();
  };

  const field = (name: EditableField, label: string, multiline = false) => (
    <TextField
      label={label}
      value={form[name]}
      onChange={set(name)}
      disabled={sent}
      size="small"
      fullWidth
      multiline={multiline}
      minRows={multiline ? 2 : undefined}
      helperText={form[name] !== settings[DEFAULT_FOR[name]] ? 'Changed for this week' : undefined}
    />
  );

  return (
    <Dialog open onClose={handleClose} fullScreen={fullScreen} fullWidth maxWidth="md">
      <DialogTitle sx={{ pb: 0.5 }}>
        {formatSaturday(week.saturday)}
        <Typography variant="body2" color="text.secondary">
          {sent
            ? `Sent ${formatEasternDateTime(week.sent_at!)}${week.sent_by ? ` by ${week.sent_by}` : ''}`
            : skipped
              ? `Skipped by ${week.skipped_by || 'admin'}: won't auto-send`
              : `${settings.auto_send ? 'Sends' : 'Would send'} ${formatEasternDateTime(week.send_at)}`}
        </Typography>
      </DialogTitle>
      <DialogContent>
        <Stack spacing={1.5} sx={{ pt: 1 }}>
          {week.last_error && !sent && (
            <Alert severity="error">Last attempt failed: {week.last_error}</Alert>
          )}
          {skipped && !sent && (
            <Alert severity="info">
              Skipped: auto-send leaves this week alone (use this when you send it yourself from Gmail). Send now still works.
            </Alert>
          )}
          <FormControlLabel
            control={<Switch checked={form.no_milal} onChange={set('no_milal')} disabled={sent} />}
            label="No Milal this week (sends a short cancellation email)"
          />
          {form.no_milal ? (
            field('no_milal_message', 'Message', true)
          ) : (
            <>
              <Stack direction="row" spacing={1}>
                <Box sx={{ width: 120, flexShrink: 0 }}>{field('start_time', 'Time')}</Box>
                {field('location', 'Location')}
              </Stack>
              {field('notice', 'Notice (clear it to leave it out)', true)}
              {field('closing', 'Closing line', true)}
            </>
          )}
          <Typography variant="caption" color="text.secondary">
            Preview · Subject: {preview?.subject ?? '…'} · To: {settings.recipient}
          </Typography>
          <Box
            component="iframe"
            title="Email preview"
            sandbox=""
            srcDoc={preview?.html ?? ''}
            sx={{ width: '100%', height: 520, border: 1, borderColor: 'divider', borderRadius: 1, bgcolor: '#fff' }}
          />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap', gap: 1, px: 3, pb: 2 }}>
        <Button onClick={handleCopy} disabled={!preview}>Copy for Gmail</Button>
        <Button onClick={handleTest} disabled={!!busy}>{busy === 'test' ? 'Sending…' : 'Send test to me'}</Button>
        {!sent && (
          <Button onClick={handleSkip} disabled={!!busy}>
            {busy === 'skip' ? 'Saving…' : skipped ? 'Undo skip' : 'Skip this week'}
          </Button>
        )}
        <Box sx={{ flexGrow: 1 }} />
        <Button color="warning" onClick={handleSendNow} disabled={!!busy}>
          {busy === 'send' ? 'Sending…' : sent ? 'Send again' : 'Send now'}
        </Button>
        <Button onClick={handleClose}>Close</Button>
        {!sent && (
          <Button variant="contained" onClick={handleSave} disabled={!dirty || !!busy}>
            {busy === 'save' ? 'Saving…' : 'Save'}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
