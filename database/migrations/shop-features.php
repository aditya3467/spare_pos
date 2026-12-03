<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require dirname(__DIR__, 2) . '/app/bootstrap.php';
db()->exec(file_get_contents(__DIR__ . '/shop-features.sql'));
echo "Shop feature controls ready. Existing feature settings and business data preserved.\n";
