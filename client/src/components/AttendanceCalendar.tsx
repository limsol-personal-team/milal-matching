import {
  Alert, Box, Button, Chip, Collapse, List, ListItem, ListItemButton, ListItemText, Paper, Stack, Typography,
} from '@mui/material';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import FileDownloadIcon from '@mui/icons-material/FileDownload';
import { useAuth0 } from '@auth0/auth0-react';
import React, { useEffect, useMemo, useState } from 'react';
import { ACTIVE_FILTER_QUERY } from '../utils/constants';
import { AttendanceRow, exportAttendanceXlsx } from '../utils/attendanceExport';
import { getAttendance, getMilalFriendListLightweight } from '../utils/serverFunctions';
import DateRangeField, { COMMON_PRESETS, DateRangePreset, DateRangeValue, toDateString } from './DateRangeField';

type Person = { id: string; first_name: string; last_name: string };
type FriendAttendance = { friend: Person; dates: string[]; volunteers: string[] };

const fullName = (person: Person) => `${person.first_name} ${person.last_name}`;
const byName = (a: Person, b: Person) => a.first_name.localeCompare(b.first_name) || a.last_name.localeCompare(b.last_name);
const shortDate = (date: string) => {
  const [, month, day] = date.split('-').map(Number);
  return `${month}/${day}`;
};

const lastSaturday = () => {
  const today = new Date();
  const saturday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 1) % 7));
  return toDateString(saturday);
};

const PRESETS: DateRangePreset[] = [
  { label: 'Last Saturday', range: () => ({ start: lastSaturday(), end: lastSaturday() }) },
  ...COMMON_PRESETS,
];

// Which Milal friends came, for one day or a range (one day = a range that starts and ends on it)
export default function AttendanceCalendar() {
  const { getAccessTokenSilently } = useAuth0();
  const [range, setRange] = useState<DateRangeValue>(() => PRESETS[0].range());
  const [rows, setRows] = useState<AttendanceRow[] | null>(null);
  const [activeFriends, setActiveFriends] = useState<Person[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [showMissing, setShowMissing] = useState(false);
  const [exportError, setExportError] = useState(false);

  useEffect(() => {
    let current = true;
    (async () => {
      setRows(null);
      const token = await getAccessTokenSilently();
      const res = await getAttendance(token, range.start, range.end);
      if (!current) return;
      setLoadError(!!res.error);
      setRows(res.error ? [] : res.data);
    })();
    return () => {
      current = false;
    };
  }, [range, getAccessTokenSilently]);

  useEffect(() => {
    (async () => {
      const token = await getAccessTokenSilently();
      const res = await getMilalFriendListLightweight(token, ACTIVE_FILTER_QUERY);
      if (!res.error) setActiveFriends(res.data);
    })();
  }, [getAccessTokenSilently]);

  const { attended, days, missing } = useMemo(() => {
    const byFriend = new Map<string, { friend: Person; dates: Set<string>; volunteers: Set<string> }>();
    const daySet = new Set<string>();
    (rows || []).forEach((row) => {
      if (!row.milal_friend) return;
      daySet.add(row.match_date);
      const entry = byFriend.get(row.milal_friend.id)
        || { friend: row.milal_friend, dates: new Set<string>(), volunteers: new Set<string>() };
      entry.dates.add(row.match_date);
      if (row.volunteer) entry.volunteers.add(fullName(row.volunteer));
      byFriend.set(row.milal_friend.id, entry);
    });
    const list: FriendAttendance[] = Array.from(byFriend.values())
      .map(({ friend, dates, volunteers }) => ({ friend, dates: Array.from(dates).sort(), volunteers: Array.from(volunteers).sort() }))
      .sort((a, b) => byName(a.friend, b.friend));
    return {
      attended: list,
      days: Array.from(daySet).sort(),
      missing: activeFriends.filter((friend) => !byFriend.has(friend.id)).sort(byName),
    };
  }, [rows, activeFriends]);

  const singleDay = range.start === range.end;
  const describe = ({ dates, volunteers }: FriendAttendance) => {
    if (singleDay) return volunteers.length ? `With ${volunteers.join(', ')}` : 'No volunteer';
    return `${dates.length} of ${days.length} days · ${dates.map(shortDate).join(', ')}`;
  };

  const handleExport = async () => {
    setExportError(false);
    try {
      const suffix = singleDay ? range.start : `${range.start}_to_${range.end}`;
      await exportAttendanceXlsx(rows || [], `milal_friend_attendance_${suffix}.xlsx`);
    } catch (error) {
      console.error('Error exporting attendance:', error);
      setExportError(true);
    }
  };

  return (
    <Box sx={{ maxWidth: 720 }}>
      <Stack direction="row" spacing={1} alignItems="flex-start" sx={{ mb: 1 }}>
        <Box sx={{ flexGrow: 1 }}>
          <DateRangeField label="Dates" value={range} onChange={setRange} presets={PRESETS} size="small" fullWidth />
        </Box>
        <Button
          variant="outlined"
          startIcon={<FileDownloadIcon />}
          onClick={handleExport}
          disabled={!rows || rows.length === 0}
          sx={{ flexShrink: 0, height: 40 }}
        >
          Excel
        </Button>
      </Stack>

      {loadError && <Alert severity="error" sx={{ mb: 1 }}>Couldn't load attendance. Try another range or refresh.</Alert>}
      {exportError && <Alert severity="error" sx={{ mb: 1 }}>Couldn't build the spreadsheet.</Alert>}

      <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
        {rows === null
          ? 'Loading…'
          : days.length === 0
            ? `No Milal friends were recorded ${singleDay ? 'that day' : 'in this range'}.`
            : `${attended.length} friend${attended.length === 1 ? '' : 's'} came${singleDay ? '' : ` · ${days.length} Milal day${days.length === 1 ? '' : 's'}`}`}
      </Typography>

      {attended.length > 0 && (
        <Paper variant="outlined" sx={{ maxHeight: 'max(320px, calc(100dvh - 360px))', overflow: 'auto' }}>
          <List dense disablePadding>
            {attended.map((entry) => (
              <ListItem key={entry.friend.id} divider>
                <ListItemText
                  primary={fullName(entry.friend)}
                  secondary={describe(entry)}
                  secondaryTypographyProps={{ sx: { wordBreak: 'break-word' } }}
                />
                {!singleDay && <Chip size="small" label={entry.dates.length} sx={{ ml: 1 }} />}
              </ListItem>
            ))}
          </List>
        </Paper>
      )}

      {/* Active friends who didn't come: worth a check-in call */}
      {days.length > 0 && missing.length > 0 && (
        <Paper variant="outlined" sx={{ mt: 2 }}>
          <ListItemButton onClick={() => setShowMissing(!showMissing)}>
            <ListItemText
              primary={`Not seen ${singleDay ? 'that day' : 'in this range'} (${missing.length})`}
              secondary="Active Milal friends with no attendance"
            />
            {showMissing ? <ExpandLessIcon /> : <ExpandMoreIcon />}
          </ListItemButton>
          <Collapse in={showMissing}>
            <Typography variant="body2" sx={{ px: 2, pb: 2 }}>
              {missing.map(fullName).join(', ')}
            </Typography>
          </Collapse>
        </Paper>
      )}
    </Box>
  );
}
