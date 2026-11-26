import {
  Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, InputAdornment, List,
  ListItem, ListItemButton, ListItemText, Paper, Snackbar, Stack, TextField, Tooltip, Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { useAuth0 } from '@auth0/auth0-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useActiveFilter } from '../providers/activeFilterProvider';
import { ACTIVE_FILTER_QUERY, SERVICE_TYPE_LABELS } from '../utils/constants';
import {
  deleteVolunteerHoursBulk, getVolunteerHoursQuery, getVolunteerListLightweight, postVolunteerHoursBulkCreate,
} from '../utils/serverFunctions';
import { toDateString } from './DateRangeField';
import VolunteerChecklist, { ChecklistPerson } from './VolunteerChecklist';

// Manual hours for anything outside Saturday check-in. Saturday Agape is last: check-ins create those
const TYPE_ORDER = ['other', 'orientation', 'saturday_agape', 'backfill'];
// Types listed under "Recent events" (Saturday Agape rows are mostly check-ins, so they'd drown the list)
const EVENT_TYPES = ['other', 'orientation', 'backfill'];
const HOUR_PRESETS = [1, 2, 3, 4.5, 8];
const RECENT_MONTHS = 12;

interface HoursRecord {
  id: string;
  service_type: string;
  service_date: string;
  hours: number;
  description: string;
  volunteer: string | null;
}

interface EventGroup {
  key: string;
  serviceType: string;
  date: string; // YYYY-MM-DD, local
  description: string;
  records: HoursRecord[];
}

type Toast = { message: string; severity: 'success' | 'error'; undoIds?: string[] };

const emptyEvent = () => ({ serviceType: 'other', description: '', date: toDateString(new Date()), hours: '' });

// Noon local time on that day, with the browser's offset, so the date can't shift a day in any time zone
const toServiceDateTime = (date: string) => {
  const [year, month, day] = date.split('-').map(Number);
  const offset = -new Date(year, month - 1, day, 12).getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, '0');
  return `${date}T12:00:00${sign}${pad(offset / 60)}:${pad(offset % 60)}`;
};

const formatDate = (date: string) => {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
};

const formatHours = (hours: number) => `${hours} ${hours === 1 ? 'hr' : 'hrs'}`;

const groupKey = (serviceType: string, date: string, description: string) =>
  `${serviceType}|${date}|${description.trim().toLowerCase()}`;

const hoursLabel = (records: HoursRecord[]) => {
  const values = Array.from(new Set(records.map((record) => record.hours))).sort((a, b) => a - b);
  return values.length === 1 ? formatHours(values[0]) : `${values[0]}–${values[values.length - 1]} hrs`;
};

