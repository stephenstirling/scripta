using System.Text.Json;
using Microsoft.Web.WebView2.Core;

namespace Scripta.Launcher;

/// <summary>
/// Gets what Windows asked of Scripta into the page. Requests for the same action that arrive close together (Explorer
/// starts one Scripta per selected file) are joined into one, held until the page says it is listening, then sent as a
/// message whose urls serve each file's bytes from a made-up host that only this window answers.
///
/// Contract with frontend/editor/src/core/hooks/useOpenFilesFromHost.ts, which must stay in step: the page posts
/// <c>{"type":"scripta.ready"}</c>; this sends <c>{"type":"scripta.openFiles","mode":&lt;a file action&gt;,"files":[{"name","url","path","modified"}]}</c>
/// for <see cref="FileRequest.Actions"/> that take files, and <c>{"type":"scripta.hostAction","action":"scan"}</c>.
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
    private readonly Dictionary<string, List<string>> _pending = new(StringComparer.Ordinal); // guarded by _gate
    private readonly List<string> _pendingActions = new(); // guarded by _gate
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
        lock (_gate)
        {
            if (!request.NeedsFiles)
            {
                if (!_pendingActions.Contains(request.Action)) _pendingActions.Add(request.Action);
            }
            else
            {
                if (!_pending.TryGetValue(request.Action, out var paths)) _pending[request.Action] = paths = new List<string>();
                paths.AddRange(request.Paths);
            }
        }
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
        // Other requests reach this handler too (PageFiles intercepts the engine's address), and are left alone.
        core.WebResourceRequested += (_, e) =>
        {
            if (e.Request.Uri.StartsWith(FileHost, StringComparison.Ordinal)) e.Response = Serve(core, e.Request.Uri);
        };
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
        (string Action, string[] Paths)[] batches;
        string[] actions;
        lock (_gate)
        {
            batches = _pending
                .Select(p => (p.Key, p.Value.Distinct(StringComparer.OrdinalIgnoreCase).ToArray()))
                .ToArray();
            actions = _pendingActions.ToArray();
            _pending.Clear();
            _pendingActions.Clear();
        }
        foreach (var (action, paths) in batches)
        {
            _outbox.Enqueue(Message(action, paths));
            foreach (var path in paths) RecentDocuments.Add(path);
        }
        foreach (var action in actions)
            _outbox.Enqueue(JsonSerializer.Serialize(new { type = "scripta.hostAction", action }));
        Send();
    }

    private void Send()
    {
        if (_core is null || !_pageListening) return;
        while (_outbox.TryDequeue(out var json)) _core.PostWebMessageAsJson(json);
    }

    private string Message(string mode, string[] paths) =>
        JsonSerializer.Serialize(new { type = "scripta.openFiles", mode, files = paths.Select(Describe).ToArray() });

    /// <summary>
    /// What the page needs to open <paramref name="path"/> and later save it back: a url serving its bytes, and the
    /// path and last-write time (Unix milliseconds) that <see cref="SafeSave"/> checks at the next save.
    /// </summary>
    public object Describe(string path)
    {
        long modified = 0;
        try { modified = SafeSave.ModifiedOf(path); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        return new { name = Path.GetFileName(path), url = Publish(path), path, modified };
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
                ".jpg" or ".jpeg" => "image/jpeg",
                ".png" => "image/png",
                // Anything else is left for the page to recognise by the file's name.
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
