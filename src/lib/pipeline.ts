import { execFile } from "child_process";
import { promisify } from "util";
import { randomUUID } from "crypto";
import os from "os";
import path from "path";
import fs from "fs/promises";
import { normalizeText } from "./accuracy";
import type { Segment } from "@/types";

const execFileAsync = promisify(execFile);

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const WHISPER_CPP_PATH =
  process.env.WHISPER_CPP_PATH ||
  path.join(os.homedir(), "whisper.cpp", "build", "bin", "whisper-cli");

const WHISPER_MODEL_PATH =
  process.env.WHISPER_MODEL_PATH ||
  path.join(os.homedir(), "whisper.cpp", "models", "ggml-large-v3.bin");

// Segment rule constants
const MIN_SEGMENT_DURATION = 0.8; // seconds – merge segments shorter than this
const MAX_SEGMENT_DURATION = 6.0; // seconds – cap at this length
const NOISE_PATTERN = /^[\s\[\(]*(music|applause|laughter|silence|noise)[\s\]\)]*$/i;

// ---------------------------------------------------------------------------
// Whisper JSON typings (subset we care about)
// ---------------------------------------------------------------------------

interface WhisperSegment {
  timestamps: { from: string; to: string };
  offsets: { from: number; to: number };
  text: string;
}

interface WhisperJSON {
  transcription: WhisperSegment[];
}

// ---------------------------------------------------------------------------
// Pipeline result
// ---------------------------------------------------------------------------

export interface PipelineResult {
  videoId: string;
  title: string;
  duration: number;
  segments: Segment[];
}

// ---------------------------------------------------------------------------
// 1. Download audio with yt-dlp
// ---------------------------------------------------------------------------

interface DownloadResult {
  audioPath: string;
  title: string;
}

async function downloadAudio(
  videoId: string,
  tmpDir: string
): Promise<DownloadResult> {
  const url = `https://www.youtube.com/watch?v=${videoId}`;

  // First, get the video title
  const { stdout: titleOut } = await execFileAsync("yt-dlp", [
    "--get-title",
    url,
  ]);
  const title = titleOut.trim();

  // Download audio-only in best audio quality
  const outputPath = path.join(tmpDir, `${videoId}.%(ext)s`);
  await execFileAsync("yt-dlp", [
    "-x",                         // extract audio
    "--audio-format", "wav",      // convert to wav
    "-o", outputPath,
    url,
  ]);

  // yt-dlp may produce the file with .wav extension
  const audioPath = path.join(tmpDir, `${videoId}.wav`);

  // Verify the file exists
  try {
    await fs.access(audioPath);
  } catch {
    // If direct wav didn't work, look for any audio file yt-dlp created
    const files = await fs.readdir(tmpDir);
    const audioFile = files.find(
      (f) => f.startsWith(videoId) && !f.endsWith(".json")
    );
    if (!audioFile) {
      throw new Error("yt-dlp did not produce an audio file");
    }
    return { audioPath: path.join(tmpDir, audioFile), title };
  }

  return { audioPath, title };
}

// ---------------------------------------------------------------------------
// 2. Convert to WAV 16 kHz mono with ffmpeg
// ---------------------------------------------------------------------------

async function convertToWav16k(
  inputPath: string,
  tmpDir: string
): Promise<string> {
  const outputPath = path.join(tmpDir, "audio_16k.wav");

  await execFileAsync("ffmpeg", [
    "-i", inputPath,
    "-ar", "16000",       // 16 kHz sample rate
    "-ac", "1",           // mono
    "-sample_fmt", "s16", // 16-bit signed PCM
    "-y",                 // overwrite if exists
    outputPath,
  ]);

  return outputPath;
}

// ---------------------------------------------------------------------------
// 3. Run whisper.cpp STT
// ---------------------------------------------------------------------------

async function runWhisper(wavPath: string, tmpDir: string): Promise<WhisperJSON> {
  const outputBase = path.join(tmpDir, "whisper_out");

  await execFileAsync(
    WHISPER_CPP_PATH,
    [
      "-m", WHISPER_MODEL_PATH,
      "-f", wavPath,
      "-l", "en",           // English language
      "--output-json",      // JSON output format
      "-of", outputBase,    // output file base name
    ],
    { maxBuffer: 10 * 1024 * 1024 } // 10 MB buffer for large transcripts
  );

  // whisper.cpp writes <outputBase>.json
  const jsonPath = `${outputBase}.json`;
  const raw = await fs.readFile(jsonPath, "utf-8");
  const result: WhisperJSON = JSON.parse(raw);
  return result;
}

// ---------------------------------------------------------------------------
// 4. Get audio duration via ffprobe
// ---------------------------------------------------------------------------

