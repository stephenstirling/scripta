using System.ComponentModel;

namespace Scripta.Launcher;

/// <summary>
/// What the window shows from the moment it opens until the page has loaded: the Scripta logo, a line of
/// status text and a moving bar, drawn by the window itself so it is up before WebView2 or the engine are.
/// Colours are the app's own (docs/design/UI_DESIGN.md: --c-bg, --c-text, --c-text-subtle, --c-primary).
/// </summary>
internal sealed class LoadingScreen : Control
{
    // Logical pixels from the window's vertical centre: the logo sits above it, the rest below.
    private const int LogoSize = 72;
    private const int TitleTop = 16;
    private const int StatusTop = 50;
    private const int BarTop = 88;
    private const int BarWidth = 160;
    private const int BarHeight = 3;
    private const int SweepWidth = 48;
    private static readonly TimeSpan SweepPeriod = TimeSpan.FromSeconds(1.2);

    private readonly Image _logo = LoadLogo();
    private readonly System.Windows.Forms.Timer _animation = new() { Interval = 16 };
    private readonly DateTime _shownAt = DateTime.UtcNow;
    private string _status = "Starting Scripta…";
    private bool _dark;

    public LoadingScreen()
    {
        SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer
                 | ControlStyles.ResizeRedraw | ControlStyles.UserPaint, true);
        _animation.Tick += (_, _) => Invalidate(BarBounds());
        VisibleChanged += (_, _) => _animation.Enabled = Visible;
        Dark = false;
    }

    [DesignerSerializationVisibility(DesignerSerializationVisibility.Hidden)]
    public bool Dark
    {
        get => _dark;
        set
        {
            _dark = value;
            BackColor = value ? Color.FromArgb(0x1e, 0x1e, 0x1e) : Color.FromArgb(0xf5, 0xf5, 0xf5);
            Invalidate();
        }
    }

    [DesignerSerializationVisibility(DesignerSerializationVisibility.Hidden)]
    public string Status
    {
        get => _status;
        set
        {
            _status = value;
            Invalidate();
        }
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
        g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
        var centre = ClientSize.Height / 2;
        var logo = Scale(LogoSize);
        g.DrawImage(_logo, (ClientSize.Width - logo) / 2, centre - logo, logo, logo);

        using var title = new Font("Segoe UI Semibold", 15F);
        using var body = new Font("Segoe UI", 10.5F);
        var text = _dark ? Color.FromArgb(0xe6, 0xe6, 0xe6) : Color.FromArgb(0x2c, 0x2c, 0x2c);
        var subtle = _dark ? Color.FromArgb(0x9c, 0x9c, 0x9c) : Color.FromArgb(0x6e, 0x6e, 0x6e);
        DrawCentred(g, "Scripta", title, text, centre + Scale(TitleTop));
        DrawCentred(g, _status, body, subtle, centre + Scale(StatusTop));

        var bar = BarBounds();
        using var track = new SolidBrush(_dark ? Color.FromArgb(0x44, 0x44, 0x44) : Color.FromArgb(0xd5, 0xd5, 0xd5));
        using var accent = new SolidBrush(Color.FromArgb(0x14, 0x73, 0xe6));
        g.FillRectangle(track, bar);
        var phase = (DateTime.UtcNow - _shownAt).TotalMilliseconds % SweepPeriod.TotalMilliseconds / SweepPeriod.TotalMilliseconds;
        var sweep = Scale(SweepWidth);
        var x = bar.Left - sweep + (int)((bar.Width + sweep) * phase);
        var clip = g.Clip;
        g.SetClip(bar);
        g.FillRectangle(accent, x, bar.Top, sweep, bar.Height);
        g.Clip = clip;
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _animation.Dispose();
            _logo.Dispose();
        }
        base.Dispose(disposing);
    }

    private Rectangle BarBounds()
    {
        var width = Scale(BarWidth);
        var top = ClientSize.Height / 2 + Scale(BarTop);
        return new Rectangle((ClientSize.Width - width) / 2, top, width, Math.Max(2, Scale(BarHeight)));
    }

    private void DrawCentred(Graphics g, string value, Font font, Color colour, int top) =>
        TextRenderer.DrawText(g, value, font, new Rectangle(0, top, ClientSize.Width, font.Height + Scale(4)), colour,
            TextFormatFlags.HorizontalCenter | TextFormatFlags.NoPrefix | TextFormatFlags.EndEllipsis);

    private int Scale(int logical) => (int)Math.Round(logical * DeviceDpi / 96.0);

    private static Image LoadLogo()
    {
        using var stream = typeof(LoadingScreen).Assembly.GetManifestResourceStream("Scripta.png")
                           ?? throw new InvalidOperationException("The Scripta logo is not embedded in the launcher.");
        // GDI+ reads from the stream for the image's whole life, so the stream is copied out before it closes.
        using var decoded = Image.FromStream(stream);
        return new Bitmap(decoded);
    }
}
