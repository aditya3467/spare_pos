<?php $features = App\Services\ShopFeatures::definitions(); ?>
<header class="platform-heading">
    <h1>Create a shop</h1>
    <a class="platform-link" href="<?= e(url('/platform/shops')) ?>">Back to shops</a>
</header>
<?php if ($notice !== ''): ?><p class="platform-notice" role="status"><?= e($notice) ?></p><?php endif; ?>
<section class="platform-panel" id="create-shop">
    <form method="post" action="<?= e(url('/platform/shops/create')) ?>">
        <input type="hidden" name="csrf" value="<?= e(csrf()) ?>">
        <div class="platform-fields">
            <label>Shop name<input name="shop_name" value="<?= e($createValues['shop_name'] ?? '') ?>" required maxlength="150"></label>
            <label>Owner name<input name="owner_name" value="<?= e($createValues['owner_name'] ?? '') ?>" required maxlength="120"></label>
            <label>Owner email<input name="email" value="<?= e($createValues['email'] ?? '') ?>" type="email" required maxlength="190" autocomplete="off"></label>
            <label>Owner password<input name="password" type="password" required minlength="12" maxlength="72" autocomplete="new-password"></label>
        </div>
        <?php $enabledFeatures = $createValues['features'] ?? array_keys($features); ?>
        <?php require __DIR__ . '/feature-fields.php'; ?>
        <button class="platform-button">Create shop</button>
    </form>
</section>
