import type { JoinResponse, QuizDetail, QuizSaveRequest, QuizSessionInfo, QuizSummary } from '../../../shared/api-types';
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
  type QuizStatus,
  type QuizStreamEvent,
} from '../../../shared/quiz';
import { api, API_MODE, apiGet, apiPost } from './api';
import { me } from './player';

/**
 * Client for the live Kahoot-style quiz, in both modes:
 *   - API mode: SSE stream (server -> client) + POST (client -> server).
 *   - Demo mode (offline / GitHub Pages): a local simulated room with bot
 *     players so the host screen and a solo player can be demoed with no server.
 * Both the host and join screens talk only to the controllers below.
 */

const SSE_BASE = `${import.meta.env.VITE_API_BASE ?? ''}/api`;

export type QuizListener = (e: QuizStreamEvent) => void;

export interface HostController {
  info: QuizSessionInfo;
  subscribe(fn: QuizListener): () => void;
  advance(): Promise<void>;
  reveal(): Promise<void>;
  end(): Promise<void>;
  close(): void;
}

export interface PlayerController {
  info: JoinResponse;
  subscribe(fn: QuizListener): () => void;
  answer(index: number, choice: number[]): Promise<void>;
  close(): void;
}

export const listQuizzes = async (): Promise<QuizSummary[]> =>
  API_MODE ? apiGet<QuizSummary[]>('/quiz/quizzes') : demoSummaries();

/** Authoring (editor+): CRUD on the quiz bank. API mode reuses /admin/quizzes. */
export const getQuiz = async (id: string): Promise<QuizDetail> =>
  API_MODE ? apiGet<QuizDetail>(`/admin/quizzes/${id}`) : demoGetQuiz(id);

export const saveQuiz = async (id: string | null, body: QuizSaveRequest): Promise<QuizDetail> =>
  API_MODE
    ? id
      ? api<QuizDetail>('PUT', `/admin/quizzes/${id}`, body)
      : api<QuizDetail>('POST', '/admin/quizzes', body)
    : demoSaveQuiz(id, body);

export const deleteQuiz = async (id: string): Promise<void> => {
  if (API_MODE) await api('DELETE', `/admin/quizzes/${id}`);
  else {
    const i = DEMO_QUIZZES.findIndex((q) => q.id === id);
    if (i >= 0) DEMO_QUIZZES.splice(i, 1);
  }
};

export const startHost = (quizId: string): Promise<HostController> => (API_MODE ? apiHost(quizId) : demoHost(quizId));
export const joinQuiz = (pin: string, nickname: string): Promise<PlayerController> => (API_MODE ? apiJoin(pin, nickname) : demoJoin(pin, nickname));

// ------------------------------------------------------------------ API mode

const openStream = (pin: string) => {
  const listeners = new Set<QuizListener>();
  let last: QuizStreamEvent | null = null;
  const es = new EventSource(`${SSE_BASE}/quiz/stream?pin=${encodeURIComponent(pin)}`);
  es.onmessage = (ev) => {
    try {
      const e = JSON.parse(ev.data) as QuizStreamEvent;
      last = e;
      listeners.forEach((f) => f(e));
    } catch {
      /* ignore keep-alive / malformed frames */
    }
  };
  return {
    subscribe(fn: QuizListener) {
      listeners.add(fn);
      if (last) fn(last);
      return () => listeners.delete(fn);
    },
    close() {
      es.close();
      listeners.clear();
    },
  };
};

const apiHost = async (quizId: string): Promise<HostController> => {
  const info = await apiPost<QuizSessionInfo>('/quiz/sessions', { quizId });
  const stream = openStream(info.pin);
  const control = (verb: string) => apiPost(`/quiz/sessions/${info.sessionId}/${verb}`).then(() => undefined);
  return {
    info,
    subscribe: stream.subscribe,
    advance: () => control('advance'),
    reveal: () => control('reveal'),
    end: () => control('end'),
    close: stream.close,
  };
};

