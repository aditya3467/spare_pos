<?php $features = App\Services\ShopFeatures::definitions(); ?>
<section class="platform-heading"><div><h1>Shops</h1><p>Manage the features available to each shop.</p></div><a class="platform-button" href="<?= e(url('/platform/shops/create')) ?>">Create shop</a></section>
<?php if ($notice !== ''): ?><p class="platform-notice" role="status"><?= e($notice) ?></p><?php endif; ?>
<?php foreach ($shops as $shop): $id = (int)$shop['id']; $disabled = App\Services\ShopFeatures::disabled($id); ?>
    <section class="platform-panel" id="shop-<?= $id ?>">
        <h2><?= e($shop['name']) ?></h2>
        <p class="platform-muted">Shop #<?= $id ?> · <?= (int)$shop['owner_count'] ?> owner accounts</p>
        <form method="post" action="<?= e(url('/platform/shops/features')) ?>">
            <input type="hidden" name="csrf" value="<?= e(csrf()) ?>">
            <input type="hidden" name="shop_id" value="<?= $id ?>">
            <?php $enabledFeatures = array_diff(array_keys($features), $disabled); ?>
            <?php require __DIR__ . '/feature-fields.php'; ?>
            <button class="platform-button platform-secondary">Save features</button>
        </form>
    </section>
<?php endforeach; ?>
