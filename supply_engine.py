#!/usr/bin/env python3
"""
Project MedSupply — Clinical Supply-Chain & Intelligence Engine
Pure Python 3 standard library implementation of:
  1. ABC-VED Matrix Classification (99% / 95% / 90% CSL)
  2. Statistical Demand Forecasting (ADI/CV², Croston, Croston-SBA, TSB, Heizer-Render SS/ROP/EOQ)
  3. Constrained FEFO Batch Rescue & Cold-Chain Breach Guard
  4. WHO ATC Level-4 Emergency Substitution & Batch Recall Shield
  5. Explainable AI Counterfactuals, GHSC-PSM KPIs, GS1 & SHA-256 Audit Helpers
"""

from __future__ import annotations

import csv
import datetime
import hashlib
import json
import math
import re
from collections import defaultdict
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
INPUT_CSV = DATA_DIR / "hospital_inventory.csv"
FACILITIES_JSON = DATA_DIR / "facilities.json"
ATC_JSON = DATA_DIR / "atc_substitutes.json"
TELEMETRY_JSON = DATA_DIR / "cold_chain_telemetry.json"
OUTPUT_JSON = DATA_DIR / "inventory_intelligence.json"
OUTPUT_JS = DATA_DIR / "inventory_intelligence.js"

Z_BY_CATEGORY = {
    "Category I": (0.99, 2.326),
    "Category II": (0.95, 1.645),
    "Category III": (0.90, 1.28),
}

ABC_VED_MATRIX = {
    "AV": "Category I",
    "AE": "Category I",
    "AD": "Category I",
    "BV": "Category I",
    "CV": "Category I",
    "BE": "Category II",
    "CE": "Category II",
    "BD": "Category II",
    "CD": "Category III",
}


def load_json_file(path: Path, default: Any) -> Any:
    if path.exists():
        with path.open("r", encoding="utf-8") as handle:
            return json.load(handle)
    return default


def load_facilities_network() -> tuple[dict[str, dict[str, Any]], dict[tuple[str, str], dict[str, Any]]]:
    data = load_json_file(FACILITIES_JSON, {"facilities": [], "routes": []})
    fac_map = {f["facility_id"]: f for f in data.get("facilities", [])}
    route_map: dict[tuple[str, str], dict[str, Any]] = {}
    for r in data.get("routes", []):
        key = tuple(sorted((r["from"], r["to"])))
        route_map[key] = r
    return fac_map, route_map


def get_route_info(
    fac_from: str,
    fac_to: str,
    route_map: dict[tuple[str, str], dict[str, Any]] | None = None,
) -> dict[str, Any]:
    if fac_from == fac_to:
        return {"distance_km": 0, "transit_mins": 0, "transit_days": 0.0, "cold_chain_route": True}
    if route_map is None:
        _, route_map = load_facilities_network()
    key = tuple(sorted((fac_from, fac_to)))
    info = route_map.get(key)
    if info:
        return {
            "distance_km": info["distance_km"],
            "transit_mins": info["transit_mins"],
            "transit_days": float(info.get("transit_days", 1.0)),
            "cold_chain_route": bool(info.get("cold_chain_route", True)),
        }
    return {"distance_km": 35, "transit_mins": 55, "transit_days": 1.0, "cold_chain_route": True}


def classify_stockout_status(days_until_stockout: float) -> str:
    if days_until_stockout < 5.0:
        return "Critical"
    if days_until_stockout <= 10.0:
        return "Warning"
    return "Safe"


def compute_adi_cv2_and_intermittent_forecasts(
    history_30d: list[float],
    alpha: float = 0.15,
    beta: float = 0.15,
) -> dict[str, Any]:
    """Compute ADI, CV², demand pattern, Croston, Croston-SBA, and TSB forecasts."""
    n = len(history_30d) if history_30d else 30
    nz_indices = [i for i, v in enumerate(history_30d) if v > 0]
    nz_vals = [float(history_30d[i]) for i in nz_indices]

    if not nz_vals:
        return {
            "adi": 30.0,
            "cv2": 0.0,
            "pattern": "Intermittent",
            "croston": 0.0,
            "croston_sba": 0.0,
            "tsb": 0.0,
        }

    adi = round(n / len(nz_vals), 2)
    mean_nz = sum(nz_vals) / len(nz_vals)
    var_nz = sum((v - mean_nz) ** 2 for v in nz_vals) / len(nz_vals)
    cv2 = round((math.sqrt(var_nz) / mean_nz) ** 2 if mean_nz > 0 else 0.0, 4)

    if adi < 1.32 and cv2 < 0.49:
        pattern = "Smooth"
    elif adi < 1.32 and cv2 >= 0.49:
        pattern = "Erratic"
    elif adi >= 1.32 and cv2 < 0.49:
        pattern = "Intermittent"
    else:
        pattern = "Lumpy"

    # Inter-demand intervals
    intervals = [nz_indices[0] + 1]
    for k in range(1, len(nz_indices)):
        intervals.append(nz_indices[k] - nz_indices[k - 1])

    # Croston & Croston-SBA
    d_hat = nz_vals[0]
    p_hat = float(intervals[0])
    for k in range(1, len(nz_vals)):
        d_hat = alpha * nz_vals[k] + (1.0 - alpha) * d_hat
        p_hat = alpha * float(intervals[k]) + (1.0 - alpha) * p_hat

    croston = round(d_hat / p_hat if p_hat > 0 else 0.0, 4)
    croston_sba = round((1.0 - alpha / 2.0) * croston, 4)

    # TSB (Teunter-Syntetos-Babai) with obsolescence probability decay
    prob = 1.0 / float(intervals[0])
    size = nz_vals[0]
    for val in history_30d:
        if val > 0:
            prob = prob + beta * (1.0 - prob)
            size = size + alpha * (val - size)
        else:
            prob = prob * (1.0 - beta)
    tsb = round(prob * size, 4)

    return {
        "adi": adi,
        "cv2": cv2,
        "pattern": pattern,
        "croston": croston,
        "croston_sba": croston_sba,
        "tsb": tsb,
    }


