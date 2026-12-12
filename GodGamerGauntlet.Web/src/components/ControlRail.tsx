"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { applyChromeClasses, CONTROL_COLLAPSED_KEY } from "@/lib/chromeBoot";
import ControlBoard from "@/components/ControlBoard";
import { getLiveRuns } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  getPinnedControlRunId,
  pinControlRun,
  usePinnedControlRunId,
} from "@/lib/controlSession";

/**
 * Sticky right rail so the owner can browse the site without losing the
 * timer. Hide collapses it to an edge tab; the run stays pinned.
 */
export default function ControlRail() {
  const pathname = usePathname();
  const { user } = useAuth();
  const runId = usePinnedControlRunId();
  const [mounted, setMounted] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  useLayoutEffect(() => {
    const stored = window.localStorage.getItem(CONTROL_COLLAPSED_KEY) === "1";
    setCollapsed(stored);
    applyChromeClasses();
    setMounted(true);
  }, [pathname, runId]);

  useEffect(() => {
    if (runId || !user) return;
    let cancelled = false;
    getLiveRuns()
      .then((runs) => {
        if (cancelled || getPinnedControlRunId()) return;
        const mine = runs
          .filter(
            (run) => run.username.toLowerCase() === user.username.toLowerCase(),
          )
          .sort((a, b) => b.elapsedMs - a.elapsedMs)[0];
        if (!mine) return;
        // Hide used to forget the run. Put the tab back without covering the page.
        window.localStorage.setItem(CONTROL_COLLAPSED_KEY, "1");
        pinControlRun(mine.runId);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [runId, user]);

  function toggleCollapsed() {
    setCollapsed((current) => {
      const next = !current;
      window.localStorage.setItem(CONTROL_COLLAPSED_KEY, next ? "1" : "0");
      document.documentElement.classList.toggle("ggg-control-rail-collapsed", next);
      return next;
    });
  }

  const hidden =
    !runId ||
    pathname?.startsWith("/overlay/") ||
    pathname?.startsWith("/control/");

  if (!mounted || hidden || !runId) return null;

  return (
    <aside className={`control-rail${collapsed ? " is-collapsed" : ""}`}>
      <button
        type="button"
        className="control-rail-reveal"
        aria-label="Show timer"
        onClick={toggleCollapsed}
      >
        <RailChevron direction="left" />
        <span>Timer</span>
      </button>
      <div className="control-rail-body">
        <div className="flex items-center justify-between gap-2 border-b border-ink/10 px-4 py-2.5">
          <Link
            href={`/control/${runId}`}
            className="text-[13px] font-medium text-ink hover:text-banner"
          >
            Open controls
          </Link>
          <button
            type="button"
            onClick={toggleCollapsed}
            className="px-1 py-0.5 text-[13px] text-faint hover:text-ink"
          >
            Hide
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          <ControlBoard
            runId={runId}
            variant="panel"
            showSetup={false}
            hotkeys="local"
          />
        </div>
      </div>
    </aside>
  );
}

function RailChevron({ direction }: { direction: "left" | "right" }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
    >
      {direction === "left" ? (
        <path d="M15 6 9 12l6 6" />
      ) : (
        <path d="m9 6 6 6-6 6" />
      )}
    </svg>
  );
}
