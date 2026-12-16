-- 쿨러 제원만 추가한다. 제품과 가격 자료는 별도 적재한다.
CREATE TABLE cooler_spec (
    product_id VARCHAR(128) NOT NULL PRIMARY KEY,
    cooling_type VARCHAR(16) NOT NULL,
    height_mm DECIMAL(8,2),
    width_mm DECIMAL(8,2),
    depth_mm DECIMAL(8,2),
    fan_diameter_mm SMALLINT,
    CONSTRAINT fk_cooler_spec_product FOREIGN KEY (product_id) REFERENCES catalog_product(id),
    CONSTRAINT ck_cooler_type CHECK (cooling_type = 'AIR'),
    CONSTRAINT ck_cooler_height CHECK (height_mm IS NULL OR height_mm > 0),
    CONSTRAINT ck_cooler_width CHECK (width_mm IS NULL OR width_mm > 0),
    CONSTRAINT ck_cooler_depth CHECK (depth_mm IS NULL OR depth_mm > 0),
    CONSTRAINT ck_cooler_fan_diameter CHECK (fan_diameter_mm IS NULL OR fan_diameter_mm > 0)
);

CREATE TABLE cooler_supported_socket (
    product_id VARCHAR(128) NOT NULL,
    socket_position INT NOT NULL,
    socket_code VARCHAR(32) NOT NULL,
    PRIMARY KEY (product_id, socket_position),
    CONSTRAINT uq_cooler_socket UNIQUE (product_id, socket_code),
    CONSTRAINT fk_cooler_socket_spec FOREIGN KEY (product_id) REFERENCES cooler_spec(product_id),
    CONSTRAINT ck_cooler_socket_position CHECK (socket_position >= 0),
    CONSTRAINT ck_cooler_socket_code CHECK (CHAR_LENGTH(TRIM(socket_code)) > 0)
);
