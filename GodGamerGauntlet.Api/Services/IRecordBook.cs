using GodGamerGauntlet.Api.Contracts;
using GodGamerGauntlet.Api.Models;

namespace GodGamerGauntlet.Api.Services;

public interface IRecordBook
{
    Task<IReadOnlyList<LeaderboardEntryDto>> GetBoardAsync(
        RunType runType,
        int limit,
        CancellationToken cancellationToken = default,
        string? season = null);

    Task<IReadOnlyList<LeaderboardEntryDto>> GetSurvivalBoardAsync(
        RunType runType,
        int limit,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Every finished 10-game attempt that cleared exactly <paramref name="gamesCleared"/>
    /// games, fastest clock first. Untimed attempts sort last.
    /// </summary>
    Task<IReadOnlyList<LeaderboardEntryDto>> GetAttemptListAsync(
        int gamesCleared,
        int limit,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// The 1–10 lists that already have an attempt, from 10 games cleared down to 1.
    /// </summary>
    Task<IReadOnlyList<AttemptListDto>> GetAttemptListsAsync(
        int perList,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<SeasonChampionDto>> GetHallOfFameAsync(
        CancellationToken cancellationToken = default);

    Task<RunPlacementDto?> GetPlacementAsync(
        Guid runId,
        CancellationToken cancellationToken = default);

    /// <summary>Live and legacy PB maps keyed by run type, for stamping a page of posts.</summary>
    Task<IReadOnlyDictionary<RunType, IReadOnlyList<PersonalBest>>> GetAllBoardsAsync(
        CancellationToken cancellationToken = default);

    Task<UserProfileDto?> GetProfileAsync(
        string username,
        Guid? viewerId = null,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<PlayerCardDto>> GetDirectoryAsync(
        string? search = null,
        CancellationToken cancellationToken = default);
}

public record PersonalBest(
    Guid RunId,
    Guid UserId,
    string Username,
    string? AvatarUrl,
    RunType RunType,
    double Score,
    int SlotsCompleted,
    long ElapsedMs,
    DateTime? EndTime,
    int Rank);
