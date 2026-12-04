import { useEffect, useState } from "react";
import { Group, Modal, Select, Stack, Text, TextInput } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { Button } from "@app/ui/Button";
import apiClient from "@app/services/apiClient";
import { useFileHandler } from "@app/hooks/useFileHandler";
import {
  describeHostScanner,
  hostScannersAvailable,
  listHostScanners,
  scanWithHostScanner,
  type HostScannerInfo,
} from "@app/services/hostScanner";

interface EsclCapabilities {
  sources: { source: string; maxWidth: number; maxHeight: number }[];
  resolutions: number[];
  colorModes: string[];
}

type ColorMode = "color" | "gray" | "bw";

/** What either kind of scanner offers, in the server's terms. */
interface ScannerCapabilities {
  sources: string[];
  resolutions: number[];
  colorModes: ColorMode[];
}

interface ScanModalProps {
  opened: boolean;
  onClose: () => void;
}

const HOST_STORAGE_KEY = "scripta.scannerHost";
const FALLBACK_RESOLUTIONS = [200, 300, 600];
const NETWORK = "network";

// What the server accepts, keyed by the eSCL mode the scanner reports.
const COLOR_MODE_BY_ESCL: Record<string, ColorMode> = {
  RGB24: "color",
  Grayscale8: "gray",
  BlackAndWhite1: "bw",
};

function fromEscl(data: EsclCapabilities): ScannerCapabilities {
  return {
    sources: data.sources.map(({ source }) => source),
    resolutions: data.resolutions,
    colorModes: data.colorModes.map((mode) => COLOR_MODE_BY_ESCL[mode]).filter(Boolean),
  };
}

