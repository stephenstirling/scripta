import { useTranslation } from "react-i18next";
import { SettingsCard } from "@app/components/shared/config/SettingsCard";
import BuildInfoSection from "@app/components/shared/config/configSections/BuildInfoSection";
import BundledProgramsSection from "@app/components/shared/config/configSections/BundledProgramsSection";
import HelpSection from "@app/components/shared/config/configSections/HelpSection";
import LegalSection from "@app/components/shared/config/configSections/LegalSection";
import {
  BackendThirdPartyLicensesSection,
  FrontendThirdPartyLicensesSection,
} from "@app/components/shared/config/configSections/ThirdPartyLicensesSection";
import "@app/components/shared/config/configSections/AboutSection.css";

export interface AboutSectionProps {
  isAdmin: boolean;
  /** Tours need the settings page out of the way before they can run. */
  onRequestClose: () => void;
}

/**
 * The reference material: which build this is, the tour, licence and privacy, and what's bundled with its licences. Each card's
 * id is the `#slug` that deep links and search results address.
 *
 * Backend licences come last: it is the only card here that fetches, and the
 * only one that can render an error in place of its list.
 */
export default function AboutSection({
  isAdmin,
  onRequestClose,
}: AboutSectionProps) {
  const { t } = useTranslation();
  return (
    <div className="settings-section-container">
      <div className="about-section">
        <SettingsCard
          id="build"
          title={t("settings.build.label", "This copy of Scripta")}
          description={t(
            "settings.build.description",
            "The version, the commit it was built from, and what's new.",
          )}
        >
          <BuildInfoSection />
        </SettingsCard>

        <SettingsCard
          id="help"
          title={t("settings.help.label", "Tours")}
          description={t(
            "settings.help.description",
            "A guided walkthrough of Scripta.",
          )}
        >
          <HelpSection isAdmin={isAdmin} onRequestClose={onRequestClose} />
        </SettingsCard>

        <SettingsCard
          id="legal"
          title={t("settings.legal.label", "Licence and privacy")}
          description={t(
            "settings.legal.description",
            "Scripta's licence, the project it's built on, and what it does with your data.",
          )}
        >
          <LegalSection />
        </SettingsCard>

        <SettingsCard
          id="bundledPrograms"
          title={t("settings.bundled.label", "Programs included")}
          description={t(
            "settings.bundled.description",
            "LibreOffice, Tesseract, Ghostscript and the other programs installed with Scripta, with their licences.",
          )}
          defaultCollapsed
        >
          <BundledProgramsSection />
        </SettingsCard>

        <SettingsCard
          id="frontendThirdPartyLicenses"
          title={t("settings.licenses.frontendLabel", "Window libraries")}
          description={t(
            "settings.licenses.frontendDescription",
            "Licences for the JavaScript libraries Scripta's window is built with.",
          )}
          defaultCollapsed
          lazy
        >
          <FrontendThirdPartyLicensesSection />
        </SettingsCard>

        <SettingsCard
          id="backendThirdPartyLicenses"
          title={t("settings.licenses.backendLabel", "Engine libraries")}
          description={t(
            "settings.licenses.backendDescription",
            "Licences for the Java libraries Scripta's engine is built with.",
          )}
          defaultCollapsed
          lazy
        >
          <BackendThirdPartyLicensesSection />
        </SettingsCard>
      </div>
    </div>
  );
}
