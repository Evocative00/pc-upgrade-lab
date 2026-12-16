package com.pcupgradelab.catalog;

import com.pcupgradelab.pc.PartType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** 공용 부품의 기본 정보 저장·조회. 실제 등록은 가격 행도 만드는 서비스를 사용한다. */
public interface CatalogProductRepository extends JpaRepository<CatalogProduct, String> {
    /** 신규 상품과 기존 미분류 행의 중복도 검사한다. 이름만 맞는 행에 임의로 연결하지 않는다. */
    @Query("""
            select p from CatalogProduct p
            where lower(p.manufacturer) = lower(:brand)
              and ((p.type = :type and lower(p.modelName) = lower(:model))
                   or (:sku is not null and lower(p.partNumber) = lower(:sku)))
            """)
    java.util.List<CatalogProduct> findIdentityConflicts(@Param("type") PartType type, @Param("brand") String brand,
                                                         @Param("model") String model, @Param("sku") String sku);

    // 검토용 검색이므로 비활성·미검증 제품도 포함한다. 공개 카탈로그의 노출 조건으로 재사용하지 않는다.
    @Query("select p from CatalogProduct p where :type is null or p.type = :type")
    Page<CatalogProduct> browseForReview(@Param("type") PartType type, Pageable pageable);

    // 검색용 단일 값만 함께 읽는다. 제원 미등록 상품도 보존하고 1:N 커넥터/가격 이력은 조인하지 않는다.
    @Query("""
            select new com.pcupgradelab.catalog.ProductSearchRow(
                p, g.chipVendor, g.chipset, g.vramBytes, g.memoryType,
                r.memoryType, r.moduleCapacityBytes, r.moduleCount, r.dataRateMts,
                b.socketCode, b.chipset, b.memoryType, b.formFactor, c.socketCode,
                s.storageKind, s.interfaceProtocol, s.formFactor, s.advertisedCapacityGb,
                w.ratedPowerW, w.formFactor, m.panelType, m.nativeStandardRefreshHz)
            from CatalogProduct p
            left join GpuSpec g on g.productId = p.id
            left join RamSpec r on r.productId = p.id
            left join MotherboardSpec b on b.productId = p.id
            left join CpuSpec c on c.productId = p.id
            left join StorageSpec s on s.productId = p.id
            left join PsuSpec w on w.productId = p.id
            left join MonitorSpec m on m.productId = p.id
            where :type is null or p.type = :type
            order by p.type, p.manufacturer, p.modelName, p.id
            """)
    java.util.List<ProductSearchRow> searchCandidates(@Param("type") PartType type);
}
