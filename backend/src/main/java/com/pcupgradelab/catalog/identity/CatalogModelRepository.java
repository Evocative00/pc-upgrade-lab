package com.pcupgradelab.catalog.identity;

import com.pcupgradelab.pc.PartType;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CatalogModelRepository extends JpaRepository<CatalogModel, String> {
    Optional<CatalogModel> findByCanonicalId(String canonicalId);

    @Query("select m from CatalogModel m where :type is null or m.type = :type")
    Page<CatalogModel> browseForReview(@Param("type") PartType type, Pageable pageable);

    interface SearchRow {
        CatalogModel getModel();
        String getAliasText();
    }

    @Query("""
            select m as model, a.normalizedAlias as aliasText from CatalogModel m
            left join CatalogModelAlias a on a.model.id = m.id
            where :type is null or m.type = :type
            order by m.type, m.manufacturer, m.modelName, m.id
            """)
    java.util.List<SearchRow> searchCandidates(@Param("type") PartType type);
}
