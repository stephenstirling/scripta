using System.Security;
using Windows.Data.Xml.Dom;
using Windows.UI.Notifications;

namespace Scripta.Launcher;

/// <summary>
/// Windows notifications, for work the page finished while the person was elsewhere. Shown under
/// <see cref="AppIdentity.AppUserModelId"/>, which Windows only accepts from a program with a Start menu shortcut
/// carrying that id (the installer makes one); from a copy run without installing, they are silently skipped.
/// </summary>
internal static class Notifications
{
    /// <param name="onClick">Runs on a background thread when the notification is clicked.</param>
    public static void Show(string title, string body, Action onClick)
    {
        try
        {
            var xml = new XmlDocument();
            xml.LoadXml(
                "<toast><visual><binding template=\"ToastGeneric\">" +
                $"<text>{SecurityElement.Escape(title)}</text><text>{SecurityElement.Escape(body)}</text>" +
                "</binding></visual></toast>");
            var toast = new ToastNotification(xml);
            toast.Activated += (_, _) => onClick();
            ToastNotificationManager.CreateToastNotifier(AppIdentity.AppUserModelId).Show(toast);
        }
        catch (Exception e) when (e is System.Runtime.InteropServices.COMException or ArgumentException
                                      or UnauthorizedAccessException)
        {
        }
    }
}
