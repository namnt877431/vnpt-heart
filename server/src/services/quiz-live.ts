import { randomUUID } from 'node:crypto';
import {
  correctIndicesOf,
  isAnswerCorrect,
  quizPoints,
  type QuizDef,
  type QuizEndedEvent,
  type QuizLeaderRow,
  type QuizLobbyEvent,
  type QuizQuestionEvent,
  type QuizRevealEvent,
  type QuizStreamEvent,
  type QuizStatus,
} from '../../../shared/quiz';
import { HttpError } from '../http';

/**
 * In-memory manager for live quiz sessions. This is the single source of truth
 * while a session runs (current question, who answered, running score); the DB
 * only keeps the final standings. Pure of Fastify: SSE clients are plain
 * `{ userId, send }` sinks, so the whole lifecycle is unit-testable.
 *
 * Assumes ONE server process (true today, behind Caddy). Scaling to several
 * processes would need a shared store / pub-sub — noted, not built.
 */

export interface SseClient {
  userId: string;
  send: (event: QuizStreamEvent) => void;
}

interface LivePlayer {
  userId: string;
  nickname: string;
  score: number;
  correctCount: number;
  /** Consecutive correct answers (for the streak bonus). */
  streak: number;
  /** index -> chosen option(s) (one for single-answer, several for multi). */
  answers: Map<number, number[]>;
  /** Points earned on the current question (0 until they answer). */
  lastGain: number;
}

export interface LiveSession {
  id: string;
  pin: string;
  quiz: QuizDef;
  hostId: string;
  status: QuizStatus;
  /** Current question index; -1 while in the lobby. */
  index: number;
  questionStartedAt: number;
  players: Map<string, LivePlayer>;
  clients: Set<SseClient>;
  endedAt?: number;
}

const sessions = new Map<string, LiveSession>();
const byPin = new Map<string, string>();

/** Keep an ended session around briefly so late reconnects still get the podium. */
const DISPOSE_AFTER_MS = 5 * 60_000;

const freshPin = (): string => {
  for (let i = 0; i < 50; i++) {
    const pin = String(Math.floor(100000 + Math.random() * 900000));
    if (!byPin.has(pin)) return pin;
  }
  throw new HttpError(503, 'Hệ thống đang bận, thử lại sau');
};

const limitMs = (s: LiveSession) => s.quiz.perQuestionSec * 1000;

// ------------------------------------------------------------------ lookups

export const getById = (id: string): LiveSession | undefined => sessions.get(id);
export const getByPin = (pin: string): LiveSession | undefined => {
  const id = byPin.get(pin);
  return id ? sessions.get(id) : undefined;
};

export const requireSession = (id: string): LiveSession => {
  const s = sessions.get(id);
  if (!s) throw new HttpError(404, 'Phiên quiz không tồn tại hoặc đã kết thúc');
  return s;
};

/** Only the host that opened the session may drive it. */
export const requireHost = (s: LiveSession, userId: string): void => {
  if (s.hostId !== userId) throw new HttpError(403, 'Chỉ người tạo phiên mới điều khiển được');
};

// ------------------------------------------------------------------ events

const leaderboard = (s: LiveSession): QuizLeaderRow[] =>
  [...s.players.values()]
    .sort((a, b) => b.score - a.score)
    .map((p, i) => ({ userId: p.userId, nickname: p.nickname, score: p.score, rank: i + 1, lastGain: p.lastGain }));

const tallyFor = (s: LiveSession, index: number): number[] => {
  const q = s.quiz.questions[index];
  const counts = q ? q.options.map(() => 0) : [];
  for (const p of s.players.values()) {
    for (const choice of p.answers.get(index) ?? []) {
      if (choice >= 0 && choice < counts.length) counts[choice]++;
    }
  }
  return counts;
};

const answeredCount = (s: LiveSession, index: number): number => {
  let n = 0;
  for (const p of s.players.values()) if (p.answers.has(index)) n++;
  return n;
};

const lobbyEvent = (s: LiveSession): QuizLobbyEvent => ({
  kind: 'lobby',
  status: 'lobby',
  pin: s.pin,
  title: s.quiz.title,
  total: s.quiz.questions.length,
  players: [...s.players.values()].map((p) => ({ userId: p.userId, nickname: p.nickname })),
});

const questionEvent = (s: LiveSession): QuizQuestionEvent => {
  const q = s.quiz.questions[s.index];
  return {
    kind: 'question',
    index: s.index,
    total: s.quiz.questions.length,
    text: q.text,
    options: q.options,
    image: q.image,
    multi: q.multi,
    perQuestionSec: s.quiz.perQuestionSec,
    startedAt: s.questionStartedAt,
    serverNow: Date.now(),
    answered: answeredCount(s, s.index),
    players: s.players.size,
  };
};

const revealEvent = (s: LiveSession): QuizRevealEvent => {
  const q = s.quiz.questions[s.index];
  return {
    kind: 'reveal',
    index: s.index,
    total: s.quiz.questions.length,
    correct: q.correct,
    correctList: correctIndicesOf(q),
    explain: q.explain ?? '',
    tally: tallyFor(s, s.index),
    leaderboard: leaderboard(s),
  };
};

