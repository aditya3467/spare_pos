<?php
namespace App\Services;

final class ShopFeatures {
    private static array $disabled = [];

    public static function definitions(): array {
        return require BASE_PATH . '/config/shop-features.php';
    }

    public static function disabled(int $shop): array {
        if (!isset(self::$disabled[$shop])) {
            $statement = db()->prepare('SELECT feature FROM shop_disabled_features WHERE shop_id=?');
            $statement->execute([$shop]);
            self::$disabled[$shop] = $statement->fetchAll(\PDO::FETCH_COLUMN);
        }
        return self::$disabled[$shop];
    }

    public static function enabled(int $shop, string $feature): bool {
        return $shop > 0 && isset(self::definitions()[$feature]) && !in_array($feature, self::disabled($shop), true);
    }

    public static function replace(int $shop, array $enabled): void {
        db()->prepare('DELETE FROM shop_disabled_features WHERE shop_id=?')->execute([$shop]);
        $insert = db()->prepare('INSERT INTO shop_disabled_features (shop_id, feature) VALUES (?,?)');
        foreach (array_diff(array_keys(self::definitions()), $enabled) as $feature) {
            $insert->execute([$shop, $feature]);
        }
        unset(self::$disabled[$shop]);
    }
}
