<header class="platform-heading">
    <div><h1>Platform overview</h1><p>Monitor shop onboarding and feature availability.</p></div>
    <a class="platform-button" href="<?= e(url('/platform/shops/create')) ?>">Create shop</a>
</header>
<dl class="platform-stats" aria-label="Platform totals">
    <div><dt>Registered shops</dt><dd><?= $shopCount ?></dd></div>
    <div><dt>Active shop owners</dt><dd><?= (int)($accounts['shop_owner'] ?? 0) ?></dd></div>
    <div><dt>Active staff</dt><dd><?= (int)($accounts['staff'] ?? 0) ?></dd></div>
</dl>
<div class="platform-overview">
    <section class="platform-panel" aria-labelledby="recent-shops">
        <div class="platform-panel-heading">
            <h2 id="recent-shops">Recently added shops</h2>
            <a class="platform-link" href="<?= e(url('/platform/shops')) ?>">View all shops</a>
        </div>
        <?php if (!$recentShops): ?><p class="platform-muted">No shops have been created yet.</p><?php else: ?>
            <ul class="platform-list">
                <?php foreach ($recentShops as $shop): ?>
                    <li>
                        <div>
                            <a class="platform-link" href="<?= e(url('/platform/shops')) ?>#shop-<?= (int)$shop['id'] ?>"><?= e($shop['name']) ?></a>
                            <small><?= e(local_datetime($shop['created_at'])) ?></small>
                        </div>
                        <span class="platform-status <?= $shop['has_owner'] ? '' : 'needs-owner' ?>"><?= $shop['has_owner'] ? 'Owner active' : 'No active owner' ?></span>
                    </li>
                <?php endforeach; ?>
            </ul>
        <?php endif; ?>
    </section>
    <section class="platform-panel" aria-labelledby="feature-availability">
        <div class="platform-panel-heading"><h2 id="feature-availability">Feature availability</h2></div>
        <dl class="platform-features">
            <?php foreach (App\Services\ShopFeatures::definitions() as $feature => $label): ?>
                <div><dt><?= e($label) ?></dt><dd><?= $shopCount - (int)($disabledCounts[$feature] ?? 0) ?> of <?= $shopCount ?> shops</dd></div>
            <?php endforeach; ?>
        </dl>
    </section>
</div>
