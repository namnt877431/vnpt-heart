import { describe, expect, it } from 'vitest';
import {
  QUIZ_BASE_POINTS,
  correctIndicesOf,
  isAnswerCorrect,
  quizPoints,
  type QuizDef,
  type QuizRevealEvent,
  type QuizStreamEvent,
} from '../../shared/quiz';
import {
  addClient,
  advance,
  createSession,
  endSession,
  finalStandings,
  getByPin,
  joinSession,
  recordAnswer,
  requireHost,
  requireSession,
  reveal,
  type LiveSession,
} from '../src/services/quiz-live';

const quiz: QuizDef = {
  id: '11111111-1111-1111-1111-111111111111',
  title: 'Văn hóa VNPT',
  description: '',
  perQuestionSec: 20,
  questions: [
    { text: 'Câu 1?', options: ['A', 'B', 'C'], correct: 1, explain: 'Vì B.' },
    { text: 'Câu 2?', options: ['X', 'Y'], correct: 0, explain: 'Vì X.' },
  ],
};

describe('quizPoints', () => {
  it('gives nothing for a wrong answer', () => {
    expect(quizPoints(false, 0, 20_000)).toBe(0);
  });
  it('gives full points for an instant correct answer', () => {
    expect(quizPoints(true, 0, 20_000)).toBe(QUIZ_BASE_POINTS);
  });
  it('decays to half at the buzzer', () => {
    expect(quizPoints(true, 20_000, 20_000)).toBe(QUIZ_BASE_POINTS / 2);
  });
  it('never rewards a late answer more than the buzzer', () => {
    expect(quizPoints(true, 999_999, 20_000)).toBe(QUIZ_BASE_POINTS / 2);
  });
  it('adds a streak bonus, capped', () => {
    expect(quizPoints(true, 0, 20_000, 3)).toBe(QUIZ_BASE_POINTS + 300);
    expect(quizPoints(true, 0, 20_000, 99)).toBe(QUIZ_BASE_POINTS + 500);
  });
});

describe('answer correctness', () => {
  const single = { text: 'q', options: ['A', 'B', 'C'], correct: 1, explain: '' };
  const multi = { text: 'q', options: ['A', 'B', 'C', 'D'], correct: 0, explain: '', multi: true, correctList: [0, 2] };

  it('single-answer: exactly the correct option', () => {
    expect(correctIndicesOf(single)).toEqual([1]);
    expect(isAnswerCorrect(single, [1])).toBe(true);
    expect(isAnswerCorrect(single, [0])).toBe(false);
    expect(isAnswerCorrect(single, [1, 2])).toBe(false);
  });

  it('multi-answer: all-or-nothing, order-independent', () => {
    expect(correctIndicesOf(multi)).toEqual([0, 2]);
    expect(isAnswerCorrect(multi, [0, 2])).toBe(true);
    expect(isAnswerCorrect(multi, [2, 0])).toBe(true);
    expect(isAnswerCorrect(multi, [0])).toBe(false); // partial
    expect(isAnswerCorrect(multi, [0, 2, 1])).toBe(false); // extra
  });
});

/** Collect every event broadcast to a subscribed client. */
const sink = (s: LiveSession, userId: string) => {
  const events: QuizStreamEvent[] = [];
  addClient(s, { userId, send: (e) => events.push(e) });
  return events;
};

describe('live session lifecycle', () => {
  it('runs a full session and ranks faster correct answers higher', () => {
    const s = createSession(quiz, 'host-1');
    expect(getByPin(s.pin)).toBe(s);
    expect(requireSession(s.id)).toBe(s);

    joinSession(s, 'u-fast', 'Lan');
    joinSession(s, 'u-slow', 'Minh');

    const feed = sink(s, 'u-fast');
    expect(feed.at(-1)?.kind).toBe('lobby');

    // Question 1
    advance(s);
    expect(s.status).toBe('question');
    expect(feed.at(-1)?.kind).toBe('question');

    s.questionStartedAt = Date.now() - 1000; // Lan answers early
    recordAnswer(s, 'u-fast', 0, 1); // correct
    s.questionStartedAt = Date.now() - 15_000; // Minh answers late
    recordAnswer(s, 'u-slow', 0, 1); // correct but slower

    reveal(s);
    const rev = feed.at(-1) as QuizRevealEvent;
    expect(rev.kind).toBe('reveal');
    expect(rev.correct).toBe(1);
    expect(rev.correctList).toEqual([1]);
    expect(rev.tally).toEqual([0, 2, 0]); // both picked option 1
    expect(rev.leaderboard[0].userId).toBe('u-fast'); // faster = higher
    expect(rev.leaderboard[0].score).toBeGreaterThan(rev.leaderboard[1].score);

    // Question 2 then end
    advance(s);
    expect(s.status).toBe('question');
    recordAnswer(s, 'u-fast', 1, 1); // wrong
    recordAnswer(s, 'u-slow', 1, 0); // correct
    reveal(s);
    advance(s); // no more questions -> ended
    expect(s.status).toBe('ended');

    const standings = finalStandings(s);
    expect(standings).toHaveLength(2);
    expect(standings.reduce((n, p) => n + (p.rank === 1 ? 1 : 0), 0)).toBe(1);
  });

  it('rejects answering before a question, twice, or to the wrong index', () => {
    const s = createSession(quiz, 'host-2');
    joinSession(s, 'u1', 'A');
    expect(() => recordAnswer(s, 'u1', 0, 0)).toThrow(); // status is lobby
    advance(s);
    recordAnswer(s, 'u1', 0, 1);
    expect(() => recordAnswer(s, 'u1', 0, 1)).toThrow(); // already answered
    expect(() => recordAnswer(s, 'u1', 5, 0)).toThrow(); // wrong index
    expect(() => recordAnswer(s, 'ghost', 0, 0)).toThrow(); // never joined
  });

  it('only lets the host drive the session', () => {
    const s = createSession(quiz, 'host-3');
    expect(() => requireHost(s, 'someone-else')).toThrow();
    expect(() => requireHost(s, 'host-3')).not.toThrow();
  });

  it('gives each active session a distinct PIN', () => {
    const a = createSession(quiz, 'h');
    const b = createSession(quiz, 'h');
    expect(a.pin).not.toBe(b.pin);
    endSession(a);
    endSession(b);
  });
});
