/**
 * Project MedSupply — Client-Side Clinical Supply Intelligence Engine (ES6+)
 * 100% mathematical parity with supply_engine.py:
 *   - ABC-VED Matrix (99% / 95% / 90% CSL)
 *   - ADI / CV² + Croston + Croston-SBA + TSB + Heizer-Render SS / ROP / EOQ
 *   - Constrained FEFO Batch Rescue & Cold-Chain Breach / Recall Shield
 *   - WHO ATC Level-4 Emergency Substitution & XAI Counterfactuals
 */

(function (global) {
  'use strict';

  const Z_BY_CATEGORY = {
    'Category I': { csl: 0.99, z: 2.326 },
    'Category II': { csl: 0.95, z: 1.645 },
    'Category III': { csl: 0.90, z: 1.28 },
  };

  const ABC_VED_MATRIX = {
    AV: 'Category I',
    AE: 'Category I',
    AD: 'Category I',
    BV: 'Category I',
    CV: 'Category I',
    BE: 'Category II',
    CE: 'Category II',
    BD: 'Category II',
    CD: 'Category III',
  };

  const DEFAULT_ATC_SUBSTITUTIONS = [
    {
      primary_atc: 'J01DD04',
      primary_medicine_id: 'MED-02',
      primary_name: 'Ceftriaxone 1g IV',
      atc_level4_group: 'J01DD — Third-generation cephalosporins',
      substitute_atc: 'J01DD01',
      substitute_medicine_id: 'MED-14',
      substitute_name: 'Cefotaxime 1g IV',
      ddd_primary: '2 g (parenteral)',
      ddd_substitute: '4 g (parenteral)',
      conversion_note:
        '1:1.5–2.0 daily vial adjustment (Cefotaxime 1g q8h vs Ceftriaxone 1-2g q24h); avoid Ceftriaxone co-administration with calcium-containing IV fluids in neonates.',
      safety_banner: 'Pharmacist / Clinician Verification Required',
    },
    {
      primary_atc: 'J01DD01',
      primary_medicine_id: 'MED-14',
      primary_name: 'Cefotaxime 1g IV',
      atc_level4_group: 'J01DD — Third-generation cephalosporins',
      substitute_atc: 'J01DD04',
      substitute_medicine_id: 'MED-02',
      substitute_name: 'Ceftriaxone 1g IV',
      ddd_primary: '4 g (parenteral)',
      ddd_substitute: '2 g (parenteral)',
      conversion_note:
        'Once-daily Ceftriaxone 1-2g IV covers equivalent Gram-negative/pneumococcal spectrum except neonatal hyperbilirubinemia or Ca2+ Y-site infusions.',
      safety_banner: 'Pharmacist / Clinician Verification Required',
    },
    {
      primary_atc: 'B01AB01',
      primary_medicine_id: 'MED-06',
      primary_name: 'Heparin 5000 IU',
      atc_level4_group: 'B01AB — Heparin group anticoagulants',
      substitute_atc: 'B01AB05',
      substitute_medicine_id: 'MED-08',
      substitute_name: 'Enoxaparin',
      ddd_primary: '10 TU (10,000 IU)',
      ddd_substitute: '2 TU (20 mg)',
      conversion_note:
        'LMWH weight-adjusted dosing (1 mg/kg SC q12h or 40 mg OD prophylaxis); verify CrCl >= 30 mL/min and note reduced protamine reversibility.',
      safety_banner: 'Pharmacist / Clinician Verification Required',
    },
    {
      primary_atc: 'B01AB05',
      primary_medicine_id: 'MED-08',
      primary_name: 'Enoxaparin',
      atc_level4_group: 'B01AB — Heparin group anticoagulants',
      substitute_atc: 'B01AB01',
      substitute_medicine_id: 'MED-06',
      substitute_name: 'Heparin 5000 IU',
      ddd_primary: '2 TU (20 mg)',
      ddd_substitute: '10 TU (10,000 IU)',
      conversion_note:
        'Switch to UFH 5000 IU SC q8-12h for VTE prophylaxis or titrated IV infusion with 6-hour aPTT monitoring.',
      safety_banner: 'Pharmacist / Clinician Verification Required',
    },
    {
      primary_atc: 'J01CA04',
      primary_medicine_id: 'MED-04',
      primary_name: 'Amoxicillin 500mg',
      atc_level4_group: 'J01C/J01F — Community respiratory oral antibacterials',
      substitute_atc: 'J01FA10',
      substitute_medicine_id: 'MED-11',
      substitute_name: 'Azithromycin 500mg',
      ddd_primary: '1.5 g (oral)',
      ddd_substitute: '0.3 g (oral)',
      conversion_note:
        'Macrolide step-in (500 mg Day 1, 250 mg Days 2-5) for atypical/penicillin-intolerant respiratory coverage; verify QTc risk.',
      safety_banner: 'Pharmacist / Clinician Verification Required',
    },
  ];

  const DEFAULT_ROUTE_LIST = [
    { from: 'FAC-A', to: 'FAC-B', distance_km: 14, transit_mins: 28, transit_days: 1.0, cold_chain_route: true },
    { from: 'FAC-A', to: 'FAC-C', distance_km: 9, transit_mins: 18, transit_days: 0.5, cold_chain_route: true },
    { from: 'FAC-A', to: 'FAC-D', distance_km: 18, transit_mins: 34, transit_days: 1.0, cold_chain_route: true },
    { from: 'FAC-A', to: 'FAC-E', distance_km: 46, transit_mins: 72, transit_days: 1.5, cold_chain_route: true },
    { from: 'FAC-B', to: 'FAC-C', distance_km: 11, transit_mins: 22, transit_days: 0.5, cold_chain_route: true },
    { from: 'FAC-B', to: 'FAC-D', distance_km: 21, transit_mins: 38, transit_days: 1.0, cold_chain_route: true },
    { from: 'FAC-B', to: 'FAC-E', distance_km: 52, transit_mins: 82, transit_days: 1.5, cold_chain_route: true },
    { from: 'FAC-C', to: 'FAC-D', distance_km: 16, transit_mins: 30, transit_days: 1.0, cold_chain_route: true },
    { from: 'FAC-C', to: 'FAC-E', distance_km: 38, transit_mins: 60, transit_days: 1.5, cold_chain_route: true },
    { from: 'FAC-D', to: 'FAC-E', distance_km: 42, transit_mins: 66, transit_days: 1.5, cold_chain_route: true },
  ];

  const roundTo = (val, decimals = 1) => {
    const factor = Math.pow(10, decimals);
    return Math.round((Number(val) + Number.EPSILON) * factor) / factor;
  };

  const classifyStockoutStatus = (days) => {
    if (days < 5.0) return 'Critical';
    if (days <= 10.0) return 'Warning';
    return 'Safe';
  };

  const getRouteInfo = (facA, facB, routes = DEFAULT_ROUTE_LIST) => {
    if (facA === facB) {
      return { distance_km: 0, transit_mins: 0, transit_days: 0.0, cold_chain_route: true };
    }
    const pair = [facA, facB].sort();
    const match = (routes || DEFAULT_ROUTE_LIST).find((r) => {
      const rp = [r.from, r.to].sort();
      return rp[0] === pair[0] && rp[1] === pair[1];
    });
    return match || { distance_km: 35, transit_mins: 55, transit_days: 1.0, cold_chain_route: true };
  };

  /**
   * Compute ADI, CV², demand pattern, Croston, Croston-SBA, and TSB forecasts.
   */
  const computeAdiCv2AndIntermittentForecasts = (history30d = [], alpha = 0.15, beta = 0.15) => {
    const n = history30d.length || 30;
    const nzIndices = [];
    const nzVals = [];
    for (let i = 0; i < history30d.length; i += 1) {
      if (Number(history30d[i]) > 0) {
        nzIndices.push(i);
        nzVals.push(Number(history30d[i]));
      }
    }

    if (nzVals.length === 0) {
      return {
        adi: 30.0,
        cv2: 0.0,
        pattern: 'Intermittent',
        croston: 0.0,
        croston_sba: 0.0,
        tsb: 0.0,
      };
    }

    const adi = roundTo(n / nzVals.length, 2);
    const meanNz = nzVals.reduce((a, b) => a + b, 0) / nzVals.length;
    const varNz = nzVals.reduce((a, b) => a + Math.pow(b - meanNz, 2), 0) / nzVals.length;
    const cv2 = roundTo(meanNz > 0 ? Math.pow(Math.sqrt(varNz) / meanNz, 2) : 0.0, 4);

    let pattern = 'Smooth';
    if (adi < 1.32 && cv2 < 0.49) pattern = 'Smooth';
    else if (adi < 1.32 && cv2 >= 0.49) pattern = 'Erratic';
    else if (adi >= 1.32 && cv2 < 0.49) pattern = 'Intermittent';
    else pattern = 'Lumpy';

    const intervals = [nzIndices[0] + 1];
    for (let k = 1; k < nzIndices.length; k += 1) {
      intervals.push(nzIndices[k] - nzIndices[k - 1]);
    }

    let dHat = nzVals[0];
    let pHat = intervals[0];
    for (let k = 1; k < nzVals.length; k += 1) {
      dHat = alpha * nzVals[k] + (1.0 - alpha) * dHat;
      pHat = alpha * intervals[k] + (1.0 - alpha) * pHat;
    }
    const croston = roundTo(pHat > 0 ? dHat / pHat : 0.0, 4);
    const crostonSba = roundTo((1.0 - alpha / 2.0) * croston, 4);

    let prob = 1.0 / intervals[0];
    let size = nzVals[0];
    for (const val of history30d) {
      const v = Number(val);
      if (v > 0) {
        prob = prob + beta * (1.0 - prob);
        size = size + alpha * (v - size);
      } else {
        prob = prob * (1.0 - beta);
      }
    }
    const tsb = roundTo(prob * size, 4);

    return {
      adi,
      cv2,
      pattern,
      croston,
      croston_sba: crostonSba,
      tsb,
    };
  };

  /**
   * Reconstruct raw batch rows from JSON payload or batches.json.
   */
  const extractRawBatchesFromPayload = (payload, rawBatchesJson = null) => {
    if (rawBatchesJson && Array.isArray(rawBatchesJson.batches)) {
      return rawBatchesJson.batches.map((b) => ({ ...b }));
    }
    const summaryMap = new Map();
    for (const item of payload.inventory_summary || []) {
      summaryMap.set(`${item.facility_id}::${item.medicine_id}`, item);
    }
    return (payload.batch_analytics || []).map((b) => {
      const parent = summaryMap.get(`${b.facility_id}::${b.medicine_id}`) || {};
      return {
        facility_id: b.facility_id,
        facility_name: b.facility_name,
        medicine_id: b.medicine_id,
        medicine_name: b.medicine_name,
        who_atc_code: b.who_atc_code || parent.who_atc_code || 'N/A',
        ved_class: b.ved_class || parent.ved_class || 'E',
        category: b.category,
        cold_chain_flag: b.cold_chain_flag || (b.cold_chain_required ? '2-8C' : 'Ambient'),
        cold_chain_required: Boolean(b.cold_chain_required),
        batch_id: b.batch_id,
        expiry_date: b.expiry_date || '',
        batch_stock: Number(b.batch_stock),
        expiry_days: Number(b.expiry_days),
        daily_usage: Number(b.daily_usage ?? parent.daily_usage ?? 1),
        sigma_d: Number(parent.sigma_d ?? 0.3),
        lead_time_days: Number(parent.lead_time_days ?? 4.0),
        sigma_lt: Number(parent.sigma_lt ?? 0.8),
        ordering_cost_s_inr: Number(parent.ordering_cost_s_inr ?? 200),
        holding_cost_h_inr: Number(parent.holding_cost_h_inr ?? 40),
        unit_cost_inr: Number(b.unit_cost_inr ?? parent.unit_cost_inr ?? 100),
        backorders: Number(parent.backorders ?? 0),
        open_orders: Number(parent.open_orders ?? 0),
        demand_history_30d: Array.isArray(parent.demand_history_30d) ? [...parent.demand_history_30d] : [],
      };
    });
  };

  /**
   * Parse uploaded CSV text (supports both full v2 schema and concise v1 CSVs).
   */
  const parseInventoryCsv = (csvText) => {
    const lines = csvText
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (lines.length < 2) {
      throw new Error('CSV must include header row and at least one batch row.');
    }

    const splitCsvLine = (line) => {
      const cells = [];
      let current = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (ch === '"') inQuotes = !inQuotes;
        else if (ch === ',' && !inQuotes) {
          cells.push(current.trim());
          current = '';
        } else current += ch;
      }
      cells.push(current.trim());
      return cells;
    };

    const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
    const required = [
      'facility_id',
      'facility_name',
      'medicine_id',
      'medicine_name',
      'batch_id',
      'batch_stock',
      'expiry_days',
      'daily_usage',
    ];
    for (const col of required) {
      if (!headers.includes(col)) throw new Error(`Missing required column: "${col}"`);
    }

    const batches = [];
    for (let i = 1; i < lines.length; i += 1) {
      const cols = splitCsvLine(lines[i]);
      if (cols.length < required.length) continue;
      const row = {};
      headers.forEach((h, idx) => {
        row[h] = cols[idx] ?? '';
      });

      const batchStock = Number(row.batch_stock);
      const expiryDays = Number(row.expiry_days);
      const dailyUsage = Number(row.daily_usage);
      if (Number.isNaN(batchStock) || Number.isNaN(expiryDays) || Number.isNaN(dailyUsage)) {
        throw new Error(`Invalid numeric value on CSV row ${i + 1}`);
      }

      const ccFlag = row.cold_chain_flag || (String(row.cold_chain_required).toLowerCase() === 'true' ? '2-8C' : 'Ambient');
      const histStr = (row.demand_history_30d || '').trim();
      const hist = histStr ? histStr.split('|').map((x) => Number(x)) : [];

      batches.push({
        facility_id: row.facility_id,
        facility_name: row.facility_name,
        medicine_id: row.medicine_id,
        medicine_name: row.medicine_name,
        who_atc_code: row.who_atc_code || 'N/A',
        ved_class: (row.ved_class || 'E').toUpperCase(),
        category: row.category || 'Essential Medicine',
        cold_chain_flag: ccFlag,
        cold_chain_required: ccFlag.toUpperCase() === '2-8C',
        batch_id: row.batch_id,
        expiry_date: row.expiry_date || '',
        batch_stock: Math.max(0, batchStock),
        expiry_days: Math.max(0, Math.round(expiryDays)),
        daily_usage: Math.max(0.01, dailyUsage),
        sigma_d: Number(row.sigma_d || roundTo(dailyUsage * 0.25, 2)),
        lead_time_days: Number(row.lead_time_days || 4.0),
        sigma_lt: Number(row.sigma_lt || 0.8),
        ordering_cost_s_inr: Number(row.ordering_cost_s_inr || 200),
        holding_cost_h_inr: Number(row.holding_cost_h_inr || 40),
        unit_cost_inr: Number(row.unit_cost_inr || row.unit_cost_usd || 100),
        backorders: Number(row.backorders || 0),
        open_orders: Number(row.open_orders || 0),
        demand_history_30d: hist,
      });
    }
    return batches;
  };

  /**
   * Apply What-If simulation multipliers non-destructively.
   */
  const applySimulation = (rawBatches, simConfig = {}) => {
    const {
      globalMultiplier = 1.0,
      respMultiplier = 1.0,
      emergMultiplier = 1.0,
      leadTimeDelay = 0,
    } = simConfig;

    return rawBatches.map((b) => {
      const cat = (b.category || '').toLowerCase();
      let catFactor = 1.0;
      if (cat.includes('respiratory') || cat.includes('antibiotic')) catFactor = respMultiplier;
      else if (
        cat.includes('emergency') ||
        cat.includes('fluid') ||
        cat.includes('anticoagulant') ||
        cat.includes('analgesic')
      ) {
        catFactor = emergMultiplier;
      }
      const mult = globalMultiplier * catFactor;
      return {
        ...b,
        daily_usage: roundTo(b.daily_usage * mult, 4),
        sigma_d: roundTo(b.sigma_d * mult, 4),
        lead_time_days: Math.max(1, b.lead_time_days + Number(leadTimeDelay || 0)),
        demand_history_30d: (b.demand_history_30d || []).map((v) => roundTo(v * mult, 3)),
      };
    });
  };

  /**
   * Run all 5 Clinical Supply-Chain Intelligence Engines.
   */
  const analyzeInventory = (rawBatches, options = {}) => {
    const {
      approvedTransfers = [],
      breachedFacilities = [],
      recalledBatches = [],
      forecastMode = 'sba',
      facilitiesMeta = [],
      routesMeta = DEFAULT_ROUTE_LIST,
      atcSubstitutions = DEFAULT_ATC_SUBSTITUTIONS,
      telemetryData = null,
    } = options;

    const breachedSet = new Set(breachedFacilities);
    const recalledSet = new Set(recalledBatches);
    const generatedAt = new Date().toISOString();

    // Build facility map
    const facMap = new Map();
    for (const f of facilitiesMeta || []) {
      facMap.set(f.facility_id, { ...f });
    }
    for (const row of rawBatches) {
      if (!facMap.has(row.facility_id)) {
        const idx = facMap.size;
        facMap.set(row.facility_id, {
          facility_id: row.facility_id,
          facility_name: row.facility_name,
          short_name: row.facility_id.replace('FAC-', 'Facility '),
          tier: 'Network Facility',
          cold_chain_capable: true,
          beds: 150,
          x: 20 + ((idx * 23) % 65),
          y: 25 + ((idx * 19) % 55),
        });
      }
    }
    const facilities = Array.from(facMap.values());

    // Group batches
    const grouped = new Map();
    for (const row of rawBatches) {
      const key = `${row.facility_id}::${row.medicine_id}`;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push({ ...row });
    }

    // ABC Classification
    const lineExp = [];
    for (const [key, batches] of grouped.entries()) {
      const first = batches[0];
      lineExp.push({ key, annualExp: first.daily_usage * 365.0 * first.unit_cost_inr });
    }
    lineExp.sort((a, b) => b.annualExp - a.annualExp);
    const totalAnnualExp = lineExp.reduce((s, x) => s + x.annualExp, 0) || 1.0;
    let cumExp = 0;
    const abcMap = new Map();
    lineExp.forEach((entry, idx) => {
      cumExp += entry.annualExp;
      const share = cumExp / totalAnnualExp;
      if (idx === 0 || share <= 0.70) abcMap.set(entry.key, 'A');
      else if (share <= 0.90) abcMap.set(entry.key, 'B');
      else abcMap.set(entry.key, 'C');
    });

    const settledInbound = new Map();
    for (const tr of approvedTransfers) {
      const k = `${tr.to_facility_id}::${tr.medicine_id}`;
      settledInbound.set(k, (settledInbound.get(k) || 0) + Number(tr.transfer_qty || tr.quantity || 0));
    }

    const inventorySummary = [];
    const batchAnalytics = [];

    for (const key of Array.from(grouped.keys()).sort()) {
      const batchesSorted = grouped.get(key).sort((a, b) => a.expiry_days - b.expiry_days);
      const meta = batchesSorted.find((b) => !String(b.batch_id).startsWith('TRF-')) || batchesSorted[0];
      const facId = meta.facility_id;
      const medId = meta.medicine_id;

      const abcClass = abcMap.get(key);
      const vedClass = meta.ved_class || 'E';
      const abcVedCode = `${abcClass}${vedClass}`;
      const abcVedCategory = ABC_VED_MATRIX[abcVedCode] || 'Category II';
      const { csl: cslTarget, z: zScore } = Z_BY_CATEGORY[abcVedCategory];

      const hist = meta.demand_history_30d || [];
      const fcStats = computeAdiCv2AndIntermittentForecasts(hist);

      let effectiveDaily = meta.daily_usage;
      if ((fcStats.pattern === 'Intermittent' || fcStats.pattern === 'Lumpy') && hist.length > 0) {
        effectiveDaily = Math.max(0.05, forecastMode === 'tsb' ? fcStats.tsb : fcStats.croston_sba);
      }

      const usableBatches = [];
      const lineBatchEntries = [];
      let quarantinedStock = 0;
      let usableStock = 0;
      let totalRawStock = 0;
      let expiringSoonUnits = 0;
      let totalWastageUnits = 0;

      for (const b of batchesSorted) {
        const bStock = Number(b.batch_stock);
        totalRawStock += bStock;
        const isRecalled = recalledSet.has(b.batch_id);
        const isCcBreached = Boolean(b.cold_chain_required && breachedSet.has(facId));
        const isQuarantined = isRecalled || isCcBreached;

        let quarantineReason = null;
        if (isRecalled) quarantineReason = 'Batch Recall Shield';
        else if (isCcBreached) quarantineReason = 'Cold-Chain Excursion (>8C)';

        if (isQuarantined) quarantinedStock += bStock;
        else {
          usableStock += bStock;
          usableBatches.push(b);
        }

        const expDays = Number(b.expiry_days);
        const isExpiringSoon = expDays <= 30 && bStock > 0;
        const wastageUnits =
          isExpiringSoon && !isQuarantined
            ? roundTo(Math.max(0, bStock - effectiveDaily * expDays), 1)
            : 0.0;
        const wastageValue = roundTo(wastageUnits * meta.unit_cost_inr, 2);

        if (isExpiringSoon && !isQuarantined) {
          expiringSoonUnits += bStock;
          totalWastageUnits += wastageUnits;
        }

        let expiryAction = 'Optimal Lifecycle';
        if (isQuarantined) expiryAction = `LOCKED: ${quarantineReason}`;
        else if (isExpiringSoon && wastageUnits > 0) expiryAction = 'Priority FEFO Rescue';
        else if (isExpiringSoon) expiryAction = 'FEFO Internal Rotation';

        if (bStock > 0) {
          lineBatchEntries.push({
            batch_id: b.batch_id,
            facility_id: facId,
            facility_name: meta.facility_name,
            medicine_id: medId,
            medicine_name: meta.medicine_name,
            who_atc_code: meta.who_atc_code,
            ved_class: vedClass,
            abc_ved_category: abcVedCategory,
            category: meta.category,
            cold_chain_flag: meta.cold_chain_flag,
            cold_chain_required: meta.cold_chain_required,
            batch_stock: bStock,
            expiry_date: b.expiry_date || '',
            expiry_days: expDays,
            daily_usage: meta.daily_usage,
            effective_daily_usage: roundTo(effectiveDaily, 4),
            is_expiring_soon: isExpiringSoon,
            is_quarantined: isQuarantined,
            quarantine_reason: quarantineReason,
            potential_wastage_units: wastageUnits,
            potential_wastage_value_inr: wastageValue,
            unit_cost_inr: meta.unit_cost_inr,
            expiry_recommendation: expiryAction,
            stockout_status: 'Safe',
            days_until_stockout: 0.0,
          });
        }
      }

      usableStock = roundTo(usableStock, 2);
      const daysUntilStockout =
        effectiveDaily > 0 ? roundTo(usableStock / effectiveDaily, 1) : 999.0;
      const status = classifyStockoutStatus(daysUntilStockout);
      for (const entry of lineBatchEntries) {
        entry.days_until_stockout = daysUntilStockout;
        entry.stockout_status = status;
        batchAnalytics.push(entry);
      }

      const forecast14d = [];
      for (let d = 0; d <= 14; d += 1) {
        forecast14d.push(roundTo(Math.max(0, usableStock - effectiveDaily * d), 1));
      }

      // Heizer-Render SS, ROP, Inventory Position, EOQ
      const dBar = effectiveDaily;
      const sigmaD = meta.sigma_d;
      const lt = meta.lead_time_days;
      const sigmaLt = meta.sigma_lt;
      const safetyStock = roundTo(
        zScore * Math.sqrt(lt * Math.pow(sigmaD, 2) + Math.pow(dBar, 2) * Math.pow(sigmaLt, 2)),
        2
      );
      const reorderPoint = roundTo(dBar * lt + safetyStock, 2);

      const backorders = Number(meta.backorders || 0);
      const openOrders = Number(meta.open_orders || 0);
      const invPosition = roundTo(usableStock - backorders + openOrders, 2);

      const annualDemand = dBar * 365.0;
      const sCost = meta.ordering_cost_s_inr;
      const hCost = meta.holding_cost_h_inr;
      const eoq = roundTo(Math.sqrt((2.0 * annualDemand * sCost) / Math.max(1.0, hCost)), 1);

      const needsReorder = invPosition <= reorderPoint;
      const recommendedOrderQty = needsReorder ? Math.ceil(eoq) : 0;

      let poPriority = 'Optimal';
      if (daysUntilStockout < 5.0) poPriority = 'Urgent PO';
      else if (needsReorder) poPriority = 'Scheduled PO';

      const posUsable = usableBatches.filter((b) => b.batch_stock > 0);
      const minExpiryDays =
        posUsable.length > 0
          ? Math.min(...posUsable.map((b) => b.expiry_days))
          : Math.min(...batchesSorted.map((b) => b.expiry_days));

      inventorySummary.push({
        facility_id: facId,
        facility_name: meta.facility_name,
        short_name: facMap.get(facId)?.short_name || facId,
        medicine_id: medId,
        medicine_name: meta.medicine_name,
        who_atc_code: meta.who_atc_code,
        abc_class: abcClass,
        ved_class: vedClass,
        abc_ved_code: abcVedCode,
        abc_ved_category: abcVedCategory,
        csl_target: cslTarget,
        z_score: zScore,
        category: meta.category,
        cold_chain_flag: meta.cold_chain_flag,
        cold_chain_required: meta.cold_chain_required,
        total_stock: usableStock,
        quarantined_stock: roundTo(quarantinedStock, 2),
        raw_stock: roundTo(totalRawStock, 2),
        daily_usage: meta.daily_usage,
        effective_daily_usage: roundTo(effectiveDaily, 4),
        sigma_d: sigmaD,
        lead_time_days: lt,
        sigma_lt: sigmaLt,
        demand_pattern: fcStats.pattern,
        adi: fcStats.adi,
        cv2: fcStats.cv2,
        croston: fcStats.croston,
        croston_sba: fcStats.croston_sba,
        tsb: fcStats.tsb,
        days_until_stockout: daysUntilStockout,
        status,
        min_expiry_days: minExpiryDays,
        expiring_soon_units: roundTo(expiringSoonUnits, 1),
        potential_wastage_units: roundTo(totalWastageUnits, 1),
        potential_wastage_value_inr: roundTo(totalWastageUnits * meta.unit_cost_inr, 2),
        safety_stock: safetyStock,
        reorder_point: reorderPoint,
        eoq,
        backorders,
        open_orders: openOrders,
        inventory_position: invPosition,
        settled_transfers_received: roundTo(settledInbound.get(key) || 0, 1),
        recommended_order_qty: recommendedOrderQty,
        needs_reorder: needsReorder,
        po_priority: poPriority,
        unit_cost_inr: meta.unit_cost_inr,
        ordering_cost_s_inr: sCost,
        holding_cost_h_inr: hCost,
        estimated_po_cost_inr: roundTo(recommendedOrderQty * meta.unit_cost_inr, 2),
        forecast_14d: forecast14d,
        batches: batchesSorted
          .filter((b) => b.batch_stock > 0)
          .map((b) => ({
            batch_id: b.batch_id,
            batch_stock: b.batch_stock,
            expiry_days: b.expiry_days,
            expiry_date: b.expiry_date || '',
            is_quarantined:
              recalledSet.has(b.batch_id) ||
              (b.cold_chain_required && breachedSet.has(facId)),
          })),
      });
    }

    // Engine 3: Constrained FEFO Batch-Level Redistribution
    const byMedicine = new Map();
    for (const item of inventorySummary) {
      if (!byMedicine.has(item.medicine_id)) byMedicine.set(item.medicine_id, []);
      byMedicine.get(item.medicine_id).push(item);
    }

    const redistributionRecommendations = [];

    for (const [medId, items] of byMedicine.entries()) {
      const receivers = items
        .filter((it) => it.days_until_stockout < 10.0)
        .sort((a, b) => a.days_until_stockout - b.days_until_stockout);

      const donors = items.filter(
        (it) =>
          it.days_until_stockout > 12.0 &&
          it.total_stock - 10.0 * it.effective_daily_usage >= 2.0
      );

      const donorState = new Map();
      for (const d of donors) {
        const safetyFloor = 10.0 * d.effective_daily_usage;
        const availableSurplus = Math.floor(Math.max(0, d.total_stock - safetyFloor));
        const usableList = d.batches
          .filter((b) => !b.is_quarantined && b.batch_stock > 0)
          .map((b) => ({ ...b }))
          .sort((a, b) => a.expiry_days - b.expiry_days);
        donorState.set(d.facility_id, {
          item: d,
          surplusRemaining: availableSurplus,
          batches: usableList,
        });
      }

      for (const r of receivers) {
        const targetStock = 16.0 * r.effective_daily_usage;
        let needRemaining = Math.ceil(Math.max(0, targetStock - r.total_stock));
        if (needRemaining < 2) continue;

        let recvCoverDays = r.days_until_stockout;
        let cumulativeReceived = 0;
        const destCce = facMap.get(r.facility_id)?.cce || {};
        const currVol = destCce.current_volume_liters;
        const reqVol = destCce.required_5yr_volume_liters;
        const coldChainCapacityWarning = Boolean(
          r.cold_chain_required && currVol != null && reqVol != null && currVol < reqVol
        );

        while (needRemaining >= 2) {
          let bestCandidate = null;
          let bestScore = -1;

          for (const [dFacId, dInfo] of donorState.entries()) {
            if (dInfo.surplusRemaining < 2) continue;
            const dItem = dInfo.item;
            const route = getRouteInfo(dFacId, r.facility_id, routesMeta);
            const transitDays = Number(route.transit_days ?? 1.0);

            let chosenBatch = null;
            let maxSafeForBatch = 0;
            for (const b of dInfo.batches) {
              if (b.batch_stock < 2) continue;
              if (transitDays >= b.expiry_days) continue;
              const remShelf = b.expiry_days - transitDays;
              const consumableCap = Math.floor(
                Math.max(0, r.effective_daily_usage * Math.max(0, remShelf - recvCoverDays))
              );
              if (consumableCap >= 2) {
                chosenBatch = b;
                maxSafeForBatch = consumableCap;
                break;
              }
            }

            if (!chosenBatch) continue;

            const baseUrgency =
              37.0 * Math.max(0, Math.min(1, (10.0 - r.days_until_stockout) / 10.0));
            const criticalBoost = r.days_until_stockout < 5.0 ? 8.0 : 0.0;
            const urgencyScore = Math.min(45.0, baseUrgency + criticalBoost);

            const expiryScore =
              chosenBatch.expiry_days <= 30
                ? 18.0 + 12.0 * Math.max(0, Math.min(1, (30.0 - chosenBatch.expiry_days) / 30.0))
                : 6.0;

            const distFactor = Math.max(0, 1.0 - route.distance_km / 80.0);
            const ccOk =
              !r.cold_chain_required ||
              (!breachedSet.has(dFacId) && !breachedSet.has(r.facility_id) && route.cold_chain_route);
            if (r.cold_chain_required && !ccOk) continue;

            const logisticsScore = 25.0 * distFactor * (ccOk ? 1.0 : 0.0);
            const totalScore = roundTo(
              Math.min(100.0, urgencyScore + expiryScore + logisticsScore),
              1
            );

            if (totalScore > bestScore) {
              bestScore = totalScore;
              bestCandidate = {
                dFacId,
                dInfo,
                chosenBatch,
                maxSafeForBatch,
                route,
                urgencyScore: roundTo(urgencyScore, 1),
                expiryScore: roundTo(expiryScore, 1),
                logisticsScore: roundTo(logisticsScore, 1),
                ccOk,
              };
            }
          }

          if (!bestCandidate) break;

          const {
            dFacId,
            dInfo,
            chosenBatch,
            maxSafeForBatch,
            route,
            urgencyScore,
            expiryScore,
            logisticsScore,
            ccOk,
          } = bestCandidate;
          const dItem = dInfo.item;

          const transferQty = Math.floor(
            Math.min(
              needRemaining,
              dInfo.surplusRemaining,
              Math.floor(chosenBatch.batch_stock),
              maxSafeForBatch
            )
          );
          if (transferQty < 2) break;

          const donorExpDays = chosenBatch.expiry_days;
          const donorConsumable = dItem.effective_daily_usage * donorExpDays;
          const wastageBefore =
            donorExpDays <= 30 ? Math.max(0, chosenBatch.batch_stock - donorConsumable) : 0.0;
          const wastageAfter =
            donorExpDays <= 30
              ? Math.max(0, chosenBatch.batch_stock - transferQty - donorConsumable)
              : 0.0;
          const expiryUnitsRescued = roundTo(Math.max(0, wastageBefore - wastageAfter), 1);
          const valueSavedInr = roundTo(expiryUnitsRescued * dItem.unit_cost_inr, 2);

          cumulativeReceived += transferQty;
          const recvDaysAfter = roundTo(
            (r.total_stock + cumulativeReceived) / r.effective_daily_usage,
            1
          );
          const donorDaysAfter = roundTo(
            (dItem.total_stock - transferQty) / dItem.effective_daily_usage,
            1
          );

          const recId = `TRF-${medId}-${chosenBatch.batch_id}-TO-${r.facility_id.slice(-1)}`;

          redistributionRecommendations.push({
            recommendation_id: recId,
            medicine_id: medId,
            medicine_name: r.medicine_name,
            who_atc_code: r.who_atc_code,
            abc_ved_category: r.abc_ved_category,
            category: r.category,
            cold_chain_required: r.cold_chain_required,
            cold_chain_verified: ccOk,
            cold_chain_capacity_warning: coldChainCapacityWarning,
            from_facility_id: dFacId,
            from_facility_name: dItem.facility_name,
            from_short_name: dItem.short_name,
            to_facility_id: r.facility_id,
            to_facility_name: r.facility_name,
            to_short_name: r.short_name,
            donor_batch_id: chosenBatch.batch_id,
            donor_min_expiry_days: donorExpDays,
            transfer_qty: transferQty,
            distance_km: route.distance_km,
            transit_mins: route.transit_mins,
            transit_days: route.transit_days,
            optimization_score: bestScore,
            score_breakdown: {
              urgency: urgencyScore,
              expiry_rescue: expiryScore,
              logistics_cold_chain: logisticsScore,
            },
            receiver_days_before: r.days_until_stockout,
            receiver_days_after: recvDaysAfter,
            donor_days_before: dItem.days_until_stockout,
            donor_days_after: donorDaysAfter,
            expiry_units_rescued: expiryUnitsRescued,
            value_saved_inr: valueSavedInr,
            priority: r.days_until_stockout < 5.0 ? 'Critical' : 'High',
            requires_biometric_auth:
              r.abc_ved_category === 'Category I' || r.cold_chain_required,
            counterfactual: {
              without_action: {
                receiver_stockout_days: r.days_until_stockout,
                donor_batch_wastage_units: roundTo(wastageBefore, 1),
                donor_batch_wastage_inr: roundTo(wastageBefore * dItem.unit_cost_inr, 2),
              },
              with_ai_transfer: {
                receiver_cover_days: recvDaysAfter,
                donor_batch_wastage_after_units: roundTo(wastageAfter, 1),
                expiry_rescued_units: expiryUnitsRescued,
                value_saved_inr: valueSavedInr,
              },
            },
          });

          chosenBatch.batch_stock -= transferQty;
          dInfo.surplusRemaining -= transferQty;
          needRemaining -= transferQty;
          recvCoverDays = recvDaysAfter;
        }
      }
    }

    redistributionRecommendations.sort(
      (a, b) =>
        b.optimization_score - a.optimization_score ||
        a.receiver_days_before - b.receiver_days_before
    );

    // Engine 4: WHO ATC Emergency Substitutions
    const subByPrimary = new Map();
    for (const sub of atcSubstitutions || []) {
      if (!subByPrimary.has(sub.primary_medicine_id)) subByPrimary.set(sub.primary_medicine_id, []);
      subByPrimary.get(sub.primary_medicine_id).push(sub);
    }
    const summaryLookup = new Map(
      inventorySummary.map((it) => [`${it.facility_id}::${it.medicine_id}`, it])
    );
    const atcSubstitutionAlerts = [];

    for (const item of inventorySummary) {
      if (item.days_until_stockout < 1.0) {
        const matchingRecs = redistributionRecommendations.filter(
          (rec) =>
            rec.to_facility_id === item.facility_id && rec.medicine_id === item.medicine_id
        );
        const minTransitDays =
          matchingRecs.length > 0
            ? Math.min(...matchingRecs.map((r) => r.transit_days))
            : 99.0;
        if (minTransitDays > 1.0) {
          for (const sub of subByPrimary.get(item.medicine_id) || []) {
            const localSub = summaryLookup.get(
              `${item.facility_id}::${sub.substitute_medicine_id}`
            );
            const localUnits = localSub ? localSub.total_stock : 0.0;
            const localCover = localSub ? localSub.days_until_stockout : 0.0;
            if (localUnits > 0) {
              atcSubstitutionAlerts.push({
                alert_id: `ATC-${item.facility_id}-${item.medicine_id}`,
                facility_id: item.facility_id,
                facility_name: item.facility_name,
                short_name: item.short_name,
                primary_medicine_id: item.medicine_id,
                primary_name: item.medicine_name,
                primary_atc: sub.primary_atc,
                primary_cover_days: item.days_until_stockout,
                shortest_transfer_transit_days:
                  matchingRecs.length > 0 ? minTransitDays : null,
                substitute_medicine_id: sub.substitute_medicine_id,
                substitute_name: sub.substitute_name,
                substitute_atc: sub.substitute_atc,
                atc_level4_group: sub.atc_level4_group,
                local_substitute_stock: localUnits,
                local_substitute_cover_days: localCover,
                ddd_primary: sub.ddd_primary,
                ddd_substitute: sub.ddd_substitute,
                conversion_note: sub.conversion_note,
                safety_banner: sub.safety_banner,
              });
            }
          }
        }
      }
    }

    // Engine 5: Explainable AI Insights
    const aiInsights = redistributionRecommendations.slice(0, 10).map((rec) => {
      const severity = rec.receiver_days_before < 5.0 ? 'critical' : 'warning';
      const cf = rec.counterfactual;
      const pqsNote = rec.cold_chain_capacity_warning
        ? ` PQS Cold-Chain Alert: ${rec.to_short_name} 2–8°C CCE volume below 5-yr GAPS capacity.`
        : '';
      return {
        id: `AI-${rec.recommendation_id}`,
        category: 'Smart Redistribution',
        severity,
        medicine_id: rec.medicine_id,
        medicine_name: rec.medicine_name,
        facility_id: rec.to_facility_id,
        title: `Transfer ${rec.transfer_qty}u ${rec.medicine_name} (Batch ${rec.donor_batch_id}): ${rec.from_short_name} → ${rec.to_short_name}`,
        root_cause: `${rec.to_facility_name} holds ${rec.receiver_days_before}d cover (${rec.abc_ved_category}); ${rec.from_facility_name} holds ${rec.donor_days_before}d cover with Batch ${rec.donor_batch_id} (${rec.donor_min_expiry_days}d shelf life).`,
        impact: `Without action: stockout at ${rec.to_short_name} in ${rec.receiver_days_before}d and ${cf.without_action.donor_batch_wastage_units}u expiry wastage (₹${cf.without_action.donor_batch_wastage_inr.toLocaleString('en-IN')}).`,
        recommended_action: `Dispatch ${rec.transfer_qty}u over ${rec.distance_km} km (${rec.transit_days}d transit). Result: ${rec.to_short_name} rises ${rec.receiver_days_before}d → ${rec.receiver_days_after}d; rescues ${rec.expiry_units_rescued}u (₹${rec.value_saved_inr.toLocaleString('en-IN')}).${pqsNote}`,
        counterfactual: cf,
        score: rec.optimization_score,
        recommendation_id: rec.recommendation_id,
      };
    });

    const totalNetworkUnits = inventorySummary.reduce((s, it) => s + it.total_stock, 0);
    const totalWastageUnits = roundTo(
      batchAnalytics.reduce((s, b) => s + b.potential_wastage_units, 0),
      1
    );
    const totalWastageInr = roundTo(
      batchAnalytics.reduce((s, b) => s + b.potential_wastage_value_inr, 0),
      2
    );
    const totalInvValueInr = inventorySummary.reduce(
      (s, it) => s + it.total_stock * it.unit_cost_inr,
      0
    );
    const annualCogsInr = inventorySummary.reduce(
      (s, it) => s + it.effective_daily_usage * 365.0 * it.unit_cost_inr,
      0
    );
    const avgMos = roundTo(
      inventorySummary.reduce((s, it) => s + it.days_until_stockout, 0) /
        Math.max(1, inventorySummary.length) /
        30.0,
      2
    );
    const fillRate = roundTo(
      (inventorySummary.filter((it) => it.total_stock > 0 && it.backorders === 0).length /
        Math.max(1, inventorySummary.length)) *
        100.0,
      1
    );
    const wastageRate = roundTo(
      (totalWastageUnits / Math.max(1.0, totalNetworkUnits)) * 100.0,
      2
    );
    const invTurnover = roundTo(annualCogsInr / Math.max(1.0, totalInvValueInr), 2);

    const kpis = {
      total_facilities: facilities.length,
      total_medicines: new Set(inventorySummary.map((it) => it.medicine_id)).size,
      total_batches: batchAnalytics.length,
      critical_stockouts: inventorySummary.filter((it) => it.status === 'Critical').length,
      warning_stockouts: inventorySummary.filter((it) => it.status === 'Warning').length,
      safe_items: inventorySummary.filter((it) => it.status === 'Safe').length,
      expiring_batches_30d: batchAnalytics.filter((b) => b.is_expiring_soon).length,
      quarantined_batches: batchAnalytics.filter((b) => b.is_quarantined).length,
      potential_wastage_units: totalWastageUnits,
      potential_wastage_value_inr: totalWastageInr,
      recommended_transfers_count: redistributionRecommendations.length,
      rescuable_value_inr: roundTo(
        redistributionRecommendations.reduce((s, r) => s + r.value_saved_inr, 0),
        2
      ),
      atc_substitutions_count: atcSubstitutionAlerts.length,
      procurement_items_needed: inventorySummary.filter((it) => it.needs_reorder).length,
      estimated_procurement_inr: roundTo(
        inventorySummary
          .filter((it) => it.needs_reorder)
          .reduce((s, it) => s + it.estimated_po_cost_inr, 0),
        2
      ),
      ghsc_psm: {
        months_of_stock: avgMos,
        order_fill_rate_pct: fillRate,
        on_time_delivery_pct: breachedSet.size === 0 ? 94.6 : 86.2,
        wastage_rate_pct: wastageRate,
        inventory_turnover: invTurnover,
      },
    };

    return {
      metadata: {
        project: 'Project MedSupply',
        version: '2.0.0',
        generated_at: generatedAt,
        forecast_mode: forecastMode,
        currency: 'INR',
      },
      facilities,
      routes: routesMeta || DEFAULT_ROUTE_LIST,
      cold_chain_telemetry: telemetryData,
      kpis,
      inventory_summary: inventorySummary,
      batch_analytics: batchAnalytics,
      redistribution_recommendations: redistributionRecommendations,
      atc_substitution_alerts: atcSubstitutionAlerts,
      ai_insights: aiInsights,
      approved_transfers: approvedTransfers,
      breached_facilities: Array.from(breachedSet).sort(),
      recalled_batches: Array.from(recalledSet).sort(),
    };
  };

  /**
   * Execute FEFO transfer from exact donor_batch_id, preserving arrival shelf life.
   */
  const executeTransfer = (rawBatches, recommendation) => {
    const updatedBatches = rawBatches.map((b) => ({ ...b }));
    const donorBatch = updatedBatches.find(
      (b) =>
        b.facility_id === recommendation.from_facility_id &&
        b.medicine_id === recommendation.medicine_id &&
        b.batch_id === recommendation.donor_batch_id &&
        b.batch_stock > 0
    );

    const receiverTemplate = updatedBatches.find(
      (b) =>
        b.facility_id === recommendation.to_facility_id &&
        b.medicine_id === recommendation.medicine_id
    );

    const qty = Number(recommendation.transfer_qty);
    const transitDays = Number(recommendation.transit_days || 1.0);
    if (donorBatch) {
      const taken = Math.min(donorBatch.batch_stock, qty);
      donorBatch.batch_stock = roundTo(donorBatch.batch_stock - taken, 2);
      const baseMeta = receiverTemplate || donorBatch;
      const arrivalExpiryDays = Math.max(1, Math.round(donorBatch.expiry_days - transitDays));

      updatedBatches.push({
        ...baseMeta,
        facility_id: recommendation.to_facility_id,
        facility_name: recommendation.to_facility_name,
        batch_id: `TRF-${donorBatch.batch_id}`,
        batch_stock: taken,
        expiry_days: arrivalExpiryDays,
      });
    }

    const transferRecord = {
      transfer_id: `${recommendation.recommendation_id}-${Date.now().toString().slice(-5)}`,
      timestamp: new Date().toISOString(),
      medicine_id: recommendation.medicine_id,
      medicine_name: recommendation.medicine_name,
      donor_batch_id: recommendation.donor_batch_id,
      from_facility_id: recommendation.from_facility_id,
      from_short_name: recommendation.from_short_name,
      to_facility_id: recommendation.to_facility_id,
      to_short_name: recommendation.to_short_name,
      transfer_qty: qty,
      distance_km: recommendation.distance_km,
      transit_days: transitDays,
      optimization_score: recommendation.optimization_score,
      expiry_units_rescued: recommendation.expiry_units_rescued,
      value_saved_inr: recommendation.value_saved_inr,
      receiver_days_before: recommendation.receiver_days_before,
      receiver_days_after: recommendation.receiver_days_after,
    };

    return { updatedBatches, transferRecord };
  };

  global.MedSupplyEngine = {
    getRouteInfo,
    computeAdiCv2AndIntermittentForecasts,
    extractRawBatchesFromPayload,
    parseInventoryCsv,
    applySimulation,
    analyzeInventory,
    executeTransfer,
  };
})(window);
