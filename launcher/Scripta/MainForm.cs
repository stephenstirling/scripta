using System.Diagnostics;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Scripta.Launcher;

/// <summary>
/// The Scripta window: a <see cref="LoadingScreen"/> for the moment the page takes to load, then the UI in a WebView2
/// control, shown before the engine is up (see <see cref="PageFiles"/>). The window never navigates away from the
/// engine's own address; links to other sites open in the browser.
///
/// Besides <see cref="HostFiles"/>, <see cref="HostScanner"/> and <see cref="HostSave"/>, the page may post
/// <c>{"type":"scripta.theme","dark":bool}</c> (the title bar follows it) and
/// <c>{"type":"scripta.notify","title","body"}</c> (a Windows notification, shown only while the window isn't in use)
/// and <c>{"type":"scripta.printer","requestId","action":"status"|"add"|"remove"}</c>, answered with
/// <c>{"type":"scripta.printer.reply","requestId","installed",("error")}</c>, <c>{"type":"scripta.updates","requestId"}</c>,
/// answered with <c>{"type":"scripta.updates.reply","requestId","integra","canOpenIntegra"}</c> (see <see cref="IntegraUpdates"/>),
/// <c>{"type":"scripta.openIntegra"}</c>, and <c>{"type":"scripta.exit"}</c> (the file menu's Exit: closes the window,
/// which stops the engine); frontend/editor/src/core/services/hostWindow.ts sends them and must stay in step.
/// The page may read the clipboard (the file menu's New, From clipboard) without WebView2 asking first. A Ctrl shortcut
/// that reaches the window rather than the page is sent on as <c>{"type":"scripta.key","key","code","shift"}</c>
/// (see <see cref="ProcessCmdKey"/>), which hostKeys.ts in the same folder replays.
/// </summary>
internal sealed class MainForm : Form
{
    private static readonly TimeSpan StartupTimeout = TimeSpan.FromMinutes(3);
    // Past this, the wait is unusual (first start after an install or update, while Windows scans the new files),
    // so the loading screen says so rather than looking stuck.
    private static readonly TimeSpan SlowStart = TimeSpan.FromSeconds(15);

    private readonly Engine _engine = new();
    private readonly Task _engineStarted;
    private readonly LoadingScreen _loading = new() { Dock = DockStyle.Fill };
    private readonly WebView2 _web = new() { Dock = DockStyle.Fill };
    private readonly PageFiles _pages = new(Engine.JarPath);
    private readonly HostFiles _files;
    private readonly HostScanner _scanner;
    private readonly HostSave _save;
    private readonly OpenTimer? _timer;
    private bool _dark = TitleBar.SystemPrefersDark();
    private bool _closing;

    public MainForm(FileRequest? request = null, OpenTimer? timer = null)
    {
        // Java takes seconds to be ready, so it starts while the window is still being built rather than after.
        _engineStarted = Task.Run(() => _engine.Start());
        _timer = timer;
        _files = new HostFiles(this);
        _scanner = new HostScanner(this, _files);
        _save = new HostSave(this, _files, _engine.DataDir);
        Text = "Scripta";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        MinimumSize = new Size(900, 600);
        Size = new Size(1360, 880);
        StartPosition = FormStartPosition.CenterScreen;
        if (timer is null) WindowPlacement.Load(_engine.DataDir)?.ApplyTo(this);
        else
        {
            StartPosition = FormStartPosition.Manual;
            Location = OpenTimer.OffScreen;
            ShowInTaskbar = false;
        }
        PaintStartupColours();
        Controls.Add(_web);
        Controls.Add(_loading);
        // The web view starts underneath the loading screen rather than hidden: a control that was never
        // visible has no window handle for WebView2 to attach to.
        _loading.BringToFront();

        HandleCreated += (_, _) => TitleBar.SetDark(Handle, _dark);
        Shown += async (_, _) =>
        {
            if (timer is not null)
            {
                timer.Mark("window");
                await StartAsync();
                return;
            }
            if (request is not null) Perform(request);
            JumpList.Publish(new[]
            {
                ("Scan a document", FileRequest.Scan),
                ("Open a file…", FileRequest.Browse),
            });
            await StartAsync();
        };
        FormClosing += OnFormClosing;
        if (timer is not null) return;
        SingleInstance.Listen(this, incoming =>
        {
            if (IsHandleCreated) BeginInvoke(new Action(() => { ShowAndActivate(); Perform(incoming); }));
            else HandleCreated += (_, _) => BeginInvoke(new Action(() => Perform(incoming)));
        });
    }

