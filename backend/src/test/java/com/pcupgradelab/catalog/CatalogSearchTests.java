package com.pcupgradelab.catalog;

import com.pcupgradelab.catalog.seed.CatalogSeedBatch;
import com.pcupgradelab.catalog.seed.CatalogSeedLoader;
import java.util.Arrays;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageRequest;

import static org.assertj.core.api.Assertions.assertThat;

class CatalogSearchTests {
    private static final PageRequest FIRST = PageRequest.of(0, 20);

    @Test
    void originalNamesAndPartNumbersStillFindTheirOwnProductsAcrossTheEntireSeedCatalog() {
        var loader = new CatalogSeedLoader();
        var entries = Arrays.stream(CatalogSeedBatch.values()).flatMap(batch -> loader.load(batch).stream())
                .map(CatalogEntryCreateRequest::product)
                .map(p -> new CatalogSearch.Entry<>(p, p.manufacturer(), p.modelName(), p.partNumber(), List.of()))
                .toList();
        for (var expected : entries) {
            var product = expected.item();
            for (String keyword : Stream.of(product.manufacturer() + " " + product.modelName(),
                    product.partNumber()).filter(q -> q != null && q.length() <= 100).toList()) {
                var page = CatalogSearch.page(keyword, FIRST,
                        entries.stream().filter(row -> row.item().type() == product.type()));
                assertThat(page.getContent()).as(keyword).contains(product);
            }
        }
    }

    @Test
    void exactNumberAndNamePrecedeLongerPhrasesAndScatteredTerms() {
        var rows = List.of(
                new CatalogSearch.Entry<>("mixed", "Acme", "A1 Edition B2", null, List.of()),
                new CatalogSearch.Entry<>("phrase", "Acme", "Deluxe A1 B2", null, List.of()),
                new CatalogSearch.Entry<>("name", "Acme", "A1 B2", null, List.of()),
                new CatalogSearch.Entry<>("part", "Acme", "Deluxe", "A1-B2", List.of()));
        assertThat(CatalogSearch.page("Ａ１  b2", FIRST, rows.stream()).getContent())
                .containsExactly("part", "name", "phrase", "mixed");
    }

    @Test
    void chipsetSuffixAndCapacityAreNotInterchangeableWithWordsOrPartNumberFragments() {
        var rows = List.of(
                new CatalogSearch.Entry<>("ti", "ASUS", "GeForce RTX 5060 Ti Edition", null, List.of("16GB")),
                new CatalogSearch.Entry<>("base", "MSI", "GeForce RTX 5060 Edition", "SKU-16G", List.of("8GB")));
        assertThat(CatalogSearch.page("rtx5060", FIRST, rows.stream()).getContent()).containsExactly("base", "ti");
        assertThat(CatalogSearch.page("5060 ti", FIRST, rows.stream()).getContent()).containsExactly("ti");
        assertThat(CatalogSearch.page("5060 16 GB", FIRST, rows.stream()).getContent()).containsExactly("ti");
        assertThat(CatalogSearch.page("5060 6GB", FIRST, rows.stream())).isEmpty();
        assertThat(CatalogSearch.page("5060 8 GiB", FIRST, rows.stream()).getContent()).containsExactly("base");
        assertThat(CatalogSearch.page("MSI 5060 16G", FIRST, rows.stream())).isEmpty();
        assertThat(CatalogSearch.page(" --- ", FIRST, rows.stream())).isEmpty();
    }

    @Test
    void typedSuffixesAndManufacturerPartNumbersSurviveSeparatorNormalization() {
        var entries = List.of(
                new CatalogSearch.Entry<>("xtx", "Sapphire", "PULSE Radeon RX 7900 XTX 24GB", null, List.of()),
                new CatalogSearch.Entry<>("xt", "Sapphire", "PULSE Radeon RX 7900 XT 20GB", null, List.of()),
                new CatalogSearch.Entry<>("rx", "Sapphire", "PULSE Radeon RX 6600 8GB", "11310-01-20G", List.of()));
        assertThat(CatalogSearch.page("RX7900XT 24GB", FIRST, entries.stream())).isEmpty();
        assertThat(CatalogSearch.page("7900xt", FIRST, entries.stream()).getContent()).containsExactly("xt");
        assertThat(CatalogSearch.page("7900xtx", FIRST, entries.stream()).getContent()).containsExactly("xtx");
        assertThat(CatalogSearch.page("사파이어 11310-01-20G", FIRST, entries.stream()).getContent()).containsExactly("rx");
        assertThat(CatalogSearch.page("113100120G 8GB", FIRST, entries.stream()).getContent()).containsExactly("rx");
        assertThat(CatalogSearch.page("6600 20G", FIRST, entries.stream())).isEmpty();
    }

    @Test
    void completeBoardDesignationOutranksLongerWordsWithTheSamePrefix() {
        var rows = List.of(
                new CatalogSearch.Entry<>("pro", "ASRock", "B760M Pro RS", null, List.of()),
                new CatalogSearch.Entry<>("plus", "ASUS", "TUF GAMING B760M-PLUS WIFI", null, List.of()),
                new CatalogSearch.Entry<>("p", "MSI", "PRO B760M-P DDR4", null, List.of()));
        for (String q : List.of("B760M-P", "B760MP", "B760M P")) {
            assertThat(CatalogSearch.page(q, FIRST, rows.stream()).getContent()).as(q).startsWith("p");
        }
    }

    @Test
    void structuredFieldsAcceptSpacedUnitsAndKitOrdering() {
        var entries = List.of(
                new CatalogSearch.Entry<>("kit", "Kingston", "Fury", null, List.of("2x8GB", "8GBx2", "16GB")),
                new CatalogSearch.Entry<>("drive", "Samsung", "990 PRO", null, List.of("1TB", "SSD")),
                new CatalogSearch.Entry<>("psu", "MSI", "MAG A650BN", null, List.of("650W")));
        assertThat(CatalogSearch.page("킹스톤 2 × 8 GB", FIRST, entries.stream()).getContent()).containsExactly("kit");
        assertThat(CatalogSearch.page("8기가 x 2", FIRST, entries.stream()).getContent()).containsExactly("kit");
        assertThat(CatalogSearch.page("삼성 1 테라 SSD", FIRST, entries.stream()).getContent()).containsExactly("drive");
        assertThat(CatalogSearch.page("650 W msi", FIRST, entries.stream()).getContent()).containsExactly("psu");
    }
}
