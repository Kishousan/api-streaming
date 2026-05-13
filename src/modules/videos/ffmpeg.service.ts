import { spawn } from 'child_process';
import path from 'path';
import { writeFile } from 'fs/promises';
import { env } from '../../config/env';
import { ensureDirectoryExists, getStoragePaths } from '../../shared/utils/file-utils';

interface TranscodeResult {
  qualities: Array<{
    quality: number;
    playlistPath: string;
    bitrate: number;
    resolution: string;
  }>;
  duration: number;
  thumbnailPath: string;
}

const QUALITY_PRESETS = [
  { quality: 360, resolution: '640x360', bitrate: 800, audioBitrate: '64k' },
  { quality: 480, resolution: '854x480', bitrate: 1400, audioBitrate: '96k' },
  { quality: 720, resolution: '1280x720', bitrate: 2800, audioBitrate: '128k' },
  { quality: 1080, resolution: '1920x1080', bitrate: 5000, audioBitrate: '192k' },
];

export class FFmpegService {
  private ffmpegPath: string;
  private ffprobePath: string;

  constructor() {
    this.ffmpegPath = env.FFMPEG_PATH;
    this.ffprobePath = env.FFPROBE_PATH;
  }

  async probeDuration(inputPath: string): Promise<number> {
    return new Promise((resolve, reject) => {
      const proc = spawn(this.ffprobePath, [
        '-v', 'quiet',
        '-print_format', 'json',
        '-show_format',
        inputPath,
      ]);

      let stdout = '';
      proc.stdout.on('data', (data: Buffer) => { stdout += data.toString(); });
      proc.on('close', (code) => {
        if (code !== 0) return reject(new Error(`ffprobe exited with code ${code}`));
        try {
          const info = JSON.parse(stdout);
          resolve(parseFloat(info.format.duration) || 0);
        } catch (err) {
          reject(err);
        }
      });
    });
  }

  async generateThumbnail(inputPath: string, outputPath: string, timeOffset = 5): Promise<string> {
    await ensureDirectoryExists(path.dirname(outputPath));

    return new Promise((resolve, reject) => {
      const proc = spawn(this.ffmpegPath, [
        '-ss', String(timeOffset),
        '-i', inputPath,
        '-vframes', '1',
        '-q:v', '2',
        '-vf', 'scale=320:-1',
        '-y',
        outputPath,
      ]);

      proc.on('close', (code) => {
        if (code !== 0) return reject(new Error(`Thumbnail generation failed with code ${code}`));
        resolve(outputPath);
      });
      proc.on('error', reject);
    });
  }

  async transcodeToHLS(
    inputPath: string,
    outputDir: string,
    preset: (typeof QUALITY_PRESETS)[number]
  ): Promise<string> {
    await ensureDirectoryExists(outputDir);
    const playlistPath = path.join(outputDir, `stream_${preset.quality}.m3u8`);
    const segmentPattern = path.join(outputDir, `stream_${preset.quality}_%03d.ts`);

    return new Promise((resolve, reject) => {
      const args = [
        '-i', inputPath,
        '-map', '0:v:0',
        '-map', '0:a:0',
        '-c:v', 'libx264',
        '-preset', 'medium',
        '-crf', '23',
        '-maxrate', `${preset.bitrate}k`,
        '-bufsize', `${preset.bitrate * 2}k`,
        '-vf', `scale=${preset.resolution}`,
        '-c:a', 'aac',
        '-b:a', preset.audioBitrate,
        '-ac', '2',
        '-f', 'hls',
        '-hls_time', '6',
        '-hls_list_size', '0',
        '-hls_segment_filename', segmentPattern,
        '-hls_playlist_type', 'vod',
        '-y',
        playlistPath,
      ];

      const proc = spawn(this.ffmpegPath, args);

      proc.on('close', (code) => {
        if (code !== 0) return reject(new Error(`FFmpeg exited with code ${code}`));
        resolve(playlistPath);
      });

      proc.on('error', reject);
    });
  }

  generateMasterPlaylist(
    qualityPlaylists: Array<{ quality: number; bandwidth: number; resolution: string; playlistFile: string }>
  ): string {
    let master = '#EXTM3U\n#EXT-X-VERSION:3\n';

    for (const q of qualityPlaylists) {
      master += `#EXT-X-STREAM-INF:BANDWIDTH=${q.bandwidth},RESOLUTION=${q.resolution}\n`;
      master += `${q.playlistFile}\n`;
    }

    return master;
  }

  async transcodeAll(inputPath: string, videoId: string): Promise<TranscodeResult> {
    const paths = getStoragePaths(videoId);
    const hlsDir = paths.hls;

    // 1. Get duration
    const duration = await this.probeDuration(inputPath);

    // 2. Generate thumbnail
    const thumbnailPath = path.join(paths.thumbnail, 'thumb.jpg');
    await this.generateThumbnail(inputPath, thumbnailPath, Math.min(5, duration / 2));

    // 3. Transcode each quality level
    const results = [];
    const masterEntries = [];

    for (const preset of QUALITY_PRESETS) {
      const qualityDir = path.join(hlsDir, `${preset.quality}p`);
      await this.transcodeToHLS(inputPath, qualityDir, preset);

      const playlistFile = `${preset.quality}p/stream_${preset.quality}.m3u8`;
      const playlistPath = path.join(qualityDir, `stream_${preset.quality}.m3u8`);

      results.push({
        quality: preset.quality,
        playlistPath,
        bitrate: preset.bitrate,
        resolution: preset.resolution,
      });

      masterEntries.push({
        quality: preset.quality,
        bandwidth: preset.bitrate * 1000,
        resolution: preset.resolution,
        playlistFile,
      });
    }

    // 4. Write master playlist
    const masterContent = this.generateMasterPlaylist(masterEntries);
    const masterPath = path.join(hlsDir, 'master.m3u8');
    await writeFile(masterPath, masterContent);

    return {
      qualities: results,
      duration,
      thumbnailPath,
    };
  }
}

export const ffmpegService = new FFmpegService();
