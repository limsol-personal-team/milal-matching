import {
  Alert, Box, Button, Chip, Drawer, IconButton, InputAdornment, List, ListItemButton, ListItemText, Paper, Snackbar,
  Stack, TextField, Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import RefreshIcon from '@mui/icons-material/Refresh';
import SearchIcon from '@mui/icons-material/Search';
import { useAuth0 } from '@auth0/auth0-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BoardMatch, BoardPerson, TodayBoardData } from '../types/modelSchema';
import { addMatchLocally, removeMatchLocally } from '../utils/boardMatches';
import { getTodayBoard, postMatchData, postUnmatchData } from '../utils/serverFunctions';
import { useActiveFilter } from '../providers/activeFilterProvider';
import { NO_AUTOCORRECT_INPUT_PROPS } from './SearchScrollList';
import EmailVolunteerDialog from './EmailVolunteerDialog';

const REFRESH_INTERVAL_MS = 20000;
const NEW_ARRIVAL_MS = 60000;
const ROW_MIN_HEIGHT = 56;
const PAIRED_PREVIEW_COUNT = 5;
const PAIR_LEFT_WIDTH = '42%';

// Who the sheet is picking for: a friend for a volunteer, a friend on their own (self), or a volunteer for a friend
type SheetTarget =
  | { kind: 'volunteer'; volunteer: BoardPerson }
  | { kind: 'self' }
  | { kind: 'friend'; friend: BoardPerson };

type Toast = { message: string; severity: 'success' | 'error' | 'info'; undo?: () => void };

type UnlinkedCheckin = TodayBoardData['unlinked_checkins'][number];

const fullName = (person?: BoardPerson) => (person ? `${person.first_name} ${person.last_name}` : 'Unknown');

const formatBoardDate = (isoDate: string) => {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { weekday: 'short', month: 'numeric', day: 'numeric' });
};

const byName = (a: BoardPerson, b: BoardPerson) =>
  a.first_name.localeCompare(b.first_name) || a.last_name.localeCompare(b.last_name);

// Top-level divider between the volunteer-centric and friend-centric parts of the board
const GroupHeading = ({ title, subtitle, count, accent }: { title: string; subtitle: string; count: number; accent: string }) => (
  <Box sx={{ mt: 3, mb: 1.5, pl: 1.25, borderLeft: 4, borderColor: accent }}>
    <Typography variant="h6" sx={{ lineHeight: 1.2 }}>
      {title} <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}>({count})</Box>
    </Typography>
    <Typography variant="caption" color="text.secondary">{subtitle}</Typography>
  </Box>
);

const SectionLabel = ({ title, count, hint }: { title: string; count?: number; hint?: string }) => (
  <Stack direction="row" alignItems="baseline" justifyContent="space-between" sx={{ px: 0.5, mb: 0.75 }}>
    <Typography variant="overline" sx={{ fontWeight: 700, letterSpacing: 0.8, lineHeight: 1.5 }}>
      {title}
      {count !== undefined && <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}> ({count})</Box>}
    </Typography>
    {hint && <Typography variant="caption" color="text.secondary">{hint}</Typography>}
  </Stack>
);

const NewBadge = () => (
  <Chip component="span" label="New" color="success" size="small" sx={{ ml: 1, height: 20, fontSize: 11, fontWeight: 700 }} />
);

const PersonList = ({ children }: { children: React.ReactNode }) => (
  <Paper variant="outlined" sx={{ borderRadius: 2, overflow: 'hidden' }}>
    <List disablePadding>{children}</List>
  </Paper>
);

const ToggleRow = ({ open, label, onClick }: { open: boolean; label: string; onClick: () => void }) => (
  <Button
    fullWidth
    onClick={onClick}
    endIcon={open ? <ExpandLessIcon /> : <ExpandMoreIcon />}
    sx={{ mt: 1, justifyContent: 'space-between', color: 'text.secondary', textTransform: 'none' }}
  >
    {label}
  </Button>
);

