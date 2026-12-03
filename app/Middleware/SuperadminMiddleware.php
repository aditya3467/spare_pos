<?php
namespace App\Middleware;

final class SuperadminMiddleware {
    public function handle(): void {
        (new RoleMiddleware())->handle(['superadmin']);
    }
}
