import { type FastifyInstance } from 'fastify';
import { Type } from '@sinclair/typebox';
import { catalogService } from './catalog.service';
import { authenticate, requireRole } from '../../shared/middlewares/auth.middleware';
import { videoService } from '../videos/video.service';

export async function registerCatalogRoutes(app: FastifyInstance) {
  // GET /api/v1/categories
  app.get('/api/v1/categories', {
    schema: {
      tags: ['Catalog'],
      summary: 'List all categories with video counts',
    },
  }, async () => {
    return catalogService.listCategories();
  });

  // POST /api/v1/categories (admin only)
  app.post('/api/v1/categories', {
    preHandler: [authenticate, requireRole('ADMIN')],
    schema: {
      tags: ['Catalog'],
      summary: 'Create a new category (admin only)',
      security: [{ bearerAuth: [] }],
      body: Type.Object({
        name: Type.String({ minLength: 1, maxLength: 100 }),
        description: Type.Optional(Type.String({ maxLength: 500 })),
      }),
    },
  }, async (request, reply) => {
    const category = await catalogService.createCategory(request.body as { name: string; description?: string });
    return reply.status(201).send(category);
  });

  // POST /api/v1/videos/:id/categories (admin only)
  app.post('/api/v1/videos/:id/categories', {
    preHandler: [authenticate, requireRole('ADMIN')],
    schema: {
      tags: ['Catalog'],
      summary: 'Assign a category to a video (admin only)',
      security: [{ bearerAuth: [] }],
      params: Type.Object({ id: Type.String({ format: 'uuid' }) }),
      body: Type.Object({
        categoryId: Type.String({ format: 'uuid' }),
      }),
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { categoryId } = request.body as { categoryId: string };
    const result = await catalogService.assignCategoryToVideo(id, categoryId);
    return reply.status(201).send(result);
  });

  // GET /api/v1/videos/search
  app.get('/api/v1/videos/search', {
    schema: {
      tags: ['Catalog'],
      summary: 'Search videos by title or description',
      querystring: Type.Object({
        q: Type.String({ minLength: 1, description: 'Search query' }),
        page: Type.Optional(Type.Number({ minimum: 1, default: 1 })),
        limit: Type.Optional(Type.Number({ minimum: 1, maximum: 100, default: 20 })),
      }),
    },
  }, async (request) => {
    const { q, page = 1, limit = 20 } = request.query as { q: string; page?: number; limit?: number };
    return videoService.searchVideos(q, page, limit);
  });
}
