import {
  Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, useMediaQuery, useTheme,
} from '@mui/material';
import { useAuth0 } from '@auth0/auth0-react';
import React, { useEffect, useState } from 'react';
import { UserTypes } from '../utils/constants';
import { getEmailAccounts, patchEmailAccounts, postEmailAccount, postUserData } from '../utils/serverFunctions';
import { NO_AUTOCORRECT_INPUT_PROPS } from './SearchScrollList';

interface Props {
  open: boolean;
  userType: UserTypes;
  // Names already in the directory, for the "already exists" warning
  existingNames: string[];
  onClose: () => void;
  onCreated: (person: { id: string; name: string }, note?: string) => void;
  onError: (message: string) => void;
}

const empty = { first_name: '', last_name: '', email: '', dob: '', graduation_year: '', description: '' };

export default function PersonCreateDialog({ open, userType, existingNames, onClose, onCreated, onError }: Props) {
  const { getAccessTokenSilently } = useAuth0();
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const isVolunteer = userType === UserTypes.Volunteers;
  const noun = isVolunteer ? 'volunteer' : 'Milal friend';

  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(empty);
      setShowErrors(false);
    }
  }, [open]);

  const set = (key: keyof typeof empty) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [key]: event.target.value });

  const fullName = `${form.first_name.trim()} ${form.last_name.trim()}`.toLowerCase();
  const duplicate = form.first_name.trim() && form.last_name.trim()
    && existingNames.some((name) => name.toLowerCase() === fullName);
  const email = form.email.trim().toLowerCase();
  const emailInvalid = !!email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const valid = form.first_name.trim() && form.last_name.trim() && !emailInvalid;

  // Links an existing check-in email (its past hours follow), or creates the email already linked
  const linkEmail = async (token: string, volunteerId: string): Promise<string | undefined> => {
    const existing = await getEmailAccounts(token, `email__iexact=${encodeURIComponent(email)}`);
    if (existing.error) return "the email wasn't linked (couldn't check it). Link it from the Emails tab.";
    const account = existing.data[0];
    if (account?.user) return `${email} already belongs to ${account.volunteer_name || 'another volunteer'}, so it wasn't linked.`;
    const res = account
      ? await patchEmailAccounts(token, account.id, { user: volunteerId })
      : await postEmailAccount(token, { email, display_name: '', user: volunteerId });
    if (res.error) return "the email wasn't linked. Link it from the Emails tab.";
    return account ? `Linked ${email} and its past check-ins.` : undefined;
  };

  const submit = async () => {
    setShowErrors(true);
    if (!valid) return;
    setBusy(true);
    const token = await getAccessTokenSilently();
    const data: Record<string, any> = {
      first_name: form.first_name.trim(),
      last_name: form.last_name.trim(),
      description: form.description.trim(),
      dob: form.dob || null,
    };
    if (isVolunteer) data.graduation_year = form.graduation_year ? Number(form.graduation_year) : null;
    const res = await postUserData(token, data, userType);
    if (res.error) {
      setBusy(false);
      onError(`Couldn't add the ${noun}. Check the fields and try again.`);
      return;
    }
    const note = isVolunteer && email ? await linkEmail(token, res.data.id) : undefined;
    setBusy(false);
    onCreated({ id: res.data.id, name: `${data.first_name} ${data.last_name}` }, note);
  };

  return (
    <Dialog open={open} onClose={() => !busy && onClose()} fullScreen={fullScreen} fullWidth maxWidth="xs">
      <DialogTitle>Add {noun}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Stack direction="row" spacing={1}>
            <TextField
              label="First name"
              value={form.first_name}
              onChange={set('first_name')}
              required
              autoFocus
              fullWidth
              inputProps={{ ...NO_AUTOCORRECT_INPUT_PROPS, autoCapitalize: 'words', maxLength: 25 }}
              error={showErrors && !form.first_name.trim()}
            />
            <TextField
              label="Last name"
              value={form.last_name}
              onChange={set('last_name')}
              required
              fullWidth
              inputProps={{ ...NO_AUTOCORRECT_INPUT_PROPS, autoCapitalize: 'words', maxLength: 25 }}
              error={showErrors && !form.last_name.trim()}
            />
          </Stack>
          {duplicate && (
            <Alert severity="warning">
              A {noun} named {form.first_name.trim()} {form.last_name.trim()} already exists. Add anyway only if it's a different person.
            </Alert>
          )}
          {isVolunteer && (
            <TextField
              label="Email (optional)"
              type="email"
              value={form.email}
              onChange={set('email')}
              inputProps={NO_AUTOCORRECT_INPUT_PROPS}
              error={emailInvalid}
              helperText={emailInvalid ? 'Check the email address' : 'The one they check in with. Their past and future check-ins count toward their hours.'}
            />
          )}
          <Stack direction="row" spacing={1}>
            <TextField
              label="Date of birth"
              type="date"
              value={form.dob}
              onChange={set('dob')}
              InputLabelProps={{ shrink: true }}
              fullWidth
            />
            {isVolunteer && (
              <TextField
                label="HS grad year"
                type="number"
                value={form.graduation_year}
                onChange={set('graduation_year')}
                inputProps={{ min: 1950, max: 2100, inputMode: 'numeric' }}
                fullWidth
              />
            )}
          </Stack>
          <TextField label="Notes" value={form.description} onChange={set('description')} multiline minRows={2} />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} disabled={busy}>Cancel</Button>
        <Button variant="contained" onClick={submit} disabled={busy}>{busy ? 'Adding…' : `Add ${noun}`}</Button>
      </DialogActions>
    </Dialog>
  );
}
