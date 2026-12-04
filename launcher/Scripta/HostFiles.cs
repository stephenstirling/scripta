using System.Text.Json;
using Microsoft.Web.WebView2.Core;

namespace Scripta.Launcher;

/// <summary>
/// Gets files Windows handed Scripta into the page. Requests that arrive close together (Explorer starts one Scripta
/// per selected file) are joined into one, held until the page says it is listening, then sent as a message whose
/// urls serve each file's bytes from a made-up host that only this window answers.
///
/// Contract with frontend/editor/src/core/hooks/useOpenFilesFromHost.ts, which must stay in step: the page posts
/// <c>{"type":"scripta.ready"}</c>; this sends <c>{"type":"scripta.openFiles","mode":"open"|"combine","files":[{"name","url"}]}</c>.
/// UI thread only, except <see cref="Add"/> and <see cref="Publish"/>.
/// </summary>
internal sealed class HostFiles
{
    private const string FileHost = "https://scripta.files/";
    // Explorer starts the copies for a multi-file selection within a few hundred milliseconds of each other.
    private static readonly TimeSpan JoinWindow = TimeSpan.FromMilliseconds(900);

    private readonly Control _owner;
    private readonly System.Windows.Forms.Timer _join;
    private readonly object _gate = new();
    private readonly List<string> _openPaths = new();
    private readonly List<string> _combinePaths = new();
    private readonly Queue<string> _outbox = new();
    private readonly Dictionary<string, string> _served = new(StringComparer.Ordinal); // guarded by _gate
    private CoreWebView2? _core;
    private bool _pageListening;

    public HostFiles(Control owner)
    {
        _owner = owner;
        _join = new System.Windows.Forms.Timer { Interval = (int)JoinWindow.TotalMilliseconds };
        _join.Tick += (_, _) => { _join.Stop(); Flush(); };
    }

    /// <summary>Any thread. The files are sent once no more arrive for a moment and the page is listening.</summary>
    public void Add(FileRequest request)
    {
        lock (_gate) (request.Combine ? _combinePaths : _openPaths).AddRange(request.Paths);
        if (_owner.IsHandleCreated) _owner.BeginInvoke(new Action(RestartJoin));
        else _owner.HandleCreated += (_, _) => _owner.BeginInvoke(new Action(RestartJoin));
    }

    /// <summary>Any thread. A url, readable by this window's page only, that serves the file at <paramref name="path"/>.</summary>
    public string Publish(string path)
    {
        var token = Guid.NewGuid().ToString("N");
        lock (_gate) _served[token] = path;
        return FileHost + token;
    }

    public void Attach(CoreWebView2 core, Func<string, bool> isPageAddress)
    {
        _core = core;
        core.AddWebResourceRequestedFilter(FileHost + "*", CoreWebView2WebResourceContext.All);
        core.WebResourceRequested += (_, e) => e.Response = Serve(core, e.Request.Uri);
        core.NavigationStarting += (_, e) => { if (isPageAddress(e.Uri)) _pageListening = false; };
        core.WebMessageReceived += (_, e) =>
        {
            if (!isPageAddress(e.Source) || !IsReady(e.WebMessageAsJson)) return;
            _pageListening = true;
            Send();
        };
    }

    private void RestartJoin()
    {
        _join.Stop();
        _join.Start();
    }

    private void Flush()
    {
        string[] open, combine;
        lock (_gate)
        {
            open = _openPaths.Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
            combine = _combinePaths.Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
            _openPaths.Clear();
            _combinePaths.Clear();
        }
        if (open.Length > 0) _outbox.Enqueue(Message("open", open));
        if (combine.Length > 0) _outbox.Enqueue(Message("combine", combine));
        Send();
    }

    private void Send()
    {
        if (_core is null || !_pageListening) return;
        while (_outbox.TryDequeue(out var json)) _core.PostWebMessageAsJson(json);
    }

    private string Message(string mode, string[] paths)
    {
        var files = paths.Select(path => new { name = Path.GetFileName(path), url = Publish(path) }).ToArray();
        return JsonSerializer.Serialize(new { type = "scripta.openFiles", mode, files });
    }

    private CoreWebView2WebResourceResponse Serve(CoreWebView2 core, string uri)
    {
        var token = uri.Length > FileHost.Length ? uri[FileHost.Length..] : "";
        string? path;
        lock (_gate) _served.TryGetValue(token, out path);
        if (path is null)
            return core.Environment.CreateWebResourceResponse(null, 404, "Not Found", "");
        try
        {
            var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            var type = Path.GetExtension(path).ToLowerInvariant() switch
            {
                ".pdf" => "application/pdf",
                ".jpg" => "image/jpeg",
                ".png" => "image/png",
                _ => "application/octet-stream",
            };
            // The page is on the engine's own origin, so the response must allow it to read across origins.
            return core.Environment.CreateWebResourceResponse(stream, 200, "OK",
                $"Content-Type: {type}\r\nAccess-Control-Allow-Origin: *");
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return core.Environment.CreateWebResourceResponse(null, 404, "Not Found", "");
        }
    }

    private static bool IsReady(string json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            return doc.RootElement.ValueKind == JsonValueKind.Object &&
                   doc.RootElement.TryGetProperty("type", out var type) && type.ValueKind == JsonValueKind.String &&
                   type.GetString() == "scripta.ready";
        }
        catch (JsonException)
        {
            return false;
        }
    }
}
