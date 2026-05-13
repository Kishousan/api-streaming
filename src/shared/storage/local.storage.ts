import { readFile, readdir, stat, unlink } from 'fs/promises';
import path from 'path';
import type { StorageProvider } from './types';

export class LocalStorageProvider implements StorageProvider {
  isS3(): boolean {
    return false;
  }

  async uploadFile(_localPath: string, _key: string): Promise<void> {
    // No-op: files are already in the correct local directory
  }

  async uploadDirectory(_localDir: string, _prefix: string): Promise<void> {
    // No-op: files are already in the correct local directory
  }

  async getSignedUrl(key: string): Promise<string> {
    // For local mode, return the relative path for the API to serve
    return key;
  }

  async getFileContent(key: string): Promise<string> {
    return readFile(key, 'utf-8');
  }

  async deletePrefix(prefix: string): Promise<void> {
    try {
      const entries = await readdir(prefix, { recursive: true });
      for (const entry of entries) {
        const fullPath = path.join(prefix, entry);
        const fileStat = await stat(fullPath);
        if (fileStat.isFile()) {
          await unlink(fullPath).catch(() => {});
        }
      }
    } catch {
      // Directory doesn't exist
    }
  }
}
