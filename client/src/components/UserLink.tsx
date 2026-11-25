import {
  Alert, Box, Button, IconButton, InputAdornment, List, ListItem, ListItemButton, ListItemIcon, ListItemText, Menu, MenuItem, Paper,
  Snackbar, Stack, TextField, Typography,
} from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import LinkIcon from '@mui/icons-material/Link';
import PersonAddAltIcon from '@mui/icons-material/PersonAddAlt';
import RefreshIcon from '@mui/icons-material/Refresh';
import SearchIcon from '@mui/icons-material/Search';
import { useAuth0 } from '@auth0/auth0-react';
import * as React from 'react';
import { useCallback, useEffect, useState } from 'react';
import { BoardPerson } from '../types/modelSchema';
import { deleteEmailAccount, getEmailAccounts, markEmailsGroupAdded } from '../utils/serverFunctions';
import EmailVolunteerDialog, { describeCheckins, EmailVolunteerMode, UnlinkedEmail } from './EmailVolunteerDialog';
import { NO_AUTOCORRECT_INPUT_PROPS } from './SearchScrollList';

interface UnlinkedEmailData extends UnlinkedEmail {
  created_at: string;
  last_checkin: string | null;
}

type Toast = { message: string; severity: 'success' | 'error' };

// Google Groups' "Add members" accepts at most this many emails per addition
const GROUP_BATCH_SIZE = 10;

// Pasted into the invitation message box when adding members in Google Groups
const GROUP_INVITE_MESSAGE =
  "You've been added to the Milal emailing group. If you'd like to be removed from the emailing list, " +
  'send an email to milalagape+unsubscribe@googlegroups.com. You can send the request with no subject or body text.';

// Linked email not yet added to the Milal Google Group (a consumer group, so it's added by hand)
interface GroupPendingEmail {
  id: string;
  email: string;
  volunteer_name: string;
}

const formatDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { month: 'numeric', day: 'numeric', year: '2-digit' }) : '—';

const formatStats = (email: UnlinkedEmail) => `${email.checkin_count || 0}× · ${email.total_hours || 0} hrs`;

// Most recent check-in first; emails that never checked in go last, newest first
const byRecentCheckin = (a: UnlinkedEmailData, b: UnlinkedEmailData) =>
  (b.last_checkin || '').localeCompare(a.last_checkin || '') || b.created_at.localeCompare(a.created_at);

