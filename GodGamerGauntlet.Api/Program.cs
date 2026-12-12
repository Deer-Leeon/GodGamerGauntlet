using System.Security.Cryptography;
using System.Text;
using GodGamerGauntlet.Api.Data;
using GodGamerGauntlet.Api.Models;
using GodGamerGauntlet.Api.Repositories;
using GodGamerGauntlet.Api.Services;
using GodGamerGauntlet.Api.Services.Src;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Npgsql;

var builder = WebApplication.CreateBuilder(args);

var connectionString = builder.Configuration.GetConnectionString("DefaultConnection")
    ?? throw new InvalidOperationException("Connection string 'DefaultConnection' is not configured.");
var npgsql = new NpgsqlConnectionStringBuilder(connectionString)
{
    // Drop idle connections quickly so Railway Serverless can sleep (pooled
    // keepalives count as outbound traffic and keep the container awake).
    MinPoolSize = 0,
    ConnectionIdleLifetime = 15,
    ConnectionPruningInterval = 10
};

builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseNpgsql(npgsql.ConnectionString));

builder.Services.AddScoped<IGameRepository, GameRepository>();
builder.Services.AddScoped<IRunRepository, RunRepository>();
builder.Services.AddScoped<IUserRepository, UserRepository>();
builder.Services.AddScoped<IRecordBook, RecordBook>();

// JWT auth. The signing key comes from Jwt:Secret (user secrets locally,
// Jwt__Secret env var on Railway). Missing secret falls back to a random
// per-boot key so the app stays up, but every restart logs everyone out.
var jwtSecret = builder.Configuration["Jwt:Secret"];
var jwtSecretMissing = string.IsNullOrWhiteSpace(jwtSecret);
if (jwtSecretMissing)
{
    jwtSecret = Convert.ToBase64String(RandomNumberGenerator.GetBytes(64));
}
// Hashing guarantees a 256-bit key no matter how short the configured secret is.
var signingKey = new SymmetricSecurityKey(SHA256.HashData(Encoding.UTF8.GetBytes(jwtSecret!)));

builder.Services.AddSingleton(new JwtTokenService(signingKey));
builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = false,
            ValidateAudience = false,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = signingKey,
            ClockSkew = TimeSpan.FromMinutes(1)
        };
    });

builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowFrontend", policy =>
        policy.WithOrigins(
                  "http://localhost:3000",
                  "http://localhost:3010",
                  "http://127.0.0.1:3000",
                  "http://127.0.0.1:3010",
                  "http://localhost:1420",
                  "http://tauri.localhost",
                  "https://tauri.localhost",
                  "https://godgamergauntlet.com",
                  "https://www.godgamergauntlet.com",
                  "https://*.vercel.app")
              .SetIsOriginAllowedToAllowWildcardSubdomains()
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials());
});

// RAWG ingestion: typed client with standard resilience (retries with
// backoff on transient faults), consumed only by the sync service.
builder.Services.AddHttpClient<RawgClient>(client =>
{
    client.BaseAddress = new Uri("https://api.rawg.io/");
    client.Timeout = TimeSpan.FromMinutes(2);
    client.DefaultRequestHeaders.UserAgent.ParseAdd("GodGamerGauntlet/1.0 (godgamergauntlet.com)");
}).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
{
    PooledConnectionIdleTimeout = TimeSpan.FromSeconds(15)
}).AddStandardResilienceHandler(options =>
{
    // RAWG pages sometimes take >10s; the default attempt timeout cancelled
    // those calls and a circuit-break could abort the whole 500-page ingest.
    options.AttemptTimeout.Timeout = TimeSpan.FromSeconds(30);
    options.TotalRequestTimeout.Timeout = TimeSpan.FromMinutes(2);
    options.Retry.MaxRetryAttempts = 5;
    options.CircuitBreaker.SamplingDuration = TimeSpan.FromMinutes(2);
});

builder.Services.AddScoped<IGameSyncService, GameSyncService>();
builder.Services.AddHostedService<GameSyncBackgroundService>();

builder.Services.AddSingleton<GodGamerGauntlet.Api.Services.Src.SrcRateLimiter>();
builder.Services.AddHttpClient<GodGamerGauntlet.Api.Services.Src.ISrcClient, GodGamerGauntlet.Api.Services.Src.SrcClient>(client =>
{
    client.BaseAddress = new Uri("https://www.speedrun.com/api/v1/");
    client.Timeout = TimeSpan.FromSeconds(60);
    client.DefaultRequestHeaders.UserAgent.ParseAdd("GodGamerGauntlet/1.0 (godgamergauntlet.com)");
});
builder.Services.AddScoped<GodGamerGauntlet.Api.Services.Src.SrcImportService>();
builder.Services.AddHostedService<GodGamerGauntlet.Api.Services.Src.SrcImportBackgroundService>();
builder.Services.AddHostedService<GodGamerGauntlet.Api.Services.Src.SrcDailySyncBackgroundService>();
builder.Services.AddScoped<GodGamerGauntlet.Api.Services.Src.SrcClaimService>();

// Discord WR broadcast: no-op unless DISCORD_WR_WEBHOOK_URL is configured.
builder.Services.AddHttpClient(nameof(DiscordWorldRecordAnnouncer), client =>
    client.Timeout = TimeSpan.FromSeconds(10));
builder.Services.AddScoped<IWorldRecordAnnouncer, DiscordWorldRecordAnnouncer>();

builder.Services.AddControllers(options =>
{
    // Nested record types in lists make DataAnnotations throw, which the
    // browser surfaces as a blank CORS failure instead of a field error.
    options.SuppressImplicitRequiredAttributeForNonNullableReferenceTypes = true;
});
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

