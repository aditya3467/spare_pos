<?php
namespace App\Services;

final class DuplicateBarcode extends \DomainException {
    public function __construct(public readonly int $productId, string $name) {
        parent::__construct('This barcode already belongs to ' . $name . '.');
    }
}
