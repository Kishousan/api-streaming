import { type FastifyInstance } from 'fastify';
import { Type } from '@sinclair/typebox';
import { streamingService } from './streaming.service';
import { authenticate } from '../../shared/middlewares/auth.middleware';
import { env } from '../../config/env';

export async function registerStreamingRoutes(app: FastifyInstance) {
  // GET /api/v1/videos/:id/stream - Master playlist
  app.get('/api/v1/videos/:id/stream', {
    preHandler: [authenticate],
    schema: {
      tags: ['Streaming'],
      summary: 'Get HLS master playlist for adaptive streaming',
      description: 'Returns the master .m3u8 playlist containing all available quality levels (360p, 480p, 720p, 1080p)',
      security: [{ bearerAuth: [] }],
      params: Type.Object({
        id: Type.String({ format: 'uuid', description: 'Video ID' }),
      }),
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const result = await streamingService.getMasterPlaylist(id);

    // Increment view count with deduplication (fire and forget)
    streamingService.recordView(id, request.ip).catch(() => {});

    const { content, contentType } = result as { content: string; contentType: string };
    return reply
      .header('Content-Type', contentType)
      .header('Cache-Control', 'no-cache')
      .send(content);
  });

  // GET /api/v1/videos/:id/stream/:quality - Quality playlist
  app.get('/api/v1/videos/:id/stream/:quality', {
    preHandler: [authenticate],
    schema: {
      tags: ['Streaming'],
      summary: 'Get quality-specific HLS playlist',
      description: 'Returns the .m3u8 playlist for a specific quality level containing segment references',
      security: [{ bearerAuth: [] }],
      params: Type.Object({
        id: Type.String({ format: 'uuid', description: 'Video ID' }),
        quality: Type.Union(
          [Type.Literal('360'), Type.Literal('480'), Type.Literal('720'), Type.Literal('1080')],
          { description: 'Quality level' }
        ),
      }),
    },
  }, async (request, reply) => {
    const { id, quality } = request.params as { id: string; quality: string };
    const result = await streamingService.getQualityPlaylist(id, parseInt(quality));

    const { content, contentType } = result as { content: string; contentType: string };
    return reply
      .header('Content-Type', contentType)
      .header('Cache-Control', 'no-cache')
      .send(content);
  });

  // GET /api/v1/videos/:id/stream/:quality/:segment - TS segment
  app.get('/api/v1/videos/:id/stream/:quality/:segment', {
    preHandler: [authenticate],
    schema: {
      tags: ['Streaming'],
      summary: 'Get HLS .ts segment file',
      description: 'Returns a video segment file (.ts) for the specified quality. Supports HTTP Range requests.',
      security: [{ bearerAuth: [] }],
      params: Type.Object({
        id: Type.String({ format: 'uuid', description: 'Video ID' }),
        quality: Type.String({ description: 'Quality level (360, 480, 720, 1080)' }),
        segment: Type.String({ description: 'Segment filename (e.g. stream_720_001.ts)' }),
      }),
    },
  }, async (request, reply) => {
    const { id, quality, segment } = request.params as { id: string; quality: string; segment: string };

    if (env.STORAGE_MODE === 's3') {
      // S3 mode: redirect to signed URL — data flows directly from S3 to client
      const signedUrl = await streamingService.getSegmentSignedUrl(id, parseInt(quality), segment);
      return reply.code(302).redirect(signedUrl);
    }

    // Local mode: stream from disk
    const segmentPath = streamingService.getSegmentPath(id, parseInt(quality), segment);
    const rangeHeader = request.headers.range;
    const result = await streamingService.createRangeStream(segmentPath, rangeHeader);
    reply.headers(result.headers);
    return reply.status(result.statusCode).send(result.stream);
  });
}
