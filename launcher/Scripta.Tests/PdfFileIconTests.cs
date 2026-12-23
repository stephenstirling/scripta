using System.Drawing;
using Xunit;

namespace Scripta.Tests;

/// <summary>
/// ScriptaPdf.ico, the icon the installer gives PDF files: every size Windows asks for is present at its own
/// dimensions (drawn per size by frontend/editor/scripts/make-pdf-file-icon.mjs), and it isn't the app's icon.
/// </summary>
public sealed class PdfFileIconTests
{
    private static readonly int[] Sizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256];

    private static string Launcher(string name)
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            var file = Path.Combine(dir.FullName, "launcher", "Scripta", name);
            if (File.Exists(file)) return file;
        }
        throw new FileNotFoundException(name);
    }

    [Fact]
    public void HoldsEverySizeAtItsOwnDimensions()
    {
        var bytes = File.ReadAllBytes(Launcher("ScriptaPdf.ico"));
        var count = BitConverter.ToUInt16(bytes, 4);
        var sizes = Enumerable.Range(0, count).Select(i => bytes[6 + 16 * i] is 0 ? 256 : bytes[6 + 16 * i]).ToArray();
        Assert.Equal(Sizes, sizes);
    }

    [Theory]
    [InlineData(16)]
    [InlineData(32)]
    [InlineData(48)]
    public void WindowsReadsEachSizeAndItDiffersFromTheAppIcon(int size)
    {
        using var file = new Icon(Launcher("ScriptaPdf.ico"), size, size);
        using var app = new Icon(Launcher("Scripta.ico"), size, size);
        using var page = file.ToBitmap();
        using var logo = app.ToBitmap();
        Assert.Equal(size, page.Width);
        // A white page: the middle column near the top is white, where the app icon is indigo.
        var top = page.GetPixel(size / 2 - 1, size / 6);
        Assert.True(top.R > 240 && top.G > 240 && top.B > 240, $"expected the white page at {size} px, got {top}");
        Assert.NotEqual(top.ToArgb(), logo.GetPixel(size / 2 - 1, size / 6).ToArgb());
    }
}
