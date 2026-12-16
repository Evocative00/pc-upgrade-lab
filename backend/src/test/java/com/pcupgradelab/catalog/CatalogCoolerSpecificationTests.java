package com.pcupgradelab.catalog;

import com.pcupgradelab.pc.PartType;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CatalogCoolerSpecificationTests {
    @Test
    void preservesUnknownDimensionsAndDoesNotInferSocketCompatibility() {
        var unknown = new CatalogSpecification.Cooler("air", null, null, null, null, List.of());
        assertThat(unknown.type()).isEqualTo(PartType.COOLER);
        assertThat(unknown.coolingType()).isEqualTo("AIR");
        assertThat(unknown.heightMm()).isNull();
        assertThat(unknown.fanDiameterMm()).isNull();
        assertThat(unknown.supportedSockets()).isEmpty();
        assertThatThrownBy(unknown.supportedSockets()::clear).isInstanceOf(UnsupportedOperationException.class);
        assertThatIllegalArgumentException().isThrownBy(() ->
                new CoolerSpec(new CatalogProduct(PartType.CPU, "Test", "CPU", null), unknown));
    }

    @Test
    void rejectsUnsupportedCoolingInvalidUnitsAndAmbiguousSocketLists() {
        assertThatIllegalArgumentException().isThrownBy(() ->
                new CatalogSpecification.Cooler("AIO", null, null, null, null, List.of()));
        for (var dimension : List.of("0", "-1", "10.001", "1000000")) {
            assertThatIllegalArgumentException().isThrownBy(() ->
                    new CatalogSpecification.Cooler("AIR", new BigDecimal(dimension), null, null, null, List.of()));
        }
        for (var diameter : List.of(0, -1, 32768)) {
            assertThatIllegalArgumentException().isThrownBy(() ->
                    new CatalogSpecification.Cooler("AIR", null, null, null, diameter, List.of()));
        }
        for (var sockets : List.of(List.of(""), List.of("AM4/AM5"), List.of("LGA1700", "lga 1700"))) {
            assertThatIllegalArgumentException().isThrownBy(() ->
                    new CatalogSpecification.Cooler("AIR", null, null, null, null, sockets));
        }
    }
}
