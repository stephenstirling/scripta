import { beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MantineProvider } from "@mantine/core";
import AddFileCard from "@app/components/fileEditor/AddFileCard";

const mocks = vi.hoisted(() => ({
  openFilesModal: vi.fn(),
  openFilesFromDisk: vi.fn(),
  openFolderCreation: vi.fn(),
  signedIn: true,
  canCreateFolders: true,
}));

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: vi.fn() },
  useTranslation: () => ({
    t: (key: string, fallback?: string) => fallback ?? key,
  }),
}));
vi.mock("@app/contexts/FilesModalContext", () => ({
  useFilesModalContext: () => ({ openFilesModal: mocks.openFilesModal }),
}));
vi.mock("@app/hooks/useProcessingFolderCreation", () => ({
  useProcessingFolderCreation: () => ({
    open: mocks.canCreateFolders ? mocks.openFolderCreation : undefined,
    dialog: null,
  }),
}));
vi.mock("@app/components/policies/usePoliciesEnabled", () => ({
  usePoliciesEnabled: () => mocks.signedIn,
}));
vi.mock("@app/services/openFilesFromDisk", () => ({
  openFilesFromDisk: mocks.openFilesFromDisk,
}));
vi.mock("@app/ui/Logo", () => ({ Logo: () => null }));

function renderCard(onFilesSelected = vi.fn()) {
  render(
    // Test env drops Mantine's transitions and portals, so the menu opens
    // synchronously instead of racing the timeout under a loaded CI run.
    <MantineProvider env="test">
      <AddFileCard onFilesSelected={onFilesSelected} />
    </MantineProvider>,
  );
  return onFilesSelected;
}

async function openMoreOptions() {
  await userEvent.click(
    screen.getByRole("button", { name: "More ways to open files" }),
  );
}

describe("AddFileCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.signedIn = true;
    mocks.canCreateFolders = true;
  });

  test("Add Files opens the file library", async () => {
    renderCard();
    await userEvent.click(screen.getByRole("button", { name: "Add Files" }));
    expect(mocks.openFilesModal).toHaveBeenCalledTimes(1);
    expect(mocks.openFilesFromDisk).not.toHaveBeenCalled();
  });

  test("opening from the computer hands picked files to the workbench", async () => {
    const picked = [new File(["%PDF"], "a.pdf")];
    mocks.openFilesFromDisk.mockResolvedValue(picked);
    const onFilesSelected = renderCard();

    await openMoreOptions();
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Open from computer" }),
    );

    await waitFor(() => expect(onFilesSelected).toHaveBeenCalledWith(picked));
    expect(mocks.openFilesModal).not.toHaveBeenCalled();
  });

  test("the menu trigger carries the menu's state", async () => {
    renderCard();
    await openMoreOptions();
    expect(
      screen
        .getByRole("button", { name: "More ways to open files" })
        .getAttribute("aria-expanded"),
    ).toBe("true");
  });

  test("hides Process a folder in builds without processing", () => {
    mocks.canCreateFolders = false;
    renderCard();
    expect(
      screen.queryByRole("button", { name: "processingFolders.setup.title" }),
    ).toBeNull();
  });

  test("disables Process a folder when signed out", () => {
    mocks.signedIn = false;
    renderCard();
    const folder = screen.getByRole("button", {
      name: "processingFolders.setup.title",
    }) as HTMLButtonElement;
    expect(folder.disabled).toBe(true);
  });

  test("Process a folder opens the folder setup", async () => {
    renderCard();
    await userEvent.click(
      screen.getByRole("button", { name: "processingFolders.setup.title" }),
    );
    expect(mocks.openFolderCreation).toHaveBeenCalledTimes(1);
  });
});
