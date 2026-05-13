import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import compress from '@fastify/compress';
import rateLimit from '@fastify/rate-limit';
import multipart from '@fastify/multipart';
import jwt from '@fastify/jwt';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import fastifyStatic from '@fastify/static';
import { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import path from 'path';
import { env } from './config/env';
import { errorHandler } from './shared/errors/error-handler';
import { redis } from './shared/redis/redis-client';
import { registerAuthRoutes } from './modules/auth/auth.routes';
import { registerVideoRoutes } from './modules/videos/video.routes';
import { registerStreamingRoutes } from './modules/streaming/streaming.routes';
import { registerCatalogRoutes } from './modules/catalog/catalog.routes';
import { registerHistoryRoutes } from './modules/videos/history.routes';

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: env.NODE_ENV === 'production' ? 'info' : 'debug',
    },
    bodyLimit: env.MAX_FILE_SIZE,
  }).withTypeProvider<TypeBoxTypeProvider>();

  // Security headers
  await app.register(helmet, {
    contentSecurityPolicy: env.NODE_ENV === 'production',
    crossOriginOpenerPolicy: env.NODE_ENV === 'production',
    crossOriginResourcePolicy: env.NODE_ENV === 'production',
  });

  // CORS
  await app.register(cors, {
    origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(','),
    credentials: true,
  });

  // Compression (gzip + brotli)
  await app.register(compress, { threshold: 1024 });

  // Rate limiting — use shared Redis instance
  await app.register(rateLimit, {
    max: env.RATE_LIMIT_MAX,
    timeWindow: env.RATE_LIMIT_WINDOW as `${number} ${string}`,
    redis: redis,
  });

  // JWT
  await app.register(jwt, {
    secret: env.JWT_SECRET,
    sign: { expiresIn: env.JWT_ACCESS_EXPIRY },
  });

  // Multipart upload (stream to disk)
  await app.register(multipart, {
    limits: {
      fileSize: env.MAX_FILE_SIZE,
      files: 1,
      fields: 10,
      fieldSize: 1024 * 1024, // 1MB max per field
    },
  });

  // Swagger / OpenAPI documentation (development only)
  if (env.NODE_ENV !== 'production') {
    await app.register(swagger, {
      openapi: {
        openapi: '3.0.3',
        info: {
          title: 'VOD Streaming API',
          description: 'High-performance Video on Demand streaming API with HLS transcoding',
          version: '1.0.0',
        },
        servers: [{ url: 'http://localhost:3000', description: 'Development' }],
        components: {
          securitySchemes: {
            bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
          },
        },
        tags: [
          { name: 'Auth', description: 'Authentication endpoints' },
          { name: 'Videos', description: 'Video management' },
          { name: 'Streaming', description: 'HLS streaming delivery' },
          { name: 'Catalog', description: 'Categories and search' },
          { name: 'History', description: 'Watch history and progress' },
        ],
      },
    });

    await app.register(swaggerUi, {
      routePrefix: '/documentation',
      uiConfig: { docExpansion: 'list', deepLinking: true },
    });
  }

  // Global error handler
  app.setErrorHandler(errorHandler);

  // Serve thumbnails as static files (local mode only)
  if (env.STORAGE_MODE === 'local') {
    await app.register(fastifyStatic, {
      root: path.resolve(env.THUMBNAIL_DIR),
      prefix: '/storage/thumbnails/',
      decorateReply: false,
    });
  }

  // Health check
  app.get('/health', async () => ({
    status: 'ok',
    timestamp: new Date().toISOString(),
  }));

  // Register all route modules
  await registerAuthRoutes(app);
  await registerVideoRoutes(app);
  await registerStreamingRoutes(app);
  await registerCatalogRoutes(app);
  await registerHistoryRoutes(app);

  return app;
}
