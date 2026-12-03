<fieldset>
    <legend>Available features</legend>
    <div class="platform-fields">
        <?php foreach ($features as $feature => $label): ?>
            <label class="check-label">
                <input type="checkbox" name="features[]" value="<?= e($feature) ?>" <?= in_array($feature, $enabledFeatures, true) ? 'checked' : '' ?>>
                <?= e($label) ?>
            </label>
        <?php endforeach; ?>
    </div>
</fieldset>