const endedEvent = (s: LiveSession): QuizEndedEvent => ({ kind: 'ended', podium: leaderboard(s) });

/** The event a newly-connected client should receive for the current state. */
export const snapshotFor = (s: LiveSession): QuizStreamEvent => {
  switch (s.status) {
    case 'question':
      return questionEvent(s);
    case 'reveal':
      return revealEvent(s);
    case 'ended':
      return endedEvent(s);
    default:
      return lobbyEvent(s);
  }
};

export const broadcast = (s: LiveSession, event: QuizStreamEvent): void => {
  for (const c of s.clients) {
    try {
      c.send(event);
    } catch {
      /* a dead connection is cleaned up on its own 'close' */
    }
  }
};

// ------------------------------------------------------------------ lifecycle

export const createSession = (quiz: QuizDef, hostId: string): LiveSession => {
  const session: LiveSession = {
    id: randomUUID(),
    pin: freshPin(),
    quiz,
    hostId,
    status: 'lobby',
    index: -1,
    questionStartedAt: 0,
    players: new Map(),
    clients: new Set(),
  };
  sessions.set(session.id, session);
  byPin.set(session.pin, session.id);
  return session;
};

export const joinSession = (s: LiveSession, userId: string, nickname: string): LivePlayer => {
  if (s.status === 'ended') throw new HttpError(409, 'Phiên quiz đã kết thúc');
  const name = nickname.trim().slice(0, 40);
  let player = s.players.get(userId);
  if (player) {
    if (name) player.nickname = name;
  } else {
    player = { userId, nickname: name || 'Người chơi', score: 0, correctCount: 0, streak: 0, answers: new Map(), lastGain: 0 };
    s.players.set(userId, player);
  }
  if (s.status === 'lobby') broadcast(s, lobbyEvent(s));
  return player;
};

export const addClient = (s: LiveSession, client: SseClient): (() => void) => {
  s.clients.add(client);
  client.send(snapshotFor(s));
  return () => {
    s.clients.delete(client);
  };
};

export const recordAnswer = (s: LiveSession, userId: string, index: number, choice: number | number[]): void => {
  if (s.status !== 'question') throw new HttpError(409, 'Chưa tới lúc trả lời');
  if (index !== s.index) throw new HttpError(409, 'Câu hỏi đã chuyển, câu trả lời không hợp lệ');
  const player = s.players.get(userId);
  if (!player) throw new HttpError(403, 'Bạn chưa tham gia phiên quiz này');
  if (player.answers.has(index)) throw new HttpError(409, 'Bạn đã trả lời câu này');
  const q = s.quiz.questions[index];
  const chosen = [...new Set(Array.isArray(choice) ? choice : [choice])];
  if (!chosen.length) throw new HttpError(400, 'Chưa chọn đáp án');
  if (chosen.some((c) => c < 0 || c >= q.options.length)) throw new HttpError(400, 'Lựa chọn không hợp lệ');

  player.answers.set(index, chosen);
  const correct = isAnswerCorrect(q, chosen);
  const gain = quizPoints(correct, Date.now() - s.questionStartedAt, limitMs(s), player.streak);
  player.lastGain = gain;
  player.score += gain;
  if (correct) {
    player.correctCount++;
    player.streak++;
  } else {
    player.streak = 0;
  }
  // Let the host screen see the count climb.
  broadcast(s, { kind: 'count', index, answered: answeredCount(s, index), players: s.players.size });
};

/** Lobby/reveal -> next question, or -> ended when there are no more. */
export const advance = (s: LiveSession): LiveSession => {
  if (s.status === 'ended') throw new HttpError(409, 'Phiên quiz đã kết thúc');
  const next = s.index + 1;
  if (next >= s.quiz.questions.length) return endSession(s);
  s.index = next;
  s.status = 'question';
  s.questionStartedAt = Date.now();
  for (const p of s.players.values()) p.lastGain = 0;
  broadcast(s, questionEvent(s));
  return s;
};

export const reveal = (s: LiveSession): LiveSession => {
  if (s.status !== 'question') throw new HttpError(409, 'Không có câu hỏi nào đang mở');
  s.status = 'reveal';
  broadcast(s, revealEvent(s));
  return s;
};

export const endSession = (s: LiveSession): LiveSession => {
  s.status = 'ended';
  s.endedAt = Date.now();
  broadcast(s, endedEvent(s));
  byPin.delete(s.pin);
  setTimeout(() => dispose(s.id), DISPOSE_AFTER_MS).unref?.();
  return s;
};

/** Final standings to persist when a session ends. */
export const finalStandings = (s: LiveSession): QuizLeaderRow[] => leaderboard(s);

export const dispose = (id: string): void => {
  const s = sessions.get(id);
  if (!s) return;
  byPin.delete(s.pin);
  sessions.delete(id);
};
