"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth";

function hideOn(pathname: string | null): boolean {
  if (!pathname) return true;
  return pathname.startsWith("/overlay") || pathname.startsWith("/control");
}

export default function SiteFooter() {
  const pathname = usePathname();
  const { user } = useAuth();

  if (hideOn(pathname)) return null;

  return (
    <footer className="site-footer mt-auto border-t border-ink/10">
      <div className="site-content flex flex-col gap-3 px-5 py-6 sm:px-7">
        <p className="font-pixel text-[10px] leading-5 text-muted">
          SPEEDRUNS · START TO FINISH
        </p>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-faint">
          <Link href="/" className="hover:text-ink">
            Ludwig
          </Link>
          <Link href="/speedruns" className="hover:text-ink">
            Speedruns
          </Link>
          <Link href="/how" className="hover:text-ink">
            How it works
          </Link>
          <Link href="/records" className="hover:text-ink">
            Games
          </Link>
          <Link href="/leaderboard" className="hover:text-ink">
            Boards
          </Link>
          <Link href="/draft" className="hover:text-ink">
            Timer
          </Link>
          <Link href="/timer" className="hover:text-ink">
            Desktop app
          </Link>
          {user ? null : (
            <Link href="/login" className="hover:text-ink">
              Sign in
            </Link>
          )}
        </div>
      </div>
    </footer>
  );
}
