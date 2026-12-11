using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using GodGamerGauntlet.Api.Data;
using GodGamerGauntlet.Api.Models;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace GodGamerGauntlet.Api.Tests;

/// <summary>
/// Phase 9: the global arena. Score = sum of beaten slots' BaseDifficulty;
/// equal scores favor the faster gauntlet clock; run types never mix.
/// </summary>
public class ArenaTests : IClassFixture<CourtApiFactory>
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly CourtApiFactory _factory;

    public ArenaTests(CourtApiFactory factory) => _factory = factory;

    private sealed record AuthResponse(string Token, AuthUser User);
    private sealed record AuthUser(Guid Id, string Username);

    private async Task<(Guid UserId, string Username)> RegisterAsync(string prefix)
    {
        var client = _factory.CreateClient();
        var username = $"{prefix}_{Guid.NewGuid():N}"[..20];
        var response = await client.PostAsJsonAsync(
            "/api/auth/register",
            new { username, email = $"{username}@test.local", password = "hunter2hunter2" });
        response.EnsureSuccessStatusCode();
        var auth = await response.Content.ReadFromJsonAsync<AuthResponse>(Json);
        return (auth!.User.Id, auth.User.Username);
    }

    /// <summary>A finished gauntlet with one Won slot per difficulty given.</summary>
    private static Run MakeClear(
        Guid userId, RunType runType, long elapsedMs, DateTime endTime, params Game[] beaten)
    {
        var run = new Run
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            StartTime = endTime.AddHours(-2),
            EndTime = endTime,
            Status = RunStatus.Completed,
            RunType = runType,
            TimerStatus = "finished",
            TimerElapsedMs = elapsedMs,
        };
        for (var i = 0; i < beaten.Length; i++)
        {
            run.Slots.Add(new RunSlot
            {
                Id = Guid.NewGuid(),
                GameId = beaten[i].Id,
                Position = i + 1,
                Status = RunSlotStatus.Won,
                SplitTimeMs = (i + 1) * 600_000,
            });
        }
        return run;
    }

    [Fact]
    public async Task Scores_sum_beaten_difficulty_ties_favor_the_faster_clock_and_types_stay_separate()
    {
        var (slowId, slowName) = await RegisterAsync("arena_slow");
        var (fastId, fastName) = await RegisterAsync("arena_fast");
        var (untimedId, untimedName) = await RegisterAsync("arena_notime");
        var (liteId, liteName) = await RegisterAsync("arena_lite");
        var names = new[] { slowName, fastName, untimedName, liteName };

        Guid fastRunId;
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

            var fast = await db.Users.FindAsync(fastId);
            fast!.AvatarUrl = "https://cdn.test/fast.png";

            var g60 = new Game { Id = Guid.NewGuid(), Title = "Arena Sixty", Thumb = "https://cdn.test/60.jpg", BaseDifficulty = 60 };
            var g40 = new Game { Id = Guid.NewGuid(), Title = "Arena Forty", BaseDifficulty = 40 };
            var g99 = new Game { Id = Guid.NewGuid(), Title = "Arena NinetyNine", BaseDifficulty = 99 };
            db.AddRange(g60, g40, g99);

            var end = DateTime.UtcNow.AddDays(-1);
            // Identical 100-point lineups; the clock decides the podium.
            var slowRun = MakeClear(slowId, RunType.Standard, 5_000_000, end.AddMinutes(3), g60, g40);
            var fastRun = MakeClear(fastId, RunType.Standard, 4_000_000, end.AddMinutes(1), g60, g40);
            // Same score but the timer was never used: loses every tie.
            var untimedRun = MakeClear(untimedId, RunType.Standard, 0, end.AddMinutes(9), g60, g40);
            // A monster Lite score must never leak onto the Standard board.
            var liteRun = MakeClear(liteId, RunType.Lite, 1_000_000, end, g99, g60, g40);
            fastRunId = fastRun.Id;

            db.AddRange(slowRun, fastRun, untimedRun, liteRun);
            await db.SaveChangesAsync();
        }

        var client = _factory.CreateClient();
        var standard = JsonDocument.Parse(await (await client.GetAsync(
                "/api/leaderboard?runType=Standard&limit=50"))
            .Content.ReadAsStringAsync()).RootElement;

        var ours = standard.EnumerateArray()
            .Where(e => names.Contains(e.GetProperty("streamerName").GetString()))
            .ToArray();

        // Only the three Standard clears, ranked fast → slow → untimed.
        Assert.Equal(
            new[] { fastName, slowName, untimedName },
            ours.Select(e => e.GetProperty("streamerName").GetString()).ToArray());

        var winner = ours[0];
        Assert.Equal(fastRunId, winner.GetProperty("runId").GetGuid());
        Assert.Equal(100, winner.GetProperty("totalScore").GetDouble());
        Assert.Equal(4_000_000, winner.GetProperty("elapsedMs").GetInt64());
        Assert.Equal("https://cdn.test/fast.png", winner.GetProperty("avatarUrl").GetString());

        // The inspect-wheel payload: drafted lineup in slot order with splits.
        var wheel = winner.GetProperty("games").EnumerateArray().ToArray();
        Assert.Equal(2, wheel.Length);
        Assert.Equal("Arena Sixty", wheel[0].GetProperty("title").GetString());
        Assert.Equal(60, wheel[0].GetProperty("baseDifficulty").GetInt32());
        Assert.Equal("Won", wheel[0].GetProperty("status").GetString());
        Assert.Equal(600_000, wheel[0].GetProperty("splitTimeMs").GetInt64());
        Assert.Equal(2, wheel[1].GetProperty("position").GetInt32());

        // Type isolation, both directions.
        var lite = JsonDocument.Parse(await (await client.GetAsync(
                "/api/leaderboard?runType=Lite&limit=50"))
            .Content.ReadAsStringAsync()).RootElement;
        var liteOurs = lite.EnumerateArray()
            .Where(e => names.Contains(e.GetProperty("streamerName").GetString()))
            .ToArray();
        var liteEntry = Assert.Single(liteOurs);
        Assert.Equal(liteName, liteEntry.GetProperty("streamerName").GetString());
        Assert.Equal(199, liteEntry.GetProperty("totalScore").GetDouble());
    }

    [Fact]
    public async Task Marathon_and_sprint_boards_stay_separate()
    {
        var (marathonId, marathonName) = await RegisterAsync("arena_mar");
        var (sprintId, sprintName) = await RegisterAsync("arena_spr");

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var g60 = new Game { Id = Guid.NewGuid(), Title = "Sep Sixty", BaseDifficulty = 60 };
            var g40 = new Game { Id = Guid.NewGuid(), Title = "Sep Forty", BaseDifficulty = 40 };
            var g50 = new Game { Id = Guid.NewGuid(), Title = "Sep Fifty", BaseDifficulty = 50 };
            db.AddRange(g60, g40, g50);
            var end = DateTime.UtcNow.AddDays(-2);
            db.Add(MakeClear(marathonId, RunType.Marathon, 3_000_000, end, g60, g40, g50));
            db.Add(MakeClear(sprintId, RunType.Sprint, 1_000_000, end, g60, g40, g50));
            await db.SaveChangesAsync();
        }

        var client = _factory.CreateClient();
        var marathon = JsonDocument.Parse(await (await client.GetAsync(
                "/api/leaderboard?runType=Marathon&limit=50"))
            .Content.ReadAsStringAsync()).RootElement;
        Assert.Contains(marathon.EnumerateArray(), e => e.GetProperty("streamerName").GetString() == marathonName);
        Assert.DoesNotContain(marathon.EnumerateArray(), e => e.GetProperty("streamerName").GetString() == sprintName);

        var sprint = JsonDocument.Parse(await (await client.GetAsync(
                "/api/leaderboard?runType=Sprint&limit=50"))
            .Content.ReadAsStringAsync()).RootElement;
        Assert.Contains(sprint.EnumerateArray(), e => e.GetProperty("streamerName").GetString() == sprintName);
        Assert.DoesNotContain(sprint.EnumerateArray(), e => e.GetProperty("streamerName").GetString() == marathonName);
    }

    [Fact]
    public async Task Attempt_lists_follow_games_cleared_on_ten_game_runs()
    {
        var (fastId, fastName) = await RegisterAsync("att_fast");
        var (slowId, slowName) = await RegisterAsync("att_slow");
        var (shortId, shortName) = await RegisterAsync("att_one");
        var (sprintId, sprintName) = await RegisterAsync("att_spr");

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var games = Enumerable.Range(0, 10)
                .Select(i => new Game
                {
                    Id = Guid.NewGuid(),
                    Title = $"Attempt Game {i}",
                    BaseDifficulty = 10 + i,
                })
                .ToArray();
            db.AddRange(games);
            var end = DateTime.UtcNow.AddDays(-1);
            db.Add(MakeAttempt(fastId, RunStatus.Failed, 1_000_000, end, 2, games));
            db.Add(MakeAttempt(slowId, RunStatus.Failed, 4_000_000, end.AddMinutes(5), 2, games));
            db.Add(MakeAttempt(fastId, RunStatus.Failed, 0, end.AddMinutes(8), 2, games));
            db.Add(MakeAttempt(shortId, RunStatus.Failed, 500_000, end, 1, games));
            db.Add(MakeClear(sprintId, RunType.Sprint, 100_000, end, games[0], games[1], games[2]));
            await db.SaveChangesAsync();
        }

        var client = _factory.CreateClient();
        var two = JsonDocument.Parse(await (await client.GetAsync(
                "/api/leaderboard/attempts?cleared=2&limit=50"))
            .Content.ReadAsStringAsync()).RootElement;
        var names = two.EnumerateArray()
            .Select(entry => entry.GetProperty("streamerName").GetString())
            .Where(name => name is not null && name.StartsWith("att_", StringComparison.Ordinal))
            .ToArray();
        Assert.Equal(new[] { fastName, slowName, fastName }, names);
        Assert.Equal(1_000_000, two.EnumerateArray().First(entry =>
            entry.GetProperty("streamerName").GetString() == fastName).GetProperty("elapsedMs").GetInt64());
        Assert.DoesNotContain(two.EnumerateArray(), entry =>
            entry.GetProperty("streamerName").GetString() == sprintName);

        var one = JsonDocument.Parse(await (await client.GetAsync(
                "/api/leaderboard/attempts?cleared=1&limit=50"))
            .Content.ReadAsStringAsync()).RootElement;
        Assert.Contains(one.EnumerateArray(), entry =>
            entry.GetProperty("streamerName").GetString() == shortName);
        Assert.DoesNotContain(one.EnumerateArray(), entry =>
            entry.GetProperty("streamerName").GetString() == fastName);

        var lists = JsonDocument.Parse(await (await client.GetAsync(
                "/api/leaderboard/attempts/lists?limit=5"))
            .Content.ReadAsStringAsync()).RootElement;
        var ours = lists.EnumerateArray()
            .Where(list => list.GetProperty("attempts").EnumerateArray().Any(entry =>
                (entry.GetProperty("streamerName").GetString() ?? "").StartsWith("att_", StringComparison.Ordinal)))
            .Select(list => list.GetProperty("gamesCleared").GetInt32())
            .ToArray();
        Assert.Equal(new[] { 2, 1 }, ours);

        var rejected = await client.GetAsync("/api/leaderboard/attempts?cleared=0");
        Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
    }

    /// <summary>A finished 10-game run with the first <paramref name="won"/> slots beaten.</summary>
    private static Run MakeAttempt(
        Guid userId, RunStatus status, long elapsedMs, DateTime endTime, int won, Game[] games)
    {
        var run = new Run
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            StartTime = endTime.AddHours(-2),
            EndTime = endTime,
            Status = status,
            RunType = RunType.Standard,
            TimerStatus = "finished",
            TimerElapsedMs = elapsedMs,
        };
        for (var i = 0; i < games.Length; i++)
        {
            var slotStatus = i < won
                ? RunSlotStatus.Won
                : i == won && status == RunStatus.Failed
                    ? RunSlotStatus.Lost
                    : RunSlotStatus.Pending;
            run.Slots.Add(new RunSlot
            {
                Id = Guid.NewGuid(),
                GameId = games[i].Id,
                Position = i + 1,
                Status = slotStatus,
                SplitTimeMs = slotStatus == RunSlotStatus.Won ? (i + 1) * 100_000 : null,
            });
        }
        return run;
    }

    [Fact]
    public async Task Initialize_accepts_ten_games_and_rejects_shorter_lengths()
    {
        var client = _factory.CreateClient();
        var username = $"init_{Guid.NewGuid():N}"[..20];
        var register = await client.PostAsJsonAsync(
            "/api/auth/register",
            new { username, email = $"{username}@test.local", password = "hunter2hunter2" });
        register.EnsureSuccessStatusCode();
        var auth = await register.Content.ReadFromJsonAsync<AuthResponse>(Json);
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", auth!.Token);

        var gamesJson = JsonDocument.Parse(await (await client.GetAsync("/api/games"))
            .Content.ReadAsStringAsync()).RootElement;
        var ids = gamesJson.EnumerateArray()
            .Select(g => g.GetProperty("id").GetGuid())
            .Take(10)
            .ToList();
        Assert.Equal(10, ids.Count);

        var sprint = await client.PostAsJsonAsync(
            "/api/runs/initialize",
            new { gameIds = ids, runType = "Sprint" });
        Assert.Equal(HttpStatusCode.BadRequest, sprint.StatusCode);

        var shortRun = await client.PostAsJsonAsync(
            "/api/runs/initialize",
            new { gameIds = ids.Take(9).ToList(), runType = "Standard" });
        Assert.Equal(HttpStatusCode.BadRequest, shortRun.StatusCode);

        var ok = await client.PostAsJsonAsync(
            "/api/runs/initialize",
            new { gameIds = ids, runType = "Standard" });
        ok.EnsureSuccessStatusCode();
        var created = JsonDocument.Parse(await ok.Content.ReadAsStringAsync()).RootElement;
        Assert.Equal(10, created.GetProperty("totalSlots").GetInt32());
        Assert.Equal("Standard", created.GetProperty("runType").GetString());
    }
}
