using GodGamerGauntlet.Api.Contracts;
using GodGamerGauntlet.Api.Data;
using GodGamerGauntlet.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace GodGamerGauntlet.Api.Services;

public class RecordBook(AppDbContext context) : IRecordBook
{
    public async Task<IReadOnlyList<LeaderboardEntryDto>> GetBoardAsync(
        RunType runType,
        int limit,
        CancellationToken cancellationToken = default,
        string? season = null)
    {
        if (!Seasons.TryRange(season, out var start, out var end))
        {
            start = null;
            end = null;
        }

        var board = await LoadBoardAsync(runType, cancellationToken, start, end);
        var page = board.Take(Math.Clamp(limit, 1, 50)).ToList();
        var wheels = await LoadWheelsAsync(page.Select(p => p.RunId), cancellationToken);
        return page
            .Select(pb => ToEntry(pb, wheels.GetValueOrDefault(pb.RunId)))
            .ToList();
    }

    /// <summary>
    /// The drafted lineups behind a page of board entries, for the arena's
    /// "inspect wheel" modal. One query for the whole page.
    /// </summary>
    private async Task<Dictionary<Guid, IReadOnlyList<ArenaSlotDto>>> LoadWheelsAsync(
        IEnumerable<Guid> runIds,
        CancellationToken cancellationToken)
    {
        var ids = runIds.ToList();
        var slots = await context.RunSlots
            .AsNoTracking()
            .Where(s => ids.Contains(s.RunId))
            .Select(s => new
            {
                s.RunId,
                s.Position,
                Title = s.Game!.Title,
                s.Game.Thumb,
                s.Game.BaseDifficulty,
                s.Status,
                s.SplitTimeMs,
            })
            .ToListAsync(cancellationToken);

        return slots
            .GroupBy(s => s.RunId)
            .ToDictionary(
                g => g.Key,
                g => (IReadOnlyList<ArenaSlotDto>)g
                    .OrderBy(s => s.Position)
                    .Select(s => new ArenaSlotDto(
                        s.Position,
                        s.Title,
                        s.Thumb,
                        s.BaseDifficulty,
                        s.Status.ToString(),
                        s.SplitTimeMs))
                    .ToList());
    }

    public async Task<IReadOnlyList<LeaderboardEntryDto>> GetSurvivalBoardAsync(
        RunType runType,
        int limit,
        CancellationToken cancellationToken = default)
    {
        var dnfs = await context.Runs
            .AsNoTracking()
            .Where(r => r.Status == RunStatus.Failed && r.RunType == runType)
            .Select(r => new
            {
                r.Id,
                r.UserId,
                Username = r.User!.Username,
                AvatarUrl = r.User!.AvatarUrl,
                r.EndTime,
                r.TimerElapsedMs,
                Score = r.Slots
                    .Where(s => s.Status == RunSlotStatus.Won)
                    .Sum(s => (double?)s.Game!.BaseDifficulty) ?? 0,
                SlotsCompleted = r.Slots.Count(s => s.Status == RunSlotStatus.Won)
            })
            .ToListAsync(cancellationToken);

        var page = dnfs
            .GroupBy(d => d.UserId)
            .Select(g => g
                .OrderByDescending(x => x.SlotsCompleted)
                .ThenByDescending(x => x.Score)
                .ThenByDescending(x => x.EndTime)
                .First())
            .OrderByDescending(x => x.SlotsCompleted)
            .ThenByDescending(x => x.Score)
            .ThenByDescending(x => x.EndTime)
            .Take(Math.Clamp(limit, 1, 50))
            .ToList();

        var wheels = await LoadWheelsAsync(page.Select(x => x.Id), cancellationToken);

        return page
            .Select((x, index) => new LeaderboardEntryDto(
                x.Id,
                x.UserId,
                x.Username,
                x.AvatarUrl,
                x.Score,
                nameof(RunStatus.Failed),
                runType.ToString(),
                x.SlotsCompleted,
                runType.SlotCount(),
                x.TimerElapsedMs,
                x.EndTime,
                index + 1,
                wheels.GetValueOrDefault(x.Id) ?? []))
            .ToList();
    }