    /// <summary>UI thread. "Open a file…" asks for the files here; everything else goes to the page.</summary>
    private void Perform(FileRequest request)
    {
        if (request.Action != FileRequest.Browse)
        {
            _files.Add(request);
            return;
        }
        using var dialog = new OpenFileDialog
        {
            Title = "Open in Scripta",
            Multiselect = true,
            Filter = "PDF files (*.pdf)|*.pdf|All files (*.*)|*.*",
        };
        if (dialog.ShowDialog(this) == DialogResult.OK && FileRequest.Checked(FileRequest.Open, dialog.FileNames) is { } chosen)
            _files.Add(chosen);
    }

    // The page paints itself in its own theme; until it loads, the window matches Windows' app mode instead of
    // flashing white.
    private void PaintStartupColours()
    {
        _loading.Dark = _dark;
        BackColor = _loading.BackColor;
        _web.DefaultBackgroundColor = BackColor;
    }

    protected override bool ShowWithoutActivation => _timer is not null;

    /// <summary>Brings the window forward when a second copy of the app is started.</summary>
    public void ShowAndActivate()
    {
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        Activate();
    }

    private async Task StartAsync()
    {
        try
        {
            await _engineStarted;
            _ = SaySlowStartAsync();
            var userData = Path.Combine(_engine.DataDir, "WebView2");
            var environment = await CoreWebView2Environment.CreateAsync(userDataFolder: userData);
            await _web.EnsureCoreWebView2Async(environment);
            ConfigureWebView(_web.CoreWebView2);
            _files.Attach(_web.CoreWebView2, IsEngineAddress);
            _scanner.Attach(_web.CoreWebView2, IsEngineAddress);
            _save.Attach(_web.CoreWebView2, IsEngineAddress);
            _web.CoreWebView2.WebMessageReceived += (_, e) =>
            {
                if (IsEngineAddress(e.Source)) OnPageMessage(e.WebMessageAsJson);
            };

            // The page shows now, from the jar; what it asks of the engine waits until the engine is up.
            var engineUp = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            _pages.Attach(_web.CoreWebView2, environment, _engine.Url, engineUp.Task);
            _web.CoreWebView2.Navigate(_engine.Url);
            if (_timer is not null) _ = TimeHomeScreenAsync(_timer);

            var ready = await _engine.WaitUntilReadyAsync(StartupTimeout);
            engineUp.TrySetResult();
            if (!ready)
            {
                Fail($"Scripta's engine did not start.\n\n{_engine.LogTail(12)}\n\nThe full log is at {_engine.LogPath}");
                return;
            }
            _timer?.Mark("engine");
        }
        catch (WebView2RuntimeNotFoundException)
        {
            Fail("Scripta needs the Microsoft Edge WebView2 Runtime, which was not found on this PC.\n\n" +
                 "Install it from https://developer.microsoft.com/microsoft-edge/webview2/ and start Scripta again.");
        }
        catch (Exception e) when (e is IOException or InvalidOperationException or System.ComponentModel.Win32Exception)
        {
            Fail($"Scripta could not start: {e.Message}");
        }
    }

    private async Task TimeHomeScreenAsync(OpenTimer timer)
    {
        var drawn = $"document.querySelector('{OpenTimer.HomeSelector}') !== null";
        while (!timer.TimedOut)
        {
            if (!timer.Has("home") && _web.CoreWebView2 is { } core && await core.ExecuteScriptAsync(drawn) == "true")
                timer.Mark("home");
            if (timer.Has("home") && timer.Has("engine"))
            {
                timer.Write();
                Close();
                return;
            }
            await Task.Delay(20);
        }
        timer.Write("the home screen never showed");
        Close();
    }

    private async Task SaySlowStartAsync()
    {
        await Task.Delay(SlowStart);
        if (_loading.Visible) _loading.Status = "Still starting. The first start after an update takes longer…";
    }

