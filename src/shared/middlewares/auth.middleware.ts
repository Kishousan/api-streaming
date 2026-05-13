import { FastifyRequest, FastifyReply } from 'fastify';
import { ForbiddenError, UnauthorizedError } from '../errors/index';

interface JwtPayload {
  id: string;
  email: string;
  role: 'ADMIN' | 'USER';
}

declare module 'fastify' {
  interface FastifyRequest {
    jwtPayload?: JwtPayload;
  }
}

export async function authenticate(request: FastifyRequest, _reply: FastifyReply) {
  try {
    // Support token as query parameter for HLS streaming (hls.js cannot set headers)
    const authHeader = request.headers.authorization;
    if (!authHeader && request.query && typeof request.query === 'object' && 'token' in request.query) {
      const token = (request.query as { token: string }).token;
      if (token) {
        request.headers.authorization = `Bearer ${token}`;
      }
    }
    const decoded = await request.jwtVerify<JwtPayload>();
    request.jwtPayload = decoded;
  } catch {
    throw new UnauthorizedError('Invalid or expired token');
  }
}

export function requireRole(...roles: ('ADMIN' | 'USER')[]) {
  return async (request: FastifyRequest, _reply: FastifyReply) => {
    if (!request.jwtPayload) {
      throw new UnauthorizedError();
    }
    if (!roles.includes(request.jwtPayload.role)) {
      throw new ForbiddenError(`Requires one of roles: ${roles.join(', ')}`);
    }
  };
}

export function getAuthUser(request: FastifyRequest): JwtPayload {
  if (!request.jwtPayload) {
    throw new UnauthorizedError();
  }
  return request.jwtPayload;
}
