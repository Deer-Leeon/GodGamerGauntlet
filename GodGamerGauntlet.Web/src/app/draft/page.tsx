"use client";

import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  GAUNTLET_LENGTH,
  getGames,
  initializeRun,
  type Game,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { pinControlRun, usePinnedControlRunId } from "@/lib/controlSession";
import { ROSTER_BANDS } from "@/components/RosterGrid";
import {
  clearDraftLineup,
  loadDraftLineup,
  restoreDraftSlots,
  saveDraftLineup,
} from "@/lib/draftLineup";

function Cover({ game }: { game: Game }) {
  const [broken, setBroken] = useState(false);
  if (!game.thumb || broken) {
    return (
      <span
        aria-hidden
        className="absolute inset-0 flex items-center justify-center bg-[#f2f2f2] font-pixel text-[8px] leading-3 text-muted"
      >
        {game.title.charAt(0)}
      </span>
    );
  }
  return (
    <Image
      src={game.thumb}
      alt=""
      fill
      unoptimized
      sizes="(min-width: 1024px) 12vw, 30vw"
      onError={() => setBroken(true)}
      className="object-cover object-center"
    />
  );
}

type DragPayload =
  | { kind: "game"; id: string }
  | { kind: "slot"; index: number };

function placeGame(
  slots: (Game | null)[],
  game: Game,
  index: number,
): (Game | null)[] {
  if (index < 0 || index >= slots.length) return slots;
  const next = slots.slice();
  const from = next.findIndex((slot) => slot?.id === game.id);
  if (from === index) return slots;
  if (from !== -1) {
    [next[from], next[index]] = [next[index], next[from]];
    return next;
  }
  if (next[index] == null) {
    next[index] = game;
    return next;
  }
  let empty = -1;
  for (let i = index + 1; i < next.length; i += 1) {
    if (next[i] == null) {
      empty = i;
      break;
    }
  }
  if (empty === -1) {
    for (let i = index - 1; i >= 0; i -= 1) {
      if (next[i] == null) {
        empty = i;
        break;
      }
    }
  }
  if (empty === -1) return slots;
  if (empty > index) {
    for (let i = empty; i > index; i -= 1) next[i] = next[i - 1];
  } else {
    for (let i = empty; i < index; i += 1) next[i] = next[i + 1];
  }
  next[index] = game;
  return next;
}

function readDrag(raw: string): DragPayload | null {
  if (raw.startsWith("game:")) return { kind: "game", id: raw.slice(5) };
  if (raw.startsWith("slot:")) {
    const index = Number(raw.slice(5));
    return Number.isInteger(index) ? { kind: "slot", index } : null;
  }
  return null;
}

