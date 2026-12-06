/**
 * Project MedSupply — Clinical View Renderers (ES6+)
 */

(function (global) {
  'use strict';

  const esc = (str) =>
    String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const fmtInr = (num) =>
    '₹' + Number(num || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const statusBadge = (status) => {
    if (status === 'Critical') {
      return '<span class="badge badge-critical">Critical</span>';
    }
    if (status === 'Warning') {
      return '<span class="badge badge-warning">Warning</span>';
    }
    return '<span class="badge badge-safe">Safe</span>';
  };

  const abcVedBadge = (cat, csl) => {
    const cls =
      cat === 'Category I' ? 'badge-critical' : cat === 'Category II' ? 'badge-warning' : 'badge-muted';
    return `<span class="badge ${cls}">${esc(cat)} (${Math.round((csl || 0.95) * 100)}%)</span>`;
  };

  /**
   * 1. COMMAND DASHBOARD
   */
  const renderDashboard = (intelligence, state) => {
    const k = intelligence.kpis;
    const g = k.ghsc_psm || {};
    const t = global.MedSupplyVoiceI18n ? global.MedSupplyVoiceI18n.t : (s) => s;

    document.getElementById('dashboardKpis').innerHTML = `
      <div class="cmd-panel cmd-panel-hover p-4 ${k.critical_stockouts > 0 ? 'border-red-500/35' : ''}">
        <div class="flex justify-between text-xs text-gray-400 mb-2">
          <span>${esc(t('kpi_critical'))}</span>
          <span class="w-2 h-2 rounded-full bg-red-500 ${k.critical_stockouts > 0 ? 'pulse-critical' : ''}"></span>
        </div>
        <div class="text-2xl font-bold font-mono-num text-white">${k.critical_stockouts}</div>
        <div class="mt-2 flex justify-between text-[11px]">
          <span class="text-amber-400 font-mono-num">${k.warning_stockouts} Warning</span>
          <span class="text-emerald-400 font-mono-num">${k.safe_items} Safe</span>
        </div>
      </div>

      <div class="cmd-panel cmd-panel-hover p-4">
        <div class="flex justify-between text-xs text-gray-400 mb-2">
          <span>${esc(t('kpi_expiry'))}</span>
          <span class="w-2 h-2 rounded-full bg-amber-400"></span>
        </div>
        <div class="text-2xl font-bold font-mono-num text-amber-300">${k.expiring_batches_30d} <span class="text-xs font-normal text-gray-400">batches</span></div>
        <div class="mt-2 flex justify-between text-[11px]">
          <span class="text-gray-400">${k.potential_wastage_units} u risk</span>
          <span class="text-amber-400 font-mono-num">${fmtInr(k.potential_wastage_value_inr)}</span>
        </div>
      </div>

      <div class="cmd-panel cmd-panel-hover p-4 border-blue-500/30">
        <div class="flex justify-between text-xs text-gray-400 mb-2">
          <span>${esc(t('kpi_transfers'))}</span>
          <span class="w-2 h-2 rounded-full bg-blue-400"></span>
        </div>
        <div class="text-2xl font-bold font-mono-num text-blue-400">${k.recommended_transfers_count}</div>
        <div class="mt-2 flex justify-between text-[11px]">
          <span class="text-gray-400">Rescuable</span>
          <span class="text-emerald-400 font-mono-num font-semibold">${fmtInr(k.rescuable_value_inr)}</span>
        </div>
      </div>

      <div class="cmd-panel cmd-panel-hover p-4">
        <div class="flex justify-between text-xs text-gray-400 mb-2">
          <span>${esc(t('kpi_procurement'))}</span>
          <span class="w-2 h-2 rounded-full bg-emerald-400"></span>
        </div>
        <div class="text-2xl font-bold font-mono-num text-white">${k.procurement_items_needed} <span class="text-xs font-normal text-gray-400">SKUs</span></div>
        <div class="mt-2 flex justify-between text-[11px]">
          <span class="text-gray-400">EOQ Spend</span>
          <span class="text-gray-200 font-mono-num font-semibold">${fmtInr(k.estimated_procurement_inr)}</span>
        </div>
      </div>
    `;

    // GHSC-PSM KPI Bar
    document.getElementById('ghscPsmBar').innerHTML = `
      <div><div class="text-[10px] uppercase text-gray-500">Months of Stock (MOS)</div><div class="font-mono-num font-bold text-white text-sm mt-0.5">${g.months_of_stock ?? 0} mo</div></div>
      <div><div class="text-[10px] uppercase text-gray-500">Order Fill Rate</div><div class="font-mono-num font-bold text-emerald-400 text-sm mt-0.5">${g.order_fill_rate_pct ?? 100}%</div></div>
      <div><div class="text-[10px] uppercase text-gray-500">On-Time Delivery</div><div class="font-mono-num font-bold text-blue-400 text-sm mt-0.5">${g.on_time_delivery_pct ?? 94.6}%</div></div>
      <div><div class="text-[10px] uppercase text-gray-500">Expiry Wastage Rate</div><div class="font-mono-num font-bold text-amber-300 text-sm mt-0.5">${g.wastage_rate_pct ?? 0}%</div></div>
      <div><div class="text-[10px] uppercase text-gray-500">Inventory Turnover</div><div class="font-mono-num font-bold text-white text-sm mt-0.5">${g.inventory_turnover ?? 0}x / yr</div></div>
    `;

    const medMap = new Map();
    for (const it of intelligence.inventory_summary) {
      if (!medMap.has(it.medicine_id)) medMap.set(it.medicine_id, it.medicine_name);
    }
    const selectEl = document.getElementById('chartMedicineSelect');
    const medEntries = Array.from(medMap.entries());
    if (!medMap.has(state.selectedChartMedicine) && medEntries.length > 0) {
      state.selectedChartMedicine = medEntries[0][0];
    }
    selectEl.innerHTML = medEntries
      .map(([id, name]) => `<option value="${esc(id)}" ${id === state.selectedChartMedicine ? 'selected' : ''}>${esc(name)}</option>`)
      .join('');
    document.getElementById('forecastModeSelect').value = state.forecastMode;

    global.MedSupplyCharts.renderForecastChart(
      document.getElementById('stockoutForecastChart'),
      intelligence,
      state.selectedChartMedicine
    );

    const chartRows = intelligence.inventory_summary.filter(
      (it) => it.medicine_id === state.selectedChartMedicine
    );
    document.getElementById('chartCalloutBar').innerHTML = chartRows
      .map((r) => {
        const cls = r.status === 'Critical' ? 'text-red-400' : r.status === 'Warning' ? 'text-amber-400' : 'text-emerald-400';
        return `<span><strong class="text-gray-200">${esc(r.short_name)}:</strong> <span class="font-mono-num ${cls}">${r.total_stock}u (${r.days_until_stockout}d)</span></span>`;
      })
      .join('');

    global.MedSupplyCharts.renderNetworkTopology(document.getElementById('networkTopologySvg'), intelligence);
    global.MedSupplyCharts.renderDistanceMatrix(document.getElementById('networkMatrixContainer'), intelligence);

    // XAI Counterfactual Feed
    const insights = (intelligence.ai_insights || []).slice(0, 6);
    const feedEl = document.getElementById('aiActionFeed');
    if (insights.length === 0) {
      feedEl.innerHTML = `<div class="col-span-full p-6 text-center text-xs text-emerald-400">Network balanced — no critical interventions required.</div>`;
      return;
    }

    feedEl.innerHTML = insights
      .map((ins) => {
        const cf = ins.counterfactual;
        return `
          <article class="p-4 rounded-xl bg-[#050507] border ${ins.severity === 'critical' ? 'border-red-500/35' : 'border-amber-500/35'} flex flex-col justify-between gap-3">
            <div class="space-y-2">
              <div class="flex items-start justify-between gap-2">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="badge ${ins.severity === 'critical' ? 'badge-critical' : 'badge-warning'}">${esc(ins.category)}</span>
                  <span class="text-[11px] font-mono-num text-blue-400">Score ${ins.score}</span>
                </div>
                <button data-approve-rec="${esc(ins.recommendation_id)}" class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold shrink-0">
                  Approve FEFO Transfer
                </button>
              </div>
              <h4 class="text-xs font-semibold text-white">${esc(ins.title)}</h4>
              <p class="text-[11px] text-gray-300"><strong class="text-gray-400">Root Cause:</strong> ${esc(ins.root_cause)}</p>
              ${
                cf
                  ? `<div class="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                       <div class="p-2 rounded bg-red-500/10 border border-red-500/25">
                         <div class="text-[10px] uppercase text-red-300 font-semibold">Without Action</div>
                         <div class="text-gray-200 mt-0.5">Stockout: <strong>${cf.without_action.receiver_stockout_days}d</strong></div>
                         <div class="text-gray-400">Wastage: ${cf.without_action.donor_batch_wastage_units}u (${fmtInr(cf.without_action.donor_batch_wastage_inr)})</div>
                       </div>
                       <div class="p-2 rounded bg-emerald-500/10 border border-emerald-500/25">
                         <div class="text-[10px] uppercase text-emerald-300 font-semibold">With AI Transfer</div>
                         <div class="text-gray-200 mt-0.5">Cover: <strong>${cf.with_ai_transfer.receiver_cover_days}d</strong></div>
                         <div class="text-emerald-300">Saved: ${cf.with_ai_transfer.expiry_rescued_units}u (${fmtInr(cf.with_ai_transfer.value_saved_inr)})</div>
                       </div>
                     </div>`
                  : ''
              }
            </div>
          </article>
        `;
      })
      .join('');
  };

  /**
   * 2. INVENTORY, EXPIRY & RECALL SHIELD
   */
  const renderInventory = (intelligence, state) => {
    const facSelect = document.getElementById('invFacilityFilter');
    const prevFac = state.invFilters.facility;
    facSelect.innerHTML =
      `<option value="ALL">All Facilities (${intelligence.facilities.length})</option>` +
      intelligence.facilities
        .map((f) => `<option value="${esc(f.facility_id)}" ${prevFac === f.facility_id ? 'selected' : ''}>${esc(f.short_name)} — ${esc(f.facility_name)}</option>`)
        .join('');

    const k = intelligence.kpis;
    document.getElementById('expirySummaryStrip').innerHTML = `
      <div class="cmd-panel p-4 flex justify-between items-center">
        <div><div class="text-xs text-gray-400">Active Batches / Locked</div><div class="text-xl font-bold font-mono-num text-white mt-1">${k.total_batches} <span class="text-xs text-red-400">(${k.quarantined_batches} locked)</span></div></div>
        <span class="badge badge-muted">${k.total_medicines} Medicines</span>
      </div>
      <div class="cmd-panel p-4 flex justify-between items-center border-amber-500/30">
        <div><div class="text-xs text-gray-400">Expiring Within 30 Days</div><div class="text-xl font-bold font-mono-num text-amber-300 mt-1">${k.expiring_batches_30d} batches</div></div>
        <span class="badge badge-warning">FEFO Watch</span>
      </div>
      <div class="cmd-panel p-4 flex justify-between items-center">
        <div><div class="text-xs text-gray-400">Projected Wastage Risk</div><div class="text-xl font-bold font-mono-num text-red-400 mt-1">${k.potential_wastage_units} u</div></div>
        <span class="font-mono-num text-xs text-amber-300 font-semibold">${fmtInr(k.potential_wastage_value_inr)}</span>
      </div>
    `;

    const query = (state.invFilters.search || '').toLowerCase().trim();
    const filtered = intelligence.batch_analytics.filter((b) => {
      if (state.invFilters.facility !== 'ALL' && b.facility_id !== state.invFilters.facility) return false;
      if (state.invFilters.status !== 'ALL' && b.stockout_status !== state.invFilters.status) return false;
      if (state.invFilters.expiry === 'EXP30' && !b.is_expiring_soon) return false;
      if (state.invFilters.expiry === 'WASTE' && b.potential_wastage_units <= 0) return false;
      if (state.invFilters.coldChainOnly && !b.cold_chain_required) return false;
      if (query) {
        const hay = `${b.batch_id} ${b.medicine_name} ${b.who_atc_code} ${b.facility_name}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => a.days_until_stockout - b.days_until_stockout || a.expiry_days - b.expiry_days);
    document.getElementById('invCountLabel').textContent = `${filtered.length} batches shown`;
    const tbody = document.getElementById('inventoryTableBody');

    tbody.innerHTML = filtered
      .map((b) => {
        const expBarPct = Math.min(100, Math.max(6, Math.round((b.expiry_days / 180) * 100)));
        const expColor = b.expiry_days <= 20 ? 'bg-red-500' : b.expiry_days <= 30 ? 'bg-amber-400' : 'bg-emerald-500';
        return `
          <tr class="hover:bg-white/[0.02] ${b.is_quarantined ? 'bg-red-950/20' : ''}">
            <td class="py-3 px-4">
              <div class="font-medium text-white flex items-center gap-1.5 flex-wrap">
                ${esc(b.medicine_name)}
                ${b.cold_chain_required ? '<span class="text-[10px] px-1.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">2-8°C</span>' : ''}
              </div>
              <div class="text-[11px] font-mono-num text-gray-400">${esc(b.batch_id)} &bull; ATC ${esc(b.who_atc_code)}</div>
            </td>
            <td class="py-3 px-4 text-gray-200">${esc(b.facility_name)}</td>
            <td class="py-3 px-4">${abcVedBadge(b.abc_ved_category, b.abc_ved_category === 'Category I' ? 0.99 : b.abc_ved_category === 'Category II' ? 0.95 : 0.90)}</td>
            <td class="py-3 px-4 text-right font-mono-num font-semibold text-white">${b.batch_stock}</td>
            <td class="py-3 px-4">${statusBadge(b.stockout_status)} <span class="font-mono-num text-[11px] text-gray-300 ml-1">${b.days_until_stockout}d</span></td>
            <td class="py-3 px-4 min-w-[130px]">
              <div class="flex justify-between text-[11px] mb-1 font-mono-num">
                <span class="${b.expiry_days <= 22 ? 'text-amber-300 font-semibold' : 'text-gray-300'}">${b.expiry_days}d</span>
                <span class="text-gray-500">${esc(b.expiry_date)}</span>
              </div>
              <div class="w-full h-1.5 rounded-full bg-[#1e2028] overflow-hidden"><div class="h-full ${expColor}" style="width:${expBarPct}%"></div></div>
            </td>
            <td class="py-3 px-4 text-right font-mono-num">${b.potential_wastage_units > 0 ? `<span class="text-amber-300">${b.potential_wastage_units}u</span>` : '<span class="text-gray-600">0u</span>'}</td>
            <td class="py-3 px-4">
              <div class="flex items-center gap-2">
                <span class="badge ${b.is_quarantined ? 'badge-critical' : b.potential_wastage_units > 0 ? 'badge-ai' : 'badge-muted'}">${esc(b.expiry_recommendation)}</span>
                ${!b.is_quarantined ? `<button data-recall-lot="${esc(b.batch_id)}" class="text-[10px] text-red-400 hover:underline">Recall</button>` : ''}
              </div>
            </td>
          </tr>
        `;
      })
      .join('');
  };

  /**
   * 3. FEFO REDISTRIBUTION, LIVENESS & SHA-256 AUDIT LEDGER
   */
  const renderRedistribution = (intelligence, state) => {
    const recs = intelligence.redistribution_recommendations || [];
    const approved = state.approvedTransfers || [];
    const bio = global.MedSupplyBiometrics;

    document.getElementById('redistributionSummary').innerHTML = `
      <div class="cmd-panel p-4"><div class="text-xs text-gray-400">Valid FEFO Routes</div><div class="text-2xl font-bold font-mono-num text-blue-400 mt-1">${recs.length}</div></div>
      <div class="cmd-panel p-4"><div class="text-xs text-gray-400">Rescuable Expiry Value</div><div class="text-2xl font-bold font-mono-num text-amber-300 mt-1">${fmtInr(intelligence.kpis.rescuable_value_inr)}</div></div>
      <div class="cmd-panel p-4 border-emerald-500/30"><div class="text-xs text-gray-400">Executed Transfers</div><div class="text-2xl font-bold font-mono-num text-emerald-400 mt-1">${approved.length}</div></div>
      <div class="cmd-panel p-4"><div class="text-xs text-gray-400">Receiving Officer Liveness</div><div class="text-xs font-semibold ${bio.state.officerVerified ? 'text-emerald-400' : 'text-amber-300'} mt-2">${esc(bio.state.officerSummary)}</div></div>
    `;

    const livenessBadge = document.getElementById('livenessBadge');
    livenessBadge.className = `badge ${bio.state.officerVerified ? 'badge-safe' : 'badge-muted'}`;
    livenessBadge.textContent = bio.state.officerVerified ? 'Officer Liveness Verified' : 'Pending Verification';

    const visibleRecs = recs.filter((r) => {
      if (state.transferFilter === 'CRITICAL') return r.receiver_days_before < 5.0;
      if (state.transferFilter === 'EXPIRY') return r.expiry_units_rescued > 0;
      return true;
    });

    const cardsEl = document.getElementById('redistributionCards');
    if (visibleRecs.length === 0) {
      cardsEl.innerHTML = `<div class="p-6 text-center text-xs text-emerald-400">No pending constrained FEFO transfers match this filter.</div>`;
    } else {
      cardsEl.innerHTML = visibleRecs
        .map((r) => `
          <div class="p-4 rounded-xl bg-[#050507] border border-[#1e2028] hover:border-blue-500/40">
            <div class="flex flex-wrap items-center justify-between gap-3 mb-2.5">
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-mono-num text-xs font-bold text-blue-400">${esc(r.recommendation_id)}</span>
                <span class="text-sm font-semibold text-white">${esc(r.medicine_name)}</span>
                ${r.cold_chain_required ? '<span class="badge badge-ai">2-8°C Cold-Chain</span>' : ''}
                ${r.requires_biometric_auth ? '<span class="badge badge-warning">Biometric/PIN Sign-Off</span>' : ''}
                ${r.expiry_units_rescued > 0 ? `<span class="badge badge-safe">Rescues ${r.expiry_units_rescued}u (${fmtInr(r.value_saved_inr)})</span>` : ''}
              </div>
              <div class="flex items-center gap-3">
                <span class="font-mono-num text-sm font-bold text-blue-400">${r.optimization_score}/100</span>
                <button data-approve-rec="${esc(r.recommendation_id)}" class="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold">
                  Approve &amp; Execute
                </button>
              </div>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs bg-[#0b0b0f] border border-[#1e2028] rounded-lg p-3">
              <div><div class="text-[10px] text-gray-500 uppercase">Route &amp; Transit</div><div class="text-gray-100 mt-0.5">${esc(r.from_short_name)} &rarr; ${esc(r.to_short_name)}</div><div class="text-[11px] font-mono-num text-gray-400">${r.distance_km} km &bull; ${r.transit_days}d transit</div></div>
              <div><div class="text-[10px] text-gray-500 uppercase">FEFO Batch &amp; Qty</div><div class="text-emerald-400 font-mono-num font-bold mt-0.5">${r.transfer_qty} units</div><div class="text-[11px] font-mono-num text-gray-400">Batch ${esc(r.donor_batch_id)} (${r.donor_min_expiry_days}d exp)</div></div>
              <div><div class="text-[10px] text-gray-500 uppercase">Cover Impact</div><div class="font-mono-num mt-0.5"><span class="text-red-400">${r.receiver_days_before}d</span> &rarr; <span class="text-emerald-400 font-semibold">${r.receiver_days_after}d</span></div><div class="text-[11px] text-gray-400">Donor safe: ${r.donor_days_after}d</div></div>
              <div><div class="text-[10px] text-gray-500 uppercase">Counterfactual</div><div class="text-[11px] text-gray-300 mt-0.5">Without: ${r.counterfactual.without_action.donor_batch_wastage_units}u waste &rarr; With AI: ${r.counterfactual.with_ai_transfer.donor_batch_wastage_after_units}u waste</div></div>
            </div>
          </div>
        `)
        .join('');
    }

    // SHA-256 Audit Ledger
    const ledger = bio.state.auditLedger || [];
    const auditEl = document.getElementById('transferAuditContainer');
    if (ledger.length === 0) {
      auditEl.innerHTML = `<div class="text-xs text-gray-500 py-4 text-center">No cryptographically signed events yet. Approve a transfer or trigger a Batch Recall Shield to append to the SHA-256 chain.</div>`;
    } else {
      auditEl.innerHTML = `
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-xs">
            <thead>
              <tr class="border-b border-[#1e2028] text-gray-400 text-[10px] uppercase">
                <th class="py-2 px-3">#</th>
                <th class="py-2 px-3">Action</th>
                <th class="py-2 px-3">Credential ID</th>
                <th class="py-2 px-3">prevHash</th>
                <th class="py-2 px-3">currentHash (SHA-256)</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[#1e2028]">
              ${[...ledger].reverse().map((e) => `
                <tr>
                  <td class="py-2 px-3 font-mono-num text-gray-400">${e.index}</td>
                  <td class="py-2 px-3 text-white">${esc(e.payload.actionType)}: ${esc(e.payload.summary || e.payload.batchId || '')}</td>
                  <td class="py-2 px-3 font-mono-num text-blue-300">${esc(String(e.credentialId).slice(0, 20))}</td>
                  <td class="py-2 px-3 font-mono-num text-gray-500">${esc(e.prevHash.slice(0, 14))}...</td>
                  <td class="py-2 px-3 font-mono-num text-emerald-400">${esc(e.currentHash.slice(0, 18))}...</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      `;
    }
  };

  /**
   * 4. PROCUREMENT & ABC-VED VIEW
   */
  const renderProcurement = (intelligence, state) => {
    const items = intelligence.inventory_summary || [];
    const cat1 = items.filter((i) => i.abc_ved_category === 'Category I').length;
    const cat2 = items.filter((i) => i.abc_ved_category === 'Category II').length;
    const cat3 = items.filter((i) => i.abc_ved_category === 'Category III').length;

    document.getElementById('procurementSummary').innerHTML = `
      <div class="cmd-panel p-4"><div class="text-xs text-gray-400">Category I (99% CSL, Z=2.326)</div><div class="text-2xl font-bold font-mono-num text-red-400 mt-1">${cat1} <span class="text-xs text-gray-400">SKUs</span></div></div>
      <div class="cmd-panel p-4"><div class="text-xs text-gray-400">Category II (95% CSL, Z=1.645)</div><div class="text-2xl font-bold font-mono-num text-amber-300 mt-1">${cat2} <span class="text-xs text-gray-400">SKUs</span></div></div>
      <div class="cmd-panel p-4"><div class="text-xs text-gray-400">Category III (90% CSL, Z=1.28)</div><div class="text-2xl font-bold font-mono-num text-emerald-400 mt-1">${cat3} <span class="text-xs text-gray-400">SKUs</span></div></div>
      <div class="cmd-panel p-4"><div class="text-xs text-gray-400">Est. EOQ Order Spend</div><div class="text-2xl font-bold font-mono-num text-blue-400 mt-1">${fmtInr(intelligence.kpis.estimated_procurement_inr)}</div></div>
    `;

    const rows = items
      .filter((it) => (state.poOnlyNeeded ? it.needs_reorder || it.recommended_order_qty > 0 : true))
      .sort((a, b) => a.days_until_stockout - b.days_until_stockout);

    document.getElementById('procurementTableBody').innerHTML = rows
      .map((it) => {
        const poBadge =
          it.po_priority === 'Urgent PO' ? 'badge-critical' : it.po_priority === 'Scheduled PO' ? 'badge-warning' : 'badge-safe';
        return `
          <tr class="hover:bg-white/[0.02]">
            <td class="py-3 px-4">
              <div class="font-medium text-white">${esc(it.medicine_name)}</div>
              <div class="text-[11px] text-gray-400">${esc(it.short_name)} &bull; ${esc(it.who_atc_code)}</div>
            </td>
            <td class="py-3 px-4">${abcVedBadge(it.abc_ved_category, it.csl_target)} <span class="text-[10px] font-mono-num text-gray-400 ml-1">${esc(it.abc_ved_code)}</span></td>
            <td class="py-3 px-4">
              <div class="text-gray-200 font-medium">${esc(it.demand_pattern)}</div>
              <div class="text-[10px] font-mono-num text-gray-400">ADI ${it.adi} &bull; CV² ${it.cv2}${it.demand_pattern === 'Intermittent' || it.demand_pattern === 'Lumpy' ? ` &bull; SBA ${it.croston_sba} / TSB ${it.tsb}` : ''}</div>
            </td>
            <td class="py-3 px-4 text-right font-mono-num"><div class="text-white font-semibold">${it.inventory_position}</div><div class="text-[10px] text-gray-500">${it.days_until_stockout}d cover</div></td>
            <td class="py-3 px-4 text-right font-mono-num"><div class="text-amber-300">SS ${it.safety_stock}</div><div class="text-[11px] text-blue-300">ROP ${it.reorder_point}</div></td>
            <td class="py-3 px-4 text-right font-mono-num text-blue-400 font-bold">${it.eoq}</td>
            <td class="py-3 px-4 text-right font-mono-num text-gray-200">${fmtInr(it.estimated_po_cost_inr)}</td>
            <td class="py-3 px-4"><span class="badge ${poBadge}">${esc(it.po_priority)}</span></td>
            <td class="py-3 px-4 text-right"><button data-create-po="${esc(it.facility_id)}::${esc(it.medicine_id)}" class="px-2.5 py-1 rounded bg-[#050507] border border-[#1e2028] text-blue-300 text-[11px]">Draft PO</button></td>
          </tr>
        `;
      })
      .join('');
  };

  /**
   * 5. COLD-CHAIN, CCE GAPS & WHO ATC EMERGENCY SUBSTITUTION
   */
  const renderColdChainAndAtc = (intelligence) => {
    const breached = new Set(intelligence.breached_facilities || []);
    document.getElementById('breachButtonsRow').innerHTML = (intelligence.facilities || [])
      .map((f) => {
        const isB = breached.has(f.facility_id);
        return `<button data-toggle-breach="${esc(f.facility_id)}" class="px-3 py-1.5 rounded-lg text-xs font-semibold border ${
          isB
            ? 'bg-red-600 text-white border-red-500'
            : 'bg-[#050507] text-gray-300 border-[#1e2028] hover:border-red-500/50'
        }">${isB ? `Release Breach: ${esc(f.short_name)}` : `Simulate >8°C Breach: ${esc(f.short_name)}`}</button>`;
      })
      .join('');

    global.MedSupplyCharts.renderColdChainTelemetryChart(
      document.getElementById('coldChainTelemetryChart'),
      intelligence
    );

    document.getElementById('cceGapsGrid').innerHTML = (intelligence.facilities || [])
      .map((f) => {
        const cce = f.cce || {};
        const gap = (cce.current_volume_liters || 0) - (cce.required_5yr_volume_liters || 0);
        const isBreach = breached.has(f.facility_id);
        return `
          <div class="p-3.5 rounded-xl bg-[#050507] border ${isBreach ? 'border-red-500/60' : gap < 0 ? 'border-amber-500/40' : 'border-[#1e2028]'} space-y-1.5 text-xs">
            <div class="flex justify-between items-center">
              <strong class="text-white">${esc(f.short_name)}</strong>
              <span class="badge ${isBreach ? 'badge-critical' : gap < 0 ? 'badge-warning' : 'badge-safe'}">${isBreach ? 'EXCURSION LOCK' : gap < 0 ? `${gap}L Gap` : 'GAPS OK'}</span>
            </div>
            <div class="text-[11px] text-gray-400">${esc(cce.model || 'WHO PQS ILR')}</div>
            <div class="font-mono-num text-[11px] text-gray-300">Cap: ${cce.current_volume_liters || 0}L / 5yr Req: ${cce.required_5yr_volume_liters || 0}L</div>
            <div class="text-[10px] text-blue-300">${esc(cce.backup_power || 'Grid + Holdover')}</div>
          </div>
        `;
      })
      .join('');

    const subs = intelligence.atc_substitution_alerts || [];
    const atcEl = document.getElementById('atcSubstitutionsContainer');
    const safetyBannerText = global.MedSupplyVoiceI18n
      ? global.MedSupplyVoiceI18n.t('safety_banner')
      : 'Pharmacist / Clinician Verification Required';

    if (subs.length === 0) {
      atcEl.innerHTML = `<div class="p-4 rounded-lg bg-[#050507] border border-[#1e2028] text-xs text-emerald-400">No facilities currently meet emergency &lt;1 day stockout + &gt;24h transit threshold.</div>`;
    } else {
      atcEl.innerHTML = subs
        .map(
          (a) => `
          <div class="p-4 rounded-xl bg-[#050507] border border-red-500/45 space-y-2.5 text-xs">
            <div class="px-3 py-1.5 rounded-md bg-red-500/15 border border-red-500/40 text-red-200 font-semibold flex items-center justify-between">
              <span>⚠ ${esc(safetyBannerText)}</span>
              <span class="font-mono-num text-[11px]">${esc(a.atc_level4_group)}</span>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span class="text-white font-semibold">${esc(a.facility_name)} (${esc(a.short_name)})</span>
                <span class="text-red-400 ml-2 font-mono-num">${esc(a.primary_name)} [${esc(a.primary_atc)}] — ${a.primary_cover_days}d cover</span>
              </div>
              <span class="badge badge-ai">Local Substitute: ${esc(a.substitute_name)} [${esc(a.substitute_atc)}] (${a.local_substitute_stock}u / ${a.local_substitute_cover_days}d)</span>
            </div>
            <p class="text-gray-300 text-[11px]"><strong>WHO DDD Conversion:</strong> Primary DDD ${esc(a.ddd_primary)} &rarr; Substitute DDD ${esc(a.ddd_substitute)}. ${esc(a.conversion_note)}</p>
          </div>
        `
        )
        .join('');
    }
  };

  /**
   * 6. SIMULATOR IMPACT
   */
  const renderSimulatorImpact = (intelligence, baselineIntelligence, simConfig) => {
    const k = intelligence.kpis;
    const b = baselineIntelligence.kpis;
    const isSim =
      simConfig.globalMultiplier !== 1.0 ||
      simConfig.respMultiplier !== 1.0 ||
      simConfig.emergMultiplier !== 1.0 ||
      simConfig.leadTimeDelay !== 0;

    document.getElementById('simImpactPanel').innerHTML = `
      <div class="flex justify-between items-center text-xs">
        <span class="font-semibold text-white">Simulated Stress Delta</span>
        <span class="badge ${isSim ? 'badge-ai' : 'badge-muted'}">${isSim ? 'Active' : 'Baseline'}</span>
      </div>
      <div class="grid grid-cols-3 gap-2 text-xs">
        <div class="p-2.5 rounded bg-[#0b0b0f] border border-[#1e2028]"><div class="text-gray-400 text-[10px]">Critical &lt;5d</div><div class="font-mono-num font-bold text-white">${k.critical_stockouts} <span class="text-[10px] text-red-400">(${k.critical_stockouts - b.critical_stockouts >= 0 ? '+' : ''}${k.critical_stockouts - b.critical_stockouts})</span></div></div>
        <div class="p-2.5 rounded bg-[#0b0b0f] border border-[#1e2028]"><div class="text-gray-400 text-[10px]">FEFO Routes</div><div class="font-mono-num font-bold text-blue-400">${k.recommended_transfers_count}</div></div>
        <div class="p-2.5 rounded bg-[#0b0b0f] border border-[#1e2028]"><div class="text-gray-400 text-[10px]">EOQ Budget</div><div class="font-mono-num font-bold text-amber-300">${fmtInr(k.estimated_procurement_inr)}</div></div>
      </div>
    `;
  };

  global.MedSupplyViews = {
    renderDashboard,
    renderInventory,
    renderRedistribution,
    renderProcurement,
    renderColdChainAndAtc,
    renderSimulatorImpact,
  };
})(window);
