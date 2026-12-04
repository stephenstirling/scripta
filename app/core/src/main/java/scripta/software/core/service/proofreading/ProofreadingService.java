package scripta.software.core.service.proofreading;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ConcurrentHashMap;

import org.languagetool.JLanguageTool;
import org.languagetool.Language;
import org.languagetool.Languages;
import org.languagetool.rules.Categories;
import org.languagetool.rules.CategoryId;
import org.languagetool.rules.RuleMatch;
import org.springframework.stereotype.Service;

/**
 * Spelling, grammar and style checks with LanguageTool, run in this process so no text leaves the
 * machine. Only English is bundled; {@link #supports} says whether a language can be checked.
 *
 * <p>A {@link JLanguageTool} is not thread-safe and takes a second or two to build, so each
 * language keeps a few idle checkers that requests borrow and return. The first check after start
 * pays the build.
 */
@Service
public class ProofreadingService {

    /** Idle checkers kept per language; more are built under load and dropped when returned. */
    private static final int IDLE_CHECKERS = 2;

    private static final int MAX_SUGGESTIONS = 5;

    /** Categories reported as style rather than grammar: wording advice, not mistakes. */
    private static final Set<CategoryId> STYLE_CATEGORIES =
            Set.of(
                    Categories.STYLE.getId(),
                    Categories.REDUNDANCY.getId(),
                    Categories.PLAIN_ENGLISH.getId(),
                    Categories.TYPOGRAPHY.getId(),
                    Categories.WIKIPEDIA.getId());

    private final Map<String, BlockingQueue<JLanguageTool>> idle = new ConcurrentHashMap<>();

    /** What a match is, for the page to group and colour. */
    public enum Kind {
        SPELLING,
        GRAMMAR,
        STYLE
    }

    /**
     * One problem in a checked text. {@code offset} and {@code length} count UTF-16 code units, as
     * JavaScript strings do.
     */
    public record Issue(
            int offset,
            int length,
            Kind kind,
            String message,
            List<String> replacements,
            String ruleId) {}

    public boolean supports(String languageTag) {
        return language(languageTag) != null;
    }

    /**
     * Checks each text on its own and returns their issues in the same order.
     *
     * @throws IllegalArgumentException when {@link #supports} is false for the language
     */
    public List<List<Issue>> check(String languageTag, List<String> texts) throws IOException {
        Language language = language(languageTag);
        if (language == null) {
            throw new IllegalArgumentException("No grammar checks for " + languageTag);
        }
        BlockingQueue<JLanguageTool> pool =
                idle.computeIfAbsent(
                        language.getShortCodeWithCountryAndVariant(),
                        key -> new ArrayBlockingQueue<>(IDLE_CHECKERS));
        JLanguageTool checker = pool.poll();
        if (checker == null) checker = new JLanguageTool(language);
        try {
            List<List<Issue>> results = new ArrayList<>(texts.size());
            for (String text : texts) {
                results.add(text.isBlank() ? List.of() : issues(checker.check(text)));
            }
            return results;
        } finally {
            pool.offer(checker);
        }
    }

    private static List<Issue> issues(List<RuleMatch> matches) {
        List<Issue> issues = new ArrayList<>(matches.size());
        for (RuleMatch match : matches) {
            List<String> replacements = match.getSuggestedReplacements();
            List<String> best =
                    List.copyOf(
                            replacements.subList(
                                    0, Math.min(MAX_SUGGESTIONS, replacements.size())));
            issues.add(
                    new Issue(
                            match.getFromPos(),
                            match.getToPos() - match.getFromPos(),
                            kindOf(match),
                            plainMessage(match.getMessage()),
                            best,
                            match.getRule().getId()));
        }
        return issues;
    }

    private static Kind kindOf(RuleMatch match) {
        if (match.getRule().isDictionaryBasedSpellingRule()) return Kind.SPELLING;
        CategoryId category = match.getRule().getCategory().getId();
        if (Categories.TYPOS.getId().equals(category)) return Kind.SPELLING;
        return STYLE_CATEGORIES.contains(category) ? Kind.STYLE : Kind.GRAMMAR;
    }

    /** LanguageTool marks suggestions inside a message as {@code <suggestion>x</suggestion>}. */
    static String plainMessage(String message) {
        return message.replace("<suggestion>", "“").replace("</suggestion>", "”");
    }

    /** "auto" and bare "en" mean American English; any other English variant is used as asked. */
    private static Language language(String languageTag) {
        String tag = languageTag == null ? "auto" : languageTag.trim().toLowerCase(Locale.ROOT);
        if (tag.equals("auto") || tag.equals("en")) tag = "en-us";
        if (!tag.equals("en") && !tag.startsWith("en-")) return null;
        // LanguageTool names variants as written in BCP 47: "en-GB", not "en-gb".
        String[] parts = tag.split("-", 2);
        try {
            return Languages.getLanguageForShortCode(
                    parts[0] + "-" + parts[1].toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