var app = builder.Build();

if (jwtSecretMissing)
{
    app.Logger.LogWarning(
        "Jwt:Secret is not configured; using a random per-boot signing key. " +
        "All sessions will be invalidated on every restart — set the Jwt__Secret environment variable.");
}

using (var scope = app.Services.CreateScope())
{
    var context = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    await DbInitializer.InitializeAsync(context);
}

// One game at a time, without turning the catalog-wide import on.
// SRC_IMPORT_GAMES=chesscom,geoguessr
var importGames = Environment.GetEnvironmentVariable("SRC_IMPORT_GAMES");
if (!string.IsNullOrWhiteSpace(importGames))
{
    using var scope = app.Services.CreateScope();
    var importer = scope.ServiceProvider.GetRequiredService<GodGamerGauntlet.Api.Services.Src.SrcImportService>();
    foreach (var abbreviation in importGames.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
    {
        var result = await importer.ImportGameAsync(abbreviation, CancellationToken.None);
        Console.WriteLine(
            $"SRC {abbreviation}: {result.Categories} categories, {result.RunsUpserted} runs, {result.RunsSkipped} skipped.");
        foreach (var note in result.Notes)
            Console.WriteLine($"SRC {abbreviation}: {note}");
    }

    return;
}

// New roster games fill their boards once. A finished import is marked so
// the next boot does not download them again. The catalog-wide import stays off.
_ = FillNewRosterBoardsAsync(app.Services, app.Logger);

// Behind Railway's proxy, TLS terminates upstream; trust X-Forwarded-* so the
// app sees the original scheme and doesn't 307-redirect CORS preflights.
var forwardedHeadersOptions = new ForwardedHeadersOptions
{
    ForwardedHeaders = Microsoft.AspNetCore.HttpOverrides.ForwardedHeaders.XForwardedFor
                       | Microsoft.AspNetCore.HttpOverrides.ForwardedHeaders.XForwardedProto
};
// Railway's proxy is not on loopback; without clearing these, the forwarded
// headers would be ignored entirely.
forwardedHeadersOptions.KnownNetworks.Clear();
forwardedHeadersOptions.KnownProxies.Clear();
app.UseForwardedHeaders(forwardedHeadersOptions);

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

// CORS must run before HTTPS redirection so OPTIONS preflights are answered,
// never redirected (browsers refuse redirects on preflight requests).
app.UseCors("AllowFrontend");
app.Use(async (context, next) =>
{
    try
    {
        await next();
    }
    catch (Exception ex)
    {
        app.Logger.LogError(ex, "Unhandled request exception");
        if (context.Response.HasStarted) throw;
        context.Response.StatusCode = StatusCodes.Status500InternalServerError;
        context.Response.ContentType = "application/json";
        await context.Response.WriteAsJsonAsync(ex.GetBaseException().Message);
    }
});
app.UseHttpsRedirection();
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();

app.Run();

static async Task FillNewRosterBoardsAsync(IServiceProvider services, ILogger logger)
{
    const string doneNote = "Ludwig first import finished.";
    string[] abbreviations =
    [
        "chesscom",
        "geoguessr",
        "rocketleague",
        "sf6",
        "2XKO",
        "Rivals_of_Aether_II",
        "cs2",
        "lol",
        "valorant",
        "halo_infinite_category_extensions",
        "overwatch2026",
        "Fortnite_Battle_Royale",
        "tekken8",
        "mortalkombat1",
        "dbfz",
        "multiversus",
        "nasb2",
        "brawlhalla",
        "EAFC26",
        "apex_legends",
        "dota_2",
        "smite",
        "tf2",
        "BO6",
    ];

    try
    {
        using var scope = services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        if (!context.Database.IsNpgsql()) return;

        var importer = scope.ServiceProvider.GetRequiredService<SrcImportService>();
        foreach (var abbreviation in abbreviations)
        {
            try
            {
                var link = await context.GameSrcLinks
                    .AsNoTracking()
                    .FirstOrDefaultAsync(l => l.SrcAbbreviation == abbreviation && l.ImportEnabled);
                if (link is null) continue;

                var structure = await context.SrcImportCursors.FirstOrDefaultAsync(c =>
                    c.GameId == link.GameId && c.IsStructure);
                if (structure?.Note == doneNote) continue;

                logger.LogInformation("SRC first import for {Abbreviation}.", abbreviation);
                var result = await importer.ImportGameAsync(abbreviation, CancellationToken.None);
                structure = await context.SrcImportCursors.FirstOrDefaultAsync(c =>
                    c.GameId == link.GameId && c.IsStructure);
                if (structure is null)
                {
                    structure = new SrcImportCursor
                    {
                        Id = Guid.NewGuid(),
                        GameId = link.GameId,
                        IsStructure = true,
                        Completed = true,
                        UpdatedAt = DateTime.UtcNow,
                    };
                    context.SrcImportCursors.Add(structure);
                }

                structure.Note = doneNote;
                structure.Completed = true;
                structure.UpdatedAt = DateTime.UtcNow;
                await context.SaveChangesAsync();
                logger.LogInformation(
                    "SRC first import {Abbreviation}: {Categories} categories, {Runs} runs.",
                    abbreviation, result.Categories, result.RunsUpserted);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "SRC first import failed for {Abbreviation}.", abbreviation);
            }
        }
    }
    catch (Exception ex) when (ex is not OperationCanceledException)
    {
        logger.LogError(ex, "SRC first import for the new roster games failed.");
    }
}

/// <summary>Exposes the entry point to WebApplicationFactory-based integration tests.</summary>
public partial class Program;