    public async Task<IReadOnlyList<LeaderboardEntryDto>> GetAttemptListAsync(
        int gamesCleared,
        int limit,
        CancellationToken cancellationToken = default)
    {
        if (gamesCleared < 1 || gamesCleared > RunTypes.StandardSlotCount)
            return [];

        var rows = await LoadAttemptRowsAsync(cancellationToken);
        var page = RankAttempts(rows.Where(row => row.SlotsCompleted == gamesCleared))
            .Take(Math.Clamp(limit, 1, 200))
            .ToList();
        var wheels = await LoadWheelsAsync(page.Select(row => row.Id), cancellationToken);
        return page
            .Select(row => ToAttemptEntry(row, wheels.GetValueOrDefault(row.Id)))
            .ToList();
    }

    public async Task<IReadOnlyList<AttemptListDto>> GetAttemptListsAsync(
        int perList,
        CancellationToken cancellationToken = default)
    {
        var rows = await LoadAttemptRowsAsync(cancellationToken);
        var cap = Math.Clamp(perList, 1, 50);
        var lists = new List<AttemptListDto>();
        for (var cleared = RunTypes.StandardSlotCount; cleared >= 1; cleared--)
        {
            var ranked = RankAttempts(rows.Where(row => row.SlotsCompleted == cleared)).ToList();
            if (ranked.Count == 0) continue;
            var page = ranked.Take(cap).ToList();
            var wheels = await LoadWheelsAsync(page.Select(row => row.Id), cancellationToken);
            lists.Add(new AttemptListDto(
                cleared,
                ranked.Count,
                page.Select(row => ToAttemptEntry(row, wheels.GetValueOrDefault(row.Id))).ToList()));
        }

        return lists;
    }

    public async Task<IReadOnlyList<SeasonChampionDto>> GetHallOfFameAsync(
        CancellationToken cancellationToken = default)
    {
        var byType = new Dictionary<RunType, IReadOnlyList<BoardRow>>();
        foreach (var type in Enum.GetValues<RunType>())
        {
            byType[type] = await LoadBoardRowsAsync(type, cancellationToken);
        }

        var months = byType.Values
            .SelectMany(rows => rows)
            .Where(r => r.EndTime is not null)
            .Select(r => Seasons.MonthStart(r.EndTime!.Value.ToUniversalTime()))
            .Distinct()
            .OrderByDescending(m => m)
            .Take(18)
            .ToList();

        return months
            .Select(month =>
            {
                var next = month.AddMonths(1);
                var modes = RunTypes.Live.Concat(RunTypes.Legacy)
                    .Select(type => new SeasonModeChampionDto(
                        type.ToString(),
                        ChampionInMonth(byType[type], type, month, next)))
                    .ToList();
                return new SeasonChampionDto(
                    Seasons.Key(month),
                    Seasons.Label(month),
                    modes);
            })
            .Where(s => s.Modes.Any(m => m.Entry is not null))
            .ToList();
    }

