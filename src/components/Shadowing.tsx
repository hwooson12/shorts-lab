"use client";

import { useState, useRef, useCallback } from "react";
import { useStudyStore } from "@/store/useStudyStore";

export default function Shadowing() {
  const [isRecording, setIsRecording] = useState(false);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [playingSource, setPlayingSource] = useState<
    "original" | "recording" | null
  >(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const currentSegment = useStudyStore((s) => s.currentSegment());
  const dictationInput = useStudyStore((s) => s.dictationInput);
  const completeShadowing = useStudyStore((s) => s.completeShadowing);
  const session = useStudyStore((s) => s.session);
  const currentSegmentIndex = useStudyStore(
    (s) => s.playback.currentSegmentIndex,
  );

  const totalSegments = session?.segments.length ?? 0;

  // ---- Recording controls --------------------------------------------------

  const startRecording = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      chunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };

      mediaRecorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        setRecordedBlob(blob);
        // Stop all tracks to release the microphone
        stream.getTracks().forEach((track) => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
    } catch {
      console.error("Microphone access denied or unavailable.");
    }
  }, []);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current?.state === "recording") {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  }, []);

  // ---- A/B Playback --------------------------------------------------------

  const playOriginal = useCallback(() => {
    // Dispatch a custom event that the VideoPlayer can listen to for seeking
    // to the current segment start. This avoids coupling to a specific player
    // implementation.
    if (currentSegment) {
      window.dispatchEvent(
        new CustomEvent("shorts-lab:seek", {
          detail: { time: currentSegment.start },
        }),
      );
      setPlayingSource("original");
    }
  }, [currentSegment]);

  const playRecording = useCallback(() => {
    if (!recordedBlob) return;
    // Stop any previous playback
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    const url = URL.createObjectURL(recordedBlob);
    const audio = new Audio(url);
    audioRef.current = audio;
    setPlayingSource("recording");
    audio.onended = () => {
      setPlayingSource(null);
      URL.revokeObjectURL(url);
    };
    audio.play();
  }, [recordedBlob]);

  return (
    <div className="flex flex-col gap-5">
      {/* Segment indicator */}
      <div className="text-sm text-zinc-500">
        Segment {currentSegmentIndex + 1}/{totalSegments}
      </div>

      {/* Original transcript */}
      <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 px-4 py-4">
        <p className="mb-1.5 text-xs font-medium uppercase tracking-wider text-zinc-500">
          Original Transcript
        </p>
        <p className="text-base leading-relaxed text-zinc-100">
          {currentSegment?.text ?? ""}
        </p>
      </div>

      {/* User's dictation attempt */}
      {dictationInput && (
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/30 px-4 py-4">
          <p className="mb-1.5 text-xs font-medium uppercase tracking-wider text-zinc-500">
            Your Dictation
          </p>
          <p className="text-sm leading-relaxed text-zinc-400">
            {dictationInput}
          </p>
        </div>
      )}

      {/* Recording controls */}
      <div className="flex flex-col gap-3">
        <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
          Voice Recording (optional)
        </p>
        <div className="flex gap-3">
          {!isRecording ? (
            <button
              type="button"
              onClick={startRecording}
              className="flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2.5 text-sm font-medium text-zinc-300 transition-colors hover:bg-zinc-700"
            >
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-red-500" />
              Start Recording
            </button>
          ) : (
            <button
              type="button"
              onClick={stopRecording}
              className="flex items-center gap-2 rounded-lg border border-red-700 bg-red-950/50 px-4 py-2.5 text-sm font-medium text-red-400 transition-colors hover:bg-red-950"
            >
              <span className="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" />
              Stop Recording
            </button>
          )}
        </div>
      </div>

      {/* A/B Toggle playback */}
      <div className="flex flex-col gap-3">
        <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
          A/B Playback
        </p>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={playOriginal}
            className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors ${
              playingSource === "original"
                ? "bg-violet-600 text-white"
                : "border border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
            }`}
          >
            Original
          </button>
          <button
            type="button"
            onClick={playRecording}
            disabled={!recordedBlob}
            className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors ${
              playingSource === "recording"
                ? "bg-violet-600 text-white"
                : "border border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
            } disabled:cursor-not-allowed disabled:opacity-40`}
          >
            My Recording
          </button>
        </div>
      </div>

      {/* Advance button */}
      <button
        type="button"
        onClick={completeShadowing}
        className="mt-2 rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-violet-500"
      >
        Next: Over-Speed
      </button>
    </div>
  );
}
