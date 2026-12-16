package com.pcupgradelab.catalog.desktop;

import com.pcupgradelab.catalog.CatalogEntryCreateRequest;
import com.pcupgradelab.catalog.CatalogProduct;
import com.pcupgradelab.catalog.CatalogProductCreateRequest;
import com.pcupgradelab.catalog.CatalogSourceInput;
import com.pcupgradelab.catalog.CatalogSourceName;
import com.pcupgradelab.catalog.CatalogSpecification;
import com.pcupgradelab.pc.PartType;
import java.io.IOException;
import java.net.URI;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.MapperFeature;
import tools.jackson.databind.json.JsonMapper;

/** 공개 제조사 제원만 담는다. 비교용 금액은 관측·가격 이력·제원에 넣지 않는다. */
final class DesktopCatalog {
    private static final JsonMapper JSON = JsonMapper.builder()
            .enable(DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY)
            .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
            .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
            .enable(DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES)
            .enable(DeserializationFeature.FAIL_ON_MISSING_CREATOR_PROPERTIES)
            .disable(DeserializationFeature.ACCEPT_FLOAT_AS_INT)
            .disable(MapperFeature.ALLOW_COERCION_OF_SCALARS)
            .enable(tools.jackson.databind.cfg.EnumFeature.FAIL_ON_NUMBERS_FOR_ENUMS).build();

    private static final Map<String, String> DOMAINS = Map.of(
            "Noctua", "noctua.at", "DeepCool", "deepcool.com", "Samsung", "samsung.com",
            "KIOXIA", "kioxia.com", "MSI", "msi.com", "Corsair", "corsair.com", "Fractal Design", "fractal-design.com");

    private record Manifest(Instant reviewedAt, List<Row> products) {}
    private record Row(String canonicalId, PartType type, String manufacturer, String modelName,
                       String partNumber, String sourceUrl, JsonNode specification) {}

    record Item(String canonicalId, CatalogEntryCreateRequest entry) {
        CatalogProductCreateRequest product() { return entry.product(); }
        CatalogSourceInput source() { return entry.sources().getFirst(); }
    }

    private DesktopCatalog() {}

    static List<Item> load() throws IOException {
        try (var stream = DesktopCatalog.class.getResourceAsStream("/catalog/desktop-expansion-v1.json")) {
            if (stream == null) throw new IllegalStateException("Missing desktop catalog resource");
            return parse(stream.readAllBytes());
        }
    }

    static List<Item> parse(byte[] content) {
        var manifest = JSON.treeToValue(JSON.readTree(content), Manifest.class);
        if (manifest == null || manifest.products() == null || manifest.products().size() != 13) {
            throw new IllegalArgumentException("Expected the 13 desktop expansion products");
        }
        var ids = new HashSet<String>();
        var names = new HashSet<String>();
        var skus = new HashSet<String>();
        return manifest.products().stream().map(row -> {
            var id = row.canonicalId();
            if (!UUID.fromString(id).toString().equals(id) || !ids.add(id)) {
                throw new IllegalArgumentException("Duplicate or invalid canonical ID");
            }
            // DB 없는 검사도 실제 등록과 동일한 문자열 길이·공백 규칙을 적용한다.
            var normalized = new CatalogProduct(row.type(), row.manufacturer(), row.modelName(), row.partNumber());
            var product = new CatalogProductCreateRequest(row.type(), normalized.getManufacturer(),
                    normalized.getModelName(), normalized.getPartNumber());
            String brand = product.manufacturer();
            if (!names.add(brand + "/" + product.modelName().toLowerCase(Locale.ROOT))
                    || product.partNumber() != null && !skus.add(brand + "/" + product.partNumber().toLowerCase(Locale.ROOT))) {
                throw new IllegalArgumentException("Duplicate product or SKU for " + brand);
            }
            var uri = URI.create(row.sourceUrl());
            var host = uri.getHost();
            var domain = DOMAINS.get(brand);
            if (!"https".equals(uri.getScheme()) || uri.getUserInfo() != null || host == null || domain == null
                    || !(host.equals(domain) || host.endsWith("." + domain))) {
                throw new IllegalArgumentException("Missing manufacturer evidence for " + product.modelName());
            }
            CatalogSpecification spec = switch (product.type()) {
                case COOLER -> JSON.treeToValue(row.specification(), CatalogSpecification.Cooler.class);
                case STORAGE -> JSON.treeToValue(row.specification(), CatalogSpecification.Storage.class);
                case PSU -> JSON.treeToValue(row.specification(), CatalogSpecification.Psu.class);
                case CASE -> JSON.treeToValue(row.specification(), CatalogSpecification.Case.class);
                default -> throw new IllegalArgumentException("Unsupported desktop expansion category");
            };
            var source = new CatalogSourceInput(CatalogSourceName.MANUFACTURER, "desktop-" + id,
                    "desktop-v1", row.sourceUrl(), null, manifest.reviewedAt());
            return new Item(id, new CatalogEntryCreateRequest(product, spec, List.of(source)));
        }).toList();
    }
}
