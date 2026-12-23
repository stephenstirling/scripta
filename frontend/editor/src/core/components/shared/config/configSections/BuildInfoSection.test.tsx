import { render, screen } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { expect, it, vi } from "vitest";
import BuildInfoSection from "@app/components/shared/config/configSections/BuildInfoSection";

const config = vi.hoisted(() => ({ value: { appVersion: "3.5.0" } as object | null }));

vi.mock("@app/contexts/AppConfigContext", () => ({
  useAppConfig: () => ({ config: config.value }),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (_key: string, fallback: string) => fallback }),
}));

function renderSection() {
  return render(
    <MantineProvider>
      <BuildInfoSection />
    </MantineProvider>,
  );
}

it("shows the engine's version, and says so when the build left no commit", () => {
  renderSection();
  expect(screen.getByTestId("build-version").textContent).toBe("3.5.0");
  // Vitest doesn't run vite.config, so the build constants are missing here.
  expect(screen.getByTestId("build-commit").textContent).toBe("Not known");
  expect(screen.getByTestId("build-built").textContent).toBe("Not known");
});

it("shows loading until the engine has sent its config", () => {
  config.value = null;
  renderSection();
  expect(screen.getByTestId("build-version").textContent).toBe("Loading...");
});
