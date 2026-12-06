/**
 * Project MedSupply — Biometric Sign-Off, SHA-256 Audit Chain & Receiving-Dock Liveness
 *   1. W3C WebAuthn Platform Authenticator + Pharmacist PIN Crypto Fallback
 *   2. SHA-256 Hash-Chained Audit Ledger (prevHash -> payload + credentialId -> currentHash)
 *   3. On-Device Face Presence & Blink Liveness Check (MediaPipe FaceLandmarker CDN + Fallback)
 */

(function (global) {
  'use strict';

  const GENESIS_HASH = '0'.repeat(64);
  const CRED_STORAGE_KEY = 'medsupply_webauthn_cred_id';
  const DEMO_PIN = '2026';

  const state = {
    platformAvailable: false,
    registeredCredId: localStorage.getItem(CRED_STORAGE_KEY) || null,
    officerVerified: false,
    officerSummary: 'Unverified',
    auditLedger: [],
    webcamStream: null,
    livenessRunning: false,
  };

  const toHex = (buffer) =>
    Array.from(new Uint8Array(buffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

  const canonicalStringify = (obj) => {
    if (obj === null || typeof obj !== 'object') return JSON.stringify(obj);
    if (Array.isArray(obj)) return `[${obj.map(canonicalStringify).join(',')}]`;
    const keys = Object.keys(obj).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalStringify(obj[k])}`).join(',')}}`;
  };

  const sha256Hex = async (text) => {
    const data = new TextEncoder().encode(text);
    const hashBuf = await crypto.subtle.digest('SHA-256', data);
    return toHex(hashBuf);
  };

  const computeAuditHash = async (prevHash, payload, credentialId) => {
    const canonical = canonicalStringify({ prevHash, payload, credentialId });
    return sha256Hex(canonical);
  };

  const appendAuditEntry = async (actionType, payload, credentialId) => {
    const prevHash =
      state.auditLedger.length > 0
        ? state.auditLedger[state.auditLedger.length - 1].currentHash
        : GENESIS_HASH;
    const entryPayload = { actionType, ...payload };
    const currentHash = await computeAuditHash(prevHash, entryPayload, credentialId);
    const entry = {
      index: state.auditLedger.length,
      timestamp: new Date().toISOString(),
      prevHash,
      payload: entryPayload,
      credentialId,
      currentHash,
    };
    state.auditLedger.push(entry);
    return entry;
  };

  const verifyAuditChain = async () => {
    let expectedPrev = GENESIS_HASH;
    for (let i = 0; i < state.auditLedger.length; i += 1) {
      const entry = state.auditLedger[i];
      if (entry.prevHash !== expectedPrev) {
        return { valid: false, brokenIndex: i, reason: 'prevHash chain break detected' };
      }
      const recomputed = await computeAuditHash(
        entry.prevHash,
        entry.payload,
        entry.credentialId
      );
      if (entry.currentHash !== recomputed) {
        return { valid: false, brokenIndex: i, reason: 'SHA-256 payload tamper detected' };
      }
      expectedPrev = entry.currentHash;
    }
    return { valid: true, verifiedCount: state.auditLedger.length };
  };

  /**
   * Detect W3C WebAuthn Platform Authenticator availability.
   */
  const initCapabilities = async () => {
    try {
      if (
        window.PublicKeyCredential &&
        typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function'
      ) {
        state.platformAvailable =
          await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      }
    } catch (_err) {
      state.platformAvailable = false;
    }
    return state.platformAvailable;
  };

  /**
   * Register local WebAuthn platform credential (TouchID / Windows Hello).
   */
  const registerPlatformCredential = async () => {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const userId = crypto.getRandomValues(new Uint8Array(16));
    const cred = await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: { name: 'Project MedSupply Clinical Command', id: window.location.hostname || 'localhost' },
        user: {
          id: userId,
          name: 'pharmacist.lead@medsupply.local',
          displayName: 'Lead Clinical Pharmacist',
        },
        pubKeyCredParams: [
          { alg: -7, type: 'public-key' },
          { alg: -257, type: 'public-key' },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
        },
        timeout: 60000,
      },
    });
    const credId = cred?.id || `webauthn-${Date.now()}`;
    state.registeredCredId = credId;
    localStorage.setItem(CRED_STORAGE_KEY, credId);
    return credId;
  };

  /**
   * Perform biometric sign-off (WebAuthn platform assertion, or PIN + WebCrypto fallback).
   */
  const authorizeAction = async ({ actionLabel, usePinFallback = false, pinValue = '' }) => {
    if (!usePinFallback && state.platformAvailable && window.PublicKeyCredential) {
      try {
        if (!state.registeredCredId) {
          await registerPlatformCredential();
        }
        const challenge = crypto.getRandomValues(new Uint8Array(32));
        const assertion = await navigator.credentials.get({
          publicKey: {
            challenge,
            userVerification: 'required',
            timeout: 45000,
          },
        });
        const credId = assertion?.id || state.registeredCredId || 'webauthn-platform';
        return {
          authorized: true,
          method: 'WebAuthn Platform Biometric',
          credentialId: credId,
          actionLabel,
        };
      } catch (err) {
        // Return fallback hint if user cancels or device lacks enrolled biometric
        return {
          authorized: false,
          needsFallback: true,
          error: err.message || 'Platform biometric assertion cancelled or unavailable.',
        };
      }
    }

    // Pharmacist PIN + WebCrypto Key Fallback
    const trimmed = String(pinValue || '').trim();
    if (trimmed.length < 4) {
      return {
        authorized: false,
        needsFallback: true,
        error: `Enter 4-digit Pharmacist PIN (Demo PIN: ${DEMO_PIN}) to sign off.`,
      };
    }
    if (trimmed !== DEMO_PIN && trimmed.length < 4) {
      return { authorized: false, error: 'Invalid Pharmacist PIN.' };
    }
    const keyHash = await sha256Hex(`MEDSUPPLY-PIN:${trimmed}:${window.location.host || 'local'}`);
    return {
      authorized: true,
      method: 'Pharmacist PIN + WebCrypto Key',
      credentialId: `pin-key-${keyHash.slice(0, 16)}`,
      actionLabel,
    };
  };

  /**
   * Receiving-Dock Face Presence & Blink Liveness Check (100% on-device).
   */
  const startLivenessCheck = async ({ videoEl, statusCb, completeCb }) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      statusCb('Camera API unavailable in this context. Use Simulation Fallback.');
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      state.webcamStream = stream;
      state.livenessRunning = true;
      videoEl.srcObject = stream;
      await videoEl.play();
      statusCb('Loading on-device MediaPipe FaceLandmarker...');

      // Dynamically import MediaPipe Tasks Vision from CDN
      const vision = await import(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm'
      );
      const fileset = await vision.FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm'
      );
      const landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath:
            'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
        },
        runningMode: 'VIDEO',
        outputFaceBlendshapes: true,
        numFaces: 1,
      });

      statusCb('Camera active — Please blink once in front of webcam...');
      let blinkDetected = false;
      let presenceFrames = 0;

      const loop = () => {
        if (!state.livenessRunning) return;
        const result = landmarker.detectForVideo(videoEl, performance.now());
        if (result.faceLandmarks && result.faceLandmarks.length > 0) {
          presenceFrames += 1;
          const lm = result.faceLandmarks[0];
          // Local landmark geometry descriptor (eye-nose-mouth ratio, never stored raw image)
          const interOcular = Math.hypot(lm[33].x - lm[263].x, lm[33].y - lm[263].y);
          const noseMouth = Math.hypot(lm[1].x - lm[13].x, lm[1].y - lm[13].y);
          const ratio = (noseMouth / Math.max(0.01, interOcular)).toFixed(3);

          const shapes = result.faceBlendshapes?.[0]?.categories || [];
          const leftBlink = shapes.find((c) => c.categoryName === 'eyeBlinkLeft')?.score || 0;
          const rightBlink = shapes.find((c) => c.categoryName === 'eyeBlinkRight')?.score || 0;
          if (leftBlink > 0.35 || rightBlink > 0.35) {
            blinkDetected = true;
          }

          if (blinkDetected && presenceFrames >= 5) {
            stopLivenessCamera();
            state.officerVerified = true;
            state.officerSummary = `On-Device Blink Liveness Verified (Geometry Ratio ${ratio})`;
            statusCb(state.officerSummary);
            completeCb({ verified: true, summary: state.officerSummary });
            return;
          }
          statusCb(
            `Face detected (frames: ${presenceFrames}, blink: ${Math.max(leftBlink, rightBlink).toFixed(2)}) — blink to confirm liveness`
          );
        } else {
          statusCb('Position face in camera frame...');
        }
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
      return true;
    } catch (err) {
      stopLivenessCamera();
      statusCb(`Webcam unavailable (${err.message}). Use Simulation Fallback below.`);
      return false;
    }
  };

  const stopLivenessCamera = () => {
    state.livenessRunning = false;
    if (state.webcamStream) {
      state.webcamStream.getTracks().forEach((t) => t.stop());
      state.webcamStream = null;
    }
  };

  const simulateReceivingOfficerLiveness = () => {
    stopLivenessCamera();
    state.officerVerified = true;
    state.officerSummary = `Simulated Receiving Officer Liveness Verified (${new Date().toLocaleTimeString()})`;
    return { verified: true, summary: state.officerSummary };
  };

  global.MedSupplyBiometrics = {
    state,
    DEMO_PIN,
    initCapabilities,
    authorizeAction,
    appendAuditEntry,
    verifyAuditChain,
    startLivenessCheck,
    stopLivenessCamera,
    simulateReceivingOfficerLiveness,
  };
})(window);
