"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { slotsForRunType } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { pinControlRun } from "@/lib/controlSession";
import { useOverlayRun } from "@/lib/useOverlayRun";
import { useOverlayHotkeys } from "@/lib/useOverlayHotkeys";
import SpeedrunTimer, { formatSpeedrunTime } from "@/components/SpeedrunTimer";
import AttemptCodeMark from "@/components/AttemptCodeMark";

export type ControlBoardVariant = "dock" | "panel";

interface ControlBoardProps {
  runId: string;
  variant: ControlBoardVariant;
  /** Global = whole window (OBS dock / control room). Local = only this panel. */
  hotkeys?: false | "global" | "local";
  showSetup?: boolean;
}

export default function ControlBoard({
  runId,
  variant,
  hotkeys = "global",
  showSetup = variant === "dock",
}: ControlBoardProps) {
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

  const rootRef = useRef<HTMLDivElement>(null);
  const isOwner = Boolean(state?.overlayKey);
  const dock = variant === "dock";

  const { resetArmed, requestReset } = useOverlayHotkeys({
    enabled: hotkeys !== false && isOwner,
    togglePlayPause,
    split,
    resetGauntlet,
    onKeyP: previousGame,
    limitTo: hotkeys === "local" ? rootRef : undefined,
  });

  useEffect(() => {
    if (isOwner) pinControlRun(runId);
  }, [isOwner, runId]);

  useEffect(() => {
    if (variant === "panel") return;
    rootRef.current?.focus();
  }, [variant, state]);

  if (loadError && !state) {
    return (
      <div className="grid flex-1 place-items-center px-4 text-center text-sm text-muted">
        Run not found.
      </div>
    );
  }

  if (!state) {
    return (
      <div className="grid flex-1 place-items-center px-4 text-center text-sm text-faint">
        Connecting to the run…
      </div>
    );
  }

  const games = state.games;
  const active = games[state.currentSlotIndex];
  const upcoming = games.slice(
    state.currentSlotIndex + 1,
    state.currentSlotIndex + 3,
  );
  const beaten = games.filter((g) => g.completed);
  const running = state.timerStatus === "running";
  const totalSlots = games.length || slotsForRunType(state.runType);
  const slotLabel = `${Math.min(state.currentSlotIndex + 1, totalSlots)}/${totalSlots}`;

  const copyUrl = async (which: "overlay" | "dock") => {
    const origin = window.location.origin;
    const url =
      which === "overlay"
        ? `${origin}/overlay/${state.runId}?key=${state.overlayKey}`
        : `${origin}/control/${state.runId}?dock=1`;
    await navigator.clipboard.writeText(url);
  };

  const body = (
    <>
      <div className="flex shrink-0 items-end justify-between gap-3">
        <SpeedrunTimer
          elapsedMs={state.elapsedMs}
          timerStatus={state.timerStatus}
          syncedAt={syncedAt}
          tone="site"
          className={dock ? "text-4xl" : "text-3xl"}
        />
        <div className="min-w-0 text-right">
          <p className="font-pixel text-[8px] leading-4 text-banner">
            {state.runStatus === "Completed"
              ? "CLEARED"
              : state.runStatus === "Failed"
                ? "ENDED"
                : "LIVE"}
          </p>
          <p className="text-xs text-muted">Game {slotLabel.replace("/", " of ")}</p>
          <p className="text-xs text-faint">
            {resetArmed ? "Press R again to reset" : clockStatus(state.timerStatus)}
          </p>
          <AttemptCodeMark code={state.attemptCode} />
        </div>
      </div>

      {!authLoading && !isOwner && (
        <p className="shrink-0 text-center text-xs text-muted">
          {user ? (
            "These controls belong to the runner."
          ) : (
            <>
              <Link href="/login" className="text-banner hover:underline">
                Sign in
              </Link>{" "}
              as the runner to use the controls.
            </>
          )}
        </p>
      )}

      <div className="grid shrink-0 grid-cols-2 gap-2">
        <button
          type="button"
          onClick={togglePlayPause}
          disabled={!isOwner || state.timerStatus === "finished"}
          className={`col-span-2 px-3 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-40 ${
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
          onClick={split}
          disabled={!isOwner || state.runStatus !== "Active"}
          className="col-span-2 border-2 border-ink/15 px-3 py-2.5 text-sm text-ink hover:border-ink disabled:cursor-not-allowed disabled:opacity-40"
        >
          Game beaten — next
          <KeyHint>Enter</KeyHint>
        </button>

        <button
          type="button"
          onClick={previousGame}
          disabled={!isOwner}
          className="border border-ink/15 px-3 py-2 text-sm text-muted hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
        >
          Undo
          <KeyHint>P</KeyHint>
        </button>

        <button
          type="button"
          onClick={requestReset}
          disabled={!isOwner}
          className={`px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-40 ${
            resetArmed
              ? "border border-red-500 text-red-600"
              : "border border-ink/15 text-muted hover:text-ink"
          }`}
        >
          {resetArmed ? "Reset again" : "Reset"}
          <KeyHint>R R</KeyHint>
        </button>
      </div>

      {actionError && (
        <p className="shrink-0 text-center text-xs text-accent-death">
          {actionError}
        </p>
      )}

      <section
        className={`flex min-h-0 flex-col gap-2 ${dock ? "flex-1 overflow-y-auto" : ""}`}
      >
        {active && (
          <GameRow
            game={active}
            label={
              active.status === "Lost" || state.runStatus === "Failed"
                ? "Ended"
                : "Now"
            }
            highlight
            dead={active.status === "Lost" || state.runStatus === "Failed"}
          />
        )}
        {upcoming.map((game, index) => (
          <GameRow
            key={game.gameId}
            game={game}
            label={index === 0 ? "Next" : "Then"}
          />
        ))}
        {beaten.length > 0 && (
          <table className="mt-3 w-full border-collapse text-[12px]">
            <caption className="sr-only">Splits</caption>
            <tbody>
              {beaten.map((game, i) => {
                // Splits are cumulative; the slot's own time is the gap to
                // the previous recorded split.
                const previousSplit = beaten
                  .slice(0, i)
                  .reduce(
                    (max, g) =>
                      g.splitTimeMs !== null ? Math.max(max, g.splitTimeMs) : max,
                    0,
                  );
                const segmentMs =
                  game.splitTimeMs !== null && game.splitTimeMs > previousSplit
                    ? game.splitTimeMs - previousSplit
                    : null;
                return (
                  <tr
                    key={game.gameId}
                    className="border-t border-ink/10 text-muted first:border-t-0"
                  >
                    <td className="w-6 py-1 pr-2 font-mono tabular-nums text-faint">
                      {i + 1}
                    </td>
                    <td className="max-w-0 truncate py-1 pr-3 text-ink">
                      {game.title}
                    </td>
                    <td className="py-1 text-right font-mono tabular-nums">
                      {game.splitTimeMs !== null
                        ? formatSpeedrunTime(game.splitTimeMs)
                        : "—"}
                    </td>
                    {isOwner && (
                      <td className="w-14 py-1 pl-2 text-right">
                        {segmentMs !== null && (
                          <Link
                            href={`/records/${game.gameId}/submit?timeMs=${segmentMs}&sourceRunId=${runId}`}
                            title="Add this split as a Gauntlet time"
                            className="text-banner hover:underline"
                          >
                            Submit
                          </Link>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {showSetup && isOwner && (
        <details className="shrink-0 border-t border-ink/10 pt-2 text-xs text-muted">
          <summary className="w-fit cursor-pointer text-muted hover:text-ink">
            Stream setup
          </summary>
          <p className="mt-2">
            Prefer{" "}
            <Link href="/timer" className="text-banner hover:underline">
              GGG Timer
            </Link>{" "}
            with OBS Window Capture. A browser source is the fallback.
          </p>
          <ol className="mt-2 list-decimal space-y-1.5 pl-4">
            <li>
              Stream overlay: Sources → Browser. Width{" "}
              <span className="font-mono text-ink">840</span> × Height{" "}
              <span className="font-mono text-ink">680</span>, then Transform →
              Reset Transform.
            </li>
            <li>
              OBS buttons: Docks → Custom Browser Docks, paste the dock URL
              (it includes <span className="font-mono">?dock=1</span>).
            </li>
          </ol>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => void copyUrl("overlay")}
              className="flex-1 border border-ink/15 py-1.5 text-[11px] text-ink hover:bg-ink/5"
            >
              Copy overlay URL
            </button>
            <button
              type="button"
              onClick={() => void copyUrl("dock")}
              className="flex-1 border border-ink/15 py-1.5 text-[11px] text-muted hover:text-ink"
            >
              Copy dock URL
            </button>
          </div>
        </details>
      )}
    </>
  );

  if (dock) {
    return (
      <div
        ref={rootRef}
        role="main"
        tabIndex={-1}
        onPointerDown={() => {
          window.focus();
          rootRef.current?.focus();
        }}
        className="obs-control-root flex h-full min-h-0 flex-1 flex-col gap-3 overflow-hidden bg-white px-4 py-3 text-muted outline-none"
      >
        {body}
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      onPointerDown={() => rootRef.current?.focus()}
      className="flex flex-col gap-3 outline-none"
    >
      {body}
    </div>
  );
}

function clockStatus(status: string): string {
  if (status === "running") return "Running";
  if (status === "paused") return "Paused";
  if (status === "finished") return "Finished";
  return "Ready";
}

function KeyHint({ children }: { children: string }) {
  return (
    <span className="ml-2 font-mono text-[10px] text-faint">{children}</span>
  );
}

function GameRow({
  game,
  label,
  highlight = false,
  dead = false,
}: {
  game: {
    title: string;
    thumb: string | null;
    slotNumber: number;
    baseDifficulty: number;
  };
  label: string;
  highlight?: boolean;
  dead?: boolean;
}) {
  if (highlight) {
    return (
      <article
        className={`overflow-hidden border-2 bg-white ${
          dead ? "border-red-500" : "border-banner"
        }`}
      >
        <div className="relative aspect-[2/1] bg-[#f2f2f2]">
          {game.thumb ? (
            <Image
              src={game.thumb}
              alt=""
              fill
              unoptimized
              sizes="280px"
              className="object-cover object-center"
            />
          ) : null}
          <span className="absolute left-1.5 top-1.5 bg-banner px-1.5 py-0.5 font-mono text-[10px] text-white">
            {label}
          </span>
        </div>
        <p className="truncate border-t-2 border-ink/15 px-2 py-1.5 text-sm font-medium text-ink">
          {game.title}
        </p>
      </article>
    );
  }

  return (
    <div className="flex items-center gap-2 py-1">
      <span className={`w-9 shrink-0 text-[11px] ${dead ? "text-red-600" : "text-faint"}`}>
        {label}
      </span>
      <div className="relative h-8 w-16 shrink-0 overflow-hidden border border-ink/15 bg-[#f2f2f2]">
        {game.thumb ? (
          <Image
            src={game.thumb}
            alt=""
            fill
            unoptimized
            sizes="64px"
            className="object-cover object-center"
          />
        ) : null}
      </div>
      <p className={`min-w-0 flex-1 truncate text-sm ${dead ? "text-red-600" : "text-ink"}`}>
        {game.title}
      </p>
    </div>
  );
}