def load_inventory_csv(csv_path: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    with csv_path.open("r", encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        for raw in reader:
            hist_str = (raw.get("demand_history_30d") or "").strip()
            hist = [float(x) for x in hist_str.split("|") if x.strip()] if hist_str else []
            rows.append(
                {
                    "facility_id": raw["facility_id"].strip(),
                    "facility_name": raw["facility_name"].strip(),
                    "medicine_id": raw["medicine_id"].strip(),
                    "medicine_name": raw["medicine_name"].strip(),
                    "who_atc_code": (raw.get("who_atc_code") or "N/A").strip(),
                    "ved_class": (raw.get("ved_class") or "E").strip().upper(),
                    "category": raw["category"].strip(),
                    "cold_chain_flag": (raw.get("cold_chain_flag") or "Ambient").strip(),
                    "cold_chain_required": (raw.get("cold_chain_flag") or "").strip().upper() == "2-8C",
                    "batch_id": raw["batch_id"].strip(),
                    "expiry_date": (raw.get("expiry_date") or "").strip(),
                    "batch_stock": float(raw["batch_stock"]),
                    "expiry_days": int(float(raw["expiry_days"])),
                    "daily_usage": float(raw["daily_usage"]),
                    "sigma_d": float(raw.get("sigma_d") or round(float(raw["daily_usage"]) * 0.25, 2)),
                    "lead_time_days": float(raw.get("lead_time_days") or 4.0),
                    "sigma_lt": float(raw.get("sigma_lt") or 0.8),
                    "ordering_cost_s_inr": float(raw.get("ordering_cost_s_inr") or 200.0),
                    "holding_cost_h_inr": float(raw.get("holding_cost_h_inr") or 40.0),
                    "unit_cost_inr": float(raw.get("unit_cost_inr") or 100.0),
                    "backorders": float(raw.get("backorders") or 0.0),
                    "open_orders": float(raw.get("open_orders") or 0.0),
                    "demand_history_30d": hist,
                }
            )
    return rows


def analyze_inventory(
    raw_batches: list[dict[str, Any]],
    approved_transfers: list[dict[str, Any]] | None = None,
    breached_facilities: list[str] | set[str] | None = None,
    recalled_batches: list[str] | set[str] | None = None,
    forecast_mode: str = "sba",
) -> dict[str, Any]:
    """Run all 5 upgraded clinical supply-chain intelligence engines."""
    approved_transfers = approved_transfers or []
    breached_set = set(breached_facilities or [])
    recalled_set = set(recalled_batches or [])
    generated_at = datetime.datetime.now(datetime.timezone.utc).isoformat()

    fac_map, route_map = load_facilities_network()
    atc_data = load_json_file(ATC_JSON, {"substitutions": []})
    telemetry_data = load_json_file(TELEMETRY_JSON, {"facilities": {}})

    # Group batches by (facility_id, medicine_id)
    grouped: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
    for row in raw_batches:
        grouped[(row["facility_id"], row["medicine_id"])].append(dict(row))

    # Pre-pass: Compute Annual Drug Expenditure per line for ABC classification
    line_expenditures: list[tuple[tuple[str, str], float]] = []
    for key, batches in grouped.items():
        first = batches[0]
        annual_exp = first["daily_usage"] * 365.0 * first["unit_cost_inr"]
        line_expenditures.append((key, annual_exp))

    line_expenditures.sort(key=lambda x: x[1], reverse=True)
    total_annual_exp = sum(x[1] for x in line_expenditures) or 1.0
    cum_exp = 0.0
    abc_map: dict[tuple[str, str], str] = {}
    for idx, (key, exp) in enumerate(line_expenditures):
        cum_exp += exp
        share = cum_exp / total_annual_exp
        if idx == 0 or share <= 0.70:
            abc_map[key] = "A"
        elif share <= 0.90:
            abc_map[key] = "B"
        else:
            abc_map[key] = "C"

    # Settled inbound transfers for display metadata
    settled_inbound: dict[tuple[str, str], float] = defaultdict(float)
    for tr in approved_transfers:
        settled_inbound[(tr["to_facility_id"], tr["medicine_id"])] += float(
            tr.get("transfer_qty", tr.get("quantity", 0))
        )

    inventory_summary: list[dict[str, Any]] = []
    batch_analytics: list[dict[str, Any]] = []

    for (fac_id, med_id), batches in sorted(grouped.items()):
        batches_sorted = sorted(batches, key=lambda b: b["expiry_days"])
        meta = next((b for b in batches_sorted if not str(b["batch_id"]).startswith("TRF-")), batches_sorted[0])

        abc_class = abc_map[(fac_id, med_id)]
        ved_class = meta["ved_class"]
        abc_ved_code = f"{abc_class}{ved_class}"
        abc_ved_category = ABC_VED_MATRIX.get(abc_ved_code, "Category II")
        csl_target, z_score = Z_BY_CATEGORY[abc_ved_category]

        hist = meta.get("demand_history_30d") or []
        fc_stats = compute_adi_cv2_and_intermittent_forecasts(hist)

        # Effective daily forecast: Croston-SBA or TSB for intermittent/lumpy; d_bar for smooth/erratic
        if fc_stats["pattern"] in ("Intermittent", "Lumpy") and hist:
            effective_daily = (
                fc_stats["tsb"] if forecast_mode == "tsb" else fc_stats["croston_sba"]
            )
            effective_daily = max(0.05, effective_daily)
        else:
            effective_daily = meta["daily_usage"]

        # Check batch quarantine (Recall Shield OR Cold-Chain Excursion Breach)
        usable_batches = []
        line_batch_entries: list[dict[str, Any]] = []
        quarantined_stock = 0.0
        usable_stock = 0.0
        total_raw_stock = 0.0
        expiring_soon_units = 0.0
        total_wastage_units = 0.0

        for b in batches_sorted:
            b_stock = float(b["batch_stock"])
            total_raw_stock += b_stock
            is_recalled = b["batch_id"] in recalled_set
            is_cc_breached = bool(b["cold_chain_required"] and fac_id in breached_set)
            is_quarantined = is_recalled or is_cc_breached

            quarantine_reason = None
            if is_recalled:
                quarantine_reason = "Batch Recall Shield"
            elif is_cc_breached:
                quarantine_reason = "Cold-Chain Excursion (>8C)"

            if is_quarantined:
                quarantined_stock += b_stock
            else:
                usable_stock += b_stock
                usable_batches.append(b)

            exp_days = int(b["expiry_days"])
            is_expiring_soon = exp_days <= 30 and b_stock > 0
            wastage_units = (
                round(max(0.0, b_stock - (effective_daily * exp_days)), 1)
                if (is_expiring_soon and not is_quarantined)
                else 0.0
            )
            wastage_value = round(wastage_units * meta["unit_cost_inr"], 2)

            if is_expiring_soon and not is_quarantined:
                expiring_soon_units += b_stock
                total_wastage_units += wastage_units

            if is_quarantined:
                expiry_action = f"LOCKED: {quarantine_reason}"
            elif is_expiring_soon and wastage_units > 0:
                expiry_action = "Priority FEFO Rescue"
            elif is_expiring_soon:
                expiry_action = "FEFO Internal Rotation"
            else:
                expiry_action = "Optimal Lifecycle"

            if b_stock > 0:
                line_batch_entries.append(
                    {
                        "batch_id": b["batch_id"],
                        "facility_id": fac_id,
                        "facility_name": meta["facility_name"],
                        "medicine_id": med_id,
                        "medicine_name": meta["medicine_name"],
                        "who_atc_code": meta["who_atc_code"],
                        "ved_class": ved_class,
                        "abc_ved_category": abc_ved_category,
                        "category": meta["category"],
                        "cold_chain_flag": meta["cold_chain_flag"],
                        "cold_chain_required": meta["cold_chain_required"],
                        "batch_stock": b_stock,
                        "expiry_date": b["expiry_date"],
                        "expiry_days": exp_days,
                        "daily_usage": meta["daily_usage"],
                        "effective_daily_usage": round(effective_daily, 4),
                        "is_expiring_soon": is_expiring_soon,
                        "is_quarantined": is_quarantined,
                        "quarantine_reason": quarantine_reason,
                        "potential_wastage_units": wastage_units,
                        "potential_wastage_value_inr": wastage_value,
                        "unit_cost_inr": meta["unit_cost_inr"],
                        "expiry_recommendation": expiry_action,
                        "stockout_status": "Safe",
                        "days_until_stockout": 0.0,
                    }
                )

        usable_stock = round(usable_stock, 2)
        days_until_stockout = (
            round(usable_stock / effective_daily, 1) if effective_daily > 0 else 999.0
        )
        status = classify_stockout_status(days_until_stockout)
        for entry in line_batch_entries:
            entry["days_until_stockout"] = days_until_stockout
            entry["stockout_status"] = status
        batch_analytics.extend(line_batch_entries)
        forecast_14d = [
            round(max(0.0, usable_stock - (effective_daily * d)), 1) for d in range(15)
        ]

        # Heizer-Render Combined Variability SS, ROP, Inventory Position, EOQ
        d_bar = effective_daily
        sigma_d = meta["sigma_d"]
        lt = meta["lead_time_days"]
        sigma_lt = meta["sigma_lt"]
        safety_stock = round(
            z_score * math.sqrt((lt * (sigma_d ** 2)) + ((d_bar ** 2) * (sigma_lt ** 2))),
            2,
        )
        reorder_point = round((d_bar * lt) + safety_stock, 2)

        backorders = meta["backorders"]
        open_orders = meta["open_orders"]
        inv_position = round(usable_stock - backorders + open_orders, 2)

        annual_demand = d_bar * 365.0
        s_cost = meta["ordering_cost_s_inr"]
        h_cost = meta["holding_cost_h_inr"]
        eoq = round(math.sqrt((2.0 * annual_demand * s_cost) / max(1.0, h_cost)), 1)

        needs_reorder = inv_position <= reorder_point
        recommended_order_qty = math.ceil(eoq) if needs_reorder else 0

        if days_until_stockout < 5.0:
            po_priority = "Urgent PO"
        elif needs_reorder:
            po_priority = "Scheduled PO"
        else:
            po_priority = "Optimal"

        min_expiry_days = (
            min(b["expiry_days"] for b in usable_batches if b["batch_stock"] > 0)
            if any(b["batch_stock"] > 0 for b in usable_batches)
            else min(b["expiry_days"] for b in batches_sorted)
        )

        inventory_summary.append(
            {
                "facility_id": fac_id,
                "facility_name": meta["facility_name"],
                "short_name": fac_map.get(fac_id, {}).get("short_name", fac_id),
                "medicine_id": med_id,
                "medicine_name": meta["medicine_name"],
                "who_atc_code": meta["who_atc_code"],
                "abc_class": abc_class,
                "ved_class": ved_class,
                "abc_ved_code": abc_ved_code,
                "abc_ved_category": abc_ved_category,
                "csl_target": csl_target,
                "z_score": z_score,
                "category": meta["category"],
                "cold_chain_flag": meta["cold_chain_flag"],
                "cold_chain_required": meta["cold_chain_required"],
                "total_stock": usable_stock,
                "quarantined_stock": round(quarantined_stock, 2),
                "raw_stock": round(total_raw_stock, 2),
                "daily_usage": meta["daily_usage"],
                "effective_daily_usage": round(effective_daily, 4),
                "sigma_d": sigma_d,
                "lead_time_days": lt,
                "sigma_lt": sigma_lt,
                "demand_pattern": fc_stats["pattern"],
                "adi": fc_stats["adi"],
                "cv2": fc_stats["cv2"],
                "croston": fc_stats["croston"],
                "croston_sba": fc_stats["croston_sba"],
                "tsb": fc_stats["tsb"],
                "days_until_stockout": days_until_stockout,
                "status": status,
                "min_expiry_days": min_expiry_days,
                "expiring_soon_units": round(expiring_soon_units, 1),
                "potential_wastage_units": round(total_wastage_units, 1),
                "potential_wastage_value_inr": round(total_wastage_units * meta["unit_cost_inr"], 2),
                "safety_stock": safety_stock,
                "reorder_point": reorder_point,
                "eoq": eoq,
                "backorders": backorders,
                "open_orders": open_orders,
                "inventory_position": inv_position,
                "settled_transfers_received": round(settled_inbound.get((fac_id, med_id), 0.0), 1),
                "recommended_order_qty": recommended_order_qty,
                "needs_reorder": needs_reorder,
                "po_priority": po_priority,
                "unit_cost_inr": meta["unit_cost_inr"],
                "ordering_cost_s_inr": s_cost,
                "holding_cost_h_inr": h_cost,
                "estimated_po_cost_inr": round(recommended_order_qty * meta["unit_cost_inr"], 2),
                "forecast_14d": forecast_14d,
                "batches": [
                    {
                        "batch_id": b["batch_id"],
                        "batch_stock": b["batch_stock"],
                        "expiry_days": b["expiry_days"],
                        "expiry_date": b["expiry_date"],
                        "is_quarantined": (b["batch_id"] in recalled_set)
                        or (b["cold_chain_required"] and fac_id in breached_set),
                    }
                    for b in batches_sorted
                    if b["batch_stock"] > 0
                ],
            }
        )

    # Engine 3: Constrained FEFO Batch-Level Redistribution
    by_medicine: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for item in inventory_summary:
        by_medicine[item["medicine_id"]].append(item)

    redistribution_recommendations: list[dict[str, Any]] = []

    for med_id, items in sorted(by_medicine.items()):
        receivers = sorted(
            [it for it in items if it["days_until_stockout"] < 10.0],
            key=lambda x: x["days_until_stockout"],
        )
        donors = [
            it
            for it in items
            if it["days_until_stockout"] > 12.0
            and (it["total_stock"] - (10.0 * it["effective_daily_usage"])) >= 2.0
        ]

        # Track per-batch donor remaining stock (excluding quarantined batches!)
        donor_state: dict[str, dict[str, Any]] = {}
        for d in donors:
            safety_floor = 10.0 * d["effective_daily_usage"]
            available_surplus = math.floor(max(0.0, d["total_stock"] - safety_floor))
            usable_batch_list = [
                dict(b) for b in d["batches"] if not b["is_quarantined"] and b["batch_stock"] > 0
            ]
            usable_batch_list.sort(key=lambda b: b["expiry_days"])
            donor_state[d["facility_id"]] = {
                "item": d,
                "surplus_remaining": available_surplus,
                "batches": usable_batch_list,
            }

        for r in receivers:
            target_stock = 16.0 * r["effective_daily_usage"]
            need_remaining = math.ceil(max(0.0, target_stock - r["total_stock"]))
            if need_remaining < 2:
                continue

            recv_cover_days = r["days_until_stockout"]
            cumulative_received = 0
            dest_cce = fac_map.get(r["facility_id"], {}).get("cce", {})
            curr_vol = dest_cce.get("current_volume_liters")
            req_vol = dest_cce.get("required_5yr_volume_liters")
            cold_chain_capacity_warning = bool(
                r["cold_chain_required"]
                and curr_vol is not None
                and req_vol is not None
                and curr_vol < req_vol
            )

            while need_remaining >= 2:
                best_candidate = None
                best_score = -1.0

                for d_fac_id, d_info in donor_state.items():
                    if d_info["surplus_remaining"] < 2:
                        continue
                    d_item = d_info["item"]
                    route = get_route_info(d_fac_id, r["facility_id"], route_map)
                    transit_days = route["transit_days"]

                    # Pick earliest-expiring FEFO batch satisfying Transit < Expiry & Receiver Shelf-Life Cap
                    chosen_batch = None
                    max_safe_for_batch = 0
                    for b in d_info["batches"]:
                        if b["batch_stock"] < 2:
                            continue
                        if transit_days >= b["expiry_days"]:
                            continue
                        rem_shelf = b["expiry_days"] - transit_days
                        # Receiver consumes existing stock over recv_cover_days, then consumes arriving batch
                        consumable_cap = math.floor(
                            max(0.0, r["effective_daily_usage"] * max(0.0, rem_shelf - recv_cover_days))
                        )
                        if consumable_cap >= 2:
                            chosen_batch = b
                            max_safe_for_batch = consumable_cap
                            break

                    if chosen_batch is None:
                        continue

                    # Optimization Score (0 - 100)
                    base_urgency = 37.0 * max(0.0, min(1.0, (10.0 - r["days_until_stockout"]) / 10.0))
                    critical_boost = 8.0 if r["days_until_stockout"] < 5.0 else 0.0
                    urgency_score = min(45.0, base_urgency + critical_boost)

                    if chosen_batch["expiry_days"] <= 30:
                        expiry_score = 18.0 + 12.0 * max(
                            0.0, min(1.0, (30.0 - chosen_batch["expiry_days"]) / 30.0)
                        )
                    else:
                        expiry_score = 6.0

                    dist_factor = max(0.0, 1.0 - (route["distance_km"] / 80.0))
                    cc_ok = (not r["cold_chain_required"]) or (
                        d_fac_id not in breached_set
                        and r["facility_id"] not in breached_set
                        and route["cold_chain_route"]
                    )
                    cc_factor = 1.0 if cc_ok else 0.0
                    logistics_score = 25.0 * dist_factor * cc_factor

                    if r["cold_chain_required"] and not cc_ok:
                        continue

                    total_score = round(min(100.0, urgency_score + expiry_score + logistics_score), 1)
                    if total_score > best_score:
                        best_score = total_score
                        best_candidate = (
                            d_fac_id,
                            d_info,
                            chosen_batch,
                            max_safe_for_batch,
                            route,
                            round(urgency_score, 1),
                            round(expiry_score, 1),
                            round(logistics_score, 1),
                            cc_ok,
                        )

                if best_candidate is None:
                    break

                (
                    d_fac_id,
                    d_info,
                    chosen_batch,
                    max_safe_for_batch,
                    route,
                    urgency_score,
                    expiry_score,
                    logistics_score,
                    cc_ok,
                ) = best_candidate
                d_item = d_info["item"]

                transfer_qty = int(
                    min(
                        need_remaining,
                        d_info["surplus_remaining"],
                        math.floor(chosen_batch["batch_stock"]),
                        max_safe_for_batch,
                    )
                )
                if transfer_qty < 2:
                    break

                # Calculate exact donor batch wastage before vs after transfer
                donor_exp_days = chosen_batch["expiry_days"]
                donor_consumable = d_item["effective_daily_usage"] * donor_exp_days
                wastage_before = (
                    max(0.0, chosen_batch["batch_stock"] - donor_consumable)
                    if donor_exp_days <= 30
                    else 0.0
                )
                wastage_after = (
                    max(0.0, (chosen_batch["batch_stock"] - transfer_qty) - donor_consumable)
                    if donor_exp_days <= 30
                    else 0.0
                )
                expiry_units_rescued = round(max(0.0, wastage_before - wastage_after), 1)
                value_saved_inr = round(expiry_units_rescued * d_item["unit_cost_inr"], 2)

                cumulative_received += transfer_qty
                recv_days_after = round(
                    (r["total_stock"] + cumulative_received) / r["effective_daily_usage"], 1
                )
                donor_days_after = round(
                    (d_item["total_stock"] - transfer_qty) / d_item["effective_daily_usage"], 1
                )

                rec_id = f"TRF-{med_id}-{chosen_batch['batch_id']}-TO-{r['facility_id'][-1]}"
                redistribution_recommendations.append(
                    {
                        "recommendation_id": rec_id,
                        "medicine_id": med_id,
                        "medicine_name": r["medicine_name"],
                        "who_atc_code": r["who_atc_code"],
                        "abc_ved_category": r["abc_ved_category"],
                        "category": r["category"],
                        "cold_chain_required": r["cold_chain_required"],
                        "cold_chain_verified": cc_ok,
                        "cold_chain_capacity_warning": cold_chain_capacity_warning,
                        "from_facility_id": d_fac_id,
                        "from_facility_name": d_item["facility_name"],
                        "from_short_name": d_item["short_name"],
                        "to_facility_id": r["facility_id"],
                        "to_facility_name": r["facility_name"],
                        "to_short_name": r["short_name"],
                        "donor_batch_id": chosen_batch["batch_id"],
                        "donor_min_expiry_days": donor_exp_days,
                        "transfer_qty": transfer_qty,
                        "distance_km": route["distance_km"],
                        "transit_mins": route["transit_mins"],
                        "transit_days": route["transit_days"],
                        "optimization_score": best_score,
                        "score_breakdown": {
                            "urgency": urgency_score,
                            "expiry_rescue": expiry_score,
                            "logistics_cold_chain": logistics_score,
                        },
                        "receiver_days_before": r["days_until_stockout"],
                        "receiver_days_after": recv_days_after,
                        "donor_days_before": d_item["days_until_stockout"],
                        "donor_days_after": donor_days_after,
                        "expiry_units_rescued": expiry_units_rescued,
                        "value_saved_inr": value_saved_inr,
                        "priority": "Critical" if r["days_until_stockout"] < 5.0 else "High",
                        "requires_biometric_auth": (
                            r["abc_ved_category"] == "Category I" or r["cold_chain_required"]
                        ),
                        "counterfactual": {
                            "without_action": {
                                "receiver_stockout_days": r["days_until_stockout"],
                                "donor_batch_wastage_units": round(wastage_before, 1),
                                "donor_batch_wastage_inr": round(wastage_before * d_item["unit_cost_inr"], 2),
                            },
                            "with_ai_transfer": {
                                "receiver_cover_days": recv_days_after,
                                "donor_batch_wastage_after_units": round(wastage_after, 1),
                                "expiry_rescued_units": expiry_units_rescued,
                                "value_saved_inr": value_saved_inr,
                            },
                        },
                    }
                )

                chosen_batch["batch_stock"] -= transfer_qty
                d_info["surplus_remaining"] -= transfer_qty
                need_remaining -= transfer_qty
                recv_cover_days = recv_days_after

    redistribution_recommendations.sort(
        key=lambda x: (-x["optimization_score"], x["receiver_days_before"])
    )

    # Engine 4: WHO ATC Emergency Substitution Alerts (< 1 day cover & shortest valid transit > 24h)
    sub_by_primary = defaultdict(list)
    for sub in atc_data.get("substitutions", []):
        sub_by_primary[sub["primary_medicine_id"]].append(sub)

    summary_lookup = {(it["facility_id"], it["medicine_id"]): it for it in inventory_summary}
    atc_substitution_alerts: list[dict[str, Any]] = []

    for item in inventory_summary:
        if item["days_until_stockout"] < 1.0:
            # Check shortest valid transfer transit
            matching_recs = [
                rec
                for rec in redistribution_recommendations
                if rec["to_facility_id"] == item["facility_id"]
                and rec["medicine_id"] == item["medicine_id"]
            ]
            min_transit_days = (
                min(rec["transit_days"] for rec in matching_recs) if matching_recs else 99.0
            )
            if min_transit_days > 1.0:
                for sub in sub_by_primary.get(item["medicine_id"], []):
                    local_sub = summary_lookup.get(
                        (item["facility_id"], sub["substitute_medicine_id"])
                    )
                    local_units = local_sub["total_stock"] if local_sub else 0.0
                    local_cover = local_sub["days_until_stockout"] if local_sub else 0.0
                    if local_units > 0:
                        atc_substitution_alerts.append(
                            {
                                "alert_id": f"ATC-{item['facility_id']}-{item['medicine_id']}",
                                "facility_id": item["facility_id"],
                                "facility_name": item["facility_name"],
                                "short_name": item["short_name"],
                                "primary_medicine_id": item["medicine_id"],
                                "primary_name": item["medicine_name"],
                                "primary_atc": sub["primary_atc"],
                                "primary_cover_days": item["days_until_stockout"],
                                "shortest_transfer_transit_days": min_transit_days
                                if matching_recs
                                else None,
                                "substitute_medicine_id": sub["substitute_medicine_id"],
                                "substitute_name": sub["substitute_name"],
                                "substitute_atc": sub["substitute_atc"],
                                "atc_level4_group": sub["atc_level4_group"],
                                "local_substitute_stock": local_units,
                                "local_substitute_cover_days": local_cover,
                                "ddd_primary": sub["ddd_primary"],
                                "ddd_substitute": sub["ddd_substitute"],
                                "conversion_note": sub["conversion_note"],
                                "safety_banner": sub["safety_banner"],
                            }
                        )

    # Engine 5: Explainable AI Insights with Counterfactuals
    ai_insights: list[dict[str, Any]] = []
    for rec in redistribution_recommendations[:10]:
        severity = "critical" if rec["receiver_days_before"] < 5.0 else "warning"
        cf = rec["counterfactual"]
        pqs_note = (
            f" PQS Cold-Chain Alert: {rec['to_short_name']} 2–8°C CCE volume below 5-yr GAPS capacity."
            if rec.get("cold_chain_capacity_warning")
            else ""
        )
        ai_insights.append(
            {
                "id": f"AI-{rec['recommendation_id']}",
                "category": "Smart Redistribution",
                "severity": severity,
                "medicine_id": rec["medicine_id"],
                "medicine_name": rec["medicine_name"],
                "facility_id": rec["to_facility_id"],
                "title": (
                    f"Transfer {rec['transfer_qty']}u {rec['medicine_name']} "
                    f"(Batch {rec['donor_batch_id']}): {rec['from_short_name']} → {rec['to_short_name']}"
                ),
                "root_cause": (
                    f"{rec['to_facility_name']} holds {rec['receiver_days_before']}d cover "
                    f"({rec['abc_ved_category']}); {rec['from_facility_name']} holds "
                    f"{rec['donor_days_before']}d cover with Batch {rec['donor_batch_id']} "
                    f"({rec['donor_min_expiry_days']}d shelf life)."
                ),
                "impact": (
                    f"Without action: stockout at {rec['to_short_name']} in {rec['receiver_days_before']}d "
                    f"and {cf['without_action']['donor_batch_wastage_units']}u expiry wastage "
                    f"(₹{cf['without_action']['donor_batch_wastage_inr']:,.2f})."
                ),
                "recommended_action": (
                    f"Dispatch {rec['transfer_qty']}u over {rec['distance_km']} km ({rec['transit_days']}d transit). "
                    f"Result: {rec['to_short_name']} rises {rec['receiver_days_before']}d → {rec['receiver_days_after']}d; "
                    f"rescues {rec['expiry_units_rescued']}u (₹{rec['value_saved_inr']:,.2f}).{pqs_note}"
                ),
                "counterfactual": cf,
                "score": rec["optimization_score"],
                "recommendation_id": rec["recommendation_id"],
            }
        )

    # GHSC-PSM KPIs
    total_network_units = sum(it["total_stock"] for it in inventory_summary)
    total_wastage_units = round(sum(b["potential_wastage_units"] for b in batch_analytics), 1)
    total_wastage_inr = round(sum(b["potential_wastage_value_inr"] for b in batch_analytics), 2)
    total_inv_value_inr = sum(it["total_stock"] * it["unit_cost_inr"] for it in inventory_summary)
    annual_cogs_inr = sum(
        it["effective_daily_usage"] * 365.0 * it["unit_cost_inr"] for it in inventory_summary
    )
    avg_mos = round(
        (sum(it["days_until_stockout"] for it in inventory_summary) / max(1, len(inventory_summary)))
        / 30.0,
        2,
    )
    fill_rate = round(
        (
            sum(1 for it in inventory_summary if it["total_stock"] > 0 and it["backorders"] == 0)
            / max(1, len(inventory_summary))
        )
        * 100.0,
        1,
    )
    wastage_rate = round(
        (total_wastage_units / max(1.0, total_network_units)) * 100.0,
        2,
    )
    inv_turnover = round(annual_cogs_inr / max(1.0, total_inv_value_inr), 2)

    kpis = {
        "total_facilities": len(fac_map),
        "total_medicines": len({it["medicine_id"] for it in inventory_summary}),
        "total_batches": len(batch_analytics),
        "critical_stockouts": sum(1 for it in inventory_summary if it["status"] == "Critical"),
        "warning_stockouts": sum(1 for it in inventory_summary if it["status"] == "Warning"),
        "safe_items": sum(1 for it in inventory_summary if it["status"] == "Safe"),
        "expiring_batches_30d": sum(1 for b in batch_analytics if b["is_expiring_soon"]),
        "quarantined_batches": sum(1 for b in batch_analytics if b["is_quarantined"]),
        "potential_wastage_units": total_wastage_units,
        "potential_wastage_value_inr": total_wastage_inr,
        "recommended_transfers_count": len(redistribution_recommendations),
        "rescuable_value_inr": round(
            sum(r["value_saved_inr"] for r in redistribution_recommendations), 2
        ),
        "atc_substitutions_count": len(atc_substitution_alerts),
        "procurement_items_needed": sum(1 for it in inventory_summary if it["needs_reorder"]),
        "estimated_procurement_inr": round(
            sum(it["estimated_po_cost_inr"] for it in inventory_summary if it["needs_reorder"]),
            2,
        ),
        "ghsc_psm": {
            "months_of_stock": avg_mos,
            "order_fill_rate_pct": fill_rate,
            "on_time_delivery_pct": 94.6 if not breached_set else 86.2,
            "wastage_rate_pct": wastage_rate,
            "inventory_turnover": inv_turnover,
        },
    }

    routes_list = [
        {
            "from": k[0],
            "to": k[1],
            "distance_km": v["distance_km"],
            "transit_mins": v["transit_mins"],
            "transit_days": v["transit_days"],
            "cold_chain_route": v["cold_chain_route"],
        }
        for k, v in sorted(route_map.items())
    ]

    return {
        "metadata": {
            "project": "Project MedSupply",
            "version": "2.0.0",
            "generated_at": generated_at,
            "forecast_mode": forecast_mode,
            "currency": "INR",
        },
        "facilities": list(fac_map.values()),
        "routes": routes_list,
        "cold_chain_telemetry": telemetry_data,
        "kpis": kpis,
        "inventory_summary": inventory_summary,
        "batch_analytics": batch_analytics,
        "redistribution_recommendations": redistribution_recommendations,
        "atc_substitution_alerts": atc_substitution_alerts,
        "ai_insights": ai_insights,
        "approved_transfers": approved_transfers,
        "breached_facilities": sorted(breached_set),
        "recalled_batches": sorted(recalled_set),
    }


# ---------------------------------------------------------------------------
# GS1 DataMatrix Validation & SHA-256 Audit Chain Helpers (Testable in Python)
# ---------------------------------------------------------------------------

def verify_gtin14_mod10(gtin14: str) -> bool:
    """Verify 14-digit GTIN check digit using standard GS1 Modulo-10 weighting."""
    if not re.fullmatch(r"\d{14}", gtin14):
        return False
    digits = [int(c) for c in gtin14]
    total = 0
    for idx, d in enumerate(digits[:-1]):
        weight = 3 if idx % 2 == 0 else 1
        total += d * weight
    expected = (10 - (total % 10)) % 10
    return expected == digits[-1]


def parse_gs1_expiry_yymmdd(yymmdd: str) -> dict[str, Any]:
    """Parse GS1 AI (17) YYMMDD date; DD=00 resolves to end-of-month; reject invalid dates."""
    if not re.fullmatch(r"\d{6}", yymmdd):
        return {"valid": False, "error": "Expiry must be 6 digits YYMMDD"}
    yy = int(yymmdd[0:2])
    mm = int(yymmdd[2:4])
    dd = int(yymmdd[4:6])
    year = 2000 + yy
    if mm < 1 or mm > 12:
        return {"valid": False, "error": f"Invalid month {mm:02d}"}
    if dd == 0:
        # Last day of month
        if mm == 12:
            last_day = datetime.date(year, 12, 31)
        else:
            last_day = datetime.date(year, mm + 1, 1) - datetime.timedelta(days=1)
        return {"valid": True, "iso_date": last_day.isoformat(), "end_of_month": True}
    try:
        dt = datetime.date(year, mm, dd)
        return {"valid": True, "iso_date": dt.isoformat(), "end_of_month": False}
    except ValueError as exc:
        return {"valid": False, "error": str(exc)}


def parse_gs1_string(raw_input: str) -> dict[str, Any]:
    """Parse GS1 barcode string (parenthesized, \\x1D FNC1, or missing-FNC1 with 21SN\\d+)."""
    raw = str(raw_input or "").strip()
    if not raw:
        return {"valid": False, "errors": ["Empty barcode payload"], "ais": {}}

    ais: dict[str, str] = {}
    errors: list[str] = []

    if "(" in raw and ")" in raw:
        for ai_code, val in re.findall(r"\((\d{2,4})\)([^()]+)", raw):
            ais[ai_code] = val.replace("\x1d", "").strip()
    else:
        pos = 0
        clean = re.sub(r"^\]d2", "", raw, flags=re.IGNORECASE)
        while pos < len(clean):
            if clean[pos] == "\x1d":
                pos += 1
                continue
            ai2 = clean[pos : pos + 2]
            if ai2 == "01" and pos + 16 <= len(clean):
                ais["01"] = clean[pos + 2 : pos + 16]
                pos += 16
            elif ai2 == "17" and pos + 8 <= len(clean):
                ais["17"] = clean[pos + 2 : pos + 8]
                pos += 8
            elif ai2 in ("10", "21"):
                pos += 2
                fnc_idx = clean.find("\x1d", pos)
                if fnc_idx != -1:
                    ais[ai2] = clean[pos:fnc_idx]
                    pos = fnc_idx + 1
                else:
                    rest = clean[pos:]
                    sn_match = re.search(r"21(SN\d+)$", rest) if ai2 == "10" else None
                    if sn_match and "21" not in ais:
                        ais["10"] = rest[: sn_match.start()]
                        ais["21"] = sn_match.group(1)
                    else:
                        ais[ai2] = rest
                    break
            else:
                errors.append(f"Unrecognized GS1 AI segment near '{clean[pos:pos + 6]}'")
                break

    gtin_valid = None
    if "01" in ais:
        gtin_valid = verify_gtin14_mod10(ais["01"])
        if not gtin_valid:
            errors.append(f"GTIN-14 '{ais['01']}' failed Modulo-10 check digit verification.")
    else:
        errors.append("Missing mandatory AI (01) GTIN-14.")

    expiry_res = None
    if "17" in ais:
        expiry_res = parse_gs1_expiry_yymmdd(ais["17"])
        if not expiry_res["valid"]:
            errors.append(expiry_res["error"])

    return {
        "valid": len(errors) == 0,
        "errors": errors,
        "ais": ais,
        "gtin14": ais.get("01"),
        "gtin_valid": gtin_valid,
        "expiry_raw": ais.get("17"),
        "expiry_iso": expiry_res["iso_date"] if expiry_res and expiry_res["valid"] else None,
        "batch_lot": ais.get("10"),
        "serial": ais.get("21"),
    }


def compute_audit_chain_hash(prev_hash: str, payload: dict[str, Any], credential_id: str) -> str:
    """Compute deterministic SHA-256 hash linking prevHash, canonical payload, and credentialId."""
    canonical = json.dumps(
        {"prevHash": prev_hash, "payload": payload, "credentialId": credential_id},
        sort_keys=True,
        separators=(",", ":"),
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def verify_audit_chain(entries: list[dict[str, Any]]) -> dict[str, Any]:
    """Verify full SHA-256 hash-chained audit ledger integrity."""
    expected_prev = "0" * 64
    for idx, entry in enumerate(entries):
        if entry.get("prevHash") != expected_prev:
            return {"valid": False, "broken_index": idx, "reason": "prevHash mismatch"}
        recomputed = compute_audit_chain_hash(
            entry["prevHash"], entry["payload"], entry["credentialId"]
        )
        if entry.get("currentHash") != recomputed:
            return {"valid": False, "broken_index": idx, "reason": "SHA-256 signature mismatch"}
        expected_prev = entry["currentHash"]
    return {"valid": True, "verified_count": len(entries)}


def main() -> None:
    if not INPUT_CSV.exists():
        raise FileNotFoundError(f"Missing inventory CSV: {INPUT_CSV}")

    raw_batches = load_inventory_csv(INPUT_CSV)
    intelligence = analyze_inventory(raw_batches)

    OUTPUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    with OUTPUT_JSON.open("w", encoding="utf-8") as jf:
        json.dump(intelligence, jf, indent=2)

    with OUTPUT_JS.open("w", encoding="utf-8") as jsf:
        jsf.write(
            "// Auto-generated by supply_engine.py\n"
            f"window.MEDSUPPLY_BOOTSTRAP = {json.dumps(intelligence)};\n"
        )

    k = intelligence["kpis"]
    print("=================================================================")
    print(" Project MedSupply v2.0 — Clinical Supply Intelligence Complete")
    print("=================================================================")
    print(f" Facilities        : {k['total_facilities']} | Medicines: {k['total_medicines']} | Batches: {k['total_batches']}")
    print(f" Critical (<5d)    : {k['critical_stockouts']} | Warning (5-10d): {k['warning_stockouts']} | Safe: {k['safe_items']}")
    print(f" Expiring (<=30d)  : {k['expiring_batches_30d']} batches | Wastage: {k['potential_wastage_units']} u (INR {k['potential_wastage_value_inr']:,.2f})")
    print(f" FEFO Transfers    : {k['recommended_transfers_count']} routes | Rescuable: INR {k['rescuable_value_inr']:,.2f}")
    print(f" ATC Substitutions : {k['atc_substitutions_count']} clinical fallback alert(s)")
    print(f" GHSC-PSM KPIs     : MOS={k['ghsc_psm']['months_of_stock']} | Fill={k['ghsc_psm']['order_fill_rate_pct']}% | Turnover={k['ghsc_psm']['inventory_turnover']}x")
    print("=================================================================")


if __name__ == "__main__":
    main()
