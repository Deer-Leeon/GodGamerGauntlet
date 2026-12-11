"use client";

import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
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
import { formatSpeedrunTime } from "@/components/SpeedrunTimer";
import {
  PAGE_SIZE,
  highlightTitle,
  pageWindow,
  parseQuery,
  searchGames,
  type CatalogSort,
} from "@/lib/catalogSearch";
import {
  clearDraftLineup,
  loadDraftLineup,
  restoreDraftSlots,
  saveDraftLineup,
} from "@/lib/draftLineup";

function formatScore(value: number): string {
  return value.toLocaleString("en-US", {
    maximumFractionDigits: 0,
  });
}

function GameThumb({ game }: { game: Game }) {
  const [broken, setBroken] = useState(false);
  if (!game.thumb || broken) {
    return (
      <span
        aria-hidden
        className="flex h-12 w-16 shrink-0 items-center justify-center bg-black/5 text-lg font-semibold text-faint"
      >
        {game.title.charAt(0)}
      </span>
    );
  }
  return (
    <Image
      src={game.thumb}
      alt=""
      width={64}
      height={48}
      unoptimized
      onError={() => setBroken(true)}
      className="h-12 w-16 shrink-0 object-cover"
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
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<CatalogSort>("featured");
  const [page, setPage] = useState(1);
  const [lineupReady, setLineupReady] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const catalogRef = useRef<HTMLElement>(null);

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

  const draftedIds = useMemo(
    () => new Set(slots.filter((g): g is Game => g !== null).map((g) => g.id)),
    [slots],
  );

  const filledCount = draftedIds.size;
  const boardFull = slots.every((slot) => slot !== null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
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

  const rankedGames = useMemo(
    () => searchGames(games, query, sort),
    [games, query, sort],
  );
  const pageCount = Math.max(1, Math.ceil(rankedGames.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pagedGames = rankedGames.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );
  const highlightTokens = useMemo(() => parseQuery(query).titleTokens, [query]);

  function updateQuery(value: string) {
    setQuery(value);
    setPage(1);
    setSort((current) =>
      value.trim() && current === "featured" ? "relevance" : current,
    );
  }

  const totalProjectedScore = useMemo(
    () =>
      slots.reduce((sum, game) => sum + (game ? game.baseDifficulty : 0), 0),
    [slots],
  );
  const spicyCount = useMemo(
    () => slots.filter((game) => game && game.baseDifficulty >= 80).length,
    [slots],
  );

  function addGame(game: Game) {
    setSlots((current) => {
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

  function moveSlot(index: number, direction: -1 | 1) {
    setSlots((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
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
      router.push(`/control/${run.id}`);
    } catch (error: unknown) {
      setLaunchError(
        error instanceof Error ? error.message : "Failed to initialize run.",
      );
    } finally {
      setLaunching(false);
    }
  }

  function beginDrag(event: DragEvent, payload: DragPayload) {
    const target = event.target as HTMLElement;
    if (target.closest("button, a")) {
      event.preventDefault();
      return;
    }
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

  return (
    <main className="site-content flex-1 px-5 py-8 sm:px-7">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-ink/15 pb-6">
        <div>
          <p className="font-pixel text-[10px] leading-6 text-banner">
            THE TIMER
          </p>
          <h1 className="mt-2 text-2xl font-semibold">Timer</h1>
          <div className="mt-3 h-1.5 w-20 bg-banner" />
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Drag {slotCount} games into the splits, in the order you will play
            them. Sign in only when you start the clock.
          </p>
        </div>
        <div className="text-right">
          <p className="text-sm text-faint">Splits</p>
          <p className="font-mono text-2xl tabular-nums text-gold">
            {filledCount}/{slotCount}
          </p>
          <p className="mt-1 font-mono text-sm tabular-nums text-faint">
            {formatScore(totalProjectedScore)} if cleared
          </p>
          {spicyCount >= 2 && (
            <p className="mt-1 text-sm text-red-400/80">
              Spicy — {spicyCount} games at 80+
            </p>
          )}
        </div>
      </header>

      {loadError && (
        <p className="mt-4 text-sm text-red-400/90">
          Could not load draft data: {loadError}
        </p>
      )}

      {!authLoading && !user && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-2 border-ink/15 px-5 py-4">
          <p className="text-sm leading-relaxed text-muted">
            Building the splits is free. An account is only needed to start
            the clock. The run is posted under your name.
          </p>
          <Link
            href="/login?next=/draft"
            className="bg-banner px-4 py-2 text-sm transition hover:bg-banner/90"
          >
            Sign in
          </Link>
        </div>
      )}
      {user && (
        <p className="mt-5 text-sm text-faint">
          Building as <span className="text-ink">{user.username}</span>
        </p>
      )}

      <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <section ref={catalogRef}>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-sm font-medium text-ink">Games</h2>
              <p className="mt-1.5 text-sm text-faint" aria-live="polite">
                {loading
                  ? "Loading roster…"
                  : rankedGames.length === games.length
                    ? `${games.length.toLocaleString()} games`
                    : `${rankedGames.length.toLocaleString()} of ${games.length.toLocaleString()} games`}
                {!loading && pageCount > 1
                  ? ` · page ${currentPage} of ${pageCount}`
                  : null}
              </p>
            </div>
          </div>

          <div className="mb-4 space-y-3">
            <label className="sr-only" htmlFor="catalog-search">
              Search games
            </label>
            <div className="field group relative flex items-center">
              <span aria-hidden className="pl-4 text-faint">
                ⌕
              </span>
              <input
                ref={searchRef}
                id="catalog-search"
                type="text"
                value={query}
                onChange={(event) => updateQuery(event.target.value)}
                placeholder="Search games"
                autoComplete="off"
                spellCheck={false}
                className="w-full bg-transparent px-3 py-3 text-sm text-ink placeholder:text-faint"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => updateQuery("")}
                  className="mr-2 px-3 py-1.5 text-sm text-faint transition hover:text-ink"
                >
                  Clear
                </button>
              ) : (
                <kbd
                  title="Press / to search"
                  className="mr-3 hidden border border-ink/15 px-2 py-1 font-mono text-[11px] text-faint sm:inline-block group-focus-within:!hidden"
                >
                  /
                </kbd>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs leading-relaxed text-faint">
                Filter with &gt;80 or &lt;70 for difficulty
              </p>
              <select
                value={sort}
                onChange={(event) => {
                  setSort(event.target.value as CatalogSort);
                  setPage(1);
                }}
                className="border border-ink/15 bg-surface px-3 py-2 text-sm text-ink outline-none"
                aria-label="Sort roster"
              >
                <option value="featured">Relevance</option>
                <option value="relevance">Best match</option>
                <option value="title">Title A–Z</option>
                <option value="difficulty">Difficulty</option>
              </select>
            </div>
          </div>

          <ul className="feed-list">
            {loading &&
              Array.from({ length: 8 }).map((_, i) => (
                <li
                  key={i}
                  className="h-16 animate-pulse border-b border-white/8"
                  aria-hidden
                />
              ))}
            {!loading && games.length === 0 && (
              <li className="py-10 text-sm text-faint">
                Catalog is empty. The gauntlet roster seeds on API startup.
              </li>
            )}
            {!loading && games.length > 0 && pagedGames.length === 0 && (
              <li className="py-10 text-sm text-faint">
                No games match{" "}
                <span className="font-mono text-ink">{query}</span>. Try a
                shorter title, or drop a filter like{" "}
                <span className="font-mono">&gt;80</span>.
              </li>
            )}
            {pagedGames.map(({ game }) => {
              const drafted = draftedIds.has(game.id);
              return (
                <li
                  key={game.id}
                  draggable={!drafted && !boardFull}
                  onDragStart={(event) =>
                    beginDrag(event, { kind: "game", id: game.id })
                  }
                  onDragEnd={() => {
                    dragRef.current = null;
                    setOverIndex(null);
                  }}
                  className={`feed-row flex items-center gap-4 py-4 ${
                    drafted || boardFull ? "" : "cursor-grab active:cursor-grabbing"
                  }`}
                >
                  <Link
                    href={`/records/${game.id}`}
                    title={game.title}
                    draggable={false}
                    className="shrink-0"
                  >
                    <GameThumb game={game} />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-ink">
                      {highlightTitle(game.title, highlightTokens).map(
                        (part, index) =>
                          part.hit ? (
                            <mark
                              key={index}
                              className="bg-gold/30 text-ink"
                            >
                              {part.text}
                            </mark>
                          ) : (
                            <span key={index}>{part.text}</span>
                          ),
                      )}
                    </span>
                    <Link
                      href={`/records/${game.id}#tech`}
                      className="mt-0.5 inline-block text-xs text-faint hover:text-banner"
                    >
                      Learn skips
                    </Link>
                  </div>
                  <span className="shrink-0 font-mono text-sm tabular-nums text-gold">
                    {game.baseDifficulty}
                  </span>
                  <button
                    type="button"
                    onClick={() => addGame(game)}
                    disabled={drafted || boardFull}
                    className="shrink-0 border border-ink/20 px-3.5 py-1.5 text-sm text-ink transition enabled:hover:border-banner enabled:hover:text-banner disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {drafted ? "In timer" : "Add"}
                  </button>
                </li>
              );
            })}
          </ul>

          <CatalogPager
            page={currentPage}
            pageCount={pageCount}
            onPage={(next) => {
              setPage(next);
              catalogRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
          />
        </section>

        <section>
          <div className="mb-4">
            <p className="font-mono text-3xl tabular-nums leading-none text-gold">
              {formatSpeedrunTime(0)}
            </p>
            <h2 className="mt-4 flex flex-wrap items-baseline gap-2 text-sm font-medium text-ink">
              Splits
              <span className="font-mono tabular-nums text-faint">
                {slotCount}
              </span>
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-faint">
              Drop a game on a row. Drop a row on another row to swap.
            </p>
          </div>
          <ol className="feed-list">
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
                  className={`feed-row flex items-center gap-3 border-2 py-3.5 ${
                    armed ? "border-banner bg-banner/5" : "border-transparent"
                  } ${game ? "cursor-grab active:cursor-grabbing" : ""}`}
                  draggable={game !== null}
                  onDragStart={(event) => {
                    if (!game) return;
                    beginDrag(event, { kind: "slot", index });
                  }}
                  onDragEnd={() => {
                    dragRef.current = null;
                    setOverIndex(null);
                  }}
                >
                  <span className="w-6 shrink-0 font-mono text-sm tabular-nums text-faint">
                    {position}
                  </span>
                  {game ? (
                    <>
                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/records/${game.id}`}
                          draggable={false}
                          className="block truncate text-sm text-ink hover:text-banner"
                        >
                          {game.title}
                        </Link>
                        <p className="mt-0.5 font-mono text-xs tabular-nums text-faint">
                          {game.baseDifficulty}
                          {" · "}
                          <Link
                            href={`/records/${game.id}#tech`}
                            className="hover:text-banner"
                          >
                            Learn skips
                          </Link>
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveSlot(index, -1)}
                          disabled={index === 0}
                          aria-label={`Move ${game.title} up`}
                          className="px-2 py-1 text-sm text-faint transition enabled:hover:text-ink disabled:opacity-30"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          onClick={() => moveSlot(index, 1)}
                          disabled={index === slots.length - 1}
                          aria-label={`Move ${game.title} down`}
                          className="px-2 py-1 text-sm text-faint transition enabled:hover:text-ink disabled:opacity-30"
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          onClick={() => removeSlot(index)}
                          aria-label={`Remove ${game.title}`}
                          className="px-2 py-1 text-sm text-faint transition hover:text-red-400/80"
                        >
                          ✕
                        </button>
                      </div>
                    </>
                  ) : (
                    <span className="flex-1 text-sm text-faint">
                      Drop a game here
                    </span>
                  )}
                </li>
              );
            })}
          </ol>

          <div className="mt-6 space-y-3">
            {launchError && (
              <p className="text-sm text-red-400/90">{launchError}</p>
            )}
            {!user ? (
              <Link
                href="/login?next=/draft"
                className={`block w-full py-3 text-center text-sm transition ${
                  boardFull
                    ? "bg-banner text-white hover:bg-banner/90"
                    : "border border-ink/15 text-muted"
                }`}
              >
                {boardFull
                  ? "Sign in to start"
                  : `Drop ${slotCount - filledCount} more`}
              </Link>
            ) : (
              <button
                type="button"
                onClick={launchGauntlet}
                disabled={!boardFull || launching}
                className={`w-full py-3 text-sm transition disabled:cursor-not-allowed disabled:opacity-40 ${
                  boardFull
                    ? "bg-banner text-white hover:bg-banner/90"
                    : "border border-ink/15 text-muted"
                }`}
              >
                {launching
                  ? "Starting…"
                  : boardFull
                    ? "Start timer"
                    : `Drop ${slotCount - filledCount} more`}
              </button>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

function CatalogPager({
  page,
  pageCount,
  onPage,
}: {
  page: number;
  pageCount: number;
  onPage: (page: number) => void;
}) {
  if (pageCount <= 1) return null;

  const items = pageWindow(page, pageCount);

  return (
    <nav
      className="mt-6 flex flex-wrap items-center justify-center gap-2"
      aria-label="Catalog pages"
    >
      <button
        type="button"
        onClick={() => onPage(page - 1)}
        disabled={page <= 1}
        className="border border-ink/15 px-4 py-2 text-sm text-muted transition enabled:hover:text-ink disabled:opacity-30"
      >
        Prev
      </button>
      {items.map((item, index) =>
        item === "gap" ? (
          <span key={`gap-${index}`} className="px-1 font-mono text-sm text-faint">
            …
          </span>
        ) : (
          <button
            key={item}
            type="button"
            onClick={() => onPage(item)}
            aria-current={item === page ? "page" : undefined}
            className={`min-w-9 px-3 py-2 font-mono text-sm tabular-nums transition ${
              item === page
                ? "bg-banner text-white"
                : "border border-ink/15 text-muted hover:text-ink"
            }`}
          >
            {item}
          </button>
        ),
      )}
      <button
        type="button"
        onClick={() => onPage(page + 1)}
        disabled={page >= pageCount}
        className="border border-ink/15 px-4 py-2 text-sm text-muted transition enabled:hover:text-ink disabled:opacity-30"
      >
        Next
      </button>
    </nav>
  );
}
