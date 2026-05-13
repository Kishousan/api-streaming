import { createHash } from 'crypto';
import { mkdir, unlink, stat } from 'fs/promises';
import { existsSync } from 'fs';
import path from 'path';
import { env } from '../../config/env';

export async function ensureDirectoryExists(dirPath: string): Promise<void> {
  if (!existsSync(dirPath)) {
    await mkdir(dirPath, { recursive: true });
  }
}

export async function getFileSize(filePath: string): Promise<number> {
  const stats = await stat(filePath);
  return stats.size;
}

export function generateFileHash(filename: string): string {
  return createHash('md5').update(`${filename}${Date.now()}`).digest('hex');
}

export function getStoragePaths(videoId: string) {
  return {
    hls: path.join(env.HLS_OUTPUT_DIR, videoId),
    thumbnail: path.join(env.THUMBNAIL_DIR, videoId),
    upload: path.join(env.UPLOAD_DIR, videoId),
  };
}

export async function safeDeleteFile(filePath: string): Promise<void> {
  try {
    await unlink(filePath);
  } catch {
    // Ignore if file doesn't exist
  }
}
