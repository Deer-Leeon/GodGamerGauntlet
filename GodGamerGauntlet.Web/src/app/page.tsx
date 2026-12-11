import type { Metadata } from "next";
import Link from "next/link";
import { SITE_URL } from "@/lib/site";

const description =
  "The God Gamer Gauntlet series on YouTube, and a speedrun timer for a run of 10 games. This site is independent.";

export const metadata: Metadata = {
  title: { absolute: "God Gamer Gauntlet" },
  description,
  openGraph: {
    title: "God Gamer Gauntlet",
    description,
    url: SITE_URL,
  },
  twitter: {
    card: "summary_large_image",
    title: "God Gamer Gauntlet",
    description,
  },
};

const PLAYLIST = "PLJRAmmQlADwE";
const CHANNEL_URL = "https://www.youtube.com/@LudwinClips";
const PLAYLIST_URL = `https://www.youtube.com/playlist?list=${PLAYLIST}`;

type Video = {
  id: string;
  title: string;
  playlist?: string;
};

const VIDEOS: Video[] = [
  { id: "WOKE4N8zJtA", title: "The Return of the God Gamer Gauntlet", playlist: PLAYLIST },
  { id: "ONgTlJyyhco", title: "The God Gamer Gauntlet is Harder Than I Expected", playlist: PLAYLIST },
  { id: "zrYR_aDCLWA", title: "The God Gamer Gauntlet Needed a Change", playlist: PLAYLIST },
  { id: "fb4LHFCjq6w", title: "Maybe I'm Not a God Gamer", playlist: PLAYLIST },
  { id: "RyRTKXkxpRI", title: "My Best Run Yet...", playlist: PLAYLIST },
  { id: "gn_Qunfkz7Q", title: "Is This Finally the Run?", playlist: PLAYLIST },
  { id: "PxsZC1PfTZ0", title: "The God Gamer Gauntlet is Driving Me Insane", playlist: PLAYLIST },
  { id: "oqtRMzbr3E4", title: "We Finally Reached a New Game", playlist: PLAYLIST },
  { id: "0szxanBi6_c", title: "I BEAT the Hardest Gaming Challenge in the World" },
  { id: "r4gXY8w8ajM", title: "I attempted the hardest gaming challenge in the world" },
];

function watchUrl(video: Video): string {
  const params = new URLSearchParams({ v: video.id });
  if (video.playlist) params.set("list", video.playlist);
  return `https://www.youtube.com/watch?${params}`;
}

function embedUrl(video: Video): string {
  return `https://www.youtube.com/embed/${video.id}`;
}

export default function HomePage() {
  return (
    <main className="site-content flex-1 px-5 py-8 sm:px-7">
      <div className="lg:grid lg:grid-cols-[minmax(0,48rem)_17rem] lg:items-start lg:gap-x-8">
        <header className="max-w-3xl pb-2 lg:col-start-1">
          <p className="font-pixel text-[10px] leading-6 text-banner">
            THE SERIES
          </p>
          <h1 className="mt-2">Ludwig</h1>
          <div className="mt-3 h-1.5 w-28 bg-banner" />
          <p className="mt-5 text-base leading-relaxed text-muted">
            The God Gamer Gauntlet series, playing from YouTube. This site is
            independent and is not affiliated with or endorsed by Ludwig.
          </p>
          <p className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <a
              href={CHANNEL_URL}
              target="_blank"
              rel="noreferrer"
              className="text-banner hover:underline"
            >
              YouTube channel
            </a>
            <a
              href={PLAYLIST_URL}
              target="_blank"
              rel="noreferrer"
              className="text-banner hover:underline"
            >
              Full playlist
            </a>
          </p>
        </header>

        <aside className="mt-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-2 border-ink/15 bg-white px-4 py-3 lg:sticky lg:top-20 lg:col-start-2 lg:row-span-2 lg:mt-0 lg:block lg:px-5 lg:py-5">
          <div>
            <p className="font-pixel text-[10px] leading-5 text-banner">
              SPEEDRUNS
            </p>
            <h2 className="mt-1 text-lg lg:mt-2">Run the gauntlet</h2>
            <p className="mt-3 hidden text-sm leading-relaxed text-muted lg:block">
              A 10-game timer. Every finished attempt is listed by how many
              games were cleared.
            </p>
          </div>
          <Link href="/speedruns" className="bg-banner lg:mt-5">
            Speedruns
          </Link>
          <p className="mt-4 hidden flex-col gap-2 text-sm lg:flex">
            <Link href="/draft" className="text-banner hover:underline">
              Open the timer
            </Link>
            <Link href="/leaderboard" className="text-muted hover:text-ink hover:underline">
              Boards
            </Link>
            <Link href="/records" className="text-muted hover:text-ink hover:underline">
              Games
            </Link>
          </p>
        </aside>

        <ol className="mt-10 max-w-3xl space-y-8 lg:col-start-1 lg:mt-10">
          {VIDEOS.map((video, index) => (
            <li key={video.id} className="border-2 border-ink/15 bg-white">
              <div className="relative aspect-video bg-[#f2f2f2]">
                <iframe
                  className="absolute inset-0 h-full w-full"
                  src={embedUrl(video)}
                  title={video.title}
                  loading={index === 0 ? "eager" : "lazy"}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  referrerPolicy="strict-origin-when-cross-origin"
                  allowFullScreen
                />
              </div>
              <div className="border-t-2 border-ink/15 px-5 py-4">
                <p className="font-pixel text-[10px] leading-5 text-banner">
                  {String(index + 1).padStart(2, "0")}
                </p>
                <h2 className="mt-2 text-lg font-semibold text-ink">
                  {video.title}
                </h2>
                <a
                  href={watchUrl(video)}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-block text-sm text-banner hover:underline"
                >
                  Watch on YouTube
                </a>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </main>
  );
}
