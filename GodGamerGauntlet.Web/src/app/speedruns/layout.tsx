import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Speedruns",
  description:
    "A speedrun timer for a run of 10 games, the game boards, and runs posted on this site.",
};

export default function SpeedrunsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
