import path from 'path';
import { createWriteStream } from 'fs';
import { unlink } from 'fs/promises';
import { pipeline } from 'stream/promises';
import { prisma } from '../../shared/database/prisma-client';
import { NotFoundError, ForbiddenError, ValidationError } from '../../shared/errors/index';
import { ensureDirectoryExists, getStoragePaths } from '../../shared/utils/file-utils';
import { transcodeQueue } from './transcode.queue';

const ALLOWED_MIME_TYPES = new Set([
  'video/mp4',
  'video/quicktime',
  'video/x-msvideo',
  'video/x-matroska',
  'video/webm',
]);

const ALLOWED_EXTENSIONS = new Set(['.mp4', '.mov', '.avi', '.mkv', '.webm']);

function sanitizeFilename(filename: string): string {
  return filename.replace(/[^a-zA-Z0-9._-]/g, '_');
}

export class VideoService {
  async uploadVideo(
    file: { filename: string; mimetype: string; stream: NodeJS.ReadableStream },
    userId: string,
    metadata: { title: string; description?: string }
  ) {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      throw new ValidationError(
        `Unsupported file type: ${file.mimetype}. Allowed: MP4, MOV, AVI, MKV, WebM`
      );
    }

    const video = await prisma.video.create({
      data: {
        title: metadata.title,
        description: metadata.description,
        filename: sanitizeFilename(file.filename),
        originalPath: '',
        userId,
        status: 'PENDING',
      },
    });

    const paths = getStoragePaths(video.id);
    await ensureDirectoryExists(paths.upload);

    const rawExt = path.extname(file.filename).toLowerCase();
    const safeExt = ALLOWED_EXTENSIONS.has(rawExt) ? rawExt : '.mp4';
    const savedFilename = `${video.id}${safeExt}`;
    const savedPath = path.join(paths.upload, savedFilename);

    try {
      await pipeline(file.stream, createWriteStream(savedPath));
    } catch (uploadError) {
      // Upload failed — delete the orphaned record so it doesn't get stuck
      await prisma.video.delete({ where: { id: video.id } }).catch(() => {});
      // Clean up partial file if it exists
      await unlink(savedPath).catch(() => {});
      throw uploadError;
    }

    await prisma.video.update({
      where: { id: video.id },
      data: { originalPath: savedPath },
    });

    await transcodeQueue.add('transcode', {
      videoId: video.id,
      inputPath: savedPath,
    });

    return this.getVideoById(video.id);
  }

  async listVideos(params: {
    page: number;
    limit: number;
    status?: string;
    userId?: string;
    categoryId?: string;
  }) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const where: any = {};
    if (params.status) where.status = params.status;
    else where.status = 'READY';

    if (params.userId) where.userId = params.userId;
    if (params.categoryId) {
      where.categories = { some: { categoryId: params.categoryId } };
    }

    const [data, total] = await Promise.all([
      prisma.video.findMany({
        where,
        skip: (params.page - 1) * params.limit,
        take: params.limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { id: true, name: true } },
          qualities: true,
          categories: { include: { category: true } },
        },
      }),
      prisma.video.count({ where }),
    ]);

    return {
      data,
      pagination: {
        page: params.page,
        limit: params.limit,
        total,
        totalPages: Math.ceil(total / params.limit),
      },
    };
  }

  async getVideoById(id: string) {
    const video = await prisma.video.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, name: true } },
        qualities: true,
        categories: { include: { category: true } },
      },
    });

    if (!video) throw new NotFoundError('Video', id);
    return video;
  }

  async updateVideo(
    id: string,
    data: { title?: string; description?: string },
    userId: string,
    role: string
  ) {
    const video = await this.getVideoById(id);
    if (video.userId !== userId && role !== 'ADMIN') {
      throw new ForbiddenError('You can only edit your own videos');
    }

    return prisma.video.update({
      where: { id },
      data: {
        ...(data.title !== undefined && { title: data.title }),
        ...(data.description !== undefined && { description: data.description }),
      },
      include: { user: { select: { id: true, name: true } }, qualities: true },
    });
  }

  async deleteVideo(id: string, userId: string, role: string) {
    const video = await this.getVideoById(id);
    if (video.userId !== userId && role !== 'ADMIN') {
      throw new ForbiddenError('You can only delete your own videos');
    }

    await prisma.video.delete({ where: { id } });
    return { success: true };
  }

  async searchVideos(query: string, page: number, limit: number) {
    const where = {
      status: 'READY' as const,
      OR: [
        { title: { contains: query, mode: 'insensitive' as const } },
        { description: { contains: query, mode: 'insensitive' as const } },
      ],
    };

    const [data, total] = await Promise.all([
      prisma.video.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { id: true, name: true } },
          qualities: { select: { quality: true } },
          categories: { include: { category: { select: { name: true } } } },
        },
      }),
      prisma.video.count({ where }),
    ]);

    return {
      data,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async incrementViews(id: string) {
    await prisma.video.update({
      where: { id },
      data: { views: { increment: 1 } },
    });
  }
}

export const videoService = new VideoService();
