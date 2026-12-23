using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Scripta.Launcher;
using Xunit;

namespace Scripta.Tests;

/// <summary>
/// The page's side of saving, through a real WebView2: a page POSTs a document to the launcher, which writes it with
/// <see cref="SafeSave"/>. The window is off-screen and never takes focus, and everything lives in a temporary folder.
/// Save as is answered by the test in place of a person; Windows' dialog itself isn't shown.
/// </summary>
public sealed class HostSaveWebViewTests : IDisposable
{
    private readonly string _root = Directory.CreateTempSubdirectory("scripta-webview-").FullName;
    private readonly string _docs;

    public HostSaveWebViewTests()
    {
        _docs = Directory.CreateDirectory(Path.Combine(_root, "docs")).FullName;
        File.WriteAllText(Path.Combine(_root, "page.html"), "<!doctype html><title>harness</title>");
    }

    public void Dispose()
    {
        foreach (var file in Directory.EnumerateFiles(_docs)) File.SetAttributes(file, FileAttributes.Normal);
        try { Directory.Delete(_root, recursive: true); }
        catch (IOException) { } // WebView2 can hold its profile for a moment after closing.
    }

    private string Document(string text = "%PDF-1.7 original")
    {
        var path = Path.Combine(_docs, "report.pdf");
        File.WriteAllText(path, text);
        return path;
    }

    [Fact]
    public void The_page_saves_over_the_file_it_opened() => InWebView(async (page, _) =>
    {
        var path = Document();
        var reply = await page.Save(new { mode = "save", name = "report.pdf", path, modified = SafeSave.ModifiedOf(path) },
            "%PDF-1.7 edited");

        Assert.Equal("saved", reply.GetProperty("status").GetString());
        Assert.Equal(path, reply.GetProperty("path").GetString());
        Assert.Equal(SafeSave.ModifiedOf(path), reply.GetProperty("modified").GetInt64());
        Assert.Equal("%PDF-1.7 edited", File.ReadAllText(path));
        Assert.Equal(new[] { path }, Directory.GetFiles(_docs));
    });

    [Fact]
    public void A_file_changed_since_it_was_opened_is_refused_and_left_alone() => InWebView(async (page, _) =>
    {
        var path = Document();
        var opened = SafeSave.ModifiedOf(path);
        File.SetLastWriteTimeUtc(path, DateTime.UtcNow.AddMinutes(1));
        var reply = await page.Save(new { mode = "save", name = "report.pdf", path, modified = opened }, "%PDF-1.7 edited");

        Assert.Equal("refused", reply.GetProperty("status").GetString());
        Assert.Equal("changed", reply.GetProperty("reason").GetString());
        Assert.Equal("%PDF-1.7 original", File.ReadAllText(path));
    });

    [Fact]
    public void A_read_only_file_is_refused() => InWebView(async (page, _) =>
    {
        var path = Document();
        File.SetAttributes(path, FileAttributes.ReadOnly);
        var reply = await page.Save(new { mode = "save", name = "report.pdf", path, modified = SafeSave.ModifiedOf(path) },
            "%PDF-1.7 edited");

        Assert.Equal("readOnly", reply.GetProperty("reason").GetString());
        Assert.Equal("%PDF-1.7 original", File.ReadAllText(path));
    });

    [Fact]
    public void Cancelling_Save_as_writes_nothing() => InWebView(async (page, _) =>
    {
        var path = Document();
        var reply = await page.Save(new { mode = "saveAs", name = "report compressed.pdf", path }, "%PDF-1.7 smaller");

        Assert.Equal("cancelled", reply.GetProperty("status").GetString());
        Assert.Equal(new[] { path }, Directory.GetFiles(_docs));
        Assert.Equal("%PDF-1.7 original", File.ReadAllText(path));
        Assert.False(File.Exists(Path.Combine(_root, "last-folder.txt")));
    }, chooseSaveAs: _ => null);

    [Fact]
    public void Save_as_onto_a_read_only_file_is_refused_and_leaves_it_alone()
    {
        var path = Document();
        File.SetAttributes(path, FileAttributes.ReadOnly);
        InWebView(async (page, _) =>
        {
            var reply = await page.Save(new { mode = "saveAs", name = "report.pdf" }, "%PDF-1.7 edited");

            Assert.Equal("refused", reply.GetProperty("status").GetString());
            Assert.Equal("readOnly", reply.GetProperty("reason").GetString());
            Assert.Equal("%PDF-1.7 original", File.ReadAllText(path));
            Assert.Equal(new[] { path }, Directory.GetFiles(_docs));
        }, chooseSaveAs: _ => path);
    }

    [Fact]
    public void Save_as_starts_in_the_last_folder_used()
    {
        var asked = new List<SaveAsQuestion>();
        var elsewhere = Directory.CreateDirectory(Path.Combine(_root, "elsewhere")).FullName;
        InWebView(async (page, _) =>
        {
            var original = Document();
            await page.Save(new { mode = "saveAs", name = "first.pdf", path = original }, "%PDF-1.7 one");
            await page.Save(new { mode = "saveAs", name = "second.pdf" }, "%PDF-1.7 two");
        }, chooseSaveAs: question =>
        {
            asked.Add(question);
            return Path.Combine(elsewhere, question.Name);
        });

        Assert.Equal(new[] { _docs, elsewhere }, asked.Select(question => question.Folder));
        Assert.Equal(new[] { "first.pdf", "second.pdf" }, asked.Select(question => question.Name));
        Assert.Equal("%PDF-1.7 two", File.ReadAllText(Path.Combine(elsewhere, "second.pdf")));
    }