export default function HoursCreate() {
  const { getAccessTokenSilently } = useAuth0();
  const { showActiveOnly } = useActiveFilter();
  const topRef = useRef<HTMLDivElement>(null);

  const [event, setEvent] = useState(emptyEvent);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [pickable, setPickable] = useState<ChecklistPerson[]>([]);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [recent, setRecent] = useState<HoursRecord[]>([]);
  const [showErrors, setShowErrors] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [openGroupKey, setOpenGroupKey] = useState<string | null>(null);
  const [toast, setToastState] = useState<Toast | null>(null);
  const [toastOpen, setToastOpen] = useState(false);
  const setToast = (next: Toast) => {
    setToastState(next);
    setToastOpen(true);
  };

  const loadVolunteers = useCallback(async () => {
    const token = await getAccessTokenSilently();
    // Names for every volunteer (old entries may belong to inactive ones); the picker follows the active filter
    const [all, active] = await Promise.all([
      getVolunteerListLightweight(token),
      showActiveOnly ? getVolunteerListLightweight(token, ACTIVE_FILTER_QUERY) : Promise.resolve(null),
    ]);
    if (all.error) return;
    const toPerson = ({ id, first_name, last_name }: any): ChecklistPerson => ({ id, name: `${first_name} ${last_name}`.trim() });
    const people: ChecklistPerson[] = all.data.map(toPerson);
    setNames(new Map(people.map((person) => [person.id, person.name])));
    const list = active && !active.error ? active.data.map(toPerson) : people;
    setPickable([...list].sort((a: ChecklistPerson, b: ChecklistPerson) => a.name.localeCompare(b.name)));
  }, [getAccessTokenSilently, showActiveOnly]);

  const loadRecent = useCallback(async () => {
    const token = await getAccessTokenSilently();
    const since = new Date();
    since.setMonth(since.getMonth() - RECENT_MONTHS);
    const res = await getVolunteerHoursQuery(token, `service_type__in=${EVENT_TYPES.join(',')}&service_date__gte=${toDateString(since)}T00:00:00`);
    if (!res.error) setRecent(res.data);
  }, [getAccessTokenSilently]);

  useEffect(() => {
    loadVolunteers();
  }, [loadVolunteers]);
  useEffect(() => {
    loadRecent();
  }, [loadRecent]);

  const groups = useMemo(() => {
    const byKey = new Map<string, EventGroup>();
    recent.forEach((record) => {
      const date = toDateString(new Date(record.service_date));
      const key = groupKey(record.service_type, date, record.description || '');
      if (!byKey.has(key)) {
        byKey.set(key, { key, serviceType: record.service_type, date, description: record.description || '', records: [] });
      }
      byKey.get(key)!.records.push(record);
    });
    return Array.from(byKey.values()).sort((a, b) => b.date.localeCompare(a.date) || a.description.localeCompare(b.description));
  }, [recent]);

  const nameOf = (id: string | null) => (id && names.get(id)) || 'Unlinked check-in';

  // Who already has hours for the event being entered (same type, day and name)
  const alreadyAdded = useMemo(() => {
    const group = groups.find((g) => g.key === groupKey(event.serviceType, event.date, event.description));
    const notes: Record<string, string> = {};
    group?.records.forEach((record) => {
      if (record.volunteer) notes[record.volunteer] = `Already has ${formatHours(record.hours)} for this event`;
    });
    return notes;
  }, [groups, event]);

  const hours = Number(event.hours);
  const errors = {
    description: event.serviceType === 'other' && !event.description.trim() ? 'Name the event (it shows on the volunteer\'s hours log)' : '',
    date: !event.date ? 'Pick a date' : '',
    hours: !event.hours || !(hours > 0) || hours > 24 ? 'Enter hours between 0 and 24' : '',
    volunteers: selectedIds.length === 0 ? 'Pick at least one volunteer' : '',
  };
  const valid = !Object.values(errors).some(Boolean);
  const duplicates = selectedIds.filter((id) => alreadyAdded[id]);
  const typeLabel = (type: string) => SERVICE_TYPE_LABELS[type]?.label || type;

  const update = (changes: Partial<ReturnType<typeof emptyEvent>>) => setEvent({ ...event, ...changes });

  const review = () => {
    setShowErrors(true);
    if (valid) setConfirming(true);
  };

  const submit = async () => {
    setBusy(true);
    const token = await getAccessTokenSilently();
    const res = await postVolunteerHoursBulkCreate(token, {
      volunteer_ids: selectedIds,
      service_type: event.serviceType,
      service_date: toServiceDateTime(event.date),
      hours,
      description: event.description.trim(),
    });
    setBusy(false);
    setConfirming(false);
    if (res.error) {
      setToast({ message: "Couldn't add the hours. Nothing was saved, try again.", severity: 'error' });
      return;
    }
    const count = selectedIds.length;
    setToast({
      message: `Added ${formatHours(hours)} for ${count} volunteer${count === 1 ? '' : 's'}`,
      severity: 'success',
      undoIds: res.data.map((record: HoursRecord) => record.id),
    });
    // Keep the event so more people can be added to it; clear who was picked
    setSelectedIds([]);
    setShowErrors(false);
    loadRecent();
  };

  const deleteRecords = async (ids: string[], message: string) => {
    const token = await getAccessTokenSilently();
    const res = await deleteVolunteerHoursBulk(token, ids);
    if (res.error) setToast({ message: "Couldn't delete. Try again.", severity: 'error' });
    else setToast({ message, severity: 'success' });
    loadRecent();
  };

  const undo = async () => {
    if (!toast?.undoIds) return;
    setToastOpen(false);
    await deleteRecords(toast.undoIds, 'Undone, those hours were removed');
  };

  const addMoreTo = (group: EventGroup) => {
    setEvent({
      serviceType: group.serviceType,
      description: group.description,
      date: group.date,
      hours: String(group.records[0]?.hours ?? ''),
    });
    setSelectedIds([]);
    setOpenGroupKey(null);
    topRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const openGroup = groups.find((group) => group.key === openGroupKey) || null;
  const hint = SERVICE_TYPE_LABELS[event.serviceType]?.hint;

  return (
    <Box ref={topRef} sx={{ maxWidth: 720 }}>
      <Typography variant="h6">Add hours</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        For events outside Saturday check-in. Saturday hours are added automatically when volunteers scan the QR code.
      </Typography>

      {/* ---- 1. The event ---- */}
      <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
        <Typography variant="overline" color="text.secondary">1 · Event</Typography>
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ mb: 0.5 }}>
          {TYPE_ORDER.map((type) => (
            <Chip
              key={type}
              label={typeLabel(type)}
              color={event.serviceType === type ? 'primary' : 'default'}
              variant={event.serviceType === type ? 'filled' : 'outlined'}
              onClick={() => update({ serviceType: type })}
            />
          ))}
        </Stack>
        {hint && <Typography variant="caption" color="text.secondary">{hint}</Typography>}
        <Stack spacing={2} sx={{ mt: 2 }}>
          <TextField
            label={event.serviceType === 'other' ? 'Event name' : 'Description (optional)'}
            placeholder={event.serviceType === 'other' ? 'e.g. Christmas party, Milal Camp 2026' : ''}
            value={event.description}
            onChange={(e) => update({ description: e.target.value })}
            error={showErrors && !!errors.description}
            helperText={(showErrors && errors.description) || 'Shows on the volunteer\'s hours log and report'}
            fullWidth
          />
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              label="Date"
              type="date"
              value={event.date}
              onChange={(e) => update({ date: e.target.value })}
              InputLabelProps={{ shrink: true }}
              error={showErrors && !!errors.date}
              helperText={showErrors && errors.date}
              sx={{ minWidth: 200 }}
            />
            <Box sx={{ flexGrow: 1 }}>
              <TextField
                label="Hours each"
                type="number"
                value={event.hours}
                onChange={(e) => update({ hours: e.target.value })}
                inputProps={{ min: 0, max: 24, step: 0.5, inputMode: 'decimal' }}
                InputProps={{ endAdornment: <InputAdornment position="end">hrs</InputAdornment> }}
                error={showErrors && !!errors.hours}
                helperText={showErrors && errors.hours}
                fullWidth
              />
              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ mt: 1 }}>
                {HOUR_PRESETS.map((preset) => (
                  <Chip
                    key={preset}
                    size="small"
                    label={preset}
                    variant={hours === preset ? 'filled' : 'outlined'}
                    color={hours === preset ? 'primary' : 'default'}
                    onClick={() => update({ hours: String(preset) })}
                  />
                ))}
              </Stack>
            </Box>
          </Stack>
        </Stack>
      </Paper>

      {/* ---- 2. Who ---- */}
      <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
        <Typography variant="overline" color="text.secondary">2 · Volunteers</Typography>
        <VolunteerChecklist people={pickable} selectedIds={selectedIds} onChange={setSelectedIds} notes={alreadyAdded} />
        {showErrors && errors.volunteers && <Typography variant="caption" color="error">{errors.volunteers}</Typography>}
      </Paper>

      {/* ---- 3. Review ---- */}
      <Paper variant="outlined" sx={{ p: 2, mb: 4 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }}>
          <Box sx={{ flexGrow: 1 }}>
            <Typography fontWeight={600}>
              {selectedIds.length > 0 && hours > 0
                ? `${formatHours(hours)} × ${selectedIds.length} volunteer${selectedIds.length === 1 ? '' : 's'}`
                : 'Nothing to add yet'}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {[typeLabel(event.serviceType), event.description.trim(), event.date && formatDate(event.date)].filter(Boolean).join(' · ')}
            </Typography>
          </Box>
          <Button variant="contained" size="large" onClick={review} disabled={busy}>Review & add</Button>
        </Stack>
      </Paper>

      {/* ---- Recent events ---- */}
      <Typography variant="h6">Recent events</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        Hours added here in the last {RECENT_MONTHS} months (special events, orientation, backfill). Tap one to see who, add more people, or fix mistakes.
      </Typography>
      <Paper variant="outlined">
        <List disablePadding>
          {groups.map((group) => (
            <ListItemButton key={group.key} divider onClick={() => setOpenGroupKey(group.key)} sx={{ minHeight: 56 }}>
              <ListItemText
                primary={group.description || typeLabel(group.serviceType)}
                secondary={`${formatDate(group.date)} · ${typeLabel(group.serviceType)} · ${hoursLabel(group.records)}`}
              />
              <Chip label={`${group.records.length} ${group.records.length === 1 ? 'person' : 'people'}`} size="small" />
            </ListItemButton>
          ))}
          {groups.length === 0 && (
            <Typography color="text.secondary" sx={{ p: 2, textAlign: 'center' }}>No event hours in the last {RECENT_MONTHS} months.</Typography>
          )}
        </List>
      </Paper>

      {/* ---- Confirm ---- */}
      <Dialog open={confirming} onClose={() => !busy && setConfirming(false)} fullWidth maxWidth="xs">
        <DialogTitle>Add {formatHours(hours)} for {selectedIds.length} volunteer{selectedIds.length === 1 ? '' : 's'}?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ mb: 1 }}>
            {[typeLabel(event.serviceType), event.description.trim(), event.date && formatDate(event.date)].filter(Boolean).join(' · ')}
          </Typography>
          {duplicates.length > 0 && (
            <Alert severity="warning" sx={{ mb: 1 }}>
              {duplicates.length === 1 ? `${nameOf(duplicates[0])} already has` : `${duplicates.length} of them already have`} hours
              for this event. They'll get a second entry.
            </Alert>
          )}
          <Typography variant="body2" color="text.secondary">
            {selectedIds.map(nameOf).sort().join(', ')}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirming(false)} disabled={busy}>Back</Button>
          <Button variant="contained" onClick={submit} disabled={busy}>{busy ? 'Adding…' : 'Add hours'}</Button>
        </DialogActions>
      </Dialog>

      {/* ---- One event's entries ---- */}
      <Dialog open={!!openGroup} onClose={() => setOpenGroupKey(null)} fullWidth maxWidth="xs">
        {openGroup && (
          <>
            <DialogTitle sx={{ pb: 0.5 }}>
              {openGroup.description || typeLabel(openGroup.serviceType)}
              <Typography variant="body2" color="text.secondary">
                {formatDate(openGroup.date)} · {typeLabel(openGroup.serviceType)} · {hoursLabel(openGroup.records)}
              </Typography>
            </DialogTitle>
            <DialogContent sx={{ px: 1 }}>
              <List dense>
                {[...openGroup.records]
                  .sort((a, b) => nameOf(a.volunteer).localeCompare(nameOf(b.volunteer)))
                  .map((record) => (
                    <ListItem
                      key={record.id}
                      secondaryAction={
                        <Tooltip title="Remove this person's hours">
                          <IconButton
                            edge="end"
                            onClick={() => {
                              if (window.confirm(`Remove ${nameOf(record.volunteer)}'s ${formatHours(record.hours)}?`)) {
                                deleteRecords([record.id], `Removed ${nameOf(record.volunteer)}`);
                              }
                            }}
                          >
                            <CloseIcon />
                          </IconButton>
                        </Tooltip>
                      }
                    >
                      <ListItemText primary={nameOf(record.volunteer)} secondary={formatHours(record.hours)} />
                    </ListItem>
                  ))}
              </List>
            </DialogContent>
            <DialogActions sx={{ flexWrap: 'wrap', gap: 1 }}>
              <Button
                color="error"
                onClick={() => {
                  const count = openGroup.records.length;
                  if (window.confirm(`Delete this event's hours for all ${count} ${count === 1 ? 'person' : 'people'}?`)) {
                    deleteRecords(openGroup.records.map((record) => record.id), 'Event hours deleted');
                    setOpenGroupKey(null);
                  }
                }}
              >
                Delete all
              </Button>
              <Box sx={{ flexGrow: 1 }} />
              <Button onClick={() => setOpenGroupKey(null)}>Close</Button>
              <Button variant="contained" onClick={() => addMoreTo(openGroup)}>Add people</Button>
            </DialogActions>
          </>
        )}
      </Dialog>

      <Snackbar
        open={toastOpen}
        autoHideDuration={toast?.undoIds ? 10000 : 4000}
        onClose={(_, reason) => reason !== 'clickaway' && setToastOpen(false)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        {toast ? (
          <Alert
            severity={toast.severity}
            variant="filled"
            onClose={() => setToastOpen(false)}
            action={toast.undoIds ? <Button color="inherit" size="small" onClick={undo}>Undo</Button> : undefined}
          >
            {toast.message}
          </Alert>
        ) : undefined}
      </Snackbar>
    </Box>
  );
}
