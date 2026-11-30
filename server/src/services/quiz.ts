import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { QuizDetail, QuizSummary } from '../../../shared/api-types';
import type { QuizDef } from '../../../shared/quiz';
import type { Db } from '../db/client';
import { quizzes } from '../db/schema';
import { HttpError } from '../http';

const text = (max = 2000) => z.string().trim().min(1, 'Không được để trống').max(max);
const optText = (max = 2000) => z.string().trim().max(max);

/** An embedded picture (data URL). Capped so one quiz can't bloat the row. */
const imageDataUrl = z
  .string()
  .startsWith('data:image/', 'Ảnh phải là tệp ảnh')
  .max(2_000_000, 'Ảnh quá lớn (tối đa ~1.5MB sau khi nén)')
  .optional();

export const quizQuestionSchema = z
  .object({
    text: text(500),
    options: z.array(text(300)).min(2, 'Cần ít nhất 2 phương án').max(6),
    correct: z.number().int().min(0),
    explain: optText(500).default(''),
    image: imageDataUrl,
    multi: z.boolean().optional(),
    correctList: z.array(z.number().int().min(0)).max(6).optional(),
  })
  .refine((q) => q.correct < q.options.length, { message: 'Đáp án đúng không nằm trong danh sách phương án', path: ['correct'] })
  .refine((q) => !q.multi || (!!q.correctList && q.correctList.length > 0 && q.correctList.every((i) => i < q.options.length)), {
    message: 'Câu nhiều đáp án cần ít nhất 1 đáp án đúng hợp lệ',
    path: ['correctList'],
  });

export const quizSaveSchema = z.object({
  title: text(120),
  description: optText(500).default(''),
  perQuestionSec: z.number().int().min(5).max(120).default(20),
  questions: z.array(quizQuestionSchema).min(1, 'Quiz cần ít nhất 1 câu hỏi').max(60),
});

type QuizRow = typeof quizzes.$inferSelect;

const summary = (q: QuizRow): QuizSummary => ({
  id: q.id,
  title: q.title,
  description: q.description,
  questionCount: q.questions.length,
  perQuestionSec: q.perQuestionSec,
  updatedAt: q.updatedAt.toISOString(),
});

const detail = (q: QuizRow): QuizDetail => ({ ...summary(q), questions: q.questions });

export const listQuizzes = async (db: Db): Promise<QuizSummary[]> => {
  const rows = await db.select().from(quizzes).orderBy(desc(quizzes.updatedAt));
  return rows.map(summary);
};

export const getQuizRow = async (db: Db, id: string): Promise<QuizRow> => {
  const [row] = await db.select().from(quizzes).where(eq(quizzes.id, id)).limit(1);
  if (!row) throw new HttpError(404, 'Không tìm thấy quiz');
  return row;
};

export const getQuizDetail = async (db: Db, id: string): Promise<QuizDetail> => detail(await getQuizRow(db, id));

/** The in-memory shape the live session needs. */
export const quizDefOf = (q: QuizRow): QuizDef => ({
  id: q.id,
  title: q.title,
  description: q.description,
  perQuestionSec: q.perQuestionSec,
  questions: q.questions,
});

export const createQuiz = async (db: Db, input: unknown, userId: string): Promise<QuizDetail> => {
  const body = quizSaveSchema.parse(input);
  const [row] = await db.insert(quizzes).values({ ...body, createdBy: userId }).returning();
  return detail(row);
};

export const updateQuiz = async (db: Db, id: string, input: unknown): Promise<QuizDetail> => {
  const body = quizSaveSchema.parse(input);
  const [row] = await db.update(quizzes).set({ ...body, updatedAt: new Date() }).where(eq(quizzes.id, id)).returning();
  if (!row) throw new HttpError(404, 'Không tìm thấy quiz');
  return detail(row);
};

export const deleteQuiz = async (db: Db, id: string): Promise<void> => {
  const [row] = await db.delete(quizzes).where(eq(quizzes.id, id)).returning({ id: quizzes.id });
  if (!row) throw new HttpError(404, 'Không tìm thấy quiz');
};
