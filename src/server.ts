import cluster from 'cluster';
import os from 'os';
import { env } from './config/env';

function startWorker() {
  // Dynamic import to avoid loading app before fork
  import('./app').then(async ({ buildApp }) => {
    const app = await buildApp();

    try {
      await app.listen({ port: env.PORT, host: '::' });
      const workerId = cluster.worker?.id ?? 'single';
      console.log(`Worker ${workerId} running on port ${env.PORT} (PID: ${process.pid})`);
    } catch (err) {
      app.log.error(err);
      process.exit(1);
    }

    const shutdown = async (signal: string) => {
      console.log(`Worker ${process.pid} received ${signal}, shutting down...`);
      await app.close();
      process.exit(0);
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  });
}

if (env.CLUSTER_ENABLED && cluster.isPrimary) {
  const workerCount = env.CLUSTER_WORKERS || os.cpus().length;
  console.log(`Primary ${process.pid} starting ${workerCount} workers`);

  for (let i = 0; i < workerCount; i++) {
    cluster.fork();
  }

  cluster.on('exit', (worker, code) => {
    console.log(`Worker ${worker.process.pid} died (code: ${code}). Restarting...`);
    cluster.fork();
  });

  process.on('SIGTERM', () => {
    console.log('Primary received SIGTERM');
    for (const id in cluster.workers) {
      cluster.workers[id]?.kill();
    }
  });

  process.on('SIGINT', () => {
    for (const id in cluster.workers) {
      cluster.workers[id]?.kill();
    }
    process.exit(0);
  });
} else {
  startWorker();
}
