import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Paper, Stack, Switch,
  Typography,
} from '@mui/material';
import { useAuth0 } from '@auth0/auth0-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useActiveFilter } from '../providers/activeFilterProvider';
import { ACTIVE_FILTER_QUERY } from '../utils/constants';
import { getEmailAccounts, getVolunteerListLightweight, sendVolunteerReport } from '../utils/serverFunctions';
import DateRangeField, { DateRangeValue, formatDateRange } from './DateRangeField';
import VolunteerChecklist, { ChecklistPerson } from './VolunteerChecklist';

type Result =
  | { kind: 'sent'; sent: string[]; failed: { name: string; reason: string }[]; emails: number }
  | { kind: 'error'; details: string[] };

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

// Emails each selected volunteer a PDF of their hours (to every linked email)
export default function Report() {
  const { getAccessTokenSilently } = useAuth0();
  const { showActiveOnly } = useActiveFilter();

  const [people, setPeople] = useState<ChecklistPerson[]>([]);
  const [emailsByVolunteer, setEmailsByVolunteer] = useState<Map<string, string[]> | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [range, setRange] = useState<DateRangeValue>({ start: '', end: '' });
  const [attachLogs, setAttachLogs] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    (async () => {
      const token = await getAccessTokenSilently();
      const [volunteers, emails] = await Promise.all([
        getVolunteerListLightweight(token, showActiveOnly ? ACTIVE_FILTER_QUERY : undefined),
        getEmailAccounts(token, 'user__isnull=false'),
      ]);
      if (!volunteers.error) {
        setPeople(
          volunteers.data
            .map(({ id, first_name, last_name }: any) => ({ id, name: `${first_name} ${last_name}`.trim() }))
            .sort((a: ChecklistPerson, b: ChecklistPerson) => a.name.localeCompare(b.name)),
        );
      }
      if (!emails.error) {
        const map = new Map<string, string[]>();
        emails.data.forEach((account: any) => map.set(account.user, [...(map.get(account.user) || []), account.email]));
        setEmailsByVolunteer(map);
      }
    })();
  }, [getAccessTokenSilently, showActiveOnly]);

  const names = useMemo(() => new Map(people.map((person) => [person.id, person.name])), [people]);
  // Reports go to linked emails, so volunteers without one would just fail
  const noEmail = useMemo(() => {
    const notes: Record<string, string> = {};
    if (emailsByVolunteer) {
      people.forEach((person) => {
        if (!emailsByVolunteer.has(person.id)) notes[person.id] = 'No email linked, can\'t send';
      });
    }
    return notes;
  }, [people, emailsByVolunteer]);

  const sendable = selectedIds.filter((id) => !noEmail[id]);
  const skipped = selectedIds.filter((id) => noEmail[id]);
  const emailCount = sendable.reduce((total, id) => total + (emailsByVolunteer?.get(id)?.length || 0), 0);
  const rangeLabel = range.start || range.end ? formatDateRange(range) : 'all time';

  const send = async () => {
    setSending(true);
    setResult(null);
    const token = await getAccessTokenSilently();
    const res = await sendVolunteerReport(token, sendable, attachLogs, range.start || undefined, range.end || undefined);
    setSending(false);
    setConfirming(false);
    if (res.error) {
      const body = (res.error as any)?.response?.data;
      setResult({ kind: 'error', details: body?.details || [body?.error || 'The server didn\'t respond.'] });
      return;
    }
    setResult({
      kind: 'sent',
      sent: res.data.successful_volunteers || [],
      failed: (res.data.failed_volunteers || []).map(([reason, name]: [string, string]) => ({ name, reason })),
      emails: res.data.total_emails_sent || 0,
    });
    setSelectedIds([]);
  };

  return (
    <Box sx={{ maxWidth: 720 }}>
      <Typography variant="h6">Send hour reports</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Each volunteer gets a PDF of their hours (bonus included) at every email linked to them.
      </Typography>

      <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
        <Typography variant="overline" color="text.secondary" component="div">1 · Hours from</Typography>
        <DateRangeField label="Dates" value={range} onChange={setRange} allowEmpty emptyLabel="All time" size="small" fullWidth />
        <FormControlLabel
          sx={{ mt: 1 }}
          control={<Switch checked={attachLogs} onChange={(event) => setAttachLogs(event.target.checked)} />}
          label={<Typography variant="body2">Also attach a text log of every entry</Typography>}
        />
      </Paper>

      <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
        <Typography variant="overline" color="text.secondary" component="div">2 · Volunteers</Typography>
        <VolunteerChecklist people={people} selectedIds={selectedIds} onChange={setSelectedIds} notes={noEmail} />
      </Paper>

      <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }}>
          <Box sx={{ flexGrow: 1 }}>
            <Typography fontWeight={600}>
              {sendable.length ? `${plural(sendable.length, 'report')} → ${plural(emailCount, 'email')}` : 'No one selected yet'}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Hours from {rangeLabel}{skipped.length ? ` · ${skipped.length} skipped (no email)` : ''}
            </Typography>
          </Box>
          <Button variant="contained" size="large" disabled={!sendable.length || sending} onClick={() => setConfirming(true)}>
            Review & send
          </Button>
        </Stack>
      </Paper>

      {result?.kind === 'sent' && (
        <Alert severity={result.failed.length ? 'warning' : 'success'} onClose={() => setResult(null)}>
          Sent {plural(result.sent.length, 'report')} ({plural(result.emails, 'email')}).
          {result.failed.length > 0 && (
            <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2 }}>
              {result.failed.map((failure) => <li key={failure.name}>{failure.name}: {failure.reason}</li>)}
            </Box>
          )}
        </Alert>
      )}
      {result?.kind === 'error' && (
        <Alert severity="error" onClose={() => setResult(null)}>
          Nothing was sent.
          <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2 }}>
            {result.details.map((detail, i) => <li key={i}>{detail}</li>)}
          </Box>
        </Alert>
      )}

      <Dialog open={confirming} onClose={() => !sending && setConfirming(false)} fullWidth maxWidth="xs">
        <DialogTitle>Email {plural(sendable.length, 'report')}?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ mb: 1 }}>
            Hours from {rangeLabel}{attachLogs ? ', with the entry log attached' : ''}. Goes to {plural(emailCount, 'email address')}.
          </Typography>
          {skipped.length > 0 && (
            <Alert severity="warning" sx={{ mb: 1 }}>
              Skipping {skipped.map((id) => names.get(id)).join(', ')}: no email linked.
            </Alert>
          )}
          <Typography variant="body2" color="text.secondary">
            {sendable.map((id) => names.get(id)).join(', ')}
          </Typography>
          {sending && sendable.length > 5 && (
            <Typography variant="body2" sx={{ mt: 1 }}>Building PDFs takes a few seconds each. Keep this open.</Typography>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirming(false)} disabled={sending}>Back</Button>
          <Button variant="contained" onClick={send} disabled={sending}>{sending ? 'Sending…' : 'Send'}</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