    [Fact]
    public void Save_as_suggests_a_name_that_isnt_taken()
    {
        var asked = new List<SaveAsQuestion>();
        InWebView(async (page, _) =>
        {
            var original = Document();
            File.WriteAllText(Path.Combine(_docs, "report compressed.pdf"), "%PDF-1.7 earlier");
            File.WriteAllText(Path.Combine(_docs, "report compressed 2.pdf"), "%PDF-1.7 earlier");
            var reply = await page.Save(new { mode = "saveAs", name = "report compressed.pdf", path = original },
                "%PDF-1.7 smaller");
            Assert.Equal(Path.Combine(_docs, "report compressed 3.pdf"), reply.GetProperty("path").GetString());
        }, chooseSaveAs: question =>
        {
            asked.Add(question);
            return Path.Combine(question.Folder, question.Name);
        });

        Assert.Equal("report compressed 3.pdf", Assert.Single(asked).Name);
        Assert.Equal("%PDF-1.7 earlier", File.ReadAllText(Path.Combine(_docs, "report compressed.pdf")));
    }

    [Fact]
    public void A_file_opened_through_the_launcher_comes_with_its_path_and_time() => InWebView(async (page, files) =>
    {
        var path = Document();
        var offered = JsonSerializer.SerializeToElement(files.Describe(path));
        var text = await page.Evaluate($"fetch({JsonSerializer.Serialize(offered.GetProperty("url").GetString())}).then(r => r.text())");

        Assert.Equal("%PDF-1.7 original", text.GetString());
        Assert.Equal(path, offered.GetProperty("path").GetString());
        Assert.Equal(SafeSave.ModifiedOf(path), offered.GetProperty("modified").GetInt64());
    });

    [Fact]
    public void A_request_without_its_description_is_turned_away() => InWebView(async (page, _) =>
    {
        var status = await page.Evaluate("fetch('https://scripta.save/', { method: 'POST', body: new Uint8Array([1]) }).then(r => r.status)");
        Assert.Equal(400, status.GetInt32());
    });

    /// <summary>Runs <paramref name="test"/> against a page on its own origin, with the launcher's saving attached.</summary>
    private void InWebView(Func<Page, HostFiles, Task> test, Func<SaveAsQuestion, string?>? chooseSaveAs = null)
    {
        Exception? failure = null;
        var thread = new Thread(() =>
        {
            using var form = new QuietForm();
            var web = new WebView2 { Dock = DockStyle.Fill };
            form.Controls.Add(web);
            form.Load += async (_, _) =>
            {
                try
                {
                    var environment = await CoreWebView2Environment.CreateAsync(userDataFolder: Path.Combine(_root, "webview"));
                    await web.EnsureCoreWebView2Async(environment);
                    var core = web.CoreWebView2;
                    var files = new HostFiles(form);
                    files.Attach(core, _ => true);
                    new HostSave(form, files, _root, addRecent: _ => { },
                        chooseSaveAs: chooseSaveAs ?? (_ => throw new InvalidOperationException("Save as wasn't expected"))).Attach(core, _ => true);
                    core.SetVirtualHostNameToFolderMapping("harness.test", _root, CoreWebView2HostResourceAccessKind.Allow);
                    var loaded = new TaskCompletionSource();
                    core.NavigationCompleted += (_, _) => loaded.TrySetResult();
                    core.Navigate("https://harness.test/page.html");
                    await loaded.Task;
                    await test(new Page(core), files);
                }
                catch (Exception e)
                {
                    failure = e;
                }
                finally
                {
                    form.Close();
                }
            };
            Application.Run(form);
        });
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        Assert.True(thread.Join(TimeSpan.FromMinutes(2)), "WebView2 didn't finish in two minutes");
        if (failure is not null) throw new Xunit.Sdk.XunitException(failure.ToString());
    }

    private sealed class Page(CoreWebView2 core)
    {
        public async Task<JsonElement> Evaluate(string expression)
        {
            var json = await core.CallDevToolsProtocolMethodAsync("Runtime.evaluate", JsonSerializer.Serialize(new
            {
                expression,
                awaitPromise = true,
                returnByValue = true,
            }));
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.TryGetProperty("exceptionDetails", out var error)) throw new InvalidOperationException(error.ToString());
            return doc.RootElement.GetProperty("result").GetProperty("value").Clone();
        }

        /// <summary>What hostSave.ts does: the description in the query, the bytes as the body.</summary>
        public async Task<JsonElement> Save(object description, string body)
        {
            var url = "https://scripta.save/?m=" + Uri.EscapeDataString(JsonSerializer.Serialize(description));
            var text = await Evaluate(
                $"fetch({JsonSerializer.Serialize(url)}, {{ method: 'POST', body: new TextEncoder().encode({JsonSerializer.Serialize(body)}).buffer }}).then(r => r.text())");
            return JsonSerializer.Deserialize<JsonElement>(text.GetString()!);
        }
    }

    /// <summary>Off-screen, without a taskbar button, and never activated, so a test run leaves the desktop alone.</summary>
    private sealed class QuietForm : Form
    {
        public QuietForm()
        {
            StartPosition = FormStartPosition.Manual;
            Location = new Point(-32000, -32000);
            Size = new Size(400, 300);
            ShowInTaskbar = false;
            FormBorderStyle = FormBorderStyle.None;
        }

        protected override bool ShowWithoutActivation => true;

        protected override CreateParams CreateParams
        {
            get
            {
                const int noActivate = 0x08000000, toolWindow = 0x00000080;
                var parameters = base.CreateParams;
                parameters.ExStyle |= noActivate | toolWindow;
                return parameters;
            }
        }
    }
}
