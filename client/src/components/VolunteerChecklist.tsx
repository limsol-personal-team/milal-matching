import {
  Box, Button, Checkbox, InputAdornment, List, ListItemButton, ListItemIcon, ListItemText, Paper, Stack, TextField,
  Typography,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import React, { useMemo, useState } from 'react';
import { NO_AUTOCORRECT_INPUT_PROPS } from './SearchScrollList';

export interface ChecklistPerson {
  id: string;
  name: string;
}

interface Props {
  people: ChecklistPerson[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  // Secondary text per person, e.g. "Already added to this event"
  notes?: Record<string, string>;
}

// Searchable multi-select with checkboxes. "Select shown" selects everyone matching the search
export default function VolunteerChecklist({ people, selectedIds, onChange, notes = {} }: Props) {
  const [search, setSearch] = useState('');
  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);
  const query = search.trim().toLowerCase();
  const shown = useMemo(
    () => (query ? people.filter((person) => person.name.toLowerCase().includes(query)) : people),
    [people, query],
  );
  const shownUnselected = shown.filter((person) => !selected.has(person.id));

  const toggle = (id: string) =>
    onChange(selected.has(id) ? selectedIds.filter((selectedId) => selectedId !== id) : [...selectedIds, id]);

  return (
    <Box>
      <TextField
        placeholder="Search volunteers"
        type="search"
        size="small"
        fullWidth
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        inputProps={NO_AUTOCORRECT_INPUT_PROPS}
        InputProps={{
          startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment>,
        }}
      />
      <Stack direction="row" alignItems="center" spacing={1} sx={{ my: 1 }}>
        <Typography variant="body2" color="text.secondary" sx={{ flexGrow: 1 }}>
          {selectedIds.length} selected
        </Typography>
        <Button
          size="small"
          onClick={() => onChange([...selectedIds, ...shownUnselected.map((person) => person.id)])}
          disabled={shownUnselected.length === 0}
        >
          Select {query ? 'shown' : 'all'} ({shownUnselected.length})
        </Button>
        <Button size="small" onClick={() => onChange([])} disabled={selectedIds.length === 0}>Clear</Button>
      </Stack>
      <Paper variant="outlined" sx={{ maxHeight: 360, overflow: 'auto' }}>
        <List dense disablePadding>
          {shown.map((person) => (
            <ListItemButton key={person.id} onClick={() => toggle(person.id)} divider sx={{ minHeight: 48 }}>
              <ListItemIcon sx={{ minWidth: 40 }}>
                <Checkbox edge="start" checked={selected.has(person.id)} tabIndex={-1} disableRipple />
              </ListItemIcon>
              <ListItemText
                primary={person.name}
                secondary={notes[person.id]}
                secondaryTypographyProps={{ color: 'warning.main' }}
              />
            </ListItemButton>
          ))}
          {shown.length === 0 && (
            <Typography color="text.secondary" sx={{ p: 2, textAlign: 'center' }}>
              {people.length === 0 ? 'Loading volunteers…' : `No volunteers match "${search.trim()}"`}
            </Typography>
          )}
        </List>
      </Paper>
    </Box>
  );
}
