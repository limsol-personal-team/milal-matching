import { v4 as uuid } from 'uuid';
import { TodayBoardData } from '../types/modelSchema';

// Mirror the server's match rules so the board updates before the request finishes
export const addMatchLocally = (board: TodayBoardData, friendId: string, volunteerId: string | null): TodayBoardData => {
  const friendMatches = board.matches.filter((m) => m.milal_friend === friendId);
  if (friendMatches.some((m) => m.volunteer === volunteerId)) return board;
  if (volunteerId === null && friendMatches.some((m) => m.volunteer)) return board;
  const matches = volunteerId
    ? board.matches.filter((m) => !(m.milal_friend === friendId && m.volunteer === null))
    : board.matches;
  return {
    ...board,
    matches: [...matches, { id: `pending-${uuid()}`, milal_friend: friendId, volunteer: volunteerId, created_at: new Date().toISOString() }],
  };
};

export const removeMatchLocally = (board: TodayBoardData, friendId: string, volunteerId: string | null): TodayBoardData => ({
  ...board,
  // Like the server: without a volunteer every match for the friend is cleared
  matches: board.matches.filter(
    (m) => !(m.milal_friend === friendId && (volunteerId === null || m.volunteer === volunteerId))
  ),
});
