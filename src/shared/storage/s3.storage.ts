import { createReadStream } from 'fs';
import { readdir, stat, unlink } from 'fs/promises';
import path from 'path';
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectsCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { getSignedUrl as presignUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../../config/env';
import type { StorageProvider } from './types';

export class S3StorageProvider implements StorageProvider {
  private client: S3Client;
  private bucket: string;

  constructor() {
    if (!env.S3_BUCKET || !env.S3_ACCESS_KEY_ID || !env.S3_SECRET_ACCESS_KEY) {
      throw new Error('S3_BUCKET, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY are required when STORAGE_MODE=s3');
    }

    this.bucket = env.S3_BUCKET;
    this.client = new S3Client({
      endpoint: env.S3_ENDPOINT || undefined,
      region: env.S3_REGION,
      credentials: {
        accessKeyId: env.S3_ACCESS_KEY_ID,
        secretAccessKey: env.S3_SECRET_ACCESS_KEY,
      },
    });
  }

  isS3(): boolean {
    return true;
  }

  async uploadFile(localPath: string, key: string): Promise<void> {
    const fileStat = await stat(localPath);
    const stream = createReadStream(localPath);

    await this.client.send(new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      Body: stream,
      ContentLength: fileStat.size,
    }));
  }

  async uploadDirectory(localDir: string, prefix: string): Promise<void> {
    const entries = await readdir(localDir, { recursive: true });

    const uploads: Promise<void>[] = [];
    for (const entry of entries) {
      const fullPath = path.join(localDir, entry.toString());
      const fileStat = await stat(fullPath);
      if (fileStat.isFile()) {
        const key = `${prefix}/${entry.toString()}`.replace(/\\/g, '/');
        uploads.push(this.uploadFile(fullPath, key));
      }
    }

    await Promise.all(uploads);
  }

  async getSignedUrl(key: string, expirySeconds?: number): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
    });

    // If a public/CDN URL is configured, use it instead of a presigned URL
    if (env.S3_PUBLIC_URL) {
      return `${env.S3_PUBLIC_URL}/${key}`;
    }

    return presignUrl(this.client, command, {
      expiresIn: expirySeconds || env.SIGNED_URL_EXPIRY,
    });
  }

  async getFileContent(key: string): Promise<string> {
    const response = await this.client.send(new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
    }));

    if (!response.Body) throw new Error(`Empty response for S3 key: ${key}`);
    return response.Body.transformToString();
  }

  async deletePrefix(prefix: string): Promise<void> {
    // Clean up local files
    try {
      const entries = await readdir(prefix, { recursive: true });
      for (const entry of entries) {
        const fullPath = path.join(prefix, entry.toString());
        const fileStat = await stat(fullPath);
        if (fileStat.isFile()) {
          await unlink(fullPath).catch(() => {});
        }
      }
    } catch {
      // Local dir doesn't exist, ignore
    }
  }

  async deleteS3Prefix(prefix: string): Promise<void> {
    let continuationToken: string | undefined;

    do {
      const listResponse = await this.client.send(new ListObjectsV2Command({
        Bucket: this.bucket,
        Prefix: prefix,
        ContinuationToken: continuationToken,
      }));

      if (listResponse.Contents && listResponse.Contents.length > 0) {
        await this.client.send(new DeleteObjectsCommand({
          Bucket: this.bucket,
          Delete: {
            Objects: listResponse.Contents.map(obj => ({ Key: obj.Key! })),
          },
        }));
      }

      continuationToken = listResponse.IsTruncated
        ? listResponse.NextContinuationToken
        : undefined;
    } while (continuationToken);
  }
}
