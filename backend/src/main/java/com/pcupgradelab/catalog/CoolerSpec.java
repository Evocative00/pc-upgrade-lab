package com.pcupgradelab.catalog;

import com.pcupgradelab.pc.PartType;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.MapsId;
import jakarta.persistence.OneToOne;
import jakarta.persistence.OrderColumn;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "cooler_spec")
public class CoolerSpec {
    @Id
    @Column(name = "product_id", nullable = false, length = 128, updatable = false)
    private String productId;
    @MapsId
    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "product_id", nullable = false)
    private CatalogProduct product;
    @Column(name = "cooling_type", nullable = false, length = 16)
    private String coolingType;
    @Column(name = "height_mm", precision = 8, scale = 2)
    private BigDecimal heightMm;
    @Column(name = "width_mm", precision = 8, scale = 2)
    private BigDecimal widthMm;
    @Column(name = "depth_mm", precision = 8, scale = 2)
    private BigDecimal depthMm;
    @Column(name = "fan_diameter_mm")
    private Short fanDiameterMm;
    @ElementCollection(fetch = FetchType.LAZY)
    @CollectionTable(name = "cooler_supported_socket", joinColumns = @JoinColumn(name = "product_id", nullable = false))
    @OrderColumn(name = "socket_position", nullable = false)
    @Column(name = "socket_code", nullable = false, length = 32)
    private List<String> supportedSockets = new ArrayList<>();

    protected CoolerSpec() { }

    public CoolerSpec(CatalogProduct product, CatalogSpecification.Cooler specification) {
        this.product = CatalogSpecificationValues.productOfType(product, PartType.COOLER);
        coolingType = specification.coolingType();
        heightMm = specification.heightMm();
        widthMm = specification.widthMm();
        depthMm = specification.depthMm();
        fanDiameterMm = CatalogSpecificationValues.toShort(specification.fanDiameterMm());
        supportedSockets.addAll(specification.supportedSockets());
    }

    public String getProductId() { return productId; }

    public CatalogSpecification.Cooler toSpecification() {
        return new CatalogSpecification.Cooler(coolingType, heightMm, widthMm, depthMm,
                CatalogSpecificationValues.toInteger(fanDiameterMm), supportedSockets);
    }
}
