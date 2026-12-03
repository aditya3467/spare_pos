<link rel="stylesheet" href="<?= e(asset('assets/css/barcode.css')) ?>">
<script src="<?= e(asset('assets/vendor/zxing/zxing-0.21.3.min.js')) ?>" defer></script>
<script src="<?= e(asset('assets/js/barcode.js')) ?>" defer></script>
<dialog class="barcode-dialog" id="barcode-scanner" aria-labelledby="barcode-title">
    <div class="barcode-heading">
        <h2 id="barcode-title">Scan barcode</h2>
        <button type="button" class="button" data-barcode-close autofocus>Close</button>
    </div>
    <p>Position the barcode inside the camera preview.</p>
    <video playsinline muted hidden aria-label="Barcode camera preview"></video>
    <p role="status" data-barcode-message></p>
</dialog>
