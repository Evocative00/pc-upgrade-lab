package com.pcupgradelab.catalog.desktop;

import com.pcupgradelab.catalog.CatalogEntryService;
import com.pcupgradelab.catalog.CatalogProductRepository;
import com.pcupgradelab.catalog.CatalogProductSourceRepository;
import com.pcupgradelab.catalog.identity.CatalogIdentityKind;
import com.pcupgradelab.catalog.identity.CatalogIdentityProductRepository;
import com.pcupgradelab.catalog.identity.CatalogIdentityRequests;
import com.pcupgradelab.catalog.identity.CatalogIdentityService;
import com.pcupgradelab.catalog.identity.CatalogRole;
import com.pcupgradelab.catalog.price.CatalogPriceDatabaseTimeZone;
import com.pcupgradelab.pc.PartType;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 상품·제원·출처·식별자를 한 번에 추가한다. 기존 상품은 읽고 대조만 한다. */
@Service
public class DesktopCatalogImportService {
    private final CatalogProductRepository products;
    private final CatalogIdentityProductRepository canonical;
    private final CatalogProductSourceRepository sources;
    private final CatalogEntryService entries;
    private final CatalogIdentityService identities;
    private final CatalogPriceDatabaseTimeZone timeZone;

    public DesktopCatalogImportService(CatalogProductRepository products, CatalogIdentityProductRepository canonical,
            CatalogProductSourceRepository sources, CatalogEntryService entries, CatalogIdentityService identities,
            CatalogPriceDatabaseTimeZone timeZone) {
        this.products = products;
        this.canonical = canonical;
        this.sources = sources;
        this.entries = entries;
        this.identities = identities;
        this.timeZone = timeZone;
    }

    public record Result(int existing, int missing, int inserted) {}

    @Transactional(readOnly = true)
    public Result preview(List<DesktopCatalog.Item> catalog) {
        var pending = missing(catalog);
        return new Result(catalog.size() - pending.size(), pending.size(), 0);
    }

    @Transactional
    public Result apply(List<DesktopCatalog.Item> catalog) {
        var pending = missing(catalog);
        for (var item : pending) {
            if (item.product().type() == PartType.STORAGE) insert(item);
            else timeZone.write(() -> insert(item));
        }
        return new Result(catalog.size() - pending.size(), 0, pending.size());
    }

    private String insert(DesktopCatalog.Item item) {
        var created = entries.create(item.entry());
        String id = created.product().id();
        identities.bindProduct(new CatalogIdentityRequests.ProductBinding(id, item.canonicalId(), null,
                CatalogIdentityKind.PHYSICAL_VARIANT, CatalogRole.BOTH, created.sources().getFirst().id(),
                "Desktop catalog v1 · identity and physical specifications from manufacturer, no sale observation"));
        return id;
    }

    private List<DesktopCatalog.Item> missing(List<DesktopCatalog.Item> catalog) {
        var pending = new ArrayList<DesktopCatalog.Item>();
        for (var item : catalog) {
            boolean exists = item.product().type() == PartType.STORAGE
                    ? check(item) : timeZone.read(() -> check(item));
            if (!exists) pending.add(item);
        }
        return pending;
    }

    private boolean check(DesktopCatalog.Item item) {
        var product = item.product();
        var source = item.source();
        var owner = canonical.findByCanonicalId(item.canonicalId()).orElse(null);
        var evidence = sources.findBySourceNameAndExternalId(source.sourceName(), source.externalId()).orElse(null);
        var matches = products.findIdentityConflicts(product.type(), product.manufacturer(),
                product.modelName(), product.partNumber());
        if (owner == null && evidence == null && matches.isEmpty()) return false;
        if (owner == null || evidence == null || matches.size() != 1
                || !matches.getFirst().getId().equals(owner.getId())
                || !evidence.getProduct().getId().equals(owner.getId())
                || !evidence.getId().equals(owner.getIdentityEvidenceSourceId())
                || !source.sourceUrl().equals(evidence.getSourceUrl())
                || !source.sourceRevision().equals(evidence.getSourceRevision())
                || !source.retrievedAt().equals(evidence.getRetrievedAt())
                || owner.getIdentityKind() != CatalogIdentityKind.PHYSICAL_VARIANT || owner.getRole() != CatalogRole.BOTH
                || owner.getType() != product.type() || !owner.getManufacturer().equals(product.manufacturer())
                || !owner.getModelName().equals(product.modelName())
                || !Objects.equals(owner.getPartNumber(), product.partNumber())
                || !item.entry().specification().equals(entries.findById(owner.getId()).orElseThrow().specification())) {
            throw new IllegalStateException("Desktop catalog product, source or specification conflict: " + product.modelName());
        }
        return true;
    }
}