    public async Task<RunPlacementDto?> GetPlacementAsync(
        Guid runId,
        CancellationToken cancellationToken = default)
    {
        var run = await context.Runs
            .AsNoTracking()
            .Include(r => r.Slots)
            .ThenInclude(s => s.Game)
            .FirstOrDefaultAsync(r => r.Id == runId, cancellationToken);

        if (run is null || run.Status == RunStatus.Active)
        {
            return null;
        }

        if (run.RunType == RunType.Standard)
        {
            return await PlacementOnAttemptListAsync(run, cancellationToken);
        }

        var board = await LoadBoardAsync(run.RunType, cancellationToken);
        var pb = board.FirstOrDefault(p => p.UserId == run.UserId);
        var score = SlotScores.Earned(run.Slots);
        var won = run.Slots.Count(s => s.Status == RunSlotStatus.Won);
        var isClear = run.Status == RunStatus.Completed;
        var isPb = isClear && pb is not null && pb.RunId == run.Id;
        int? wouldBe = isClear
            ? WouldBeRank(board, run.UserId, score, run.EndTime)
            : null;
        var placeRank = isPb ? pb!.Rank : wouldBe;
        var (nextRank, pointsToNext, nextName) = RivalAhead(board, placeRank, score);

        return new RunPlacementDto(
            run.RunType.ToString(),
            isPb,
            isPb ? pb!.Rank : null,
            board.Count,
            wouldBe,
            board.Count > 0 ? board[0].Score : 0,
            pb?.Score,
            pb?.RunId,
            pb?.Rank,
            RunMoments.RecapTitle(
                run.Status,
                run.RunType,
                won,
                run.RunType.SlotCount(),
                isPb,
                isPb ? pb!.Rank : null,
                wouldBe),
            nextRank,
            pointsToNext,
            nextName);
    }

    public async Task<IReadOnlyDictionary<RunType, IReadOnlyList<PersonalBest>>> GetAllBoardsAsync(
        CancellationToken cancellationToken = default)
    {
        var boards = new Dictionary<RunType, IReadOnlyList<PersonalBest>>();
        foreach (var type in Enum.GetValues<RunType>())
        {
            boards[type] = await LoadBoardAsync(type, cancellationToken);
        }
        return boards;
    }

    public async Task<UserProfileDto?> GetProfileAsync(
        string username,
        Guid? viewerId = null,
        CancellationToken cancellationToken = default)
    {
        var user = await context.Users
            .AsNoTracking()
            .Include(u => u.StreamLinks)
            .FirstOrDefaultAsync(
                u => u.Username.ToLower() == username.ToLower(),
                cancellationToken);
        if (user is null) return null;

        var boards = await GetAllBoardsAsync(cancellationToken);

        var allRuns = await context.Runs
            .AsNoTracking()
            .Include(r => r.Slots)
            .ThenInclude(s => s.Game)
            .Where(r => r.UserId == user.Id)
            .ToListAsync(cancellationToken);

        var finished = allRuns.Where(r => r.Status != RunStatus.Active).ToList();
        var liveRun = allRuns
            .Where(r => r.Status == RunStatus.Active)
            .OrderByDescending(r => r.StartTime)
            .FirstOrDefault();

        var ordered = finished
            .OrderByDescending(r => r.EndTime)
            .Select(r =>
            {
                var slots = r.Slots.OrderBy(s => s.Position).ToList();
                return new FinishedSlice(
                    r.Id,
                    r.Status,
                    r.RunType,
                    r.EndTime,
                    SlotScores.Earned(slots),
                    slots.Count(s => s.Status == RunSlotStatus.Won),
                    r.TimerElapsedMs,
                    slots.Select(s => s.Status.ToString()).ToList(),
                    slots.Select(s => s.Game?.Title ?? "Unknown game").ToList(),
                    slots.Select(s => s.Game?.Thumb).ToList());
            })
            .ToList();

        var firstClearIds = ordered
            .Where(r => r.Status == RunStatus.Completed)
            .GroupBy(r => r.RunType)
            .Select(g => g.OrderBy(r => r.EndTime).First().Id)
            .ToHashSet();

        var runs = ordered
            .Select(run => ToProfileRun(run, user.Id, boards, firstClearIds))
            .ToList();

        var titles = EarnedTitles(boards, user.Id, ordered);

        return new UserProfileDto(
            user.Id,
            user.Username,
            user.AvatarUrl,
            user.CreatedAt,
            ordered.Count == 0 ? null : ordered[0].EndTime,
            ordered.Count,
            ordered.Count(r => r.Status == RunStatus.Completed),
            ordered.Count(r => r.Status == RunStatus.Failed),
            ordered.Sum(r => r.SlotsCompleted),
            titles.FirstOrDefault(),
            titles,
            Catalog(finished, RunSlotStatus.Won),
            Catalog(finished, RunSlotStatus.Lost),
            BuildMode(ordered, RunType.Sprint, boards[RunType.Sprint], user.Id),
            BuildMode(ordered, RunType.Marathon, boards[RunType.Marathon], user.Id),
            BuildMode(ordered, RunType.Endurance, boards[RunType.Endurance], user.Id),
            BuildMode(ordered, RunType.Standard, boards[RunType.Standard], user.Id),
            BuildMode(ordered, RunType.Lite, boards[RunType.Lite], user.Id),
            runs,
            StreamLinkDto.FromUser(user),
            ToLive(liveRun),
            viewerId is Guid viewer && viewer != user.Id
                && await context.UserFollows.AnyAsync(
                    f => f.FollowerId == viewer && f.FollowedId == user.Id,
                    cancellationToken),
            user.IsReserved,
            user.DisplayName,
            user.SrcUserId is not null);
    }

