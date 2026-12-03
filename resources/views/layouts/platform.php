<?php $route = App\Core\Request::route(); ?>
<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title><?= e($title) ?> · Spare Platform</title>
    <link rel="stylesheet" href="<?= e(asset('assets/css/platform.css')) ?>">
    <script src="<?= e(asset('assets/js/workspace.js')) ?>" defer></script>
</head>
<body data-authenticated="true">
<a class="platform-skip" href="#platform-content">Skip to content</a>
<header class="platform-bar">
    <div class="platform-bar-inner">
        <a class="platform-brand" href="<?= e(url('/platform')) ?>">Spare Platform</a>
        <nav aria-label="Platform navigation">
            <a href="<?= e(url('/platform')) ?>" <?= $route === '/platform' ? 'aria-current="page"' : '' ?>>Overview</a>
            <a href="<?= e(url('/platform/shops')) ?>" <?= str_starts_with($route, '/platform/shops') ? 'aria-current="page"' : '' ?>>Shops</a>
        </nav>
        <div class="platform-account">
            <span><?= e($user['name']) ?></span>
            <form method="post" action="<?= e(url('/logout')) ?>" data-auth-logout>
                <input type="hidden" name="csrf" value="<?= e(csrf()) ?>">
                <button type="submit">Sign out</button>
            </form>
        </div>
    </div>
</header>
<main class="platform-main" id="platform-content" tabindex="-1"><?= $content ?></main>
</body>
</html>
