"use client";

import { useStudyStore } from "@/store/useStudyStore";
import BlindDictation from "@/components/BlindDictation";
import Shadowing from "@/components/Shadowing";
import OverSpeedListening from "@/components/OverSpeedListening";

const STEP_LABELS: Record<string, { number: number; label: string }> = {
  dictation: { number: 1, label: "Blind Dictation" },
  shadowing: { number: 2, label: "Shadowing" },
  overspeed: { number: 3, label: "Over-Speed Listening" },
};

export default function StudyPanel() {
  const currentStep = useStudyStore((s) => s.currentStep);
  const session = useStudyStore((s) => s.session);
  const isComplete = useStudyStore((s) => s.isSessionComplete());
  const currentSegmentIndex = useStudyStore(
    (s) => s.playback.currentSegmentIndex,
  );

  const totalSegments = session?.segments.length ?? 0;
  const stepInfo = STEP_LABELS[currentStep];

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
    <div className="flex h-full flex-col gap-6 overflow-y-auto px-6 py-6">
      {/* Step indicator */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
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
          <span className="text-sm font-medium text-zinc-300">
            Step {stepInfo.number}/3 &mdash; {stepInfo.label}
          </span>
        </div>

        {/* Segment counter */}
        <span className="text-sm text-zinc-500">
          Segment {currentSegmentIndex + 1} of {totalSegments}
        </span>
      </div>

      {/* Divider */}
      <div className="h-px bg-zinc-800" />

      {/* Active step component */}
      {currentStep === "dictation" && <BlindDictation />}
      {currentStep === "shadowing" && <Shadowing />}
      {currentStep === "overspeed" && <OverSpeedListening />}
    </div>
  );
}
