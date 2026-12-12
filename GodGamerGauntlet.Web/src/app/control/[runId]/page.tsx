"use client";

import { Suspense, useEffect, useLayoutEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import ControlBoard from "@/components/ControlBoard";
import AttemptCodeMark from "@/components/AttemptCodeMark";
import { useAuth } from "@/lib/auth";
import { pinControlRun } from "@/lib/controlSession";
import { slotsForRunType, type OverlaySlot } from "@/lib/api";
import { useOverlayHotkeys } from "@/lib/useOverlayHotkeys";
import { useOverlayRun } from "@/lib/useOverlayRun";
import SpeedrunTimer, { formatSpeedrunTime } from "@/components/SpeedrunTimer";

export default function ControlDeckPage() {
  return (
    <Suspense fallback={null}>
      <ControlDeckView />
    </Suspense>
  );
}

function ControlDeckView() {
  const { runId } = useParams<{ runId: string }>();
  const dockParam = useSearchParams().get("dock") === "1";
  const [autoDock, setAutoDock] = useState(false);

  useLayoutEffect(() => {
    const mq = window.matchMedia("(max-width: 700px)");
    const update = () => {
      setAutoDock(/OBS/i.test(navigator.userAgent) || mq.matches);
    };
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  if (dockParam || autoDock) {
    return <ControlBoard runId={runId} variant="dock" />;
  }

  return <ControlStudio runId={runId} />;
}

function ControlStudio({ runId }: { runId: string }) {
  const { user, loading: authLoading } = useAuth();
  const {
    state,
    syncedAt,
    loadError,
    actionError,
    togglePlayPause,
    split,
    previousGame,
    resetGauntlet,
  } = useOverlayRun(runId);
  const isOwner = Boolean(state?.overlayKey);
  const { resetArmed, requestReset } = useOverlayHotkeys({
    enabled: isOwner,
    togglePlayPause,
    split,
    resetGauntlet,
    onKeyP: previousGame,
  });

  useEffect(() => {
    if (isOwner) pinControlRun(runId);
  }, [isOwner, runId]);

  if (loadError && !state) {
    return (
      <main className="site-content flex-1 px-5 py-8 sm:px-7">
        <p className="text-sm text-muted">Run not found.</p>
      </main>
    );
  }

  if (!state) {
    return (
      <main className="site-content flex-1 px-5 py-8 sm:px-7">
        <p className="text-sm text-faint">Connecting to the run…</p>
      </main>
    );
  }

  const games = state.games;
  const total = games.length || slotsForRunType(state.runType);
  const index = Math.min(state.currentSlotIndex, Math.max(total - 1, 0));
  const active = games[index];
  const running = state.timerStatus === "running";
  const finished = state.timerStatus === "finished" || state.runStatus !== "Active";
  const controlsLocked = !isOwner || finished;

  return (
    <main className="site-content flex-1 px-5 pb-10 pt-6 sm:px-7">
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-0">
          <p className="font-pixel text-[10px] leading-5 text-banner">MY RUN</p>
          <h1 className="home-lead mt-1">
            {active?.title ?? state.streamerName}
          </h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            <span>
              Game {Math.min(index + 1, total)} of {total}
            </span>
            <span className="text-faint">{statusLabel(state.runStatus, state.timerStatus)}</span>
            <AttemptCodeMark code={state.attemptCode} />
          </p>
        </div>
        <div className="text-right">
          <SpeedrunTimer
            elapsedMs={state.elapsedMs}
            timerStatus={state.timerStatus}
            syncedAt={syncedAt}
            tone="site"
            className="text-4xl"
          />
          <p className="mt-1 text-xs text-faint">
            {resetArmed ? "Press R again to reset" : state.timerStatus}
          </p>
        </div>
      </header>

      {!authLoading && !isOwner && (
        <p className="mt-4 text-sm text-muted">
          {user ? (
            "These controls belong to the runner. You can watch the lineup."
          ) : (
            <>
              <Link href="/login" className="text-banner hover:underline">
                Sign in
              </Link>{" "}
              as the runner to start the clock.
            </>
          )}
        </p>
      )}

      <div className="mt-6 grid items-start gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <article className="overflow-hidden border-2 border-ink/15 bg-white">
          <div className="relative aspect-[2/1] bg-[#f2f2f2]">
            {active?.thumb ? (
              <Image
                src={active.thumb}
                alt=""
                fill
                unoptimized
                sizes="256px"
                className="object-cover object-center"
              />
            ) : (
              <span className="flex h-full items-center justify-center text-sm text-faint">
                {active?.title ?? "No game"}
              </span>
            )}
            <span className="absolute left-2 top-2 bg-banner px-1.5 py-0.5 font-mono text-[10px] text-white">
              Now
            </span>
          </div>
          <p className="truncate border-t-2 border-ink/15 px-3 py-2 text-sm font-medium text-ink">
            {active?.title ?? "Waiting for the lineup"}
          </p>
        </article>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void togglePlayPause()}
            disabled={!isOwner || state.timerStatus === "finished"}
            className={`col-span-2 px-4 py-3 text-sm disabled:cursor-not-allowed disabled:opacity-40 ${
              running
                ? "border-2 border-ink/20 text-ink hover:border-ink"
                : "bg-banner text-white hover:bg-banner/90"
            }`}
          >
            {running ? "Pause" : "Play"}
            <KeyHint>Space</KeyHint>
          </button>
          <button
            type="button"
            onClick={() => void split()}
            disabled={controlsLocked || state.runStatus !== "Active"}
            className="col-span-2 border-2 border-ink/15 px-4 py-3 text-sm text-ink hover:border-ink disabled:cursor-not-allowed disabled:opacity-40"
          >
            Game beaten — next
            <KeyHint>Enter</KeyHint>
          </button>
          <button
            type="button"
            onClick={() => void previousGame()}
            disabled={!isOwner}
            className="border border-ink/15 px-4 py-2.5 text-sm text-muted hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
          >
            Undo
            <KeyHint>P</KeyHint>
          </button>
          <button
            type="button"
            onClick={requestReset}
            disabled={!isOwner}
            className={`px-4 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-40 ${
              resetArmed
                ? "border border-red-500 text-red-600"
                : "border border-ink/15 text-muted hover:text-ink"
            }`}
          >
            {resetArmed ? "Reset again" : "Reset"}
            <KeyHint>R R</KeyHint>
          </button>
        </div>
      </div>

      {actionError && (
        <p className="mt-3 text-sm text-red-600">{actionError}</p>
      )}

      <section className="mt-8" aria-labelledby="run-lineup">
        <h2 id="run-lineup" className="text-ink">
          The run
        </h2>
        <ol className="mt-3 grid grid-cols-5 gap-2 sm:grid-cols-10">
          {games.map((game, gameIndex) => (
            <LineupCard
              key={game.gameId}
              game={game}
              now={gameIndex === state.currentSlotIndex}
              runId={runId}
              isOwner={isOwner}
              segmentMs={segmentTime(games, gameIndex)}
            />
          ))}
        </ol>
      </section>

      <div className="mt-8 space-y-3 border-t border-ink/10 pt-4 text-sm">
        <Link href={`/run/${runId}`} className="text-muted hover:text-ink">
          Public run page
        </Link>
        <ObsSetup runId={runId} overlayKey={state.overlayKey} />
      </div>
    </main>
  );
}

function statusLabel(runStatus: string, timerStatus: string): string {
  if (runStatus === "Completed") return "Cleared";
  if (runStatus === "Failed") return "Did not finish";
  if (timerStatus === "running") return "Running";
  if (timerStatus === "paused") return "Paused";
  if (timerStatus === "finished") return "Finished";
  return "Ready";
}

function segmentTime(games: OverlaySlot[], index: number): number | null {
  const game = games[index];
  if (!game?.completed || game.splitTimeMs === null) return null;
  const previous = games.slice(0, index).reduce(
    (max, item) =>
      item.splitTimeMs !== null ? Math.max(max, item.splitTimeMs) : max,
    0,
  );
  return game.splitTimeMs > previous ? game.splitTimeMs - previous : null;
}

function LineupCard({
  game,
  now,
  runId,
  isOwner,
  segmentMs,
}: {
  game: OverlaySlot;
  now: boolean;
  runId: string;
  isOwner: boolean;
  segmentMs: number | null;
}) {
  return (
    <li
      className={`min-w-0 overflow-hidden border-2 bg-white ${
        now ? "border-banner" : "border-ink/15"
      } ${game.completed && !now ? "opacity-70" : ""}`}
    >
      <div className="relative aspect-[2/1] bg-[#f2f2f2]">
        {game.thumb ? (
          <Image
            src={game.thumb}
            alt=""
            fill
            unoptimized
            sizes="120px"
            className="object-cover object-center"
          />
        ) : null}
        <span
          className={`absolute left-1 top-1 px-1 font-mono text-[10px] tabular-nums leading-4 ${
            now ? "bg-banner text-white" : "bg-white/95 text-ink"
          }`}
        >
          {game.slotNumber}
        </span>
      </div>
      <p className="truncate border-t-2 border-ink/15 px-1.5 py-1 text-[12px] font-medium leading-tight text-ink">
        {game.title}
      </p>
      <p className="truncate px-1.5 pb-1.5 font-mono text-[10px] tabular-nums text-faint">
        {game.completed && game.splitTimeMs !== null
          ? formatSpeedrunTime(game.splitTimeMs)
          : now
            ? "Now"
            : "—"}
        {isOwner && segmentMs !== null && (
          <>
            {" · "}
            <Link
              href={`/records/${game.gameId}/submit?timeMs=${segmentMs}&sourceRunId=${runId}`}
              className="text-banner hover:underline"
            >
              Submit
            </Link>
          </>
        )}
      </p>
    </li>
  );
}

function KeyHint({ children }: { children: string }) {
  return (
    <span className="ml-2 font-mono text-[10px] text-faint">{children}</span>
  );
}

function ObsSetup({
  runId,
  overlayKey,
}: {
  runId: string;
  overlayKey: string | null;
}) {
  const [copied, setCopied] = useState<"overlay" | "dock" | null>(null);

  if (!overlayKey) return null;

  const copy = async (which: "overlay" | "dock") => {
    const origin = window.location.origin;
    const url =
      which === "overlay"
        ? `${origin}/overlay/${runId}?key=${overlayKey}`
        : `${origin}/control/${runId}?dock=1`;
    await navigator.clipboard.writeText(url);
    setCopied(which);
    window.setTimeout(() => setCopied(null), 2000);
  };

  return (
    <details className="text-sm text-muted">
      <summary className="w-fit cursor-pointer text-muted hover:text-ink">
        Stream setup
      </summary>
      <div className="mt-3 max-w-xl space-y-2">
        <p>
          For a clock and hotkeys while a game is fullscreen, use{" "}
          <Link href="/timer" className="text-banner hover:underline">
            GGG Timer
          </Link>{" "}
          with OBS Window Capture. A browser source is the fallback: width{" "}
          <span className="font-mono text-ink">840</span> × height{" "}
          <span className="font-mono text-ink">680</span>.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void copy("overlay")}
            className="border border-ink/15 px-3 py-1.5 text-ink hover:border-ink"
          >
            {copied === "overlay" ? "Copied" : "Copy overlay URL"}
          </button>
          <button
            type="button"
            onClick={() => void copy("dock")}
            className="border border-ink/15 px-3 py-1.5 hover:text-ink"
          >
            {copied === "dock" ? "Copied" : "Copy dock URL"}
          </button>
        </div>
      </div>
    </details>
  );
}
