import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "How it works",
  description:
    "A speedrun timer for a run of 10 full games. Drag the games in, then start, pause, and split.",
};

export default function HowItWorksPage() {
  return (
    <main className="site-content flex-1 px-5 py-8 sm:px-7">
      <header className="pb-2">
        <p className="font-pixel text-[10px] leading-6 text-banner">
          THE TIMER
        </p>
        <h1 className="mt-2">How it works</h1>
        <div className="mt-3 h-1.5 w-28 bg-banner" />
        <p className="mt-5 max-w-xl text-base leading-relaxed text-muted">
          God Gamer Gauntlet is a speedrun timer for a run of 10 full games.
          You build the splits by dragging games in. The clock works the way
          LiveSplit does, with the games as the segments.
        </p>
      </header>

      <ol className="mt-10 max-w-2xl space-y-5">
        <li className="border-2 border-ink/15 bg-white px-5 py-6">
          <p className="font-pixel text-[10px] leading-5 text-banner">
            STEP 01
          </p>
          <h2 className="mt-2">Ten games</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Every run is 10 full games, start to finish, in the order you set.
            When it ends, the attempt joins the list for however many games
            were actually cleared. Clearing 4 puts it on the 4-game list.
            Clearing all 10 puts it on the 10-game list. Faster times rank
            higher, and every attempt stays on its list.
          </p>
        </li>

        <li className="border-2 border-ink/15 bg-white px-5 py-6">
          <p className="font-pixel text-[10px] leading-5 text-banner">
            STEP 02
          </p>
          <h2 className="mt-2">Drop the games into the timer</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Search the catalog and drag a game onto a split. Drag a split onto
            another split to swap them. Add still works if you would rather
            click. The lineup is saved in this browser until you start.
          </p>
        </li>

        <li className="border-2 border-ink/15 bg-white px-5 py-6">
          <p className="font-pixel text-[10px] leading-5 text-banner">
            STEP 03
          </p>
          <h2 className="mt-2">Start, pause, split</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Space starts and pauses. Enter splits to the next game. P undoes
            the last split. R twice resets the clock. The time on screen moves
            on your machine. The site stores the run.
          </p>
        </li>

        <li className="border-2 border-ink/15 bg-white px-5 py-6">
          <p className="font-pixel text-[10px] leading-5 text-banner">
            STEP 04
          </p>
          <h2 className="mt-2">Game boards</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Each game page shows the verified speedrun.com runs for that game.
            Every imported row links back to speedrun.com.
          </p>
        </li>

        <li className="border-2 border-ink/15 bg-white px-5 py-6">
          <p className="font-pixel text-[10px] leading-5 text-banner">
            STEP 05
          </p>
          <h2 className="mt-2">Fullscreen games</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            A browser tab cannot take Space or Enter away from a fullscreen
            game. The desktop timer uses the same splits and the same hotkeys,
            from outside the game.
          </p>
          <p className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3 text-sm">
            <Link
              href="/draft"
              className="bg-banner px-4 py-2 transition hover:bg-banner/90"
            >
              Open the timer
            </Link>
            <Link
              href="/timer"
              className="text-muted underline-offset-4 hover:text-ink hover:underline"
            >
              Desktop timer
            </Link>
          </p>
        </li>
      </ol>
    </main>
  );
}
