package scripta.software.core.controller.api;

import java.io.IOException;
import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

import lombok.RequiredArgsConstructor;

import scripta.software.core.service.proofreading.ProofreadingService;
import scripta.software.core.service.proofreading.ProofreadingService.Issue;

@RestController
@RequestMapping("/api/v1/proofread")
@Tag(name = "Proofreading", description = "Spelling, grammar and style checks for typed text.")
@RequiredArgsConstructor
public class ProofreadingController {

    // Sized for a whole document's text runs in one request, small enough that one request can't
    // tie up a checker for minutes.
    private static final int MAX_TEXTS = 2000;
    private static final int MAX_TEXT_CHARS = 20_000;
    private static final int MAX_TOTAL_CHARS = 500_000;

    private final ProofreadingService proofreadingService;

    /**
     * @param language a BCP 47 tag such as {@code en-US}, or {@code auto}
     */
    public record CheckRequest(String language, List<String> texts) {}

    /**
     * @param supported false when the language has no grammar checks; {@code results} is then empty
     * @param results each text's issues, in the order the texts were sent
     */
    public record CheckResponse(boolean supported, List<List<Issue>> results) {}

    @PostMapping(value = "/check", consumes = "application/json", produces = "application/json")
    @Operation(
            summary = "Check texts for spelling, grammar and style",
            description =
                    "Checks each text on its own with LanguageTool and returns its issues, with"
                            + " offsets into that text and suggested replacements. English only;"
                            + " other languages answer supported=false.")
    public CheckResponse check(@RequestBody CheckRequest request) throws IOException {
        if (request == null || request.texts() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "texts is required");
        }
        List<String> texts = request.texts();
        if (texts.size() > MAX_TEXTS) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "At most " + MAX_TEXTS + " texts per request");
        }
        long total = 0;
        for (String text : texts) {
            if (text == null || text.length() > MAX_TEXT_CHARS) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "Each text must be present and at most " + MAX_TEXT_CHARS + " characters");
            }
            total += text.length();
        }
        if (total > MAX_TOTAL_CHARS) {
            throw new ResponseStatusException(
                    HttpStatus.PAYLOAD_TOO_LARGE,
                    "At most " + MAX_TOTAL_CHARS + " characters per request");
        }
        if (!proofreadingService.supports(request.language())) {
            return new CheckResponse(false, List.of());
        }
        return new CheckResponse(true, proofreadingService.check(request.language(), texts));
    }
}
