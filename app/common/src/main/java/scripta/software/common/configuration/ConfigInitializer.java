package scripta.software.common.configuration;

import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.net.URISyntaxException;
import java.net.URL;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;

import lombok.extern.slf4j.Slf4j;

import scripta.software.common.util.YamlHelper;

/**
 * A naive, line-based approach to merging "settings.yml" with "settings.yml.template" while
 * preserving exact whitespace, blank lines, and inline comments -- but we only rewrite the file if
 * the merged content actually differs.
 *
 * <p>The merge is skipped when neither file has changed since the last one: it parses both files on
 * every start (about half a second of the desktop app's startup) and, given the same two inputs,
 * writes the same output. {@code settings.yml.merge-stamp} beside the settings file holds the
 * fingerprint of the template and the settings file as that merge left them.
 */
@Slf4j
public class ConfigInitializer {

    private static final int MIN_SETTINGS_FILE_LINES = 31;

    public void ensureConfigExists() throws IOException, URISyntaxException {
        // 1) If settings file doesn't exist, create from template
        Path destPath = Path.of(InstallationPathConfig.getSettingsPath());

        boolean settingsFileExists = Files.exists(destPath);

        long lineCount = settingsFileExists ? Files.readAllLines(destPath).size() : 0;

        log.info("Current settings file line count: {}", lineCount);

        if (!settingsFileExists || lineCount < MIN_SETTINGS_FILE_LINES) {
            if (settingsFileExists) {
                // move settings.yml to settings.yml.{timestamp}.bak
                Path backupPath =
                        Path.of(
                                InstallationPathConfig.getSettingsPath()
                                        + "."
                                        + System.currentTimeMillis()
                                        + ".bak");
                Files.move(destPath, backupPath, StandardCopyOption.REPLACE_EXISTING);
                log.info("Moved existing settings file to backup: {}", backupPath);
            }
            Files.createDirectories(destPath.getParent());
            try (InputStream in =
                    getClass().getClassLoader().getResourceAsStream("settings.yml.template")) {
                if (in == null) {
                    throw new FileNotFoundException(
                            "Resource file not found: settings.yml.template");
                }
                Files.copy(in, destPath);
            }
            log.info("Created settings file from template");
        } else {
            // 2) Merge existing file with the template
            URL templateResource = getClass().getClassLoader().getResource("settings.yml.template");
            if (templateResource == null) {
                throw new IOException("Resource not found: settings.yml.template");
            }
            byte[] template;
            try (InputStream in = templateResource.openStream()) {
                template = in.readAllBytes();
            }
            Path stampPath = Path.of(destPath + ".merge-stamp");
            if (fingerprint(template, destPath).equals(readStamp(stampPath))) {
                log.info("Settings file and template unchanged since the last merge; skipped.");
                ensureCustomSettingsExists();
                return;
            }

            // Copy template to a temp location so we can read lines
            Path tempTemplatePath = Files.createTempFile("settings.yml", ".template");
            try (InputStream in = templateResource.openStream()) {
                Files.copy(in, tempTemplatePath, StandardCopyOption.REPLACE_EXISTING);
            }

            // Copy setting.yaml to a temp location so we can read lines
            Path settingTempPath = Files.createTempFile("settings", ".yaml");
            try (InputStream in = Files.newInputStream(destPath)) {
                Files.copy(in, settingTempPath, StandardCopyOption.REPLACE_EXISTING);
            }

            YamlHelper settingsTemplateFile = new YamlHelper(tempTemplatePath);
            YamlHelper settingsFile = new YamlHelper(settingTempPath);

            migrateEnterpriseEditionToPremium(settingsFile, settingsTemplateFile);
            migrateProFeaturesKeyCasing(settingsFile, settingsTemplateFile);
            boolean ssoAutoLoginMigrated =
                    migrateSsoAutoLoginToSecurity(settingsFile, settingsTemplateFile);

            boolean changesMade =
                    settingsTemplateFile.updateValuesFromYaml(settingsFile, settingsTemplateFile)
                            || ssoAutoLoginMigrated;
            if (changesMade) {
                settingsTemplateFile.save(destPath);
                log.info("Settings file updated based on template changes.");
            } else {
                log.info("No changes detected; settings file left as-is.");
            }

            Files.deleteIfExists(tempTemplatePath);
            Files.deleteIfExists(settingTempPath);
            writeStamp(stampPath, fingerprint(template, destPath));
        }

        ensureCustomSettingsExists();
    }

