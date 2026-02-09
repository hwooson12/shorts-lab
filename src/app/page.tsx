"use client";

import { useState, useEffect, useCallback, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useStudyStore } from "@/store/useStudyStore";
import {
  listSessions,
  deleteSession,
  type SessionSummary,
} from "@/lib/sessionStorage";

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
  const [sessions, setSessions] = useState<SessionSummary[]>([]);

  // Load previous sessions from localStorage on mount
  useEffect(() => {
    setSessions(listSessions());
  }, []);

  // Refresh list when a new session is created
  useEffect(() => {
    if (session) {
      setSessions(listSessions());
    }
  }, [session]);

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

  const handleDelete = useCallback((sessionId: string) => {
    deleteSession(sessionId);
    setSessions(listSessions());
  }, []);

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

        {/* Previous Sessions */}
        {sessions.length > 0 && (
          <div className="flex w-full flex-col gap-3">
            <h2 className="text-sm font-semibold text-zinc-400">
              Previous Sessions
            </h2>
            <ul className="flex flex-col gap-2">
              {sessions.map((s) => (
                <li
                  key={s.sessionId}
                  className="group flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-900/50 px-4 py-3 transition-colors hover:border-zinc-700"
                >
                  <a
                    href={`/study/${s.sessionId}`}
                    className="flex min-w-0 flex-1 flex-col gap-1"
                  >
                    <span className="truncate text-sm font-medium text-zinc-200">
                      {s.title}
                    </span>
                    <span className="text-xs text-zinc-500">
                      {s.completedCount}/{s.segmentCount} segments
                      {" \u00b7 "}
                      {s.currentStep}
                      {" \u00b7 "}
                      {formatRelativeDate(s.updatedAt)}
                    </span>
                  </a>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      handleDelete(s.sessionId);
                    }}
                    className="ml-3 shrink-0 rounded p-1.5 text-zinc-600 transition-colors hover:bg-zinc-800 hover:text-red-400"
                    aria-label="Delete session"
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 20 20"
                      fill="currentColor"
                      className="h-4 w-4"
                    >
                      <path
                        fillRule="evenodd"
                        d="M8.75 1A2.75 2.75 0 006 3.75v.443c-.795.077-1.584.176-2.365.298a.75.75 0 10.23 1.482l.149-.022.841 10.518A2.75 2.75 0 007.596 19h4.807a2.75 2.75 0 002.742-2.53l.841-10.519.149.023a.75.75 0 00.23-1.482A41.03 41.03 0 0014 4.193V3.75A2.75 2.75 0 0011.25 1h-2.5zM10 4c.84 0 1.673.025 2.5.075V3.75c0-.69-.56-1.25-1.25-1.25h-2.5c-.69 0-1.25.56-1.25 1.25v.325C8.327 4.025 9.16 4 10 4zM8.58 7.72a.75.75 0 00-1.5.06l.3 7.5a.75.75 0 101.5-.06l-.3-7.5zm4.34.06a.75.75 0 10-1.5-.06l-.3 7.5a.75.75 0 101.5.06l.3-7.5z"
                        clipRule="evenodd"
                      />
                    </svg>
                  </button>
                </li>
              ))}
            </ul>
          </div>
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

function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);

  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;

  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;

  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;

  return date.toLocaleDateString();
}
