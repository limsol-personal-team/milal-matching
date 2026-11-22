import {
  Alert, Box, Button, IconButton, InputAdornment, List, ListItemButton, ListItemIcon, ListItemText, Menu, MenuItem, Paper,
  Snackbar, Stack, TextField, Typography,
} from '@mui/material';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import LinkIcon from '@mui/icons-material/Link';
import PersonAddAltIcon from '@mui/icons-material/PersonAddAlt';
import RefreshIcon from '@mui/icons-material/Refresh';
import SearchIcon from '@mui/icons-material/Search';
import { useAuth0 } from '@auth0/auth0-react';
import * as React from 'react';
import { useCallback, useEffect, useState } from 'react';
import { BoardPerson } from '../types/modelSchema';
import { deleteEmailAccount, getEmailAccounts } from '../utils/serverFunctions';
import EmailVolunteerDialog, { describeCheckins, EmailVolunteerMode, UnlinkedEmail } from './EmailVolunteerDialog';
import { NO_AUTOCORRECT_INPUT_PROPS } from './SearchScrollList';

interface UnlinkedEmailData extends UnlinkedEmail {
  created_at: string;
  last_checkin: string | null;
}

type Toast = { message: string; severity: 'success' | 'error' };

const formatDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { month: 'numeric', day: 'numeric', year: '2-digit' }) : '—';

const formatStats = (email: UnlinkedEmail) => `${email.checkin_count || 0}× · ${email.total_hours || 0} hrs`;

// Most recent check-in first; emails that never checked in go last, newest first
const byRecentCheckin = (a: UnlinkedEmailData, b: UnlinkedEmailData) =>
  (b.last_checkin || '').localeCompare(a.last_checkin || '') || b.created_at.localeCompare(a.created_at);

