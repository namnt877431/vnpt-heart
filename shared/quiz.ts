import type { ChoiceQuestion } from './game-types';

/**
 * Live "Kahoot-style" quiz — a separate real-time mode, NOT a map GameType.
 * A host opens a session from a saved quiz, players join by PIN, everyone
 * answers the same question at once, points scale with speed, and a
 * per-session leaderboard is pushed after every question.
 *
 * This file is shared client <-> server: no npm, no DOM/Node imports.
 * The server is authoritative for scoring (quizPoints); the client only
 * shows provisional feedback. Transport is SSE (server -> client) + POST
 * (client -> server); these are the event payloads the server broadcasts.
 */

/**
 * One quiz question (the map's choice question + quiz extras).
 * `image` is a self-contained data URL (data:image/...;base64,...) so it works
 * identically in demo (offline) and API mode with no file storage — the author
 * uploads their own picture, which is downscaled client-side before saving.
 * `multi` marks a multiple-answer question: the full correct set is `correctList`
 * (single-answer questions keep using `correct`). True/False is just a two-option
 * single-answer question (labels "Đúng"/"Sai"), so it needs no extra field.
 */
export type QuizQuestion = ChoiceQuestion & {
  image?: string;
  multi?: boolean;
  correctList?: number[];
};

/** A saved quiz in the bank (authored in the admin page). */
export interface QuizDef {
  id: string;
  title: string;
  description: string;
  /** Seconds a player has to answer each question. */
  perQuestionSec: number;
  questions: QuizQuestion[];
}

export type QuizStatus = 'lobby' | 'question' | 'reveal' | 'ended';

// ------------------------------------------------------------------ scoring

/** Full points for an instant correct answer; decays to half at the buzzer. */
export const QUIZ_BASE_POINTS = 1000;
/** Bonus per consecutive correct answer (streak), capped. */
export const QUIZ_STREAK_BONUS = 100;
export const QUIZ_STREAK_CAP = 5;

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** The set of correct option indices (several for a multi-answer question). */
export const correctIndicesOf = (q: QuizQuestion): number[] =>
  q.multi && q.correctList && q.correctList.length ? [...q.correctList] : [q.correct];

/** All-or-nothing: the chosen set must equal the correct set exactly. */
export const isAnswerCorrect = (q: QuizQuestion, chosen: number[]): boolean => {
  const correct = correctIndicesOf(q);
  const picked = new Set(chosen);
  return picked.size === correct.length && correct.every((c) => picked.has(c));
};

/**
 * Points for one answer. Wrong = 0. Correct = base scaled by remaining time
 * (1000 instant → 500 at the buzzer) plus a streak bonus.
 * @param streak number of consecutive correct answers BEFORE this one.
 */
export const quizPoints = (correct: boolean, elapsedMs: number, limitMs: number, streak = 0): number => {
  if (!correct) return 0;
  const frac = limitMs > 0 ? clamp(elapsedMs / limitMs, 0, 1) : 1;
  const speed = Math.round(QUIZ_BASE_POINTS * (1 - frac / 2));
  const bonus = clamp(streak, 0, QUIZ_STREAK_CAP) * QUIZ_STREAK_BONUS;
  return speed + bonus;
};

// ------------------------------------------------------------------ SSE events

export interface QuizPlayerLobby {
  userId: string;
  nickname: string;
}

export interface QuizLeaderRow {
  userId: string;
  nickname: string;
  score: number;
  rank: number;
  /** Points gained on the question just revealed (reveal/ended events). */
  lastGain?: number;
}

/** Waiting room: who has joined, and the quiz title. */
export interface QuizLobbyEvent {
  kind: 'lobby';
  status: 'lobby';
  pin: string;
  title: string;
  total: number;
  players: QuizPlayerLobby[];
}

/** A question is live. Never carries `correct`. */
export interface QuizQuestionEvent {
  kind: 'question';
  index: number;
  total: number;
  text: string;
  options: string[];
  /** Optional illustration (data URL), shown above the answers. */
  image?: string;
  /** True = several options may be correct (player picks a set, then submits). */
  multi?: boolean;
  perQuestionSec: number;
  /** Epoch ms when the question opened (server clock). */
  startedAt: number;
  /** Server clock now, so clients can align the countdown. */
  serverNow: number;
  answered: number;
  players: number;
}

/** Lightweight tick while a question is open: how many have answered. */
export interface QuizCountEvent {
  kind: 'count';
  index: number;
  answered: number;
  players: number;
}

/** Answers revealed: the correct option, the tally per option, the leaderboard. */
export interface QuizRevealEvent {
  kind: 'reveal';
  index: number;
  total: number;
  /** First correct option (kept for single-answer rendering / back-compat). */
  correct: number;
  /** Every correct option index (one for single-answer, several for multi). */
  correctList: number[];
  explain: string;
  /** Count of players who picked each option. */
  tally: number[];
  leaderboard: QuizLeaderRow[];
}

/** The session is over. Final standings. */
export interface QuizEndedEvent {
  kind: 'ended';
  podium: QuizLeaderRow[];
}

export type QuizStreamEvent =
  | QuizLobbyEvent
  | QuizQuestionEvent
  | QuizCountEvent
  | QuizRevealEvent
  | QuizEndedEvent;
