import {
  Box, Button, Chip, Dialog, DialogActions, DialogContent, InputAdornment, Stack, TextField, Typography, useMediaQuery,
  useTheme,
} from '@mui/material';
import DateRangeIcon from '@mui/icons-material/DateRange';
import React, { useState } from 'react';
import { DateRange, DayPicker } from 'react-day-picker';
import 'react-day-picker/style.css';

// Dates are "YYYY-MM-DD" strings in local time; "" = open-ended (only when allowEmpty)
export interface DateRangeValue {
  start: string;
  end: string;
}

export interface DateRangePreset {
  label: string;
  range: () => DateRangeValue;
}

const toDate = (value: string) => {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
};

export const toDateString = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const formatDay = (value: string, withYear: boolean) =>
  toDate(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(withYear && { year: 'numeric' }) });

export const formatDateRange = (value: DateRangeValue, emptyLabel = 'All dates') => {
  const { start, end } = value;
  if (!start && !end) return emptyLabel;
  if (start && !end) return `From ${formatDay(start, true)}`;
  if (!start && end) return `Through ${formatDay(end, true)}`;
  if (start === end) return formatDay(start, true);
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  return `${formatDay(start, !sameYear)} – ${formatDay(end, true)}`;
};

const monthRange = (offset: number): DateRangeValue => {
  const now = new Date();
  return {
    start: toDateString(new Date(now.getFullYear(), now.getMonth() + offset, 1)),
    end: toDateString(new Date(now.getFullYear(), now.getMonth() + offset + 1, 0)),
  };
};

const lastMonths = (months: number): DateRangeValue => {
  const now = new Date();
  return { start: toDateString(new Date(now.getFullYear(), now.getMonth() - months, now.getDate())), end: toDateString(now) };
};

export const COMMON_PRESETS: DateRangePreset[] = [
  { label: 'This month', range: () => monthRange(0) },
  { label: 'Last month', range: () => monthRange(-1) },
  { label: 'Last 3 months', range: () => lastMonths(3) },
  { label: 'This year', range: () => ({ start: `${new Date().getFullYear()}-01-01`, end: toDateString(new Date()) }) },
  { label: 'Last year', range: () => ({ start: `${new Date().getFullYear() - 1}-01-01`, end: `${new Date().getFullYear() - 1}-12-31` }) },
];

interface Props {
  label: string;
  value: DateRangeValue;
  onChange: (value: DateRangeValue) => void;
  presets?: DateRangePreset[];
  // Adds an "All dates" option that clears the range
  allowEmpty?: boolean;
  emptyLabel?: string;
  size?: 'small' | 'medium';
  fullWidth?: boolean;
}

/**
 * One calendar for a date range: tap the first day, then the last day. Quick presets apply immediately.
 * Saturdays (Milal days) are bold.
 */
export default function DateRangeField({
  label, value, onChange, presets = COMMON_PRESETS, allowEmpty = false, emptyLabel = 'All dates', size, fullWidth,
}: Props) {
  const theme = useTheme();
  const wide = useMediaQuery(theme.breakpoints.up('sm'));
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange | undefined>();

  const openPicker = () => {
    setDraft(value.start ? { from: toDate(value.start), to: value.end ? toDate(value.end) : undefined } : undefined);
    setOpen(true);
  };

  const apply = (next: DateRangeValue) => {
    onChange(next);
    setOpen(false);
  };

  const applyDraft = () => {
    if (!draft?.from) return;
    apply({ start: toDateString(draft.from), end: toDateString(draft.to || draft.from) });
  };

  const hint = !draft?.from
    ? 'Tap the first day'
    : !draft.to
      ? 'Now tap the last day (or Apply for just this day)'
      : formatDateRange({ start: toDateString(draft.from), end: toDateString(draft.to) });

  return (
    <>
      <TextField
        label={label}
        value={formatDateRange(value, emptyLabel)}
        onClick={openPicker}
        size={size}
        fullWidth={fullWidth}
        InputProps={{
          readOnly: true,
          endAdornment: <InputAdornment position="end"><DateRangeIcon color="action" /></InputAdornment>,
        }}
        inputProps={{ style: { cursor: 'pointer' } }}
        sx={{ cursor: 'pointer', minWidth: 220 }}
      />
      <Dialog open={open} onClose={() => setOpen(false)} maxWidth={false}>
        <DialogContent sx={{ px: { xs: 1.5, sm: 3 }, pb: 0 }}>
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ mb: 1 }}>
            {allowEmpty && <Chip label={emptyLabel} onClick={() => apply({ start: '', end: '' })} />}
            {presets.map((preset) => (
              <Chip key={preset.label} label={preset.label} onClick={() => apply(preset.range())} />
            ))}
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ minHeight: 20 }}>{hint}</Typography>
          <Box
            sx={{
              display: 'flex',
              justifyContent: 'center',
              '--rdp-accent-color': theme.palette.primary.main,
              '--rdp-accent-background-color': theme.palette.action.selected,
              '--rdp-day-height': '42px',
              '--rdp-day-width': '42px',
              '--rdp-day_button-height': '40px',
              '--rdp-day_button-width': '40px',
              '& .milal-saturday': { fontWeight: 700 },
            }}
          >
            <DayPicker
              mode="range"
              resetOnSelect
              selected={draft}
              onSelect={setDraft}
              numberOfMonths={wide ? 2 : 1}
              defaultMonth={draft?.from ? (wide && draft.to ? new Date(draft.to.getFullYear(), draft.to.getMonth() - 1) : draft.from) : undefined}
              captionLayout="dropdown"
              startMonth={new Date(2020, 0)}
              endMonth={new Date(new Date().getFullYear() + 1, 11)}
              modifiers={{ saturday: { dayOfWeek: [6] } }}
              modifiersClassNames={{ saturday: 'milal-saturday' }}
            />
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={applyDraft} disabled={!draft?.from}>Apply</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
