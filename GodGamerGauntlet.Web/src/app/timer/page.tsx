import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "GGG Timer",
  description:
    "Download the desktop gauntlet timer. Local clock, global hotkeys, website as the ledger.",
};

const REPO = "Deer-Leeon/GodGamerGauntlet";
const LIST_API = `https://api.github.com/repos/${REPO}/releases?per_page=10`;

// Baked into the page so a private GitHub repo (releases API 404s from Vercel
// without a token) still ships the current files.
const CURRENT_TAG = "timer-v0.1.5";

function assetDownloadUrl(tag: string, filename: string): string {
  return `https://github.com/${REPO}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(filename)}`;
}

function downloadsForTag(tag: string): {
  mac: string;
  windows: string;
  tag: string;
} {
  const version = tag.replace(/^timer-v/, "");
  return {
    tag,
    mac: assetDownloadUrl(tag, `GGG.Timer_${version}_aarch64.dmg`),
    windows: assetDownloadUrl(tag, `GGG.Timer_${version}_x64-setup.exe`),
  };
}

function newerTimerTag(a: string, b: string): string {
  const pa = a.replace(/^timer-v/, "").split(".").map(Number);
  const pb = b.replace(/^timer-v/, "").split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da > db) return a;
    if (da < db) return b;
  }
  return a;
}

interface GitHubRelease {
  tag_name: string;
}

async function latestDownloads(): Promise<{
  mac: string;
  windows: string;
  tag: string;
}> {
  let tag = CURRENT_TAG;
  try {
    const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "User-Agent": "godgamergauntlet.com",
      "X-GitHub-Api-Version": "2022-11-28",
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(LIST_API, {
      next: { revalidate: 60 },
      headers,
    });
    if (response.ok) {
      const list = (await response.json()) as GitHubRelease[];
      const newest = list.find((item) => item.tag_name?.startsWith("timer-v"))
        ?.tag_name;
      if (newest) tag = newerTimerTag(CURRENT_TAG, newest);
    }
  } catch {
    // Private repo / no token: keep CURRENT_TAG.
  }
  return downloadsForTag(tag);
}

export default async function TimerDownloadPage() {
  const downloads = await latestDownloads();

  return (
    <main className="site-content flex-1 px-5 pb-10 pt-6 sm:px-7">
      <p className="font-pixel text-[10px] leading-5 text-banner">DESKTOP APP</p>
      <h1 className="home-lead mt-1">GGG Timer</h1>
      <p className="mt-3 max-w-2xl text-sm text-muted">
        The same clock as My Run, in a window that stays on top. Space and
        Enter still work while a fullscreen game has the keyboard. Build the
        lineup on{" "}
        <Link href="/draft" className="text-banner hover:underline">
          My Run
        </Link>
        , then open this app.
      </p>

      <ol className="mt-8 max-w-2xl list-decimal space-y-4 pl-5 text-sm text-muted">
        <li>
          <p className="text-ink">Download for this computer.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <a
              href={downloads.mac}
              className="bg-banner px-4 py-2 text-sm text-white hover:bg-banner/90"
            >
              Download for Mac (Apple Silicon)
            </a>
            <a
              href={downloads.windows}
              className="border border-ink/15 px-4 py-2 text-sm text-ink hover:border-ink"
            >
              Download for Windows
            </a>
          </div>
          <p className="mt-2 text-xs text-faint">Latest build: {downloads.tag}. Intel Macs are not included.</p>
        </li>
        <li>
          <p className="text-ink">Open it once.</p>
          <p className="mt-1">
            Right-click the app, then Open. If macOS says it is damaged, drag it
            to Applications and run{" "}
            <code className="text-ink">xattr -cr &quot;/Applications/GGG Timer.app&quot;</code>
            . Windows may show a SmartScreen warning until the app is code-signed.
          </p>
        </li>
        <li>
          <p className="text-ink">Sign in.</p>
          <p className="mt-1">
            Use the same account as the website. Allow Accessibility when macOS
            asks, or the keys will not fire over a game.
          </p>
        </li>
      </ol>

      <section className="mt-10 max-w-2xl text-sm text-muted">
        <h2 className="text-ink">OBS</h2>
        <p className="mt-2">
          Sources, Window Capture, GGG Timer. Do not use a Browser Source for
          this window. Hotkeys default to Space, Enter, P, and R twice. Turn
          them off in the app when the game needs those keys.
        </p>
      </section>
    </main>
  );
}
