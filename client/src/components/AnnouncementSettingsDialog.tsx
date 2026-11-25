import {
  Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography, useMediaQuery,
  useTheme,
} from '@mui/material';
import { useAuth0 } from '@auth0/auth0-react';
import React, { useEffect, useState } from 'react';
import { AnnouncementSettings, WEEKDAYS } from '../types/announcements';
import { putAnnouncementSettings } from '../utils/serverFunctions';

interface Props {
  open: boolean;
  settings: AnnouncementSettings;
  onClose: () => void;
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}

type Editable = Omit<AnnouncementSettings, 'auto_send' | 'last_updated'>;

// Template text used every week, plus the send day/time (auto-send itself is the switch on the page)
export default function AnnouncementSettingsDialog({ open, settings, onClose, onSaved, onError }: Props) {
  const { getAccessTokenSilently } = useAuth0();
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const [form, setForm] = useState<Editable>(settings);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setForm(settings);
  }, [open, settings]);

  const set = (key: keyof Editable) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [key]: key === 'send_weekday' ? Number(event.target.value) : event.target.value });

  const text = (key: keyof Editable, label: string, rows = 0, helperText?: string) => (
    <TextField
      label={label}
      value={form[key]}
      onChange={set(key)}
      size="small"
      fullWidth
      multiline={rows > 0}
      minRows={rows || undefined}
      helperText={helperText}
    />
  );

  const handleSave = async () => {
    setSaving(true);
    const { last_updated, auto_send, ...data } = form as AnnouncementSettings;
    const authToken = await getAccessTokenSilently();
    const res = await putAnnouncementSettings(authToken, data);
    setSaving(false);
    if (res.error) {
      onError("Couldn't save the template. Check the fields and try again.");
      return;
    }
    onSaved(res.data.schedule_error ? `Saved, but the AWS schedule didn't update: ${res.data.schedule_error}` : 'Template saved');
  };

  return (
    <Dialog open={open} onClose={onClose} fullScreen={fullScreen} fullWidth maxWidth="sm">
      <DialogTitle>Template settings</DialogTitle>
      <DialogContent>
        <Stack spacing={1.5} sx={{ pt: 1 }}>
          <Typography variant="overline">Sending</Typography>
          <Stack direction="row" spacing={1}>
            <TextField select label="Send day" value={form.send_weekday} onChange={set('send_weekday')} size="small" fullWidth>
              {WEEKDAYS.map((day, index) => (
                <MenuItem key={day} value={index}>{day}</MenuItem>
              ))}
            </TextField>
            <TextField
              label="Time (New York)"
              type="time"
              value={form.send_time.slice(0, 5)}
              onChange={set('send_time')}
              size="small"
              fullWidth
              InputLabelProps={{ shrink: true }}
            />
          </Stack>
          {text('recipient', 'Send to (the Google Group)')}
          {text('test_recipient', 'Failure alerts go to')}
          <Stack direction="row" spacing={1}>
            {text('from_name', 'From name')}
            {text('subject', 'Subject')}
          </Stack>

          <Typography variant="overline">Weekly defaults (each week can change these)</Typography>
          {text('class_name', 'Class name')}
          <Stack direction="row" spacing={1}>
            <TextField label="Time" value={form.default_start_time} onChange={set('default_start_time')} size="small" sx={{ width: 120, flexShrink: 0 }} />
            {text('default_location', 'Location')}
          </Stack>
          {text('default_notice', 'Notice', 2)}
          {text('default_closing', 'Closing line', 2)}
          {text('default_no_milal_message', 'No Milal message', 2)}

          <Typography variant="overline">Every email</Typography>
          {text('ground_rules', 'Ground rules', 4, 'One rule per line. !!text!! shows red, ==text== is highlighted.')}
          {text('contacts', 'Contacts', 3, 'One per line, like "Larry: 201-543-3330".')}
          {text('verse', 'Verse', 2)}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={handleSave} disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
      </DialogActions>
    </Dialog>
  );
}
