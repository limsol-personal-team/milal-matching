export const AUTH_REDIRECT = "AUTH_REDIRECT";

export enum UserTypes {
  Volunteers = "volunteers",
  MilalFriends = "milal_friends"
}

export const SERVICE_TYPES = [
  "saturday_agape",
  "orientation",
  "backfill",
  "other"
];

// How each service type reads on the Hours page (keys mirror records/models.py VolunteerHours.SERVICE_TYPES)
export const SERVICE_TYPE_LABELS: Record<string, { label: string; hint: string }> = {
  other: { label: 'Special event', hint: 'Retreats, camps, fundraisers, one-off events' },
  orientation: { label: 'Orientation', hint: 'New volunteer orientation' },
  saturday_agape: { label: 'Saturday Agape', hint: 'A Saturday someone served but didn\'t check in' },
  backfill: { label: 'Backfill', hint: 'Older hours from before the app' },
};

// Auth0 Permissions
export const AUTH0_ADMIN_PERM = "admin";

// Filter constants
export const ACTIVE_FILTER_QUERY = "active=true";