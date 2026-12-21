import { useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { Menu } from "@mantine/core";
import { Icon, type IconName } from "@app/ui/Icon";
import { useTitleBarStrip } from "@app/contexts/TitleBarStripContext";
import { useWorkbenchBar } from "@app/contexts/WorkbenchBarContext";
import { useAllFiles } from "@app/contexts/FileContext";
import { useNavigationState } from "@app/contexts/NavigationContext";
import ScanModal from "@app/components/shared/ScanModal";
import { alert } from "@app/components/toast";
import { useTitleBarNavigation } from "@app/components/layout/useTitleBarNavigation";
import {
  fileMenuShortcutLabel,
  type FileMenuCommand,
} from "@app/components/layout/fileMenuShortcuts";
import { useFileMenuKeys } from "@app/components/layout/useFileMenuKeys";
import { DOCS_PATH, HAS_DOCS } from "@app/routes/docsRoute";
import { useOpenFiles } from "@app/hooks/useOpenFiles";
import { useRecentFiles } from "@app/hooks/useRecentFiles";
import { canExitApp, exitApp } from "@app/services/hostWindow";
import {
  blankPdf,
  imageToPdf,
  readClipboard,
  textToPdf,
  untitledName,
  type ClipboardContent,
} from "@app/services/newDocuments";
import type { ScriptaFileStub } from "@app/types/fileContext";

// What the Merge tool combines (MergeController's @ToolIO input extensions).
const COMBINABLE_FILE_TYPES =
  ".pdf,.png,.jpg,.jpeg,.gif,.bmp,.tif,.tiff,.webp,.svg,.psd";

/**
 * The strip's Menu button. It is portalled into the strip from inside the app
 * because Mantine's Menu needs the UI provider, which sits below the strip.
 * Renders nothing while the strip is off, without calling those hooks.
 */
export function TitleBarMenu() {
  const strip = useTitleBarStrip();
  if (!strip.enabled || !strip.menuSlot) return null;
  return <MenuButton slot={strip.menuSlot} />;
}

/**
 * A desktop PDF app's File menu. Each command runs what Scripta already has:
 * Open is the sidebar's "Open from computer", Save, Print and Close are the
 * workbench bar's buttons (offered when they are), and From files opens the
 * Merge tool as Explorer's "Combine" does.
 */
function MenuButton({ slot }: { slot: HTMLElement }) {
  const { t } = useTranslation();
  const { host, guarded, navigate, showLibrary, openSettings } =
    useTitleBarNavigation();
  const { fileCommands, fileCommandsAvailable: available } = useWorkbenchBar();
  const { fileStubs } = useAllFiles();
  const { selectedTool } = useNavigationState();
  const openFiles = useOpenFiles();
  const recent = useRecentFiles();
  const [scanOpen, setScanOpen] = useState(false);
  const [recentEntries, setRecentEntries] = useState<ScriptaFileStub[]>([]);
  const [clipboard, setClipboard] = useState<ClipboardContent | null>(null);
  const combineInput = useRef<HTMLInputElement>(null);

  const reportFailure = (cause: unknown) => {
    console.error("[TitleBarMenu] Could not make the document", cause);
    alert({
      alertType: "error",
      title: t(
        "titleBar.fileMenu.newFailed",
        "The new document couldn't be made",
      ),
      expandable: false,
      durationMs: 5000,
    });
  };

  const openNew = (make: (name: string) => Promise<File>) => {
    const name = untitledName(fileStubs.map((stub) => stub.name));
    make(name)
      .then((file) => openFiles([file], "open"))
      .catch(reportFailure);
  };

  const run = (command: FileMenuCommand) => {
    const commands = fileCommands.current;
    if (command === "new") openNew(blankPdf);
    else if (command === "open") host?.actions.current?.openFromComputer?.();
    else if (command === "save" && available.save) void commands?.save();
    else if (command === "saveAs" && available.save) void commands?.saveAs();
    else if (command === "print" && available.print) commands?.print();
    else if (command === "close" && available.close) void commands?.close();
  };

  // Form filling saves its own form on Ctrl+S.
  useFileMenuKeys(run, selectedTool === "formFill");

  const onMenuOpen = () => {
    void readClipboard().then(setClipboard);
    if (recent.hasRecent) void recent.load().then(setRecentEntries);
    else setRecentEntries([]);
  };

  const fromClipboard = () => {
    const content = clipboard;
    if (!content) return;
    openNew((name) =>
      content.kind === "image"
        ? imageToPdf(content.image, name)
        : textToPdf(content.text, name),
    );
  };

  return createPortal(
    <>
      <Menu
        position="bottom-start"
        width="16rem"
        withinPortal
        onOpen={onMenuOpen}
      >
        <Menu.Target>
          <button
            type="button"
            className="title-bar-button title-bar-button--labelled"
            data-testid="title-bar-menu"
          >
            <Icon name="menu" size="1rem" />
            <span>{t("titleBar.menu", "Menu")}</span>
          </button>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Sub>
            <Menu.Sub.Target>
              <Menu.Sub.Item
                leftSection={<Icon name="file-plus" size="1rem" />}
              >
                {t("titleBar.fileMenu.new", "New")}
              </Menu.Sub.Item>
            </Menu.Sub.Target>
            <Menu.Sub.Dropdown>
              <Menu.Item
                rightSection={<Shortcut command="new" />}
                onClick={() => run("new")}
              >
                {t("titleBar.fileMenu.blankPdf", "Blank PDF")}
              </Menu.Item>
              <Menu.Item onClick={() => combineInput.current?.click()}>
                {t("titleBar.fileMenu.fromFiles", "From files…")}
              </Menu.Item>
              <Menu.Item onClick={() => setScanOpen(true)}>
                {t("titleBar.fileMenu.fromScanner", "From scanner…")}
              </Menu.Item>
              <Menu.Item disabled={!clipboard} onClick={fromClipboard}>
                {t("titleBar.fileMenu.fromClipboard", "From clipboard")}
              </Menu.Item>
            </Menu.Sub.Dropdown>
          </Menu.Sub>
          <Menu.Item
            leftSection={<Icon name="file-up" size="1rem" />}
            rightSection={<Shortcut command="open" />}
            disabled={!host?.hasOpenFromComputer}
            onClick={() => run("open")}
          >
            {t("titleBar.fileMenu.open", "Open…")}
          </Menu.Item>
          <Menu.Sub>
            <Menu.Sub.Target>
              <Menu.Sub.Item
                leftSection={<Icon name="clock" size="1rem" />}
                disabled={recentEntries.length === 0}
              >
                {t("titleBar.fileMenu.openRecent", "Open recent")}
              </Menu.Sub.Item>
            </Menu.Sub.Target>
            <Menu.Sub.Dropdown>
              {recentEntries.map((stub) => (
                <Menu.Item
                  key={stub.id}
                  onClick={() => {
                    void recent.open(stub).catch(reportFailure);
                  }}
                >
                  {stub.name}
                </Menu.Item>
              ))}
              <Menu.Divider />
              <Menu.Item
                onClick={() => {
                  recent.clear();
                  setRecentEntries([]);
                }}
              >
                {t("titleBar.fileMenu.clearRecent", "Clear list")}
              </Menu.Item>
            </Menu.Sub.Dropdown>
          </Menu.Sub>
          <Menu.Divider />
          <CommandItem
            icon="save"
            command="save"
            disabled={!available.save}
            onRun={run}
          >
            {t("titleBar.fileMenu.save", "Save")}
          </CommandItem>
          <CommandItem command="saveAs" disabled={!available.save} onRun={run}>
            {t("titleBar.fileMenu.saveAs", "Save as…")}
          </CommandItem>
          <CommandItem
            icon="printer"
            command="print"
            disabled={!available.print}
            onRun={run}
          >
            {t("titleBar.fileMenu.print", "Print…")}
          </CommandItem>
          <CommandItem
            icon="x"
            command="close"
            disabled={!available.close}
            onRun={run}
          >
            {t("titleBar.fileMenu.close", "Close file")}
          </CommandItem>
          <Menu.Divider />
          <Menu.Item
            leftSection={<Icon name="scan" size="1rem" />}
            onClick={() => setScanOpen(true)}
          >
            {t("titleBar.scanFromScanner", "Scan from a scanner…")}
          </Menu.Item>
          <Menu.Item
            leftSection={<Icon name="folder" size="1rem" />}
            onClick={showLibrary}
          >
            {t("fileSidebar.myFiles", "File library")}
          </Menu.Item>
          <Menu.Item
            leftSection={<Icon name="settings" size="1rem" />}
            onClick={openSettings}
          >
            {t("settings.title", "Settings")}
          </Menu.Item>
          {HAS_DOCS && (
            <Menu.Item
              leftSection={<Icon name="book-open" size="1rem" />}
              onClick={() => guarded(() => navigate(DOCS_PATH))}
            >
              {t("quickNav.docs", "Documentation")}
            </Menu.Item>
          )}
          {canExitApp() && (
            <>
              <Menu.Divider />
              <Menu.Item
                leftSection={<Icon name="log-out" size="1rem" />}
                onClick={() => guarded(exitApp)}
              >
                {t("titleBar.fileMenu.exit", "Exit")}
              </Menu.Item>
            </>
          )}
        </Menu.Dropdown>
      </Menu>
      <input
        ref={combineInput}
        type="file"
        multiple
        accept={COMBINABLE_FILE_TYPES}
        style={{ display: "none" }}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          void openFiles(files, "combine");
        }}
        data-testid="title-bar-menu-combine-input"
      />
      <ScanModal opened={scanOpen} onClose={() => setScanOpen(false)} />
    </>,
    slot,
  );
}

function Shortcut({ command }: { command: FileMenuCommand }) {
  return (
    <span className="title-bar-menu-shortcut">
      {fileMenuShortcutLabel(command)}
    </span>
  );
}

function CommandItem({
  icon,
  command,
  disabled,
  onRun,
  children,
}: {
  icon?: IconName;
  command: FileMenuCommand;
  disabled: boolean;
  onRun: (command: FileMenuCommand) => void;
  children: ReactNode;
}) {
  return (
    <Menu.Item
      leftSection={icon ? <Icon name={icon} size="1rem" /> : undefined}
      rightSection={<Shortcut command={command} />}
      disabled={disabled}
      onClick={() => onRun(command)}
    >
      {children}
    </Menu.Item>
  );
}
