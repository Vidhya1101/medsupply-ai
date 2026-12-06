/**
 * Project MedSupply v2.0 — Application Controller & State Orchestrator
 */

(function (global) {
  'use strict';

  const VIEW_META = {
    dashboard: {
      title: 'Command Dashboard',
      subtitle: 'ABC-VED clinical intelligence, constrained FEFO batch rescue & GHSC-PSM telemetry',
    },
    inventory: {
      title: 'Inventory, Expiry & Batch Recall Shield',
      subtitle: 'Live batch countdowns, ABC-VED CSL tiers, and instant lot quarantine',
    },
    redistribution: {
      title: 'FEFO Redistribution, Liveness & Audit Chain',
      subtitle: 'Constrained batch rescue, on-device blink liveness, and SHA-256 audit ledger',
    },
    procurement: {
      title: 'Procurement, ABC-VED & EOQ Planner',
      subtitle: 'Heizer-Render combined variability SS/ROP, Croston-SBA/TSB, and EOQ ordering',
    },
    coldchain: {
      title: 'Cold-Chain Telemetry, CCE GAPS & WHO ATC',
      subtitle: '72-hour 2–8°C fridge monitoring, thermal excursion quarantine, and ATC Level-4 substitutions',
    },
    simulator: {
      title: 'Simulator, GS1 Scanner, CSV & Offline PWA',
      subtitle: 'Outbreak stress tests, GS1 DataMatrix AI validation, and IndexedDB offline sync',
    },
  };

  const state = {
    activeView: 'dashboard',
    selectedChartMedicine: 'MED-01',
    forecastMode: 'sba',
    originalDemoBatches: [],
    currentBatches: [],
    facilitiesMeta: [],
    routesMeta: [],
    telemetryData: null,
    approvedTransfers: [],
    breachedFacilities: [],
    recalledBatches: [],
    simConfig: { globalMultiplier: 1.0, respMultiplier: 1.0, emergMultiplier: 1.0, leadTimeDelay: 0 },
    invFilters: { search: '', facility: 'ALL', status: 'ALL', expiry: 'ALL', coldChainOnly: false },
    transferFilter: 'ALL',
    poOnlyNeeded: true,
    intelligence: null,
    baselineIntelligence: null,
    activePoModalPayload: null,
    pendingBioCallback: null,
    lastVoiceAnswer: '',
  };

  const showToast = (msg, tone = 'info') => {
    const container = document.getElementById('toastContainer');
    const borderCls =
      tone === 'success'
        ? 'border-emerald-500/50 text-emerald-200'
        : tone === 'error'
        ? 'border-red-500/50 text-red-200'
        : 'border-blue-500/50 text-blue-200';
    const toast = document.createElement('div');
    toast.className = `toast-enter cmd-panel px-4 py-3 text-xs shadow-2xl border ${borderCls} flex items-center gap-2`;
    toast.innerHTML = `<span class="w-2 h-2 rounded-full ${
      tone === 'success' ? 'bg-emerald-400' : tone === 'error' ? 'bg-red-400' : 'bg-blue-400'
    }"></span><span>${msg}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      setTimeout(() => toast.remove(), 250);
    }, 3600);
  };

  const downloadFile = (filename, content, mimeType) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const applyI18nLabels = () => {
    const v = global.MedSupplyVoiceI18n;
    if (!v) return;
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = v.t(el.dataset.i18n);
    });
    document.getElementById('voiceTextInput').placeholder = v.t('voice_placeholder');
    document.getElementById('detectedLangBadge').textContent = v.getLanguage();
    document.querySelectorAll('.lang-pill').forEach((btn) => {
      const active = btn.dataset.lang === v.getLanguage();
      btn.className = `lang-pill px-2 py-1 rounded ${
        active ? 'bg-blue-600 text-white font-semibold' : 'text-gray-400 hover:text-white'
      }`;
    });
  };

  const renderOfflineQueueUi = () => {
    const off = global.MedSupplyOffline;
    document.getElementById('sidebarOfflineCount').textContent = off.state.queue.length;
    document
      .getElementById('offlineBannerPill')
      .classList.toggle('hidden', !off.isOfflineEffective());
    document.getElementById('toggleOfflineSimBtn').textContent = off.state.simulateOffline
      ? 'Go Back Online'
      : 'Simulate Offline Mode';

    const listEl = document.getElementById('offlineQueueList');
    if (off.state.queue.length === 0) {
      listEl.innerHTML = `<div class="text-gray-500 py-2">Offline queue is empty.</div>`;
    } else {
      listEl.innerHTML = off.state.queue
        .map(
          (q) => `<div class="p-2 rounded bg-[#050507] border border-[#1e2028] flex justify-between">
            <span class="text-amber-300 font-medium">${q.facilityId}: ${q.note}</span>
            <span class="font-mono-num text-gray-500">${new Date(q.timestamp).toLocaleTimeString()}</span>
          </div>`
        )
        .join('');
    }
  };

  const recomputeAndRender = () => {
    const Engine = global.MedSupplyEngine;
    const simBatches = Engine.applySimulation(state.currentBatches, state.simConfig);
    const baseOpts = {
      approvedTransfers: state.approvedTransfers,
      breachedFacilities: state.breachedFacilities,
      recalledBatches: state.recalledBatches,
      forecastMode: state.forecastMode,
      facilitiesMeta: state.facilitiesMeta,
      routesMeta: state.routesMeta,
      telemetryData: state.telemetryData,
    };

    state.intelligence = Engine.analyzeInventory(simBatches, baseOpts);
    state.baselineIntelligence = Engine.analyzeInventory(state.currentBatches, baseOpts);

    const k = state.intelligence.kpis;
    document.getElementById('navExpiryBadge').textContent = k.expiring_batches_30d;
    document.getElementById('navTransferBadge').textContent = k.recommended_transfers_count;
    document.getElementById('navPoBadge').textContent = k.procurement_items_needed;
    document.getElementById('navAtcBadge').textContent = k.atc_substitutions_count;
    document.getElementById('sidebarAuditCount').textContent =
      global.MedSupplyBiometrics.state.auditLedger.length;

    const isSim =
      state.simConfig.globalMultiplier !== 1.0 ||
      state.simConfig.respMultiplier !== 1.0 ||
      state.simConfig.emergMultiplier !== 1.0 ||
      state.simConfig.leadTimeDelay !== 0;
    document.getElementById('simulationActivePill').classList.toggle('hidden', !isSim);

    const offlineFac = document.getElementById('offlineFacSelect');
    if (offlineFac && offlineFac.options.length === 0) {
      offlineFac.innerHTML = state.intelligence.facilities
        .map((f) => `<option value="${f.facility_id}">${f.short_name}</option>`)
        .join('');
    }

    const Views = global.MedSupplyViews;
    Views.renderDashboard(state.intelligence, state);
    Views.renderInventory(state.intelligence, state);
    Views.renderRedistribution(state.intelligence, state);
    Views.renderProcurement(state.intelligence, state);
    Views.renderColdChainAndAtc(state.intelligence);
    Views.renderSimulatorImpact(state.intelligence, state.baselineIntelligence, state.simConfig);
    renderOfflineQueueUi();
  };

  const switchView = (viewName) => {
    if (!VIEW_META[viewName]) return;
    state.activeView = viewName;
    document.querySelectorAll('.view-section').forEach((s) => {
      s.classList.toggle('hidden', s.id !== `view-${viewName}`);
    });
    document.querySelectorAll('.nav-item').forEach((b) => {
      b.classList.toggle('active', b.dataset.view === viewName);
    });
    document.getElementById('viewTitle').textContent = VIEW_META[viewName].title;
    document.getElementById('viewSubtitle').textContent = VIEW_META[viewName].subtitle;
    if (window.innerWidth < 1024) document.getElementById('sidebar').classList.add('hidden');
  };

  /**
   * Request WebAuthn / Pharmacist PIN biometric sign-off before sensitive actions.
   */
  const requestBiometricAuthorization = (actionLabel, onAuthorized) => {
    state.pendingBioCallback = { actionLabel, onAuthorized };
    document.getElementById('bioActionLabel').textContent = actionLabel;
    document.getElementById('bioStatusMsg').textContent = global.MedSupplyBiometrics.state
      .platformAvailable
      ? 'Platform biometric authenticator detected. Verify via fingerprint/Windows Hello or use PIN fallback.'
      : 'No platform biometric hardware detected in this browser context. Use Pharmacist PIN (2026) + WebCrypto Key fallback.';
    document.getElementById('biometricModal').classList.remove('hidden');
  };

  const executeAuthorizedTransfer = async (rec, authResult) => {
    const { updatedBatches, transferRecord } = global.MedSupplyEngine.executeTransfer(
      state.currentBatches,
      rec
    );
    state.currentBatches = updatedBatches;
    state.approvedTransfers.push(transferRecord);

    await global.MedSupplyBiometrics.appendAuditEntry(
      'FEFO_TRANSFER',
      {
        summary: `${rec.transfer_qty}u ${rec.medicine_name} (${rec.donor_batch_id}) ${rec.from_short_name}->${rec.to_short_name}`,
        recommendationId: rec.recommendation_id,
        authMethod: authResult.method,
      },
      authResult.credentialId
    );

    if (global.MedSupplyOffline.isOfflineEffective()) {
      await global.MedSupplyOffline.enqueueOfflineAction({
        facilityId: rec.to_facility_id,
        note: `Offline FEFO Transfer ${rec.transfer_qty}u ${rec.medicine_name}`,
      });
    }

    recomputeAndRender();
    showToast(
      `Signed (${authResult.method}): ${rec.transfer_qty}u ${rec.medicine_name} -> ${rec.to_short_name} (${rec.receiver_days_before}d -> ${rec.receiver_days_after}d)`,
      'success'
    );
  };

  const handleApproveTransfer = (recId) => {
    const rec = (state.intelligence?.redistribution_recommendations || []).find(
      (r) => r.recommendation_id === recId
    );
    if (!rec) return;

    if (rec.requires_biometric_auth) {
      requestBiometricAuthorization(
        `Authorize ${rec.abc_ved_category}${rec.cold_chain_required ? ' Cold-Chain' : ''} Transfer: ${rec.transfer_qty}u ${rec.medicine_name}`,
        (authResult) => executeAuthorizedTransfer(rec, authResult)
      );
    } else {
      executeAuthorizedTransfer(rec, {
        method: 'Standard Operator Sign-Off',
        credentialId: 'op-standard',
      });
    }
  };

  const handleRecallLot = (lotId) => {
    const clean = String(lotId || '').trim();
    if (!clean) {
      showToast('Enter a valid Batch / Lot ID to recall.', 'error');
      return;
    }
    if (state.recalledBatches.includes(clean)) {
      showToast(`Batch ${clean} is already frozen by Recall Shield.`, 'info');
      return;
    }
    requestBiometricAuthorization(`Freeze Recalled Batch Lot ${clean} across all facilities`, async (auth) => {
      state.recalledBatches.push(clean);
      await global.MedSupplyBiometrics.appendAuditEntry(
        'BATCH_RECALL_SHIELD',
        { batchId: clean, summary: `Quarantined lot ${clean}`, authMethod: auth.method },
        auth.credentialId
      );
      recomputeAndRender();
      showToast(`Batch Recall Shield LOCKED lot ${clean} across all facilities.`, 'error');
    });
  };

  const renderGs1Result = (rawStr) => {
    const res = global.MedSupplyGS1.parseGs1String(rawStr);
    const box = document.getElementById('gs1ResultBox');
    const isRecalled = res.batchLot && state.recalledBatches.includes(res.batchLot);

    if (!res.valid) {
      box.innerHTML = `
        <div class="text-red-300 font-semibold mb-1">GS1 Validation Failed</div>
        <ul class="list-disc pl-4 text-red-200 space-y-0.5">${res.errors.map((e) => `<li>${e}</li>`).join('')}</ul>
        <div class="mt-2 font-mono-num text-[11px] text-gray-400">Parsed AIs: ${JSON.stringify(res.ais)}</div>
      `;
      return;
    }

    box.innerHTML = `
      <div class="flex items-center justify-between mb-1.5">
        <span class="text-emerald-300 font-semibold">GS1 Barcode Verified (Mod-10 &amp; Calendar Valid)</span>
        ${isRecalled ? '<span class="badge badge-critical">RECALLED LOT!</span>' : '<span class="badge badge-safe">Cleared</span>'}
      </div>
      <div class="grid grid-cols-2 gap-1.5 font-mono-num text-[11px]">
        <div><span class="text-gray-500">AI (01) GTIN-14:</span> <span class="text-white">${res.gtin14}</span></div>
        <div><span class="text-gray-500">AI (17) Expiry:</span> <span class="text-amber-300">${res.expiryIso}${res.expiryEndOfMonth ? ' (EOM)' : ''}</span></div>
        <div><span class="text-gray-500">AI (10) Batch:</span> <span class="text-blue-300">${res.batchLot || '—'}</span></div>
        <div><span class="text-gray-500">AI (21) Serial:</span> <span class="text-gray-200">${res.serial || '—'}</span></div>
      </div>
      ${res.batchLot && !isRecalled ? `<button data-recall-lot="${res.batchLot}" class="mt-2 px-2.5 py-1 rounded bg-red-600/20 border border-red-500/40 text-red-300 text-[11px]">Quarantine Lot ${res.batchLot}</button>` : ''}
    `;
  };

  const runVoiceOrTextQuery = (text) => {
    const query = String(text || '').trim();
    if (!query) return;
    const v = global.MedSupplyVoiceI18n;
    const { detectedLang, answer, jumpView } = v.processCommand(query, state.intelligence);
    state.lastVoiceAnswer = answer;
    applyI18nLabels();

    const box = document.getElementById('voiceAnswerBox');
    document.getElementById('voiceAnswerText').textContent = `[${detectedLang}] ${answer}`;
    box.classList.remove('hidden');
    v.speakAnswer(answer, detectedLang);
    if (jumpView) switchView(jumpView);
  };

  const syncSliders = () => {
    const s = state.simConfig;
    document.getElementById('simGlobalSlider').value = s.globalMultiplier;
    document.getElementById('simRespSlider').value = s.respMultiplier;
    document.getElementById('simEmergSlider').value = s.emergMultiplier;
    document.getElementById('simDelaySlider').value = s.leadTimeDelay;
    document.getElementById('simGlobalVal').textContent = `${s.globalMultiplier.toFixed(2)}x`;
    document.getElementById('simRespVal').textContent = `${s.respMultiplier.toFixed(2)}x`;
    document.getElementById('simEmergVal').textContent = `${s.emergMultiplier.toFixed(2)}x`;
    document.getElementById('simDelayVal').textContent = `+${s.leadTimeDelay} days`;
  };

  const bindEvents = () => {
    document.querySelectorAll('.nav-item').forEach((b) =>
      b.addEventListener('click', () => switchView(b.dataset.view))
    );
    document.getElementById('mobileMenuBtn').addEventListener('click', () => {
      document.getElementById('sidebar').classList.toggle('hidden');
    });

    // Delegated actions
    document.addEventListener('click', (e) => {
      const appBtn = e.target.closest('[data-approve-rec]');
      if (appBtn) return handleApproveTransfer(appBtn.dataset.approveRec);

      const jumpBtn = e.target.closest('[data-jump-view]');
      if (jumpBtn) return switchView(jumpBtn.dataset.jumpView);

      const recallBtn = e.target.closest('[data-recall-lot]');
      if (recallBtn) return handleRecallLot(recallBtn.dataset.recallLot);

      const breachBtn = e.target.closest('[data-toggle-breach]');
      if (breachBtn) {
        const fid = breachBtn.dataset.toggleBreach;
        if (state.breachedFacilities.includes(fid)) {
          state.breachedFacilities = state.breachedFacilities.filter((x) => x !== fid);
          showToast(`Cleared cold-chain excursion at ${fid}.`, 'success');
        } else {
          state.breachedFacilities.push(fid);
          showToast(`THERMAL EXCURSION (>8°C) at ${fid}: 2-8°C batches locked from redistribution!`, 'error');
        }
        recomputeAndRender();
        return;
      }

      const poBtn = e.target.closest('[data-create-po]');
      if (poBtn) {
        const [facId, medId] = poBtn.dataset.createPo.split('::');
        const it = state.intelligence.inventory_summary.find(
          (x) => x.facility_id === facId && x.medicine_id === medId
        );
        if (it) {
          state.activePoModalPayload = {
            po_id: `PO-${facId}-${medId}-${Date.now().toString().slice(-4)}`,
            abc_ved_category: it.abc_ved_category,
            csl_target: it.csl_target,
            safety_stock: it.safety_stock,
            reorder_point: it.reorder_point,
            eoq: it.eoq,
            recommended_order_qty: it.recommended_order_qty,
            estimated_po_cost_inr: it.estimated_po_cost_inr,
          };
          document.getElementById('poModalSubtitle').textContent = `${it.facility_name} — ${it.medicine_name}`;
          document.getElementById('poModalContent').textContent = JSON.stringify(state.activePoModalPayload, null, 2);
          document.getElementById('poModal').classList.remove('hidden');
        }
        return;
      }

      const facNode = e.target.closest('[data-fac-node]');
      if (facNode) {
        state.invFilters.facility = facNode.dataset.facNode;
        switchView('inventory');
        global.MedSupplyViews.renderInventory(state.intelligence, state);
      }
    });

    // Language switcher pills
    document.querySelectorAll('.lang-pill').forEach((btn) =>
      btn.addEventListener('click', () => {
        global.MedSupplyVoiceI18n.setLanguage(btn.dataset.lang);
        applyI18nLabels();
        recomputeAndRender();
      })
    );

    // Voice & Text Command Bar
    document.getElementById('voiceRunTextBtn').addEventListener('click', () => {
      runVoiceOrTextQuery(document.getElementById('voiceTextInput').value);
    });
    document.getElementById('voiceTextInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') runVoiceOrTextQuery(e.target.value);
    });
    document.getElementById('voiceSpeakAgainBtn').addEventListener('click', () => {
      if (state.lastVoiceAnswer) global.MedSupplyVoiceI18n.speakAnswer(state.lastVoiceAnswer);
    });
    document.getElementById('voiceMicBtn').addEventListener('click', () => {
      const btn = document.getElementById('voiceMicBtn');
      btn.textContent = 'Listening...';
      global.MedSupplyVoiceI18n.startVoiceRecognition({
        onResult: (transcript) => {
          document.getElementById('voiceTextInput').value = transcript;
          runVoiceOrTextQuery(transcript);
        },
        onError: (err) => showToast(`Voice: ${err}`, 'error'),
        onEnd: () => {
          btn.textContent = 'Mic Speak';
        },
      });
    });

    // Forecast Mode & Chart Controls
    document.getElementById('forecastModeSelect').addEventListener('change', (e) => {
      state.forecastMode = e.target.value;
      recomputeAndRender();
    });
    document.getElementById('chartMedicineSelect').addEventListener('change', (e) => {
      state.selectedChartMedicine = e.target.value;
      global.MedSupplyViews.renderDashboard(state.intelligence, state);
    });

    document.getElementById('toggleMapBtn').addEventListener('click', () => {
      document.getElementById('networkMapContainer').classList.remove('hidden');
      document.getElementById('networkMatrixContainer').classList.add('hidden');
    });
    document.getElementById('toggleMatrixBtn').addEventListener('click', () => {
      document.getElementById('networkMapContainer').classList.add('hidden');
      document.getElementById('networkMatrixContainer').classList.remove('hidden');
    });

    // Inventory & Recall Shield Controls
    document.getElementById('triggerRecallBtn').addEventListener('click', () => {
      handleRecallLot(document.getElementById('recallBatchInput').value);
    });
    document.getElementById('clearRecallsBtn').addEventListener('click', () => {
      state.recalledBatches = [];
      recomputeAndRender();
      showToast('Cleared active Batch Recall Shield locks.', 'info');
    });
    document.getElementById('invSearchInput').addEventListener('input', (e) => {
      state.invFilters.search = e.target.value;
      global.MedSupplyViews.renderInventory(state.intelligence, state);
    });
    document.getElementById('invFacilityFilter').addEventListener('change', (e) => {
      state.invFilters.facility = e.target.value;
      global.MedSupplyViews.renderInventory(state.intelligence, state);
    });
    document.getElementById('invStatusFilter').addEventListener('change', (e) => {
      state.invFilters.status = e.target.value;
      global.MedSupplyViews.renderInventory(state.intelligence, state);
    });
    document.getElementById('invExpiryFilter').addEventListener('change', (e) => {
      state.invFilters.expiry = e.target.value;
      global.MedSupplyViews.renderInventory(state.intelligence, state);
    });
    document.getElementById('invColdChainOnly').addEventListener('change', (e) => {
      state.invFilters.coldChainOnly = e.target.checked;
      global.MedSupplyViews.renderInventory(state.intelligence, state);
    });

    // Redistribution & Liveness & Audit Chain
    document.getElementById('transferFilterSelect').addEventListener('change', (e) => {
      state.transferFilter = e.target.value;
      global.MedSupplyViews.renderRedistribution(state.intelligence, state);
    });
    document.getElementById('startLivenessBtn').addEventListener('click', () => {
      const videoEl = document.getElementById('livenessVideo');
      const statusEl = document.getElementById('livenessStatusText');
      videoEl.classList.remove('hidden');
      global.MedSupplyBiometrics.startLivenessCheck({
        videoEl,
        statusCb: (msg) => {
          statusEl.textContent = msg;
        },
        completeCb: () => {
          videoEl.classList.add('hidden');
          recomputeAndRender();
          showToast('Receiving Officer Blink Liveness Verified On-Device.', 'success');
        },
      });
    });
    document.getElementById('stopLivenessBtn').addEventListener('click', () => {
      global.MedSupplyBiometrics.stopLivenessCamera();
      document.getElementById('livenessVideo').classList.add('hidden');
      document.getElementById('livenessStatusText').textContent = 'Camera stopped.';
    });
    document.getElementById('simLivenessBtn').addEventListener('click', () => {
      const res = global.MedSupplyBiometrics.simulateReceivingOfficerLiveness();
      document.getElementById('livenessVideo').classList.add('hidden');
      document.getElementById('livenessStatusText').textContent = res.summary;
      recomputeAndRender();
      showToast('Simulated Receiving Officer Liveness Verified.', 'success');
    });

    document.getElementById('verifyAuditChainBtn').addEventListener('click', async () => {
      const res = await global.MedSupplyBiometrics.verifyAuditChain();
      const banner = document.getElementById('auditChainVerifyBanner');
      banner.classList.remove('hidden');
      if (res.valid) {
        banner.className = 'px-5 py-2 text-xs border-b border-[#1e2028] bg-emerald-500/15 text-emerald-300';
        banner.textContent = `SHA-256 Chain Verified: ${res.verifiedCount} record(s) intact with zero tampering.`;
      } else {
        banner.className = 'px-5 py-2 text-xs border-b border-[#1e2028] bg-red-500/15 text-red-300';
        banner.textContent = `TAMPER DETECTED at entry #${res.brokenIndex}: ${res.reason}`;
      }
    });

    document.getElementById('tamperAuditTestBtn').addEventListener('click', () => {
      const ledger = global.MedSupplyBiometrics.state.auditLedger;
      if (ledger.length === 0) {
        showToast('Execute at least one signed action first, then test tamper detection.', 'info');
        return;
      }
      ledger[0].payload.summary += ' [TAMPERED]';
      showToast('Injected simulated tamper on Audit Entry #0. Click "Verify Audit Chain" to detect.', 'error');
    });

    document.getElementById('exportTransfersBtn').addEventListener('click', () => {
      downloadFile(
        `medsupply_audit_ledger_${new Date().toISOString().slice(0, 10)}.json`,
        JSON.stringify(global.MedSupplyBiometrics.state.auditLedger, null, 2),
        'application/json'
      );
    });

    // Biometric Modal Buttons
    document.getElementById('closeBioModalBtn').addEventListener('click', () => {
      document.getElementById('biometricModal').classList.add('hidden');
      state.pendingBioCallback = null;
    });
    document.getElementById('bioWebAuthnBtn').addEventListener('click', async () => {
      if (!state.pendingBioCallback) return;
      const res = await global.MedSupplyBiometrics.authorizeAction({
        actionLabel: state.pendingBioCallback.actionLabel,
        usePinFallback: false,
      });
      if (res.authorized) {
        document.getElementById('biometricModal').classList.add('hidden');
        const cb = state.pendingBioCallback.onAuthorized;
        state.pendingBioCallback = null;
        cb(res);
      } else {
        document.getElementById('bioStatusMsg').textContent =
          res.error || 'WebAuthn unavailable — enter Pharmacist PIN (2026) below.';
      }
    });
    document.getElementById('bioPinBtn').addEventListener('click', async () => {
      if (!state.pendingBioCallback) return;
      const res = await global.MedSupplyBiometrics.authorizeAction({
        actionLabel: state.pendingBioCallback.actionLabel,
        usePinFallback: true,
        pinValue: document.getElementById('bioPinInput').value,
      });
      if (res.authorized) {
        document.getElementById('biometricModal').classList.add('hidden');
        const cb = state.pendingBioCallback.onAuthorized;
        state.pendingBioCallback = null;
        cb(res);
      } else {
        document.getElementById('bioStatusMsg').textContent = res.error;
      }
    });

    // Procurement & PO Modals
    document.getElementById('poOnlyNeededToggle').addEventListener('change', (e) => {
      state.poOnlyNeeded = e.target.checked;
      global.MedSupplyViews.renderProcurement(state.intelligence, state);
    });
    document.getElementById('downloadPoCsvBtn').addEventListener('click', () => {
      const list = state.intelligence.inventory_summary.filter((i) => i.needs_reorder);
      const headers = ['facility_id', 'medicine_id', 'medicine_name', 'abc_ved_category', 'safety_stock', 'reorder_point', 'eoq', 'estimated_po_cost_inr'];
      const rows = list.map((i) => [i.facility_id, i.medicine_id, `"${i.medicine_name}"`, `"${i.abc_ved_category}"`, i.safety_stock, i.reorder_point, i.eoq, i.estimated_po_cost_inr].join(','));
      downloadFile('medsupply_po.csv', [headers.join(','), ...rows].join('\n'), 'text/csv');
    });
    document.getElementById('downloadPoJsonBtn').addEventListener('click', () => {
      const list = state.intelligence.inventory_summary.filter((i) => i.needs_reorder);
      downloadFile('medsupply_po.json', JSON.stringify(list, null, 2), 'application/json');
    });
    document.getElementById('closePoModalBtn').addEventListener('click', () => {
      document.getElementById('poModal').classList.add('hidden');
    });
    document.getElementById('poModalDownloadBtn').addEventListener('click', () => {
      if (state.activePoModalPayload) {
        downloadFile(`${state.activePoModalPayload.po_id}.json`, JSON.stringify(state.activePoModalPayload, null, 2), 'application/json');
      }
    });
    document.getElementById('quickExportSnapshotBtn').addEventListener('click', () => {
      downloadFile('medsupply_intelligence_snapshot.json', JSON.stringify(state.intelligence, null, 2), 'application/json');
    });

    // Simulator Sliders & GS1 Scanner
    const onSlider = () => {
      state.simConfig.globalMultiplier = Number(document.getElementById('simGlobalSlider').value);
      state.simConfig.respMultiplier = Number(document.getElementById('simRespSlider').value);
      state.simConfig.emergMultiplier = Number(document.getElementById('simEmergSlider').value);
      state.simConfig.leadTimeDelay = Number(document.getElementById('simDelaySlider').value);
      syncSliders();
      recomputeAndRender();
    };
    ['simGlobalSlider', 'simRespSlider', 'simEmergSlider', 'simDelaySlider'].forEach((id) =>
      document.getElementById(id).addEventListener('input', onSlider)
    );
    document.querySelectorAll('.sim-preset').forEach((b) =>
      b.addEventListener('click', () => {
        state.simConfig.globalMultiplier = Number(b.dataset.global);
        state.simConfig.respMultiplier = Number(b.dataset.resp);
        state.simConfig.emergMultiplier = Number(b.dataset.emerg);
        state.simConfig.leadTimeDelay = Number(b.dataset.delay);
        syncSliders();
        recomputeAndRender();
      })
    );
    document.getElementById('resetSimSlidersBtn').addEventListener('click', () => {
      state.simConfig = { globalMultiplier: 1.0, respMultiplier: 1.0, emergMultiplier: 1.0, leadTimeDelay: 0 };
      syncSliders();
      recomputeAndRender();
    });

    // GS1 Presets & Camera
    const presetsRow = document.getElementById('gs1PresetsRow');
    presetsRow.innerHTML = global.MedSupplyGS1.SAMPLE_PRESETS.map(
      (p) => `<button data-gs1-preset="${p.id}" class="px-2.5 py-1 rounded bg-[#050507] border border-[#1e2028] hover:border-blue-500/50 text-[11px] text-gray-200">${p.label}</button>`
    ).join('');
    presetsRow.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-gs1-preset]');
      if (!btn) return;
      const preset = global.MedSupplyGS1.SAMPLE_PRESETS.find((p) => p.id === btn.dataset.gs1Preset);
      if (preset) {
        document.getElementById('gs1RawInput').value = preset.raw;
        renderGs1Result(preset.raw);
      }
    });
    document.getElementById('parseGs1Btn').addEventListener('click', () => {
      renderGs1Result(document.getElementById('gs1RawInput').value);
    });
    document.getElementById('startGs1CamBtn').addEventListener('click', () => {
      global.MedSupplyGS1.startCameraScanner({
        videoEl: document.getElementById('gs1Video'),
        qrMountId: 'gs1QrReader',
        onStatus: (msg) => {
          document.getElementById('gs1CamStatus').textContent = msg;
        },
        onDetect: (raw) => {
          document.getElementById('gs1RawInput').value = raw;
          renderGs1Result(raw);
          showToast('GS1 Barcode Scanned.', 'success');
        },
      });
    });
    document.getElementById('stopGs1CamBtn').addEventListener('click', () => {
      global.MedSupplyGS1.stopCameraScanner();
      document.getElementById('gs1Video').classList.add('hidden');
      document.getElementById('gs1CamStatus').textContent = 'Camera scanner stopped.';
    });

    // Offline PWA Queue Controls
    document.getElementById('toggleOfflineSimBtn').addEventListener('click', () => {
      global.MedSupplyOffline.state.simulateOffline = !global.MedSupplyOffline.state.simulateOffline;
      renderOfflineQueueUi();
      showToast(
        global.MedSupplyOffline.state.simulateOffline
          ? 'Simulated Offline Clinic Mode enabled (IndexedDB queue active).'
          : 'Back Online — ready to reconcile queued transactions.',
        'info'
      );
    });
    document.getElementById('queueOfflineActionBtn').addEventListener('click', async () => {
      const facId = document.getElementById('offlineFacSelect').value;
      const note = document.getElementById('offlineNoteInput').value.trim() || 'Emergency dispense logged';
      await global.MedSupplyOffline.enqueueOfflineAction({ facilityId: facId, note });
      document.getElementById('offlineNoteInput').value = '';
      renderOfflineQueueUi();
      showToast(`Queued offline event for ${facId} in IndexedDB.`, 'info');
    });
    document.getElementById('reconcileOfflineBtn').addEventListener('click', async () => {
      if (global.MedSupplyOffline.isOfflineEffective()) {
        showToast('Cannot reconcile while Offline Mode is active. Go back online first.', 'error');
        return;
      }
      const count = global.MedSupplyOffline.state.queue.length;
      await global.MedSupplyOffline.clearQueue();
      renderOfflineQueueUi();
      showToast(`Reconciled ${count} queued IndexedDB transaction(s) with central server.`, 'success');
    });

    // CSV Upload & Reset
    document.getElementById('csvFileInput').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const r = new FileReader();
      r.onload = (evt) => {
        try {
          state.currentBatches = global.MedSupplyEngine.parseInventoryCsv(String(evt.target.result));
          state.approvedTransfers = [];
          recomputeAndRender();
          showToast(`Loaded ${state.currentBatches.length} batches from ${file.name}.`, 'success');
        } catch (err) {
          showToast(`CSV Error: ${err.message}`, 'error');
        }
      };
      r.readAsText(file);
    });
    document.getElementById('downloadCsvTemplateBtn').addEventListener('click', () => {
      const cols = [
        'facility_id', 'facility_name', 'medicine_id', 'medicine_name', 'who_atc_code',
        'ved_class', 'category', 'cold_chain_flag', 'batch_id', 'expiry_date',
        'batch_stock', 'expiry_days', 'daily_usage', 'sigma_d', 'lead_time_days',
        'sigma_lt', 'ordering_cost_s_inr', 'holding_cost_h_inr', 'unit_cost_inr',
        'backorders', 'open_orders', 'demand_history_30d',
      ];
      const rows = state.originalDemoBatches.map((b) =>
        [
          b.facility_id, `"${b.facility_name}"`, b.medicine_id, `"${b.medicine_name}"`,
          b.who_atc_code, b.ved_class, `"${b.category}"`, b.cold_chain_flag, b.batch_id,
          b.expiry_date, b.batch_stock, b.expiry_days, b.daily_usage, b.sigma_d,
          b.lead_time_days, b.sigma_lt, b.ordering_cost_s_inr, b.holding_cost_h_inr,
          b.unit_cost_inr, b.backorders, b.open_orders,
          (b.demand_history_30d || []).join('|'),
        ].join(',')
      );
      downloadFile('hospital_inventory.csv', [cols.join(','), ...rows].join('\n'), 'text/csv');
    });
    const resetAll = () => {
      state.currentBatches = state.originalDemoBatches.map((b) => ({ ...b }));
      state.approvedTransfers = [];
      state.breachedFacilities = [];
      state.recalledBatches = [];
      state.simConfig = { globalMultiplier: 1.0, respMultiplier: 1.0, emergMultiplier: 1.0, leadTimeDelay: 0 };
      global.MedSupplyBiometrics.state.auditLedger = [];
      syncSliders();
      recomputeAndRender();
      showToast('Reset to baseline dataset & cleared locks.', 'info');
    };
    document.getElementById('sidebarResetBtn').addEventListener('click', resetAll);
    document.getElementById('resetDemoDataFullBtn').addEventListener('click', resetAll);
  };

  const bootstrap = async () => {
    let payload = null;
    let batchesJson = null;

    if (window.location.protocol.startsWith('http')) {
      try {
        const [r1, r2] = await Promise.all([
          fetch('data/inventory_intelligence.json', { cache: 'no-store' }),
          fetch('data/batches.json', { cache: 'no-store' }),
        ]);
        if (r1.ok) payload = await r1.json();
        if (r2.ok) batchesJson = await r2.json();
      } catch (_err) {
        // Fallback below
      }
    }
    if (!payload && global.MEDSUPPLY_BOOTSTRAP) {
      payload = global.MEDSUPPLY_BOOTSTRAP;
    }
    if (!payload) return;

    state.facilitiesMeta = payload.facilities || [];
    state.routesMeta = payload.routes || [];
    state.telemetryData = payload.cold_chain_telemetry || null;

    const rawBatches = global.MedSupplyEngine.extractRawBatchesFromPayload(payload, batchesJson);
    state.originalDemoBatches = rawBatches.map((b) => ({ ...b }));
    state.currentBatches = rawBatches.map((b) => ({ ...b }));

    const bioCap = await global.MedSupplyBiometrics.initCapabilities();
    document.getElementById('sidebarBiometricCap').textContent = bioCap ? 'Platform Ready' : 'PIN Fallback';

    await global.MedSupplyOffline.registerServiceWorker();
    await global.MedSupplyOffline.loadQueue();

    bindEvents();
    syncSliders();
    applyI18nLabels();
    recomputeAndRender();
  };

  document.addEventListener('DOMContentLoaded', bootstrap);
})(window);