export default function UserLink() {
  const { getAccessTokenSilently } = useAuth0();

  const [emails, setEmails] = useState<UnlinkedEmailData[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState<{ email: UnlinkedEmailData; mode: EmailVolunteerMode } | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  // Row tapped to open its actions menu
  const [menu, setMenu] = useState<{ anchor: HTMLElement; email: UnlinkedEmailData } | null>(null);

  const [toast, setToastState] = useState<Toast | null>(null);
  // Kept separate from toast so the content stays rendered while the Snackbar animates out
  const [toastOpen, setToastOpen] = useState(false);
  const setToast = (next: Toast | null) => {
    if (next) setToastState(next);
    setToastOpen(!!next);
  };

  const loadEmails = useCallback(async () => {
    const authToken = await getAccessTokenSilently();
    const res = await getEmailAccounts(authToken, 'user__isnull=true');
    if (res.error) {
      setLoadError(true);
      return;
    }
    setLoadError(false);
    setEmails([...res.data].sort(byRecentCheckin));
  }, [getAccessTokenSilently]);

  useEffect(() => {
    loadEmails();
  }, [loadEmails]);

  const handleLinked = (email: UnlinkedEmailData, volunteer: BoardPerson) => {
    setDialog(null);
    setToast({ message: `Linked ${email.email} to ${volunteer.first_name} ${volunteer.last_name}`, severity: 'success' });
    loadEmails();
  };

  const handleDelete = async (email: UnlinkedEmailData) => {
    const detail = email.checkin_count
      ? `Its ${describeCheckins(email)} aren't credited to any volunteer and will be deleted too.`
      : 'It has no check-ins.';
    if (!window.confirm(`Delete ${email.email}?\n\n${detail} This can't be undone.`)) return;

    setDeletingId(email.id);
    const authToken = await getAccessTokenSilently();
    const res = await deleteEmailAccount(authToken, email.id);
    setDeletingId(null);
    if (res.error) {
      setToast({ message: `Couldn't delete ${email.email}. Try again.`, severity: 'error' });
      return;
    }
    setToast({ message: `Deleted ${email.email}`, severity: 'success' });
    loadEmails();
  };

  const query = search.trim().toLowerCase();
  const visibleEmails = (emails || []).filter(
    (e) => e.email.toLowerCase().includes(query) || (e.display_name || '').toLowerCase().includes(query)
  );

  return (
    <Box sx={{ maxWidth: 700 }}>
      <Stack direction="row" alignItems="center" justifyContent="space-between">
        <Typography variant="h6">
          Unlinked emails{' '}
          {emails && <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}>({emails.length})</Box>}
        </Typography>
        <IconButton onClick={loadEmails} aria-label="refresh">
          <RefreshIcon />
        </IconButton>
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        Not credited to anyone until linked. Tap an email for options.
      </Typography>

      <TextField
        placeholder="Search name or email"
        type="search"
        size="small"
        fullWidth
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        inputProps={NO_AUTOCORRECT_INPUT_PROPS}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <SearchIcon fontSize="small" />
            </InputAdornment>
          ),
        }}
        sx={{ mb: 1.5 }}
      />

      {loadError && (
        <Alert severity="error" action={<Button onClick={loadEmails}>Retry</Button>} sx={{ mb: 2 }}>
          Couldn't load unlinked emails.
        </Alert>
      )}
      {!emails && !loadError && <Typography color="text.secondary">Loading…</Typography>}
      {emails && visibleEmails.length === 0 && (
        <Paper variant="outlined" sx={{ p: 3, borderRadius: 2, textAlign: 'center' }}>
          <Typography color="text.secondary">
            {query ? `No unlinked emails match "${search.trim()}"` : 'Every check-in email is linked to a volunteer.'}
          </Typography>
        </Paper>
      )}

      {visibleEmails.length > 0 && (
        <Paper variant="outlined" sx={{ borderRadius: 2, overflow: 'hidden' }}>
          <List disablePadding>
            {visibleEmails.map((email, i) => (
              <ListItemButton
                key={email.id}
                divider={i < visibleEmails.length - 1}
                disabled={deletingId === email.id}
                onClick={(e) => setMenu({ anchor: e.currentTarget, email })}
                sx={{ py: 1, px: 1.5, display: 'block' }}
              >
                {/* Line 1: name + last check-in; line 2: email + check-ins/hours waiting */}
                <Stack direction="row" justifyContent="space-between" spacing={1}>
                  <Typography fontWeight={600} noWrap>{email.display_name || 'No name given'}</Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ flexShrink: 0 }}>
                    {formatDate(email.last_checkin)}
                  </Typography>
                </Stack>
                <Stack direction="row" justifyContent="space-between" spacing={1}>
                  <Typography variant="body2" color="text.secondary" noWrap>{email.email}</Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ flexShrink: 0 }}>{formatStats(email)}</Typography>
                </Stack>
              </ListItemButton>
            ))}
          </List>
        </Paper>
      )}

      <Menu
        anchorEl={menu?.anchor}
        open={!!menu}
        onClose={() => setMenu(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <MenuItem onClick={() => { setDialog({ email: menu!.email, mode: 'link' }); setMenu(null); }}>
          <ListItemIcon><LinkIcon fontSize="small" /></ListItemIcon>
          <ListItemText>Link to volunteer…</ListItemText>
        </MenuItem>
        <MenuItem onClick={() => { setDialog({ email: menu!.email, mode: 'create' }); setMenu(null); }}>
          <ListItemIcon><PersonAddAltIcon fontSize="small" /></ListItemIcon>
          <ListItemText>Create volunteer</ListItemText>
        </MenuItem>
        <MenuItem onClick={() => { const email = menu!.email; setMenu(null); handleDelete(email); }} sx={{ color: 'error.main' }}>
          <ListItemIcon><DeleteOutlineIcon fontSize="small" color="error" /></ListItemIcon>
          <ListItemText>Delete</ListItemText>
        </MenuItem>
      </Menu>

      <EmailVolunteerDialog
        email={dialog?.email || null}
        mode={dialog?.mode || 'link'}
        confirmLink
        onClose={() => setDialog(null)}
        onDone={(volunteer) => dialog && handleLinked(dialog.email, volunteer)}
        onError={() => setToast({ message: "Couldn't link the email. Try again.", severity: 'error' })}
      />

      <Snackbar
        open={toastOpen}
        autoHideDuration={3000}
        onClose={(_, reason) => reason !== 'clickaway' && setToast(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        {toast ? (
          <Alert severity={toast.severity} variant="filled" onClose={() => setToast(null)}>
            {toast.message}
          </Alert>
        ) : <span />}
      </Snackbar>
    </Box>
  );
}
