import type { ScreenId } from '../../core/screens';
import { avatarScreen } from './avatar';
import { badgesScreen } from './badges';
import { chapterScreen } from './chapter';
import { gamesScreen } from './games';
import { groupScreen } from './group';
import { homeScreen } from './home';
import { leaderboardScreen } from './leaderboard';
import { levelScreen } from './level';
import { quizEditScreen } from './quiz-edit';
import { quizHostScreen } from './quiz-host';
import { quizJoinScreen } from './quiz-join';
import { shareScreen } from './share';
import type { ScreenModule } from './types';

/** Screen registry used by the router. Every ScreenId must have an entry. */
export const SCREENS: Record<ScreenId, ScreenModule> = {
  home: homeScreen,
  chapter: chapterScreen,
  level: levelScreen,
  games: gamesScreen,
  leaderboard: leaderboardScreen,
  badges: badgesScreen,
  group: groupScreen,
  avatar: avatarScreen,
  share: shareScreen,
  'quiz-join': quizJoinScreen,
  'quiz-host': quizHostScreen,
  'quiz-edit': quizEditScreen,
};
