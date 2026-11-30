import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AnswerResponse, JoinResponse, QuizSessionInfo, QuizSummary } from '../../../shared/api-types';
import type { QuizStreamEvent } from '../../../shared/quiz';
import { SESSION_COOKIE } from '../auth/session';
import type { Db } from '../db/client';
import { quizSessionPlayers, quizSessions } from '../db/schema';
import { HttpError, requireRole, requireUser } from '../http';
import { getQuizRow, listQuizzes, quizDefOf } from '../services/quiz';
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
} from '../services/quiz-live';

/** Rate-limit per logged-in session (many employees share one office IP). */
const perSession = (max: number, timeWindow: string) => ({
  rateLimit: { max, timeWindow, keyGenerator: (req: { cookies: Record<string, string | undefined>; ip: string }) => req.cookies[SESSION_COOKIE] ?? req.ip },
});

const pin6 = z.string().trim().regex(/^\d{6}$/, 'Mã PIN gồm 6 chữ số');
const joinBody = z.object({ pin: pin6, nickname: z.string().trim().max(40).optional() });
const choiceField = z.union([z.number().int().min(0).max(10), z.array(z.number().int().min(0).max(10)).min(1).max(6)]);
const answerBody = z.object({ sessionId: z.string().uuid(), index: z.number().int().min(0).max(1000), choice: choiceField });
const createBody = z.object({ quizId: z.string().uuid() });

const info = (s: LiveSession): QuizSessionInfo => ({
  sessionId: s.id,
  pin: s.pin,
  quizId: s.quiz.id,
  title: s.quiz.title,
  total: s.quiz.questions.length,
  status: s.status,
});

/** Write the final standings once the session ends (idempotent). */
const persist = async (db: Db, s: LiveSession) => {
  await db
    .insert(quizSessions)
    .values({ id: s.id, quizId: s.quiz.id, hostId: s.hostId, pin: s.pin, status: 'ended', endedAt: new Date(), results: finalStandings(s) })
    .onConflictDoNothing();
  const players = [...s.players.values()];
  if (players.length)
    await db
      .insert(quizSessionPlayers)
      .values(players.map((p) => ({ sessionId: s.id, userId: p.userId, nickname: p.nickname, score: p.score, correctCount: p.correctCount })))
      .onConflictDoNothing();
};

/** Live Kahoot-style quiz: SSE broadcast + POST answers, host-driven. Registered at prefix /quiz. */
export const quizRoutes = async (app: FastifyInstance) => {
  const { db } = app;

  // SSE stream — host + players subscribe by PIN.
  app.get('/stream', async (req, reply) => {
    const user = requireUser(req);
    const { pin } = z.object({ pin: pin6 }).parse(req.query);
    const session = getByPin(pin);
    if (!session) throw new HttpError(404, 'Phiên quiz không tồn tại hoặc đã kết thúc');

    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    raw.write('retry: 3000\n\n');

    const send = (event: QuizStreamEvent) => raw.write(`data: ${JSON.stringify(event)}\n\n`);
    const remove = addClient(session, { userId: user.id, send });
    const heartbeat = setInterval(() => {
      try {
        raw.write(': ping\n\n');
      } catch {
        /* closed */
      }
    }, 15_000);
    const cleanup = () => {
      clearInterval(heartbeat);
      remove();
    };
    req.raw.on('close', cleanup);
    req.raw.on('error', cleanup);
  });

  // Player: join by PIN (identity from the login cookie).
  app.post('/join', { config: perSession(30, '1 minute') }, async (req): Promise<JoinResponse> => {
    const user = requireUser(req);
    const body = joinBody.parse(req.body);
    const session = getByPin(body.pin);
    if (!session) throw new HttpError(404, 'Không tìm thấy phiên quiz với mã PIN này');
    const nickname = body.nickname ?? session.players.get(user.id)?.nickname ?? user.name;
    const player = joinSession(session, user.id, nickname);
    return { sessionId: session.id, pin: session.pin, title: session.quiz.title, nickname: player.nickname, total: session.quiz.questions.length, status: session.status };
  });

  // Player: submit an answer.
  app.post('/answer', { config: perSession(120, '1 minute') }, async (req): Promise<AnswerResponse> => {
    const user = requireUser(req);
    const body = answerBody.parse(req.body);
    recordAnswer(requireSession(body.sessionId), user.id, body.index, body.choice);
    return { accepted: true };
  });

  // Host: list quizzes to pick from (editor+).
  app.get('/quizzes', async (req): Promise<QuizSummary[]> => {
    requireRole(req, 'editor');
    return listQuizzes(db);
  });

  // Host: open a live session from a quiz.
  app.post('/sessions', async (req): Promise<QuizSessionInfo> => {
    const user = requireRole(req, 'editor');
    const { quizId } = createBody.parse(req.body);
    const quiz = quizDefOf(await getQuizRow(db, quizId));
    if (!quiz.questions.length) throw new HttpError(400, 'Quiz chưa có câu hỏi nào');
    return info(createSession(quiz, user.id));
  });

  // Host controls: advance (start / next question), reveal, end.
  app.post<{ Params: { id: string } }>('/sessions/:id/advance', async (req): Promise<QuizSessionInfo> => {
    const user = requireRole(req, 'editor');
    const session = requireSession(req.params.id);
    requireHost(session, user.id);
    advance(session);
    if (session.status === 'ended') await persist(db, session);
    return info(session);
  });

  app.post<{ Params: { id: string } }>('/sessions/:id/reveal', async (req): Promise<QuizSessionInfo> => {
    const user = requireRole(req, 'editor');
    const session = requireSession(req.params.id);
    requireHost(session, user.id);
    reveal(session);
    return info(session);
  });

  app.post<{ Params: { id: string } }>('/sessions/:id/end', async (req): Promise<QuizSessionInfo> => {
    const user = requireRole(req, 'editor');
    const session = requireSession(req.params.id);
    requireHost(session, user.id);
    endSession(session);
    await persist(db, session);
    return info(session);
  });
};
