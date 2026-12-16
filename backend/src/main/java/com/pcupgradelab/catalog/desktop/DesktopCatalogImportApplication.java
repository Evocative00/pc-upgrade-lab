package com.pcupgradelab.catalog.desktop;

import com.pcupgradelab.BackendApplication;
import java.util.Arrays;
import java.util.stream.Collectors;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;

/** 기본 미리보기는 Spring과 개인 설정을 읽기 전에 종료한다. */
public final class DesktopCatalogImportApplication {
    private DesktopCatalogImportApplication() {}

    public static void main(String[] args) throws Exception {
        boolean apply = Arrays.equals(args, new String[]{"--apply"});
        if (args.length != 0 && !apply && !Arrays.equals(args, new String[]{"--check-db"})) {
            throw new IllegalArgumentException("Use --check-db or --apply separately");
        }
        var catalog = DesktopCatalog.load();
        System.out.println("Desktop catalog " + catalog.stream().collect(
                Collectors.groupingBy(item -> item.product().type(), Collectors.counting())));
        if (args.length == 0) {
            System.out.println("DESKTOP_CATALOG_PREVIEW databaseAccess=0 databaseWrites=0");
            return;
        }
        var app = new SpringApplication(BackendApplication.class);
        app.setWebApplicationType(WebApplicationType.NONE);
        try (var context = app.run("--spring.profiles.active=local", "--spring.main.web-application-type=none",
                "--spring.flyway.enabled=false", "--spring.sql.init.mode=never", "--spring.jpa.hibernate.ddl-auto=validate",
                "--spring.autoconfigure.exclude=org.springframework.boot.security.oauth2.client.autoconfigure.OAuth2ClientAutoConfiguration",
                "--catalog.seed.enabled=false", "--catalog.cpu-memory.seed.enabled=false", "--catalog.motherboard-cpu.seed.enabled=false",
                "--catalog.price-import.enabled=false", "--catalog.shared-prices.enabled=false")) {
            var service = context.getBean(DesktopCatalogImportService.class);
            var result = apply ? service.apply(catalog) : service.preview(catalog);
            System.out.println((apply ? "DESKTOP_CATALOG_COMMITTED " : "DESKTOP_CATALOG_READ_ONLY ") + result);
        }
    }
}
