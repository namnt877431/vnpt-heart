import type { FastifyInstance } from 'fastify';
import type { QuizDetail, QuizSummary } from '../../../../shared/api-types';
import { requireRole } from '../../http';
import { audit } from '../../services/audit';
import { createQuiz, deleteQuiz, getQuizDetail, listQuizzes, updateQuiz } from '../../services/quiz';

/** Admin CRUD for the quiz bank (editor+). Registered under /api/admin. */
export const adminQuizRoutes = async (app: FastifyInstance) => {
  const { db } = app;

  app.get('/quizzes', async (req): Promise<QuizSummary[]> => {
    requireRole(req, 'editor');
    return listQuizzes(db);
  });

  app.get<{ Params: { id: string } }>('/quizzes/:id', async (req): Promise<QuizDetail> => {
    requireRole(req, 'editor');
    return getQuizDetail(db, req.params.id);
  });

  app.post('/quizzes', async (req): Promise<QuizDetail> => {
    const user = requireRole(req, 'editor');
    const quiz = await createQuiz(db, req.body, user.id);
    await audit(db, user.id, 'create', 'quiz', quiz.id, { title: quiz.title });
    return quiz;
  });

  app.put<{ Params: { id: string } }>('/quizzes/:id', async (req): Promise<QuizDetail> => {
    const user = requireRole(req, 'editor');
    const quiz = await updateQuiz(db, req.params.id, req.body);
    await audit(db, user.id, 'update', 'quiz', quiz.id, { title: quiz.title });
    return quiz;
  });

  app.delete<{ Params: { id: string } }>('/quizzes/:id', async (req) => {
    const user = requireRole(req, 'editor');
    await deleteQuiz(db, req.params.id);
    await audit(db, user.id, 'delete', 'quiz', req.params.id);
    return { deleted: true };
  });
};
