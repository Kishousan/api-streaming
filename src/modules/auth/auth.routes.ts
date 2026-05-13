import { type FastifyInstance } from 'fastify';
import { authService } from './auth.service';
import { RegisterBody, LoginBody, RefreshBody, LogoutBody, AuthResponse } from './auth.schema';
import { authenticate, getAuthUser } from '../../shared/middlewares/auth.middleware';

export async function registerAuthRoutes(app: FastifyInstance) {
  app.post('/api/v1/auth/register', {
    schema: {
      tags: ['Auth'],
      summary: 'Register a new user',
      body: RegisterBody,
      response: { 201: AuthResponse },
    },
  }, async (request, reply) => {
    const user = await authService.register(request.body as { email: string; password: string; name: string });
    const tokens = authService.generateTokenPair(user, app.jwt.sign.bind(app.jwt));
    await authService.storeRefreshToken(tokens.refreshToken, user.id);
    return reply.status(201).send({ ...tokens, user });
  });

  app.post('/api/v1/auth/login', {
    schema: {
      tags: ['Auth'],
      summary: 'Login and get tokens',
      body: LoginBody,
      response: { 200: AuthResponse },
    },
  }, async (request, reply) => {
    const { email, password } = request.body as { email: string; password: string };
    const user = await authService.login(email, password);
    const tokens = authService.generateTokenPair(user, app.jwt.sign.bind(app.jwt));
    await authService.storeRefreshToken(tokens.refreshToken, user.id);
    return reply.send({ ...tokens, user });
  });

  app.post('/api/v1/auth/refresh', {
    schema: {
      tags: ['Auth'],
      summary: 'Refresh access token',
      body: RefreshBody,
      response: { 200: AuthResponse },
    },
  }, async (request, reply) => {
    const { refreshToken } = request.body as { refreshToken: string };
    const user = await authService.verifyRefreshToken(refreshToken, app.jwt.verify.bind(app.jwt) as any);
    const tokens = authService.generateTokenPair(user, app.jwt.sign.bind(app.jwt));
    await authService.storeRefreshToken(tokens.refreshToken, user.id);
    return reply.send({ ...tokens, user });
  });

  app.post('/api/v1/auth/logout', {
    preHandler: [authenticate],
    schema: {
      tags: ['Auth'],
      summary: 'Logout (revoke refresh token)',
      security: [{ bearerAuth: [] }],
      body: LogoutBody,
      response: { 200: { type: 'object', properties: { message: { type: 'string' } } } },
    },
  }, async (request, reply) => {
    const { refreshToken } = request.body as { refreshToken: string };
    await authService.revokeRefreshToken(refreshToken);
    return reply.send({ message: 'Logged out successfully' });
  });

  app.post('/api/v1/auth/logout-all', {
    preHandler: [authenticate],
    schema: {
      tags: ['Auth'],
      summary: 'Logout from all devices',
      security: [{ bearerAuth: [] }],
      response: { 200: { type: 'object', properties: { message: { type: 'string' } } } },
    },
  }, async (request, reply) => {
    await authService.revokeAllUserTokens(getAuthUser(request).id);
    return reply.send({ message: 'Logged out from all devices' });
  });
}
