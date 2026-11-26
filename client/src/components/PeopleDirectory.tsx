import {
  Alert, Box, Button, InputAdornment, List, ListItemButton, ListItemText, Paper, Snackbar, Stack, TextField, Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import SearchIcon from '@mui/icons-material/Search';
import { useAuth0 } from '@auth0/auth0-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useActiveFilter } from '../providers/activeFilterProvider';
import { ACTIVE_FILTER_QUERY, UserTypes } from '../utils/constants';
import { getMilalFriendListLightweight, getVolunteerListLightweight } from '../utils/serverFunctions';
import PersonCreateDialog from './PersonCreateDialog';
import PersonProfileDialog from './PersonProfileDialog';
import { NO_AUTOCORRECT_INPUT_PROPS } from './SearchScrollList';

type Person = { id: string; name: string };
type Toast = { message: string; severity: 'success' | 'error'; openId?: string };

// Volunteers / Milal friends: search, tap a name for their profile, or add someone new
export default function PeopleDirectory({ userType }: { userType: UserTypes }) {
  const { getAccessTokenSilently } = useAuth0();
  const { showActiveOnly } = useActiveFilter();
  const isVolunteer = userType === UserTypes.Volunteers;
  const plural = isVolunteer ? 'volunteers' : 'Milal friends';

  const [people, setPeople] = useState<Person[] | null>(null);
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [toast, setToastState] = useState<Toast | null>(null);
  const [toastOpen, setToastOpen] = useState(false);

  const showToast = useCallback((message: string, severity: 'success' | 'error' = 'success', newId?: string) => {
    setToastState({ message, severity, openId: newId });
    setToastOpen(true);
  }, []);

  const load = useCallback(async () => {
    const token = await getAccessTokenSilently();
    const query = showActiveOnly ? ACTIVE_FILTER_QUERY : undefined;
    const res = isVolunteer ? await getVolunteerListLightweight(token, query) : await getMilalFriendListLightweight(token, query);
    if (res.error) {
      showToast(`Couldn't load ${plural}.`, 'error');
      return;
    }
    setPeople(
      res.data
        .map(({ id, first_name, last_name }: any) => ({ id, name: `${first_name} ${last_name}`.trim() }))
        .sort((a: Person, b: Person) => a.name.localeCompare(b.name)),
    );
  }, [getAccessTokenSilently, showActiveOnly, isVolunteer, plural, showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const query = search.trim().toLowerCase();
  const shown = useMemo(
    () => (people || []).filter((person) => !query || person.name.toLowerCase().includes(query)),
    [people, query],
  );

  return (
    <Box sx={{ maxWidth: 720 }}>
      <Stack direction="row" spacing={1} sx={{ mb: 1 }}>
        <TextField
          placeholder={`Search ${plural}`}
          type="search"
          size="small"
          fullWidth
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          inputProps={NO_AUTOCORRECT_INPUT_PROPS}
          InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }}
        />
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setCreating(true)} sx={{ flexShrink: 0 }}>
          Add
        </Button>
      </Stack>
      <Typography variant="caption" color="text.secondary">
        {people === null
          ? 'Loading…'
          : `${query ? `${shown.length} of ` : ''}${people.length} ${plural}${showActiveOnly ? ' (active only)' : ''}`}
      </Typography>

      {/* Scrolls in place so the page stays one screen tall; search and Add stay visible */}
      <Paper variant="outlined" sx={{ mt: 0.5, maxHeight: 'max(320px, calc(100dvh - 300px))', overflow: 'auto' }}>
        <List disablePadding>
          {shown.map((person) => (
            <ListItemButton key={person.id} divider onClick={() => setOpenId(person.id)} sx={{ minHeight: 48 }}>
              <ListItemText primary={person.name} />
              <ChevronRightIcon color="action" />
            </ListItemButton>
          ))}
          {people !== null && shown.length === 0 && (
            <Box sx={{ p: 3, textAlign: 'center' }}>
              <Typography color="text.secondary" sx={{ mb: 1 }}>
                {query ? `No one matches "${search.trim()}".` : `No ${plural} yet.`}
              </Typography>
              <Button startIcon={<AddIcon />} onClick={() => setCreating(true)}>
                Add {isVolunteer ? 'a volunteer' : 'a Milal friend'}
              </Button>
            </Box>
          )}
        </List>
      </Paper>

      <PersonProfileDialog
        userType={userType}
        personId={openId}
        onClose={() => setOpenId(null)}
        onChanged={load}
        onToast={showToast}
      />
      <PersonCreateDialog
        open={creating}
        userType={userType}
        existingNames={(people || []).map((person) => person.name)}
        onClose={() => setCreating(false)}
        onCreated={(person, note) => {
          setCreating(false);
          setSearch('');
          showToast(note ? `Added ${person.name}. ${note}` : `Added ${person.name}`, 'success', person.id);
          load();
        }}
        onError={(message) => showToast(message, 'error')}
      />
      <Snackbar
        open={toastOpen}
        autoHideDuration={toast?.openId ? 8000 : 4000}
        onClose={(_, reason) => reason !== 'clickaway' && setToastOpen(false)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        {toast ? (
          <Alert
            severity={toast.severity}
            variant="filled"
            onClose={() => setToastOpen(false)}
            action={toast.openId ? (
              <Button color="inherit" size="small" onClick={() => { setToastOpen(false); setOpenId(toast.openId!); }}>
                Open
              </Button>
            ) : undefined}
          >
            {toast.message}
          </Alert>
        ) : undefined}
      </Snackbar>
    </Box>
  );
}
