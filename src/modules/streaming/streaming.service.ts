import { createReadStream } from 'fs';
import { stat, readFile } from 'fs/promises';
import path from 'path';
import { prisma } from '../../shared/database/prisma-client';
import { redis } from '../../shared/redis/redis-client';
import { getStorage, getPlaylistKey, getSegmentKey } from '../../shared/storage';
import { env } from '../../config/env';
import { NotFoundError } from '../../shared/errors';

export class StreamingService {
  private isS3Mode(): boolean {
    return env.STORAGE_MODE === 's3';
  }

  async getMasterPlaylist(videoId: string) {
    const video = await prisma.video.findUnique({
      where: { id: videoId },
    });

    if (!video) throw new NotFoundError('Video', videoId);
    if (video.status !== 'READY') {
      throw new NotFoundError('Video (not ready)', videoId);
    }

    if (this.isS3Mode()) {
      return this.getS3MasterPlaylist(videoId);
    }

    const filePath = path.join(env.HLS_OUTPUT_DIR, videoId, 'master.m3u8');
    const content = await readFile(filePath, 'utf-8');

    const lines = content.split('\n');
    const rewritten: string[] = [];

    for (const line of lines) {
      if (line.startsWith('#') || line.trim() === '') {
        rewritten.push(line);
      } else {
        // Line is like "720p/stream_720.m3u8" → rewrite to API route
        const quality = line.split('p/')[0];
        rewritten.push(`/api/v1/videos/${videoId}/stream/${quality}`);
      }
    }

    return {
      content: rewritten.join('\n'),
      contentType: 'application/vnd.apple.mpegurl',
    };
  }

  private async getS3MasterPlaylist(videoId: string): Promise<{ content: string; contentType: string }> {
    const storage = await getStorage();
    const key = `hls/${videoId}/master.m3u8`;
    const content = await storage.getFileContent(key);

    // Rewrite quality playlist references to signed URLs
    const lines = content.split('\n');
    const rewritten: string[] = [];

    for (const line of lines) {
      if (line.startsWith('#') || line.trim() === '') {
        rewritten.push(line);
      } else {
        // Line is like "720p/stream_720.m3u8"
        const playlistKey = `hls/${videoId}/${line}`;
        const signedUrl = await storage.getSignedUrl(playlistKey);
        rewritten.push(signedUrl);
      }
    }

    return {
      content: rewritten.join('\n'),
      contentType: 'application/vnd.apple.mpegurl',
    };
  }

  async getQualityPlaylist(videoId: string, quality: number) {
    const qualityRecord = await prisma.videoQuality.findUnique({
      where: { videoId_quality: { videoId, quality } },
    });

    if (!qualityRecord) {
      throw new NotFoundError('Quality level', `${videoId}/${quality}`);
    }

    if (this.isS3Mode()) {
      return this.getS3QualityPlaylist(videoId, quality);
    }

    const content = await readFile(qualityRecord.playlistPath, 'utf-8');

    const lines = content.split('\n');
    const rewritten: string[] = [];

    for (const line of lines) {
      if (line.startsWith('#') || line.trim() === '') {
        rewritten.push(line);
      } else {
        // Line is like "stream_360_000.ts" → rewrite to API route
        rewritten.push(`/api/v1/videos/${videoId}/stream/${quality}/${line}`);
      }
    }

    return {
      content: rewritten.join('\n'),
      contentType: 'application/vnd.apple.mpegurl',
    };
  }

  private async getS3QualityPlaylist(videoId: string, quality: number): Promise<{ content: string; contentType: string }> {
    const storage = await getStorage();
    const key = getPlaylistKey(videoId, quality);
    const content = await storage.getFileContent(key);

    // Rewrite segment references to signed URLs
    const lines = content.split('\n');
    const rewritten: string[] = [];

    for (const line of lines) {
      if (line.startsWith('#') || line.trim() === '') {
        rewritten.push(line);
      } else {
        // Line is a segment filename like "stream_720_000.ts"
        const segmentKey = getSegmentKey(videoId, quality, line);
        const signedUrl = await storage.getSignedUrl(segmentKey);
        rewritten.push(signedUrl);
      }
    }

    return {
      content: rewritten.join('\n'),
      contentType: 'application/vnd.apple.mpegurl',
    };
  }

  async getSegmentSignedUrl(videoId: string, quality: number, segment: string): Promise<string> {
    const storage = await getStorage();
    const key = getSegmentKey(videoId, quality, segment);
    return storage.getSignedUrl(key);
  }

  getSegmentPath(videoId: string, quality: number, segment: string) {
    // Prevent path traversal attacks
    if (segment.includes('..') || segment.includes('/') || segment.includes('\\')) {
      throw new Error('Invalid segment name');
    }
    if (!segment.endsWith('.ts')) {
      throw new Error('Invalid segment file type');
    }

    return path.join(env.HLS_OUTPUT_DIR, videoId, `${quality}p`, segment);
  }

  async createRangeStream(filePath: string, rangeHeader?: string) {
    const fileSize = (await stat(filePath)).size;

    if (!rangeHeader) {
      return {
        stream: createReadStream(filePath),
        headers: {
          'Content-Length': fileSize,
          'Content-Type': this.getContentType(filePath),
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'public, max-age=31536000',
        },
        statusCode: 200,
      };
    }

    const matches = /bytes=(\d+)-(\d*)/.exec(rangeHeader);
    if (!matches) {
      return {
        stream: createReadStream(filePath),
        headers: {
          'Content-Length': fileSize,
          'Content-Type': this.getContentType(filePath),
          'Accept-Ranges': 'bytes',
        },
        statusCode: 200,
      };
    }

    const start = parseInt(matches[1], 10);
    const end = matches[2] ? parseInt(matches[2], 10) : fileSize - 1;

    if (start >= fileSize || end >= fileSize || start > end) {
      throw new Error('Invalid range');
    }

    const contentLength = end - start + 1;

    return {
      stream: createReadStream(filePath, { start, end }),
      headers: {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': contentLength,
        'Content-Type': this.getContentType(filePath),
        'Cache-Control': 'public, max-age=31536000',
      },
      statusCode: 206,
    };
  }

  async recordView(videoId: string, clientIp: string) {
    const key = `view:${videoId}:${clientIp}`;
    const result = await redis.set(key, '1', 'EX', 86400, 'NX');
    if (result === 'OK') {
      await prisma.video.update({
        where: { id: videoId },
        data: { views: { increment: 1 } },
      });
    }
  }

  private getContentType(filePath: string): string {
    if (filePath.endsWith('.m3u8')) return 'application/vnd.apple.mpegurl';
    if (filePath.endsWith('.ts')) return 'video/mp2t';
    return 'application/octet-stream';
  }
}

export const streamingService = new StreamingService();
