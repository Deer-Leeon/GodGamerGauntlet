import { RUN_TYPE_SLOTS, type RunType } from "@/lib/api";

/** Labels a legacy length. The live 10-game run has no separate name. */
export function RunTypeBadge({
  runType,
}: {
  runType: RunType | undefined | null;
}) {
  if (!runType || runType === "Standard") return null;
  const slots = RUN_TYPE_SLOTS[runType];
  return (
    <span
      title={`${runType} — a ${slots}-game gauntlet`}
      className="text-sm text-faint"
    >
      {runType}
    </span>
  );
}