const apiJoin = async (pin: string, nickname: string): Promise<PlayerController> => {
  const info = await apiPost<JoinResponse>('/quiz/join', { pin, nickname });
  const stream = openStream(info.pin);
  return {
    info,
    subscribe: stream.subscribe,
    answer: (index, choice) => apiPost('/quiz/answer', { sessionId: info.sessionId, index, choice }).then(() => undefined),
    close: stream.close,
  };
};

// ------------------------------------------------------------------ demo mode

// TODO(content): sample quizzes for the offline demo — replace with official VNPT material.
const DEMO_QUIZZES: QuizDef[] = [
  {
    id: 'demo-quiz-vanhoa',
    title: 'Đố vui Văn hóa VNPT',
    description: 'Bộ câu hỏi mẫu về giá trị cốt lõi và ứng xử.',
    perQuestionSec: 20,
    questions: [
      { text: 'Giá trị cốt lõi "Tận tâm" của VNPT hướng tới điều gì?', options: ['Phục vụ khách hàng hết lòng', 'Tối đa lợi nhuận', 'Làm việc cầm chừng'], correct: 0, explain: 'Tận tâm là phục vụ khách hàng và đồng nghiệp hết lòng.' },
      { text: 'Khi khách hàng phàn nàn, việc nên làm đầu tiên là gì?', options: ['Lắng nghe và xin lỗi', 'Phân trần ngay', 'Chuyển máy cho người khác'], correct: 0, explain: 'Lắng nghe và đồng cảm trước, rồi mới xử lý.' },
      { text: 'Trang phục khi tiếp khách tại điểm giao dịch nên như thế nào?', options: ['Gọn gàng, đúng đồng phục', 'Tùy thích', 'Chỉ cần sạch'], correct: 0, explain: 'Đồng phục gọn gàng thể hiện hình ảnh chuyên nghiệp.' },
      { text: 'Thông tin khách hàng là loại thông tin nào?', options: ['Bảo mật, không chia sẻ tùy tiện', 'Công khai', 'Dùng chung thoải mái'], correct: 0, explain: 'Thông tin khách hàng phải được bảo mật.' },
    ],
  },
  {
    id: 'demo-quiz-attvsld',
    title: 'Đố vui An toàn - 5S',
    description: 'Câu hỏi mẫu về an toàn lao động và 5S.',
    perQuestionSec: 20,
    questions: [
      { text: '5S gồm những chữ S nào?', options: ['Sàng lọc, Sắp xếp, Sạch sẽ, Săn sóc, Sẵn sàng', 'Sạch, Sáng, Sang, Sẵn, Sâu', 'Sắp, Sửa, Sạch, Sẵn, Siêng'], correct: 0, explain: 'Đó là 5 bước của 5S.' },
      { text: 'Khi phát hiện dây điện hở, bạn nên làm gì?', options: ['Báo ngay và cô lập khu vực', 'Tự sửa bằng tay', 'Bỏ qua'], correct: 0, explain: 'Báo người có chuyên môn và cảnh báo khu vực nguy hiểm.' },
      { text: '"Sàng lọc" trong 5S nghĩa là gì?', options: ['Loại bỏ thứ không cần thiết', 'Lau dọn hằng ngày', 'Sắp theo màu'], correct: 0, explain: 'Sàng lọc = bỏ đi những thứ không cần dùng.' },
    ],
  },
];

const demoSummaries = (): QuizSummary[] =>
  DEMO_QUIZZES.map((q) => ({ id: q.id, title: q.title, description: q.description, questionCount: q.questions.length, perQuestionSec: q.perQuestionSec, updatedAt: new Date().toISOString() }));

const demoDetail = (q: QuizDef): QuizDetail => ({
  id: q.id,
  title: q.title,
  description: q.description,
  perQuestionSec: q.perQuestionSec,
  questionCount: q.questions.length,
  updatedAt: new Date().toISOString(),
  questions: q.questions,
});

const demoGetQuiz = (id: string): QuizDetail => {
  const q = DEMO_QUIZZES.find((x) => x.id === id);
  if (!q) throw new Error('Không tìm thấy quiz (demo)');
  return demoDetail(q);
};

