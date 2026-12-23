import type { StepType } from "@reactour/tour";
import type { TFunction } from "i18next";
import {
  revealPickerTool,
  waitForElement,
  waitForHighlightable,
} from "@app/components/onboarding/tourUtils";

export enum TourStep {
  ALL_TOOLS,
  SELECT_CROP_TOOL,
  TOOL_INTERFACE,
  FILES_BUTTON,
  FILE_SOURCES,
  WORKBENCH,
  ACTIVE_FILES,
  FILE_CHECKBOX,
  CROP_SETTINGS,
  RUN_BUTTON,
  RESULTS,
  FILE_REPLACEMENT,
  PIN_BUTTON,
  WRAP_UP,
}

interface UserStepActions {
  saveWorkbenchState: () => void;
  closeFilesModal: () => void;
  backToAllTools: () => void;
  selectCropTool: () => void;
  loadSampleFile: () => void;
  switchToActiveFiles: () => void;
  pinFile: () => void;
  revealFileCardHoverMenu: () => void;
  modifyCropSettings: () => void;
  executeTool: () => void;
  openFilesModal: () => void;
  openSettingsHelpSection: () => void;
}

interface CreateUserStepsConfigArgs {
  t: TFunction;
  actions: UserStepActions;
}

export function createUserStepsConfig({
  t,
  actions,
}: CreateUserStepsConfigArgs): Record<TourStep, StepType> {
  const {
    saveWorkbenchState,
    closeFilesModal,
    backToAllTools,
    selectCropTool,
    loadSampleFile,
    switchToActiveFiles,
    pinFile,
    revealFileCardHoverMenu,
    modifyCropSettings,
    executeTool,
    openFilesModal,
    openSettingsHelpSection,
  } = actions;

  return {
    [TourStep.ALL_TOOLS]: {
      selector: '[data-tour="tool-panel"]',
      content: t(
        "onboarding.allTools",
        "This is the <strong>Tools</strong> panel, where you can browse and select from all available PDF tools.",
      ),
      position: "center",
      padding: 0,
      action: () => {
        saveWorkbenchState();
        closeFilesModal();
        backToAllTools();
      },
    },
    [TourStep.SELECT_CROP_TOOL]: {
      selector: '[data-tour="tool-button-crop"]',
      content: t(
        "onboarding.selectCropTool",
        "Let's select the <strong>Crop</strong> tool to demonstrate how to use one of the tools.",
      ),
      position: "right",
      padding: 0,
      action: async () => {
        await revealPickerTool('[data-tour="tool-button-crop"]');
      },
      actionAfter: () => selectCropTool(),
    },
    [TourStep.TOOL_INTERFACE]: {
      selector: '[data-tour="tool-panel"]',
      content: t(
        "onboarding.toolInterface",
        "This is the <strong>Crop</strong> tool interface. As you can see, there's not much there because we haven't added any PDF files to work with yet.",
      ),
      position: "center",
      padding: 0,
    },
    [TourStep.FILES_BUTTON]: {
      selector: '[data-tour="add-files"]',
      content: t(
        "onboarding.filesButton",
        "<strong>Add files</strong> opens PDFs, pictures and Office files from your computer. You can also press Ctrl+O.",
      ),
      position: "right",
      padding: 10,
      actionAfter: () => openFilesModal(),
    },
    [TourStep.FILE_SOURCES]: {
      selector: '[data-tour="files-modal"]',
      content: t(
        "onboarding.fileSources",
        "This window also lists the files you've used recently. For the tour, we'll use a sample file.",
      ),
      position: "right",
      padding: 0,
      action: async () => {
        await waitForElement('[data-tour="files-modal"]', 5000);
        await waitForHighlightable('[data-tour="files-modal"]', 5000);
      },
      actionAfter: () => {
        loadSampleFile();
        closeFilesModal();
      },
    },
    [TourStep.WORKBENCH]: {
      selector: '[data-tour="workbench"]',
      content: t(
        "onboarding.workbench",
        "This is the <strong>Workbench</strong> - the main area where you view and edit your PDFs.",
      ),
      position: "center",
      padding: 0,
    },
    [TourStep.ACTIVE_FILES]: {
      selector: '[data-tour="workbench"]',
      content: t(
        "onboarding.activeFiles",
        "The <strong>Active Files</strong> view shows all the files you have open, and lets you choose which ones a tool works on.",
      ),
      position: "center",
      padding: 0,
      action: () => switchToActiveFiles(),
    },
    [TourStep.FILE_CHECKBOX]: {
      selector: '[data-tour="file-card-checkbox"]',
      content: t(
        "onboarding.fileCheckbox",
        "A ticked file is one the tool will work on. Tick several to work on them all at once.",
      ),
      position: "top",
      padding: 10,
    },
    [TourStep.CROP_SETTINGS]: {
      selector: '[data-tour="crop-settings"]',
      content: t(
        "onboarding.cropSettings",
        "Now that we've chosen the file to crop, we can set the area of the page to keep.",
      ),
      position: "left",
      padding: 10,
      action: () => modifyCropSettings(),
    },
    [TourStep.RUN_BUTTON]: {
      selector: '[data-tour="run-button"]',
      content: t(
        "onboarding.runButton",
        "Once the tool has been configured, this button allows you to run the tool on all the selected PDFs.",
      ),
      position: "top",
      padding: 10,
      actionAfter: () => executeTool(),
    },
    [TourStep.RESULTS]: {
      selector: '[data-tour="tool-panel"]',
      content: t(
        "onboarding.results",
        "When the tool has finished, the <strong>Review</strong> step shows the result in this panel. You can undo it, or keep it with <strong>Save as…</strong>.",
      ),
      position: "center",
      padding: 0,
    },
    [TourStep.FILE_REPLACEMENT]: {
      selector: '[data-tour="file-card-checkbox"]',
      content: t(
        "onboarding.fileReplacement",
        "The result takes the original's place here, so you can run more tools on it. A tool never changes your file on disk; that happens only when you save.",
      ),
      position: "left",
      padding: 10,
    },
    [TourStep.PIN_BUTTON]: {
      selector: '[data-tour="file-card-pin"]',
      content: t(
        "onboarding.pinButton",
        "You can use the <strong>Pin</strong> button if you'd rather your files stay active after running tools on them.",
      ),
      position: "left",
      padding: 10,
      action: () => revealFileCardHoverMenu(),
      actionAfter: () => pinFile(),
    },
    [TourStep.WRAP_UP]: {
      selector: '[data-tour="settings-modal"]',
      content: t(
        "onboarding.wrapUp",
        "You're all set! To take this tour again, open <strong>Settings</strong>, then <strong>About</strong>, and choose <strong>Start</strong> under <strong>Tours</strong>.",
      ),
      position: "center",
      padding: 0,
      action: async () => {
        openSettingsHelpSection();
        await waitForElement('[data-tour="settings-modal"]', 5000);
        await waitForHighlightable('[data-tour="settings-modal"]', 5000);
      },
    },
  };
}
