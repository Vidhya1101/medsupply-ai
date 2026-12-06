/**
 * Project MedSupply — Chart.js + Native HTML5 Canvas Fallback & SVG Network Topology
 */

(function (global) {
  'use strict';

  let forecastChartInstance = null;
  let telemetryChartInstance = null;

  const FACILITY_PALETTE = {
    'FAC-A': '#3b82f6',
    'FAC-B': '#10b981',
    'FAC-C': '#f59e0b',
    'FAC-D': '#ef4444',
    'FAC-E': '#a855f7',
  };

  /**
   * Native HTML5 <canvas> fallback multi-line chart when Chart.js CDN is unavailable (offline mode).
   */
  const drawNativeCanvasLines = (canvasEl, labels, seriesList, yTitle = 'Units', refLines = []) => {
    const dpr = window.devicePixelRatio || 1;
    const width = canvasEl.clientWidth || 600;
    const height = canvasEl.clientHeight || 280;
    canvasEl.width = width * dpr;
    canvasEl.height = height * dpr;

    const ctx = canvasEl.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const pad = { top: 20, right: 20, bottom: 42, left: 48 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const allVals = seriesList.flatMap((s) => s.data).concat(refLines.map((r) => r.value));
    const minY = 0;
    const maxY = Math.max(10, ...allVals) * 1.1;

    // Grid
    ctx.strokeStyle = 'rgba(30, 32, 40, 0.8)';
    ctx.lineWidth = 1;
    ctx.font = '10px JetBrains Mono, monospace';
    ctx.fillStyle = '#6b7280';

    for (let i = 0; i <= 4; i += 1) {
      const yVal = minY + ((maxY - minY) * i) / 4;
      const y = pad.top + plotH - (plotH * i) / 4;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(width - pad.right, y);
      ctx.stroke();
      ctx.fillText(yVal.toFixed(0), 6, y + 3);
    }

    // X labels
    const step = Math.max(1, Math.floor(labels.length / 6));
    labels.forEach((lbl, idx) => {
      if (idx % step === 0 || idx === labels.length - 1) {
        const x = pad.left + (plotW * idx) / Math.max(1, labels.length - 1);
        ctx.fillText(lbl, x - 12, height - 22);
      }
    });

    // Reference lines
    refLines.forEach((rl) => {
      const y = pad.top + plotH - ((rl.value - minY) / (maxY - minY)) * plotH;
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = rl.color || '#ef4444';
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(width - pad.right, y);
      ctx.stroke();
      ctx.restore();
    });

    // Series
    seriesList.forEach((s) => {
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width || 2;
      ctx.beginPath();
      s.data.forEach((v, idx) => {
        const x = pad.left + (plotW * idx) / Math.max(1, labels.length - 1);
        const y = pad.top + plotH - ((v - minY) / (maxY - minY)) * plotH;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    });

    // Offline indicator
    ctx.fillStyle = '#9ca3af';
    ctx.fillText(`${yTitle} (Native Canvas Fallback)`, pad.left, 12);
  };

  /**
   * 14-Day Predictive Stockout Forecast Chart.
   */
  const renderForecastChart = (canvasEl, intelligence, selectedMedicineId) => {
    if (!canvasEl) return;

    const items = (intelligence.inventory_summary || []).filter(
      (it) => it.medicine_id === selectedMedicineId
    );
    const labels = Array.from({ length: 15 }, (_, d) => (d === 0 ? 'Today' : `D${d}`));

    if (typeof Chart === 'undefined') {
      if (forecastChartInstance) {
        forecastChartInstance = null;
      }
      drawNativeCanvasLines(
        canvasEl,
        labels,
        items.map((it) => ({
          label: it.short_name,
          data: it.forecast_14d,
          color: FACILITY_PALETTE[it.facility_id] || '#3b82f6',
          width: it.status === 'Critical' ? 3 : 2,
        })),
        'Projected Units',
        [{ value: 0, color: '#ef4444' }]
      );
      return;
    }

    const datasets = items.map((it) => {
      const color = FACILITY_PALETTE[it.facility_id] || '#3b82f6';
      return {
        label: `${it.short_name} (${it.days_until_stockout}d)`,
        data: it.forecast_14d,
        borderColor: color,
        backgroundColor: `${color}18`,
        borderWidth: it.status === 'Critical' ? 3 : 2,
        pointRadius: (ctx) => (ctx.dataIndex === 0 || it.forecast_14d[ctx.dataIndex] === 0 ? 4 : 2),
        pointBackgroundColor: color,
        tension: 0.18,
        fill: false,
      };
    });

    datasets.push({
      label: 'Stockout Floor (0 units)',
      data: Array(15).fill(0),
      borderColor: 'rgba(239, 68, 68, 0.55)',
      borderWidth: 1.2,
      borderDash: [5, 5],
      pointRadius: 0,
      fill: false,
    });

    if (forecastChartInstance) {
      forecastChartInstance.data.labels = labels;
      forecastChartInstance.data.datasets = datasets;
      forecastChartInstance.update('none');
      return;
    }

    forecastChartInstance = new Chart(canvasEl, {
      type: 'line',
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            position: 'bottom',
            labels: { color: '#9ca3af', usePointStyle: true, boxWidth: 8, padding: 12, font: { size: 11 } },
          },
          tooltip: {
            backgroundColor: '#0b0b0f',
            titleColor: '#f3f4f6',
            bodyColor: '#d1d5db',
            borderColor: '#1e2028',
            borderWidth: 1,
          },
        },
        scales: {
          x: { grid: { color: 'rgba(30, 32, 40, 0.6)' }, ticks: { color: '#6b7280', font: { size: 10 } } },
          y: {
            beginAtZero: true,
            grid: { color: 'rgba(30, 32, 40, 0.6)' },
            ticks: { color: '#6b7280', font: { size: 10 } },
          },
        },
      },
    });
  };

  /**
   * 72-Hour Cold-Chain 2-8°C CCE Telemetry Chart.
   */
  const renderColdChainTelemetryChart = (canvasEl, intelligence) => {
    if (!canvasEl) return;
    const telemetry = intelligence.cold_chain_telemetry || {};
    const labels = telemetry.labels_hours || [];
    const breachedSet = new Set(intelligence.breached_facilities || []);
    const facMap = new Map((intelligence.facilities || []).map((f) => [f.facility_id, f]));

    const series = Object.entries(telemetry.facilities || {}).map(([facId, info]) => {
      const isBreached = breachedSet.has(facId);
      const temps = isBreached
        ? info.temps_c.map((t, idx) => (idx >= info.temps_c.length - 5 ? Number((t + 6.4).toFixed(1)) : t))
        : info.temps_c;
      return {
        facId,
        label: `${facMap.get(facId)?.short_name || facId}${isBreached ? ' (BREACH >8°C)' : ''}`,
        data: temps,
        color: isBreached ? '#ef4444' : FACILITY_PALETTE[facId] || '#3b82f6',
        width: isBreached ? 3 : 2,
      };
    });

    if (typeof Chart === 'undefined') {
      drawNativeCanvasLines(canvasEl, labels, series, 'Temperature °C', [
        { value: 8.0, color: '#ef4444' },
        { value: 2.0, color: '#3b82f6' },
      ]);
      return;
    }

    const datasets = [
      ...series.map((s) => ({
        label: s.label,
        data: s.data,
        borderColor: s.color,
        borderWidth: s.width,
        pointRadius: 2,
        tension: 0.25,
        fill: false,
      })),
      {
        label: 'Max Safe Limit (8.0°C)',
        data: Array(labels.length).fill(8.0),
        borderColor: 'rgba(239, 68, 68, 0.75)',
        borderDash: [6, 4],
        borderWidth: 1.5,
        pointRadius: 0,
        fill: false,
      },
      {
        label: 'Min Safe Limit (2.0°C)',
        data: Array(labels.length).fill(2.0),
        borderColor: 'rgba(59, 130, 246, 0.65)',
        borderDash: [6, 4],
        borderWidth: 1.2,
        pointRadius: 0,
        fill: false,
      },
    ];

    if (telemetryChartInstance) {
      telemetryChartInstance.data.labels = labels;
      telemetryChartInstance.data.datasets = datasets;
      telemetryChartInstance.update('none');
      return;
    }

    telemetryChartInstance = new Chart(canvasEl, {
      type: 'line',
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            position: 'bottom',
            labels: { color: '#9ca3af', usePointStyle: true, boxWidth: 8, padding: 10, font: { size: 11 } },
          },
          tooltip: {
            backgroundColor: '#0b0b0f',
            titleColor: '#f3f4f6',
            bodyColor: '#d1d5db',
            borderColor: '#1e2028',
            borderWidth: 1,
          },
        },
        scales: {
          x: { grid: { color: 'rgba(30, 32, 40, 0.6)' }, ticks: { color: '#6b7280', font: { size: 10 } } },
          y: {
            min: 0,
            max: 14,
            grid: { color: 'rgba(30, 32, 40, 0.6)' },
            ticks: { color: '#6b7280', font: { size: 10 }, callback: (v) => `${v}°C` },
          },
        },
      },
    });
  };

  /**
   * Interactive SVG Facility Network Topology Map.
   */
  const renderNetworkTopology = (svgEl, intelligence) => {
    if (!svgEl) return;
    const facilities = intelligence.facilities || [];
    const routes = intelligence.routes || [];
    const summary = intelligence.inventory_summary || [];
    const topRecs = (intelligence.redistribution_recommendations || []).slice(0, 6);
    const breachedSet = new Set(intelligence.breached_facilities || []);

    const facById = new Map(facilities.map((f) => [f.facility_id, f]));
    const facStats = new Map();

    for (const f of facilities) {
      const rows = summary.filter((s) => s.facility_id === f.facility_id);
      const crit = rows.filter((r) => r.status === 'Critical').length;
      const warn = rows.filter((r) => r.status === 'Warning').length;
      const isBreached = breachedSet.has(f.facility_id);
      let health = 'Safe';
      if (crit > 0 || isBreached) health = 'Critical';
      else if (warn > 0) health = 'Warning';
      facStats.set(f.facility_id, { crit, warn, isBreached, health });
    }

    const activeRoutes = new Set(
      topRecs.map((r) => [r.from_facility_id, r.to_facility_id].sort().join('|'))
    );

    const parts = [
      `<defs>
        <marker id="arrowBlue" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="3.5" markerHeight="3.5" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#3b82f6" />
        </marker>
      </defs>`,
    ];

    for (const rt of routes) {
      const a = facById.get(rt.from);
      const b = facById.get(rt.to);
      if (!a || !b) continue;
      const isActive = activeRoutes.has([rt.from, rt.to].sort().join('|'));
      parts.push(
        `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${
          isActive ? 'rgba(59,130,246,0.28)' : 'rgba(30,32,40,0.9)'
        }" stroke-width="${isActive ? '0.65' : '0.4'}" />`
      );
      if (isActive) {
        parts.push(
          `<text x="${(a.x + b.x) / 2}" y="${(a.y + b.y) / 2 - 1.2}" text-anchor="middle" fill="#60a5fa" font-size="2.2" font-family="JetBrains Mono, monospace">${rt.distance_km}km</text>`
        );
      }
    }

    for (const rec of topRecs.slice(0, 4)) {
      const from = facById.get(rec.from_facility_id);
      const to = facById.get(rec.to_facility_id);
      if (!from || !to) continue;
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const len = Math.hypot(dx, dy) || 1;
      const pad = 4.5;
      parts.push(
        `<line x1="${(from.x + (dx / len) * pad).toFixed(1)}" y1="${(from.y + (dy / len) * pad).toFixed(1)}" x2="${(to.x - (dx / len) * pad).toFixed(1)}" y2="${(to.y - (dy / len) * pad).toFixed(1)}" stroke="#3b82f6" stroke-width="0.75" class="route-flow-active" marker-end="url(#arrowBlue)" />`
      );
    }

    for (const f of facilities) {
      const st = facStats.get(f.facility_id);
      const nodeColor =
        st.health === 'Critical' ? '#ef4444' : st.health === 'Warning' ? '#f59e0b' : '#10b981';

      parts.push(`
        <g class="cursor-pointer" data-fac-node="${f.facility_id}">
          <circle cx="${f.x}" cy="${f.y}" r="5.8" fill="${nodeColor}18" stroke="${nodeColor}" stroke-width="0.5" opacity="0.75" />
          <circle cx="${f.x}" cy="${f.y}" r="3.6" fill="#0b0b0f" stroke="${nodeColor}" stroke-width="0.85" />
          <text x="${f.x}" y="${f.y + 0.9}" text-anchor="middle" fill="#f9fafb" font-size="2.6" font-weight="700">${f.facility_id.replace('FAC-', '')}</text>
          <rect x="${f.x - 14}" y="${f.y + 5.2}" width="28" height="5.8" rx="1.4" fill="#0b0b0f" stroke="#1e2028" stroke-width="0.35" />
          <text x="${f.x}" y="${f.y + 8.8}" text-anchor="middle" fill="#e5e7eb" font-size="2.1" font-weight="600">${f.short_name} (${st.crit}C${st.isBreached ? ' BREACH' : ''})</text>
          <title>${f.facility_name} — ${st.crit} Critical, ${st.warn} Warning${st.isBreached ? ' | COLD-CHAIN BREACH' : ''}</title>
        </g>
      `);
    }

    svgEl.innerHTML = parts.join('\n');
  };

  const renderDistanceMatrix = (containerEl, intelligence) => {
    if (!containerEl) return;
    const facilities = intelligence.facilities || [];
    const routes = intelligence.routes || [];
    const getInfo = (a, b) => global.MedSupplyEngine.getRouteInfo(a, b, routes);

    let html = `<table class="w-full text-[11px] border-collapse">
      <thead><tr class="border-b border-[#1e2028] text-gray-400">
        <th class="py-2 px-2 text-left">Facility</th>
        ${facilities.map((f) => `<th class="py-2 px-2 text-center">${f.short_name}</th>`).join('')}
      </tr></thead><tbody class="divide-y divide-[#1e2028]">`;

    for (const fRow of facilities) {
      html += `<tr><td class="py-2 px-2 font-medium text-gray-200 whitespace-nowrap">${fRow.short_name}</td>`;
      for (const fCol of facilities) {
        if (fRow.facility_id === fCol.facility_id) {
          html += `<td class="py-2 px-2 text-center text-gray-600 font-mono-num">—</td>`;
        } else {
          const info = getInfo(fRow.facility_id, fCol.facility_id);
          html += `<td class="py-2 px-2 text-center font-mono-num">
            <div class="text-gray-200">${info.distance_km}km</div>
            <div class="text-[10px] text-gray-500">${info.transit_days}d (${info.transit_mins}m)</div>
          </td>`;
        }
      }
      html += `</tr>`;
    }
    html += `</tbody></table>`;
    containerEl.innerHTML = html;
  };

  global.MedSupplyCharts = {
    renderForecastChart,
    renderColdChainTelemetryChart,
    renderNetworkTopology,
    renderDistanceMatrix,
  };
})(window);
