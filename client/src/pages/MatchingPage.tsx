import * as React from 'react';
import Tabs from '@mui/material/Tabs';
import Tab from '@mui/material/Tab';
import Typography from '@mui/material/Typography';
import Box from '@mui/material/Box';
import UserMatch from '../components/UserMatch';
import MatchBoard from '../components/MatchBoard';

// Remembered by name (not index) so reordering tabs doesn't send people to the wrong one
const TAB_STORAGE_KEY = 'matchingPageTabName';
const TABS = ['today', 'classic'] as const;

interface TabPanelProps {
  children?: React.ReactNode;
  index: number;
  value: number;
  padding?: any;
}

function CustomTabPanel(props: TabPanelProps) {
  const { children, value, index, padding = 3, ...other } = props;

  return (
    <div
      role="tabpanel"
      hidden={value !== index}
      id={`simple-tabpanel-${index}`}
      aria-labelledby={`simple-tab-${index}`}
      {...other}
    >
      {value === index && (
        <Box sx={{ p: padding }}>
          <Typography component="div">{children}</Typography>
        </Box>
      )}
    </div>
  );
}

function a11yProps(index: number) {
  return {
    id: `simple-tab-${index}`,
    'aria-controls': `simple-tabpanel-${index}`,
  };
}

export default function MatchingPage() {
  const [value, setValue] = React.useState(() => {
    try {
      const saved = TABS.indexOf(localStorage.getItem(TAB_STORAGE_KEY) as typeof TABS[number]);
      return saved === -1 ? 0 : saved;
    } catch {
      return 0;
    }
  });

  const handleChange = (event: React.SyntheticEvent, newValue: number) => {
    setValue(newValue);
    try {
      localStorage.setItem(TAB_STORAGE_KEY, TABS[newValue]);
    } catch {
      // Storage unavailable (e.g. private mode); just don't remember the tab
    }
  };

  return (
    <Box sx={{ width: '100%' }}>
      <Box sx={{ borderBottom: 1, borderColor: 'divider' }}>
        <Tabs value={value} onChange={handleChange} aria-label="basic tabs example">
          <Tab label="Today" {...a11yProps(0)} />
          <Tab label="Classic" {...a11yProps(1)} />
        </Tabs>
      </Box>
      <CustomTabPanel value={value} index={0} padding={{ xs: 0, sm: 3 }}>
        <MatchBoard />
      </CustomTabPanel>
      <CustomTabPanel value={value} index={1}>
        <UserMatch />
      </CustomTabPanel>
    </Box>
  );
}