import { prisma } from '../../shared/database/prisma-client';
import { ConflictError, NotFoundError } from '../../shared/errors/index';

export class CatalogService {
  async listCategories() {
    return prisma.category.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { videos: true } } },
    });
  }

  async createCategory(data: { name: string; description?: string }) {
    const existing = await prisma.category.findUnique({ where: { name: data.name } });
    if (existing) throw new ConflictError('Category');

    return prisma.category.create({ data });
  }

  async assignCategoryToVideo(videoId: string, categoryId: string) {
    const video = await prisma.video.findUnique({ where: { id: videoId } });
    if (!video) throw new NotFoundError('Video', videoId);

    const category = await prisma.category.findUnique({ where: { id: categoryId } });
    if (!category) throw new NotFoundError('Category', categoryId);

    return prisma.videoCategory.create({
      data: { videoId, categoryId },
    });
  }
}

export const catalogService = new CatalogService();
