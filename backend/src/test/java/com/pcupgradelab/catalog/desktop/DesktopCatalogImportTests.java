package com.pcupgradelab.catalog.desktop;

import com.pcupgradelab.catalog.CatalogEntryService;
import com.pcupgradelab.catalog.CatalogProductRepository;
import com.pcupgradelab.catalog.CatalogQueryService;
import com.pcupgradelab.catalog.CatalogSpecification;
import com.pcupgradelab.catalog.identity.CatalogIdentityKind;
import com.pcupgradelab.catalog.identity.CatalogRole;
import com.pcupgradelab.compatibility.CompatibilityCheckService;
import com.pcupgradelab.compatibility.CompatibilityDtos;
import com.pcupgradelab.pc.PartType;
import jakarta.persistence.EntityManager;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.*;

@SpringBootTest(properties = {"spring.datasource.url=jdbc:h2:mem:desktop-catalog;MODE=MySQL;DB_CLOSE_DELAY=-1",
        "catalog.shared-prices.enabled=false"})
@ActiveProfiles("test")
class DesktopCatalogImportTests {
    @Autowired DesktopCatalogImportService service;
    @Autowired CatalogQueryService catalog;
    @Autowired CatalogEntryService entries;
    @Autowired CatalogProductRepository products;
    @Autowired CompatibilityCheckService compatibility;
    @Autowired EntityManager entityManager;

    @Test
    @Transactional
    void importRoundTripsExactProductsAndReplaysWithoutWritingPrices() throws IOException {
        var items = DesktopCatalog.load();
        assertThat(service.preview(items)).isEqualTo(new DesktopCatalogImportService.Result(0, 13, 0));
        assertThat(products.count()).isZero();
        assertThat(service.apply(items)).isEqualTo(new DesktopCatalogImportService.Result(0, 0, 13));
        entityManager.flush();
        entityManager.clear();
        var before = catalog.search(null, "", 0, 100).items();
        assertThat(before).hasSize(13);
        for (var item : items) {
            var input = item.product();
            var result = catalog.search(input.type(), input.modelName(), 0, 20);
            assertThat(result.items()).hasSize(1);
            var product = result.items().getFirst();
            assertThat(product.canonicalId()).isEqualTo(item.canonicalId());
            assertThat(product.role()).isEqualTo(CatalogRole.BOTH);
            assertThat(product.identityKind()).isEqualTo(CatalogIdentityKind.PHYSICAL_VARIANT);
            assertThat(product.active()).isFalse();
            assertThat(product.currentPrice()).isNull();
            assertThat(product.referencePrice().amountKrw()).isNull();
            assertThat(product.referenceEstimate()).isNull();
            var detail = catalog.findById(product.id());
            assertThat(detail.specification()).isEqualTo(item.entry().specification());
            assertThat(detail.sources()).singleElement().satisfies(s -> {
                assertThat(s.sourceUrl()).isEqualTo(item.source().sourceUrl());
                assertThat(s.retrievedAt()).isEqualTo(item.source().retrievedAt());
            });
        }
        assertThat(service.apply(items)).isEqualTo(new DesktopCatalogImportService.Result(13, 0, 0));
        entityManager.clear();
        assertThat(catalog.search(null, "", 0, 100).items()).isEqualTo(before);
    }

    @Test
    @Transactional
    void genuinePowerSupplyDepthChangesCaseResultAndDifferentStorageCapacitiesStayDistinct() throws IOException {
        service.apply(DesktopCatalog.load());
        entityManager.flush();
        entityManager.clear();
        var psu = id(PartType.PSU, "CP-9020270-KR");
        assertThat(lengthCheck(psu, "FD-C-POR1M-06")).isEqualTo(CompatibilityDtos.Status.INCOMPATIBLE);
        assertThat(lengthCheck(psu, "FD-C-POA2A-02")).isEqualTo(CompatibilityDtos.Status.COMPATIBLE);
        assertThat(lengthCheck(id(PartType.PSU, "MAG A550BN"), "FD-C-POR1M-06"))
                .isEqualTo(CompatibilityDtos.Status.COMPATIBLE);
        var drive = (CatalogSpecification.Storage) catalog.findById(id(PartType.STORAGE, "MZ-V9P2T0BW")).specification();
        assertThat(drive.capacityBytes()).isEqualTo(2_000_000_000_000L);
        assertThat(drive.m2LengthCode()).isEqualTo("2280");
    }

    @Test
    @Transactional
    void sameNameWithoutCanonicalBindingIsNotAutoLinked() throws IOException {
        var items = DesktopCatalog.load();
        entries.create(items.getLast().entry());
        assertThatThrownBy(() -> service.apply(items)).isInstanceOf(IllegalStateException.class)
                .hasMessageContaining(items.getLast().product().modelName());
        assertThat(products.findAll()).singleElement().satisfies(p -> assertThat(p.getCanonicalId()).isNull());
    }

    @Test
    void lateFailureRollsBackNewProductsAndTheirSources() throws IOException {
        var item = DesktopCatalog.load().getFirst();
        assertThatThrownBy(() -> service.apply(List.of(item, item))).isInstanceOf(IllegalArgumentException.class);
        assertThat(products.count()).isZero();
        assertThat(service.preview(List.of(item)).missing()).isOne();
    }

    @Test
    void mismatchedManufacturerEvidenceAndDuplicateIdentityFailBeforeImport() throws IOException {
        try (var resource = getClass().getResourceAsStream("/catalog/desktop-expansion-v1.json")) {
            var text = new String(resource.readAllBytes(), StandardCharsets.UTF_8);
            var items = DesktopCatalog.load();
            for (var malformed : List.of(text.replace("www.noctua.at", "noctua.at.example.org"),
                    text.replace(items.getFirst().canonicalId(), items.getLast().canonicalId()))) {
                assertThatThrownBy(() -> DesktopCatalog.parse(malformed.getBytes(StandardCharsets.UTF_8)))
                        .isInstanceOf(IllegalArgumentException.class);
            }
        }
    }

    private String id(PartType type, String keyword) {
        return catalog.search(type, keyword, 0, 10).items().getFirst().id();
    }

    private CompatibilityDtos.Status lengthCheck(String psu, String enclosure) {
        var result = compatibility.check(new CompatibilityDtos.Request(null, null, List.of(), null, null, null,
                null, psu, id(PartType.CASE, enclosure), List.of("PSU", "CASE")));
        return result.checks().stream().filter(c -> c.code().equals("PSU_CASE_LENGTH"))
                .findFirst().orElseThrow().status();
    }
}
