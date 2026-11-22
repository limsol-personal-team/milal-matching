import {
  Button, Dialog, DialogActions, DialogContent, DialogTitle, Divider, List, ListItem, ListItemText, Paper,
  Stack, TextField, Typography,
} from '@mui/material';
import { useAuth0 } from '@auth0/auth0-react';
import React, { useEffect, useState } from 'react';
import { BoardPerson } from '../types/modelSchema';
import { UserTypes } from '../utils/constants';
import { getVolunteerListLightweight, patchEmailAccounts, postUserData } from '../utils/serverFunctions';
import { NO_AUTOCORRECT_INPUT_PROPS } from './SearchScrollList';

export interface UnlinkedEmail {
  id: string;
  email: string;
  display_name: string;
  checkin_count?: number;
  total_hours?: number | null;
}

// 'both' = search existing + create new (Matching V2 set up); 'link' / 'create' = one action (Unlinked emails tab)
export type EmailVolunteerMode = 'both' | 'link' | 'create';

interface EmailVolunteerDialogProps {
  email: UnlinkedEmail | null;
  mode: EmailVolunteerMode;
  // Ask before linking, spelling out how many check-ins/hours move to the volunteer
  confirmLink?: boolean;
  onClose: () => void;
  onDone: (volunteer: BoardPerson) => void;
  onError: () => void;
}

const fullName = (person: BoardPerson) => `${person.first_name} ${person.last_name}`;

// "Chris Ryu" -> { first: "Chris", last: "Ryu" }; extra words go to the first name
const splitDisplayName = (displayName: string) => {
  const parts = displayName.trim().split(/\s+/);
  if (parts.length < 2) return { first: parts[0] || '', last: '' };
  return { first: parts.slice(0, -1).join(' '), last: parts[parts.length - 1] };
};

const isValidGraduationYear = (value: string) => {
  if (!value) return true;
  const year = Number(value);
  return /^\d{4}$/.test(value) && year >= 1950 && year <= new Date().getFullYear() + 10;
};

export const describeCheckins = (email: { checkin_count?: number; total_hours?: number | null }) => {
  const count = email.checkin_count || 0;
  return `${count} check-in${count === 1 ? '' : 's'} (${email.total_hours || 0} hrs)`;
};

