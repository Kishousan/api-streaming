import { prisma } from '../../shared/database/prisma-client';

export class HistoryService {
  async upsertProgress(userId: string, videoId: string, progressSeconds: number) {
    const video = await prisma.video.findUnique({
      where: { id: videoId },
      select: { duration: true },
    });

    const completed = video?.duration ? progressSeconds >= video.duration * 0.95 : false;

    return prisma.watchHistory.upsert({
      where: { userId_videoId: { userId, videoId } },
      update: {
        progressSeconds,
        completed,
        lastWatchedAt: new Date(),
      },
      create: {
        userId,
        videoId,
        progressSeconds,
        completed,
      },
      include: {
        video: {
          select: {
            id: true,
            title: true,
            duration: true,
            thumbnailUrl: true,
          },
        },
      },
    });
  }

  async getUserHistory(userId: string, page: number, limit: number) {
    const [data, total] = await Promise.all([
      prisma.watchHistory.findMany({
        where: { userId },
        orderBy: { lastWatchedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          video: {
            select: {
              id: true,
              title: true,
              duration: true,
              thumbnailUrl: true,
              qualities: { select: { quality: true } },
            },
          },
        },
      }),
      prisma.watchHistory.count({ where: { userId } }),
    ]);

    return {
      data,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }
}

export const historyService = new HistoryService();
