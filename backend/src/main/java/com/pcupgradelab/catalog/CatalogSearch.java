package com.pcupgradelab.catalog;

import java.text.Normalizer;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;

/** 검토용 카탈로그의 읽기 전용 후보 검색. 검색 순위는 제품 식별·자동 연결의 근거가 아니다. */
public final class CatalogSearch {
    private CatalogSearch() { }

    public record Entry<T>(T item, String brand, String name, String partNumber, List<String> fields) {
        public static <T> Entry<T> model(T item, String brand, String name, String alias) {
            return new Entry<>(item, brand, name, null, alias == null ? List.of() : List.of(alias));
        }
    }

    private enum Match { PART_NUMBER, NAME, WHOLE_PHRASE, PHRASE, TERMS }
    private record Hit<T>(T item, Match match, int variants, int extraTerms) { }

    // 동점이면 저장소의 종류·제조사·모델명·ID 순을 유지한다.
    // 같은 모델에 여러 별칭이 일치해도 같은 영속성 컨텍스트의 엔티티는 한 번만 반환한다.
    public static <T> Page<T> page(String input, Pageable pageable, Stream<Entry<T>> candidates) {
        Query query = new Query(input);
        List<T> matches = candidates.map(query::match)
                .filter(java.util.Objects::nonNull)
                .sorted(Comparator.comparing(Hit<T>::match).thenComparingInt(Hit::variants)
                        .thenComparingInt(Hit::extraTerms))
                .map(Hit::item).distinct().toList();
        int start = (int) Math.min(matches.size(), pageable.getOffset());
        int end = Math.min(matches.size(), start + pageable.getPageSize());
        return new PageImpl<>(matches.subList(start, end), pageable, matches.size());
    }

    private static final Pattern TRADEMARK = Pattern.compile("(?i)\\((?:r|tm)\\)|[®™]");
    private static final Pattern SPACES = Pattern.compile("[\\s\\p{Z}]+");
    // % _ ! 등 LIKE 특수 문자는 그대로 비교한다. 입력으로 정규식이나 SQL 패턴을 만들지 않는다.
    private static final Pattern SEPARATORS = Pattern.compile("[-‐‑–—/()\\[\\]]|(?<!\\d)\\.|\\.(?!\\d)");
    private static final Pattern UNITS = Pattern.compile("(?<=\\d)\\s+(?=(?:gib|gb|tb|g|w|hz|기가|테라)(?![\\p{L}\\d]))");
    private static final Pattern KIT = Pattern.compile("(?<=\\d|gb|gib|기가)\\s*[×x*]\\s*(?=\\d)");
    private static final Pattern CAPACITY = Pattern.compile("^((?:\\d+x)?\\d+)(?:gib|gb|g|기가)(?=x\\d+$|$)");
    private static final Pattern ATTACHED_VARIANT = Pattern.compile("(?<=\\d)(?=(?:ti|super|xtx?)(?![a-z]))");
    private static final Pattern MEASURE = Pattern.compile("(?:\\d+x)?\\d+(?:\\.\\d+)?(?:gb|tb|w|hz)(?:x\\d+)?");
    private static final Pattern SHORT_NUMBER = Pattern.compile("\\d{1,2}");
    private static final Set<String> VARIANTS = Set.of("ti", "super", "xt", "xtx");
    private static final Map<String, String> TERMS = Map.ofEntries(
            Map.entry("엔비디아", "nvidia"), Map.entry("지포스", "geforce"), Map.entry("슈퍼", "super"),
            Map.entry("라데온", "radeon"), Map.entry("라이젠", "ryzen"), Map.entry("인텔", "intel"),
            Map.entry("코어", "core"), Map.entry("아크", "arc"), Map.entry("에이엠디", "amd"),
            Map.entry("삼성전자", "samsung"), Map.entry("삼성", "samsung"), Map.entry("하이닉스", "hynix"),
            Map.entry("킹스톤", "kingston"), Map.entry("지스킬", "gskill"), Map.entry("커세어", "corsair"),
            Map.entry("에이수스", "asus"), Map.entry("아수스", "asus"), Map.entry("애즈락", "asrock"),
            Map.entry("기가바이트", "gigabyte"), Map.entry("사파이어", "sapphire"), Map.entry("벤투스", "ventus"),
            Map.entry("딥쿨", "deepcool"), Map.entry("쿨러마스터", "coolermaster"), Map.entry("엠에스아이", "msi"));
    private static final Pattern KOREAN = Pattern.compile("[가-힣]+");

