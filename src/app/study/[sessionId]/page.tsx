"use client";

import { useEffect } from "react";
import { useParams } from "next/navigation";
import { useStudyStore } from "@/store/useStudyStore";
import StudyPanel from "@/components/StudyPanel";
import VideoPlayer from "@/components/VideoPlayer";

export default function StudyPage() {
  const params = useParams<{ sessionId: string }>();
  const session = useStudyStore((s) => s.session);
  const loading = useStudyStore((s) => s.loading);
  const loadSessionFromStorage = useStudyStore(
    (s) => s.loadSessionFromStorage,
  );

  // Hydrate from localStorage on mount if no session is loaded
  useEffect(() => {
    if (!session && params.sessionId) {
      loadSessionFromStorage(params.sessionId);
    }
  }, [session, params.sessionId, loadSessionFromStorage]);

  // ---- Loading / empty state -----------------------------------------------
  if (!session) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        {loading ? (
          <div className="flex items-center gap-3 text-zinc-400">
            <svg
              className="h-5 w-5 animate-spin"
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
            <span className="text-sm">Loading session...</span>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4">
            <p className="text-sm text-zinc-500">
              No session loaded. Please start from the home page.
            </p>
            <a
              href="/"
              className="rounded-lg bg-violet-600 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-violet-500"
            >
              Go Home
            </a>
          </div>
        )}
      </div>
    );
  }

  // ---- Study layout --------------------------------------------------------
  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-zinc-800 px-6 py-3">
        <a href="/" className="text-sm font-semibold text-zinc-300 hover:text-zinc-100">
          Shorts Lab
        </a>
        <h1 className="max-w-md truncate text-sm text-zinc-500">
          {session.title}
        </h1>
      </header>

      {/* Main content: video (left) + study panel (right) */}
      <main className="flex flex-1 gap-6 p-6">
        {/* Video player column — fixed width for 9:16 aspect */}
        <div className="flex-shrink-0">
          <VideoPlayer />
        </div>

        {/* Study panel column — fills remaining space */}
        <div className="flex-1 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
          <StudyPanel />
        </div>
      </main>
    </div>
  );
}