    private static ProfileLiveRunDto? ToLive(Run? run)
    {
        if (run is null) return null;

        var slots = run.Slots.OrderBy(s => s.Position).ToList();
        var current = slots.FindIndex(s => s.Status != RunSlotStatus.Won);
        if (current < 0) current = Math.Max(0, slots.Count - 1);
        var currentSlot = slots.ElementAtOrDefault(current);
        return new ProfileLiveRunDto(
            run.Id,
            run.RunType.ToString(),
            slots.Count(s => s.Status == RunSlotStatus.Won),
            run.RunType.SlotCount(),
            current + 1,
            currentSlot?.Game?.Title,
            currentSlot?.Game?.Thumb,
            run.TimerStatus,
            run.CurrentElapsedMs(DateTime.UtcNow));
    }

    /// <summary>
    /// People with an account or a gauntlet, capped so the page cannot download
    /// every imported speedrun.com runner. A search of at least two letters
    /// can still find one of those runners.
    /// </summary>
    public async Task<IReadOnlyList<PlayerCardDto>> GetDirectoryAsync(
        string? search = null,
        CancellationToken cancellationToken = default)
    {
        const int pageSize = 80;
        var term = search?.Trim();
        if (term is { Length: > 40 }) term = term[..40];
        var searching = !string.IsNullOrEmpty(term);
        if (searching && term!.Length < 2) return [];

        var usersQuery = context.Users.AsNoTracking();
        if (searching)
        {
            var lowered = term!.ToLower();
            usersQuery = usersQuery.Where(u =>
                u.Username.ToLower().Contains(lowered)
                || (u.DisplayName != null && u.DisplayName.ToLower().Contains(lowered)));
        }
        else
        {
            usersQuery = usersQuery.Where(u => !u.IsReserved || u.Runs.Any());
        }

        var users = await usersQuery
            .Select(u => new
            {
                u.Id,
                u.Username,
                u.CreatedAt,
                AttemptCount = u.Runs.Count(r => r.Status != RunStatus.Active),
                ClearCount = u.Runs.Count(r => r.Status == RunStatus.Completed),
                DnfCount = u.Runs.Count(r => r.Status == RunStatus.Failed),
                LastRunAt = u.Runs
                    .Where(r => r.Status != RunStatus.Active)
                    .Max(r => (DateTime?)r.EndTime),
            })
            .OrderByDescending(u => u.LastRunAt != null)
            .ThenByDescending(u => u.LastRunAt)
            .ThenBy(u => u.Username)
            .Take(pageSize)
            .ToListAsync(cancellationToken);

        var boards = await GetAllBoardsAsync(cancellationToken);
        var sprintRank = boards[RunType.Sprint].ToDictionary(p => p.UserId, p => p.Rank);
        var marathonRank = boards[RunType.Marathon].ToDictionary(p => p.UserId, p => p.Rank);
        var enduranceRank = boards[RunType.Endurance].ToDictionary(p => p.UserId, p => p.Rank);
        var standardRank = boards[RunType.Standard].ToDictionary(p => p.UserId, p => p.Rank);
        var liteRank = boards[RunType.Lite].ToDictionary(p => p.UserId, p => p.Rank);
        var userIds = users.Select(user => user.Id).ToList();
        var progress = await context.Runs
            .AsNoTracking()
            .Where(r => userIds.Contains(r.UserId)
                && r.RunType == RunType.Standard
                && r.Status != RunStatus.Active
                && r.Slots.Count == RunTypes.StandardSlotCount)
            .Select(r => new
            {
                r.UserId,
                Won = r.Slots.Count(s => s.Status == RunSlotStatus.Won),
            })
            .ToListAsync(cancellationToken);
        var bestCleared = progress
            .GroupBy(row => row.UserId)
            .ToDictionary(group => group.Key, group => group.Max(row => row.Won));

        return users
            .Select(user => new PlayerCardDto(
                user.Username,
                user.CreatedAt,
                user.AttemptCount,
                user.ClearCount,
                user.DnfCount,
                sprintRank.TryGetValue(user.Id, out var spr) ? spr : null,
                marathonRank.TryGetValue(user.Id, out var mr) ? mr : null,
                enduranceRank.TryGetValue(user.Id, out var er) ? er : null,
                standardRank.TryGetValue(user.Id, out var sr) ? sr : null,
                liteRank.TryGetValue(user.Id, out var lr) ? lr : null,
                user.LastRunAt,
                bestCleared.TryGetValue(user.Id, out var best) && best > 0 ? best : null))
            .ToList();
    }

