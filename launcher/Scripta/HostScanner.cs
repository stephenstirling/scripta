using System.Text.Json;
using Microsoft.Web.WebView2.Core;

namespace Scripta.Launcher;

/// <summary>
/// Lets the page use the scanners Windows knows about. Each request runs <see cref="WiaScanner"/> on a thread of its
/// own (WIA needs STA, and a scan can take a minute), one at a time, and the reply carries the page images as urls
/// served by <see cref="HostFiles"/>.
///
/// Contract with frontend/editor/src/core/services/hostScanner.ts, which must stay in step: the page posts
/// <c>{"type":"scripta.scanners.list"|"scripta.scanners.describe"|"scripta.scanners.scan","requestId",…}</c>;
/// this answers <c>{"type":"scripta.scanners.reply","requestId","ok":true,"result"}</c> or
/// <c>{…,"ok":false,"error"}</c>. Results: list → <c>[{id,name}]</c>; describe → <c>{sources,resolutions}</c>;
/// scan → <c>{pages:[{url,resolution}]}</c>.
/// </summary>
internal sealed class HostScanner : IDisposable
{
    private static readonly string[] ColorModes = { "color", "gray", "bw" };

    private readonly Control _owner;
    private readonly HostFiles _files;
    private readonly SemaphoreSlim _oneAtATime = new(1, 1);
    private readonly string _scanFolder = Path.Combine(Path.GetTempPath(), "Scripta", "scans");
    private CoreWebView2? _core;

    public HostScanner(Control owner, HostFiles files)
    {
        _owner = owner;
        _files = files;
        ClearScanFolder();
    }

    public void Attach(CoreWebView2 core, Func<string, bool> isPageAddress)
    {
        _core = core;
        core.WebMessageReceived += (_, e) =>
        {
            if (!isPageAddress(e.Source)) return;
            if (Request.Parse(e.WebMessageAsJson) is { } request) _ = HandleAsync(request);
        };
    }

    public void Dispose() => ClearScanFolder();

    private async Task HandleAsync(Request request)
    {
        object reply;
        try
        {
            var result = await RunOnStaAsync(() => Answer(request));
            reply = new { type = "scripta.scanners.reply", requestId = request.Id, ok = true, result };
        }
        catch (Exception e) when (e is WiaScanner.ScanException or ArgumentException)
        {
            reply = new { type = "scripta.scanners.reply", requestId = request.Id, ok = false, error = e.Message };
        }
        // ExternalException covers COM failures and GDI+ failing to re-encode a page; the binder exception is a driver
        // whose objects lack a member WIA documents.
        catch (Exception e) when (e is System.Runtime.InteropServices.ExternalException or InvalidCastException
                                      or Microsoft.CSharp.RuntimeBinder.RuntimeBinderException or IOException
                                      or OutOfMemoryException)
        {
            reply = new { type = "scripta.scanners.reply", requestId = request.Id, ok = false,
                error = $"The scan failed: {e.Message}" };
        }
        var json = JsonSerializer.Serialize(reply);
        _owner.BeginInvoke(new Action(() => _core?.PostWebMessageAsJson(json)));
    }

    private object Answer(Request request)
    {
        switch (request.Kind)
        {
            case "list":
                return WiaScanner.List().Select(s => new { id = s.Id, name = s.Name }).ToArray();
            case "describe":
                var capabilities = WiaScanner.Describe(request.Scanner());
                return new { sources = capabilities.Sources, resolutions = capabilities.Resolutions };
            default:
                Directory.CreateDirectory(_scanFolder);
                var pages = WiaScanner.Scan(request.Scanner(), request.Source(), request.Resolution(),
                    request.ColorMode(), _scanFolder);
                return new { pages = pages.Select(p => new { url = _files.Publish(p.Path), resolution = p.Resolution }).ToArray() };
        }
    }

    private async Task<T> RunOnStaAsync<T>(Func<T> work)
    {
        await _oneAtATime.WaitAsync();
        try
        {
            var done = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
            var thread = new Thread(() =>
            {
                try { done.SetResult(work()); }
                catch (Exception e) { done.SetException(e); }
            }) { IsBackground = true, Name = "Scripta scanner" };
            thread.SetApartmentState(ApartmentState.STA);
            thread.Start();
            return await done.Task;
        }
        finally
        {
            _oneAtATime.Release();
        }
    }

    // Scans are copies made for the page to read once; nothing in the folder outlives the window.
    private void ClearScanFolder()
    {
        try
        {
            if (Directory.Exists(_scanFolder)) Directory.Delete(_scanFolder, recursive: true);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
        }
    }

    private sealed record Request(string Kind, string Id, JsonElement Body)
    {
        private const string Prefix = "scripta.scanners.";

        public static Request? Parse(string json)
        {
            try
            {
                using var doc = JsonDocument.Parse(json);
                var root = doc.RootElement;
                if (root.ValueKind != JsonValueKind.Object ||
                    !root.TryGetProperty("type", out var type) || type.GetString() is not { } name ||
                    !name.StartsWith(Prefix, StringComparison.Ordinal) ||
                    !root.TryGetProperty("requestId", out var id) || id.ValueKind != JsonValueKind.String)
                    return null;
                var kind = name[Prefix.Length..];
                return kind is "list" or "describe" or "scan" ? new Request(kind, id.GetString()!, root.Clone()) : null;
            }
            catch (JsonException)
            {
                return null;
            }
        }

        public string Scanner() => Text("scannerId");

        public string Source() => Text("source") is var source && source is "Platen" or "Feeder"
            ? source
            : throw new ArgumentException("Pick the flatbed glass or the document feeder.");

        public string ColorMode() => Text("colorMode") is var mode && ColorModes.Contains(mode)
            ? mode
            : throw new ArgumentException("Pick colour, greyscale or black and white.");

        public int Resolution() =>
            Body.TryGetProperty("resolution", out var value) && value.TryGetInt32(out var dpi) && dpi is >= 75 and <= 1200
                ? dpi
                : throw new ArgumentException("Pick a resolution between 75 and 1200 dpi.");

        private string Text(string property) =>
            Body.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.String
                ? value.GetString()!
                : throw new ArgumentException($"The request is missing {property}.");
    }
}
