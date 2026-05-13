import { env } from '../../config/env';
import type { StorageProvider } from './types';

let instance: StorageProvider | null = null;

export async function getStorage(): Promise<StorageProvider> {
  if (instance) return instance;

  if (env.STORAGE_MODE === 's3') {
    const { S3StorageProvider } = await import('./s3.storage');
    instance = new S3StorageProvider();
  } else {
    const { LocalStorageProvider } = await import('./local.storage');
    instance = new LocalStorageProvider();
  }

  return instance;
}

export function getHlsKey(videoId: string): string {
  return `hls/${videoId}`;
}

export function getPlaylistKey(videoId: string, quality: number): string {
  return `hls/${videoId}/${quality}p/stream_${quality}.m3u8`;
}

export function getSegmentKey(videoId: string, quality: number, segment: string): string {
  return `hls/${videoId}/${quality}p/${segment}`;
}

export function getThumbnailKey(videoId: string): string {
  return `thumbnails/${videoId}/thumb.jpg`;
}
