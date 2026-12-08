"use client";

import Link from "next/link";
import { useEffect } from "react";

const SHOW_FOR_MS = 10_000;

// Shown after income or a bill is marked: the month view is only right once
// balances are updated to match, so offer that while it's top of mind.
export function UpdateBalancesNudge({
  message,
  onDismiss,
}: {
  message: string | null;
  onDismiss: () => void;
}) {
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(onDismiss, SHOW_FOR_MS);
    return () => clearTimeout(t);
  }, [message, onDismiss]);

  if (!message) return null;
  return (
    <div
      role="status"
      className="fade-in fixed inset-x-0 z-30 px-4 bottom-[calc(env(safe-area-inset-bottom)+5rem)]"
    >
      <div className="mx-auto max-w-xl flex items-center gap-3 rounded-xl bg-ink text-bg pl-4 pr-2 py-2 shadow-lg">
        <span className="flex-1 text-sm">{message}</span>
        <Link
          href="/balances?update=1"
          className="tap px-3 py-2 text-sm font-medium underline underline-offset-2"
        >
          Update balances
        </Link>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="size-9 flex items-center justify-center rounded-full opacity-70 hover:opacity-100"
        >
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
            <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.6" />
          </svg>
        </button>
      </div>
    </div>
  );
}