    private void ConfigureWebView(CoreWebView2 core)
    {
        core.Settings.AreDevToolsEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        // Ctrl+wheel and a touchpad pinch zoom the PDF, which the page handles, not the whole window; a window zoom
        // left from before is put back to normal.
        core.Settings.IsZoomControlEnabled = false;
        core.Settings.IsPinchZoomEnabled = false;
        _web.ZoomFactor = 1.0;
        // Scripta is an app, not a browser: no saving or printing the page, finding in it, reloading, zooming it from
        // the keyboard or new windows. WebView2 ran those even when the page had handled the key. Text editing keys
        // (cut, copy, paste, undo, redo, select all) and movement keys are kept, and the page still gets every key.
        core.Settings.AreBrowserAcceleratorKeysEnabled = false;

        core.NavigationCompleted += (_, _) => _loading.Visible = false;
        core.PermissionRequested += (_, e) =>
        {
            if (e.PermissionKind == CoreWebView2PermissionKind.ClipboardRead && IsEngineAddress(e.Uri))
                e.State = CoreWebView2PermissionState.Allow;
        };
        core.NavigationStarting += (_, e) =>
        {
            if (IsEngineAddress(e.Uri) || e.Uri.StartsWith("about:", StringComparison.Ordinal)) return;
            e.Cancel = true;
            OpenInBrowser(e.Uri);
        };
        core.NewWindowRequested += (_, e) =>
        {
            e.Handled = true;
            OpenInBrowser(e.Uri);
        };
        core.DocumentTitleChanged += (_, _) =>
        {
            var title = core.DocumentTitle;
            Text = string.IsNullOrWhiteSpace(title) ? "Scripta" : title;
        };
    }

