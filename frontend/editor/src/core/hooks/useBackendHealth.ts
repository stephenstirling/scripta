import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import type { BackendHealthState } from "@app/types/backendHealth";
import {
  isEngineReady,
  subscribeEngineReady,
} from "@app/services/engineReadiness";

const HEALTHY: BackendHealthState = {
  status: "healthy",
  message: null,
  error: null,
  isOnline: true,
};

export function useBackendHealth(): BackendHealthState {
  const { t } = useTranslation();
  const ready = useSyncExternalStore(subscribeEngineReady, isEngineReady);
  if (ready) return HEALTHY;
  return {
    status: "starting",
    message: t(
      "backendHealth.starting",
      "Scripta is still starting. This tool is ready in a moment.",
    ),
    error: null,
    isOnline: false,
  };
}