    private async Task<RunPlacementDto> PlacementOnAttemptListAsync(
        Run run,
        CancellationToken cancellationToken)
    {
        var won = run.Slots.Count(s => s.Status == RunSlotStatus.Won);
        var rows = await LoadAttemptRowsAsync(cancellationToken);
        var list = RankAttempts(rows.Where(row => row.SlotsCompleted == won)).ToList();
        var mine = list.FirstOrDefault(row => row.Id == run.Id);
        var fastestOwn = list
            .Where(row => row.UserId == run.UserId && row.ElapsedMs > 0)
            .OrderBy(row => row.Rank)
            .FirstOrDefault();
        var rank = mine?.Rank;
        return new RunPlacementDto(
            won == 1 ? "1-game" : $"{won}-game",
            mine is not null && fastestOwn is not null && fastestOwn.Id == run.Id,
            rank,
            list.Count,
            rank,
            0,
            null,
            fastestOwn?.Id,
            fastestOwn?.Rank,
            RunMoments.RecapTitle(
                run.Status,
                run.RunType,
                won,
                run.RunType.SlotCount(),
                mine is not null && fastestOwn?.Id == run.Id,
                rank,
                rank),
            null,
            null,
            null);
    }

    private async Task<List<AttemptRow>> LoadAttemptRowsAsync(CancellationToken cancellationToken)
    {
        var rows = await context.Runs
            .AsNoTracking()
            .Where(r => r.RunType == RunType.Standard && r.Status != RunStatus.Active)
            .Where(r => r.Slots.Count == RunTypes.StandardSlotCount)
            .Select(r => new
            {
                r.Id,
                r.UserId,
                Username = r.User!.Username,
                AvatarUrl = r.User!.AvatarUrl,
                r.EndTime,
                r.Status,
                r.TimerElapsedMs,
                Score = r.Slots
                    .Where(s => s.Status == RunSlotStatus.Won)
                    .Sum(s => (double?)s.Game!.BaseDifficulty) ?? 0,
                SlotsCompleted = r.Slots.Count(s => s.Status == RunSlotStatus.Won),
            })
            .ToListAsync(cancellationToken);

        return rows
            .Where(row => row.SlotsCompleted is >= 1 and <= RunTypes.StandardSlotCount)
            .Select(row => new AttemptRow(
                row.Id,
                row.UserId,
                row.Username,
                row.AvatarUrl,
                row.EndTime,
                row.Score,
                row.SlotsCompleted,
                row.TimerElapsedMs,
                row.Status,
                0))
            .ToList();
    }

