using System.Reflection;
using System.Text.Json;

namespace GodGamerGauntlet.Api.Data;

/// <summary>
/// The draft catalog: speedrun.com's 100 most-run games and 100 most-active
/// games, one row per game. Loaded from <c>PopularGames.json</c>. This file is
/// identity only (title, source id, chart place). Categories, rules, and runs
/// are filled by the speedrun.com import.
/// Covers are Wikimedia or Steam CDN when we have one — never speedrun.com images.
/// </summary>
public static class GauntletRoster
{
    /// <param name="SrcAbbreviation">speedrun.com's exact lookup key — never fuzzy-matched.</param>
    public sealed record Entry(
        string Title,
        string SrcAbbreviation,
        string SrcGameId,
        int BaseDifficulty,
        string? Thumb,
        int? AllTimeRank,
        int? RecentRank);

    /// <summary>Roster games, in file order. Display order is <see cref="PopularityRank"/>.</summary>
    public static readonly IReadOnlyList<Entry> Games = Load();

    public static readonly IReadOnlySet<string> TitleKeys =
        Games.Select(g => g.Title.ToLowerInvariant()).ToHashSet();

    public static bool Contains(string title) =>
        TitleKeys.Contains(title.ToLowerInvariant());

    public const string BandLudwig = "ludwig";
    public const string BandSimilar = "similar";
    public const string BandCatalog = "catalog";

    /// <summary>
    /// Catalog sort key, lowest first. Ludwig's games lead, then games of the
    /// same kind, then both speedrun.com charts. A game missing from a chart
    /// is treated as just off that top 100, so a huge historical count cannot
    /// hold the front of the catalog by itself.
    /// </summary>
    public static int PopularityRank(Entry entry) =>
        Ranks.TryGetValue(entry.Title, out var rank) ? rank : int.MaxValue;

    /// <summary>Which labeled group this title belongs to on the games list.</summary>
    public static string ListBand(string title)
    {
        if (LudwigTitles.Contains(title)) return BandLudwig;
        if (SimilarTitles.Contains(title)) return BandSimilar;
        return BandCatalog;
    }

    /// <summary>One place past either top-100 chart.</summary>
    private const int OffChart = 101;

    /// <summary>The games Ludwig runs, in the order they lead the list.</summary>
    private static readonly string[] LudwigOrder =
    [
        "Chess.com",
        "GeoGuessr",
        "Rocket League",
        "Street Fighter 6",
        "2XKO",
        "Rivals of Aether II",
        "Counter-Strike 2",
        "League of Legends",
        "VALORANT",
        "Fall Guys",
        "Halo Infinite",
        "Overwatch (2026)",
        "Mario Kart 8 Deluxe",
        "Fortnite: Battle Royale",
    ];

    private static readonly HashSet<string> LudwigTitles = new(LudwigOrder, StringComparer.Ordinal);

    /// <summary>
    /// Same kind of game as Ludwig's list, already in the catalog.
    /// Sorted by chart score inside the band.
    /// </summary>
    private static readonly HashSet<string> SimilarTitles = new(StringComparer.Ordinal)
    {
        "Seterra (Geoguessr Version)",
        "Seterra (Old Version)",
        "Mario Kart World",
        "F-Zero 99",
        "Kirby Air Riders",
        "Diddy Kong Racing",
        "Superstar Racers",
        "Hill Climb Racing",
        "The Simpsons: Hit & Run",
        "Super Smash Bros. Ultimate",
        "Stumble Guys",
        "Marvel Rivals",
        "Splatoon 2",
        "Splatoon Raiders",
        "Titanfall 2",
        "Destiny 2",
        "Warframe",
        "ROBLOX: Arsenal",
    };

    private static readonly IReadOnlyDictionary<string, int> Ranks = BuildRanks();

    private static Dictionary<string, int> BuildRanks()
    {
        var byTitle = Games.ToDictionary(g => g.Title, StringComparer.Ordinal);
        var ludwig = LudwigOrder
            .Where(byTitle.ContainsKey)
            .Select(title => byTitle[title])
            .ToList();
        var pinned = ludwig.Select(g => g.Title).ToHashSet(StringComparer.Ordinal);
        var similar = Games
            .Where(g => SimilarTitles.Contains(g.Title) && !pinned.Contains(g.Title))
            .OrderBy(Relevance)
            .ThenBy(g => g.Title, StringComparer.Ordinal)
            .ToList();
        var similarSet = similar.Select(g => g.Title).ToHashSet(StringComparer.Ordinal);
        var rest = Games
            .Where(g => !pinned.Contains(g.Title) && !similarSet.Contains(g.Title))
            .OrderBy(Relevance)
            .ThenBy(g => g.Title, StringComparer.Ordinal)
            .ToList();

        var ordered = ludwig.Concat(similar).Concat(rest).ToList();
        var ranks = new Dictionary<string, int>(ordered.Count, StringComparer.Ordinal);
        // Rank 0 is the unset sentinel on Game.PopularityRank, so an insert of 0
        // would store the database default and drop the first game to the bottom.
        for (var i = 0; i < ordered.Count; i++)
            ranks[ordered[i].Title] = i + 1;
        return ranks;
    }

    /// <summary>
    /// Lower is more relevant. Current activity is weighted slightly ahead of
    /// the all-time chart. Category-extension boards are the same game again,
    /// so they sort behind the main cards.
    /// </summary>
    private static double Relevance(Entry entry)
    {
        var recent = entry.RecentRank ?? OffChart;
        var allTime = entry.AllTimeRank ?? OffChart;
        var score = (0.55 * recent) + (0.45 * allTime);
        if (entry.Title.Contains("Category Extensions", StringComparison.OrdinalIgnoreCase))
            score += OffChart;
        return score;
    }

    private static IReadOnlyList<Entry> Load()
    {
        var assembly = typeof(GauntletRoster).Assembly;
        var name = assembly.GetManifestResourceNames()
            .Single(n => n.EndsWith("PopularGames.json", StringComparison.Ordinal));
        using var stream = assembly.GetManifestResourceStream(name)
            ?? throw new InvalidOperationException($"Missing embedded resource {name}.");
        var file = JsonSerializer.Deserialize<RosterFile>(stream, new JsonSerializerOptions
        {
            PropertyNameCaseInsensitive = true,
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        }) ?? throw new InvalidOperationException("PopularGames.json was empty.");
        if (file.Games.Count == 0)
            throw new InvalidOperationException("PopularGames.json did not contain any games.");
        return file.Games.Select(g => new Entry(
            g.Title,
            g.Abbreviation,
            g.SrcGameId,
            g.BaseDifficulty is >= 1 and <= 100 ? g.BaseDifficulty : 65,
            g.Thumb,
            g.AllTimeRank,
            g.RecentRank
        )).ToList();
    }

    private sealed class RosterFile
    {
        public List<GameJson> Games { get; set; } = [];
    }

    private sealed class GameJson
    {
        public string Title { get; set; } = "";
        public string Abbreviation { get; set; } = "";
        public string SrcGameId { get; set; } = "";
        public int BaseDifficulty { get; set; }
        public string? Thumb { get; set; }
        public int? AllTimeRank { get; set; }
        public int? RecentRank { get; set; }
    }
}
