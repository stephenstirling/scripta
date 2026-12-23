import { Stack, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { formatFileSize, getFileDate } from "@app/utils/fileUtils";
import { fileKindLabel } from "@app/utils/fileKind";

export interface FileMetadataProps {
  file: File;
  /** The size of the document this result was made from, to show what the tool saved. */
  sizeBefore?: number;
}

const FileMetadata = ({ file, sizeBefore }: FileMetadataProps) => {
  const { t } = useTranslation();
  const kind = fileKindLabel(file, (key, fallback, values) =>
    t(key, fallback, values ?? {}),
  );
  return (
    <Stack gap="xs" style={{ flex: 1, minWidth: 0 }}>
      <Stack gap="0.125rem">
        {sizeBefore !== undefined ? (
          <SizeChange before={sizeBefore} after={file.size} />
        ) : (
          <Text size="xs" c="dimmed">
            {formatFileSize(file.size)}
          </Text>
        )}
        <Text size="xs" c="dimmed" data-testid="result-kind">
          {kind}
        </Text>
        <Text size="xs" c="dimmed">
          {getFileDate(file)}
        </Text>
      </Stack>
    </Stack>
  );
};

function SizeChange({ before, after }: { before: number; after: number }) {
  const { t } = useTranslation();
  const percent = before > 0 ? Math.round((Math.abs(before - after) / before) * 100) : 0;
  const change =
    after < before && percent > 0
      ? t("resultSize.smaller", "{{percent}}% smaller", { percent })
      : after > before && percent > 0
        ? t("resultSize.larger", "{{percent}}% larger", { percent })
        : t("resultSize.same", "about the same size");
  return (
    <>
      <Text size="xs" c="dimmed" data-testid="result-size-before">
        {t("resultSize.before", "Before: {{size}}", {
          size: formatFileSize(before),
        })}
      </Text>
      <Text size="xs" data-testid="result-size-after">
        {t("resultSize.after", "After: {{size}} ({{change}})", {
          size: formatFileSize(after),
          change,
        })}
      </Text>
    </>
  );
}

export default FileMetadata;
