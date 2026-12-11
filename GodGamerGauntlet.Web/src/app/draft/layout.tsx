import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Timer",
  description:
    "Drag 10 games into the timer, then start, pause, and split.",
};

export default function DraftLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