const demoSaveQuiz = (id: string | null, body: QuizSaveRequest): QuizDetail => {
  if (id) {
    const q = DEMO_QUIZZES.find((x) => x.id === id);
    if (!q) throw new Error('Không tìm thấy quiz (demo)');
    Object.assign(q, { title: body.title, description: body.description, perQuestionSec: body.perQuestionSec, questions: body.questions });
    return demoDetail(q);
  }
  const fresh: QuizDef = { id: `demo-${Date.now()}`, title: body.title, description: body.description, perQuestionSec: body.perQuestionSec, questions: body.questions };
  DEMO_QUIZZES.push(fresh);
  return demoDetail(fresh);
};

const BOT_NAMES = ['Lan (demo)', 'Minh (demo)', 'Hùng (demo)', 'Thảo (demo)'];

interface LocalPlayer {
  userId: string;
  nickname: string;
  score: number;
  correct: number;
  streak: number;
  answers: Map<number, number[]>;
  lastGain: number;
  bot: boolean;
}

class LocalRoom {
  readonly pin = String(Math.floor(100000 + Math.random() * 900000));
  readonly sessionId = `demo-${this.pin}`;
  status: QuizStatus = 'lobby';
  index = -1;
  startedAt = 0;
  players = new Map<string, LocalPlayer>();
  private listeners = new Set<QuizListener>();
  private timers: ReturnType<typeof setTimeout>[] = [];
  autopilot = false;

  constructor(readonly quiz: QuizDef) {
    BOT_NAMES.forEach((nickname, i) =>
      this.players.set(`bot-${i}`, { userId: `bot-${i}`, nickname, score: 0, correct: 0, streak: 0, answers: new Map(), lastGain: 0, bot: true }),
    );
  }

  private leaderboard(): QuizLeaderRow[] {
    return [...this.players.values()]
      .sort((a, b) => b.score - a.score)
      .map((p, i) => ({ userId: p.userId, nickname: p.nickname, score: p.score, rank: i + 1, lastGain: p.lastGain }));
  }

  private answered(index: number): number {
    let n = 0;
    for (const p of this.players.values()) if (p.answers.has(index)) n++;
    return n;
  }

  private lobbyEvent(): QuizLobbyEvent {
    return { kind: 'lobby', status: 'lobby', pin: this.pin, title: this.quiz.title, total: this.quiz.questions.length, players: [...this.players.values()].map((p) => ({ userId: p.userId, nickname: p.nickname })) };
  }

  private questionEvent(): QuizQuestionEvent {
    const q = this.quiz.questions[this.index];
    return { kind: 'question', index: this.index, total: this.quiz.questions.length, text: q.text, options: q.options, image: q.image, multi: q.multi, perQuestionSec: this.quiz.perQuestionSec, startedAt: this.startedAt, serverNow: Date.now(), answered: this.answered(this.index), players: this.players.size };
  }

  private revealEvent(): QuizRevealEvent {
    const q = this.quiz.questions[this.index];
    const tally = q.options.map(() => 0);
    for (const p of this.players.values()) {
      for (const c of p.answers.get(this.index) ?? []) {
        if (c >= 0 && c < tally.length) tally[c]++;
      }
    }
    return { kind: 'reveal', index: this.index, total: this.quiz.questions.length, correct: q.correct, correctList: correctIndicesOf(q), explain: q.explain ?? '', tally, leaderboard: this.leaderboard() };
  }

  private endedEvent(): QuizEndedEvent {
    return { kind: 'ended', podium: this.leaderboard() };
  }

  snapshot(): QuizStreamEvent {
    if (this.status === 'question') return this.questionEvent();
    if (this.status === 'reveal') return this.revealEvent();
    if (this.status === 'ended') return this.endedEvent();
    return this.lobbyEvent();
  }

  private emit(e: QuizStreamEvent) {
    this.listeners.forEach((f) => f(e));
  }

  subscribe(fn: QuizListener) {
    this.listeners.add(fn);
    fn(this.snapshot());
    return () => this.listeners.delete(fn);
  }

  addHuman(nickname: string) {
    const existing = this.players.get(me.id);
    if (existing) existing.nickname = nickname || existing.nickname;
    else this.players.set(me.id, { userId: me.id, nickname: nickname || 'Bạn', score: 0, correct: 0, streak: 0, answers: new Map(), lastGain: 0, bot: false });
    if (this.status === 'lobby') this.emit(this.lobbyEvent());
  }

