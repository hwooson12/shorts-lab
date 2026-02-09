"use client";

import { useState, useEffect, useCallback } from "react";
import { useStudyStore } from "@/store/useStudyStore";

export default function OverSpeedListening() {
  const [hasCompleted, setHasCompleted] = useState(false);

  const currentSegment = useStudyStore((s) => s.currentSegment());
  const session = useStudyStore((s) => s.session);
  const playbackRate = useStudyStore((s) => s.playback.playbackRate);
  const currentTime = useStudyStore((s) => s.playback.currentTime);
  const currentSegmentIndex = useStudyStore(
    (s) => s.playback.currentSegmentIndex,
  );
  const setPlaybackRate = useStudyStore((s) => s.setPlaybackRate);
  const completeOverspeed = useStudyStore((s) => s.completeOverspeed);

  const totalSegments = session?.segments.length ?? 0;

  // Set default over-speed rate on mount
  useEffect(() => {
    if (playbackRate < 1.2) {
      setPlaybackRate(1.2);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Track when segment playback finishes
  useEffect(() => {
    if (!currentSegment || hasCompleted) return;

    if (currentTime >= currentSegment.end) {
      setHasCompleted(true);
      completeOverspeed();
    }
  }, [currentTime, currentSegment, hasCompleted, completeOverspeed]);

  const handleSpeedSelect = useCallback(
    (rate: number) => {
      setPlaybackRate(rate);
    },
    [setPlaybackRate],
  );

  return (
    <div className="flex flex-col gap-5">
      {/* Segment indicator */}
      <div className="text-sm text-zinc-500">
        Segment {currentSegmentIndex + 1}/{totalSegments}
      </div>

      {/* Status message */}
      <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 px-4 py-3">
        <p className="text-sm leading-relaxed text-zinc-400">
          Listen at increased speed. Playback will auto-advance when complete.
        </p>
      </div>

      {/* Speed selector */}
      <div className="flex flex-col gap-3">
        <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
          Playback Speed
        </p>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => handleSpeedSelect(1.2)}
            className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors ${
              playbackRate === 1.2
                ? "bg-violet-600 text-white"
                : "border border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
            }`}
          >
            1.2x
          </button>
          <button
            type="button"
            onClick={() => handleSpeedSelect(1.5)}
            className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors ${
              playbackRate === 1.5
                ? "bg-violet-600 text-white"
                : "border border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
            }`}
          >
            1.5x
          </button>
        </div>
      </div>

      {/* Transcript (read-along) */}
      <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 px-4 py-4">
        <p className="mb-1.5 text-xs font-medium uppercase tracking-wider text-zinc-500">
          Read Along
        </p>
        <p className="text-base leading-relaxed text-zinc-100">
          {currentSegment?.text ?? ""}
        </p>
      </div>

      {/* Completion state */}
      {hasCompleted && (
        <div className="rounded-lg border border-green-800 bg-green-950/50 px-4 py-3 text-sm font-medium text-green-400">
          Segment complete! Advancing...
        </div>
      )}
    </div>
  );
}
