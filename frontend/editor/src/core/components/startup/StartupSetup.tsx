import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Modal, Stack, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { useAuth } from "@app/auth/UseSession";
import { useAppConfig } from "@app/contexts/AppConfigContext";
import { useAccountLogout } from "@app/extensions/accountLogout";
import { accountService, type AccountData } from "@app/services/accountService";
import { withBasePath } from "@app/constants/app";
import { DEFAULT_RUNTIME_STATE } from "@app/components/onboarding/orchestrator/onboardingConfig";
import StaticOnboardingSlide from "@app/components/onboarding/StaticOnboardingSlide";
import { Button } from "@app/ui/Button";
import { Z_INDEX_ONBOARDING_CARD } from "@app/styles/zIndex";

function requiresMfaSetup(account: AccountData): boolean {
  if (account.mfaEnabled) return false;
  if (account.mfaRequired !== undefined) return account.mfaRequired;
  try {
    const settings: unknown = JSON.parse(account.settings);
    return (
      typeof settings === "object" &&
      settings !== null &&
      "mfaRequired" in settings &&
      String(settings.mfaRequired).toLowerCase() === "true"
    );
  } catch {
    return false;
  }
}

/** Rechecks setup on app entry. */
export function StartupSetup({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { config } = useAppConfig();
  const { user, signOut, isAnonymous } = useAuth();
  const accountLogout = useAccountLogout();
  const [mfaCompleted, setMfaCompleted] = useState(false);
  const loginEnabled = config?.enableLogin === true;

  const requirements = useQuery({
    queryKey: ["startup", "requirements", user?.id, loginEnabled],
    queryFn: async () => {
      if (!loginEnabled || !user || isAnonymous) return null;
      const [account, login] = await Promise.all([
        accountService.getAccountData(),
        accountService.getLoginPageData(),
      ]);
      return { account, login };
    },
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });

  const handlePasswordChanged = async () => {
    await accountLogout({
      signOut,
      redirectToLogin: () => window.location.assign(withBasePath("/login")),
    });
  };

  if (requirements.isPending || requirements.isFetching) return null;

  if (requirements.isError) {
    return (
      <Modal
        opened
        onClose={() => {}}
        withCloseButton={false}
        closeOnEscape={false}
        closeOnClickOutside={false}
        title={t("common.error", "Error")}
        zIndex={Z_INDEX_ONBOARDING_CARD}
        centered
      >
        <Stack>
          <Text role="alert">{requirements.error.message}</Text>
          <Button onClick={() => void requirements.refetch()}>
            {t("common.retry", "Retry")}
          </Button>
        </Stack>
      </Modal>
    );
  }

  const runtimeState = DEFAULT_RUNTIME_STATE;
  const { account, login } = requirements.data ?? {};
  if (account?.changeCredsFlag) {
    return (
      <StaticOnboardingSlide
        key="first-login"
        slideId="first-login"
        runtimeState={runtimeState}
        params={{
          firstLoginUsername: account.username,
          onPasswordChanged: handlePasswordChanged,
          usingDefaultCredentials: login?.showDefaultCredentials,
        }}
        onSkip={() => {}}
        allowDismiss={false}
        onAction={() => {}}
      />
    );
  }

  if (account && requiresMfaSetup(account) && !mfaCompleted) {
    return (
      <StaticOnboardingSlide
        key="mfa-setup"
        slideId="mfa-setup"
        runtimeState={runtimeState}
        params={{ onMfaSetupComplete: () => setMfaCompleted(true) }}
        onSkip={() => {}}
        allowDismiss={false}
        onAction={() => {}}
      />
    );
  }

  return <>{children}</>;
}
