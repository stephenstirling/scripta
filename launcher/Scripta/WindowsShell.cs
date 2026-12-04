using System.Runtime.InteropServices;
using System.Text;

namespace Scripta.Launcher;

/// <summary>
/// Scripta's identity to the Windows shell, which ties together the taskbar button, the jump list, recent files and
/// notifications. Must match <c>AppUserModelID</c> on the Start menu shortcut in installer/Scripta.iss: without that
/// shortcut, Windows drops Scripta's notifications.
/// </summary>
internal static class AppIdentity
{
    public const string AppUserModelId = "StephenStirling.Scripta";

    [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
    private static extern void SetCurrentProcessExplicitAppUserModelID(string appId);

    /// <summary>Before any window is created, or the taskbar groups it under the default identity.</summary>
    public static void Claim() => SetCurrentProcessExplicitAppUserModelID(AppUserModelId);
}

/// <summary>Files Scripta opened, for the Recent list in its jump list and in Windows' own recent files.</summary>
internal static class RecentDocuments
{
    private const uint ShardPathW = 0x3;

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    private static extern void SHAddToRecentDocs(uint flags, string path);

    /// <remarks>Windows lists a file only for the program its type is registered to, so only PDFs show under Scripta.</remarks>
    public static void Add(string path) => SHAddToRecentDocs(ShardPathW, path);
}

/// <summary>The title bar's colours, which Windows draws and the page can't reach.</summary>
internal static class TitleBar
{
    private const int DwmwaUseImmersiveDarkMode = 20;

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);

    public static void SetDark(IntPtr hwnd, bool dark)
    {
        var value = dark ? 1 : 0;
        DwmSetWindowAttribute(hwnd, DwmwaUseImmersiveDarkMode, ref value, sizeof(int));
    }

    /// <summary>Windows' own app mode, for the moments before the page says which theme it shows.</summary>
    public static bool SystemPrefersDark()
    {
        using var key = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(
            @"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize");
        return key?.GetValue("AppsUseLightTheme") is int light && light == 0;
    }
}

/// <summary>
/// The menu on Scripta's taskbar button: recently opened PDFs, plus tasks that start Scripta with a
/// <see cref="FileRequest"/> switch (handed to the running copy when there is one).
/// </summary>
internal static class JumpList
{
    private const int KnownCategoryRecent = 2;
    private static readonly Guid IObjectArrayId = new("92CA9DCD-5622-4BBA-A805-5E9F541BD8C9");
    private static PropertyKey TitleKey = new(new Guid("F29F85E0-4FF9-1068-AB91-08002B27B3D9"), 2);

    public static void Publish(IEnumerable<(string Title, string Action)> tasks)
    {
        var exe = Environment.ProcessPath;
        if (exe is null) return;
        try
        {
            var list = (ICustomDestinationList)new CDestinationList();
            list.SetAppID(AppIdentity.AppUserModelId);
            var arrayId = IObjectArrayId;
            Marshal.ThrowExceptionForHR(list.BeginList(out _, ref arrayId, out _));
            try
            {
                list.AppendKnownCategory(KnownCategoryRecent);
            }
            catch (COMException)
            {
                // Windows refuses the Recent category while .pdf isn't registered to Scripta; the tasks still work.
            }

            var collection = (IObjectCollection)new CEnumerableObjectCollection();
            foreach (var (title, action) in tasks) collection.AddObject(Link(exe, title, action));
            Marshal.ThrowExceptionForHR(list.AddUserTasks((IObjectArray)collection));
            list.CommitList();
        }
        catch (COMException)
        {
            // A jump list is a convenience: Scripta works the same without one.
        }
    }

    private static IShellLinkW Link(string exe, string title, string action)
    {
        var link = (IShellLinkW)new CShellLink();
        link.SetPath(exe);
        link.SetArguments("--" + action);
        link.SetIconLocation(exe, 0);
        link.SetDescription(title);

        var store = (IPropertyStore)link;
        var value = new PropVariant { Type = 31, Pointer = Marshal.StringToCoTaskMemUni(title) }; // VT_LPWSTR
        try
        {
            store.SetValue(ref TitleKey, ref value);
            store.Commit();
        }
        finally
        {
            Marshal.FreeCoTaskMem(value.Pointer);
        }
        return link;
    }