function rememberedHost(): string {
  try {
    return window.localStorage.getItem(HOST_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function rememberHost(host: string) {
  try {
    window.localStorage.setItem(HOST_STORAGE_KEY, host);
  } catch {
    // Not remembering the address is an inconvenience, not a failure.
  }
}

function errorMessage(error: unknown, fallback: string): string {
  const response = (error as { response?: { data?: { detail?: string; message?: string } } }).response;
  if (response) return response.data?.detail ?? response.data?.message ?? fallback;
  // Errors from the Scripta window are already written for the person reading them.
  return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * Scans pages into the workspace as a PDF, from a scanner connected to this PC
 * (only in the Scripta Windows app, which reaches it through Windows) or from a
 * network scanner (eSCL/AirScan) through the server, which must share a private
 * network with it.
 */
export default function ScanModal({ opened, onClose }: ScanModalProps) {
  const { t } = useTranslation();
  const { addFiles } = useFileHandler();

  const canUseLocal = hostScannersAvailable();
  const [localScanners, setLocalScanners] = useState<HostScannerInfo[] | null>(null);
  const [device, setDevice] = useState<string>(NETWORK);
  const [host, setHost] = useState(rememberedHost);
  const [capabilities, setCapabilities] = useState<ScannerCapabilities | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [resolution, setResolution] = useState<string | null>("300");
  const [colorMode, setColorMode] = useState<string | null>("color");
  const [busy, setBusy] = useState<"finding" | "checking" | "scanning" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!opened) {
      setCapabilities(null);
      setError(null);
      setBusy(null);
    }
  }, [opened]);

  const applyCapabilities = (data: ScannerCapabilities) => {
    setCapabilities(data);
    setSource(data.sources[0] ?? null);
    const resolutions = data.resolutions.length ? data.resolutions : FALLBACK_RESOLUTIONS;
    setResolution(String(resolutions.includes(300) ? 300 : resolutions[0]));
    setColorMode(data.colorModes.includes("color") ? "color" : (data.colorModes[0] ?? null));
  };

  const checkLocalScanner = async (id: string) => {
    setBusy("checking");
    setError(null);
    setCapabilities(null);
    try {
      const data = await describeHostScanner(id);
      applyCapabilities({ ...data, colorModes: ["color", "gray", "bw"] });
    } catch (e) {
      setError(errorMessage(e, t("scan.localCheckFailed", "Scripta couldn't talk to that scanner.")));
    } finally {
      setBusy(null);
    }
  };

  const findLocalScanners = async () => {
    setBusy("finding");
    setError(null);
    let found: HostScannerInfo[] = [];
    try {
      found = await listHostScanners();
    } catch (e) {
      setError(errorMessage(e, t("scan.findFailed", "Scripta couldn't list this PC's scanners.")));
    }
    setLocalScanners(found);
    setBusy(null);
    const first = found[0]?.id ?? NETWORK;
    setDevice(first);
    if (first !== NETWORK) void checkLocalScanner(first);
  };

  useEffect(() => {
    if (opened && canUseLocal) void findLocalScanners();
    // Only on opening: the list is refreshed by the Refresh button after that.
  }, [opened, canUseLocal]);

  const chooseDevice = (value: string | null) => {
    if (!value) return;
    setDevice(value);
    setCapabilities(null);
    setError(null);
    if (value !== NETWORK) void checkLocalScanner(value);
  };

  const checkScanner = async () => {
    setBusy("checking");
    setError(null);
    try {
      const { data } = await apiClient.get<EsclCapabilities>("/api/v1/scan/capabilities", { params: { host: host.trim() } });
      applyCapabilities(fromEscl(data));
      rememberHost(host.trim());
    } catch (e) {
      setCapabilities(null);
      setError(
        errorMessage(
          e,
          t(
            "scan.checkFailed",
            "Could not reach a scanner at that address. It must be on your private network and support AirScan (eSCL).",
          ),
        ),
      );
    } finally {
      setBusy(null);
    }
  };

  const scanFromNetwork = async (): Promise<Blob> => {
    const form = new FormData();
    form.append("host", host.trim());
    form.append("source", source ?? "Platen");
    form.append("resolution", resolution ?? "300");
    form.append("colorMode", colorMode ?? "color");
    const { data } = await apiClient.post<Blob>("/api/v1/scan/scan-to-pdf", form, { responseType: "blob" });
    return data;
  };

  const scan = async () => {
    setBusy("scanning");
    setError(null);
    try {
      const data =
        device === NETWORK
          ? await scanFromNetwork()
          : await scanWithHostScanner({
              scannerId: device,
              source: source ?? "Platen",
              resolution: Number(resolution ?? "300"),
              colorMode: (colorMode as ColorMode | null) ?? "color",
            });
      const name = `scan-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.pdf`;
      await addFiles([new File([data], name, { type: "application/pdf" })]);
      onClose();
    } catch (e) {
      setError(errorMessage(e, t("scan.scanFailed", "The scan failed. Check the scanner and try again.")));
    } finally {
      setBusy(null);
    }
  };

  const resolutionOptions = (capabilities?.resolutions.length ? capabilities.resolutions : FALLBACK_RESOLUTIONS).map(
    (value) => ({ value: String(value), label: `${value} dpi` }),
  );

  const colorOptions = (capabilities?.colorModes ?? []).map((value) => ({
    value,
    label:
      value === "color"
        ? t("scan.color", "Colour")
        : value === "gray"
          ? t("scan.gray", "Greyscale")
          : t("scan.bw", "Black and white"),
  }));

  const deviceOptions = [
    ...(localScanners ?? []).map(({ id, name }) => ({ value: id, label: name })),
    {
      value: NETWORK,
      label: t("scan.networkScanner", "Network scanner (by address)"),
    },
  ];

  const sourceOptions = (capabilities?.sources ?? []).map((id) => ({
    value: id,
    label: id === "Platen" ? t("scan.platen", "Flatbed glass") : t("scan.feeder", "Document feeder"),
  }));

  return (
    <Modal opened={opened} onClose={onClose} title={t("scan.title", "Scan from a scanner")} centered>
      <Stack gap="md">
        {canUseLocal && (
          <Group gap="xs" align="flex-end" wrap="nowrap">
            <Select
              label={t("scan.scanner", "Scanner")}
              description={
                localScanners?.length === 0
                  ? t(
                      "scan.noLocalScanners",
                      "No scanner is connected to this PC. Plug one in and choose Refresh, or use a network scanner.",
                    )
                  : undefined
              }
              data={deviceOptions}
              value={device}
              onChange={chooseDevice}
              disabled={busy !== null}
              allowDeselect={false}
              style={{ flex: 1 }}
              data-autofocus
            />
            <Button
              variant="secondary"
              onClick={() => void findLocalScanners()}
              loading={busy === "finding"}
              disabled={busy !== null && busy !== "finding"}
            >
              {t("scan.refresh", "Refresh")}
            </Button>
          </Group>
        )}

        {device === NETWORK && (
          <>
            <TextInput
              label={t("scan.address", "Scanner address")}
              description={t("scan.addressHint", "The scanner's IP address on your network, e.g. 192.168.1.50")}
              value={host}
              onChange={(event) => setHost(event.currentTarget.value)}
              disabled={busy !== null}
              data-autofocus={!canUseLocal || undefined}
            />
            <Button
              variant="secondary"
              onClick={checkScanner}
              loading={busy === "checking"}
              disabled={!host.trim() || busy === "scanning"}
            >
              {t("scan.check", "Check scanner")}
            </Button>
          </>
        )}

        {device !== NETWORK && busy === "checking" && (
          <Text size="sm" c="dimmed">
            {t("scan.checkingLocal", "Asking the scanner what it can do…")}
          </Text>
        )}

        {capabilities && (
          <>
            <Select
              label={t("scan.source", "Source")}
              data={sourceOptions}
              value={source}
              onChange={setSource}
              disabled={busy !== null}
              allowDeselect={false}
            />
            <Select
              label={t("scan.resolution", "Resolution")}
              data={resolutionOptions}
              value={resolution}
              onChange={setResolution}
              disabled={busy !== null}
              allowDeselect={false}
            />
            <Select
              label={t("scan.colorMode", "Colour")}
              data={colorOptions}
              value={colorMode}
              onChange={setColorMode}
              disabled={busy !== null}
              allowDeselect={false}
            />
            <Button onClick={scan} loading={busy === "scanning"} disabled={!source || !colorMode}>
              {t("scan.start", "Scan")}
            </Button>
          </>
        )}

        {error && (
          <Text c="red" size="sm" role="alert">
            {error}
          </Text>
        )}
      </Stack>
    </Modal>
  );
}
