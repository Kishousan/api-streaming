import { type FastifyInstance } from 'fastify';
import { Type } from '@sinclair/typebox';
import { videoService } from './video.service';
import { authenticate, getAuthUser } from '../../shared/middlewares/auth.middleware';
import { VideoResponse, UpdateVideoBody, VideoListQuery, UploadVideoBody } from './video.schema';
import { UuidParam } from '../../shared/schemas/common.schema';
import { ValidationError } from '../../shared/errors/index';

export async function registerVideoRoutes(app: FastifyInstance) {
  // POST /api/v1/videos - Upload video
  // Multipart routes skip Fastify body validation — @fastify/multipart handles parsing,
  // and the handler validates MIME type manually. Schema kept for Swagger UI docs only.
  app.post('/api/v1/videos', {
    preHandler: [authenticate],
    schema: {
      tags: ['Videos'],
      summary: 'Upload a new video',
      description: 'Upload a video file (MP4, MOV, AVI, MKV, WebM). The video will be transcoded to HLS automatically.',
      security: [{ bearerAuth: [] }],
      consumes: ['multipart/form-data'],
      body: UploadVideoBody,
      response: { 201: VideoResponse },
    },
    validatorCompiler: () => () => true,
  }, async (request, reply) => {
    const data = await request.file();
    if (!data) {
      throw new ValidationError('No file uploaded');
    }

    const title = (data.fields.title as any)?.value || data.filename;
    const description = (data.fields.description as any)?.value as string | undefined;

    const video = await videoService.uploadVideo(
      { filename: data.filename, mimetype: data.mimetype, stream: data.file },
      getAuthUser(request).id,
      { title, description }
    );

    return reply.status(201).send(video);
  });

  // GET /api/v1/videos - List videos
  app.get('/api/v1/videos', {
    schema: {
      tags: ['Videos'],
      summary: 'List videos with pagination and filters',
      querystring: VideoListQuery,
    },
  }, async (request) => {
    const query = request.query as {
      page?: number;
      limit?: number;
      status?: string;
      userId?: string;
      categoryId?: string;
    };

    return videoService.listVideos({
      page: query.page || 1,
      limit: query.limit || 20,
      status: query.status,
      userId: query.userId,
      categoryId: query.categoryId,
    });
  });

  // GET /api/v1/videos/:id - Video details
  app.get('/api/v1/videos/:id', {
    schema: {
      tags: ['Videos'],
      summary: 'Get video details by ID',
      params: UuidParam,
      response: { 200: VideoResponse },
    },
  }, async (request) => {
    const { id } = request.params as { id: string };
    return videoService.getVideoById(id);
  });

  // PUT /api/v1/videos/:id - Update video metadata
  app.put('/api/v1/videos/:id', {
    preHandler: [authenticate],
    schema: {
      tags: ['Videos'],
      summary: 'Update video metadata (title, description)',
      security: [{ bearerAuth: [] }],
      params: UuidParam,
      body: UpdateVideoBody,
      response: { 200: VideoResponse },
    },
  }, async (request) => {
    const { id } = request.params as { id: string };
    return videoService.updateVideo(
      id,
      request.body as { title?: string; description?: string },
      getAuthUser(request).id,
      getAuthUser(request).role
    );
  });

  // DELETE /api/v1/videos/:id - Delete video
  app.delete('/api/v1/videos/:id', {
    preHandler: [authenticate],
    schema: {
      tags: ['Videos'],
      summary: 'Delete a video (owner or admin only)',
      security: [{ bearerAuth: [] }],
      params: UuidParam,
      response: { 204: Type.Null() },
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    await videoService.deleteVideo(id, getAuthUser(request).id, getAuthUser(request).role);
    return reply.status(204).send();
  });
}
