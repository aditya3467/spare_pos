CREATE TABLE IF NOT EXISTS shop_disabled_features (
    shop_id BIGINT UNSIGNED NOT NULL,
    feature VARCHAR(40) NOT NULL,
    PRIMARY KEY (shop_id, feature),
    FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
