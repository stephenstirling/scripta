using System.IO.Compression;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Web.WebView2.Core;

namespace Scripta.Launcher;

/// <summary>
/// Serves the page from the engine's jar on the engine's own address while the engine is still starting, so the window
/// shows Scripta in under a second instead of after the engine's few. Anything that isn't a page file, which is every
/// request the engine itself must answer, is held until the engine is up and then goes to it as usual; once the engine
/// is up, nothing is intercepted. frontend/editor/src/core/services/engineReadiness.ts relies on that hold: a status
/// request the page makes early settles exactly when the engine is ready.
/// </summary>
internal sealed partial class PageFiles
{
    private const string StaticRoot = "static/";

    private readonly Task<ZipArchive?> _jar;
    private readonly object _read = new();
    private bool _closed; // guarded by _read

    /// <param name="jarPath">The engine jar; opened in the background, since its index is a few thousand entries.</param>
    public PageFiles(string jarPath) => _jar = Task.Run(() => Open(jarPath));

    public void Attach(CoreWebView2 core, CoreWebView2Environment environment, string origin, Task engineReady)
    {
        var filter = $"{origin}*";
        core.AddWebResourceRequestedFilter(filter, CoreWebView2WebResourceContext.All);
        core.WebResourceRequested += async (_, e) =>
        {
            // Every handler sees every filtered request; the files and scans HostFiles serves aren't this one's to hold.
            if (engineReady.IsCompleted || !e.Request.Uri.StartsWith(origin, StringComparison.OrdinalIgnoreCase)) return;
            var deferral = e.GetDeferral();
            try
            {
                var path = PathOf(e.Request.Uri, origin);
                if (path is not null && await ReadAsync(path) is { } file)
                {
                    e.Response = environment.CreateWebResourceResponse(
                        new MemoryStream(file), 200, "OK", $"Content-Type: {ContentType(path)}\r\nCache-Control: no-cache");
                    return;
                }
                // The engine's to answer: it goes on to the engine once that is listening, or fails as before if it
                // never starts.
                await engineReady;
            }
            catch (Exception ex) when (ex is IOException or InvalidDataException or ArgumentException or InvalidOperationException)
            {
                // A file the jar can't give falls through to the engine as well.
                await engineReady;
            }
            finally
            {
                deferral.Complete();
            }
        };
        _ = engineReady.ContinueWith(_ =>
        {
            core.RemoveWebResourceRequestedFilter(filter, CoreWebView2WebResourceContext.All);
            _ = CloseJarAsync();
        }, TaskScheduler.FromCurrentSynchronizationContext());
    }

    private async Task CloseJarAsync()
    {
        var jar = await _jar;
        lock (_read)
        {
            jar?.Dispose();
            _closed = true;
        }
    }

    private static ZipArchive? Open(string jarPath)
    {
        try
        {
            return ZipFile.OpenRead(jarPath);
        }
        catch (Exception e) when (e is IOException or InvalidDataException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    /// <summary>The request's path under the site root, or null when it is outside the page folder.</summary>
    private static string? PathOf(string uri, string origin)
    {
        var path = uri[origin.Length..];
        var end = path.IndexOfAny(new[] { '?', '#' });
        if (end >= 0) path = path[..end];
        path = Uri.UnescapeDataString(path);
        if (path.Length == 0 || path == "index.html") return "index.html";
        // Nothing outside the page folder, however the path is spelt.
        return path.Contains("..", StringComparison.Ordinal) || path.Contains('\\') || path.EndsWith('/') ? null : path;
    }

    private async Task<byte[]?> ReadAsync(string path)
    {
        if (await _jar is not { } jar) return null;
        return await Task.Run(() =>
        {
            byte[] bytes;
            lock (_read)
            {
                if (_closed || jar.GetEntry(StaticRoot + path) is not { } entry) return null;
                using var stream = entry.Open();
                using var copy = new MemoryStream((int)entry.Length);
                stream.CopyTo(copy);
                bytes = copy.ToArray();
            }
            return path == "index.html" ? ForSiteRoot(bytes) : bytes;
        });
    }

    /// <summary>The same three changes the engine makes when it serves index.html at the root (ReactRoutingController).</summary>
    private static byte[] ForSiteRoot(byte[] indexHtml)
    {
        var html = Encoding.UTF8.GetString(indexHtml).Replace("%BASE_URL%", "/", StringComparison.Ordinal);
        html = BaseHref().Replace(html, "<base href=\"/\" />", 1);
        html = html.Replace("</head>", "<script>window.SCRIPTA_API_BASE_URL = '/';</script></head>", StringComparison.Ordinal);
        return Encoding.UTF8.GetBytes(html);
    }

    [GeneratedRegex("<base href=\"[^\"]*\"\\s*/?>")]
    private static partial Regex BaseHref();

    private static string ContentType(string path) => Path.GetExtension(path).ToLowerInvariant() switch
    {
        ".html" => "text/html; charset=utf-8",
        ".js" or ".mjs" => "text/javascript; charset=utf-8",
        ".css" => "text/css; charset=utf-8",
        ".json" or ".map" => "application/json; charset=utf-8",
        ".toml" or ".txt" or ".ftl" => "text/plain; charset=utf-8",
        ".svg" => "image/svg+xml",
        ".png" => "image/png",
        ".jpg" or ".jpeg" => "image/jpeg",
        ".webp" => "image/webp",
        ".gif" => "image/gif",
        ".ico" => "image/x-icon",
        ".woff2" => "font/woff2",
        ".woff" => "font/woff",
        ".ttf" => "font/ttf",
        ".otf" => "font/otf",
        ".wasm" => "application/wasm",
        ".pdf" => "application/pdf",
        _ => "application/octet-stream",
    };
}
