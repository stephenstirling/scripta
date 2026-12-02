package scripta.software.core.service.docusign;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermission;
import java.util.List;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class DocuSignStoreTest {

    @TempDir Path tempDir;

    @Test
    void updatePersistsStateAndReplacesTheFileWithoutLeavingTemporaryFiles() throws IOException {
        Path file = tempDir.resolve("docusign.json");
        DocuSignStore store = new DocuSignStore(file);

        store.update(
                state -> {
                    state.setIntegrationKey("integration-key");
                    state.setRefreshToken("rotated-refresh-token");
                    state.setAccountName("Analytical");
                });

        store.update(state -> state.setAccountName("Updated account"));

        DocuSignState reloaded = new DocuSignStore(file).read();
        assertThat(reloaded.getIntegrationKey()).isEqualTo("integration-key");
        assertThat(reloaded.getRefreshToken()).isEqualTo("rotated-refresh-token");
        assertThat(reloaded.getAccountName()).isEqualTo("Updated account");
        try (Stream<Path> files = Files.list(tempDir)) {
            assertThat(files.map(path -> path.getFileName().toString()).toList())
                    .containsExactly("docusign.json");
        }
    }

    @Test
    void updateAndGetReturnsTheUpdatedValue() {
        DocuSignStore store = new DocuSignStore(tempDir.resolve("docusign.json"));

        String accountName =
                store.updateAndGet(
                        state -> {
                            state.setAccountName("Analytical");
                            return state.getAccountName();
                        });

        assertThat(accountName).isEqualTo("Analytical");
        assertThat(store.read().getAccountName()).isEqualTo("Analytical");
    }

    @Test
    void persistedTokenFileUsesOwnerOnlyPosixPermissionsWhereSupported() throws IOException {
        Path file = tempDir.resolve("docusign.json");
        new DocuSignStore(file).update(state -> state.setRefreshToken("secret"));

        try {
            assertThat(Files.getPosixFilePermissions(file))
                    .containsOnly(
                            PosixFilePermission.OWNER_READ, PosixFilePermission.OWNER_WRITE);
        } catch (UnsupportedOperationException ignored) {
            // Windows filesystems use ACLs rather than POSIX permissions.
        }
    }

    private List<String> filesInTempDir() throws IOException {
        try (Stream<Path> files = Files.list(tempDir)) {
            return files.map(path -> path.getFileName().toString()).sorted().toList();
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"{ \"integrationKey\": \"cut o", "", "null", "[]", "42", "\"text\""})
    void aSettingsFileThatCannotBeUnderstoodIsSetAsideAndTheStoreStartsEmpty(String content)
            throws IOException {
        Path file = tempDir.resolve("docusign.json");
        Files.writeString(file, content);
        DocuSignStore store = new DocuSignStore(file);

        DocuSignState state = store.read();

        assertThat(state.getIntegrationKey()).isEmpty();
        assertThat(state.getRefreshToken()).isNull();
        assertThat(file).doesNotExist();
        List<String> files = filesInTempDir();
        assertThat(files).hasSize(1);
        assertThat(files.getFirst()).startsWith("docusign.json.corrupt-");
        assertThat(Files.readString(tempDir.resolve(files.getFirst()))).isEqualTo(content);
    }

    @Test
    void bytesThatAreNotTextAreSetAsideToo() throws IOException {
        Path file = tempDir.resolve("docusign.json");
        Files.write(file, new byte[] {(byte) 0xC3, 0x28, (byte) 0xA0, (byte) 0xA1});

        assertThat(new DocuSignStore(file).read().getIntegrationKey()).isEmpty();

        assertThat(file).doesNotExist();
        assertThat(filesInTempDir()).hasSize(1);
    }

    @Test
    void afterRecoveryTheStoreSavesAndReloadsNormally() throws IOException {
        Path file = tempDir.resolve("docusign.json");
        Files.writeString(file, "{ truncated");
        DocuSignStore store = new DocuSignStore(file);

        store.update(state -> state.setIntegrationKey("fresh-key"));

        assertThat(new DocuSignStore(file).read().getIntegrationKey()).isEqualTo("fresh-key");
        List<String> files = filesInTempDir();
        assertThat(files).hasSize(2).contains("docusign.json");
    }

    @Test
    void settingsThatAreFineAreNeverSetAside() throws IOException {
        Path file = tempDir.resolve("docusign.json");
        DocuSignStore store = new DocuSignStore(file);
        store.update(state -> state.setIntegrationKey("keep-me"));

        assertThat(store.read().getIntegrationKey()).isEqualTo("keep-me");
        assertThat(store.read().getIntegrationKey()).isEqualTo("keep-me");

        assertThat(filesInTempDir()).containsExactly("docusign.json");
    }

    @Test
    void onlyTheNewestSetAsideCopiesAreKept() throws IOException {
        List<String> stamps =
                List.of(
                        "20200101T000000000",
                        "20200102T000000000",
                        "20200103T000000000",
                        "20200104T000000000");
        for (String stamp : stamps) {
            Files.writeString(tempDir.resolve("docusign.json.corrupt-" + stamp), "old " + stamp);
        }
        Path file = tempDir.resolve("docusign.json");
        Files.writeString(file, "{ truncated");

        new DocuSignStore(file).read();

        List<String> files = filesInTempDir();
        assertThat(files).hasSize(DocuSignStore.MAX_CORRUPT_BACKUPS);
        // The two oldest copies are gone; the latest of the old ones and the new one remain.
        assertThat(files)
                .doesNotContain(
                        "docusign.json.corrupt-20200101T000000000",
                        "docusign.json.corrupt-20200102T000000000")
                .contains("docusign.json.corrupt-20200104T000000000");
    }
}
