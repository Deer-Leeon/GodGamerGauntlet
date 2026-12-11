import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Boards",
  description:
    "Every 10-game attempt, listed by how many games were cleared. Fastest time first.",
};

export default function LeaderboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
