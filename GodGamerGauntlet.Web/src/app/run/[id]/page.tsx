"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  getFeedPost,
  getPlacement,
  getRun,
  reportSlotMatch,
  RUN_TYPE_SLOTS,
  type FeedPost,
  type Run,
  type RunPlacement,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { pinControlRun } from "@/lib/controlSession";
import { seedDraftLineup } from "@/lib/draftLineup";
import { StreamLinkList } from "@/components/StreamLinks";
import {
  CommentThread,
  ReactionBar,
  VoteColumn,
} from "@/components/RunSocial";
import { RunTypeBadge } from "@/components/RunTypeBadge";
import AttemptCodeMark from "@/components/AttemptCodeMark";
import SpeedrunTimer, { formatSpeedrunTime } from "@/components/SpeedrunTimer";
import MomentChips from "@/components/MomentChips";
import { useOverlayRun } from "@/lib/useOverlayRun";

function formatWhen(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatScore(value: number): string {
  return value.toLocaleString("en-US", {
    maximumFractionDigits: 0,
  });
}

function formatDelta(pts: number): string {
  const abs = Math.abs(pts).toLocaleString("en-US", {
    maximumFractionDigits: 0,
  });
  if (pts === 0) return "tied with 1st";
  return pts < 0 ? `−${abs} vs 1st` : `+${abs} vs 1st`;
}

function formatDuration(startIso: string, endIso: string | null): string | null {
  if (!endIso) return null;
  const ms = new Date(endIso).getTime() - new Date(startIso).getTime();
  if (ms < 0) return null;
  const totalMinutes = Math.floor(ms / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0 && minutes === 0) return "under a minute";
  if (hours === 0) return `${minutes}m`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}

export default function LiveRunTrackerPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const [restartArmed, setRestartArmed] = useState(false);

  const [run, setRun] = useState<Run | null>(null);
  const [post, setPost] = useState<FeedPost | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [placement, setPlacement] = useState<RunPlacement | null>(null);

  useEffect(() => {
    let cancelled = false;

    getRun(id)
      .then(async (fetchedRun) => {
        if (cancelled) return;
        setRun(fetchedRun);
        try {
          const feedPost = await getFeedPost(fetchedRun.id);
          if (!cancelled) setPost(feedPost);
        } catch {
          if (!cancelled) setPost(null);
        }
        if (fetchedRun.status !== "Active") {
          try {
            const place = await getPlacement(fetchedRun.id);
            if (!cancelled) setPlacement(place);
          } catch {
            if (!cancelled) setPlacement(null);
          }
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setLoadError(
          error instanceof Error && error.message.trim().length > 0
            ? error.message
            : "Run not found.",
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  const orderedSlots = useMemo(
    () => (run ? [...run.slots].sort((a, b) => a.position - b.position) : []),
    [run],
  );

  const earnedScore = useMemo(
    () =>
      orderedSlots
        .filter((s) => s.status === "Won")
        .reduce((sum, s) => sum + s.baseDifficulty, 0),
    [orderedSlots],
  );

  const wonCount = orderedSlots.filter((s) => s.status === "Won").length;

  // The active slot is the first Pending one — but only while the run is Active.
  const activePosition =
    run?.status === "Active"
      ? (orderedSlots.find((s) => s.status === "Pending")?.position ?? null)
      : null;

  const overlay = useOverlayRun(run?.status === "Active" ? id : "");
  useEffect(() => {
    if (run?.status === "Active" && user?.id === run.userId) {
      pinControlRun(run.id);
    }
  }, [run?.status, run?.id, run?.userId, user?.id]);
  const overlayBySlot = useMemo(() => {
    const map = new Map<
      number,
      { completed: boolean; splitTimeMs: number | null; status?: string }
    >();
    for (const game of overlay.state?.games ?? []) {
      map.set(game.slotNumber, {
        completed: game.completed,
        splitTimeMs: game.splitTimeMs,
        status: game.status,
      });
    }
    return map;
  }, [overlay.state]);
  // Splits are the cumulative gauntlet clock; a slot's own speedrun time is
  // the gap to the previous recorded split. Feeds the records-submit prefill.
  const segmentBySlot = useMemo(() => {
    const segments = new Map<number, number>();
    let previous = 0;
    for (const slot of orderedSlots) {
      const split =
        overlayBySlot.get(slot.position)?.splitTimeMs ?? slot.splitTimeMs;
      if (split == null) continue;
      if (split > previous) segments.set(slot.position, split - previous);
      previous = Math.max(previous, split);
    }
    return segments;
  }, [orderedSlots, overlayBySlot]);
  const liveActivePosition =
    overlay.state && run?.status === "Active"
      ? overlay.state.currentSlotIndex + 1
      : activePosition;

  useEffect(() => {
    if (!restartArmed) return;
    const timer = window.setTimeout(() => setRestartArmed(false), 1500);
    return () => window.clearTimeout(timer);
  }, [restartArmed]);

  function changeGames() {
    seedDraftLineup(orderedSlots.map((slot) => slot.gameId));
    router.push("/draft");
  }

  function onRestart() {
    if (!restartArmed) {
      setRestartArmed(true);
      return;
    }
    setRestartArmed(false);
    void overlay.resetGauntlet();
  }

  async function report(position: number, result: "Won" | "Lost") {
    if (!run || reporting) return;
    setReporting(true);
    setReportError(null);
    try {
      const updated = await reportSlotMatch(run.id, position, result);
      setRun(updated);
    } catch (error: unknown) {
      setReportError(
        error instanceof Error ? error.message : "Failed to report match.",
      );
    } finally {
      setReporting(false);
    }
  }

  if (loading) {
    return (
      <main className="site-content flex-1 px-6 py-10">
        <div className="h-24 animate-pulse border-b border-white/12" />
        <div className="mt-6 space-y-0">
          {Array.from({ length: RUN_TYPE_SLOTS.Standard }).map((_, i) => (
            <div key={i} className="h-16 animate-pulse border-b border-white/8" />
          ))}
        </div>
      </main>
    );
  }

  if (loadError || !run) {
    return (
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center gap-6 px-6 py-16 text-center">
        <h1 className="text-2xl font-semibold">
          Run not found
        </h1>
        <p className="text-sm text-faint">{loadError}</p>
        <Link
          href="/speedruns"
          className="border border-white/20 px-4 py-2 text-sm text-ink transition hover:bg-white/5"
        >
          Back to speedruns
        </Link>
      </main>
    );
  }

  const isOver = run.status === "Failed" || run.status === "Completed";
  // Only the streamer who owns the run can report results.
  const isOwner = user?.id === run.userId;
  const duration = formatDuration(run.startTime, run.endTime);
  const streamerName = run.streamerName;
  const liveClock =
    !isOver && overlay.state && overlay.syncedAt > 0
      ? {
          elapsedMs: overlay.state.elapsedMs,
          timerStatus: overlay.state.timerStatus,
          syncedAt: overlay.syncedAt,
        }
      : null;
  const runElapsedMs = liveClock
    ? liveClock.elapsedMs
    : run.elapsedMs > 0
      ? run.elapsedMs
      : (orderedSlots
          .map((s) => overlayBySlot.get(s.position)?.splitTimeMs ?? s.splitTimeMs)
          .filter((t): t is number => t != null && t > 0)
          .sort((a, b) => b - a)[0] ?? null);

  async function copyLink() {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${streamerName}'s Gauntlet`,
          url,
        });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      try {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      } catch {
        // ignore cancelled share sheets
      }
    }
  }

  const currentSlot = orderedSlots.find((slot) => slot.position === liveActivePosition);

  return (
    <main className="site-content flex-1 px-5 pb-10 pt-6 sm:px-7">
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-0">
          <p className="font-pixel text-[10px] leading-5 text-banner">
            {isOver ? "FINISHED RUN" : "LIVE RUN"}
          </p>
          <h1 className="home-lead mt-1">
            <Link
              href={`/u/${encodeURIComponent(run.streamerName)}`}
              className="hover:text-banner"
            >
              {run.streamerName}
            </Link>
          </h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            <span>
              {wonCount} of {run.totalSlots} cleared
            </span>
            <span className={run.status === "Failed" ? "text-red-600" : "text-faint"}>
              {run.status === "Completed"
                ? "Cleared"
                : run.status === "Failed"
                  ? "Did not finish"
                  : "Live"}
            </span>
            <RunTypeBadge runType={run.runType} />
            <AttemptCodeMark code={overlay.state?.attemptCode ?? run.attemptCode} />
          </p>
          <p className="mt-1 text-sm text-faint">
            Started {formatWhen(run.startTime)}
            {run.endTime ? ` · Finished ${formatWhen(run.endTime)}` : ""}
            {duration ? ` · ${duration}` : ""}
          </p>
          <StreamLinkList links={run.streamLinks} live={!isOver} />
          {isOver && placement && run.status === "Completed" && run.runType === "Standard" && (
            <p className="mt-2 text-sm text-muted">
              #{placement.wouldBeRank} of {placement.boardSize} on the{" "}
              {placement.runType} list
            </p>
          )}
          {isOver && placement && run.status === "Completed" && run.runType !== "Standard" && (
            <p className="mt-2 text-sm text-muted">
              {placement.isPersonalBest ? (
                <>
                  #{placement.boardRank} of {placement.boardSize} on{" "}
                  {placement.runType}
                  {placement.boardRank !== 1 && placement.leaderScore > 0
                    ? ` · ${formatDelta(earnedScore - placement.leaderScore)}`
                    : null}
                </>
              ) : (
                <>
                  This run would be #{placement.wouldBeRank}
                  {placement.personalBestScore != null ? (
                    <>
                      {" "}
                      · PB still {formatScore(placement.personalBestScore)}
                      {placement.personalBestRank != null
                        ? ` (#${placement.personalBestRank})`
                        : ""}
                    </>
                  ) : null}
                </>
              )}
            </p>
          )}
          {isOver && run.runType !== "Standard" && placement?.nextRank != null && (placement.pointsToNext ?? 0) > 0 && (
            <p className="mt-1 text-sm text-faint">
              {formatScore(placement.pointsToNext ?? 0)} behind #{placement.nextRank}
              {placement.nextUsername ? ` · ${placement.nextUsername}` : ""}
              {run.status === "Completed" && !placement.isPersonalBest
                ? " if this were the PB"
                : ""}
            </p>
          )}
          {isOver && placement?.boardRank === 1 && (
            <p className="mt-1 text-sm text-gold">You hold 1st</p>
          )}
          {isOver && run.status === "Failed" && run.runType === "Standard" && wonCount > 0 && placement && (
            <p className="mt-1 text-sm text-faint">
              #{placement.wouldBeRank} of {placement.boardSize} on the {wonCount}-game list.
            </p>
          )}
          {isOver && run.status === "Failed" && run.runType !== "Standard" && (
            <p className="mt-1 text-sm text-faint">Clear the lineup to place.</p>
          )}
        </div>
        <div className="text-right">
          {liveClock ? (
            <SpeedrunTimer
              elapsedMs={liveClock.elapsedMs}
              timerStatus={liveClock.timerStatus}
              syncedAt={liveClock.syncedAt}
              tone="site"
              className="text-4xl"
            />
          ) : runElapsedMs !== null ? (
            <p className="font-mono text-4xl font-medium tabular-nums text-gold">
              {formatSpeedrunTime(runElapsedMs)}
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            {isOwner && (
              <button
                type="button"
                onClick={changeGames}
                className="border border-ink/15 px-3 py-1.5 text-sm text-ink hover:bg-ink/5"
              >
                Change games
              </button>
            )}
            {isOwner && !isOver && (
              <button
                type="button"
                onClick={onRestart}
                className="border border-ink/15 px-3 py-1.5 text-sm text-ink hover:bg-ink/5"
              >
                {restartArmed ? "Restart again" : "Restart"}
              </button>
            )}
            <button
              type="button"
              onClick={copyLink}
              className="border border-ink/15 px-3 py-1.5 text-sm text-muted hover:text-ink"
            >
              {copied ? "Copied" : "Share"}
            </button>
            {isOwner && (
              <Link
                href={`/control/${run.id}`}
                className="bg-banner px-3 py-1.5 text-sm text-white hover:bg-banner/90"
              >
                Open controls
              </Link>
            )}
          </div>
          {overlay.actionError && (
            <p className="mt-2 text-sm text-red-600">{overlay.actionError}</p>
          )}
        </div>
      </header>

      {currentSlot && !isOver && (
        <article className="mt-6 max-w-xs overflow-hidden border-2 border-banner bg-white">
          <div className="relative aspect-[2/1] bg-[#f2f2f2]">
            {currentSlot.thumb ? (
              <Image
                src={currentSlot.thumb}
                alt=""
                fill
                unoptimized
                sizes="320px"
                className="object-cover object-center"
              />
            ) : null}
            <span className="absolute left-2 top-2 bg-banner px-1.5 py-0.5 font-mono text-[10px] text-white">
              Now
            </span>
          </div>
          <p className="truncate border-t-2 border-ink/15 px-3 py-2 text-sm font-medium text-ink">
            {currentSlot.title}
          </p>
        </article>
      )}

      {isOwner && !isOver && liveActivePosition !== null && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => report(liveActivePosition, "Won")}
            disabled={reporting}
            className="bg-banner px-4 py-2 text-sm text-white hover:bg-banner/90 disabled:opacity-50"
          >
            {reporting ? "Saving…" : "Record a win"}
          </button>
          <button
            type="button"
            onClick={() => report(liveActivePosition, "Lost")}
            disabled={reporting}
            className="border border-ink/15 px-4 py-2 text-sm text-muted hover:text-red-600 disabled:opacity-50"
          >
            {reporting ? "Saving…" : "Record a loss"}
          </button>
        </div>
      )}

      {isOver && placement && (
        <section className="mt-6 border border-ink/15 bg-white px-5 py-6 text-center">
          <p className="text-sm uppercase tracking-[0.18em] text-gold">
            Recap
          </p>
          <h2 className="mt-2 text-2xl font-semibold text-ink">
            {placement.recapTitle}
          </h2>
          {post && (
            <div className="mt-3 flex justify-center">
              <MomentChips moments={post.moments} />
            </div>
          )}
        </section>
      )}

      {reportError && (
        <p className="mb-6 text-sm text-red-400/90">{reportError}</p>
      )}

      <section className="mt-8" aria-labelledby="public-lineup">
        <h2 id="public-lineup" className="text-ink">
          The run
        </h2>
        <ol className="mt-3 grid grid-cols-5 gap-2 sm:grid-cols-10">
          {orderedSlots.map((slot) => {
            const overlaySlot = overlayBySlot.get(slot.position);
            const status = overlaySlot?.completed
              ? "Won"
              : overlaySlot?.status === "Lost"
                ? "Lost"
                : slot.status;
            const splitTimeMs = overlaySlot?.splitTimeMs ?? slot.splitTimeMs;
            const isActive = slot.position === liveActivePosition;
            const segmentMs = segmentBySlot.get(slot.position);
            return (
              <li
                key={slot.id}
                className={`min-w-0 overflow-hidden border-2 bg-white ${
                  status === "Lost"
                    ? "border-red-500"
                    : isActive
                      ? "border-banner"
                      : "border-ink/15"
                } ${status === "Pending" && !isActive ? "opacity-70" : ""}`}
              >
                <div className="relative aspect-[2/1] bg-[#f2f2f2]">
                  {slot.thumb ? (
                    <Image
                      src={slot.thumb}
                      alt=""
                      fill
                      unoptimized
                      sizes="120px"
                      className="object-cover object-center"
                    />
                  ) : null}
                  <span
                    className={`absolute left-1 top-1 px-1 font-mono text-[10px] tabular-nums leading-4 ${
                      isActive ? "bg-banner text-white" : "bg-white/95 text-ink"
                    }`}
                  >
                    {slot.position}
                  </span>
                </div>
                <p className="truncate border-t-2 border-ink/15 px-1.5 py-1 text-[12px] font-medium leading-tight text-ink">
                  {slot.title}
                </p>
                <p className="truncate px-1.5 pb-1.5 font-mono text-[10px] tabular-nums text-faint">
                  {status === "Lost"
                    ? "Ended"
                    : splitTimeMs != null
                      ? formatSpeedrunTime(splitTimeMs)
                      : isActive
                        ? "Now"
                        : "—"}
                  {isOwner && status === "Won" && segmentMs != null && (
                    <>
                      {" · "}
                      <Link
                        href={`/records/${slot.gameId}/submit?timeMs=${segmentMs}&sourceRunId=${id}`}
                        className="text-banner hover:underline"
                      >
                        Submit
                      </Link>
                    </>
                  )}
                </p>
              </li>
            );
          })}
        </ol>
      </section>

      {post && (
        <section className="mt-10 flex gap-5 border-t border-gold/20 pt-6">
          {isOver && (
            <VoteColumn
              post={post}
              signedIn={!!user}
              compact
              onPatch={(patch) => setPost((current) => (current ? { ...current, ...patch } : current))}
            />
          )}
          <div className="min-w-0 flex-1">
            <ReactionBar
              post={post}
              currentUserId={user?.id ?? null}
              compact
              onPatch={(patch) =>
                setPost((current) => (current ? { ...current, ...patch } : current))
              }
            />
            {isOver && (
              <CommentThread
                runId={run.id}
                currentUserId={user?.id ?? null}
                onCountChange={(count) =>
                  setPost((current) =>
                    current ? { ...current, commentCount: count } : current,
                  )
                }
              />
            )}
          </div>
        </section>
      )}

      {isOver && (
        <div className="mt-10 flex flex-wrap gap-3 border-t border-ink/10 pt-6">
          <button
            type="button"
            onClick={changeGames}
            className="bg-banner px-4 py-2.5 text-sm text-white hover:bg-banner/90"
          >
            Start a new run
          </button>
          <Link
            href="/leaderboard"
            className="border border-ink/15 px-4 py-2.5 text-sm text-muted hover:text-ink"
          >
            Boards
          </Link>
        </div>
      )}
    </main>
  );
}
