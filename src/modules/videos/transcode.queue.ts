import { Queue, Worker, type Job } from 'bullmq';
import { redis } from '../../shared/redis/redis-client';
import { ffmpegService } from './ffmpeg.service';
import { prisma } from '../../shared/database/prisma-client';
import { getStoragePaths } from '../../shared/utils/file-utils';
import { env } from '../../config/env';
import { getStorage, getThumbnailKey, getHlsKey } from '../../shared/storage';

export const TRANSCODE_QUEUE_NAME = 'video-transcode';

export interface TranscodeJobData {
  videoId: string;
  inputPath: string;
}

export const transcodeQueue = new Queue<TranscodeJobData>(TRANSCODE_QUEUE_NAME, {
  connection: redis,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential' as const, delay: 5000 },
    removeOnComplete: { count: 100 },
    removeOnFail: { count: 50 },
  },
});

export async function recoverStuckVideos() {
  // Mark orphaned videos (PENDING with no file) as ERROR
  const orphans = await prisma.video.updateMany({
    where: {
      status: 'PENDING',
      originalPath: '',
    },
    data: { status: 'ERROR' },
  });
  if (orphans.count > 0) {
    console.log(`Marked ${orphans.count} orphaned video(s) without file as ERROR.`);
  }

  const stuckVideos = await prisma.video.findMany({
    where: {
      status: { in: ['PENDING', 'PROCESSING'] },
      originalPath: { not: '' },
    },
  });

  if (stuckVideos.length === 0) {
    console.log('No stuck videos found.');
    return;
  }

  console.log(`Found ${stuckVideos.length} stuck video(s), re-enqueueing...`);

  // Reset PROCESSING videos back to PENDING before re-enqueueing
  await prisma.video.updateMany({
    where: {
      status: 'PROCESSING',
      id: { in: stuckVideos.map((v) => v.id) },
    },
    data: { status: 'PENDING' },
  });

  // Get current jobs in the queue to avoid duplicates
  const existingJobs = await transcodeQueue.getJobs(['active', 'waiting', 'delayed', 'prioritized']);
  const queuedVideoIds = new Set(existingJobs.map((j) => j.data.videoId));

  let enqueued = 0;
  for (const video of stuckVideos) {
    if (queuedVideoIds.has(video.id)) {
      console.log(`Video ${video.id} already in queue, skipping.`);
      continue;
    }

    await transcodeQueue.add('transcode', {
      videoId: video.id,
      inputPath: video.originalPath,
    });
    enqueued++;
    console.log(`Re-enqueued video ${video.id} (${video.title})`);
  }

  console.log(`Recovery complete: ${enqueued} video(s) enqueued.`);
}

export function createTranscodeWorker() {
  const worker = new Worker<TranscodeJobData>(
    TRANSCODE_QUEUE_NAME,
    async (job: Job<TranscodeJobData>) => {
      const { videoId, inputPath } = job.data;

      await job.updateProgress(0);

      await prisma.video.update({
        where: { id: videoId },
        data: { status: 'PROCESSING' },
      });

      try {
        const result = await ffmpegService.transcodeAll(inputPath, videoId);

        await job.updateProgress(60);

        const thumbnailUrl = `/storage/thumbnails/${videoId}/thumb.jpg`;

        // Upload to S3 if configured
        if (env.STORAGE_MODE === 's3') {
          const storage = await getStorage();
          const paths = getStoragePaths(videoId);

          // Upload HLS output directory
          await storage.uploadDirectory(paths.hls, `hls/${videoId}`);

          // Upload thumbnail
          const thumbKey = getThumbnailKey(videoId);
          await storage.uploadFile(result.thumbnailPath, thumbKey);

          await job.updateProgress(80);
        }

        await prisma.$transaction(async (tx) => {
          await tx.videoQuality.deleteMany({ where: { videoId } });

          for (const q of result.qualities) {
            await tx.videoQuality.create({
              data: {
                videoId,
                quality: q.quality,
                playlistPath: q.playlistPath,
                bitrate: q.bitrate,
                resolution: q.resolution,
              },
            });
          }

          await tx.video.update({
            where: { id: videoId },
            data: {
              status: 'READY',
              duration: result.duration,
              thumbnailUrl,
            },
          });
        });

        await job.updateProgress(100);
        return { success: true, videoId, qualities: result.qualities.length };
      } catch (error) {
        await prisma.video.update({
          where: { id: videoId },
          data: {
            status: 'ERROR',
          },
        });

        throw error;
      }
    },
    {
      connection: redis,
      concurrency: 2,
    }
  );

  worker.on('completed', (job) => {
    console.log(`Transcoding completed for video ${job.data.videoId}`);
  });

  worker.on('failed', (job, err) => {
    console.error(`Transcoding failed for video ${job?.data.videoId}:`, err.message);
  });

  return worker;
}