    private static IEnumerable<AttemptRow> RankAttempts(IEnumerable<AttemptRow> rows) =>
        rows
            .OrderBy(row => row.ElapsedMs > 0 ? row.ElapsedMs : long.MaxValue)
            .ThenBy(row => row.EndTime ?? DateTime.MaxValue)
            .Select((row, index) => row with { Rank = index + 1 });

    private static LeaderboardEntryDto ToAttemptEntry(
        AttemptRow row,
        IReadOnlyList<ArenaSlotDto>? games = null) =>
        new(
            row.Id,
            row.UserId,
            row.Username,
            row.AvatarUrl,
            row.Score,
            row.Status.ToString(),
            nameof(RunType.Standard),
            row.SlotsCompleted,
            RunTypes.StandardSlotCount,
            row.ElapsedMs,
            row.EndTime,
            row.Rank,
            games ?? []);

    private async Task<IReadOnlyList<PersonalBest>> LoadBoardAsync(
        RunType runType,
        CancellationToken cancellationToken,
        DateTime? seasonStart = null,
        DateTime? seasonEnd = null)
    {
        var rows = await LoadBoardRowsAsync(runType, cancellationToken, seasonStart, seasonEnd);
        return RankPbs(rows, runType);
    }

    private async Task<IReadOnlyList<BoardRow>> LoadBoardRowsAsync(
        RunType runType,
        CancellationToken cancellationToken,
        DateTime? seasonStart = null,
        DateTime? seasonEnd = null)
    {
        var query = context.Runs
            .AsNoTracking()
            .Where(r => r.Status == RunStatus.Completed && r.RunType == runType);

        if (seasonStart is not null && seasonEnd is not null)
        {
            query = query.Where(r => r.EndTime >= seasonStart && r.EndTime < seasonEnd);
        }

        var clears = await query
            .Select(r => new
            {
                r.Id,
                r.UserId,
                Username = r.User!.Username,
                AvatarUrl = r.User!.AvatarUrl,
                r.EndTime,
                r.TimerElapsedMs,
                Score = r.Slots
                    .Where(s => s.Status == RunSlotStatus.Won)
                    .Sum(s => (double?)s.Game!.BaseDifficulty) ?? 0,
                SlotsCompleted = r.Slots.Count(s => s.Status == RunSlotStatus.Won)
            })
            .ToListAsync(cancellationToken);

        return clears
            .Select(c => new BoardRow(
                c.Id,
                c.UserId,
                c.Username,
                c.AvatarUrl,
                c.EndTime,
                c.Score,
                c.SlotsCompleted,
                c.TimerElapsedMs))
            .ToList();
    }

    /// <summary>
    /// Tiebreak key: equal scores favor the faster gauntlet clock. Runs that
    /// never used the timer (0 ms) lose ties to any timed run.
    /// </summary>
    private static long TieBreakElapsed(BoardRow row) =>
        row.ElapsedMs > 0 ? row.ElapsedMs : long.MaxValue;

    private static IReadOnlyList<PersonalBest> RankPbs(
        IReadOnlyList<BoardRow> clears,
        RunType runType) =>
        clears
            .GroupBy(c => c.UserId)
            .Select(g => g
                .OrderByDescending(x => x.Score)
                .ThenBy(TieBreakElapsed)
                .ThenByDescending(x => x.EndTime)
                .First())
            .OrderByDescending(x => x.Score)
            .ThenBy(TieBreakElapsed)
            .ThenByDescending(x => x.EndTime)
            .Select((x, index) => new PersonalBest(
                x.Id,
                x.UserId,
                x.Username,
                x.AvatarUrl,
                runType,
                x.Score,
                x.SlotsCompleted,
                x.ElapsedMs,
                x.EndTime,
                index + 1))
            .ToList();

    /// <summary>
    /// Rank of <paramref name="score"/> if it replaced this user's current PB
    /// (or were their first Clear).
    /// </summary>
    public static int WouldBeRank(
        IReadOnlyList<PersonalBest> board,
        Guid userId,
        double score,
        DateTime? endTime)
    {
        var better = board.Count(p =>
            p.UserId != userId && RanksAhead(p.Score, p.EndTime, score, endTime));
        return better + 1;
    }

