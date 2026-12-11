using GodGamerGauntlet.Api.Models;

namespace GodGamerGauntlet.Api.Services;

public static class RunMoments
{
    public static IReadOnlyList<string> For(
        RunStatus status,
        RunType runType,
        int slotsCompleted,
        int totalSlots,
        bool isPersonalBest,
        bool isFirstClear)
    {
        var moments = new List<string>();
        if (isPersonalBest) moments.Add("New PB");
        if (isFirstClear)
        {
            moments.Add(runType == RunType.Standard
                ? "First Clear"
                : $"First {runType.DisplayName()} Clear");
        }

        if (status == RunStatus.Failed)
        {
            var stoppedOn = Math.Min(slotsCompleted + 1, totalSlots);
            if (runType == RunType.Standard)
                moments.Add($"Cleared {slotsCompleted} of {totalSlots}");
            moments.Add($"Died on game {stoppedOn}");
            if (runType.IsDeepProgress(slotsCompleted))
            {
                moments.Add("Deep DNF");
            }
        }

        return moments;
    }

    public static string RecapTitle(
        RunStatus status,
        RunType runType,
        int slotsCompleted,
        int totalSlots,
        bool isPersonalBest,
        int? boardRank,
        int? wouldBeRank)
    {
        if (runType == RunType.Standard)
        {
            if (status == RunStatus.Completed && boardRank is int place)
                return $"Cleared {totalSlots} · #{place}";
            return $"Cleared {slotsCompleted} of {totalSlots}";
        }

        var mode = runType.DisplayName();
        if (status == RunStatus.Failed)
        {
            var stoppedOn = Math.Min(slotsCompleted + 1, totalSlots);
            return $"{mode} DNF · stopped on game {stoppedOn} of {totalSlots}";
        }

        if (isPersonalBest && boardRank is int rank)
        {
            return $"{mode} Clear · #{rank}";
        }

        if (wouldBeRank is int would)
        {
            return $"{mode} Clear · would #{would}";
        }

        return $"{mode} Clear";
    }
}
