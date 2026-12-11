import Link from "next/link";

export default function HomeWelcome() {
  return (
    <section className="mx-auto max-w-3xl text-center">
      <p className="font-pixel text-[10px] leading-6 text-banner">SPEEDRUNS</p>
      <h1 className="mt-3 text-ink">God Gamer Gauntlet</h1>
      <div className="mx-auto mt-3 h-1.5 w-28 bg-banner" />
      <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-muted">
        Drop games into the timer.
        <br />
        Split when you finish each one.
      </p>
      <p className="mt-4 text-sm">
        <Link href="/draft" className="text-banner hover:underline">
          Open the timer
        </Link>
        <span className="text-faint"> · </span>
        <Link href="/how" className="text-muted hover:text-ink hover:underline">
          How it works
        </Link>
      </p>
      <p className="mt-3 text-sm">
        <Link href="/" className="text-muted hover:text-ink hover:underline">
          Watch Ludwig&apos;s series
        </Link>
      </p>
    </section>
  );
}
