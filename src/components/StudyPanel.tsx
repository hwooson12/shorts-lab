"use client";

import { useStudyStore } from "@/store/useStudyStore";
import BlindDictation from "@/components/BlindDictation";
import Shadowing from "@/components/Shadowing";
import OverSpeedListening from "@/components/OverSpeedListening";
import type { Segment } from "@/types";

const STEP_LABELS: Record<string, { number: number; label: string }> = {
  dictation: { number: 1, label: "Blind Dictation" },
  shadowing: { number: 2, label: "Shadowing" },
  overspeed: { number: 3, label: "Over-Speed Listening" },
};

// ---------------------------------------------------------------------------
// Status helpers
// ---------------------------------------------------------------------------

function statusColor(seg: Segment, isCurrent: boolean): string {
  if (isCurrent) return "ring-2 ring-violet-500 bg-violet-600 text-white";
  switch (seg.status) {
    case "completed":
      return "bg-green-600 text-white";
    case "shadowing_done":
      return "bg-sky-600 text-white";
    case "dictation_done":
      return "bg-amber-600 text-white";
    default:
      return "bg-zinc-700 text-zinc-400";
  }
}

function statusTooltip(seg: Segment): string {
  switch (seg.status) {
    case "completed":
      return "Completed";
    case "shadowing_done":
      return "Shadowing done";
    case "dictation_done":
      return seg.dictationSkipped ? "Dictation skipped" : "Dictation done";
    default:
      return "Not started";
  }
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function StudyPanel() {
  const currentStep = useStudyStore((s) => s.currentStep);
  const session = useStudyStore((s) => s.session);
  const isComplete = useStudyStore((s) => s.isSessionComplete());
  const currentSegmentIndex = useStudyStore(
    (s) => s.playback.currentSegmentIndex,
  );
  const goToSegment = useStudyStore((s) => s.goToSegment);

  const segments = session?.segments ?? [];
  const totalSegments = segments.length;
  const stepInfo = STEP_LABELS[currentStep];

  const hasPrev = currentSegmentIndex > 0;
  const hasNext = currentSegmentIndex < totalSegments - 1;

  // ---- Session complete screen ---------------------------------------------
  if (isComplete) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-6 px-6 py-12">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-green-950/60 ring-1 ring-green-700">
          <svg
            className="h-8 w-8 text-green-400"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={2}
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M4.5 12.75l6 6 9-13.5"
            />
          </svg>
        </div>
        <div className="text-center">
          <h2 className="text-2xl font-bold text-zinc-100">
            Session Complete!
          </h2>
          <p className="mt-2 text-sm text-zinc-400">
            You&apos;ve finished all {totalSegments} segments. Great work!
          </p>
        </div>
        <a
          href="/"
          className="rounded-lg bg-violet-600 px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-violet-500"
        >
          Back to Home
        </a>
      </div>
    );
  }

  // ---- Active study panel --------------------------------------------------
  return (
    <div className="flex h-full flex-col overflow-y-auto">
      {/* ---- Segment navigator ---- */}
      <div className="flex flex-col gap-3 border-b border-zinc-800 px-6 py-4">
        {/* Prev / Next + step label */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!hasPrev}
              onClick={() => goToSegment(currentSegmentIndex - 1)}
              className="rounded-md border border-zinc-700 bg-zinc-800 p-1.5 text-zinc-400 transition-colors hover:bg-zinc-700 hover:text-zinc-200 disabled:cursor-not-allowed disabled:opacity-30"
              aria-label="Previous segment"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 20 20"
                fill="currentColor"
                className="h-4 w-4"
              >
                <path
                  fillRule="evenodd"
                  d="M11.78 5.22a.75.75 0 0 1 0 1.06L8.06 10l3.72 3.72a.75.75 0 1 1-1.06 1.06l-4.25-4.25a.75.75 0 0 1 0-1.06l4.25-4.25a.75.75 0 0 1 1.06 0Z"
                  clipRule="evenodd"
                />
              </svg>
            </button>
            <span className="text-sm font-medium text-zinc-300">
              Segment {currentSegmentIndex + 1}/{totalSegments}
            </span>
            <button
              type="button"
              disabled={!hasNext}
              onClick={() => goToSegment(currentSegmentIndex + 1)}
              className="rounded-md border border-zinc-700 bg-zinc-800 p-1.5 text-zinc-400 transition-colors hover:bg-zinc-700 hover:text-zinc-200 disabled:cursor-not-allowed disabled:opacity-30"
              aria-label="Next segment"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 20 20"
                fill="currentColor"
                className="h-4 w-4"
              >
                <path
                  fillRule="evenodd"
                  d="M8.22 5.22a.75.75 0 0 1 1.06 0l4.25 4.25a.75.75 0 0 1 0 1.06l-4.25 4.25a.75.75 0 0 1-1.06-1.06L11.94 10 8.22 6.28a.75.75 0 0 1 0-1.06Z"
                  clipRule="evenodd"
                />
              </svg>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {/* Step dots */}
            <div className="flex items-center gap-1.5">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className={`h-2 w-2 rounded-full transition-colors ${
                    n === stepInfo.number
                      ? "bg-violet-500"
                      : n < stepInfo.number
                        ? "bg-violet-800"
                        : "bg-zinc-700"
                  }`}
                />
              ))}
            </div>
            <span className="text-xs text-zinc-500">{stepInfo.label}</span>
          </div>
        </div>

        {/* Segment pills — horizontally scrollable */}
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {segments.map((seg, i) => (
            <button
              key={seg.id}
              type="button"
              onClick={() => goToSegment(i)}
              title={`Segment ${i + 1}: ${statusTooltip(seg)}`}
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-medium transition-all ${statusColor(seg, i === currentSegmentIndex)}`}
            >
              {i + 1}
            </button>
          ))}
        </div>
      </div>

      {/* ---- Active step content ---- */}
      <div className="flex-1 px-6 py-6">
        {currentStep === "dictation" && <BlindDictation />}
        {currentStep === "shadowing" && <Shadowing />}
        {currentStep === "overspeed" && <OverSpeedListening />}
      </div>
    </div>
  );
}
