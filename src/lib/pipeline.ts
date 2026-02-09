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

// Ollama (LLM) configuration
const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || "http://localhost:11434";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "llama3.1:8b";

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

// ---------------------------------------------------------------------------
// 5-a. LLM-based smart segment regrouping
// ---------------------------------------------------------------------------

interface SimpleSegment {
  start: number;
  end: number;
  text: string;
}

async function regroupWithLLM(
  filtered: SimpleSegment[]
): Promise<SimpleSegment[] | null> {
  if (filtered.length === 0) return [];

  // Build numbered segment list for the prompt
  const segmentList = filtered
    .map((seg, i) => `${i}: ${seg.text}`)
    .join("\n");

  const prompt = `You are a transcript segmentation assistant. Below is a list of short speech segments from a video, each with an index number and its text.

Your task: Group these segments into larger chunks so that each chunk forms a complete sentence or clause. Aim for each group to cover roughly 2–8 seconds of speech when combined.

Rules:
- Every index from 0 to ${filtered.length - 1} must appear exactly once.
- Indices within each group must be consecutive (e.g. [0,1,2], not [0,2]).
- Groups must be in order (the first index of each group must be greater than the last index of the previous group).
- Respond with ONLY a JSON array of arrays of integers. No explanation, no markdown.

Example output: [[0,1,2],[3,4],[5,6,7,8]]

Segments:
${segmentList}

JSON:`;

  try {
    const response = await fetch(`${OLLAMA_BASE_URL}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        prompt,
        stream: false,
        options: { temperature: 0 },
      }),
    });

    if (!response.ok) {
      console.warn(`[pipeline] LLM regroup failed: HTTP ${response.status}`);
      return null;
    }

    const data = (await response.json()) as { response: string };
    const raw = data.response.trim();

    // Extract JSON array from response (handle possible markdown fences)
    const jsonMatch = raw.match(/\[[\s\S]*\]/);
    if (!jsonMatch) {
      console.warn("[pipeline] LLM regroup: no JSON array found in response");
      return null;
    }

    const groups: number[][] = JSON.parse(jsonMatch[0]);

    // Validate: all indices present, consecutive within groups, in order
    const allIndices = groups.flat();
    if (allIndices.length !== filtered.length) {
      console.warn("[pipeline] LLM regroup: index count mismatch");
      return null;
    }

    let expectedIndex = 0;
    for (const group of groups) {
      if (group.length === 0) {
        console.warn("[pipeline] LLM regroup: empty group found");
        return null;
      }
      for (const idx of group) {
        if (idx !== expectedIndex) {
          console.warn(
            `[pipeline] LLM regroup: expected index ${expectedIndex}, got ${idx}`
          );
          return null;
        }
        expectedIndex++;
      }
    }

    // Build regrouped segments
    const regrouped: SimpleSegment[] = groups.map((group) => {
      const first = filtered[group[0]];
      const last = filtered[group[group.length - 1]];
      const text = group.map((i) => filtered[i].text).join(" ");
      return { start: first.start, end: last.end, text };
    });

    return regrouped;
  } catch (error) {
    console.warn("[pipeline] LLM regroup error:", error);
    return null;
  }
}

// ---------------------------------------------------------------------------
// 5-b. Time-based segment regroup (fallback)
// ---------------------------------------------------------------------------

function timeBasedRegroup(filtered: SimpleSegment[]): SimpleSegment[] {
  // Merge segments shorter than MIN_SEGMENT_DURATION into neighbors
  const merged: SimpleSegment[] = [];

  for (const seg of filtered) {
    const duration = seg.end - seg.start;

    if (duration < MIN_SEGMENT_DURATION && merged.length > 0) {
      const prev = merged[merged.length - 1];
      prev.end = seg.end;
      prev.text = `${prev.text} ${seg.text}`;
    } else if (duration < MIN_SEGMENT_DURATION && merged.length === 0) {
      merged.push({ ...seg });
    } else {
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

  // Cap segments at MAX_SEGMENT_DURATION
  const capped: SimpleSegment[] = [];

  for (const seg of merged) {
    const duration = seg.end - seg.start;
    if (duration <= MAX_SEGMENT_DURATION) {
      capped.push(seg);
    } else {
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

  return capped;
}

// ---------------------------------------------------------------------------
// 5-c. Process segments – orchestrator
// ---------------------------------------------------------------------------

async function processSegments(whisperResult: WhisperJSON): Promise<Segment[]> {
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

  // Step 2: Try LLM-based smart regrouping, fall back to time-based logic
  let processed: SimpleSegment[];

  const llmResult = await regroupWithLLM(filtered);
  if (llmResult) {
    console.log("[pipeline] Using LLM-based segment regrouping");
    processed = llmResult;
  } else {
    console.log("[pipeline] Falling back to time-based segment processing");
    processed = timeBasedRegroup(filtered);
  }

  // Step 3: Build final Segment objects
  return processed.map((seg, index) => ({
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

    // 5. Process segments (LLM regroup with time-based fallback)
    const segments = await processSegments(whisperResult);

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
