"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useStudyStore } from "@/store/useStudyStore";

function isValidShortsUrl(url: string): boolean {
  return (
    url.includes("youtube.com/shorts/") || url.includes("youtu.be/")
  );
}

export default function Home() {
  const router = useRouter();
  const { session, loading, error, createSession } = useStudyStore();
  const clearError = () => useStudyStore.setState({ error: null });
  const [url, setUrl] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    clearError();

    const trimmed = url.trim();
    if (!trimmed) {
      setValidationError("Please enter a YouTube Shorts URL.");
      return;
    }
    if (!isValidShortsUrl(trimmed)) {
      setValidationError(
        "Invalid URL. Please enter a valid YouTube Shorts link (youtube.com/shorts/... or youtu.be/...)."
      );
      return;
    }

    await createSession(trimmed);
    const created = useStudyStore.getState().session;
    if (created) {
      router.push(`/study/${created.sessionId}`);
    }
  };

  const displayError = validationError || error;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4">
      <main className="flex w-full max-w-md flex-col items-center gap-8">
        {/* Title */}
        <div className="flex flex-col items-center gap-3 text-center">
          <h1 className="text-4xl font-bold tracking-tight text-zinc-50">
            Shorts Lab
          </h1>
          <p className="max-w-sm text-base leading-relaxed text-zinc-400">
            High-intensity English listening trainer powered by YouTube Shorts.
            Paste a link and start training.
          </p>
        </div>

        {/* Form */}
        <form
          onSubmit={handleSubmit}
          className="flex w-full flex-col gap-4"
        >
          <input
            type="text"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              if (validationError) setValidationError(null);
              if (error) clearError();
            }}
            placeholder="https://youtube.com/shorts/..."
            disabled={loading}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-3 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition-colors focus:border-violet-500 focus:ring-1 focus:ring-violet-500 disabled:opacity-50"
          />

          <button
            type="submit"
            disabled={loading}
            className="flex items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-violet-500 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? (
              <>
                <Spinner />
                <span>Extracting audio and generating transcript...</span>
              </>
            ) : (
              "Start Training"
            )}
          </button>
        </form>

        {/* Error */}
        {displayError && (
          <p className="w-full rounded-lg border border-red-800 bg-red-950/50 px-4 py-3 text-sm text-red-400">
            {displayError}
          </p>
        )}
      </main>
    </div>
  );
}

function Spinner() {
  return (
    <svg
      className="h-4 w-4 animate-spin text-white"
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
  );
}
