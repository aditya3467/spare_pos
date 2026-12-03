<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require dirname(__DIR__, 2) . '/app/bootstrap.php';

$pdo = db();
$column = $pdo->query("SELECT DATA_TYPE,IS_NULLABLE,CHARACTER_MAXIMUM_LENGTH FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='products' AND COLUMN_NAME='barcode'")->fetch();
if (!$column) {
    $pdo->exec('ALTER TABLE products ADD COLUMN barcode VARCHAR(100) NULL');
} elseif ($column['DATA_TYPE'] !== 'varchar' || $column['IS_NULLABLE'] !== 'YES' || (int)$column['CHARACTER_MAXIMUM_LENGTH'] < 100) {
    throw new RuntimeException('Existing products.barcode needs review. No barcode records were changed.');
}
$indexes = $pdo->query("SELECT GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS columns_in_index
    FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='products' AND NON_UNIQUE=0
    GROUP BY INDEX_NAME HAVING COUNT(SUB_PART)=0")->fetchAll(PDO::FETCH_COLUMN);
if (!in_array('shop_id,barcode', $indexes, true)) {
    $pdo->exec('ALTER TABLE products ADD UNIQUE INDEX product_barcode (shop_id,barcode)');
}
echo "Product barcode schema ready.\n";
