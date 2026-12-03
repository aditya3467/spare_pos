<?php
function permissions(): array { return require BASE_PATH . '/config/permissions.php'; }
function can(array $user, string $permission): bool {
    if (!array_key_exists($permission, permissions())) return false;
    $feature = match ($permission) {
        'pos.access' => 'pos',
        'products.import' => 'product_import',
        'inventory.view', 'inventory.stock_in', 'inventory.stock_out', 'inventory.movements', 'inventory.adjust' => 'inventory',
        'reports.view', 'expenses.manage' => 'reports',
        default => null,
    };
    if ($feature !== null && !empty($user['shop_id']) && !App\Services\ShopFeatures::enabled((int)$user['shop_id'], $feature)) return false;
    if (in_array($user['role'], ['superadmin', 'shop_owner'], true)) return true;
    $stmt = db()->prepare('SELECT 1 FROM staff_permissions WHERE user_id = ? AND permission = ?');
    $stmt->execute([$user['id'], $permission]);
    return (bool)$stmt->fetchColumn();
}
