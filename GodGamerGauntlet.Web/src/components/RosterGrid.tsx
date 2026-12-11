"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Game } from "@/lib/api";

/** First three rows on a wide screen. These start immediately; the rest wait until scrolled near. */
const EAGER_CARDS = 15;
const NEAR_MARGIN = "480px 0px";

export const ROSTER_BANDS = [
  { id: "ludwig", eyebrow: "THE SERIES", title: "Ludwig's games" },
  { id: "similar", eyebrow: "SAME KIND", title: "Similar games" },
  { id: "catalog", eyebrow: "THE REST", title: "The catalog" },
] as const;

export function BandedRoster({ games }: { games: Game[] }) {
  const groups = ROSTER_BANDS.map((band) => ({
    ...band,
    games: games.filter((game) => (game.listBand ?? "catalog") === band.id),
  })).filter((band) => band.games.length > 0);

  let seen = 0;
  return (
    <div className="space-y-10">
      {groups.map((band) => {
        const offset = seen;
        seen += band.games.length;
        return (
          <section key={band.id} aria-labelledby={`roster-${band.id}`}>
            <p className="font-pixel text-[10px] leading-5 text-banner">
              {band.eyebrow}
            </p>
            <h2 id={`roster-${band.id}`} className="mt-2 text-ink">
              {band.title}
            </h2>
            <div className="mt-4">
              <RosterGrid games={band.games} eagerOffset={offset} />
            </div>
          </section>
        );
      })}
    </div>
  );
}

export default function RosterGrid({
  games,
  loading,
  eagerOffset = 0,
}: {
  games: Game[];
  loading?: boolean;
  eagerOffset?: number;
}) {
  if (loading) {
    return (
      <p className="text-sm text-faint">Loading the roster…</p>
    );
  }

  if (games.length === 0) {
    return (
      <p className="text-sm text-faint">
        The roster did not load.{" "}
        <Link href="/records" className="text-banner hover:underline">
          Open Games
        </Link>
        .
      </p>
    );
  }

  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
      {games.map((game, index) => (
        <li key={game.id}>
          <GameCard game={game} eager={eagerOffset + index < EAGER_CARDS} />
        </li>
      ))}
    </ul>
  );
}

function GameCard({ game, eager }: { game: Game; eager: boolean }) {
  const [broken, setBroken] = useState(false);
  const [near, setNear] = useState(eager);
  const showArt = Boolean(game.thumb) && !broken;
  const loadArt = showArt && (eager || near);

  useEffect(() => {
    if (eager || near || !showArt) return;
    const node = document.getElementById(`cover-${game.id}`);
    if (!node || typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setNear(true);
        observer.disconnect();
      },
      { rootMargin: NEAR_MARGIN },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [eager, game.id, near, showArt]);

  return (
    <Link
      id={`cover-${game.id}`}
      href={`/records/${game.id}`}
      title={game.title}
      className="game-card"
    >
      <span className="relative block aspect-[2/1] overflow-hidden bg-[#f2f2f2]">
        {loadArt ? (
          <Image
            src={game.thumb!}
            alt=""
            fill
            unoptimized
            priority={eager}
            loading={eager ? "eager" : "lazy"}
            fetchPriority={eager ? "high" : "low"}
            sizes="(min-width: 1024px) 18vw, (min-width: 640px) 30vw, 46vw"
            onError={() => setBroken(true)}
            className="object-cover object-center"
          />
        ) : showArt ? null : (
          <span className="flex h-full items-center justify-center px-2 text-center font-pixel text-[9px] leading-4 text-muted">
            {game.title}
          </span>
        )}
      </span>
      <span className="block truncate border-t-2 border-ink/15 bg-white px-2.5 py-2 text-[13px] font-medium leading-tight text-ink">
        {game.title}
      </span>
    </Link>
  );
}
