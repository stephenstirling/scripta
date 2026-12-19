using System.Net.Http;
using System.Text.RegularExpressions;

namespace Scripta.Launcher;

/// <summary>
/// Builds the engine's <see cref="Engine.CachePath"/> when Scripta is packaged (<c>--build-startup-cache</c>, run by
/// .github/workflows/windows.yml): starts the engine recording, makes the requests the window's first screen makes so
/// those are cached too, then stops it, and Java writes the cache as it exits. It must run with the packaged runtime
/// and jars, since a cache only fits the ones it was recorded with.
/// </summary>
internal static class StartupCache
{
    // The first screen's API calls and translations, besides the files index.html links to. Seen in WebView2's
    // resource timing; a call missing here is still cached for startup, only not for the first screen.
    private static readonly string[] FirstScreenRequests =
    {
        "api/v1/config/app-config",
        "api/v1/config/endpoints-availability",
        "api/v1/config/login-disclaimer",
        "locales/en-US/translation.toml",
    };

    // Recording slows the engine's start several times over, and writing the cache at exit takes a minute or more.
    private static readonly TimeSpan RecordingStart = TimeSpan.FromMinutes(5);
    private static readonly TimeSpan Writing = TimeSpan.FromMinutes(10);

    private static readonly Regex LinkedFile = new("(?:src|href)=\"([^\"]+)\"", RegexOptions.Compiled);

    /// <summary>Writes <c>BUILT &lt;MB&gt;</c> or <c>FAILED …</c> to <paramref name="resultFile"/>; 0 when the cache exists.</summary>
    public static int Build(string resultFile)
    {
        File.Delete(Engine.CachePath);
        using var engine = new Engine();
        try
        {
            engine.Start(recordCache: true);
            if (!engine.WaitUntilReadyAsync(RecordingStart).GetAwaiter().GetResult())
            {
                File.WriteAllText(resultFile, $"FAILED the engine did not start{Environment.NewLine}{engine.LogTail()}");
                return 1;
            }
            RequestFirstScreenAsync(engine.Url).GetAwaiter().GetResult();
            engine.Stop(Writing);
        }
        catch (Exception e) when (e is IOException or HttpRequestException or TaskCanceledException
                                      or System.ComponentModel.Win32Exception)
        {
            File.WriteAllText(resultFile, $"FAILED {e.Message}{Environment.NewLine}{engine.LogTail()}");
            return 1;
        }

        var cache = new FileInfo(Engine.CachePath);
        File.WriteAllText(resultFile, cache.Exists
            ? $"BUILT {cache.Length / (1024 * 1024)} MB"
            : $"FAILED no cache was written{Environment.NewLine}{engine.LogTail()}");
        return cache.Exists ? 0 : 1;
    }

    private static async Task RequestFirstScreenAsync(string url)
    {
        using var http = new HttpClient { BaseAddress = new Uri(url), Timeout = TimeSpan.FromMinutes(1) };
        var index = await http.GetStringAsync("");
        var linked = LinkedFile.Matches(index).Select(m => m.Groups[1].Value)
            .Where(path => !path.Contains("://", StringComparison.Ordinal) && !path.StartsWith("data:", StringComparison.Ordinal));
        foreach (var path in linked.Concat(FirstScreenRequests).Select(p => p.TrimStart('/')).Distinct())
        {
            // Only that the engine handled it matters; a 404 for an optional file loads the same classes.
            using var response = await http.GetAsync(path);
        }
    }
}
