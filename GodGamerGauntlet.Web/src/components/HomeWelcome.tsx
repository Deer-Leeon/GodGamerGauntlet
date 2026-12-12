import Link from "next/link";

export default function HomeWelcome() {
  return (
    <section className="mx-auto max-w-3xl text-center">
      <p className="font-pixel text-[10px] leading-5 text-banner">SPEEDRUNS</p>
      <h1 className="home-lead mt-1.5">God Gamer Gauntlet</h1>
      <div className="mx-auto mt-2 h-1 w-16 bg-banner" />
      <p className="mt-3 text-sm text-muted">
        Drop games into the timer. Split when you finish each one.
      </p>
      <nav aria-label="Speedrun actions" className="mt-2 text-sm">
        <Link href="/" className="font-medium text-banner hover:underline">
          Watch Ludwig&apos;s series
        </Link>
        <span className="text-faint"> · </span>
        <Link href="/draft" className="text-muted hover:text-ink hover:underline">
          Open the timer
        </Link>
        <span className="text-faint"> · </span>
        <Link href="/how" className="text-muted hover:text-ink hover:underline">
          How it works
        </Link>
      </nav>
    </section>
  );
}
