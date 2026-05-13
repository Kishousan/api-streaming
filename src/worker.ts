import { createTranscodeWorker, recoverStuckVideos } from './modules/videos/transcode.queue';

async function main() {
  console.log('Starting transcoding worker...');

  // Recover stuck videos (PENDING/PROCESSING) before starting the worker
  await recoverStuckVideos();

  const worker = createTranscodeWorker();

  process.on('SIGTERM', async () => {
    console.log('Worker shutting down...');
    await worker.close();
    process.exit(0);
  });

  process.on('SIGINT', async () => {
    await worker.close();
    process.exit(0);
  });
}

main().catch((err) => {
  console.error('Worker failed to start:', err);
  process.exit(1);
});
