package scripta.software.core.service.docusign;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.channels.FileChannel;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.FileAlreadyExistsException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.nio.file.attribute.PosixFilePermissions;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.stream.Stream;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

import scripta.software.common.configuration.InstallationPathConfig;

/**
 * File-backed holder of {@link DocuSignState}. Reads and writes are serialised, so a token refresh
 * and a concurrent send cannot overwrite each other.
 *
 * <p>A settings file that can't be understood (cut off, emptied, edited by hand, not JSON) doesn't
 * stop DocuSign from working: it is set aside as {@code docusign.json.corrupt-<time>} and the store
 * starts empty, so the integration key can be entered and the account connected again.
 */
@Component
public class DocuSignStore {

    private static final Logger log = LoggerFactory.getLogger(DocuSignStore.class);

    /** How many set-aside copies of unreadable settings are kept; older ones are deleted. */
    static final int MAX_CORRUPT_BACKUPS = 3;

    private static final DateTimeFormatter BACKUP_STAMP =
            DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmssSSS").withZone(ZoneOffset.UTC);

    private static final JsonMapper JSON =
            JsonMapper.builder()
                    .disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
                    .build();

    private final Path file;

    public DocuSignStore() {
        this(Path.of(InstallationPathConfig.getConfigPath(), "docusign.json"));
    }

    DocuSignStore(Path file) {
        this.file = file;
    }

    /** A copy-safe snapshot: changing it does not change what is stored. */
    public synchronized DocuSignState read() {
        return load();
    }

    /** Applies {@code change} to the stored state and writes the result. */
    public synchronized void update(Consumer<DocuSignState> change) {
        DocuSignState state = load();
        change.accept(state);
        save(state);
    }

    /** Like {@link #update(Consumer)}, returning a value computed from the updated state. */
    public synchronized <T> T updateAndGet(Function<DocuSignState, T> change) {
        DocuSignState state = load();
        T result = change.apply(state);
        save(state);
        return result;
    }

    private DocuSignState load() {
        if (!Files.isRegularFile(file)) {
            return new DocuSignState();
        }
        byte[] bytes;
        try {
            bytes = Files.readAllBytes(file);
        } catch (IOException e) {
            // The disk or permissions, not the content: the file may be fine, so leave it alone.
            throw new UncheckedIOException(e);
        }
        String problem;
        try {
            DocuSignState state = JSON.readValue(bytes, DocuSignState.class);
            if (state != null) {
                return state;
            }
            problem = "it holds no settings";
        } catch (JacksonException e) {
            // Only the type is logged: the message can quote part of the file, which holds tokens.
            problem = e.getClass().getSimpleName();
        }
        return setAsideUnreadableFile(problem);
    }

    /** Moves the file that can't be read out of the way and returns empty settings. */
    private DocuSignState setAsideUnreadableFile(String problem) {
        Path parent = file.toAbsolutePath().getParent();
        String stamp = BACKUP_STAMP.format(Instant.now());
        Path backup = parent.resolve(file.getFileName() + ".corrupt-" + stamp);
        try {
            Files.move(file, backup, StandardCopyOption.REPLACE_EXISTING);
            log.warn(
                    "The DocuSign settings in {} could not be read ({}). They were moved to {}; "
                            + "enter the integration key and connect DocuSign again",
                    file,
                    problem,
                    backup.getFileName());
            pruneBackups(parent);
        } catch (IOException e) {
            log.error(
                    "The DocuSign settings in {} could not be read ({}) and could not be moved"
                            + " aside ({}); starting with empty settings",
                    file,
                    problem,
                    e.getClass().getSimpleName());
        }
        return new DocuSignState();
    }

    /** Keeps the newest {@link #MAX_CORRUPT_BACKUPS} set-aside files. */
    private void pruneBackups(Path parent) {
        String prefix = file.getFileName() + ".corrupt-";
        try (Stream<Path> files = Files.list(parent)) {
            List<Path> backups =
                    files.filter(p -> p.getFileName().toString().startsWith(prefix))
                            .sorted() // the time in the name makes this oldest first
                            .toList();
            for (Path old : backups.subList(0, Math.max(0, backups.size() - MAX_CORRUPT_BACKUPS))) {
                Files.deleteIfExists(old);
            }
        } catch (IOException e) {
            // Extra copies of unreadable settings are harmless to leave.
        }
    }

    /**
     * Persist through a same-directory temporary file so a crash cannot leave a partially-written
     * JSON document in place of the last known-good token and envelope state.
     */
    private void save(DocuSignState state) {
        Path parent = file.toAbsolutePath().getParent();
        Path temporaryFile = null;
        try {
            Files.createDirectories(parent);
            temporaryFile = Files.createTempFile(parent, file.getFileName().toString(), ".tmp");
            setOwnerOnly(temporaryFile);

            byte[] json =
                    JSON.writerWithDefaultPrettyPrinter()
                            .writeValueAsString(state)
                            .getBytes(java.nio.charset.StandardCharsets.UTF_8);
            Files.write(
                    temporaryFile,
                    json,
                    StandardOpenOption.WRITE,
                    StandardOpenOption.TRUNCATE_EXISTING);
            try (FileChannel channel = FileChannel.open(temporaryFile, StandardOpenOption.WRITE)) {
                channel.force(true);
            }

            try {
                Files.move(
                        temporaryFile,
                        file,
                        StandardCopyOption.ATOMIC_MOVE,
                        StandardCopyOption.REPLACE_EXISTING);
            } catch (AtomicMoveNotSupportedException | FileAlreadyExistsException e) {
                // Some filesystems do not support atomic replacement. Keep the same-directory
                // staging file and fall back to a replacement move rather than writing in place.
                Files.move(temporaryFile, file, StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        } finally {
            if (temporaryFile != null) {
                try {
                    Files.deleteIfExists(temporaryFile);
                } catch (IOException ignored) {
                    // The original file remains intact; a leftover temp file is safe to retry.
                }
            }
        }
    }

    private static void setOwnerOnly(Path path) throws IOException {
        try {
            Files.setPosixFilePermissions(
                    path, PosixFilePermissions.fromString("rw-------"));
        } catch (UnsupportedOperationException e) {
            // Windows uses inherited ACLs instead of POSIX mode bits.
        }
    }
}
