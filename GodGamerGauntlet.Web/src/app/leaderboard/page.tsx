"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { formatSpeedrunTime } from "@/components/SpeedrunTimer";
import {
  GAUNTLET_LENGTH,
  getAttemptList,
  type LeaderboardEntry,
} from "@/lib/api";

const CLEARED_COUNTS = Array.from(
  { length: GAUNTLET_LENGTH },
  (_, index) => GAUNTLET_LENGTH - index,
);

function formatScore(value: number): string {
  return value.toLocaleString("en-US", {
    maximumFractionDigits: 0,
  });
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Gauntlet clock as H:MM:SS (no centiseconds); "—" when the timer was unused. */
function formatClock(ms: number | null): string {
  if (!ms || ms <= 0) return "—";
  return formatSpeedrunTime(ms).split(".")[0];
}

export default function LeaderboardPage() {
  const [cleared, setCleared] = useState(GAUNTLET_LENGTH);
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [inspecting, setInspecting] = useState<LeaderboardEntry | null>(null);

  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get("cleared");
    const parsed = Number(raw);
    if (parsed >= 1 && parsed <= GAUNTLET_LENGTH) setCleared(parsed);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    getAttemptList(cleared, 100)
      .then((fetched) => {
        if (!cancelled) setEntries(fetched);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "Failed to load the list.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [cleared]);

  function selectCleared(next: number) {
    setCleared(next);
    const url = new URL(window.location.href);
    url.searchParams.set("cleared", String(next));
    window.history.replaceState(null, "", url);
  }

  const gamesLabel = cleared === 1 ? "1 game" : `${cleared} games`;

  return (
    <main className="site-content flex-1 px-5 py-8 sm:px-7">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-ink/15 pb-6">
        <div>
          <p className="font-pixel text-[10px] leading-6 text-banner">
            HIGH SCORES
          </p>
          <h1 className="mt-2 text-2xl font-semibold">Boards</h1>
          <div className="mt-3 h-1.5 w-20 bg-banner" />
          <p className="mt-4 text-sm leading-relaxed text-muted">
            Every attempt that cleared {gamesLabel}. A run is always{" "}
            {GAUNTLET_LENGTH} games, and it lands on the list for however many
            were beaten. Fastest time first.
          </p>
        </div>
        <Link
          href="/draft"
          className="bg-banner px-4 py-2 text-sm transition hover:bg-banner/90"
        >
          Open the timer
        </Link>
      </header>

      <div
        role="tablist"
        aria-label="Games cleared"
        className="mt-8 flex flex-wrap gap-x-5 gap-y-2 border-b border-ink/10 text-sm"
      >
        {CLEARED_COUNTS.map((count) => (
          <button
            key={count}
            role="tab"
            aria-selected={cleared === count}
            onClick={() => selectCleared(count)}
            className={`-mb-px border-b-2 pb-3 font-mono tabular-nums transition ${
              cleared === count
                ? "border-banner text-banner"
                : "border-transparent text-faint hover:text-ink"
            }`}
          >
            {count}
          </button>
        ))}
      </div>

      {loadError && (
        <p className="py-6 text-sm text-red-400/90">{loadError}</p>
      )}

      <BoardTable
        loading={loading}
        loadError={loadError}
        entries={entries}
        empty={`No attempts have cleared ${gamesLabel} yet.`}
        onInspect={setInspecting}
      />

      {inspecting && (
        <InspectWheelModal
          entry={inspecting}
          onClose={() => setInspecting(null)}
        />
      )}
    </main>
  );
}

const BOARD_GRID =
  "grid-cols-[2.5rem_1fr_5.5rem_3.5rem] sm:grid-cols-[3rem_1fr_7rem_6.5rem_4.5rem_8rem_4rem]";

function BoardTable({
  loading,
  loadError,
  entries,
  empty,
  onInspect,
}: {
  loading: boolean;
  loadError: string | null;
  entries: LeaderboardEntry[];
  empty: string;
  onInspect: (entry: LeaderboardEntry) => void;
}) {
  return (
    <div className="feed-list mt-5">
      <div
        className={`feed-head grid ${BOARD_GRID} gap-3 border-b border-gold/20 py-3.5 text-sm text-faint`}
      >
        <span>#</span>
        <span>Player</span>
        <span className="text-right">Time</span>
        <span className="hidden text-right sm:block">Score</span>
        <span className="hidden text-center sm:block">Cleared</span>
        <span className="hidden text-right sm:block">Finished</span>
        <span className="text-center">Lineup</span>
      </div>

      {loading && <p className="py-14 text-sm text-faint">Loading…</p>}

      {!loading && !loadError && entries.length === 0 && (
        <p className="py-14 text-sm text-faint">{empty}</p>
      )}

      <ol>
        {entries.map((entry, index) => {
          const previous = index === 0 ? null : entries[index - 1];
          const gap =
            previous && previous.elapsedMs > 0 && entry.elapsedMs > 0
              ? entry.elapsedMs - previous.elapsedMs
              : null;
          return (
            <li key={entry.runId} className="feed-row">
              <div
                className={`grid ${BOARD_GRID} items-center gap-3 py-3.5 text-sm`}
              >
                <Link
                  href={`/run/${entry.runId}`}
                  className="font-mono tabular-nums text-gold"
                  title="Open the run"
                >
                  {entry.rank}
                </Link>
                <Link
                  href={`/u/${encodeURIComponent(entry.streamerName)}`}
                  className="flex min-w-0 items-center gap-2 font-medium text-ink hover:text-gold"
                >
                  {entry.avatarUrl ? (
                    // Free-form external URL — next/image needs domain allowlisting.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={entry.avatarUrl}
                      alt=""
                      className="h-6 w-6 shrink-0 rounded-full border border-gold/25 object-cover"
                    />
                  ) : (
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-gold/20 bg-white/5 font-mono text-[10px] text-faint">
                      {entry.streamerName.slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <span className="truncate">{entry.streamerName}</span>
                </Link>
                <Link
                  href={`/run/${entry.runId}`}
                  className="text-right font-mono font-semibold tabular-nums text-gold"
                >
                  {formatClock(entry.elapsedMs)}
                  {gap != null && gap > 0 && (
                    <span className="mt-0.5 block text-[11px] font-normal text-faint">
                      +{formatClock(gap)}
                    </span>
                  )}
                </Link>
                <span className="hidden text-right font-mono text-sm tabular-nums text-muted sm:block">
                  {formatScore(entry.totalScore)}
                </span>
                <Link
                  href={`/run/${entry.runId}`}
                  className="hidden text-center font-mono text-sm tabular-nums text-muted sm:block"
                >
                  {entry.slotsCompleted}/{entry.totalSlots}
                </Link>
                <Link
                  href={`/run/${entry.runId}`}
                  className="hidden text-right font-mono text-xs text-muted sm:block"
                >
                  {formatDate(entry.endTime)}
                </Link>
                <span className="text-center">
                  <button
                    type="button"
                    onClick={() => onInspect(entry)}
                    title={`Inspect ${entry.streamerName}'s drafted wheel`}
                    aria-label={`Inspect ${entry.streamerName}'s drafted wheel`}
                    className="border border-gold/25 px-2 py-1 text-xs text-faint transition hover:border-gold/50 hover:text-gold"
                  >
                    ⊙
                  </button>
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** The drafted lineup behind one board entry: covers, order, difficulty, splits. */
function InspectWheelModal({
  entry,
  onClose,
}: {
  entry: LeaderboardEntry;
  onClose: () => void;
}) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${entry.streamerName}'s drafted wheel`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[85vh] w-full max-w-lg overflow-y-auto border border-gold/30 bg-surface"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-gold/20 px-5 py-4">
          <span className="font-medium text-ink">{entry.streamerName}</span>
          <span className="font-mono font-semibold tabular-nums text-gold">
            {formatScore(entry.totalScore)}
          </span>
          <span className="font-mono text-sm tabular-nums text-muted">
            {formatClock(entry.elapsedMs)}
          </span>
          <span className="text-sm text-faint">
            {entry.slotsCompleted}/{entry.totalSlots} cleared
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="ml-auto text-faint transition hover:text-ink"
          >
            ✕
          </button>
        </div>

        {entry.games.length === 0 ? (
          <p className="px-5 py-8 text-sm text-faint">
            No lineup details for this run.
          </p>
        ) : (
          <ol className="divide-y divide-white/5">
            {entry.games.map((slot) => (
              <li
                key={slot.position}
                className={`flex items-center gap-3 px-5 py-2.5 text-sm ${
                  slot.status === "Pending" ? "opacity-45" : ""
                }`}
              >
                <span className="w-5 shrink-0 font-mono text-xs text-faint">
                  {slot.position}
                </span>
                <span className="relative h-9 w-9 shrink-0 overflow-hidden bg-white/5">
                  {slot.thumb ? (
                    <Image
                      src={slot.thumb}
                      alt=""
                      fill
                      unoptimized
                      sizes="36px"
                      className="object-cover"
                    />
                  ) : (
                    <span className="flex h-full items-center justify-center font-mono text-[10px] text-faint">
                      {slot.title.slice(0, 1)}
                    </span>
                  )}
                  {slot.status === "Lost" && (
                    <span aria-hidden className="absolute inset-0 bg-red-950/50" />
                  )}
                </span>
                <span
                  className={`min-w-0 flex-1 truncate ${
                    slot.status === "Lost" ? "text-red-300/80" : "text-ink"
                  }`}
                >
                  {slot.title}
                </span>
                <span
                  className="shrink-0 font-mono text-xs tabular-nums text-muted"
                  title="Base difficulty"
                >
                  {slot.baseDifficulty}
                </span>
                <span className="w-20 shrink-0 text-right font-mono text-xs tabular-nums text-faint">
                  {slot.status === "Won" ? formatClock(slot.splitTimeMs) : ""}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

