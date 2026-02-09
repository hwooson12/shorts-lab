"use client";

import { useState, useCallback, FormEvent } from "react";
import { useStudyStore } from "@/store/useStudyStore";

export default function BlindDictation() {
  const [input, setInput] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const submitDictation = useStudyStore((s) => s.submitDictation);
  const lastAccuracy = useStudyStore((s) => s.lastAccuracy);
  const session = useStudyStore((s) => s.session);
  const currentSegmentIndex = useStudyStore(
    (s) => s.playback.currentSegmentIndex,
  );

  const totalSegments = session?.segments.length ?? 0;

  const handleSubmit = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      if (!input.trim()) return;
      submitDictation(input);
      setSubmitted(true);
    },
    [input, submitDictation],
  );

  const handleRetry = useCallback(() => {
    setInput("");
    setSubmitted(false);
    useStudyStore.setState({ lastAccuracy: null });
  }, []);

  const accuracyPercent =
    lastAccuracy !== null ? Math.round(lastAccuracy * 100) : null;
  const passed = lastAccuracy !== null && lastAccuracy >= 0.9;

  return (
    <div className="flex flex-col gap-5">
      {/* Segment indicator */}
      <div className="text-sm text-zinc-500">
        Segment {currentSegmentIndex + 1}/{totalSegments}
      </div>

      {/* Instructions */}
      <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 px-4 py-3">
        <p className="text-sm leading-relaxed text-zinc-400">
          Listen carefully and type exactly what you hear. No transcript is
          shown during this step.
        </p>
      </div>

      {/* Dictation form */}
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <textarea
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            if (submitted) setSubmitted(false);
          }}
          placeholder="Type what you hear..."
          rows={4}
          disabled={passed}
          className="w-full resize-none rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-3 text-sm leading-relaxed text-zinc-100 placeholder-zinc-500 outline-none transition-colors focus:border-violet-500 focus:ring-1 focus:ring-violet-500 disabled:opacity-50"
        />

        {/* Accuracy feedback */}
        {submitted && accuracyPercent !== null && (
          <div
            className={`rounded-lg border px-4 py-3 text-sm font-medium ${
              passed
                ? "border-green-800 bg-green-950/50 text-green-400"
                : "border-red-800 bg-red-950/50 text-red-400"
            }`}
          >
            {passed
              ? `Correct! (${accuracyPercent}%)`
              : `Try again (${accuracyPercent}%)`}
          </div>
        )}

        {/* Action buttons */}
        <div className="flex gap-3">
          {!passed && (
            <button
              type="submit"
              disabled={!input.trim()}
              className="flex-1 rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Submit
            </button>
          )}

          {submitted && !passed && (
            <button
              type="button"
              onClick={handleRetry}
              className="rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2.5 text-sm font-medium text-zinc-300 transition-colors hover:bg-zinc-700"
            >
              Clear &amp; Retry
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
