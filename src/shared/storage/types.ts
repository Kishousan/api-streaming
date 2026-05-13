export interface StorageProvider {
  uploadFile(localPath: string, key: string): Promise<void>;
  uploadDirectory(localDir: string, prefix: string): Promise<void>;
  getSignedUrl(key: string, expirySeconds?: number): Promise<string>;
  getFileContent(key: string): Promise<string>;
  deletePrefix(prefix: string): Promise<void>;
  isS3(): boolean;
}
