import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { extractVideoId } from "@/lib/youtube";
import { runPipeline } from "@/lib/pipeline";
import type { StudySession } from "@/types";

export async function POST(request: NextRequest) {
  try {
    // 1. Parse the request body
    let body: { url?: string };
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON in request body" },
        { status: 400 }
      );
    }

    const { url } = body;

    if (!url || typeof url !== "string") {
      return NextResponse.json(
        { error: "Missing or invalid 'url' field. Provide a YouTube Shorts URL." },
        { status: 400 }
      );
    }

    // 2. Extract the video ID
    const videoId = extractVideoId(url);

    if (!videoId) {
      return NextResponse.json(
        {
          error:
            "Could not extract a video ID from the provided URL. Please provide a valid YouTube Shorts URL.",
        },
        { status: 400 }
      );
    }

    // 3. Run the full pipeline (download -> convert -> STT -> segment processing)
    const result = await runPipeline(videoId);

    if (result.segments.length === 0) {
      return NextResponse.json(
        {
          error:
            "No usable speech segments were found in this video. The video may not contain spoken English.",
        },
        { status: 422 }
      );
    }

    // 4. Build the StudySession response
    const session: StudySession = {
      sessionId: randomUUID(),
      videoId: result.videoId,
      title: result.title,
      duration: result.duration,
      segments: result.segments,
    };

    return NextResponse.json(session, { status: 200 });
  } catch (error: unknown) {
    console.error("[POST /api/sessions] Pipeline error:", error);

    const message =
      error instanceof Error ? error.message : "An unexpected error occurred";

    // Detect common failure modes for better user feedback
    if (message.includes("yt-dlp")) {
      return NextResponse.json(
        {
          error:
            "Failed to download audio from YouTube. The video may be unavailable or yt-dlp is not installed.",
        },
        { status: 502 }
      );
    }

    if (message.includes("ffmpeg") || message.includes("ffprobe")) {
      return NextResponse.json(
        {
          error:
            "Failed to process audio. Ensure ffmpeg is installed and accessible.",
        },
        { status: 500 }
      );
    }

    if (message.includes("whisper")) {
      return NextResponse.json(
        {
          error:
            "Speech-to-text processing failed. Ensure whisper.cpp is installed and the model file exists.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { error: "Internal server error while processing the video." },
      { status: 500 }
    );
  }
}
