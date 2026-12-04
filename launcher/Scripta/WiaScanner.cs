using System.Drawing.Imaging;
using System.Runtime.InteropServices;

namespace Scripta.Launcher;

/// <summary>
/// Scanners Windows knows about (USB, and network scanners added in Settings), driven through WIA 2.0's scripting
/// objects (wiaaut.dll, part of Windows). Late-bound so the build needs no interop assembly. Every member blocks and
/// must run on an STA thread; <see cref="HostScanner"/> gives each call one.
/// </summary>
internal static class WiaScanner
{
    // Property ids and values from wiadef.h.
    private const int ScannerDeviceType = 1;
    private const int DocumentHandlingCapabilities = 3086;
    private const int DocumentHandlingSelect = 3088;
    private const int HorizontalBedSize = 3074;
    private const int VerticalBedSize = 3075;
    private const int HorizontalSheetFeedSize = 3076;
    private const int VerticalSheetFeedSize = 3077;
    private const int Pages = 3096;
    private const int CurrentIntent = 6146;
    private const int HorizontalResolution = 6147;
    private const int VerticalResolution = 6148;
    private const int HorizontalStart = 6149;
    private const int VerticalStart = 6150;
    private const int HorizontalExtent = 6151;
    private const int VerticalExtent = 6152;

    private const int FeederFlag = 0x1;
    private const int FlatbedFlag = 0x2;
    private const int SelectFeeder = 0x1;
    private const int SelectFlatbed = 0x2;

    private const int RangeSubType = 1;
    private const int ListSubType = 2;

    private const int PaperEmpty = unchecked((int)0x80210003);

    private static readonly int[] CommonResolutions = { 100, 150, 200, 300, 400, 600, 1200 };

    public sealed record Scanner(string Id, string Name);

    public sealed record Capabilities(string[] Sources, int[] Resolutions);

    /// <param name="Path">An image file in the scan folder: JPEG for colour and grey, PNG for black and white.</param>
    public sealed record Page(string Path, int Resolution);

    /// <summary>A failure to show the person as it is: what went wrong with the scanner, in plain words.</summary>
    public sealed class ScanException(string message, Exception? inner = null) : Exception(message, inner);

    public static List<Scanner> List()
    {
        var scanners = new List<Scanner>();
        var infos = DeviceManager().DeviceInfos;
        for (var i = 1; i <= (int)infos.Count; i++)
        {
            var info = infos.Item(i);
            if ((int)info.Type != ScannerDeviceType) continue;
            scanners.Add(new Scanner((string)info.DeviceID, (string)(PropertyValue(info.Properties, "Name") ?? "Scanner")));
        }
        return scanners;
    }

    public static Capabilities Describe(string scannerId)
    {
        var device = Connect(scannerId);
        var handling = (int?)ToInt(PropertyValue(device.Properties, DocumentHandlingCapabilities)) ?? FlatbedFlag;
        var sources = new List<string>();
        if ((handling & FlatbedFlag) != 0) sources.Add("Platen");
        if ((handling & FeederFlag) != 0) sources.Add("Feeder");
        if (sources.Count == 0) sources.Add("Platen");

        var resolutions = ResolutionsOf(Property(device.Items.Item(1).Properties, HorizontalResolution));
        return new Capabilities(sources.ToArray(), resolutions);
    }

    /// <summary>
    /// Scans every page the source gives: one from the glass, or the feeder until it runs out. Each page is
    /// written to <paramref name="folder"/>.
    /// </summary>
    public static List<Page> Scan(string scannerId, string source, int resolution, string colorMode, string folder)
    {
        var feeder = source == "Feeder";
        var device = Connect(scannerId);
        TrySet(device.Properties, DocumentHandlingSelect, feeder ? SelectFeeder : SelectFlatbed);
        if (feeder) TrySet(device.Properties, Pages, 1);

        var item = device.Items.Item(1);
        // The intent goes first: drivers reset resolution and extent to suit it.
        Set(item.Properties, CurrentIntent, colorMode switch { "gray" => 2, "bw" => 4, _ => 1 });
        Set(item.Properties, HorizontalResolution, resolution);
        Set(item.Properties, VerticalResolution, resolution);
        SetFullArea(device, item, resolution, feeder);

        var pages = new List<Page>();
        while (true)
        {
            dynamic image;
            try
            {
                image = item.Transfer();
            }
            catch (COMException e) when (e.HResult == PaperEmpty)
            {
                if (pages.Count == 0)
                    throw new ScanException(feeder
                        ? "The document feeder is empty. Load the pages and scan again."
                        : "The scanner has no paper to scan.", e);
                break;
            }
            catch (COMException e)
            {
                throw new ScanException(Explain(e), e);
            }

            pages.Add(Save(image, colorMode, folder, pages.Count + 1, resolution));
            if (!feeder) break;
        }
        return pages;
    }

    private static dynamic DeviceManager()
    {
        var type = Type.GetTypeFromProgID("WIA.DeviceManager")
                   ?? throw new ScanException("Windows' scanning service (WIA) is not available on this PC.");
        return Activator.CreateInstance(type)!;
    }

    private static dynamic Connect(string scannerId)
    {
        var infos = DeviceManager().DeviceInfos;
        for (var i = 1; i <= (int)infos.Count; i++)
        {
            var info = infos.Item(i);
            if ((string)info.DeviceID != scannerId) continue;
            try
            {
                return info.Connect();
            }
            catch (COMException e)
            {
                throw new ScanException(Explain(e), e);
            }
        }
        throw new ScanException("That scanner is no longer connected. Check its cable and power, then try again.");
    }

