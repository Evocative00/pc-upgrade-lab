package com.pcupgradelab.catalog;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

/** 검색에 사용 가능한 단일 제원만 투영한다. 미확인 값으로 후보나 용량을 만들어 내지 않는다. */
public record ProductSearchRow(
        CatalogProduct product, String chipVendor, String gpuChip, Long vramBytes, String gpuMemory,
        String ramType, Long moduleBytes, Short moduleCount, Integer dataRate,
        String boardSocket, String boardChip, String boardMemory, String boardSize, String cpuSocket,
        String storageKind, String protocol, String driveSize, BigDecimal advertisedGb,
        Integer watts, String psuSize, String panel, BigDecimal hertz) {

    private static final long GIB = 1L << 30;

    CatalogSearch.Entry<CatalogProduct> entry() {
        var fields = new ArrayList<String>();
        switch (product.getType()) {
            case GPU -> {
                add(fields, chipVendor, gpuChip, gpuMemory);
                if (vramBytes != null && vramBytes % GIB == 0) fields.add(vramBytes / GIB + "GB");
            }
            case RAM -> {
                add(fields, ramType);
                if (dataRate != null) fields.add(dataRate.toString());
                if (moduleBytes != null && moduleCount != null && moduleBytes % GIB == 0) {
                    long size = moduleBytes / GIB;
                    fields.add(size * moduleCount + "GB");
                    fields.add(moduleCount + "x" + size + "GB");
                    fields.add(size + "GBx" + moduleCount);
                }
            }
            case CPU -> add(fields, cpuSocket);
            case MOTHERBOARD -> add(fields, boardSocket, boardChip, boardMemory, boardSize);
            case STORAGE -> {
                add(fields, storageKind, protocol, driveSize);
                if (advertisedGb != null) {
                    fields.add(number(advertisedGb) + "GB");
                    fields.add(number(advertisedGb.movePointLeft(3)) + "TB");
                }
            }
            case PSU -> {
                add(fields, psuSize);
                if (watts != null) fields.add(watts + "W");
            }
            case MONITOR -> {
                add(fields, panel);
                if (hertz != null) fields.add(number(hertz) + "Hz");
            }
            case COOLER, CASE -> { /* 제품명과 품번으로 검색 */ }
        }
        return new CatalogSearch.Entry<>(product, product.getManufacturer(), product.getModelName(),
                product.getPartNumber(), fields);
    }

    private static void add(List<String> fields, String... values) {
        for (var value : values) if (value != null) fields.add(value.replace('_', ' '));
    }

    private static String number(BigDecimal value) {
        return value.stripTrailingZeros().toPlainString();
    }
}