export default function MatchBoard() {
  const { getAccessTokenSilently } = useAuth0();
  const { showActiveOnly } = useActiveFilter();

  const [board, setBoard] = useState<TodayBoardData | null>(null);
  const [loadError, setLoadError] = useState(false);

  const [sheetTarget, setSheetTarget] = useState<SheetTarget | null>(null);
  const [search, setSearch] = useState('');
  // Full height once searching: phone keyboards cover the bottom of the screen, and a sheet that shrank to fit
  // fewer results would slide its search box down behind the keyboard
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [showOtherFriends, setShowOtherFriends] = useState(false);
  const [showAllPaired, setShowAllPaired] = useState(false);

  const [setupCheckin, setSetupCheckin] = useState<UnlinkedCheckin | null>(null);

  const [toast, setToastState] = useState<Toast | null>(null);
  // Kept separate from toast so the content stays rendered while the Snackbar animates out
  const [toastOpen, setToastOpen] = useState(false);
  const setToast = (next: Toast | null) => {
    if (next) setToastState(next);
    setToastOpen(!!next);
  };

  // Requests still in flight; polling results are ignored meanwhile so they don't undo optimistic updates
  const pendingRef = useRef(0);
  // First time each volunteer / unlinked check-in appeared on this phone, for the "New" badge
  const firstSeenRef = useRef<Map<string, number> | null>(null);

  const loadBoard = useCallback(async () => {
    const authToken = await getAccessTokenSilently();
    const res = await getTodayBoard(authToken, showActiveOnly);
    if (res.error) {
      setLoadError(true);
      return null;
    }
    setLoadError(false);
    if (pendingRef.current === 0) setBoard(res.data);
    return res.data as TodayBoardData;
  }, [getAccessTokenSilently, showActiveOnly]);

  // Poll so several staff phones stay in sync; skip while the tab is in the background
  useEffect(() => {
    loadBoard();
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') loadBoard();
    }, REFRESH_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [loadBoard]);

  useEffect(() => {
    if (!board) return;
    const keys = [...board.volunteers.map((v) => v.id), ...board.unlinked_checkins.map((c) => `email:${c.email_id}`)];
    if (!firstSeenRef.current) {
      // Everyone present on the first load isn't "new"
      firstSeenRef.current = new Map(keys.map((key) => [key, 0]));
      return;
    }
    keys.forEach((key) => {
      if (!firstSeenRef.current!.has(key)) firstSeenRef.current!.set(key, Date.now());
    });
  }, [board]);

  const isNewArrival = (key: string) => {
    const firstSeen = firstSeenRef.current?.get(key);
    return !!firstSeen && Date.now() - firstSeen < NEW_ARRIVAL_MS;
  };

  const friendsById = useMemo(() => new Map((board?.friends || []).map((f) => [f.id, f])), [board]);
  const volunteersById = useMemo(() => new Map((board?.volunteers || []).map((v) => [v.id, v])), [board]);
  const recentFriendIds = useMemo(() => new Set(board?.recent_friend_ids || []), [board]);

  const { matchesByVolunteer, selfMatches, partnersByFriend } = useMemo(() => {
    const matchesByVolunteer = new Map<string, BoardMatch[]>();
    const selfMatches: BoardMatch[] = [];
    // friend id -> volunteer ids paired with them today (null = self)
    const partnersByFriend = new Map<string, (string | null)[]>();
    (board?.matches || []).forEach((match) => {
      if (!match.milal_friend) return;
      partnersByFriend.set(match.milal_friend, [...(partnersByFriend.get(match.milal_friend) || []), match.volunteer]);
      if (match.volunteer) {
        matchesByVolunteer.set(match.volunteer, [...(matchesByVolunteer.get(match.volunteer) || []), match]);
      } else {
        selfMatches.push(match);
      }
    });
    return { matchesByVolunteer, selfMatches, partnersByFriend };
  }, [board]);

  const volunteers = board?.volunteers || [];
  const unmatchedVolunteers = volunteers.filter((v) => !matchesByVolunteer.has(v.id));
  // Most recently paired first, so the pair you just made is at the top
  const latestPairTime = (volunteerId: string) =>
    Math.max(...(matchesByVolunteer.get(volunteerId) || []).map((m) => new Date(m.created_at).getTime()));
  const matchedVolunteers = volunteers
    .filter((v) => matchesByVolunteer.has(v.id))
    .sort((a, b) => latestPairTime(b.id) - latestPairTime(a.id));
  const visiblePaired = showAllPaired ? matchedVolunteers : matchedVolunteers.slice(0, PAIRED_PREVIEW_COUNT);

  const describeFriendPartners = (friendId: string) =>
    (partnersByFriend.get(friendId) || [])
      .map((volunteerId) => (volunteerId ? fullName(volunteersById.get(volunteerId)) : 'Self'))
      .join(', ');

  const describeVolunteerPartners = (volunteerId: string) =>
    (matchesByVolunteer.get(volunteerId) || []).map((m) => fullName(friendsById.get(m.milal_friend!))).join(', ');

  const topSuggestion = (volunteerId: string) => {
    const suggestion = (board?.suggestions[volunteerId] || []).find(
      (s) => friendsById.has(s.milal_friend) && !partnersByFriend.has(s.milal_friend)
    );
    return suggestion ? { friend: friendsById.get(suggestion.milal_friend)!, count: suggestion.count } : undefined;
  };

  // Checked-in volunteers this friend has been with before, most times first (suggestions are keyed by volunteer)
  const volunteerSuggestionsForFriend = (friendId: string) =>
    Object.entries(board?.suggestions || {})
      .map(([volunteerId, rows]) => ({
        volunteer: volunteersById.get(volunteerId),
        count: rows.find((row) => row.milal_friend === friendId)?.count || 0,
      }))
      .filter((s): s is { volunteer: BoardPerson; count: number } => !!s.volunteer && s.count > 0)
      .sort((a, b) => b.count - a.count || byName(a.volunteer, b.volunteer));

  const openSheet = (target: SheetTarget) => {
    setSearch('');
    setSheetExpanded(false);
    setShowOtherFriends(false);
    setSheetTarget(target);
  };

  // Apply the change locally, send it, then reconcile with the server once nothing else is in flight
  const runOptimistic = async (
    applyLocally: (current: TodayBoardData) => TodayBoardData,
    request: () => Promise<{ data: any; error: any }>,
    errorMessage: string
  ) => {
    pendingRef.current += 1;
    setBoard((current) => (current ? applyLocally(current) : current));
    const res = await request();
    pendingRef.current -= 1;
    if (res.error) setToast({ message: errorMessage, severity: 'error' });
    if (pendingRef.current === 0) loadBoard();
    return res;
  };

  const sendMatch = async (friendId: string, volunteerId: string | null) => {
    const authToken = await getAccessTokenSilently();
    return postMatchData(authToken, { milal_friend: friendId, volunteer: volunteerId });
  };

  const sendUnmatch = async (friendId: string, volunteerId: string | null) => {
    const authToken = await getAccessTokenSilently();
    // Without a volunteer id the server clears every match for the friend, which for a self match is just that row
    return postUnmatchData(authToken, volunteerId ? { milal_friend: friendId, volunteer: volunteerId } : { milal_friend: friendId });
  };

  const addMatch = (friendId: string, volunteerId: string | null) =>
    runOptimistic(
      (current) => addMatchLocally(current, friendId, volunteerId),
      () => sendMatch(friendId, volunteerId),
      `Couldn't save the match for ${fullName(friendsById.get(friendId))}. Try again.`
    );

  const removeMatch = (friendId: string, volunteerId: string | null) =>
    runOptimistic(
      (current) => removeMatchLocally(current, friendId, volunteerId),
      () => sendUnmatch(friendId, volunteerId),
      "Couldn't remove the match. Try again."
    );

  const pairLabel = (friendId: string, volunteerId: string | null) => {
    const friend = fullName(friendsById.get(friendId));
    return volunteerId ? `${fullName(volunteersById.get(volunteerId))} ↔ ${friend}` : `${friend} (on their own)`;
  };

  const handlePair = (friendId: string, volunteerId: string | null) => {
    setSheetTarget(null);
    setToast({
      message: `Matched ${pairLabel(friendId, volunteerId)}`,
      severity: 'success',
      undo: () => removeMatch(friendId, volunteerId),
    });
    addMatch(friendId, volunteerId);
  };

  const handleRemove = (friendId: string, volunteerId: string | null) => {
    setToast({
      message: `Removed ${pairLabel(friendId, volunteerId)}`,
      severity: 'info',
      undo: () => addMatch(friendId, volunteerId),
    });
    removeMatch(friendId, volunteerId);
  };

  // The check-in email is now linked (server back-fills today's hours), so go straight to matching
  const handleSetupDone = async (volunteer: BoardPerson) => {
    setSetupCheckin(null);
    const refreshed = await loadBoard();
    setToast({ message: `${fullName(volunteer)} is ready to match`, severity: 'success' });
    const onBoard = refreshed?.volunteers.find((v) => v.id === volunteer.id);
    if (onBoard) openSheet({ kind: 'volunteer', volunteer: onBoard });
  };

  const renderPickRow = (key: string, primary: string, secondary: string | undefined, isLast: boolean, onClick: () => void) => (
    <ListItemButton key={key} divider={!isLast} onClick={onClick} sx={{ minHeight: ROW_MIN_HEIGHT }}>
      <ListItemText primary={primary} secondary={secondary} />
    </ListItemButton>
  );

  const renderPickSection = (title: string, hint: string, rows: React.ReactNode[]) =>
    rows.length > 0 && (
      <Box sx={{ mt: 2.5 }}>
        <SectionLabel title={title} count={rows.length} hint={hint} />
        <PersonList>{rows}</PersonList>
      </Box>
    );

  const renderSuggestionChips = (chips: { key: string; label: string; dimmed: boolean; onClick: () => void }[]) =>
    chips.length > 0 && (
      <Box sx={{ mt: 2 }}>
        <SectionLabel title="Suggested" />
        {/* One scrollable row, most times together first; already-matched people are dimmed */}
        <Stack direction="row" spacing={1} sx={{ overflowX: 'auto', pb: 0.5, mx: -2, px: 2, '&::-webkit-scrollbar': { display: 'none' } }}>
          {chips.map((chip) => (
            <Chip
              key={chip.key}
              label={chip.label}
              variant="outlined"
              onClick={chip.onClick}
              sx={{ height: 36, fontSize: 15, flexShrink: 0, color: chip.dimmed ? 'text.secondary' : 'text.primary' }}
            />
          ))}
        </Stack>
      </Box>
    );

  const renderFriendChoices = (target: Exclude<SheetTarget, { kind: 'friend' }>, query: string) => {
    const volunteerId = target.kind === 'volunteer' ? target.volunteer.id : null;
    const isPairedWithTarget = (friendId: string) => (partnersByFriend.get(friendId) || []).includes(volunteerId);

    const candidates = board!.friends.filter(
      (friend) =>
        !isPairedWithTarget(friend.id) &&
        // A friend who already has a volunteer can't also be "on their own"
        !(target.kind === 'self' && partnersByFriend.has(friend.id)) &&
        fullName(friend).toLowerCase().includes(query)
    );
    const available = candidates.filter((friend) => !partnersByFriend.has(friend.id));
    const alreadyMatched = candidates.filter((friend) => partnersByFriend.has(friend.id));
    // While searching show everyone; otherwise friends seen in the last 4 weeks first, the rest collapsed
    const expected = query ? available : available.filter((f) => recentFriendIds.has(f.id));
    const others = query ? [] : available.filter((f) => !recentFriendIds.has(f.id));
    const othersOpen = showOtherFriends || expected.length === 0;

    const suggestions = volunteerId && !query
      ? (board!.suggestions[volunteerId] || [])
          .filter((s) => friendsById.has(s.milal_friend) && !isPairedWithTarget(s.milal_friend))
          .slice(0, 4)
          .map((s) => ({
            key: s.milal_friend,
            label: `${fullName(friendsById.get(s.milal_friend))} · ${s.count}×`,
            dimmed: partnersByFriend.has(s.milal_friend),
            onClick: () => handlePair(s.milal_friend, volunteerId),
          }))
      : [];

    const friendRow = (friend: BoardPerson, i: number, list: BoardPerson[], matched: boolean) =>
      renderPickRow(friend.id, fullName(friend), matched ? `With ${describeFriendPartners(friend.id)}` : undefined,
        i === list.length - 1, () => handlePair(friend.id, volunteerId));

    return (
      <>
        {renderSuggestionChips(suggestions)}
        {renderPickSection(query ? 'Not matched yet' : 'Expected today', query ? 'Tap to match' : 'Seen in the last 4 weeks',
          expected.map((f, i) => friendRow(f, i, expected, false)))}
        {others.length > 0 && expected.length > 0 && (
          <ToggleRow open={othersOpen} label={`Others not seen recently (${others.length})`} onClick={() => setShowOtherFriends(!othersOpen)} />
        )}
        {others.length > 0 && othersOpen && (
          <Box sx={{ mt: expected.length > 0 ? 0.5 : 2.5 }}>
            {expected.length === 0 && <SectionLabel title="Not matched yet" count={others.length} hint="Tap to match" />}
            <PersonList>{others.map((f, i) => friendRow(f, i, others, false))}</PersonList>
          </Box>
        )}
        {target.kind === 'volunteer' && renderPickSection('Already matched', 'Tap to add as another volunteer',
          alreadyMatched.map((f, i) => friendRow(f, i, alreadyMatched, true)))}
        {candidates.length === 0 && (
          <Typography color="text.secondary" sx={{ py: 4, textAlign: 'center' }}>
            {query ? `No friends match "${search.trim()}"` : 'No friends to show'}
          </Typography>
        )}
      </>
    );
  };

  const renderVolunteerChoices = (friend: BoardPerson, query: string) => {
    const pairedWithFriend = new Set(partnersByFriend.get(friend.id) || []);
    const candidates = volunteers.filter(
      (v) => !pairedWithFriend.has(v.id) && fullName(v).toLowerCase().includes(query)
    );
    const free = candidates.filter((v) => !matchesByVolunteer.has(v.id));
    const busyVolunteers = candidates.filter((v) => matchesByVolunteer.has(v.id));
    const suggestions = query
      ? []
      : volunteerSuggestionsForFriend(friend.id)
          .filter((s) => !pairedWithFriend.has(s.volunteer.id))
          .slice(0, 4)
          .map((s) => ({
            key: s.volunteer.id,
            label: `${fullName(s.volunteer)} · ${s.count}×`,
            dimmed: matchesByVolunteer.has(s.volunteer.id),
            onClick: () => handlePair(friend.id, s.volunteer.id),
          }));

    const volunteerRow = (v: BoardPerson, i: number, list: BoardPerson[], paired: boolean) =>
      renderPickRow(v.id, fullName(v), paired ? `With ${describeVolunteerPartners(v.id)}` : undefined,
        i === list.length - 1, () => handlePair(friend.id, v.id));

    return (
      <>
        {renderSuggestionChips(suggestions)}
        {renderPickSection('Needs a Milal friend', 'Tap to match', free.map((v, i) => volunteerRow(v, i, free, false)))}
        {renderPickSection('Already paired', 'Tap to add this friend too', busyVolunteers.map((v, i) => volunteerRow(v, i, busyVolunteers, true)))}
        {candidates.length === 0 && (
          <Typography color="text.secondary" sx={{ py: 4, textAlign: 'center' }}>
            {query ? `No volunteers match "${search.trim()}"` : 'No checked-in volunteers yet'}
          </Typography>
        )}
      </>
    );
  };

  const renderSheet = () => {
    if (!sheetTarget || !board) return null;
    const query = search.trim().toLowerCase();
    const header = {
      volunteer: { caption: 'Pick a Milal friend for', title: sheetTarget.kind === 'volunteer' ? fullName(sheetTarget.volunteer) : '' },
      self: { caption: 'Milal friend here without a volunteer', title: 'Pick a friend' },
      friend: { caption: 'Pick a volunteer for', title: sheetTarget.kind === 'friend' ? fullName(sheetTarget.friend) : '' },
    }[sheetTarget.kind];

    return (
      <>
        {/* Header stays pinned while the lists scroll underneath */}
        <Box sx={{ position: 'sticky', top: 0, zIndex: 1, bgcolor: 'background.paper', px: 2, pt: 1, pb: 1.5, borderBottom: 1, borderColor: 'divider' }}>
          <Box sx={{ width: 36, height: 4, borderRadius: 2, bgcolor: 'grey.300', mx: 'auto', mb: 1.5 }} />
          <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1.5 }}>
            <Box>
              <Typography variant="caption" color="text.secondary">{header.caption}</Typography>
              <Typography variant="h6" sx={{ lineHeight: 1.2 }}>{header.title}</Typography>
            </Box>
            <IconButton onClick={() => setSheetTarget(null)} aria-label="close">
              <CloseIcon />
            </IconButton>
          </Stack>
          <TextField
            placeholder={sheetTarget.kind === 'friend' ? 'Search volunteers' : 'Search friends'}
            type="search"
            size="small"
            fullWidth
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onFocus={() => setSheetExpanded(true)}
            inputProps={NO_AUTOCORRECT_INPUT_PROPS}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              ),
            }}
          />
        </Box>
        <Box sx={{ px: 2, pb: 4 }}>
          {sheetTarget.kind === 'friend'
            ? renderVolunteerChoices(sheetTarget.friend, query)
            : renderFriendChoices(sheetTarget, query)}
        </Box>
      </>
    );
  };

  if (!board) {
    return loadError
      ? <Alert severity="error" action={<Button onClick={loadBoard}>Retry</Button>}>Couldn't load today's board.</Alert>
      : <Typography color="text.secondary">Loading today's board…</Typography>;
  }

  return (
    <Box sx={{ maxWidth: 600, mx: 'auto' }}>
      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1 }}>
        <Box>
          <Typography variant="subtitle1" fontWeight="bold">{formatBoardDate(board.date)}</Typography>
          <Typography variant="body2" color="text.secondary">
            {matchedVolunteers.length} of {volunteers.length} volunteers paired · {partnersByFriend.size} Milal friends here
          </Typography>
        </Box>
        <IconButton onClick={loadBoard} aria-label="refresh">
          <RefreshIcon />
        </IconButton>
      </Stack>
      {loadError && <Alert severity="warning" sx={{ mb: 1 }}>Offline? Showing the last loaded board.</Alert>}

      {/* ---- Volunteers: every row in this group is a volunteer who checked in today ---- */}
      <GroupHeading
        title="Volunteers"
        subtitle="Checked in today"
        count={volunteers.length + board.unlinked_checkins.length}
        accent="primary.main"
      />

      {volunteers.length === 0 && board.unlinked_checkins.length === 0 && (
        <Paper variant="outlined" sx={{ p: 3, mb: 2, borderRadius: 2, textAlign: 'center' }}>
          <Typography color="text.secondary">
            No volunteers have checked in yet. They'll show up here as they sign in.
          </Typography>
        </Paper>
      )}

      {unmatchedVolunteers.length > 0 && (
        <Box sx={{ mb: 2 }}>
          <SectionLabel title="Needs a Milal friend" count={unmatchedVolunteers.length} />
          <PersonList>
            {unmatchedVolunteers.map((volunteer, i) => {
              const suggestion = topSuggestion(volunteer.id);
              return (
                <ListItemButton
                  key={volunteer.id}
                  divider={i < unmatchedVolunteers.length - 1}
                  onClick={() => openSheet({ kind: 'volunteer', volunteer })}
                  sx={{ minHeight: ROW_MIN_HEIGHT }}
                >
                  <ListItemText
                    primary={<>{fullName(volunteer)}{isNewArrival(volunteer.id) && <NewBadge />}</>}
                    secondary={suggestion ? `Often with ${fullName(suggestion.friend)} (${suggestion.count}×)` : undefined}
                  />
                  <Chip label="Match" color="primary" sx={{ pointerEvents: 'none' }} />
                </ListItemButton>
              );
            })}
          </PersonList>
        </Box>
      )}

      {board.unlinked_checkins.length > 0 && (
        <Box sx={{ mb: 2 }}>
          <SectionLabel title="New, set up to match" count={board.unlinked_checkins.length} />
          <PersonList>
            {board.unlinked_checkins.map((checkin, i) => (
              <ListItemButton
                key={checkin.email_id}
                divider={i < board.unlinked_checkins.length - 1}
                onClick={() => setSetupCheckin(checkin)}
                sx={{ minHeight: ROW_MIN_HEIGHT }}
              >
                <ListItemText
                  primary={<>{checkin.display_name || checkin.email}{isNewArrival(`email:${checkin.email_id}`) && <NewBadge />}</>}
                  secondary={checkin.email}
                />
                <Chip label="Set up" variant="outlined" sx={{ pointerEvents: 'none' }} />
              </ListItemButton>
            ))}
          </PersonList>
        </Box>
      )}

      {matchedVolunteers.length > 0 && (
        <Box sx={{ mb: 2 }}>
          <SectionLabel title="Paired" count={matchedVolunteers.length} hint="Tap a row to add a friend" />
          <Paper variant="outlined" sx={{ borderRadius: 2, overflow: 'hidden' }}>
            {/* Column labels make the direction explicit: volunteer on the left, their Milal friend(s) on the right */}
            <Stack direction="row" sx={{ px: 2, py: 0.75, bgcolor: 'grey.50', borderBottom: 1, borderColor: 'divider' }}>
              <Typography variant="caption" color="text.secondary" sx={{ width: PAIR_LEFT_WIDTH, fontWeight: 600 }}>
                VOLUNTEER
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
                MILAL FRIEND
              </Typography>
            </Stack>
            <List disablePadding>
              {visiblePaired.map((volunteer, i) => (
                <ListItemButton
                  key={volunteer.id}
                  divider={i < visiblePaired.length - 1}
                  onClick={() => openSheet({ kind: 'volunteer', volunteer })}
                  sx={{ minHeight: ROW_MIN_HEIGHT, alignItems: 'center' }}
                >
                  <Typography sx={{ width: PAIR_LEFT_WIDTH, flexShrink: 0, pr: 1 }}>{fullName(volunteer)}</Typography>
                  {/* Stop chip taps from opening the picker; tapping the rest of the row adds another friend */}
                  <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" onClick={(e) => e.stopPropagation()} sx={{ py: 0.5 }}>
                    {(matchesByVolunteer.get(volunteer.id) || []).map((m) => (
                      <Chip
                        key={m.id}
                        label={fullName(friendsById.get(m.milal_friend!))}
                        onDelete={() => handleRemove(m.milal_friend!, volunteer.id)}
                        sx={{ height: 36, fontSize: 15 }}
                      />
                    ))}
                  </Stack>
                </ListItemButton>
              ))}
            </List>
          </Paper>
          {matchedVolunteers.length > PAIRED_PREVIEW_COUNT && (
            <ToggleRow
              open={showAllPaired}
              label={showAllPaired ? 'Show fewer' : `Show all paired (${matchedVolunteers.length})`}
              onClick={() => setShowAllPaired(!showAllPaired)}
            />
          )}
        </Box>
      )}

      {/* ---- Milal friends: rows here are friends, not volunteers ---- */}
      <GroupHeading
        title="Milal friends"
        subtitle="Here without a volunteer · tap a name to give them one"
        count={selfMatches.length}
        accent="secondary.main"
      />
      <Paper variant="outlined" sx={{ p: 1.5, mb: 2, borderRadius: 2 }}>
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
          {selfMatches.map((m) => {
            const friend = friendsById.get(m.milal_friend!);
            return (
              <Chip
                key={m.id}
                label={fullName(friend)}
                onClick={friend ? () => openSheet({ kind: 'friend', friend }) : undefined}
                onDelete={() => handleRemove(m.milal_friend!, null)}
                sx={{ height: 36, fontSize: 15 }}
              />
            );
          })}
          <Chip label="+ Add friend" variant="outlined" onClick={() => openSheet({ kind: 'self' })} sx={{ height: 36, fontSize: 15 }} />
        </Stack>
      </Paper>

      <Drawer
        anchor="bottom"
        open={!!sheetTarget}
        onClose={() => setSheetTarget(null)}
        // OpsDashboard's theme paints every Drawer navy for the sidebar; reset the sheet to a normal surface
        PaperProps={{
          sx: {
            maxHeight: '85vh',
            ...(sheetExpanded && { height: '85vh' }),
            borderTopLeftRadius: 16,
            borderTopRightRadius: 16,
            bgcolor: 'background.paper',
            color: 'text.primary',
          },
        }}
      >
        {renderSheet()}
      </Drawer>

      <EmailVolunteerDialog
        email={setupCheckin && { id: setupCheckin.email_id, email: setupCheckin.email, display_name: setupCheckin.display_name }}
        mode="both"
        onClose={() => setSetupCheckin(null)}
        onDone={handleSetupDone}
        onError={() => setToast({ message: "Couldn't set up the volunteer. Try again.", severity: 'error' })}
      />

      <Snackbar
        open={toastOpen}
        autoHideDuration={toast?.undo ? 6000 : 3000}
        onClose={(_, reason) => reason !== 'clickaway' && setToast(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        {toast ? (
          <Alert
            severity={toast.severity}
            variant="filled"
            onClose={() => setToast(null)}
            action={toast.undo && (
              <Button
                color="inherit"
                size="small"
                onClick={() => {
                  const undo = toast.undo!;
                  setToast(null);
                  undo();
                }}
              >
                UNDO
              </Button>
            )}
          >
            {toast.message}
          </Alert>
        ) : <span />}
      </Snackbar>
    </Box>
  );
}