    private static bool RanksAhead(
        double otherScore,
        DateTime? otherEnd,
        double score,
        DateTime? endTime)
    {
        if (otherScore > score) return true;
        if (otherScore < score) return false;
        return (otherEnd ?? DateTime.MinValue) > (endTime ?? DateTime.MinValue);
    }

    private static LeaderboardEntryDto ToEntry(
        PersonalBest pb, IReadOnlyList<ArenaSlotDto>? games = null) =>
        new(
            pb.RunId,
            pb.UserId,
            pb.Username,
            pb.AvatarUrl,
            pb.Score,
            nameof(RunStatus.Completed),
            pb.RunType.ToString(),
            pb.SlotsCompleted,
            pb.RunType.SlotCount(),
            pb.ElapsedMs,
            pb.EndTime,
            pb.Rank,
            games ?? []);

    private static ProfileRunDto ToProfileRun(
        FinishedSlice run,
        Guid userId,
        IReadOnlyDictionary<RunType, IReadOnlyList<PersonalBest>> boards,
        HashSet<Guid> firstClearIds)
    {
        var board = boards[run.RunType];
        var pb = board.FirstOrDefault(p => p.UserId == userId);
        var isClear = run.Status == RunStatus.Completed;
        var isPb = isClear && pb is not null && pb.RunId == run.Id;
        return new ProfileRunDto(
            run.Id,
            run.Status.ToString(),
            run.RunType.ToString(),
            run.EndTime,
            run.Score,
            run.SlotsCompleted,
            run.RunType.SlotCount(),
            isPb ? pb!.Rank : null,
            isClear ? WouldBeRank(board, userId, run.Score, run.EndTime) : null,
            run.ElapsedMs,
            run.SlotStatuses,
            run.SlotTitles,
            run.SlotThumbs,
            RunMoments.For(
                run.Status,
                run.RunType,
                run.SlotsCompleted,
                run.RunType.SlotCount(),
                isPb,
                firstClearIds.Contains(run.Id)));
    }

    private static ProfileModeDto BuildMode(
        IReadOnlyList<FinishedSlice> finished,
        RunType runType,
        IReadOnlyList<PersonalBest> board,
        Guid userId)
    {
        var ofType = finished.Where(r => r.RunType == runType).ToList();
        var furthest = ofType
            .OrderByDescending(r => r.SlotsCompleted)
            .ThenByDescending(r => r.EndTime)
            .FirstOrDefault();
        var pb = board.FirstOrDefault(p => p.UserId == userId);

        return new ProfileModeDto(
            ofType.Count,
            ofType.Count(r => r.Status == RunStatus.Completed),
            ofType.Count(r => r.Status == RunStatus.Failed),
            ofType.Sum(r => r.SlotsCompleted),
            furthest?.SlotsCompleted ?? 0,
            runType.SlotCount(),
            pb is null ? null : ToBoardCard(pb, board));
    }

    private static ProfileBoardDto ToBoardCard(
        PersonalBest pb,
        IReadOnlyList<PersonalBest> board)
    {
        var (nextRank, points, name) = RivalAhead(board, pb.Rank, pb.Score);
        return new ProfileBoardDto(
            pb.Rank,
            pb.Score,
            pb.RunId,
            board.Count,
            nextRank,
            points,
            name);
    }

    private static (int? NextRank, double? PointsToNext, string? NextUsername) RivalAhead(
        IReadOnlyList<PersonalBest> board,
        int? rank,
        double score)
    {
        if (rank is null or <= 1 || board.Count == 0) return (null, rank == 1 ? 0 : null, null);
        var above = board.FirstOrDefault(p => p.Rank == rank.Value - 1);
        if (above is null) return (null, null, null);
        return (above.Rank, above.Score - score, above.Username);
    }