export default function UserLink() {
  const { getAccessTokenSilently } = useAuth0();

  const [emails, setEmails] = useState<UnlinkedEmailData[] | null>(null);
  const [groupPending, setGroupPending] = useState<GroupPendingEmail[]>([]);
  const [markingGroup, setMarkingGroup] = useState(false);
  // Batch whose emails are shown (collapsed by default to keep the list short)
  const [expandedBatch, setExpandedBatch] = useState<number | null>(null);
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
    const [res, pending] = await Promise.all([
      getEmailAccounts(authToken, 'user__isnull=true'),
      getEmailAccounts(authToken, 'user__isnull=false&group_added_at__isnull=true'),
    ]);
    if (res.error) {
      setLoadError(true);
      return;
    }
    setLoadError(false);
    setEmails([...res.data].sort(byRecentCheckin));
    if (!pending.error) setGroupPending(pending.data);
  }, [getAccessTokenSilently]);

  const copyText = async (text: string, successMessage: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setToast({ message: successMessage, severity: 'success' });
    } catch {
      setToast({ message: "Couldn't copy. Select the text manually.", severity: 'error' });
    }
  };

  // Comma-separated: Google Groups' "Add members" box accepts a pasted list
  const copyGroupEmails = (batch: GroupPendingEmail[]) =>
    copyText(batch.map((e) => e.email).join(', '), `Copied ${batch.length} email${batch.length === 1 ? '' : 's'}`);

  // Only the emails shown are marked, so any linked while this was open stay on the list
  const markGroupAdded = async (toMark: GroupPendingEmail[]) => {
    if (toMark.length > 1 && !window.confirm(`Mark ${toMark.length} emails as added to the Milal email group?`)) return;
    setMarkingGroup(true);
    const authToken = await getAccessTokenSilently();
    const res = await markEmailsGroupAdded(authToken, toMark.map((e) => e.id));
    setMarkingGroup(false);
    if (res.error) {
      setToast({ message: "Couldn't update the list. Try again.", severity: 'error' });
      return;
    }
    setToast({ message: toMark.length === 1 ? `Marked ${toMark[0].email} as added` : `Marked ${toMark.length} emails as added`, severity: 'success' });
    if (toMark.length > 1) setExpandedBatch(null);
    loadEmails();
  };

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

  const groupBatches: GroupPendingEmail[][] = [];
  for (let i = 0; i < groupPending.length; i += GROUP_BATCH_SIZE) {
    groupBatches.push(groupPending.slice(i, i + GROUP_BATCH_SIZE));
  }

  const query = search.trim().toLowerCase();
  const visibleEmails = (emails || []).filter(
    (e) => e.email.toLowerCase().includes(query) || (e.display_name || '').toLowerCase().includes(query)
  );

  return (
    <Box sx={{ maxWidth: 700 }}>
      {groupPending.length > 0 && (
        <Box sx={{ mb: 3 }}>
          <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
            <Typography variant="h6">
              Add to email group{' '}
              <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}>({groupPending.length})</Box>
            </Typography>
            <Button
              size="small"
              startIcon={<ContentCopyIcon />}
              onClick={() => copyText(GROUP_INVITE_MESSAGE, 'Copied invitation message')}
              sx={{ flexShrink: 0 }}
            >
              Copy message
            </Button>
          </Stack>
          <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 0.75 }}>
            Copy a batch → paste in Google Groups with the message → ✓
          </Typography>
          <Paper variant="outlined" sx={{ borderRadius: 2, overflow: 'hidden' }}>
            <List disablePadding>
              {groupBatches.map((batch, batchIndex) => {
                const expanded = expandedBatch === batchIndex;
                const label = groupBatches.length > 1 ? `Batch ${batchIndex + 1} · ${batch.length}` : `${batch.length} email${batch.length === 1 ? '' : 's'}`;
                return (
                  <Box key={batch[0].id} sx={{ borderBottom: batchIndex < groupBatches.length - 1 ? 1 : 0, borderColor: 'divider' }}>
                    {/* One row per batch (Google Groups adds up to GROUP_BATCH_SIZE at a time); tap to see its emails */}
                    <Stack direction="row" alignItems="center" sx={{ pl: 1.5, pr: 0.5, minHeight: 48 }}>
                      <Box
                        onClick={() => setExpandedBatch(expanded ? null : batchIndex)}
                        sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 1, cursor: 'pointer', py: 1 }}
                      >
                        <Typography fontWeight={600} sx={{ flexShrink: 0 }}>{label}</Typography>
                        <Typography variant="body2" color="text.secondary" noWrap>
                          {batch.map((e) => e.volunteer_name).join(', ')}
                        </Typography>
                        {expanded ? <ExpandLessIcon fontSize="small" color="action" /> : <ExpandMoreIcon fontSize="small" color="action" />}
                      </Box>
                      <IconButton aria-label={`copy ${label} emails`} onClick={() => copyGroupEmails(batch)}>
                        <ContentCopyIcon fontSize="small" />
                      </IconButton>
                      <IconButton
                        aria-label={`mark ${label} as added`}
                        color="primary"
                        disabled={markingGroup}
                        onClick={() => markGroupAdded(batch)}
                      >
                        <CheckIcon fontSize="small" />
                      </IconButton>
                    </Stack>
                    {expanded && (
                      <List dense disablePadding sx={{ bgcolor: 'grey.50', borderTop: 1, borderColor: 'divider' }}>
                        {batch.map((email) => (
                          <ListItem
                            key={email.id}
                            sx={{ pl: 3, pr: 6 }}
                            secondaryAction={
                              <IconButton
                                edge="end"
                                size="small"
                                aria-label={`mark ${email.email} as added`}
                                disabled={markingGroup}
                                onClick={() => markGroupAdded([email])}
                              >
                                <CheckIcon fontSize="small" />
                              </IconButton>
                            }
                          >
                            <ListItemText
                              primary={`${email.volunteer_name} · ${email.email}`}
                              primaryTypographyProps={{ noWrap: true, variant: 'body2' }}
                            />
                          </ListItem>
                        ))}
                      </List>
                    )}
                  </Box>
                );
              })}
            </List>
          </Paper>
        </Box>
      )}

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