async function getAudioDuration(wavPath: string): Promise<number> {
  const { stdout } = await execFileAsync("ffprobe", [
    "-v", "quiet",
    "-show_entries", "format=duration",
    "-of", "csv=p=0",
    wavPath,
  ]);
  return parseFloat(stdout.trim());
}

// ---------------------------------------------------------------------------
// 5. Process segments – merge, filter, cap
// ---------------------------------------------------------------------------

function whisperOffsetToSeconds(offset: number): number {
  // whisper.cpp offsets are in milliseconds
  return offset / 1000;
}

function processSegments(whisperResult: WhisperJSON): Segment[] {
  // Convert whisper segments to our internal working format
  const raw = whisperResult.transcription.map((ws) => ({
    start: whisperOffsetToSeconds(ws.offsets.from),
    end: whisperOffsetToSeconds(ws.offsets.to),
    text: ws.text.trim(),
  }));

  // Step 1: Remove empty and noise-only segments
  const filtered = raw.filter((seg) => {
    if (!seg.text || seg.text.length === 0) return false;
    if (NOISE_PATTERN.test(seg.text)) return false;
    return true;
  });

  if (filtered.length === 0) return [];

  // Step 2: Merge segments shorter than MIN_SEGMENT_DURATION into neighbors
  const merged: { start: number; end: number; text: string }[] = [];

  for (const seg of filtered) {
    const duration = seg.end - seg.start;

    if (duration < MIN_SEGMENT_DURATION && merged.length > 0) {
      // Merge into the previous segment
      const prev = merged[merged.length - 1];
      prev.end = seg.end;
      prev.text = `${prev.text} ${seg.text}`;
    } else if (duration < MIN_SEGMENT_DURATION && merged.length === 0) {
      // First segment is too short – still add it, will try to merge with next
      merged.push({ ...seg });
    } else {
      // Check if the previous segment ended up too short after being added standalone
      if (
        merged.length > 0 &&
        merged[merged.length - 1].end - merged[merged.length - 1].start <
          MIN_SEGMENT_DURATION
      ) {
        const prev = merged[merged.length - 1];
        prev.end = seg.end;
        prev.text = `${prev.text} ${seg.text}`;
      } else {
        merged.push({ ...seg });
      }
    }
  }

  // Step 3: Cap segments at MAX_SEGMENT_DURATION
  const capped: { start: number; end: number; text: string }[] = [];

  for (const seg of merged) {
    const duration = seg.end - seg.start;
    if (duration <= MAX_SEGMENT_DURATION) {
      capped.push(seg);
    } else {
      // Split into chunks of MAX_SEGMENT_DURATION
      const words = seg.text.split(/\s+/);
      const numChunks = Math.ceil(duration / MAX_SEGMENT_DURATION);
      const wordsPerChunk = Math.ceil(words.length / numChunks);
      const chunkDuration = duration / numChunks;

      for (let i = 0; i < numChunks; i++) {
        const chunkWords = words.slice(
          i * wordsPerChunk,
          (i + 1) * wordsPerChunk
        );
        if (chunkWords.length === 0) continue;

        capped.push({
          start: seg.start + i * chunkDuration,
          end: Math.min(seg.start + (i + 1) * chunkDuration, seg.end),
          text: chunkWords.join(" "),
        });
      }
    }
  }

  // Step 4: Build final Segment objects
  return capped.map((seg, index) => ({
    id: `seg-${index}`,
    start: Math.round(seg.start * 1000) / 1000, // round to ms precision
    end: Math.round(seg.end * 1000) / 1000,
    text: seg.text,
    normalized: normalizeText(seg.text),
    status: "idle" as const,
  }));
}

// ---------------------------------------------------------------------------
// Public: run the full pipeline
// ---------------------------------------------------------------------------

export async function runPipeline(videoId: string): Promise<PipelineResult> {
  const tmpDir = path.join(os.tmpdir(), `shorts_lab_${randomUUID()}`);
  await fs.mkdir(tmpDir, { recursive: true });

  try {
    // 1. Download audio
    const { audioPath, title } = await downloadAudio(videoId, tmpDir);

    // 2. Convert to 16 kHz mono WAV
    const wavPath = await convertToWav16k(audioPath, tmpDir);

    // 3. Get audio duration
    const duration = await getAudioDuration(wavPath);

    // 4. Run whisper.cpp STT
    const whisperResult = await runWhisper(wavPath, tmpDir);

    // 5. Process segments (merge, filter, cap)
    const segments = processSegments(whisperResult);

    return {
      videoId,
      title,
      duration: Math.round(duration * 1000) / 1000,
      segments,
    };
  } finally {
    // Clean up temp files
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {
      // Silently ignore cleanup errors
    });
  }
}
