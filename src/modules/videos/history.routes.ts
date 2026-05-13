import { type FastifyInstance } from 'fastify';
import { Type } from '@sinclair/typebox';
import { historyService } from './history.service';
import { authenticate, getAuthUser } from '../../shared/middlewares/auth.middleware';

export async function registerHistoryRoutes(app: FastifyInstance) {
  // POST /api/v1/videos/:id/progress
  app.post('/api/v1/videos/:id/progress', {
    preHandler: [authenticate],
    schema: {
      tags: ['History'],
      summary: 'Update watch progress for a video',
      description: 'Upserts the watch progress. Marks as completed when progress >= 95% of duration.',
      security: [{ bearerAuth: [] }],
      params: Type.Object({ id: Type.String({ format: 'uuid', description: 'Video ID' }) }),
      body: Type.Object({
        progressSeconds: Type.Number({ minimum: 0, description: 'Seconds watched' }),
      }),
    },
  }, async (request) => {
    const { id } = request.params as { id: string };
    const { progressSeconds } = request.body as { progressSeconds: number };
    return historyService.upsertProgress(getAuthUser(request).id, id, progressSeconds);
  });

  // GET /api/v1/history
  app.get('/api/v1/history', {
    preHandler: [authenticate],
    schema: {
      tags: ['History'],
      summary: 'Get watch history for the authenticated user',
      description: 'Returns a paginated list of videos the user has watched, ordered by most recent.',
      security: [{ bearerAuth: [] }],
      querystring: Type.Object({
        page: Type.Optional(Type.Number({ minimum: 1, default: 1 })),
        limit: Type.Optional(Type.Number({ minimum: 1, maximum: 100, default: 20 })),
      }),
    },
  }, async (request) => {
    const { page = 1, limit = 20 } = request.query as { page?: number; limit?: number };
    return historyService.getUserHistory(getAuthUser(request).id, page, limit);
  });
}