    [StructLayout(LayoutKind.Sequential, Pack = 4)]
    private struct PropertyKey(Guid formatId, uint propertyId)
    {
        public Guid FormatId = formatId;
        public uint PropertyId = propertyId;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct PropVariant
    {
        public ushort Type;
        private ushort _reserved1, _reserved2, _reserved3;
        public IntPtr Pointer;
        private IntPtr _rest;
    }

    [ComImport, Guid("77F10CF0-3DB5-4966-B520-B7C54FD35ED6"), ClassInterface(ClassInterfaceType.None)]
    private class CDestinationList;

    [ComImport, Guid("2D3468C1-36A7-43B6-AC24-D3F02FD9607A"), ClassInterface(ClassInterfaceType.None)]
    private class CEnumerableObjectCollection;

    [ComImport, Guid("00021401-0000-0000-C000-000000000046"), ClassInterface(ClassInterfaceType.None)]
    private class CShellLink;

    // Declarations follow the vtable order in shobjidl_core.h and propsys.h; a method out of order calls the wrong one.
    [ComImport, Guid("6332DEBF-87B5-4670-90C0-5E57B408A49E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface ICustomDestinationList
    {
        void SetAppID([MarshalAs(UnmanagedType.LPWStr)] string appId);
        [PreserveSig] int BeginList(out uint minSlots, ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out object removed);
        [PreserveSig] int AppendCategory([MarshalAs(UnmanagedType.LPWStr)] string category, IObjectArray items);
        void AppendKnownCategory(int category);
        [PreserveSig] int AddUserTasks(IObjectArray tasks);
        void CommitList();
        void GetRemovedDestinations(ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out object removed);
        void DeleteList([MarshalAs(UnmanagedType.LPWStr)] string appId);
        void AbortList();
    }

    [ComImport, Guid("92CA9DCD-5622-4BBA-A805-5E9F541BD8C9"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IObjectArray
    {
        void GetCount(out uint count);
        void GetAt(uint index, ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out object item);
    }

    [ComImport, Guid("5632B1A4-E38A-400A-928A-D4CD63230295"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IObjectCollection
    {
        void GetCount(out uint count);
        void GetAt(uint index, ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out object item);
        void AddObject([MarshalAs(UnmanagedType.Interface)] object item);
        void AddFromArray(IObjectArray source);
        void RemoveObjectAt(uint index);
        void Clear();
    }

    [ComImport, Guid("000214F9-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IShellLinkW
    {
        void GetPath([MarshalAs(UnmanagedType.LPWStr)] StringBuilder file, int size, IntPtr findData, uint flags);
        void GetIDList(out IntPtr idList);
        void SetIDList(IntPtr idList);
        void GetDescription([MarshalAs(UnmanagedType.LPWStr)] StringBuilder name, int size);
        void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string name);
        void GetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] StringBuilder dir, int size);
        void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string dir);
        void GetArguments([MarshalAs(UnmanagedType.LPWStr)] StringBuilder args, int size);
        void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string args);
        void GetHotkey(out short hotkey);
        void SetHotkey(short hotkey);
        void GetShowCmd(out int showCmd);
        void SetShowCmd(int showCmd);
        void GetIconLocation([MarshalAs(UnmanagedType.LPWStr)] StringBuilder path, int size, out int index);
        void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string path, int index);
        void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string path, uint reserved);
        void Resolve(IntPtr hwnd, uint flags);
        void SetPath([MarshalAs(UnmanagedType.LPWStr)] string file);
    }

    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IPropertyStore
    {
        void GetCount(out uint count);
        void GetAt(uint index, out PropertyKey key);
        void GetValue(ref PropertyKey key, out PropVariant value);
        void SetValue(ref PropertyKey key, ref PropVariant value);
        void Commit();
    }
}
