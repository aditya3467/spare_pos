<?php
namespace App\Controllers;

use App\Core\Controller;
use App\Services\{CategoryService, ProductMasterService, SalesSettingsService, ShopFeatures};
use DomainException;
use PDOException;

final class PlatformController extends Controller {
    public function dashboard(): void {
        $shopCount = (int)db()->query('SELECT COUNT(*) FROM shops')->fetchColumn();
        $accounts = db()->query("SELECT role,COUNT(*) AS total FROM users
            WHERE active=1 AND shop_id IS NOT NULL GROUP BY role")->fetchAll(\PDO::FETCH_KEY_PAIR);
        $recentShops = db()->query("SELECT s.id,s.name,s.created_at,
            EXISTS(SELECT 1 FROM users u WHERE u.shop_id=s.id AND u.role='shop_owner' AND u.active=1) AS has_owner
            FROM shops s ORDER BY s.created_at DESC,s.id DESC LIMIT 6")->fetchAll();
        $disabledCounts = db()->query('SELECT feature,COUNT(*) FROM shop_disabled_features GROUP BY feature')
            ->fetchAll(\PDO::FETCH_KEY_PAIR);
        $this->platformPage('dashboard', compact('shopCount', 'accounts', 'recentShops', 'disabledCounts'), 'Platform overview');
    }

    public function index(): void {
        $shops = db()->query("SELECT s.id,s.name,COUNT(u.id) AS owner_count
            FROM shops s LEFT JOIN users u ON u.shop_id=s.id AND u.role='shop_owner'
            GROUP BY s.id,s.name ORDER BY s.name,s.id")->fetchAll();
        $notice = $_SESSION['platform_notice'] ?? '';
        unset($_SESSION['platform_notice']);
        $this->platformPage('shops', compact('shops', 'notice'), 'Shops');
    }

    public function createForm(): void {
        $notice = $_SESSION['platform_notice'] ?? '';
        $createValues = $_SESSION['platform_create_values'] ?? [];
        unset($_SESSION['platform_notice'], $_SESSION['platform_create_values']);
        $this->platformPage('create-shop', compact('notice', 'createValues'), 'Create shop');
    }

    public function create(): void {
        $createValues = [];
        foreach (['shop_name', 'owner_name', 'email'] as $field) {
            if (is_string($_POST[$field] ?? null)) $createValues[$field] = mb_substr($_POST[$field], 0, 190);
        }
        $this->write(function (): string {
            $shopName = SalesSettingsService::text($_POST, 'shop_name', 150, true);
            $name = SalesSettingsService::text($_POST, 'owner_name', 120, true);
            $email = strtolower(SalesSettingsService::text($_POST, 'email', 190, true));
            $password = $_POST['password'] ?? null;
            if (!filter_var($email, FILTER_VALIDATE_EMAIL)) throw new DomainException('Enter a valid owner email address.');
            if (!is_string($password) || strlen($password) < 12 || strlen($password) > 72 || str_contains($password, "\0")) {
                throw new DomainException('Use a password between 12 and 72 bytes.');
            }
            $enabled = $this->selectedFeatures();
            $hash = password_hash($password, PASSWORD_DEFAULT);
            db()->prepare('INSERT INTO shops (name) VALUES (?)')->execute([$shopName]);
            $shop = (int)db()->lastInsertId();
            db()->prepare("INSERT INTO users (shop_id,name,email,password_hash,role) VALUES (?,?,?,?,'shop_owner')")
                ->execute([$shop, $name, $email, $hash]);
            (new CategoryService($shop))->seed();
            (new ProductMasterService($shop))->seedVehicles();
            ShopFeatures::replace($shop, $enabled);
            return 'Shop and owner account created.';
        }, $createValues + ['features' => array_intersect(
            array_keys(ShopFeatures::definitions()),
            is_array($_POST['features'] ?? null) ? array_filter($_POST['features'], 'is_string') : []
        )]);
    }

    public function features(): void {
        $this->write(function (): string {
            $shop = filter_var($_POST['shop_id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
            if (!$shop) throw new DomainException('Choose a valid shop.');
            $enabled = $this->selectedFeatures();
            $statement = db()->prepare('SELECT id FROM shops WHERE id=? FOR UPDATE');
            $statement->execute([$shop]);
            if (!$statement->fetchColumn()) throw new DomainException('Shop not found.');
            ShopFeatures::replace($shop, $enabled);
            return 'Shop features updated.';
        });
    }

    private function selectedFeatures(): array {
        $enabled = $_POST['features'] ?? [];
        $allowed = ShopFeatures::definitions();
        if (!is_array($enabled)) throw new DomainException('Choose valid shop features.');
        foreach ($enabled as $feature) {
            if (!is_string($feature) || !isset($allowed[$feature])) throw new DomainException('Choose valid shop features.');
        }
        return $enabled;
    }

    private function platformPage(string $view, array $data, string $title): void {
        $content = $this->render('platform/' . $view, $data);
        $user = current_user();
        $this->view('layouts/platform', compact('content', 'user', 'title'));
    }

    private function write(callable $action, array $createValues = []): void {
        $pdo = db();
        $pdo->beginTransaction();
        try {
            $notice = $action();
            $pdo->commit();
        } catch (DomainException | PDOException $exception) {
            $pdo->rollBack();
            if ($exception instanceof PDOException && (int)($exception->errorInfo[1] ?? 0) !== 1062) throw $exception;
            $notice = $exception instanceof DomainException ? $exception->getMessage() : 'This email is already registered. Use an unused email to create the new shop owner.';
            if ($createValues) {
                $_SESSION['platform_create_values'] = $createValues;
                $_SESSION['platform_notice'] = $notice;
                redirect('/platform/shops/create');
            }
        } catch (\Throwable $exception) {
            $pdo->rollBack();
            throw $exception;
        }
        $_SESSION['platform_notice'] = $notice;
        redirect('/platform/shops');
    }
}
