# Project MedSupply v2.0 — Clinical Last-Mile Medicine Supply Intelligence

**Project MedSupply** is a zero-bloat, clinical-precision last-mile medicine supply intelligence platform built on a pure Python 3 standard-library backend (`supply_engine.py`, `server.py`) and modular ES6+ frontend (`index.html`, `js/`), engineered to prevent stockouts, rescue expiring cold-chain batches, and secure pharmacist approvals with cryptographic auditability.

---

## 1. Problem & Domain Gaps Solved

| Clinical / Operational Gap | Real-World Failure Mode | Project MedSupply Solution |
| :--- | :--- | :--- |
| **Simultaneous Stockouts & Expiry Wastage** | Facility A runs out of Insulin Glargine in 4.0 days while Facility B holds 100 units with Batch B1 expiring in 18 days. | **Constrained FEFO Batch Rescue** enforces `Transit Days < Expiry` and receiver consumable capacity so transfers yield `0.0` wastage at both origin and destination. |
| **Static Lead-Time Reordering** | Fixed min-max rules ignore demand volatility, supplier lead-time variance, and intermittent rural emergency demand. | **Heizer-Render Combined SS/ROP/EOQ** paired with **ABC-VED CSL tiers** (`99% / 95% / 90%`) and **ADI/CV² + Croston-SBA / TSB** intermittent forecasting. |
| **Cold-Chain Excursions & Recalls** | Temperature-compromised `2–8°C` lots or recalled batches continue circulating during emergencies. | **Cold-Chain Excursion Quarantine** + **1-Click Batch Recall Shield** lock compromised stock across all 5 facilities immediately. |
| **Remote Clinic Stockouts (>24h Transit)** | Rural Clinic E hits `<1` day cover of Ceftriaxone while nearest courier takes `1.5` days. | **WHO ATC Level-4 Emergency Substitution** surfaces local `J01DD` sibling Cefotaxime with DDD conversion notes and a clinical verification banner. |
| **Unverified Handovers & Offline Clinics** | Paper logs lack non-repudiation, barcode error checks, or rural offline resilience. | **WebAuthn + PIN Crypto Sign-Off**, **SHA-256 Hash-Chained Ledger**, **On-Device Blink Liveness**, **GS1 Mod-10 Parser**, **5-Language Voice AI**, and **IndexedDB PWA**. |

---

## 2. System Architecture

| Layer | Component | Responsibilities |
| :--- | :--- | :--- |
| **Data Store** | `data/hospital_inventory.csv`, `facilities.json`, `batches.json`, `atc_substitutes.json`, `cold_chain_telemetry.json` | 5 facilities, 16 medicines, 88 batches, 30-day consumption histories, WHO ATC Level-4 mappings, and 72-hour `2–8°C` CCE telemetry. |
| **Python Engine & Launcher** | `supply_engine.py`, `server.py` | Pure Python 3 stdlib intelligence engine generating `inventory_intelligence.json` & `.js` bootstrap; Secure-Context launcher at `http://localhost:8000`. |
| **Client Parity Engine** | `js/engine.js`, `js/charts.js` | Exact JS parity for ABC-VED, Croston-SBA/TSB, Heizer-Render SS/ROP/EOQ, FEFO matching, XAI counterfactuals, plus Chart.js + native `<canvas>` fallback. |
| **Clinical Safety & Edge Modules** | `js/biometrics.js`, `js/voice_i18n.js`, `js/gs1_parser.js`, `js/offline_sync.js`, `sw.js` | WebAuthn + PIN fallback, SHA-256 chain, MediaPipe Blink Liveness, `en/hi/te/ta/es` voice/text assistant, GS1 AI parser, and IndexedDB PWA queue. |
| **Verification Suite** | `tests/test_supply_engine.py` | Python `unittest` suite verifying benchmark math, Croston-SBA, FEFO rescue, quarantine/recall locks, ATC alerts, GS1 Mod-10/dates, and SHA-256 integrity. |

---

## 3. Exact Mathematical Formulas

