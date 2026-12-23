using System.Diagnostics;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;

namespace Scripta.Launcher;

/// <summary>
/// Saving and opening through Windows rather than the browser: the page's documents are written by
/// <see cref="SafeSave"/>, Save as and Open use Windows' own dialogs, starting in the last folder used, and nothing
/// reaches WebView2's download bar.
///
/// Contract with frontend/editor/src/core/services/hostSave.ts and fileDialogService.ts, which must stay in step:
/// <list type="bullet">
/// <item>The page POSTs the document's bytes to <c>https://scripta.save/?m=&lt;json&gt;</c>, the json being
/// <c>{"mode":"save"|"saveAs","name","path"?,"modified"?}</c>, and gets back <c>{"status":"saved","path","modified"}</c>,
/// <c>{"status":"cancelled"}</c> or <c>{"status":"refused","reason":&lt;a SaveProblem, camelCase&gt;,"path"}</c>.</item>
/// <item><c>{"type":"scripta.openDialog","requestId","multiple"}</c> is answered with
/// <c>{"type":"scripta.openDialog.reply","requestId","files":[{"name","url","path","modified"}]}</c>.</item>
/// <item><c>{"type":"scripta.openSaved"|"scripta.showSaved","path"}</c> opens a file Scripta saved, or shows it in its
/// folder; other paths are ignored.</item>
/// <item>A download the page starts any other way is saved through Save as too, then reported as
/// <c>{"type":"scripta.saved","path"}</c> or <c>{"type":"scripta.saveFailed","name"}</c>.</item>
/// </list>
/// UI thread only.
/// </summary>
internal sealed class HostSave
{
    private const string SaveHost = "https://scripta.save/";

    private readonly Form _owner;
    private readonly HostFiles _files;
    private readonly string _folderFile;
    private readonly HashSet<string> _saved = new(StringComparer.OrdinalIgnoreCase);
    private readonly Action<string> _addRecent;
    private readonly Func<SaveAsQuestion, string?> _chooseSaveAs;
    private CoreWebView2? _core;

    /// <param name="addRecent">Lists a saved or opened file in Windows' recent documents; tests pass one that doesn't.</param>
    /// <param name="chooseSaveAs">Answers Save as with a path, or null for Cancel; Windows' dialog unless a test
    /// stands in for the person.</param>
    public HostSave(Form owner, HostFiles files, string dataDir, Action<string>? addRecent = null,
        Func<SaveAsQuestion, string?>? chooseSaveAs = null)
    {
        _owner = owner;
        _files = files;
        _folderFile = Path.Combine(dataDir, "last-folder.txt");
        _addRecent = addRecent ?? RecentDocuments.Add;
        _chooseSaveAs = chooseSaveAs ?? ShowSaveAsDialog;
    }

    public void Attach(CoreWebView2 core, Func<string, bool> isPageAddress)
    {
        _core = core;
        core.AddWebResourceRequestedFilter(SaveHost + "*", CoreWebView2WebResourceContext.All);
        core.WebResourceRequested += (_, e) =>
        {
            if (e.Request.Uri.StartsWith(SaveHost, StringComparison.Ordinal)) OnSaveRequest(core, e);
        };
        core.WebMessageReceived += (_, e) =>
        {
            if (isPageAddress(e.Source)) OnMessage(e.WebMessageAsJson);
        };
        core.DownloadStarting += OnDownloadStarting;
    }

    private void OnSaveRequest(CoreWebView2 core, CoreWebView2WebResourceRequestedEventArgs e)
    {
        const string cors = "Access-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: POST\r\n" +
                            "Access-Control-Allow-Headers: *";
        if (e.Request.Method == "OPTIONS")
        {
            e.Response = core.Environment.CreateWebResourceResponse(null, 204, "No Content", cors);
            return;
        }
        var request = SaveRequest.Parse(e.Request.Uri);
        if (e.Request.Method != "POST" || request is null || e.Request.Content is null)
        {
            e.Response = core.Environment.CreateWebResourceResponse(null, 400, "Bad Request", cors);
            return;
        }
        // The body is only readable inside this event; the dialog and the writing happen after it returns.
        var data = new MemoryStream();
        e.Request.Content.CopyTo(data);
        data.Position = 0;
        var deferral = e.GetDeferral();
        _owner.BeginInvoke(new Action(async () =>
        {
            object reply;
            try
            {
                reply = await SaveAsync(request, data);
            }
            catch (Exception ex)
            {
                reply = new { status = "refused", reason = "failed", path = request.Path, detail = ex.Message };
            }
            var json = new MemoryStream(JsonSerializer.SerializeToUtf8Bytes(reply));
            e.Response = core.Environment.CreateWebResourceResponse(json, 200, "OK",
                "Content-Type: application/json\r\n" + cors);
            deferral.Complete();
            data.Dispose();
        }));
    }