export default function DraftRoomPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const liveRunId = usePinnedControlRunId();
  const [liveReady, setLiveReady] = useState(false);
  useEffect(() => setLiveReady(true), []);
  const [games, setGames] = useState<Game[]>([]);
  const slotCount = GAUNTLET_LENGTH;
  const [slots, setSlots] = useState<(Game | null)[]>(() =>
    Array(GAUNTLET_LENGTH).fill(null),
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [launching, setLaunching] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const dragRef = useRef<DragPayload | null>(null);
  const didDrag = useRef(false);
  const [query, setQuery] = useState("");
  const [lineupReady, setLineupReady] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;

    getGames()
      .then((fetchedGames) => {
        if (cancelled) return;
        setGames(fetchedGames);
        const saved = loadDraftLineup();
        if (saved) setSlots(restoreDraftSlots(fetchedGames, saved));
        setLineupReady(true);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setLoadError(
          error instanceof Error ? error.message : "Failed to reach the API.",
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!lineupReady) return;
    saveDraftLineup(slots);
  }, [lineupReady, slots]);

  const slotByGameId = useMemo(() => {
    const map = new Map<string, number>();
    slots.forEach((game, index) => {
      if (game) map.set(game.id, index + 1);
    });
    return map;
  }, [slots]);

  const filledCount = slotByGameId.size;
  const boardFull = filledCount === slotCount;

  useEffect(() => {
    function onKeyDown(event: globalThis.KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typingInField =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;

      if (
        (event.key === "/" ||
          (event.key === "k" && (event.metaKey || event.ctrlKey))) &&
        !typingInField
      ) {
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
      if (event.key === "Escape" && document.activeElement === searchRef.current) {
        searchRef.current?.blur();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const visibleGames = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return games;
    return games.filter((game) => game.title.toLowerCase().includes(needle));
  }, [games, query]);

  const bands = useMemo(
    () =>
      ROSTER_BANDS.map((band) => ({
        ...band,
        games: visibleGames.filter(
          (game) => (game.listBand ?? "catalog") === band.id,
        ),
      })).filter((band) => band.games.length > 0),
    [visibleGames],
  );

  function addGame(game: Game) {
    setSlots((current) => {
      if (current.some((slot) => slot?.id === game.id)) return current;
      const firstEmpty = current.indexOf(null);
      if (firstEmpty === -1) return current;
      const next = [...current];
      next[firstEmpty] = game;
      return next;
    });
  }

  function removeSlot(index: number) {
    setSlots((current) => {
      const next = [...current];
      next[index] = null;
      return next;
    });
  }

  async function launchGauntlet() {
    if (!boardFull || !user) return;
    setLaunching(true);
    setLaunchError(null);
    try {
      const gameIds = slots.map((game) => game!.id);
      const run = await initializeRun(gameIds);
      clearDraftLineup();
      pinControlRun(run.id);
      router.push(`/run/${run.id}`);
    } catch (error: unknown) {
      setLaunchError(
        error instanceof Error ? error.message : "Failed to initialize run.",
      );
    } finally {
      setLaunching(false);
    }
  }

  function endDrag() {
    dragRef.current = null;
    setOverIndex(null);
    window.setTimeout(() => {
      didDrag.current = false;
    }, 0);
  }

  function beginDrag(event: DragEvent, payload: DragPayload) {
    const target = event.target as HTMLElement;
    if (target.closest("button, a")) {
      event.preventDefault();
      return;
    }
    didDrag.current = true;
    dragRef.current = payload;
    const token =
      payload.kind === "game" ? `game:${payload.id}` : `slot:${payload.index}`;
    event.dataTransfer.setData("text/plain", token);
    event.dataTransfer.effectAllowed = payload.kind === "game" ? "copy" : "move";
  }

  function dropOn(index: number) {
    const payload = dragRef.current;
    dragRef.current = null;
    setOverIndex(null);
    if (!payload) return;
    if (payload.kind === "slot") {
      setSlots((current) => {
        if (
          payload.index < 0 ||
          payload.index >= current.length ||
          index < 0 ||
          index >= current.length ||
          payload.index === index
        ) {
          return current;
        }
        const next = current.slice();
        [next[payload.index], next[index]] = [next[index], next[payload.index]];
        return next;
      });
      return;
    }
    const game = games.find((item) => item.id === payload.id);
    if (!game) return;
    setSlots((current) => placeGame(current, game, index));
  }

  function pickGame(game: Game) {
    if (didDrag.current) {
      didDrag.current = false;
      return;
    }
    if (slotByGameId.has(game.id) || boardFull) return;
    addGame(game);
  }

  function onTileKey(event: KeyboardEvent, game: Game) {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    pickGame(game);
  }

  const startLabel = launching
    ? "Starting…"
    : boardFull
      ? user
        ? "Start timer"
        : "Sign in to start"
      : `Drop ${slotCount - filledCount} more`;

  return (
    <main className="site-content flex-1 px-5 pb-8 pt-6 sm:px-7">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <p className="font-pixel text-[10px] leading-5 text-banner">MY RUN</p>
          <h1 className="home-lead mt-1">My Run</h1>
          <p className="mt-1.5 text-sm text-muted">Drag a game onto a number.</p>
          {liveReady && liveRunId && (
            <p className="mt-1.5 text-sm">
              <Link href={`/run/${liveRunId}`} className="text-banner hover:underline">
                Back to the live run
              </Link>
            </p>
          )}
        </div>
        <div className="flex items-center gap-3">
          <p className="font-mono text-sm tabular-nums text-faint">
            {filledCount}/{slotCount}
          </p>
          {!authLoading && boardFull && !user ? (
            <Link
              href="/login?next=/draft"
              className="bg-banner px-4 py-2 text-sm text-white hover:bg-banner/90"
            >
              Sign in to start
            </Link>
          ) : (
            <button
              type="button"
              onClick={launchGauntlet}
              disabled={!boardFull || launching || !user}
              className={`px-4 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-40 ${
                boardFull && user
                  ? "bg-banner text-white hover:bg-banner/90"
                  : "border border-ink/15 text-muted"
              }`}
            >
              {startLabel}
            </button>
          )}
        </div>
      </header>

      {loadError && (
        <p className="mt-4 text-sm text-red-400/90">
          Could not load draft data: {loadError}
        </p>
      )}

      <div className="sticky top-14 z-30 mt-5 border-b border-ink/10 bg-white pb-4 pt-3">
        <ol
          aria-label="Splits"
          className="grid grid-cols-5 gap-2 sm:grid-cols-10"
        >
          {slots.map((game, index) => {
            const position = index + 1;
            const armed = overIndex === index;
            return (
              <li
                key={position}
                onDragOver={(event) => {
                  event.preventDefault();
                  event.dataTransfer.dropEffect =
                    dragRef.current?.kind === "slot" ? "move" : "copy";
                  setOverIndex(index);
                }}
                onDragLeave={(event) => {
                  const next = event.relatedTarget;
                  if (next instanceof Node && event.currentTarget.contains(next)) {
                    return;
                  }
                  setOverIndex((current) => (current === index ? null : current));
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const fromEvent = readDrag(event.dataTransfer.getData("text/plain"));
                  if (fromEvent && !dragRef.current) dragRef.current = fromEvent;
                  dropOn(index);
                }}
                draggable={game !== null}
                onDragStart={(event) => {
                  if (!game) return;
                  beginDrag(event, { kind: "slot", index });
                }}
                onDragEnd={endDrag}
                className={`flex min-w-0 flex-col overflow-hidden border-2 bg-white ${
                  armed ? "border-banner" : "border-ink/15"
                } ${game ? "cursor-grab active:cursor-grabbing" : ""}`}
              >
                <span className="relative block aspect-[2/1] overflow-hidden bg-[#f2f2f2]">
                  {game ? (
                    <Cover game={game} />
                  ) : (
                    <span className="flex h-full items-center justify-center font-mono text-sm tabular-nums text-faint/80">
                      {position}
                    </span>
                  )}
                  {game && (
                    <>
                      <span className="absolute left-1 top-1 bg-white/95 px-1 font-mono text-[10px] tabular-nums leading-4 text-ink">
                        {position}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeSlot(index)}
                        aria-label={`Remove ${game.title}`}
                        className="absolute right-1 top-1 bg-white/95 px-1.5 text-[12px] leading-4 text-faint hover:text-ink"
                      >
                        ×
                      </button>
                    </>
                  )}
                </span>
                <span className="block truncate border-t-2 border-ink/15 px-1.5 py-1.5 text-[12px] font-medium leading-tight text-ink">
                  {game ? (
                    game.title
                  ) : (
                    <span className="font-normal text-faint">Drop</span>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
        {launchError && (
          <p className="mt-2 text-sm text-red-400/90">{launchError}</p>
        )}
      </div>

      <label className="sr-only" htmlFor="catalog-search">
        Search games
      </label>
      <div className="mt-5 flex items-center border border-ink/15">
        <input
          ref={searchRef}
          id="catalog-search"
          type="text"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search games"
          autoComplete="off"
          spellCheck={false}
          className="w-full bg-transparent px-3 py-2.5 text-sm text-ink placeholder:text-faint"
        />
        {query ? (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="px-3 py-2 text-sm text-faint hover:text-ink"
          >
            Clear
          </button>
        ) : null}
      </div>

      {loading && (
        <p className="mt-6 text-sm text-faint">Loading the roster…</p>
      )}
      {!loading && games.length === 0 && (
        <p className="mt-6 text-sm text-faint">
          Catalog is empty. The gauntlet roster seeds on API startup.
        </p>
      )}
      {!loading && games.length > 0 && bands.length === 0 && (
        <p className="mt-6 text-sm text-faint">
          No games match <span className="text-ink">{query}</span>.
        </p>
      )}

      <div className="mt-6 space-y-8">
        {bands.map((band) => (
          <section key={band.id} aria-labelledby={`draft-${band.id}`}>
            <p className="font-pixel text-[10px] leading-5 text-banner">
              {band.eyebrow}
            </p>
            <h2 id={`draft-${band.id}`} className="mt-1 text-ink">
              {band.title}
            </h2>
            <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
              {band.games.map((game) => {
                const slotNumber = slotByGameId.get(game.id);
                const taken = slotNumber !== undefined;
                const canPick = !taken && !boardFull;
                return (
                  <li key={game.id}>
                    <div
                      role="button"
                      tabIndex={canPick ? 0 : -1}
                      aria-disabled={!canPick}
                      aria-label={
                        taken
                          ? `${game.title}, split ${slotNumber}`
                          : game.title
                      }
                      draggable={canPick}
                      onDragStart={(event) =>
                        beginDrag(event, { kind: "game", id: game.id })
                      }
                      onDragEnd={endDrag}
                      onClick={() => pickGame(game)}
                      onKeyDown={(event) => onTileKey(event, game)}
                      className={`game-card text-left ${
                        canPick
                          ? "cursor-grab active:cursor-grabbing"
                          : "opacity-50"
                      }`}
                    >
                      <span className="relative block aspect-[2/1] overflow-hidden bg-[#f2f2f2]">
                        <Cover game={game} />
                        {taken && (
                          <span className="absolute left-1 top-1 bg-banner px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-white">
                            {slotNumber}
                          </span>
                        )}
                      </span>
                      <span className="block truncate border-t-2 border-ink/15 px-1.5 py-1.5 text-[12px] font-medium leading-tight text-ink">
                        {game.title}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}
