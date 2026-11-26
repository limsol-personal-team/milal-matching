import {
  Alert, Box, Button, Chip, Dialog, DialogContent, DialogTitle, Divider, FormControlLabel, IconButton, List,
  ListItemButton, ListItemText, Stack, Switch, TextField, Tooltip, Typography, useMediaQuery, useTheme,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import { useAuth0 } from '@auth0/auth0-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { VolunteerHoursData } from '../types/modelSchema';
import { SERVICE_TYPE_LABELS, UserTypes } from '../utils/constants';
import { deleteUserData, getEmailAccounts, getUserData, getVolunteerHours, putUserData } from '../utils/serverFunctions';
import EmailAccountUpdate from './EmailAccountUpdate';
import { describeCheckins } from './EmailVolunteerDialog';
import VolunteerHoursUpdate from './VolunteerHoursUpdate';

interface Props {
  userType: UserTypes;
  personId: string | null;
  onClose: () => void;
  // Name/active changed or person deleted: the directory reloads
  onChanged: () => void;
  onToast: (message: string, severity?: 'success' | 'error') => void;
}

type Form = {
  first_name: string;
  last_name: string;
  dob: string;
  graduation_year: string;
  bonus_percentage: string;
  description: string;
  active: boolean;
};

const toForm = (person: any): Form => ({
  first_name: person.first_name || '',
  last_name: person.last_name || '',
  dob: person.dob ? String(person.dob).split('T')[0] : '',
  graduation_year: person.graduation_year != null ? String(person.graduation_year) : '',
  bonus_percentage: person.bonus_percentage != null ? String(person.bonus_percentage) : '',
  description: person.description || '',
  active: !!person.active,
});

const typeLabel = (type: string) => SERVICE_TYPE_LABELS[type]?.label || type;
const formatDay = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

function Stat({ label, value, detail }: { label: string; value: React.ReactNode; detail?: string }) {
  return (
    <Box sx={{ flex: 1, minWidth: 0 }}>
      <Typography variant="caption" color="text.secondary">{label}</Typography>
      <Typography variant="h6" sx={{ lineHeight: 1.2 }} noWrap>{value}</Typography>
      {detail && <Typography variant="caption" color="text.secondary">{detail}</Typography>}
    </Box>
  );
}

// One person: summary, editable details, and (volunteers) hours + linked emails. Replaces the old View/Update tabs
export default function PersonProfileDialog({ userType, personId, onClose, onChanged, onToast }: Props) {
  const { getAccessTokenSilently } = useAuth0();
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const isVolunteer = userType === UserTypes.Volunteers;

  const [person, setPerson] = useState<any>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [hours, setHours] = useState<VolunteerHoursData[]>([]);
  const [emails, setEmails] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [editingHours, setEditingHours] = useState<VolunteerHoursData | null>(null);
  const [editingEmail, setEditingEmail] = useState<any>(null);

  const load = useCallback(async (id: string) => {
    const token = await getAccessTokenSilently();
    const [personRes, hoursRes, emailsRes] = await Promise.all([
      getUserData(token, userType, `id=${id}`),
      isVolunteer ? getVolunteerHours(token, id) : Promise.resolve(null),
      isVolunteer ? getEmailAccounts(token, `user=${id}`) : Promise.resolve(null),
    ]);
    if (personRes.error || !personRes.data.length) {
      onToast("Couldn't load this person.", 'error');
      return;
    }
    setPerson(personRes.data[0]);
    setForm(toForm(personRes.data[0]));
    if (hoursRes && !hoursRes.error) setHours(hoursRes.data);
    if (emailsRes && !emailsRes.error) setEmails(emailsRes.data);
  }, [getAccessTokenSilently, userType, isVolunteer, onToast]);

  useEffect(() => {
    setPerson(null);
    setForm(null);
    setHours([]);
    setEmails([]);
    if (personId) load(personId);
  }, [personId, load]);

  const sortedHours = useMemo(
    () => [...hours].sort((a, b) => b.service_date.localeCompare(a.service_date)),
    [hours],
  );
  const saturdays = hours.filter((row) => row.service_type === 'saturday_agape').length;
  const dirty = !!person && !!form && JSON.stringify(form) !== JSON.stringify(toForm(person));
  const name = person ? `${person.first_name} ${person.last_name}` : '';
  const oftenWith: { name: string; count: number }[] = ((person?.recommended_match || []) as any[])
    .filter((match) => match.name !== 'Self')
    .slice(0, 3);

  const set = (key: keyof Form) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form!, [key]: key === 'active' ? event.target.checked : event.target.value });

  const save = async () => {
    if (!form || !personId) return;
    if (!form.first_name.trim() || !form.last_name.trim()) {
      onToast('First and last name are required.', 'error');
      return;
    }
    setSaving(true);
    const data: Record<string, any> = {
      first_name: form.first_name.trim(),
      last_name: form.last_name.trim(),
      dob: form.dob || null,
      description: form.description,
      active: form.active,
    };
    if (isVolunteer) {
      data.graduation_year = form.graduation_year ? Number(form.graduation_year) : null;
      data.bonus_percentage = form.bonus_percentage ? Number(form.bonus_percentage) : null;
    }
    const token = await getAccessTokenSilently();
    const res = await putUserData(token, personId, data, userType);
    setSaving(false);
    if (res.error) {
      onToast("Couldn't save. Check the fields and try again.", 'error');
      return;
    }
    onToast('Saved');
    onChanged();
    load(personId);
  };

  const handleClose = () => {
    if (dirty && !window.confirm('Discard your changes?')) return;
    onClose();
  };

  const handleDelete = async () => {
    if (!personId) return;
    const consequence = isVolunteer
      ? 'Their hours and emails are kept but unlinked (the emails go back to Volunteers → Emails).'
      : 'Their past attendance stays in the records without a name.';
    if (!window.confirm(`Delete ${name}? This can't be undone.\n\n${consequence}\n\nIf they've just stopped coming, turn off Active instead.`)) return;
    const token = await getAccessTokenSilently();
    const res = await deleteUserData(token, personId, userType);
    if (res.error) {
      onToast("Couldn't delete.", 'error');
      return;
    }
    onToast(`Deleted ${name}`);
    onChanged();
    onClose();
  };

  const copyHours = async () => {
    const rows = sortedHours.map((row) =>
      [new Date(row.service_date).toLocaleDateString(), typeLabel(row.service_type), row.hours, row.description || ''].join('\t'));
    try {
      await navigator.clipboard.writeText([['Date', 'Type', 'Hours', 'Description'].join('\t'), ...rows].join('\n'));
      onToast('Hours copied, paste into a spreadsheet');
    } catch {
      onToast("Couldn't copy in this browser.", 'error');
    }
  };

  const refreshAfterHoursChange = () => {
    onToast('Hours updated');
    if (personId) load(personId);
  };

  return (
    <Dialog open={!!personId} onClose={handleClose} fullScreen={fullScreen} fullWidth maxWidth="sm">
      <DialogTitle sx={{ pr: 6 }}>
        {name || 'Loading…'}
        {person && (
          <Chip
            size="small"
            label={person.active ? 'Active' : 'Inactive'}
            color={person.active ? 'success' : 'default'}
            variant="outlined"
            sx={{ ml: 1, verticalAlign: 'middle' }}
          />
        )}
        <IconButton onClick={handleClose} aria-label="close" sx={{ position: 'absolute', right: 8, top: 8 }}>
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      {person && form && (
        <DialogContent>
          {/* ---- Summary ---- */}
          {isVolunteer && (
            <Stack direction="row" spacing={2} sx={{ mb: 2 }}>
              <Stat
                label="Total hours"
                value={person.hours}
                detail={person.bonus_hours > 0 ? `incl. ${person.bonus_hours} bonus` : undefined}
              />
              <Stat label="Saturdays" value={saturdays} />
              <Stat label="Last served" value={sortedHours[0] ? formatDay(sortedHours[0].service_date).replace(/^\w+, /, '') : '—'} />
            </Stack>
          )}
          {oftenWith.length > 0 && (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Often with: {oftenWith.map((match) => `${match.name} (${match.count}×)`).join(', ')}
            </Typography>
          )}

          {/* ---- Details ---- */}
          <Typography variant="overline" color="text.secondary">Details</Typography>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Stack direction="row" spacing={1}>
              <TextField label="First name" value={form.first_name} onChange={set('first_name')} size="small" fullWidth inputProps={{ maxLength: 25 }} />
              <TextField label="Last name" value={form.last_name} onChange={set('last_name')} size="small" fullWidth inputProps={{ maxLength: 25 }} />
            </Stack>
            <Stack direction="row" spacing={1}>
              <TextField label="Date of birth" type="date" value={form.dob} onChange={set('dob')} size="small" fullWidth InputLabelProps={{ shrink: true }} />
              {isVolunteer && (
                <TextField label="HS grad year" type="number" value={form.graduation_year} onChange={set('graduation_year')} size="small" fullWidth />
              )}
            </Stack>
            {isVolunteer && (
              <TextField
                label="Bonus %"
                type="number"
                value={form.bonus_percentage}
                onChange={set('bonus_percentage')}
                size="small"
                inputProps={{ min: 0, max: 100 }}
                helperText="Extra hours on top of what they served, e.g. 10 = +10% (rounded up to the half hour)"
              />
            )}
            <TextField label="Notes" value={form.description} onChange={set('description')} size="small" multiline minRows={2} />
            <FormControlLabel
              control={<Switch checked={form.active} onChange={set('active')} />}
              label={
                <Box>
                  <Typography>Active</Typography>
                  <Typography variant="caption" color="text.secondary">
                    Off hides them from lists when "active only" is on. Nothing is deleted.
                  </Typography>
                </Box>
              }
            />
            {dirty && (
              <Stack direction="row" spacing={1} justifyContent="flex-end">
                <Button onClick={() => setForm(toForm(person))} disabled={saving}>Undo changes</Button>
                <Button variant="contained" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
              </Stack>
            )}
          </Stack>

          {/* ---- Volunteer: hours + emails ---- */}
          {isVolunteer && (
            <>
              <Divider sx={{ my: 2 }} />
              <Stack direction="row" alignItems="center">
                <Typography variant="overline" color="text.secondary" sx={{ flexGrow: 1 }}>
                  Hours ({hours.length})
                </Typography>
                {hours.length > 0 && (
                  <Tooltip title="Copy as a table">
                    <IconButton size="small" onClick={copyHours}><ContentCopyIcon fontSize="small" /></IconButton>
                  </Tooltip>
                )}
              </Stack>
              {hours.length === 0 ? (
                <Typography variant="body2" color="text.secondary">No hours yet. Link their check-in email below, or add hours on the Volunteer hours page.</Typography>
              ) : (
                <List dense disablePadding sx={{ maxHeight: 320, overflow: 'auto', border: 1, borderColor: 'divider', borderRadius: 1 }}>
                  {sortedHours.map((row) => (
                    <ListItemButton key={row.id} divider onClick={() => setEditingHours(row)}>
                      <ListItemText
                        primary={`${formatDay(row.service_date)} · ${typeLabel(row.service_type)}`}
                        secondary={row.description || undefined}
                      />
                      <Typography variant="body2" sx={{ ml: 1, whiteSpace: 'nowrap' }}>{row.hours} hrs</Typography>
                    </ListItemButton>
                  ))}
                </List>
              )}

              <Typography variant="overline" color="text.secondary" component="div" sx={{ mt: 2 }}>
                Emails ({emails.length})
              </Typography>
              {emails.length === 0 ? (
                <Alert severity="info" sx={{ py: 0 }}>
                  No email linked, so their check-ins don't count yet. Link one from Volunteers → Emails.
                </Alert>
              ) : (
                <List dense disablePadding sx={{ border: 1, borderColor: 'divider', borderRadius: 1 }}>
                  {emails.map((account) => (
                    <ListItemButton key={account.id} divider onClick={() => setEditingEmail(account)}>
                      <ListItemText
                        primary={account.email}
                        secondary={[account.display_name, account.checkin_count != null ? describeCheckins(account) : ''].filter(Boolean).join(' · ')}
                      />
                    </ListItemButton>
                  ))}
                </List>
              )}
            </>
          )}

          <Divider sx={{ my: 2 }} />
          <Button color="error" onClick={handleDelete} sx={{ mb: 1 }}>Delete {isVolunteer ? 'volunteer' : 'Milal friend'}</Button>
        </DialogContent>
      )}

      <VolunteerHoursUpdate
        hoursData={editingHours}
        open={!!editingHours}
        onClose={() => setEditingHours(null)}
        onUpdate={() => undefined}
        onSuccess={refreshAfterHoursChange}
        onError={() => onToast("Couldn't update the hours.", 'error')}
        onDelete={() => undefined}
      />
      <EmailAccountUpdate
        emailData={editingEmail}
        open={!!editingEmail}
        onClose={() => setEditingEmail(null)}
        onUpdate={() => undefined}
        onSuccess={() => {
          onToast('Email updated');
          if (personId) load(personId);
        }}
        onError={() => onToast("Couldn't update the email.", 'error')}
        volunteerName={name}
        onDelinked={() => {
          onToast('Email delinked');
          if (personId) load(personId);
        }}
      />
    </Dialog>
  );
}