    private static String normalize(String value) {
        String text = Normalizer.normalize(TRADEMARK.matcher(value).replaceAll(""), Normalizer.Form.NFKC)
                .toLowerCase(Locale.ROOT);
        text = KOREAN.matcher(text).replaceAll(match -> TERMS.getOrDefault(match.group(), match.group()));
        text = ATTACHED_VARIANT.matcher(text).replaceAll(" ");
        text = UNITS.matcher(text).replaceAll("");
        return SPACES.matcher(KIT.matcher(text).replaceAll("x")).replaceAll(" ").strip();
    }

    private static String compact(String value) {
        return SEPARATORS.matcher(value).replaceAll("").replace(" ", "");
    }

    private static String term(String word) {
        return CAPACITY.matcher(word.replace("테라", "tb")).replaceFirst("$1gb");
    }

    private record Field(String flat, List<String> words) {
        static Field of(String value) {
            String text = normalize(value);
            var words = Arrays.stream(SEPARATORS.matcher(text).replaceAll(" ").split(" +"))
                    .map(CatalogSearch::term).toList();
            return new Field(compact(text), words);
        }

        // B760M-P를 찾으면 B760M Pro와 B760M-PLUS보다 단어 경계가 정확한 보드를 우선한다.
        boolean containsPhrase(String phrase) {
            for (int start = 0; start < words.size(); start++) {
                int offset = 0;
                for (int i = start; i < words.size() && phrase.startsWith(words.get(i), offset); i++) {
                    offset += words.get(i).length();
                    if (offset == phrase.length()) return true;
                }
            }
            return false;
        }
    }

    private record Token(String raw, String value, boolean whole) {
        static Token of(String raw) {
            String value = term(raw);
            // 6GB와 16GB, Ryzen 5와 5700X, Ti와 Edition을 구분한다.
            return new Token(raw, value, VARIANTS.contains(value) || MEASURE.matcher(value).matches()
                    || SHORT_NUMBER.matcher(value).matches());
        }

        boolean matches(Field field) {
            return whole ? field.words().contains(value) : field.flat().contains(value);
        }

        boolean matchesSku(String sku) {
            // 제조사와 함께 입력한 11310-01-20G도 품번 전체가 일치할 때만 용량 규칙에서 제외한다.
            return sku.equals(raw) || !whole && sku.contains(raw);
        }
    }

    private static final class Query {
        private final String flat;
        private final List<Token> tokens;

        Query(String input) {
            String text = normalize(input);
            flat = compact(text);
            tokens = Arrays.stream(text.split(" ")).map(CatalogSearch::compact)
                    .filter(word -> !word.isEmpty()).distinct().map(Token::of).toList();
        }

        <T> Hit<T> match(Entry<T> entry) {
            if (tokens.isEmpty()) return null;
            Field title = Field.of(entry.brand() + " " + entry.name());
            String model = compact(normalize(entry.name()));
            String sku = entry.partNumber() == null ? "" : compact(normalize(entry.partNumber()));
            // 정확한 품번은 용량과 닮은 코드(예: 11310-01-20G)도 원형대로 찾는다.
            if (sku.equals(flat)) return new Hit<>(entry.item(), Match.PART_NUMBER, 0, 0);
            if (title.flat().equals(flat) || model.equals(flat)) return new Hit<>(entry.item(), Match.NAME, 0, 0);
            var fields = entry.fields().stream().map(Field::of).toList();
            int extraTerms = 0;
            for (Token token : tokens) {
                if (token.matches(title)) continue;
                if (!token.matchesSku(sku) && fields.stream().noneMatch(token::matches)) return null;
                extraTerms++;
            }
            var kind = title.flat().contains(flat) || sku.contains(flat) ? Match.PHRASE : Match.TERMS;
            if (kind == Match.PHRASE && title.containsPhrase(flat)) kind = Match.WHOLE_PHRASE;
            // 기본 칩을 찾을 때 Ti·SUPER 등 파생형은 후보에 남기되 기본형보다 뒤에 둔다.
            int variants = 0;
            for (String word : title.words()) {
                if (VARIANTS.contains(word) && tokens.stream().noneMatch(token -> word.equals(token.value()))) variants++;
            }
            return new Hit<>(entry.item(), kind, variants, extraTerms);
        }
    }
}
