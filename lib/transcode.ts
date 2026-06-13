// Server-side WebM → MP4 transcode using the static ffmpeg binary shipped by
// the `ffmpeg-static` npm package. Runs after the recording is uploaded; the
// recording's status stays "processing" until the transcode lands, then flips
// to "ready" with `mime = video/mp4`. The original .webm is removed once the
// .mp4 is written so we don't double-store.
//
// Why bother: WebM is great in Chromium, but macOS QuickTime, Windows Media
// Player, iOS Photos, and most native phone players cannot open .webm. An
// H.264 + AAC .mp4 plays everywhere — including a double-click on a Mac.

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import ffmpegPath from "ffmpeg-static";

export interface TranscodeResult {
  ok: boolean;
  outputPath?: string;
  size?: number;
  error?: string;
}

export function ffmpegAvailable(): boolean {
  if (!ffmpegPath) return false;
  try {
    return fs.existsSync(ffmpegPath);
  } catch {
    return false;
  }
}

export function transcodeWebmToMp4(
  inputPath: string,
  outputPath: string,
): Promise<TranscodeResult> {
  return new Promise((resolve) => {
    if (!ffmpegAvailable()) {
      resolve({ ok: false, error: "ffmpeg binary not available" });
      return;
    }
    if (!fs.existsSync(inputPath)) {
      resolve({ ok: false, error: `input not found: ${inputPath}` });
      return;
    }
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });

    // H.264 video + AAC audio, faststart so the moov atom is up front (mobile
    // browsers/players need it to start playback before the file is fully
    // downloaded). yuv420p for broad compatibility (Safari etc).
    const args = [
      "-y",
      "-i", inputPath,
      "-c:v", "libx264",
      "-preset", "veryfast",
      "-crf", "23",
      "-pix_fmt", "yuv420p",
      "-c:a", "aac",
      "-b:a", "128k",
      "-movflags", "+faststart",
      outputPath,
    ];

    const proc = spawn(ffmpegPath as string, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    proc.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
      // Keep stderr buffer bounded.
      if (stderr.length > 8192) stderr = stderr.slice(-4096);
    });
    proc.on("error", (err) =>
      resolve({ ok: false, error: err.message || "ffmpeg spawn failed" }),
    );
    proc.on("close", (code) => {
      if (code !== 0) {
        resolve({ ok: false, error: stderr.trim().slice(-1000) || `ffmpeg exited ${code}` });
        return;
      }
      try {
        const stat = fs.statSync(outputPath);
        resolve({ ok: true, outputPath, size: stat.size });
      } catch (e) {
        resolve({
          ok: false,
          error: e instanceof Error ? e.message : "could not stat output",
        });
      }
    });
  });
}