    private void ensureCustomSettingsExists() throws IOException {
        Path customSettingsPath = Path.of(InstallationPathConfig.getCustomSettingsPath());
        if (Files.notExists(customSettingsPath)) {
            Files.createFile(customSettingsPath);
            log.info("Created custom_settings file: {}", customSettingsPath);
        }
    }

    private static String fingerprint(byte[] template, Path settings) throws IOException {
        return sha256(template) + " " + sha256(Files.readAllBytes(settings));
    }

    private static String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is part of every Java runtime", e);
        }
    }

    private static String readStamp(Path stampPath) {
        try {
            return Files.exists(stampPath) ? Files.readString(stampPath).trim() : "";
        } catch (IOException e) {
            return "";
        }
    }

    // A stamp that can't be written only means the next start merges again.
    private static void writeStamp(Path stampPath, String fingerprint) {
        try {
            Files.writeString(stampPath, fingerprint);
        } catch (IOException e) {
            log.debug("Could not record the settings merge in {}: {}", stampPath, e.getMessage());
        }
    }

    // TODO: Remove post migration
    private void migrateEnterpriseEditionToPremium(YamlHelper yaml, YamlHelper template) {
        if (yaml.getValueByExactKeyPath("enterpriseEdition", "enabled") != null) {
            template.updateValue(
                    List.of("premium", "enabled"),
                    yaml.getValueByExactKeyPath("enterpriseEdition", "enabled"));
        }
        if (yaml.getValueByExactKeyPath("enterpriseEdition", "key") != null) {
            template.updateValue(
                    List.of("premium", "key"),
                    yaml.getValueByExactKeyPath("enterpriseEdition", "key"));
        }
        if (yaml.getValueByExactKeyPath("enterpriseEdition", "CustomMetadata", "autoUpdateMetadata")
                != null) {
            template.updateValue(
                    List.of("premium", "proFeatures", "customMetadata", "autoUpdateMetadata"),
                    yaml.getValueByExactKeyPath(
                            "enterpriseEdition", "CustomMetadata", "autoUpdateMetadata"));
        }
        if (yaml.getValueByExactKeyPath("enterpriseEdition", "CustomMetadata", "author") != null) {
            template.updateValue(
                    List.of("premium", "proFeatures", "customMetadata", "author"),
                    yaml.getValueByExactKeyPath("enterpriseEdition", "CustomMetadata", "author"));
        }
        if (yaml.getValueByExactKeyPath("enterpriseEdition", "CustomMetadata", "creator") != null) {
            template.updateValue(
                    List.of("premium", "proFeatures", "customMetadata", "creator"),
                    yaml.getValueByExactKeyPath("enterpriseEdition", "CustomMetadata", "creator"));
        }
        if (yaml.getValueByExactKeyPath("enterpriseEdition", "CustomMetadata", "producer")
                != null) {
            template.updateValue(
                    List.of("premium", "proFeatures", "customMetadata", "producer"),
                    yaml.getValueByExactKeyPath("enterpriseEdition", "CustomMetadata", "producer"));
        }
    }

    // TODO: Remove post migration
    void migrateProFeaturesKeyCasing(YamlHelper yaml, YamlHelper template) {
        for (String field : List.of("autoUpdateMetadata", "author", "creator", "producer")) {
            Object value =
                    yaml.getValueByExactKeyPath("premium", "proFeatures", "CustomMetadata", field);
            if (value != null) {
                template.updateValue(
                        List.of("premium", "proFeatures", "customMetadata", field), value);
            }
        }
    }

    boolean migrateSsoAutoLoginToSecurity(YamlHelper yaml, YamlHelper template) {
        if (yaml.getValueByExactKeyPath("security", "ssoAutoLogin") != null) {
            return false;
        }
        for (List<String> path :
                List.of(
                        List.of("premium", "proFeatures", "ssoAutoLogin"),
                        List.of("premium", "proFeatures", "SSOAutoLogin"),
                        List.of("enterpriseEdition", "ssoAutoLogin"),
                        List.of("enterpriseEdition", "SSOAutoLogin"))) {
            Object value = yaml.getValueByExactKeyPath(path.toArray(String[]::new));
            if (value != null) {
                return template.updateValue(List.of("security", "ssoAutoLogin"), value);
            }
        }
        return false;
    }
}
