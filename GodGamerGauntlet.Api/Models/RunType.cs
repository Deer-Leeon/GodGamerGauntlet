namespace GodGamerGauntlet.Api.Models;

/// <summary>Gauntlet length. Stored as a string, like <see cref="RunStatus"/>.</summary>
public enum RunType
{
    /// <summary>The live gauntlet: 10 full games. Lists are by games cleared, not by this name.</summary>
    Standard = 0,

    /// <summary>Legacy 5-game variant. No longer offered.</summary>
    Lite = 1,

    /// <summary>Legacy three-game length. No longer offered.</summary>
    Sprint = 2,

    /// <summary>Legacy five-game length. No longer offered.</summary>
    Marathon = 3,

    /// <summary>Legacy seven-game length. No longer offered.</summary>
    Endurance = 4
}

public static class RunTypes
{
    public const int StandardSlotCount = 10;
    public const int LiteSlotCount = 5;
    public const int SprintSlotCount = 3;
    public const int MarathonSlotCount = 5;
    public const int EnduranceSlotCount = 7;

    public const int MinLiveSlotCount = StandardSlotCount;
    public const int MaxLiveSlotCount = StandardSlotCount;

    public static readonly RunType[] Live = [RunType.Standard];

    public static readonly RunType[] Legacy =
        [RunType.Sprint, RunType.Marathon, RunType.Endurance, RunType.Lite];

    public static bool IsLive(this RunType runType) =>
        runType == RunType.Standard;

    public static bool IsLegacy(this RunType runType) =>
        runType != RunType.Standard;

    /// <summary>
    /// Single source of truth for how many games a run of this type holds.
    /// Everything that draws "x/N" or decides a run is finished derives from here.
    /// </summary>
    public static int SlotCount(this RunType runType) => runType switch
    {
        RunType.Sprint => SprintSlotCount,
        RunType.Marathon => MarathonSlotCount,
        RunType.Endurance => EnduranceSlotCount,
        RunType.Lite => LiteSlotCount,
        _ => StandardSlotCount
    };

    public static string DisplayName(this RunType runType) =>
        runType == RunType.Standard ? "10 games" : runType.ToString();

    /// <summary>
    /// Far enough that a DNF is a deep run: 70% of the lineup, or last-minus-one
    /// on a three-game legacy run.
    /// </summary>
    public static bool IsDeepProgress(this RunType runType, int slotsCompleted)
    {
        var n = runType.SlotCount();
        var need = n <= 3 ? n - 1 : (int)Math.Ceiling(n * 0.7);
        return slotsCompleted >= need;
    }

    /// <summary>
    /// Parses a client-supplied run type, defaulting to the 10-game run when
    /// omitted. Rejects undefined values — plain Enum.TryParse would happily
    /// turn "99" into an out-of-range RunType.
    /// </summary>
    public static bool TryParse(string? value, out RunType runType)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            runType = RunType.Standard;
            return true;
        }

        return Enum.TryParse(value, ignoreCase: true, out runType)
               && Enum.IsDefined(runType);
    }
}