    private async Task<object> SaveAsync(SaveRequest request, MemoryStream data)
    {
        string path;
        long? opened;
        if (request.Mode == "save" && request.Path is { } original)
        {
            path = original;
            opened = request.Modified;
        }
        else
        {
            var chosen = AskSaveAs(request.Name, request.Path);
            if (chosen is null) return new { status = "cancelled" };
            path = chosen;
            opened = null;
        }
        var outcome = await Task.Run(() => SafeSave.Write(path, data, opened));
        if (!outcome.Saved)
            return new { status = "refused", reason = ReasonOf(outcome.Problem), path };
        _saved.Add(path);
        _addRecent(path);
        return new { status = "saved", path, modified = outcome.Modified };
    }

    /// <summary>Save as, starting in the last folder used. Null when cancelled.</summary>
    private string? AskSaveAs(string name, string? currentPath)
    {
        var folder = LastFolder() ?? FolderOf(currentPath) ??
                     Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
        var chosen = _chooseSaveAs(new SaveAsQuestion(folder, FreeName(folder, Path.GetFileName(name))));
        if (chosen is not null) RememberFolder(chosen);
        return chosen;
    }

    /// <summary>
    /// <paramref name="name"/>, or with a number added ("report compressed 2.pdf") when that's taken in
    /// <paramref name="folder"/>, so the suggestion never replaces a file that's already there.
    /// </summary>
    internal static string FreeName(string folder, string name)
    {
        var stem = Path.GetFileNameWithoutExtension(name);
        var extension = Path.GetExtension(name);
        var candidate = name;
        for (var number = 2; File.Exists(Path.Combine(folder, candidate)) && number < 1000; number++)
            candidate = $"{stem} {number}{extension}";
        return candidate;
    }

    private string? ShowSaveAsDialog(SaveAsQuestion question)
    {
        var extension = Path.GetExtension(question.Name);
        using var dialog = new SaveFileDialog
        {
            FileName = question.Name,
            InitialDirectory = question.Folder,
            Filter = FilterFor(extension) + "|All files (*.*)|*.*",
            DefaultExt = extension.TrimStart('.'),
            AddExtension = true,
            OverwritePrompt = true,
        };
        return dialog.ShowDialog(_owner) == DialogResult.OK ? dialog.FileName : null;
    }