    private static LeaderboardEntryDto? ChampionInMonth(
        IReadOnlyList<BoardRow> clears,
        RunType runType,
        DateTime monthStart,
        DateTime monthEnd)
    {
        var inMonth = clears
            .Where(c => c.EndTime >= monthStart && c.EndTime < monthEnd)
            .ToList();
        if (inMonth.Count == 0) return null;
        var champ = RankPbs(inMonth, runType)[0];
        return ToEntry(champ);
    }

    private static IReadOnlyList<ProfileGameDto> Catalog(
        IReadOnlyList<Run> runs,
        RunSlotStatus status) =>
        runs
            .SelectMany(r => r.Slots.Where(s => s.Status == status && s.Game is not null))
            .GroupBy(s => s.GameId)
            .Select(g =>
            {
                var game = g.First().Game!;
                return new ProfileGameDto(g.Key, game.Title, game.Thumb, g.Count());
            })
            .OrderByDescending(x => x.Count)
            .ThenBy(x => x.Title, StringComparer.OrdinalIgnoreCase)
            .Take(8)
            .ToList();

    private static IReadOnlyList<string> EarnedTitles(
        IReadOnlyDictionary<RunType, IReadOnlyList<PersonalBest>> boards,
        Guid userId,
        IReadOnlyList<FinishedSlice> runs)
    {
        var titles = new List<string>();
        var marathonPb = boards[RunType.Marathon].FirstOrDefault(p => p.UserId == userId);
        var sprintPb = boards[RunType.Sprint].FirstOrDefault(p => p.UserId == userId);
        var endurancePb = boards[RunType.Endurance].FirstOrDefault(p => p.UserId == userId);
        var std = boards[RunType.Standard].FirstOrDefault(p => p.UserId == userId);
        var litePb = boards[RunType.Lite].FirstOrDefault(p => p.UserId == userId);

        if (endurancePb?.Rank == 1) titles.Add("God Gamer");
        else if (marathonPb?.Rank == 1) titles.Add("God Gamer");
        else if (std?.Rank == 1) titles.Add("God Gamer");

        if (sprintPb?.Rank == 1) titles.Add("Sprint Champion");
        if (marathonPb?.Rank == 1 && endurancePb?.Rank != 1) titles.Add("Marathon Champion");
        if (endurancePb?.Rank == 1) titles.Add("Endurance Champion");
        if (litePb?.Rank == 1) titles.Add("Lite Champion");
        if (marathonPb is { Rank: <= 3 } || endurancePb is { Rank: <= 3 } || std is { Rank: <= 3 })
            titles.Add("Podium");

        foreach (var type in RunTypes.Live.Concat(RunTypes.Legacy))
        {
            if (runs.Any(r => r.Status == RunStatus.Completed && r.RunType == type))
                titles.Add($"{type.DisplayName()} Clear");
        }

        if (runs.Any(r => r.RunType.IsDeepProgress(r.SlotsCompleted)))
            titles.Add("Deep Run");
        if (runs.Any(r => r.Status == RunStatus.Failed && r.SlotsCompleted == 0))
            titles.Add("First Blood");
        if (runs.Count > 0 && titles.Count == 0) titles.Add("Challenger");
        return titles;
    }

    private sealed record BoardRow(
        Guid Id,
        Guid UserId,
        string Username,
        string? AvatarUrl,
        DateTime? EndTime,
        double Score,
        int SlotsCompleted,
        long ElapsedMs);

    private sealed record AttemptRow(
        Guid Id,
        Guid UserId,
        string Username,
        string? AvatarUrl,
        DateTime? EndTime,
        double Score,
        int SlotsCompleted,
        long ElapsedMs,
        RunStatus Status,
        int Rank);

    private sealed record FinishedSlice(
        Guid Id,
        RunStatus Status,
        RunType RunType,
        DateTime? EndTime,
        double Score,
        int SlotsCompleted,
        long ElapsedMs,
        IReadOnlyList<string> SlotStatuses,
        IReadOnlyList<string> SlotTitles,
        IReadOnlyList<string?> SlotThumbs);
}
