<link rel="stylesheet" href="<?= e(asset('assets/css/barcode.css')) ?>">
<script src="<?= e(asset('assets/vendor/zxing/zxing-0.21.3.min.js')) ?>" defer></script>
<script src="<?= e(asset('assets/js/barcode.js')) ?>" defer></script>
<dialog class="barcode-dialog" id="barcode-scanner" aria-labelledby="barcode-title">
    <div class="barcode-heading">
        <h2 id="barcode-title">Scan barcode</h2>
        <button type="button" class="button" data-barcode-close autofocus>Close</button>
    </div>
    <button class="barcode-preview" type="button" data-barcode-preview aria-label="Camera preview. Tap the barcode to focus." hidden>
        <video playsinline muted aria-hidden="true"></video>
        <span class="barcode-focus-marker" aria-hidden="true" hidden></span>
    </button>
    <p role="status" data-barcode-message></p>
    <button type="button" class="button" data-photo-barcode>Use phone camera</button>
    <input type="file" id="barcode-photo" accept="image/*" capture="environment" hidden>
</dialog>
