import { createHash } from 'crypto';
import bcrypt from 'bcryptjs';
import { prisma } from '../../shared/database/prisma-client';
import { ConflictError, UnauthorizedError } from '../../shared/errors/index';
import { env } from '../../config/env';

const SALT_ROUNDS = 12;

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function getRefreshExpiryDate(): Date {
  const ms = parseExpiry(env.JWT_REFRESH_EXPIRY);
  return new Date(Date.now() + ms);
}

function parseExpiry(expiry: string): number {
  const match = /^(\d+)(s|m|h|d)$/.exec(expiry);
  if (!match) return 7 * 24 * 60 * 60 * 1000;
  const value = parseInt(match[1], 10);
  const unit: Record<string, number> = { s: 1000, m: 60000, h: 3600000, d: 86400000 };
  return value * (unit[match[2]] || 86400000);
}

export class AuthService {
  async register(data: { email: string; password: string; name: string }) {
    const existing = await prisma.user.findUnique({ where: { email: data.email } });
    if (existing) {
      throw new ConflictError('User with this email');
    }

    const passwordHash = await bcrypt.hash(data.password, SALT_ROUNDS);

    const user = await prisma.user.create({
      data: {
        email: data.email,
        passwordHash,
        name: data.name,
        role: 'USER',
      },
      select: { id: true, email: true, name: true, role: true },
    });

    return user;
  }

  async login(email: string, password: string) {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Invalid email or password');
    }

    return { id: user.id, email: user.email, name: user.name, role: user.role };
  }

  generateTokenPair(
    user: { id: string; email: string; role: string },
    jwtSign: (payload: Record<string, unknown>, opts?: Record<string, unknown>) => string
  ) {
    const payload = { id: user.id, email: user.email, role: user.role };

    const accessToken = jwtSign(payload, { expiresIn: env.JWT_ACCESS_EXPIRY });
    const refreshToken = jwtSign(payload, { expiresIn: env.JWT_REFRESH_EXPIRY });

    return { accessToken, refreshToken };
  }

  async storeRefreshToken(token: string, userId: string) {
    const tokenHash = hashToken(token);
    const expiresAt = getRefreshExpiryDate();

    await prisma.refreshToken.create({
      data: { tokenHash, userId, expiresAt },
    });
  }

  async verifyRefreshToken(
    token: string,
    jwtVerify: (token: string) => Promise<{ id: string; email: string; role: string }>
  ) {
    try {
      const decoded = await jwtVerify(token);

      const tokenHash = hashToken(token);
      const storedToken = await prisma.refreshToken.findUnique({
        where: { tokenHash },
      });

      if (!storedToken) {
        throw new UnauthorizedError('Invalid refresh token');
      }

      if (storedToken.revoked) {
        // Token reuse detected — revoke all tokens for this user
        await prisma.refreshToken.updateMany({
          where: { userId: storedToken.userId },
          data: { revoked: true },
        });
        throw new UnauthorizedError('Refresh token reused — all sessions revoked');
      }

      if (storedToken.expiresAt < new Date()) {
        throw new UnauthorizedError('Refresh token expired');
      }

      const user = await prisma.user.findUnique({ where: { id: decoded.id } });
      if (!user) throw new UnauthorizedError('User not found');

      // Revoke the used token (rotation)
      await prisma.refreshToken.update({
        where: { id: storedToken.id },
        data: { revoked: true },
      });

      return { id: user.id, email: user.email, name: user.name, role: user.role };
    } catch (err) {
      if (err instanceof UnauthorizedError) throw err;
      throw new UnauthorizedError('Invalid or expired refresh token');
    }
  }

  async revokeRefreshToken(token: string) {
    const tokenHash = hashToken(token);
    await prisma.refreshToken.updateMany({
      where: { tokenHash, revoked: false },
      data: { revoked: true },
    });
  }

  async revokeAllUserTokens(userId: string) {
    await prisma.refreshToken.updateMany({
      where: { userId, revoked: false },
      data: { revoked: true },
    });
  }

  async cleanExpiredTokens() {
    await prisma.refreshToken.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: new Date() } },
          { revoked: true, createdAt: { lt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
        ],
      },
    });
  }
}

export const authService = new AuthService();
