(() => {
    const dialog = document.getElementById('barcode-scanner');
    if (!dialog) return;
    const preview = dialog.querySelector('[data-barcode-preview]');
    const video = preview.querySelector('video');
    const marker = preview.querySelector('.barcode-focus-marker');
    const message = dialog.querySelector('[data-barcode-message]');
    const photo = document.getElementById('barcode-photo');
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', {willReadFrequently: true});
    let stream, timer, focusTimer, baseConstraints, generation = 0;
    let focusPending = false;
    let activeInput, photoPicker;
    let liveScanning = false;

    function stop() {
        generation++;
        liveScanning = false;
        photoPicker = null;
        clearTimeout(timer);
        clearTimeout(focusTimer);
        focusPending = false;
        marker.hidden = true;
        stream?.getTracks().forEach(track => track.stop());
        stream = null;
        video.srcObject = null;
        preview.hidden = true;
    }

    async function focusBarcode(event) {
        const track = stream?.getVideoTracks()[0];
        if (!track || preview.hidden || focusPending || track.readyState !== 'live') return;

        const bounds = video.getBoundingClientRect();
        if (!bounds.width || !bounds.height) return;
        const x = event.detail ? (event.clientX - bounds.left) / bounds.width : 0.5;
        const y = event.detail ? (event.clientY - bounds.top) / bounds.height : 0.5;
        if (x < 0 || x > 1 || y < 0 || y > 1) return;

        const modes = track.getCapabilities?.().focusMode ?? [];
        const mode = modes.includes('single-shot') ? 'single-shot' : modes.includes('continuous') ? 'continuous' : null;
        const supportsPoint = navigator.mediaDevices.getSupportedConstraints?.().pointsOfInterest === true;
        if (!track.applyConstraints || (!mode && !supportsPoint)) {
            message.textContent = 'Tap-to-focus is unavailable on this camera. Hold the barcode steady or move slightly farther away.';
            return;
        }
        const focus = {};
        if (mode) focus.focusMode = mode;
        if (supportsPoint) focus.pointsOfInterest = [{x, y}];

        const scan = generation;
        focusPending = true;
        try {
            await track.applyConstraints({...baseConstraints, advanced: [...(baseConstraints.advanced ?? []), focus]});
            if (scan !== generation || !dialog.open) return;
            const frame = preview.getBoundingClientRect();
            marker.style.left = `${bounds.left + x * bounds.width - frame.left}px`;
            marker.style.top = `${bounds.top + y * bounds.height - frame.top}px`;
            marker.hidden = false;
            clearTimeout(focusTimer);
            focusTimer = setTimeout(() => { marker.hidden = true; }, 850);
            message.textContent = mode && !supportsPoint ? 'Autofocus requested.' : 'Focus requested. Hold the barcode steady.';
        } catch {
            if (scan === generation) message.textContent = 'The camera could not refocus. Try moving the barcode slightly farther away.';
        } finally {
            if (scan === generation) focusPending = false;
        }
    }

    function cameraError(error) {
        if (error.name === 'NotAllowedError' || error.name === 'SecurityError') return 'Camera access was denied. Allow camera access or try Use phone camera.';
        if (error.name === 'NotFoundError' || error.name === 'OverconstrainedError') return 'No live camera is available. Try Use phone camera.';
        return 'The camera could not be started. Close other apps using it or try Use phone camera.';
    }

    // UPC-E adaptation of ZXing's Apache-2.0 UPCEReader. The bundled 0.21.3
    // reader loses the decoded digits and does not dispatch its end/checksum overrides.
    function createUpceReader(zxing) {
        const ean = zxing.EAN13Reader;
        const odd = [
            [3, 2, 1, 1], [2, 2, 2, 1], [2, 1, 2, 2], [1, 4, 1, 1], [1, 1, 3, 2],
            [1, 2, 3, 1], [1, 1, 1, 4], [1, 3, 1, 2], [1, 2, 1, 3], [3, 1, 1, 2],
        ];
        const digitPatterns = [...odd, ...odd.map(pattern => [...pattern].reverse())];
        const parityByCheckDigit = [0x38, 0x34, 0x32, 0x31, 0x2c, 0x26, 0x23, 0x2a, 0x29, 0x25];
        const endPattern = Int32Array.of(1, 1, 1, 1, 1, 1);
        return new class extends zxing.OneDReader {
            decodeRow(rowNumber, row) {
                const [start, middle] = ean.findStartGuardPattern(row);
                let offset = middle;
                let digits = '';
                let parity = 0;
                const counters = new Int32Array(4);
                for (let digit = 0; digit < 6; digit++) {
                    const match = ean.decodeDigit(row, counters, offset, digitPatterns);
                    digits += match % 10;
                    if (match >= 10) parity |= 1 << (5 - digit);
                    offset += counters.reduce((total, width) => total + width, 0);
                }
                const [endStart, end] = ean.findGuardPatternWithoutCounters(row, offset, true, endPattern);
                const quietEnd = end + (end - endStart);
                if (endStart !== offset || quietEnd > row.getSize() || !row.isRange(end, quietEnd, false)) {
                    throw new zxing.NotFoundException();
                }
                const system = parityByCheckDigit.includes(parity) ? 0 : 1;
                const checkDigit = parityByCheckDigit.indexOf(system === 0 ? parity : parity ^ 0x3f);
                if (checkDigit < 0) throw new zxing.NotFoundException();

                const tail = digits[5];
                let expanded;
                switch (tail) {
                    case '0':
                    case '1':
                    case '2': expanded = digits.slice(0, 2) + tail + '0000' + digits.slice(2, 5); break;
                    case '3': expanded = digits.slice(0, 3) + '00000' + digits.slice(3, 5); break;
                    case '4': expanded = digits.slice(0, 4) + '00000' + digits[4]; break;
                    default: expanded = digits.slice(0, 5) + '0000' + tail;
                }
                if (!ean.checkStandardUPCEANChecksum(system + expanded + checkDigit)) {
                    throw new zxing.ChecksumException();
                }
                const points = [new zxing.ResultPoint((start + middle) / 2, rowNumber), new zxing.ResultPoint((endStart + end) / 2, rowNumber)];
                return new zxing.Result(system + digits + checkDigit, null, 0, points, zxing.BarcodeFormat.UPC_E, Date.now());
            }
        }();
    }

    function createDecoder(zxing) {
        const reader = new zxing.MultiFormatReader();
        const upceReader = createUpceReader(zxing);
        const formats = ['EAN_13', 'EAN_8', 'UPC_A', 'CODE_128'].map(format => zxing.BarcodeFormat[format]);
        const hints = new Map([[zxing.DecodeHintType.POSSIBLE_FORMATS, formats], [zxing.DecodeHintType.TRY_HARDER, true]]);
        reader.setHints(hints);

        return () => {
            const bitmap = () => new zxing.BinaryBitmap(
                new zxing.HybridBinarizer(new zxing.HTMLCanvasElementLuminanceSource(canvas))
            );
            try {
                return reader.decodeWithState(bitmap()).getText();
            } catch (error) {
                if (!(error instanceof zxing.NotFoundException)) throw error;
                // The first decode can rotate its luminance source in place.
                return upceReader.decode(bitmap(), hints).getText();
            }
        };
    }

    async function scanned(input, value) {
        stop();
        if (input.dataset.barcodeLookup) {
            const scan = generation;
            message.textContent = 'Checking barcode…';
            const url = new URL(input.dataset.barcodeLookup, location.href);
            url.searchParams.set('barcode', value);
            try {
                const response = await fetch(url, {headers: {Accept: 'application/json'}});
                const data = await response.json();
                if (scan !== generation || !dialog.open) return;
                if (!response.ok) {
                    message.textContent = data.error || 'Could not check this barcode. Scan it again.';
                    return;
                }
                const product = data.product;
                if (product && String(product.id) !== input.dataset.productId) {
                    const conflict = document.getElementById('barcode-conflict');
                    const link = conflict.querySelector('#barcode-conflict-link');
                    const action = product.archived
                        ? 'This product is archived. You can view its details.'
                        : 'Open the existing product if you need to make changes.';
                    conflict.querySelector('#barcode-conflict-message').textContent = `This barcode already belongs to ${product.name}. ${action}`;
                    link.href = product.url;
                    link.textContent = product.archived ? 'View product' : 'Edit product';
                    dialog.close();
                    conflict.showModal();
                    return;
                }
            } catch {
                if (scan === generation && dialog.open) message.textContent = 'Could not check this barcode. Scan it again.';
                return;
            }
        }
        dialog.close();
        input.value = value;
        input.dispatchEvent(new Event('barcode-scanned', {bubbles: true}));
    }

    async function scanPhoto(input, file) {
        stop();
        const scan = generation;
        message.textContent = 'Reading barcode from photo…';
        const zxing = window.ZXing;
        if (!zxing || !context || !window.createImageBitmap) {
            message.textContent = 'Photo scanning is unavailable in this browser. Reopen the scanner to try live scanning.';
            return;
        }

        let image;
        let drewPhoto = false;
        try {
            image = await window.createImageBitmap(file);
            if (scan !== generation || !dialog.open) return;
            const scale = Math.min(1, 2400 / Math.max(image.width, image.height));
            const width = Math.max(1, Math.round(image.width * scale));
            const height = Math.max(1, Math.round(image.height * scale));
            const readBarcode = createDecoder(zxing);
            for (const rotate of [false, true]) {
                // A sideways barcode can be missed by the reader's internal rotation.
                drewPhoto = true;
                canvas.width = rotate ? height : width;
                canvas.height = rotate ? width : height;
                if (rotate) {
                    context.translate(height, 0);
                    context.rotate(Math.PI / 2);
                }
                context.drawImage(image, 0, 0, width, height);
                try {
                    const value = readBarcode();
                    if (value) {
                        scanned(input, value);
                        return;
                    }
                } catch (error) {
                    if (!(error instanceof zxing.ReaderException) && !(error instanceof zxing.NotFoundException)) throw error;
                }
            }
            throw new zxing.NotFoundException();
        } catch {
            if (scan === generation && dialog.open) {
                message.textContent = 'Could not read a barcode from this photo. Retake it with the flash on and keep the full barcode in focus.';
            }
        } finally {
            image?.close();
            if (drewPhoto) canvas.width = canvas.height = 0;
        }
    }

    async function startLive(input) {
        stop();
        const scan = generation;
        message.textContent = 'Starting camera…';
        if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
            message.textContent = 'Live scanning requires HTTPS and a supported browser. Try Use phone camera.';
            return;
        }
        const zxing = window.ZXing;
        if (!zxing || !context) {
            message.textContent = 'The barcode reader is unavailable. Reload the page to try again.';
            return;
        }
        liveScanning = true;
        try {
            const camera = await navigator.mediaDevices.getUserMedia({audio: false, video: {facingMode: {ideal: 'environment'}}});
            if (scan !== generation || !dialog.open) {
                camera.getTracks().forEach(track => track.stop());
                return;
            }
            stream = camera;
            video.srcObject = camera;
            await video.play();
            if (scan !== generation || !dialog.open) return;
            baseConstraints = camera.getVideoTracks()[0]?.getConstraints?.() ?? {};
            preview.hidden = false;
            message.textContent = 'Hold the barcode steady in good light. Tap the preview to focus.';
            const readBarcode = createDecoder(zxing);

            function decode() {
                if (scan !== generation || !dialog.open) return;
                if (video.readyState >= 2 && video.videoWidth > 0) {
                    canvas.width = Math.min(video.videoWidth, 960);
                    canvas.height = Math.max(1, Math.round(canvas.width * video.videoHeight / video.videoWidth));
                    context.drawImage(video, 0, 0, canvas.width, canvas.height);
                    try {
                        const value = readBarcode();
                        if (value) {
                            scanned(input, value);
                            return;
                        }
                    } catch (error) {
                        if (!(error instanceof zxing.ReaderException) && !(error instanceof zxing.NotFoundException)) {
                            stop();
                            message.textContent = 'The barcode could not be read. Try Use phone camera.';
                            return;
                        }
                    }
                }
                timer = setTimeout(decode, 140);
            }
            decode();
        } catch (error) {
            if (scan !== generation || !dialog.open) return;
            stop();
            message.textContent = cameraError(error);
        }
    }

    document.querySelectorAll('[data-scan-barcode]').forEach(button => {
        button.addEventListener('click', () => {
            activeInput = document.getElementById(button.dataset.scanBarcode);
            dialog.showModal();
            startLive(activeInput);
        });
    });
    dialog.querySelector('[data-photo-barcode]').addEventListener('click', () => {
        if (!dialog.open || photoPicker) return;
        const picker = {resumeLive: liveScanning, previousMessage: message.textContent};
        stop();
        photoPicker = picker;
        message.textContent = 'Take a photo with the full barcode in focus.';
        photo.click();
    });
    photo.addEventListener('change', () => {
        const file = photo.files[0];
        photo.value = '';
        if (file && photoPicker && dialog.open) scanPhoto(activeInput, file);
    });
    photo.addEventListener('cancel', () => {
        const picker = photoPicker;
        photoPicker = null;
        if (!picker || !dialog.open) return;
        if (picker.resumeLive) startLive(activeInput);
        else message.textContent = picker.previousMessage;
    });
    preview.addEventListener('click', focusBarcode);
    dialog.querySelector('[data-barcode-close]').addEventListener('click', () => { stop(); dialog.close(); });
    dialog.addEventListener('cancel', stop);
    dialog.addEventListener('close', () => { if (!dialog.open) stop(); });
    window.addEventListener('pagehide', () => { stop(); if (dialog.open) dialog.close(); });
})();
