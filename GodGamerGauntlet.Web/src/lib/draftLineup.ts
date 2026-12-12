import { GAUNTLET_LENGTH, type Game, type RunType } from "@/lib/api";

const KEY = "ggg_draft_lineup";

export interface SavedDraftLineup {
  runType: RunType;
  gameIds: (string | null)[];
}

export function saveDraftLineup(slots: (Game | null)[]): void {
  if (typeof window === "undefined") return;
  const payload: SavedDraftLineup = {
    runType: "Standard",
    gameIds: Array.from({ length: GAUNTLET_LENGTH }, (_, index) => slots[index]?.id ?? null),
  };
  window.sessionStorage.setItem(KEY, JSON.stringify(payload));
}

export function loadDraftLineup(): SavedDraftLineup | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedDraftLineup>;
    if (!Array.isArray(parsed.gameIds)) return null;
    const gameIds = parsed.gameIds
      .slice(0, GAUNTLET_LENGTH)
      .map((id) => (typeof id === "string" ? id : null));
    while (gameIds.length < GAUNTLET_LENGTH) gameIds.push(null);
    return { runType: "Standard", gameIds };
  } catch {
    return null;
  }
}

/** Replace the saved lineup, used when editing the games of a live run. */
export function seedDraftLineup(gameIds: (string | null)[]): void {
  if (typeof window === "undefined") return;
  const ids = gameIds
    .slice(0, GAUNTLET_LENGTH)
    .map((id) => (typeof id === "string" && id.length > 0 ? id : null));
  while (ids.length < GAUNTLET_LENGTH) ids.push(null);
  const payload: SavedDraftLineup = { runType: "Standard", gameIds: ids };
  window.sessionStorage.setItem(KEY, JSON.stringify(payload));
}

export function clearDraftLineup(): void {
  if (typeof window === "undefined") return;
  window.sessionStorage.removeItem(KEY);
}

export function restoreDraftSlots(
  games: Game[],
  saved: SavedDraftLineup,
): (Game | null)[] {
  const byId = new Map(games.map((game) => [game.id, game]));
  return Array.from({ length: GAUNTLET_LENGTH }, (_, index) => {
    const id = saved.gameIds[index];
    return id ? (byId.get(id) ?? null) : null;
  });
}
