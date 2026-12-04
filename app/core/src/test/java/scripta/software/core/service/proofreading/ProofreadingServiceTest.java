package scripta.software.core.service.proofreading;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import scripta.software.core.service.proofreading.ProofreadingService.Issue;
import scripta.software.core.service.proofreading.ProofreadingService.Kind;

class ProofreadingServiceTest {

    private final ProofreadingService service = new ProofreadingService();

    @Test
    @DisplayName("English variants are checked; other languages are not")
    void supportedLanguages() {
        assertThat(service.supports("en-US")).isTrue();
        assertThat(service.supports("en-gb")).isTrue();
        assertThat(service.supports("auto")).isTrue();
        assertThat(service.supports(null)).isTrue();
        assertThat(service.supports("de")).isFalse();
        assertThat(service.supports("fr-FR")).isFalse();
        assertThatThrownBy(() -> service.check("de", List.of("Hallo")))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("a misspelling and a grammar mistake are found, each with a fix")
    void findsSpellingAndGrammar() throws IOException {
        String misspelt = "This is a recieved letter.";
        List<List<Issue>> results = service.check("en-US", List.of(misspelt, "She go to work."));

        Issue spelling = results.get(0).get(0);
        assertThat(spelling.kind()).isEqualTo(Kind.SPELLING);
        int end = spelling.offset() + spelling.length();
        assertThat(misspelt.substring(spelling.offset(), end)).isEqualTo("recieved");
        assertThat(spelling.replacements()).contains("received");

        assertThat(results.get(1))
                .anySatisfy(
                        issue -> {
                            assertThat(issue.kind()).isEqualTo(Kind.GRAMMAR);
                            assertThat(issue.replacements()).contains("goes");
                        });
    }

    @Test
    @DisplayName("results keep the order of the texts, and blank texts have none")
    void keepsOrder() throws IOException {
        List<List<Issue>> results = service.check("auto", List.of("Fine text.", "   ", "Teh end."));
        assertThat(results).hasSize(3);
        assertThat(results.get(0)).isEmpty();
        assertThat(results.get(1)).isEmpty();
        assertThat(results.get(2)).isNotEmpty();
    }

    @Test
    @DisplayName("suggestion markup in messages becomes quotation marks")
    void plainMessages() {
        assertThat(ProofreadingService.plainMessage("Did you mean <suggestion>goes</suggestion>?"))
                .isEqualTo("Did you mean “goes”?");
    }
}