export default function EmailVolunteerDialog({ email, mode, confirmLink = false, onClose, onDone, onError }: EmailVolunteerDialogProps) {
  const { getAccessTokenSilently } = useAuth0();
  const [allVolunteers, setAllVolunteers] = useState<BoardPerson[] | null>(null);
  const [search, setSearch] = useState('');
  const [name, setName] = useState({ first: '', last: '' });
  const [graduationYear, setGraduationYear] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!email) return;
    setSearch('');
    setGraduationYear('');
    setName(splitDisplayName(email.display_name || email.email.split('@')[0]));
    if (mode === 'create') return;
    // All volunteers (incl. inactive) so returning volunteers with a new email are linked, not duplicated
    const loadVolunteers = async () => {
      const authToken = await getAccessTokenSilently();
      const res = await getVolunteerListLightweight(authToken);
      if (!res.error) setAllVolunteers(res.data);
    };
    loadVolunteers();
  }, [email, mode, getAccessTokenSilently]);

  if (!email) return null;

  const query = search.trim().toLowerCase();
  const searchResults = query && allVolunteers
    ? allVolunteers
        .filter((v) => fullName(v).toLowerCase().includes(query))
        .sort((a, b) => a.first_name.localeCompare(b.first_name) || a.last_name.localeCompare(b.last_name))
        .slice(0, 8)
    : [];
  const graduationYearValid = isValidGraduationYear(graduationYear);
  const canCreate = !!name.first.trim() && !!name.last.trim() && graduationYearValid && !busy;

  // Linking makes the server move this email's check-in hours onto the volunteer
  const handleLink = async (volunteer: BoardPerson) => {
    if (busy) return;
    if (confirmLink && !window.confirm(`Link ${email.email} to ${fullName(volunteer)}?\n\n${describeCheckins(email)} will be credited to ${fullName(volunteer)}.`)) {
      return;
    }
    setBusy(true);
    const authToken = await getAccessTokenSilently();
    const res = await patchEmailAccounts(authToken, email.id, { user: volunteer.id });
    setBusy(false);
    res.error ? onError() : onDone(volunteer);
  };

  const handleCreate = async () => {
    if (!canCreate) return;
    setBusy(true);
    const authToken = await getAccessTokenSilently();
    const created = await postUserData(
      authToken,
      {
        first_name: name.first.trim(),
        last_name: name.last.trim(),
        ...(graduationYear ? { graduation_year: Number(graduationYear) } : {}),
      },
      UserTypes.Volunteers
    );
    if (created.error) {
      setBusy(false);
      onError();
      return;
    }
    const linked = await patchEmailAccounts(authToken, email.id, { user: created.data.id });
    setBusy(false);
    linked.error ? onError() : onDone(created.data);
  };

  const title = {
    both: `Set up ${email.display_name || 'new volunteer'}`,
    link: 'Link to existing volunteer',
    create: 'Create volunteer',
  }[mode];

  return (
    <Dialog open onClose={() => !busy && onClose()} fullWidth>
      <DialogTitle sx={{ pb: 0.5 }}>{title}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary">
          {mode !== 'both' && email.display_name ? `${email.display_name} · ` : ''}{email.email}
          {email.checkin_count !== undefined && ` · ${describeCheckins(email)}`}
        </Typography>

        {mode !== 'create' && (
          <>
            {mode === 'both' && (
              <Typography variant="overline" sx={{ display: 'block', mt: 2, fontWeight: 700, letterSpacing: 0.8 }}>
                Already a volunteer?
              </Typography>
            )}
            <TextField
              placeholder="Search volunteers by name"
              type="search"
              size="small"
              fullWidth
              autoFocus={mode === 'link'}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              inputProps={NO_AUTOCORRECT_INPUT_PROPS}
              sx={{ mt: mode === 'both' ? 0 : 2, mb: 1 }}
            />
            {!allVolunteers ? (
              <Typography variant="body2" color="text.secondary">Loading volunteers…</Typography>
            ) : searchResults.length > 0 ? (
              <Paper variant="outlined" sx={{ borderRadius: 2, overflow: 'hidden' }}>
                <List disablePadding>
                  {searchResults.map((v, i) => (
                    <ListItem
                      key={v.id}
                      divider={i < searchResults.length - 1}
                      secondaryAction={
                        <Button size="small" variant="outlined" disabled={busy} onClick={() => handleLink(v)}>
                          Link
                        </Button>
                      }
                    >
                      <ListItemText primary={fullName(v)} />
                    </ListItem>
                  ))}
                </List>
              </Paper>
            ) : (
              <Typography variant="body2" color="text.secondary">
                {query ? 'No volunteers found.' : 'Type a name to find an existing volunteer, including inactive ones.'}
              </Typography>
            )}
          </>
        )}

        {mode === 'both' && <Divider sx={{ my: 2.5 }}>or create new</Divider>}

        {mode !== 'link' && (
          <Stack spacing={2} sx={{ mt: mode === 'create' ? 2 : 0 }}>
            <TextField
              label="First name"
              size="small"
              value={name.first}
              onChange={(e) => setName({ ...name, first: e.target.value })}
              inputProps={{ ...NO_AUTOCORRECT_INPUT_PROPS, maxLength: 25 }}
            />
            <TextField
              label="Last name"
              size="small"
              value={name.last}
              onChange={(e) => setName({ ...name, last: e.target.value })}
              inputProps={{ ...NO_AUTOCORRECT_INPUT_PROPS, maxLength: 25 }}
            />
            <TextField
              label="Graduation year (optional)"
              size="small"
              placeholder={String(new Date().getFullYear() + 2)}
              value={graduationYear}
              onChange={(e) => setGraduationYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
              error={!graduationYearValid}
              helperText={graduationYearValid ? 'High school graduation year' : 'Enter a 4-digit year'}
              inputProps={{ inputMode: 'numeric', pattern: '[0-9]*' }}
            />
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>Cancel</Button>
        {mode !== 'link' && (
          <Button variant="contained" onClick={handleCreate} disabled={!canCreate}>
            {mode === 'both' ? 'Create & match' : 'Create & link'}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