    /// <summary>Asks for the whole glass or sheet, in pixels at the chosen resolution, clamped to what the driver allows.</summary>
    private static void SetFullArea(dynamic device, dynamic item, int resolution, bool feeder)
    {
        var widthThousandths = ToInt(PropertyValue(device.Properties, feeder ? HorizontalSheetFeedSize : HorizontalBedSize));
        var heightThousandths = ToInt(PropertyValue(device.Properties, feeder ? VerticalSheetFeedSize : VerticalBedSize));
        TrySet(item.Properties, HorizontalStart, 0);
        TrySet(item.Properties, VerticalStart, 0);
        if (widthThousandths is > 0) TrySetClamped(item.Properties, HorizontalExtent, widthThousandths.Value * resolution / 1000);
        if (heightThousandths is > 0) TrySetClamped(item.Properties, VerticalExtent, heightThousandths.Value * resolution / 1000);
    }

    /// <summary>
    /// Re-encodes whatever the driver handed over (usually BMP, which is huge at 600 dpi) as JPEG, or PNG for
    /// black and white, where JPEG would smear the edges of text.
    /// </summary>
    private static Page Save(dynamic image, string colorMode, string folder, int number, int resolution)
    {
        byte[] bytes = (byte[])image.FileData.BinaryData;
        using var input = new MemoryStream(bytes);
        Image bitmap;
        try
        {
            bitmap = Image.FromStream(input);
        }
        catch (ArgumentException e)
        {
            throw new ScanException("The scanner sent a page Scripta couldn't read.", e);
        }
        using var _ = bitmap;
        var bw = colorMode == "bw";
        var path = Path.Combine(folder, $"page-{number:D3}-{Guid.NewGuid():N}.{(bw ? "png" : "jpg")}");
        if (bw)
        {
            bitmap.Save(path, ImageFormat.Png);
        }
        else
        {
            var jpeg = ImageCodecInfo.GetImageEncoders().First(codec => codec.FormatID == ImageFormat.Jpeg.Guid);
            using var options = new EncoderParameters(1);
            options.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 90L);
            bitmap.Save(path, jpeg, options);
        }
        return new Page(path, resolution);
    }

    private static int[] ResolutionsOf(dynamic? property)
    {
        if (property is null) return new[] { 150, 200, 300, 600 };
        var subType = (int)property.SubType;
        if (subType == ListSubType)
        {
            var values = property.SubTypeValues;
            var list = new List<int>();
            for (var i = 1; i <= (int)values.Count; i++)
                if (ToInt(values.Item(i)) is int value) list.Add(value);
            return list.Distinct().Order().ToArray();
        }
        if (subType == RangeSubType)
        {
            int min = (int)property.SubTypeMin, max = (int)property.SubTypeMax, step = Math.Max(1, (int)property.SubTypeStep);
            return CommonResolutions.Where(r => r >= min && r <= max && (r - min) % step == 0).ToArray();
        }
        return ToInt(property.Value) is int current ? new[] { current } : new[] { 300 };
    }

    private static dynamic? Property(dynamic properties, int id)
    {
        for (var i = 1; i <= (int)properties.Count; i++)
        {
            var property = properties.Item(i);
            if ((int)property.PropertyID == id) return property;
        }
        return null;
    }

    private static object? PropertyValue(dynamic properties, int id) => Property(properties, id)?.Value;

    private static object? PropertyValue(dynamic properties, string name)
    {
        for (var i = 1; i <= (int)properties.Count; i++)
        {
            var property = properties.Item(i);
            if ((string)property.Name == name) return property.Value;
        }
        return null;
    }

    private static void Set(dynamic properties, int id, int value)
    {
        var property = Property(properties, id)
                       ?? throw new ScanException("This scanner's driver doesn't offer the chosen settings.");
        try
        {
            property.Value = value;
        }
        catch (COMException e)
        {
            throw new ScanException(id is HorizontalResolution or VerticalResolution
                ? $"This scanner can't scan at {value} dpi. Pick another resolution."
                : "This scanner can't scan with those settings.", e);
        }
    }

    // Optional settings: a driver that refuses one still scans with its own default.
    private static void TrySet(dynamic properties, int id, int value)
    {
        try
        {
            var property = Property(properties, id);
            if (property is not null) property.Value = value;
        }
        catch (COMException)
        {
        }
    }

    private static void TrySetClamped(dynamic properties, int id, int value)
    {
        try
        {
            var property = Property(properties, id);
            if (property is null) return;
            if ((int)property.SubType == RangeSubType) value = Math.Clamp(value, (int)property.SubTypeMin, (int)property.SubTypeMax);
            property.Value = value;
        }
        catch (COMException)
        {
        }
    }

    private static int? ToInt(object? value) =>
        value is null ? null : value is IConvertible ? Convert.ToInt32(value, System.Globalization.CultureInfo.InvariantCulture) : null;

    private static string Explain(COMException e) => unchecked((uint)e.HResult) switch
    {
        0x80210002 => "Paper is jammed in the scanner. Clear it and scan again.",
        0x80210005 => "The scanner is off or disconnected. Check its cable and power, then try again.",
        0x80210006 => "The scanner is busy. Wait for it to finish, then try again.",
        0x80210007 => "The scanner is warming up. Try again in a moment.",
        0x80210016 => "The scanner's lid or cover is open. Close it and scan again.",
        0x80210017 => "The scanner's lamp is off. Try again in a moment.",
        0x8021000C or 0x80210015 => "Windows can't reach that scanner. Check its cable and power, then try again.",
        _ => $"The scanner reported an error ({e.Message.Trim()}).",
    };
}