    private void OnMessage(string json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object) return;
            var type = Field(root, "type");
            var path = Field(root, "path");
            if (type == "scripta.openDialog" && Field(root, "requestId") is { } requestId)
            {
                var multiple = !root.TryGetProperty("multiple", out var m) || m.ValueKind != JsonValueKind.False;
                // After this callback returns: a modal dialog inside a WebView2 event can re-enter it.
                _owner.BeginInvoke(new Action(() => AnswerOpenDialog(requestId, multiple)));
            }
            else if (type == "scripta.openSaved" && path is not null && _saved.Contains(path) && File.Exists(path))
                Process.Start(new ProcessStartInfo(path) { UseShellExecute = true });
            else if (type == "scripta.showSaved" && path is not null && _saved.Contains(path) && File.Exists(path))
                Process.Start("explorer.exe", $"/select,\"{path}\"");
        }
        catch (JsonException)
        {
        }
        catch (System.ComponentModel.Win32Exception)
        {
            // No program for this kind of file; Windows has already said so.
        }
    }

    private void AnswerOpenDialog(string requestId, bool multiple)
    {
        string[] paths = Array.Empty<string>();
        using (var dialog = new OpenFileDialog
               {
                   Multiselect = multiple,
                   InitialDirectory = LastFolder() ?? Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments),
                   Filter = "PDFs and files Scripta converts|*.pdf;*.jpg;*.jpeg;*.png;*.gif;*.tif;*.tiff;*.bmp;*.webp;" +
                            "*.docx;*.doc;*.odt;*.rtf;*.txt;*.xlsx;*.xls;*.ods;*.csv;*.pptx;*.ppt;*.odp;*.html;*.htm;*.md;" +
                            "*.epub;*.eml;*.zip|PDF documents (*.pdf)|*.pdf|All files (*.*)|*.*",
               })
        {
            if (dialog.ShowDialog(_owner) == DialogResult.OK)
            {
                paths = dialog.FileNames;
                if (paths.Length > 0) RememberFolder(paths[0]);
            }
        }
        foreach (var path in paths) _addRecent(path);
        _core?.PostWebMessageAsJson(JsonSerializer.Serialize(new
        {
            type = "scripta.openDialog.reply",
            requestId,
            files = paths.Select(_files.Describe).ToArray(),
        }));
    }

    /// <summary>
    /// Anything the page hands to the browser as a download (a tool's attachment, an exported report) is saved through
    /// Save as instead, written beside its destination first and moved into place once complete.
    /// </summary>
    private void OnDownloadStarting(object? sender, CoreWebView2DownloadStartingEventArgs e)
    {
        e.Handled = true; // no download bar
        var deferral = e.GetDeferral();
        _owner.BeginInvoke(new Action(() =>
        {
            try
            {
                var name = Path.GetFileName(e.ResultFilePath);
                var chosen = AskSaveAs(name, null);
                if (chosen is null)
                {
                    e.Cancel = true;
                    return;
                }
                var problem = SafeSave.Check(chosen, null);
                if (problem != SaveProblem.None)
                {
                    e.Cancel = true;
                    Post(new { type = "scripta.saveFailed", name, reason = ReasonOf(problem) });
                    return;
                }
                var folder = Path.GetDirectoryName(chosen)!;
                var stem = $"~{Path.GetFileName(chosen)}.{Guid.NewGuid():N}";
                var temp = Path.Combine(folder, stem + ".scripta-save");
                e.ResultFilePath = temp;
                var download = e.DownloadOperation;
                download.StateChanged += (_, _) =>
                {
                    if (download.State == CoreWebView2DownloadState.InProgress) return;
                    try
                    {
                        if (download.State != CoreWebView2DownloadState.Completed) throw new IOException(download.InterruptReason.ToString());
                        SafeSave.Promote(temp, chosen, Path.Combine(folder, stem + ".scripta-backup"));
                        _saved.Add(chosen);
                        Post(new { type = "scripta.saved", path = chosen });
                    }
                    catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
                    {
                        try { File.Delete(temp); } catch (Exception d) when (d is IOException or UnauthorizedAccessException) { }
                        Post(new { type = "scripta.saveFailed", name, reason = "failed" });
                    }
                };
            }
            finally
            {
                deferral.Complete();
            }
        }));
    }

    private static string ReasonOf(SaveProblem problem) => JsonNamingPolicy.CamelCase.ConvertName(problem.ToString());

    private void Post(object message) => _core?.PostWebMessageAsJson(JsonSerializer.Serialize(message));

    private string? LastFolder()
    {
        try
        {
            var folder = File.Exists(_folderFile) ? File.ReadAllText(_folderFile).Trim() : null;
            return folder is { Length: > 0 } && Directory.Exists(folder) ? folder : null;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    private void RememberFolder(string file)
    {
        try
        {
            if (Path.GetDirectoryName(file) is { Length: > 0 } folder) File.WriteAllText(_folderFile, folder);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
        }
    }

    private static string? FolderOf(string? path) =>
        path is not null && Path.GetDirectoryName(path) is { Length: > 0 } folder && Directory.Exists(folder) ? folder : null;

    private static string FilterFor(string extension) => extension.ToLowerInvariant() switch
    {
        ".pdf" => "PDF document (*.pdf)|*.pdf",
        ".zip" => "ZIP archive (*.zip)|*.zip",
        "" => "File|*",
        var other => $"{other.TrimStart('.').ToUpperInvariant()} file (*{other})|*{other}",
    };

    private static string? Field(JsonElement root, string name) =>
        root.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;
}

/// <summary>What the page asks to be saved, from the <c>m</c> query parameter of its POST.</summary>
internal sealed record SaveRequest(string Mode, string Name, string? Path, long? Modified)
{
    public static SaveRequest? Parse(string uri)
    {
        try
        {
            var query = new Uri(uri).Query.TrimStart('?');
            var m = query.Split('&').Select(p => p.Split('=', 2)).FirstOrDefault(p => p[0] == "m" && p.Length == 2);
            if (m is null) return null;
            using var doc = JsonDocument.Parse(Uri.UnescapeDataString(m[1]));
            var root = doc.RootElement;
            string? Str(string n) => root.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
            var mode = Str("mode");
            var name = Str("name");
            if (mode is not ("save" or "saveAs") || string.IsNullOrWhiteSpace(name)) return null;
            var path = Str("path");
            if (path is not null && !System.IO.Path.IsPathFullyQualified(path)) path = null;
            long? modified = root.TryGetProperty("modified", out var mv) && mv.TryGetInt64(out var ms) ? ms : null;
            // A document with no file yet (Untitled, a tool's result) goes through Save as.
            if (mode == "save" && path is null) mode = "saveAs";
            return new SaveRequest(mode, System.IO.Path.GetFileName(name), path, modified);
        }
        catch (Exception e) when (e is UriFormatException or JsonException or ArgumentException)
        {
            return null;
        }
    }
}

/// <summary>What Save as offers: the folder it opens in and the name it suggests.</summary>
internal sealed record SaveAsQuestion(string Folder, string Name);
