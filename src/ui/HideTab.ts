/**
 * src/ui/HideTab.ts
 * İçerik Gizleme Sekmesi (Görsel Steganografi & Görünmez Metin / QR).
 */

import { StegoWorkerClient } from '../workers/StegoWorkerClient.ts';
import { ImageEngine } from '../codec/ImageEngine.ts';
import { CompressionEngine } from '../codec/CompressionEngine.ts';
import { ZeroWidthEngine } from '../stego/ZeroWidthEngine.ts';
import { VariationSelectorEngine } from '../stego/VariationSelectorEngine.ts';
import { QREngine } from '../codec/QREngine.ts';
import type { CipherAlgorithm, DistributionMode, EmbedMethod, LsbMode, SimpleImageData } from '../types/index.ts';
import {
    clearPreviewImage,
    clearStatus,
    evaluatePasswordStrength,
    getEl,
    resetPasswordField,
    safeWriteClipboard,
    setPreviewImage,
    setupDropzoneDragAndDrop,
    showStatus,
    updateProgress
} from './dom.ts';

export function initHideTab(): void {
    let currentCarrierImageData: SimpleImageData | null = null;
    let generatedPngBlob: Blob | null = null;
    let selectedSecretFile: File | null = null;

    const typeTextRadio = getEl<HTMLInputElement>('type-text');
    const typeFileRadio = getEl<HTMLInputElement>('type-file');
    const typeInvisibleRadio = getEl<HTMLInputElement>('type-invisible');

    const containerImageInput = getEl<HTMLElement>('container-image-input');
    const dropzoneHide = getEl<HTMLElement>('dropzone-hide');
    const fileHideInput = getEl<HTMLInputElement>('file-hide');
    const previewHide = getEl<HTMLImageElement>('preview-hide');
    const carrierInfoBadge = getEl<HTMLElement>('carrier-info-badge');

    const containerDensityInput = getEl<HTMLElement>('container-density-input');
    const density1lsbRadio = getEl<HTMLInputElement>('density-1lsb');
    const density2lsbRadio = getEl<HTMLInputElement>('density-2lsb');

    const containerScatterInput = getEl<HTMLElement>('container-scatter-input');
    const scatterModeAdaptive = getEl<HTMLInputElement>('scatter-mode-adaptive');
    const scatterModePrng = getEl<HTMLInputElement>('scatter-mode-prng');
    const scatterModeSeq = getEl<HTMLInputElement>('scatter-mode-seq');

    const containerRiskIndicator = getEl<HTMLElement>('container-risk-indicator');
    const riskBadge = getEl<HTMLElement>('risk-badge');
    const riskProgressBar = getEl<HTMLElement>('risk-progress-bar');
    const riskMessage = getEl<HTMLElement>('risk-message');

    const containerMethodInput = getEl<HTMLElement>('container-method-input');
    const methodMatching = getEl<HTMLInputElement>('method-matching');

    const containerKdfInput = getEl<HTMLElement>('container-kdf-input');
    const kdfPbkdf2Radio = getEl<HTMLInputElement>('kdf-pbkdf2');
    const kdfArgon2idRadio = getEl<HTMLInputElement>('kdf-argon2id');
    const optKdfArgon2id = getEl<HTMLElement>('opt-kdf-argon2id');

    const containerCipherInput = getEl<HTMLElement>('container-cipher-input');
    const cipherAesGcmRadio = getEl<HTMLInputElement>('cipher-aes-gcm');
    const cipherChaChaRadio = getEl<HTMLInputElement>('cipher-chacha20');
    const optCipherChaCha = getEl<HTMLElement>('opt-cipher-chacha');

    const containerDeniableToggle = getEl<HTMLElement>('container-deniable-toggle');
    const optDeniable = getEl<HTMLElement>('opt-deniable');
    const checkDeniable = getEl<HTMLInputElement>('check-deniable');
    const containerDeniableFields = getEl<HTMLElement>('container-deniable-fields');
    const textDecoy = getEl<HTMLTextAreaElement>('text-decoy');
    const passDecoy = getEl<HTMLInputElement>('pass-decoy');

    const containerCoverInput = getEl<HTMLElement>('container-cover-input');
    const invTypeZerowidth = getEl<HTMLInputElement>('inv-type-zerowidth');
    const invTypeVariation = getEl<HTMLInputElement>('inv-type-variation');
    const lblTextCover = getEl<HTMLElement>('lbl-text-cover');
    const textCover = getEl<HTMLInputElement>('text-cover');
    const containerTextInput = getEl<HTMLElement>('container-text-input');
    const textHide = getEl<HTMLTextAreaElement>('text-hide');

    const containerFileInput = getEl<HTMLElement>('container-file-input');
    const dropzoneSecretFile = getEl<HTMLElement>('dropzone-secret-file');
    const fileSecretInput = getEl<HTMLInputElement>('file-secret-input');
    const labelSecretFile = getEl<HTMLElement>('label-secret-file');

    const passHide = getEl<HTMLInputElement>('pass-hide');
    const passStrengthRow = getEl<HTMLElement>('pass-strength-row');
    const passStrengthFill = getEl<HTMLElement>('pass-strength-fill');
    const passStrengthText = getEl<HTMLElement>('pass-strength-text');

    const btnEncrypt = getEl<HTMLButtonElement>('btn-encrypt');
    const btnShare = getEl<HTMLButtonElement>('btn-share');

    const containerInvisibleOutput = getEl<HTMLElement>('container-invisible-output');
    const textInvisibleOutput = getEl<HTMLTextAreaElement>('text-invisible-output');
    const invisibleByteInfo = getEl<HTMLElement>('invisible-byte-info');
    const btnCopyInvisible = getEl<HTMLButtonElement>('btn-copy-invisible');
    const btnShowQr = getEl<HTMLButtonElement>('btn-show-qr');
    const containerQrPreview = getEl<HTMLElement>('container-qr-preview');
    const btnCloseQr = getEl<HTMLButtonElement>('btn-close-qr');
    const canvasQr = getEl<HTMLCanvasElement>('canvas-qr');
    const btnDownloadQr = getEl<HTMLButtonElement>('btn-download-qr');

    function syncSequentialCompatibility(): void {
        const isSeq = scatterModeSeq.checked;
        kdfArgon2idRadio.disabled = isSeq;
        optKdfArgon2id.classList.toggle('disabled', isSeq);
        cipherChaChaRadio.disabled = isSeq;
        optCipherChaCha.classList.toggle('disabled', isSeq);
        checkDeniable.disabled = isSeq;
        optDeniable.classList.toggle('disabled', isSeq);

        if (isSeq) {
            kdfPbkdf2Radio.checked = true;
            cipherAesGcmRadio.checked = true;
            if (checkDeniable.checked) {
                checkDeniable.checked = false;
                containerDeniableFields.style.display = 'none';
            }
        }
    }

    let riskRequestNonce = 0;
    let riskDebounceTimer: ReturnType<typeof setTimeout> | null = null;

    function updateRiskAssessment(): void {
        if (!currentCarrierImageData || typeInvisibleRadio.checked) {
            riskRequestNonce++;
            containerRiskIndicator.style.display = 'none';
            return;
        }

        let payloadBytes = 0;
        if (typeTextRadio.checked) {
            payloadBytes = new TextEncoder().encode(textHide.value).length;
        } else if (typeFileRadio.checked && selectedSecretFile) {
            payloadBytes = selectedSecretFile.size + 64;
        }

        if (checkDeniable.checked) {
            payloadBytes += new TextEncoder().encode(textDecoy.value).length + 64;
        }

        if (payloadBytes === 0) {
            riskRequestNonce++;
            containerRiskIndicator.style.display = 'none';
            return;
        }

        const nonce = ++riskRequestNonce;
        const lsbMode: LsbMode = density1lsbRadio.checked ? 1 : 2;
        const bufCopy = currentCarrierImageData.data.buffer.slice(0);

        StegoWorkerClient.execute<{ risk: any }>('CALCULATE_RISK', {
            pixelBuffer: bufCopy,
            width: currentCarrierImageData.width,
            height: currentCarrierImageData.height,
            payloadBytes,
            lsbMode
        }, [bufCopy]).then((res) => {
            if (nonce !== riskRequestNonce) return;
            const risk = res.risk;
            containerRiskIndicator.style.display = 'block';
            riskBadge.textContent = `${risk.label.toUpperCase()} (%${risk.usagePercent.toFixed(1)})`;
            riskBadge.style.backgroundColor = risk.badgeColor;
            riskBadge.style.color = risk.level === 'high' ? '#120808' : '#122818';
            riskProgressBar.style.width = `${Math.min(100, risk.usagePercent)}%`;
            riskProgressBar.style.backgroundColor = risk.badgeColor;
            riskMessage.textContent = risk.message;
        }).catch(() => {
            if (nonce !== riskRequestNonce) return;
            containerRiskIndicator.style.display = 'none';
        });
    }

    function scheduleRiskAssessment(): void {
        if (riskDebounceTimer) clearTimeout(riskDebounceTimer);
        riskDebounceTimer = setTimeout(() => {
            riskDebounceTimer = null;
            updateRiskAssessment();
        }, 150);
    }

    const containerImageSettings = document.getElementById('container-image-settings');

    function updateHideModeUI(): void {
        const isText = typeTextRadio.checked;
        const isFile = typeFileRadio.checked;
        const isInv = typeInvisibleRadio.checked;

        containerImageInput.style.display = isInv ? 'none' : 'block';
        if (containerImageSettings) {
            containerImageSettings.style.display = isInv ? 'none' : 'block';
        }
        containerDensityInput.style.display = isInv ? 'none' : 'block';
        containerScatterInput.style.display = isInv ? 'none' : 'block';
        containerMethodInput.style.display = isInv ? 'none' : 'block';
        containerKdfInput.style.display = isInv ? 'none' : 'block';
        containerCipherInput.style.display = isInv ? 'none' : 'block';
        containerDeniableToggle.style.display = isInv ? 'none' : 'block';
        if (isInv) {
            containerDeniableFields.style.display = 'none';
        } else if (checkDeniable.checked) {
            containerDeniableFields.style.display = 'block';
        }

        containerCoverInput.style.display = isInv ? 'block' : 'none';
        containerTextInput.style.display = (isText || isInv) ? 'block' : 'none';
        containerFileInput.style.display = isFile ? 'block' : 'none';

        if (!isInv) {
            containerInvisibleOutput.style.display = 'none';
            containerQrPreview.style.display = 'none';
        }

        syncSequentialCompatibility();
        updateRiskAssessment();
    }

    typeTextRadio.addEventListener('change', updateHideModeUI);
    typeFileRadio.addEventListener('change', updateHideModeUI);
    typeInvisibleRadio.addEventListener('change', updateHideModeUI);

    density1lsbRadio.addEventListener('change', updateRiskAssessment);
    density2lsbRadio.addEventListener('change', updateRiskAssessment);

    scatterModeAdaptive.addEventListener('change', () => { syncSequentialCompatibility(); updateRiskAssessment(); });
    scatterModePrng.addEventListener('change', () => { syncSequentialCompatibility(); updateRiskAssessment(); });
    scatterModeSeq.addEventListener('change', () => { syncSequentialCompatibility(); updateRiskAssessment(); });

    invTypeVariation.addEventListener('change', () => {
        lblTextCover.textContent = "Taşıyıcı Metin veya Karakter";
        textCover.placeholder = "Örn: Merhaba veya tek bir karakter";
        if (textCover.value === "Selam, toplantı notlarını ekte bulabilirsin.") {
            textCover.value = "Merhaba";
        }
    });

    invTypeZerowidth.addEventListener('change', () => {
        lblTextCover.textContent = "Görünür Metin";
        textCover.placeholder = "Örn: Merhaba, nasılsın?";
        if (textCover.value === "Merhaba") {
            textCover.value = "Selam, toplantı notlarını ekte bulabilirsin.";
        }
    });

    checkDeniable.addEventListener('change', () => {
        containerDeniableFields.style.display = checkDeniable.checked ? 'block' : 'none';
        updateRiskAssessment();
    });

    passHide.addEventListener('input', () => {
        const res = evaluatePasswordStrength(passHide.value);
        if (!passHide.value) {
            passStrengthRow.style.display = 'none';
            return;
        }
        passStrengthRow.style.display = 'block';
        passStrengthFill.style.width = `${res.percent}%`;
        passStrengthFill.style.backgroundColor = res.color;
        passStrengthText.textContent = res.label;
    });

    const labelCarrierHide = getEl<HTMLElement>('label-carrier-hide');

    fileHideInput.addEventListener('change', async () => {
        const file = fileHideInput.files?.[0];
        if (!file) return;

        try {
            clearStatus();
            const safety = ImageEngine.checkCarrierSafety(file);
            if (safety.warning) {
                showStatus(`Uyarı: ${safety.warning}`, false);
            }

            currentCarrierImageData = await ImageEngine.loadImageData(file);
            setPreviewImage(previewHide, file);
            dropzoneHide.classList.add('has-file');
            labelCarrierHide.textContent = file.name;

            const totalChannels = currentCarrierImageData.width * currentCarrierImageData.height * 3;
            const cap1Kb = Math.floor(Math.max(0, (totalChannels - 512) / 8) / 1024);
            const cap2Kb = Math.floor(Math.max(0, ((totalChannels - 512) * 2) / 8) / 1024);
            carrierInfoBadge.textContent = `${currentCarrierImageData.width} × ${currentCarrierImageData.height} px · Kapasite: ~${cap1Kb} KB (1-LSB) / ~${cap2Kb} KB (2-LSB)`;
            carrierInfoBadge.style.display = 'flex';

            updateRiskAssessment();
        } catch (err: any) {
            currentCarrierImageData = null;
            carrierInfoBadge.style.display = 'none';
            dropzoneHide.classList.remove('has-file');
            showStatus(`Görsel yüklenemedi: ${err.message}`, false);
        }
    });

    setupDropzoneDragAndDrop(dropzoneHide, fileHideInput);
    setupDropzoneDragAndDrop(dropzoneSecretFile, fileSecretInput);

    textHide.addEventListener('input', scheduleRiskAssessment);
    textDecoy.addEventListener('input', scheduleRiskAssessment);

    fileSecretInput.addEventListener('change', () => {
        selectedSecretFile = fileSecretInput.files?.[0] || null;
        if (selectedSecretFile) {
            dropzoneSecretFile.classList.add('has-file');
            const sizeKb = Math.max(1, Math.round(selectedSecretFile.size / 1024));
            labelSecretFile.textContent = `${selectedSecretFile.name} (${sizeKb} KB)`;
        } else {
            dropzoneSecretFile.classList.remove('has-file');
            labelSecretFile.textContent = 'Dosya seçin veya sürükleyip bırakın';
        }
        updateRiskAssessment();
    });

    passHide.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            btnEncrypt.click();
        }
    });

    btnEncrypt.addEventListener('click', async () => {
        clearStatus();
        btnShare.style.display = 'none';
        generatedPngBlob = null;

        let plainTextBytes: Uint8Array | null = null;
        let mergedFileBytes: Uint8Array | null = null;
        let decoyBytes: Uint8Array | null = null;
        let rawBuffer: ArrayBuffer | null = null;
        let rawDecoy: ArrayBuffer | null = null;

        btnEncrypt.disabled = true;
        try {
            const pass = passHide.value;
            if (!pass || pass.trim().length === 0) {
                showStatus("Lütfen şifreleme parolası girin.", false);
                return;
            }

            // 1. Görünmez Metin Modu
            if (typeInvisibleRadio.checked) {
                const secret = textHide.value;
                if (!secret) {
                    showStatus("Lütfen gizlenecek metni girin.", false);
                    return;
                }

                updateProgress(25, "Metin şifreleniyor (600.000 PBKDF2 + AES-256-GCM)...");
                plainTextBytes = new TextEncoder().encode(secret);
                const plainBufCopy = plainTextBytes.buffer.slice(0);
                const encRes = await StegoWorkerClient.execute<{ encryptedBytes: ArrayBuffer }>(
                    'ENCRYPT_TEXT',
                    { plainBuffer: plainBufCopy, password: pass },
                    [plainBufCopy],
                    (pct, txt) => updateProgress(pct, txt)
                );
                const encryptedBytes = new Uint8Array(encRes.encryptedBytes);

                let finalInvisibleText: string;
                if (invTypeVariation.checked) {
                    updateProgress(70, "Varyasyon seçicilerine (VS1–VS16) kodlanıyor...");
                    const carrier = textCover.value || "Merhaba";
                    finalInvisibleText = VariationSelectorEngine.encode(encryptedBytes, carrier);
                } else {
                    updateProgress(70, "Sıfır genişlikli karakterlere kodlanıyor...");
                    const invisible = ZeroWidthEngine.encode(encryptedBytes);
                    const cover = textCover.value || "Selam, nasılsın?";
                    finalInvisibleText = `${cover} ${invisible}`;
                }
                encryptedBytes.fill(0);

                textInvisibleOutput.value = finalInvisibleText;
                const utf8Len = new TextEncoder().encode(finalInvisibleText).length;
                const qrOk = utf8Len <= QREngine.MAX_QR_BYTES;
                invisibleByteInfo.textContent = `Çıktı boyutu: ${utf8Len} UTF-8 bayt · ${qrOk ? 'QR kod ile paylaşılabilir (≤ 2300 B)' : 'QR sınırını (> 2300 B) aşıyor — metin olarak kopyalayın'}`;
                invisibleByteInfo.style.color = qrOk ? 'var(--md-primary)' : 'var(--md-warning)';

                containerInvisibleOutput.style.display = 'block';
                containerQrPreview.style.display = 'none';
                updateProgress(100, "Gizli metin oluşturuldu.");
                showStatus("Gizli metin hazır. Panoya kopyalayıp paylaşabilirsiniz.", true);
                return;
            }

            // 2. Görsel Steganografi Modu
            if (!currentCarrierImageData) {
                showStatus("Lütfen bir taşıyıcı görsel seçin.", false);
                return;
            }

            if (typeTextRadio.checked) {
                const text = textHide.value;
                if (!text) {
                    showStatus("Lütfen gizlenecek metni girin.", false);
                    return;
                }
                plainTextBytes = new TextEncoder().encode(text);
                updateProgress(10, "Veri sıkıştırılıyor (Deflate)...");
                const compressed = await CompressionEngine.compress(plainTextBytes);
                rawBuffer = compressed.buffer as ArrayBuffer;
            } else {
                if (!selectedSecretFile) {
                    showStatus("Lütfen gizlenecek bir dosya seçin.", false);
                    return;
                }
                const fileBuf = await selectedSecretFile.arrayBuffer();
                const metaHeader = new TextEncoder().encode(JSON.stringify({ n: selectedSecretFile.name, s: selectedSecretFile.size }) + '\n');
                mergedFileBytes = new Uint8Array(metaHeader.length + fileBuf.byteLength);
                mergedFileBytes.set(metaHeader, 0);
                mergedFileBytes.set(new Uint8Array(fileBuf), metaHeader.length);

                updateProgress(10, "Dosya sıkıştırılıyor (Deflate)...");
                const compressed = await CompressionEngine.compress(mergedFileBytes);
                rawBuffer = compressed.buffer as ArrayBuffer;
            }

            const lsbMode: LsbMode = density1lsbRadio.checked ? 1 : 2;
            const method: EmbedMethod = methodMatching.checked ? 'matching' : 'replacement';
            const distribution: DistributionMode = scatterModeAdaptive.checked
                ? 'adaptive'
                : scatterModePrng.checked
                ? 'scattered'
                : 'sequential';
            const kdfType = kdfArgon2idRadio.checked ? 'argon2id' : 'pbkdf2';
            const cipherAlgorithm: CipherAlgorithm = cipherChaChaRadio.checked ? 'chacha20-poly1305' : 'aes-256-gcm';

            let passDecoyStr: string | null = null;
            const isDeniable = checkDeniable.checked;

            if (isDeniable) {
                passDecoyStr = passDecoy.value;
                if (!passDecoyStr || passDecoyStr.trim().length === 0 || !textDecoy.value.trim()) {
                    showStatus("Lütfen kılıf katman mesajı ve parolasını doldurun.", false);
                    return;
                }
                if (passDecoyStr === pass) {
                    showStatus("Kılıf parola ile ana parola aynı olamaz.", false);
                    return;
                }
                decoyBytes = new TextEncoder().encode(textDecoy.value);
                const decoyComp = await CompressionEngine.compress(decoyBytes);
                rawDecoy = decoyComp.buffer as ArrayBuffer;
            }

            const pixelBufferCopy = currentCarrierImageData.data.buffer.slice(0);
            const transferables: Transferable[] = [pixelBufferCopy, rawBuffer];
            if (rawDecoy) transferables.push(rawDecoy);

            const workerResult = await StegoWorkerClient.execute<{ pngBytes: ArrayBuffer }>(
                'ENCRYPT_V3',
                {
                    pixelBuffer: pixelBufferCopy,
                    width: currentCarrierImageData.width,
                    height: currentCarrierImageData.height,
                    rawBuffer,
                    pass,
                    lsbMode,
                    method,
                    distribution,
                    kdfType,
                    cipherAlgorithm,
                    isDeniable,
                    rawDecoy,
                    passDecoy: passDecoyStr
                },
                transferables,
                (pct, txt) => updateProgress(pct, txt)
            );

            generatedPngBlob = new Blob([workerResult.pngBytes], { type: 'image/png' });
            btnShare.style.display = 'inline-flex';
            const modeText = distribution === 'adaptive'
                ? ' (İçerik Duyarlı Doku)'
                : distribution === 'sequential'
                ? ' (Format v1 Sıralı)'
                : '';
            showStatus(`Şifreleme ve gömme tamamlandı${modeText}. PNG dosyasını indirebilirsiniz.`, true);
        } catch (err: any) {
            showStatus(`Şifreleme hatası: ${err.message}`, false);
        } finally {
            btnEncrypt.disabled = false;
            if (plainTextBytes) plainTextBytes.fill(0);
            if (mergedFileBytes) mergedFileBytes.fill(0);
            if (decoyBytes) decoyBytes.fill(0);
            if (rawBuffer && rawBuffer.byteLength > 0) new Uint8Array(rawBuffer).fill(0);
            if (rawDecoy && rawDecoy.byteLength > 0) new Uint8Array(rawDecoy).fill(0);
        }
    });

    let invisibleClipboardTimer: ReturnType<typeof setTimeout> | null = null;

    function cancelInvisibleClipboardTimer(): void {
        if (invisibleClipboardTimer) {
            clearTimeout(invisibleClipboardTimer);
            invisibleClipboardTimer = null;
        }
    }

    function resetHideSensitiveState(): void {
        cancelInvisibleClipboardTimer();
        if (riskDebounceTimer) {
            clearTimeout(riskDebounceTimer);
            riskDebounceTimer = null;
        }
        riskRequestNonce++;

        resetPasswordField(passHide);
        resetPasswordField(passDecoy);
        passStrengthRow.style.display = 'none';
        passStrengthFill.style.width = '0%';
        passStrengthText.textContent = '';

        textHide.value = '';
        textDecoy.value = '';

        if (currentCarrierImageData) {
            currentCarrierImageData.data.fill(0);
            currentCarrierImageData = null;
        }
        fileHideInput.value = '';
        clearPreviewImage(previewHide);
        dropzoneHide.classList.remove('has-file');
        labelCarrierHide.textContent = 'Görsel seçin veya sürükleyip bırakın';
        carrierInfoBadge.style.display = 'none';
        carrierInfoBadge.textContent = '';

        selectedSecretFile = null;
        fileSecretInput.value = '';
        dropzoneSecretFile.classList.remove('has-file');
        labelSecretFile.textContent = 'Dosya seçin veya sürükleyip bırakın';

        generatedPngBlob = null;
        btnShare.style.display = 'none';
        containerRiskIndicator.style.display = 'none';

        textInvisibleOutput.value = '';
        invisibleByteInfo.textContent = '';
        containerInvisibleOutput.style.display = 'none';
        containerQrPreview.style.display = 'none';
        const qrCtx = canvasQr.getContext('2d');
        if (qrCtx) {
            qrCtx.clearRect(0, 0, canvasQr.width, canvasQr.height);
        }
    }

    btnShare.addEventListener('click', () => {
        if (!generatedPngBlob) return;
        const url = URL.createObjectURL(generatedPngBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `stegocrypt_v3_${Date.now()}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        resetHideSensitiveState();
        showStatus("Şifreli PNG indirildi; parola ve dosyalar güvenlik için temizlendi.", true);
    });

    btnCopyInvisible.addEventListener('click', async () => {
        if (!textInvisibleOutput.value) return;
        const ok = await safeWriteClipboard(textInvisibleOutput.value);
        if (ok) {
            resetPasswordField(passHide);
            passStrengthRow.style.display = 'none';
            passStrengthFill.style.width = '0%';
            passStrengthText.textContent = '';
            textHide.value = '';
            cancelInvisibleClipboardTimer();
            invisibleClipboardTimer = setTimeout(() => {
                if (document.hasFocus()) {
                    void safeWriteClipboard('');
                }
                resetHideSensitiveState();
                invisibleClipboardTimer = null;
            }, 30000);
            showStatus("Görünmez metin panoya kopyalandı; parola ve kaynak metin temizlendi (pano ve çıktı 30 sn içinde temizlenecektir).", true);
        } else {
            showStatus("Panoya kopyalama izni reddedildi.", false);
        }
    });

    btnShowQr.addEventListener('click', () => {
        const text = textInvisibleOutput.value;
        if (!text) {
            showStatus("Önce görünmez metin oluşturulmalıdır.", false);
            return;
        }
        try {
            QREngine.renderToCanvas(canvasQr, text, { level: 'M' });
            containerQrPreview.style.display = 'block';
            showStatus("QR kod başarıyla üretildi!", true);
        } catch (err: any) {
            showStatus(err?.message || "QR kod üretilemedi.", false);
        }
    });

    btnCloseQr.addEventListener('click', () => {
        containerQrPreview.style.display = 'none';
    });

    btnDownloadQr.addEventListener('click', () => {
        try {
            const dataUrl = canvasQr.toDataURL('image/png');
            const a = document.createElement('a');
            a.href = dataUrl;
            a.download = `stegocrypt_qr_${Date.now()}.png`;
            a.click();
            resetHideSensitiveState();
            showStatus("QR kod görseli indirildi; parola ve metin güvenlik için temizlendi.", true);
        } catch {
            showStatus("QR kod indirilemedi.", false);
        }
    });
}