    private void OnPageMessage(string json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object || !root.TryGetProperty("type", out var type)) return;
            switch (type.GetString())
            {
                case "scripta.theme" when root.TryGetProperty("dark", out var dark) && dark.ValueKind is JsonValueKind.True or JsonValueKind.False:
                    _dark = dark.GetBoolean();
                    TitleBar.SetDark(Handle, _dark);
                    break;
                case "scripta.printer" when StringField(root, "requestId") is { } requestId:
                    _ = ChangePrinterAsync(requestId, StringField(root, "action"));
                    break;
                case "scripta.updates" when StringField(root, "requestId") is { } updatesRequest:
                    _web.CoreWebView2?.PostWebMessageAsJson(JsonSerializer.Serialize(new
                    {
                        type = "scripta.updates.reply",
                        requestId = updatesRequest,
                        integra = IntegraUpdates.InstalledByIntegra(),
                        canOpenIntegra = IntegraUpdates.ExePath() is not null,
                    }));
                    break;
                case "scripta.openIntegra":
                    IntegraUpdates.Open();
                    break;
                case "scripta.exit":
                    // After this message's handler returns, so WebView2 isn't torn down inside its own callback.
                    BeginInvoke(new Action(Close));
                    break;
                case "scripta.notify" when StringField(root, "title") is { } title:
                    var inUse = ActiveForm == this && WindowState != FormWindowState.Minimized;
                    if (!inUse)
                        Notifications.Show(title, StringField(root, "body") ?? "",
                            () => BeginInvoke(new Action(ShowAndActivate)));
                    break;
            }
        }
        catch (JsonException)
        {
        }
    }

    // Adding or removing waits on Windows' administrator prompt, so it runs off the UI thread.
    private async Task ChangePrinterAsync(string requestId, string? action)
    {
        string? error = null;
        try
        {
            await Task.Run(() =>
            {
                if (action == "add") ScriptaPrinter.Add();
                else if (action == "remove") ScriptaPrinter.Remove();
            });
        }
        catch (ScriptaPrinter.PrinterException e)
        {
            error = e.Message;
        }
        catch (Exception e) when (e is System.ComponentModel.Win32Exception or IOException
                                      or UnauthorizedAccessException or System.Security.SecurityException)
        {
            error = $"Windows couldn't change the Scripta printer: {e.Message}";
        }
        var reply = JsonSerializer.Serialize(new
        {
            type = "scripta.printer.reply", requestId, installed = ScriptaPrinter.IsInstalled(), error,
        });
        _web.CoreWebView2?.PostWebMessageAsJson(reply);
    }

    /// <summary>
    /// A dialog the page opens (Open, Save as, Print) disables this window. When it closes, Windows focuses the window
    /// while it is still disabled, so the focus can't pass on to the page, and no key reached Scripta until a click.
    /// Focus is passed on once the window is enabled again, and whenever the window itself takes it.
    /// </summary>
    protected override void WndProc(ref Message m)
    {
        base.WndProc(ref m);
        const int WM_SETFOCUS = 0x0007, WM_ENABLE = 0x000A;
        if (m.Msg == WM_SETFOCUS || (m.Msg == WM_ENABLE && m.WParam != IntPtr.Zero))
            BeginInvoke(new Action(FocusPage));
    }

    private void FocusPage()
    {
        if (!Enabled || _loading.Visible || _web.CoreWebView2 is null || _web.ContainsFocus) return;
        if (ActiveForm == this) _web.Focus();
    }

    /// <summary>
    /// Keys come here only while Windows has left keyboard focus on the window itself rather than the page, where
    /// Scripta's shortcuts would otherwise do nothing. A Ctrl shortcut is sent on to the page as if pressed there, and
    /// focus goes back to the page for the next key.
    /// </summary>
    protected override bool ProcessCmdKey(ref Message msg, Keys keyData)
    {
        if ((keyData & Keys.Control) != 0 && (keyData & Keys.Alt) == 0 && !_loading.Visible
            && _web.CoreWebView2 is { } core && PageKey(keyData & Keys.KeyCode) is var (key, code))
        {
            var shift = (keyData & Keys.Shift) != 0;
            core.PostWebMessageAsJson(JsonSerializer.Serialize(new
            {
                type = "scripta.key",
                key = shift && key.Length == 1 && char.IsLetter(key[0]) ? key.ToUpperInvariant() : shift && key == "=" ? "+" : key,
                code,
                shift,
            }));
            FocusPage();
            return true;
        }
        return base.ProcessCmdKey(ref msg, keyData);
    }

    /// <summary>The page's names (KeyboardEvent key and code) for a key Scripta's shortcuts use; null for others.</summary>
    private static (string Key, string Code)? PageKey(Keys key) => key switch
    {
        >= Keys.A and <= Keys.Z => (((char)('a' + (key - Keys.A))).ToString(), $"Key{(char)('A' + (key - Keys.A))}"),
        >= Keys.D0 and <= Keys.D9 => (((char)('0' + (key - Keys.D0))).ToString(), $"Digit{key - Keys.D0}"),
        Keys.Oemplus => ("=", "Equal"),
        Keys.OemMinus => ("-", "Minus"),
        Keys.Add => ("+", "NumpadAdd"),
        Keys.Subtract => ("-", "NumpadSubtract"),
        Keys.NumPad0 => ("0", "Numpad0"),
        Keys.Tab => ("Tab", "Tab"),
        _ => null,
    };

    private static string? StringField(JsonElement root, string name) =>
        root.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private bool IsEngineAddress(string uri) =>
        Uri.TryCreate(uri, UriKind.Absolute, out var parsed)
        && parsed.Port == _engine.Port
        && (parsed.Host == "127.0.0.1" || parsed.Host == "localhost");

    private static void OpenInBrowser(string uri)
    {
        if (Uri.TryCreate(uri, UriKind.Absolute, out var parsed) && parsed.Scheme is "http" or "https")
        {
            Process.Start(new ProcessStartInfo(parsed.AbsoluteUri) { UseShellExecute = true });
        }
    }

    private void Fail(string message)
    {
        if (_timer is not null)
        {
            _timer.Write(message);
            Close();
            return;
        }
        MessageBox.Show(this, message, "Scripta", MessageBoxButtons.OK, MessageBoxIcon.Error);
        Close();
    }

    private void OnFormClosing(object? sender, FormClosingEventArgs e)
    {
        if (_closing) return;
        _closing = true;
        if (_timer is null) WindowPlacement.Save(this, _engine.DataDir);
        Hide();
        _engine.Dispose();
        _scanner.Dispose();
    }
}