| Model / Engine | Formula | Benchmark Verification |
| :--- | :--- | :--- |
| **ABC-VED Matrix** | Sort Annual Spend ($D \times C_{\text{unit}}$) into `A` (70%), `B` (20%), `C` (10%); cross with `V/E/D` into **Cat I** (`AV,AE,AD,BV,CV` $\to$ 99% CSL, $Z=2.326$), **Cat II** (`BE,CE,BD` $\to$ 95%, $Z=1.645$), **Cat III** (`CD` $\to$ 90%, $Z=1.28$). | Medicine X (Insulin Glargine, Vital `V`) $\to$ **Category I**, $Z = 2.326$. |
| **Demand Pattern (`ADI` & `CV²`)** | $\text{ADI} = \frac{N}{n_{\text{nz}}}$, $\text{CV}^2 = \left(\frac{\sigma_{\text{nz}}}{\mu_{\text{nz}}}\right)^2$; cutoffs $\text{ADI} = 1.32$, $\text{CV}^2 = 0.49$. | Snake Antivenom (Fac E): 6 events in 30d $\to$ $\text{ADI} = 5.0$, $\text{CV}^2 = 0.1405$ (**Intermittent**). |
| **Croston & Croston-SBA** | $\hat{d}_t = \alpha d_t + (1-\alpha)\hat{d}_{t-1}$, $\hat{p}_t = \alpha p_t + (1-\alpha)\hat{p}_{t-1}$; $\text{Croston} = \frac{\hat{d}}{\hat{p}}$, $\text{SBA} = \left(1 - \frac{\alpha}{2}\right)\frac{\hat{d}}{\hat{p}}$. | Snake Antivenom ($\alpha=0.15$): Croston = `0.3762`, Croston-SBA = `0.3480`. |
| **TSB Obsolescence Decay** | $p_t = p_{t-1} + \beta(I_t - p_{t-1})$, $z_t = z_{t-1} + \alpha(y_t - z_{t-1})$ when $y_t > 0$; Forecast $= p_t \cdot z_t$. | Selectable live via UI **TSB Obsolescence** toggle. |
| **Heizer-Render SS, ROP & EOQ** | $\text{SS} = Z\sqrt{\text{LT}\cdot\sigma_d^2 + \bar{d}^2\cdot\sigma_{\text{LT}}^2}$, $\text{ROP} = \bar{d}\cdot\text{LT} + \text{SS}$, $\text{EOQ} = \sqrt{\frac{2DS}{H}}$. | Med X (Fac A, $\bar{d}=1.25, \sigma_d=0.45, \text{LT}=4, \sigma_{\text{LT}}=1, S=250, H=120$): $\text{SS}=3.58$, $\text{ROP}=8.58$, $\text{EOQ}=43.6$. |
| **Constrained FEFO Batch Rescue** | $\text{Transit} < \text{Expiry}$ and $Q \le \lfloor \bar{d}_{\text{recv}} \cdot (\text{Expiry} - \text{Transit} - \text{Cover}_{\text{recv}}) \rfloor$. | 15u Med X Batch `B-INS-B1` (B $\to$ A, 1d transit) $\to$ **16.0d** cover at A, **0.0** expiry wastage at B & A. |

---

## 4. Browser Hardware Compatibility & Fallbacks

| Capability | Primary Secure-Context API | Graceful Fallback (No Hardware / Offline) |
| :--- | :--- | :--- |
| **Biometric Sign-Off** | W3C WebAuthn (`navigator.credentials.create` / `get`, `authenticatorAttachment: "platform"`) | **Pharmacist PIN (`2026`) + WebCrypto `crypto.subtle` SHA-256 key** sign-off inside modal. |
| **Receiving-Dock Liveness** | `getUserMedia` + MediaPipe `FaceLandmarker` (`outputFaceBlendshapes: true`) on-device blink check | 1-click **"Simulate Receiving Officer Verification"** button (no raw images ever stored or uploaded). |
| **Multilingual Voice Assistant** | Web `SpeechRecognition` (with drug-name grammar biasing) + `speechSynthesis` (`en/hi/te/ta/es`) | **Multilingual Text Command Bar & Language Switcher Pills** with Unicode/keyword auto-detection. |
| **GS1 DataMatrix / QR Scanner** | Native `BarcodeDetector` API + dynamic `html5-qrcode` CDN fallback (Firefox/Safari) | **4 Sample GS1 Scan Presets** + direct raw AI string parser (handles `(01)`, `\x1D`, missing FNC1). |
| **Charts & Offline Clinic PWA** | Chart.js CDN + Service Worker (`sw.js`) + `IndexedDB` sync queue | **Native HTML5 `<canvas>` chart renderer**, offline CSS primitives, and **Simulate Offline Mode** toggle. |

---

## 5. Architecture, Security & Accessibility Verification

| Pillar | Verification Control | Implementation & Port / Test Status |
| :--- | :--- | :--- |
| **Security Headers & PIN Gate** | Strict PIN validation (`PIN === "2026"`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin` | Enforced in `js/biometrics.js` (`authorizeAction`) and `server.py` (`MedSupplyHandler.end_headers`). |
| **Tamper-Evident Audit Chain** | SHA-256 hash chaining (`prevHash -> canonical(payload + credentialId) -> currentHash`) | Verified via `verify_audit_chain` and live UI **Verify Audit Chain** / tamper test. |
| **PQS Cold-Chain Capacity Checks** | Flags `cold_chain_capacity_warning: true` on `2–8°C` transfers targeting 5-year GAPS deficit facilities (`FAC-C` / `FAC-E`) | Enforced in `supply_engine.py`, `js/engine.js`, and surfaced in XAI recommendations. |
| **GS1 & Engine Parity** | GTIN-14 Modulo-10, calendar expiry validation, multi-tranche FEFO cumulative cover, safe AI `(10)`/`(21)` parsing | **11/11 unit tests passing** in `tests/test_supply_engine.py` + `js/gs1_parser.js`. |
| **Accessibility (WCAG 2.1)** | Keyboard `Skip to main content` link, `:focus-visible` focus rings, `aria-live="polite"` on view title & toast alerts | Implemented in `index.html` and `css/styles.css`. |
| **Local & Cloud Run Ports** | Local default `PORT=8000` (`http://localhost:8000`) and Cloud Run `ENV PORT=8080` in `Dockerfile` | Configured in `server.py` and `Dockerfile`. |

---

## 6. Launch Instructions (2 Steps)

```bash
# Step 1: Start the Secure-Context Python 3 HTTP launcher (port 8000 locally; Cloud Run uses PORT=8080)
python server.py

# Step 2: Open in your browser
# http://localhost:8000
```

To regenerate intelligence datasets or run the automated test suite:

```bash
python supply_engine.py
python -m unittest discover tests -v
```
