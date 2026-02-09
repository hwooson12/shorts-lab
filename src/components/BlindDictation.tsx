"use client";

import { useState, useCallback, FormEvent } from "react";
import { useStudyStore } from "@/store/useStudyStore";

export default function BlindDictation() {
  const [input, setInput] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [feedbackLoading, setFeedbackLoading] = useState(false);

  const submitDictation = useStudyStore((s) => s.submitDictation);
  const lastAccuracy = useStudyStore((s) => s.lastAccuracy);
  const session = useStudyStore((s) => s.session);
  const currentSegmentIndex = useStudyStore(
    (s) => s.playback.currentSegmentIndex,
  );
  const answerRevealed = useStudyStore((s) => s.answerRevealed);
  const revealAnswer = useStudyStore((s) => s.revealAnswer);
  const skipDictation = useStudyStore((s) => s.skipDictation);
  const toggleBlur = useStudyStore((s) => s.toggleBlur);
  const isBlurEnabled = useStudyStore((s) => s.playback.isBlurEnabled);

  const totalSegments = session?.segments.length ?? 0;
  const segment = session?.segments[currentSegmentIndex] ?? null;

  const handleSubmit = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      if (!input.trim() || !segment) return;

      const accuracy = submitDictation(input);
      setSubmitted(true);
      setFeedback(null);

      // Request LLM feedback asynchronously
      if (accuracy < 0.9) {
        setFeedbackLoading(true);
        fetch("/api/evaluate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            attempt: input,
            reference: segment.text,
          }),
        })
          .then((res) => (res.ok ? res.json() : null))
          .then((data) => {
            if (data?.feedback) setFeedback(data.feedback);
          })
          .catch(() => {
            // Silently ignore — LLM feedback is optional
          })
          .finally(() => setFeedbackLoading(false));
      }
    },
    [input, segment, submitDictation],
  );

  const handleRetry = useCallback(() => {
    setInput("");
    setSubmitted(false);
    setFeedback(null);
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

        {/* LLM feedback */}
        {feedbackLoading && (
          <div className="flex items-center gap-2 rounded-lg border border-sky-800 bg-sky-950/50 px-4 py-3 text-sm text-sky-400">
            <svg
              className="h-4 w-4 animate-spin"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              />
            </svg>
            Analyzing your attempt...
          </div>
        )}
        {feedback && !feedbackLoading && (
          <div className="rounded-lg border border-sky-800 bg-sky-950/50 px-4 py-3 text-sm leading-relaxed text-sky-300">
            {feedback}
          </div>
        )}

        {/* Revealed answer */}
        {answerRevealed && segment && (
          <div className="rounded-lg border border-amber-800 bg-amber-950/50 px-4 py-3 text-sm leading-relaxed text-amber-300">
            {segment.text}
          </div>
        )}

        {/* Action buttons */}
        <div className="flex flex-wrap gap-3">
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

        {/* Flexibility buttons */}
        {!passed && (
          <div className="flex flex-wrap gap-3 border-t border-zinc-800 pt-4">
            {!answerRevealed && (
              <button
                type="button"
                onClick={revealAnswer}
                className="rounded-lg border border-amber-800 bg-amber-950/50 px-4 py-2 text-sm font-medium text-amber-400 transition-colors hover:bg-amber-950"
              >
                Show Answer
              </button>
            )}

            <button
              type="button"
              onClick={skipDictation}
              className="rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2 text-sm font-medium text-zinc-300 transition-colors hover:bg-zinc-700"
            >
              Skip
            </button>

            <button
              type="button"
              onClick={toggleBlur}
              className="rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2 text-sm font-medium text-zinc-300 transition-colors hover:bg-zinc-700"
            >
              {isBlurEnabled ? "Show Video" : "Hide Video"}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
