/**
 * Project MedSupply — GS1 DataMatrix / QR Parser & Camera Scanner
 * Features:
 *   - Native BarcodeDetector API + dynamic CDN html5-qrcode fallback
 *   - AI (01) GTIN-14 with Modulo-10 check-digit verification
 *   - AI (17) YYMMDD Expiry (DD=00 resolves to end-of-month; rejects invalid dates like 260230)
 *   - AI (10) Batch/Lot & AI (21) Serial
 *   - Supports parenthesized, ASCII 29 (\x1D) FNC1, and missing-FNC1 concatenated strings
 */

(function (global) {
  'use strict';

  const SAMPLE_PRESETS = [
    {
      id: 'valid-insulin-a',
      label: 'Valid Insulin Batch (Fac A)',
      raw: '(01)08901234567890(17)270311(10)A-INS-01(21)SN90421',
    },
    {
      id: 'near-expiry-b1',
      label: 'Near-Expiry Batch B1 (FNC1 \\x1D)',
      raw: '01089012345678901726122410B-INS-B1\x1D21SN11048',
    },
    {
      id: 'recalled-lot',
      label: 'Recalled Lot (D-HEP-01)',
      raw: '(01)08909876543210(17)261222(10)D-HEP-01(21)SN77310',
    },
    {
      id: 'malformed-bad-date',
      label: 'Malformed Checksum & Invalid Date (260230)',
      raw: '01089012345678991726023010BAD-LOT-99',
    },
  ];

  const verifyGtin14Mod10 = (gtin14) => {
    if (!/^\d{14}$/.test(gtin14)) return false;
    const digits = gtin14.split('').map(Number);
    let total = 0;
    for (let i = 0; i < 13; i += 1) {
      total += digits[i] * (i % 2 === 0 ? 3 : 1);
    }
    const expected = (10 - (total % 10)) % 10;
    return expected === digits[13];
  };

  const parseGs1Expiry = (yymmdd) => {
    if (!/^\d{6}$/.test(yymmdd)) {
      return { valid: false, error: 'Expiry must be 6 digits YYMMDD' };
    }
    const yy = Number(yymmdd.slice(0, 2));
    const mm = Number(yymmdd.slice(2, 4));
    const dd = Number(yymmdd.slice(4, 6));
    const year = 2000 + yy;

    if (mm < 1 || mm > 12) {
      return { valid: false, error: `Invalid month "${yymmdd.slice(2, 4)}" in AI (17)` };
    }

    if (dd === 0) {
      // End of month
      const lastDay = new Date(Date.UTC(year, mm, 0));
      return {
        valid: true,
        isoDate: lastDay.toISOString().slice(0, 10),
        endOfMonth: true,
      };
    }

    const dt = new Date(Date.UTC(year, mm - 1, dd));
    if (
      dt.getUTCFullYear() !== year ||
      dt.getUTCMonth() !== mm - 1 ||
      dt.getUTCDate() !== dd
    ) {
      return {
        valid: false,
        error: `Invalid calendar date "${yymmdd}" (e.g. Feb 30 does not exist)`,
      };
    }

    return {
      valid: true,
      isoDate: dt.toISOString().slice(0, 10),
      endOfMonth: false,
    };
  };

  /**
   * Parse GS1 barcode string (parenthesized, \x1D FNC1, or missing-FNC1 messy string).
   */
  const parseGs1String = (rawInput) => {
    const raw = String(rawInput || '').trim();
    if (!raw) {
      return { valid: false, errors: ['Empty barcode payload'], ais: {} };
    }

    const ais = {};
    const errors = [];

    if (raw.includes('(') && raw.includes(')')) {
      // Parenthesized human-readable GS1 format
      const regex = /\((\d{2,4})\)([^()]+)/g;
      let match;
      while ((match = regex.exec(raw)) !== null) {
        ais[match[1]] = match[2].replace(/\x1D/g, '').trim();
      }
    } else {
      // Raw GS1 stream with optional \x1D FNC1 or missing FNC1
      let pos = 0;
      const clean = raw.replace(/^\]d2/i, ''); // Strip optional AIM symbology prefix
      while (pos < clean.length) {
        if (clean[pos] === '\x1D') {
          pos += 1;
          continue;
        }
        const ai2 = clean.slice(pos, pos + 2);
        if (ai2 === '01' && pos + 16 <= clean.length) {
          ais['01'] = clean.slice(pos + 2, pos + 16);
          pos += 16;
        } else if (ai2 === '17' && pos + 8 <= clean.length) {
          ais['17'] = clean.slice(pos + 2, pos + 8);
          pos += 8;
        } else if (ai2 === '10' || ai2 === '21') {
          pos += 2;
          const fncIdx = clean.indexOf('\x1D', pos);
          if (fncIdx !== -1) {
            ais[ai2] = clean.slice(pos, fncIdx);
            pos = fncIdx + 1;
          } else {
            // Missing FNC1 fallback: check if known AI (17) or (21) appears only if not at end
            const rest = clean.slice(pos);
            if (ai2 === '10' && rest.includes('21') && /21[A-Za-z0-9]{4,}$/.test(rest) && !ais['21']) {
              const splitIdx = rest.search(/21[A-Za-z0-9]{4,}$/);
              ais['10'] = rest.slice(0, splitIdx);
              ais['21'] = rest.slice(splitIdx + 2);
            } else {
              ais[ai2] = rest;
            }
            break;
          }
        } else {
          errors.push(`Unrecognized GS1 AI segment near "${clean.slice(pos, pos + 6)}"`);
          break;
        }
      }
    }

    let gtinValid = null;
    if (ais['01']) {
      gtinValid = verifyGtin14Mod10(ais['01']);
      if (!gtinValid) {
        errors.push(`GTIN-14 "${ais['01']}" failed Modulo-10 check digit verification.`);
      }
    } else {
      errors.push('Missing mandatory AI (01) GTIN-14.');
    }

    let expiryResult = null;
    if (ais['17']) {
      expiryResult = parseGs1Expiry(ais['17']);
      if (!expiryResult.valid) {
        errors.push(expiryResult.error);
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      ais,
      gtin14: ais['01'] || null,
      gtinValid,
      expiryRaw: ais['17'] || null,
      expiryIso: expiryResult?.valid ? expiryResult.isoDate : null,
      expiryEndOfMonth: Boolean(expiryResult?.endOfMonth),
      batchLot: ais['10'] || null,
      serial: ais['21'] || null,
    };
  };

  let activeScannerStream = null;
  let html5QrInstance = null;

  const stopCameraScanner = async () => {
    if (activeScannerStream) {
      activeScannerStream.getTracks().forEach((t) => t.stop());
      activeScannerStream = null;
    }
    if (html5QrInstance) {
      try {
        await html5QrInstance.stop();
      } catch (_err) {
        // Ignore stop error if already stopped
      }
      html5QrInstance = null;
    }
  };

  /**
   * Start live BarcodeDetector camera scan, or fall back to dynamic CDN html5-qrcode.
   */
  const startCameraScanner = async ({ videoEl, qrMountId, onDetect, onStatus }) => {
    await stopCameraScanner();

    if ('BarcodeDetector' in global) {
      try {
        const detector = new global.BarcodeDetector({
          formats: ['data_matrix', 'qr_code', 'code_128'],
        });
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        activeScannerStream = stream;
        videoEl.classList.remove('hidden');
        videoEl.srcObject = stream;
        await videoEl.play();
        onStatus('Native BarcodeDetector active — aim DataMatrix / QR at camera.');

        const tick = async () => {
          if (!activeScannerStream) return;
          try {
            const codes = await detector.detect(videoEl);
            if (codes.length > 0 && codes[0].rawValue) {
              await stopCameraScanner();
              onDetect(codes[0].rawValue);
              return;
            }
          } catch (_err) {
            // Continue polling
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        return true;
      } catch (err) {
        onStatus(`Native BarcodeDetector error: ${err.message}`);
      }
    }

    // Fallback to html5-qrcode CDN for Firefox / Safari
    try {
      onStatus('Loading html5-qrcode fallback scanner from CDN...');
      if (!global.Html5Qrcode) {
        await new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = 'https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js';
          s.onload = resolve;
          s.onerror = () => reject(new Error('Failed to load html5-qrcode CDN'));
          document.head.appendChild(s);
        });
      }
      videoEl.classList.add('hidden');
      html5QrInstance = new global.Html5Qrcode(qrMountId);
      await html5QrInstance.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: 220 },
        (decodedText) => {
          stopCameraScanner();
          onDetect(decodedText);
        }
      );
      onStatus('html5-qrcode fallback active — scan GS1 DataMatrix / QR.');
      return true;
    } catch (err) {
      onStatus(`Camera unavailable (${err.message}). Use Sample GS1 Presets below.`);
      return false;
    }
  };

  global.MedSupplyGS1 = {
    SAMPLE_PRESETS,
    verifyGtin14Mod10,
    parseGs1Expiry,
    parseGs1String,
    startCameraScanner,
    stopCameraScanner,
  };
})(window);
