export interface MilalFriendData {
  id: string;
  created_at: string;
  last_updated: string;
  description: string;
  dob: string;
  first_name: string;
  last_name: string;
  active: boolean;
  is_day_matched: boolean;
  recommended_match: Record<string, string | number>[];
}

export interface VolunteerData {
  id: string;
  created_at: string;
  last_updated: string;
  description: string;
  dob: string;
  first_name: string;
  last_name: string;
  active: boolean;
  graduation_year: number;
  is_day_matched: boolean;
  recommended_match: Record<string, string | number>[];
  hours: number;
  bonus_hours: number;
}

export interface MatchData {
  id: string;
  milal_friend: MilalFriendData;
  volunteer: VolunteerData;
  created_at: string;
  last_updated: string;
  match_date: string;
}

export interface VolunteerHoursData {
  id: string;
  created_at: string;
  last_updated: string;
  service_type: string;
  service_date: string;
  hours: number;
  description: string;
  volunteer: string;
  email: string;
}

// GET /api/records/today_board
export interface BoardPerson {
  id: string;
  first_name: string;
  last_name: string;
}

export interface BoardMatch {
  id: string;
  volunteer: string | null;
  milal_friend: string | null;
  created_at: string;
}

export interface TodayBoardData {
  date: string;
  volunteers: BoardPerson[];
  unlinked_checkins: { email_id: string; email: string; display_name: string }[];
  friends: BoardPerson[];
  matches: BoardMatch[];
  recent_friend_ids: string[];
  suggestions: Record<string, { milal_friend: string; count: number }[]>;
}
