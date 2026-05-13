import 'dotenv/config';

function getEnv(key: string, defaultValue?: string): string {
  const value = process.env[key] ?? defaultValue;
  if (value === undefined) {
    throw new Error(`Environment variable ${key} is required but not defined`);
  }
  return value;
}

function getEnvNumber(key: string, defaultValue: number): number {
  const raw = process.env[key];
  if (raw === undefined) return defaultValue;
  const parsed = Number(raw);
  if (Number.isNaN(parsed)) {
    throw new Error(`Environment variable ${key} must be a valid number, got: ${raw}`);
  }
  return parsed;
}

function getRequiredInProd(key: string, devDefault: string): string {
  const value = process.env[key];
  if (!value) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(`Environment variable ${key} is required in production`);
    }
    return devDefault;
  }
  return value;
}

export const env = {
  NODE_ENV: getEnv('NODE_ENV', 'development') as 'development' | 'production' | 'test',
  PORT: getEnvNumber('PORT', 3000),
  DATABASE_URL: getEnv('DATABASE_URL'),
  REDIS_URL: getEnv('REDIS_URL', 'redis://localhost:6379'),
  JWT_SECRET: getRequiredInProd('JWT_SECRET', 'dev-secret-do-not-use-in-production'),
  JWT_REFRESH_SECRET: getRequiredInProd('JWT_REFRESH_SECRET', 'dev-refresh-secret-do-not-use-in-production'),
  JWT_ACCESS_EXPIRY: getEnv('JWT_ACCESS_EXPIRY', '15m'),
  JWT_REFRESH_EXPIRY: getEnv('JWT_REFRESH_EXPIRY', '7d'),
  UPLOAD_DIR: getEnv('UPLOAD_DIR', './storage/uploads'),
  HLS_OUTPUT_DIR: getEnv('HLS_OUTPUT_DIR', './storage/hls'),
  THUMBNAIL_DIR: getEnv('THUMBNAIL_DIR', './storage/thumbnails'),
  MAX_FILE_SIZE: getEnvNumber('MAX_FILE_SIZE', 5 * 1024 * 1024 * 1024), // 5GB
  FFMPEG_PATH: getEnv('FFMPEG_PATH', 'ffmpeg'),
  FFPROBE_PATH: getEnv('FFPROBE_PATH', 'ffprobe'),
  CORS_ORIGIN: getEnv('CORS_ORIGIN', '*'),
  RATE_LIMIT_MAX: getEnvNumber('RATE_LIMIT_MAX', 100),
  RATE_LIMIT_WINDOW: getEnv('RATE_LIMIT_WINDOW', '1 minute'),

  // Storage
  STORAGE_MODE: getEnv('STORAGE_MODE', 'local') as 'local' | 's3',
  S3_ENDPOINT: getEnv('S3_ENDPOINT', ''),
  S3_REGION: getEnv('S3_REGION', 'us-east-1'),
  S3_BUCKET: getEnv('S3_BUCKET', ''),
  S3_ACCESS_KEY_ID: getEnv('S3_ACCESS_KEY_ID', ''),
  S3_SECRET_ACCESS_KEY: getEnv('S3_SECRET_ACCESS_KEY', ''),
  S3_PUBLIC_URL: getEnv('S3_PUBLIC_URL', ''),
  SIGNED_URL_EXPIRY: getEnvNumber('SIGNED_URL_EXPIRY', 3600),

  // Database pool
  DB_CONNECTION_LIMIT: getEnvNumber('DB_CONNECTION_LIMIT', 10),

  // Clustering
  CLUSTER_ENABLED: getEnv('CLUSTER_ENABLED', 'false') === 'true',
  CLUSTER_WORKERS: getEnvNumber('CLUSTER_WORKERS', 0), // 0 = auto (CPU count)
} as const;