  advance() {
    const next = this.index + 1;
    if (next >= this.quiz.questions.length) return this.end();
    this.index = next;
    this.status = 'question';
    this.startedAt = Date.now();
    for (const p of this.players.values()) p.lastGain = 0;
    this.emit(this.questionEvent());
    const q = this.quiz.questions[this.index];
    const correctSet = correctIndicesOf(q);
    for (const p of this.players.values()) {
      if (!p.bot) continue;
      const choice = Math.random() < 0.65 ? correctSet : [Math.floor(Math.random() * q.options.length)];
      this.timers.push(setTimeout(() => this.answer(p.userId, this.index, choice), 1000 + Math.random() * (q ? this.quiz.perQuestionSec * 600 : 5000)));
    }
    if (this.autopilot) this.timers.push(setTimeout(() => this.reveal(), this.quiz.perQuestionSec * 1000 + 1500));
  }

  reveal() {
    if (this.status !== 'question') return;
    this.status = 'reveal';
    this.emit(this.revealEvent());
    if (this.autopilot) this.timers.push(setTimeout(() => this.advance(), 4000));
  }

  end() {
    this.status = 'ended';
    this.emit(this.endedEvent());
    this.clearTimers();
    if (currentRoom === this) currentRoom = null;
  }

  answer(userId: string, index: number, choice: number | number[]) {
    if (this.status !== 'question' || index !== this.index) return;
    const p = this.players.get(userId);
    if (!p || p.answers.has(index)) return;
    const q = this.quiz.questions[index];
    const chosen = [...new Set(Array.isArray(choice) ? choice : [choice])];
    if (!chosen.length || chosen.some((c) => c < 0 || c >= q.options.length)) return;
    p.answers.set(index, chosen);
    const correct = isAnswerCorrect(q, chosen);
    const gain = quizPoints(correct, Date.now() - this.startedAt, this.quiz.perQuestionSec * 1000, p.streak);
    p.lastGain = gain;
    p.score += gain;
    if (correct) {
      p.correct++;
      p.streak++;
    } else p.streak = 0;
    this.emit({ kind: 'count', index, answered: this.answered(index), players: this.players.size });
  }

  private clearTimers() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }

  dispose() {
    this.clearTimers();
    this.listeners.clear();
    if (currentRoom === this) currentRoom = null;
  }
}

let currentRoom: LocalRoom | null = null;

const demoHost = async (quizId: string): Promise<HostController> => {
  const quiz = DEMO_QUIZZES.find((q) => q.id === quizId) ?? DEMO_QUIZZES[0];
  const room = new LocalRoom(quiz);
  currentRoom = room;
  return {
    info: { sessionId: room.sessionId, pin: room.pin, quizId: quiz.id, title: quiz.title, total: quiz.questions.length, status: room.status },
    subscribe: (fn) => room.subscribe(fn),
    advance: async () => room.advance(),
    reveal: async () => room.reveal(),
    end: async () => room.end(),
    close: () => room.dispose(),
  };
};

const demoJoin = async (pin: string, nickname: string): Promise<PlayerController> => {
  // Join the host's running room if there is one; otherwise spin up a
  // self-running room (autopilot) so a solo player still gets the full flow.
  let room = currentRoom && currentRoom.pin === pin ? currentRoom : null;
  if (!room) {
    room = new LocalRoom(DEMO_QUIZZES[0]);
    currentRoom = room;
    room.autopilot = true;
    room.addHuman(nickname);
    setTimeout(() => room!.advance(), 1500);
  } else {
    room.addHuman(nickname);
  }
  const theRoom = room;
  return {
    info: { sessionId: theRoom.sessionId, pin: theRoom.pin, title: theRoom.quiz.title, nickname: nickname || 'Bạn', total: theRoom.quiz.questions.length, status: theRoom.status },
    subscribe: (fn) => theRoom.subscribe(fn),
    answer: async (index, choice) => theRoom.answer(me.id, index, choice),
    close: () => {
      /* keep the room alive if the host owns it; autopilot rooms clean up on end */
    },
  };
};
