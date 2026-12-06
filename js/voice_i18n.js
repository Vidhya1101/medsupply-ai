/**
 * Project MedSupply — Multilingual i18n, Language Recognition & Voice Assistant
 * Supports: English (en-IN), Hindi (hi-IN), Telugu (te-IN), Tamil (ta-IN), Spanish (es-ES)
 */

(function (global) {
  'use strict';

  const I18N = {
    'en-IN': {
      langName: 'English',
      nav_dashboard: 'Command Dashboard',
      nav_inventory: 'Inventory & Expiry',
      nav_redistribution: 'FEFO Redistribution',
      nav_procurement: 'Procurement & ABC-VED',
      nav_coldchain: 'Cold-Chain & ATC',
      nav_simulator: 'Simulator, GS1 & PWA',
      kpi_critical: 'Critical Stockouts (<5d)',
      kpi_expiry: 'Expiry Risk (≤30d)',
      kpi_transfers: 'FEFO Transfer Matches',
      kpi_procurement: 'Procurement Triggers',
      voice_placeholder: 'Ask in EN / HI / TE / TA / ES (e.g., "insulin stock at Facility A", "कितना इंसुलिन बचा है", "cuánta insulina queda")...',
      safety_banner: 'Pharmacist / Clinician Verification Required',
    },
    'hi-IN': {
      langName: 'हिन्दी',
      nav_dashboard: 'कमांड डैशबोर्ड',
      nav_inventory: 'इन्वेंट्री और समाप्ति',
      nav_redistribution: 'स्मार्ट पुनर्वितरण',
      nav_procurement: 'खरीद योजना (ABC-VED)',
      nav_coldchain: 'कोल्ड-चेन और ATC',
      nav_simulator: 'सिम्युलेटर, GS1 और PWA',
      kpi_critical: 'गंभीर कमी (<5 दिन)',
      kpi_expiry: 'समाप्ति जोखिम (≤30 दिन)',
      kpi_transfers: 'FEFO ट्रांसफर सुझाव',
      kpi_procurement: 'खरीद आवश्यकताएँ',
      voice_placeholder: 'हिंदी या अंग्रेज़ी में पूछें (जैसे "इंसुलिन स्टॉक बताओ", "एक्सपायरी रिपोर्ट")...',
      safety_banner: 'फार्मासिस्ट / चिकित्सक सत्यापन आवश्यक',
    },
    'te-IN': {
      langName: 'తెలుగు',
      nav_dashboard: 'కమాండ్ డాష్‌బోర్డ్',
      nav_inventory: 'నిల్వ మరియు గడువు',
      nav_redistribution: 'స్మార్ట్ పంపిణీ (FEFO)',
      nav_procurement: 'కొనుగోలు ప్రణాళిక',
      nav_coldchain: 'కోల్డ్-చైన్ & ATC',
      nav_simulator: 'సిమ్యులేటర్, GS1 & PWA',
      kpi_critical: 'తీవ్ర కొరత (<5 రోజులు)',
      kpi_expiry: 'గడువు ముగిసే ప్రమాదం (≤30d)',
      kpi_transfers: 'FEFO బదిలీ సిఫార్సులు',
      kpi_procurement: 'కొనుగోలు ఆర్డర్లు',
      voice_placeholder: 'తెలుగు లేదా ఆంగ్లంలో అడగండి (ఉదా: "ఇన్సులిన్ స్టాక్ ఎంత ఉంది")...',
      safety_banner: 'ఫార్మసిస్ట్ / వైద్యుని ధృవీకరణ అవసరం',
    },
    'ta-IN': {
      langName: 'தமிழ்',
      nav_dashboard: 'கட்டளை முகப்பு',
      nav_inventory: 'இருப்பு & காலாவதி',
      nav_redistribution: 'பகிர்வு இயந்திரம் (FEFO)',
      nav_procurement: 'கொள்முதல் திட்டம்',
      nav_coldchain: 'குளிர்பதன சங்கிலி & ATC',
      nav_simulator: 'சிமுலேட்டர், GS1 & PWA',
      kpi_critical: 'அவசர பற்றாக்குறை (<5 நாட்கள்)',
      kpi_expiry: 'காலாவதி அபாயம் (≤30d)',
      kpi_transfers: 'FEFO பரிமாற்ற பரிந்துரைகள்',
      kpi_procurement: 'கொள்முதல் தேவைகள்',
      voice_placeholder: 'தமிழில் கேட்கவும் (எ.கா. "இன்சுலின் இருப்பு எவ்வளவு")...',
      safety_banner: 'மருந்தாளர் / மருத்துவர் சரிபார்ப்பு அவசியம்',
    },
    'es-ES': {
      langName: 'Español',
      nav_dashboard: 'Panel de Control',
      nav_inventory: 'Inventario y Caducidad',
      nav_redistribution: 'Redistribución FEFO',
      nav_procurement: 'Planificación y ABC-VED',
      nav_coldchain: 'Cadena de Frío y ATC',
      nav_simulator: 'Simulador, GS1 y PWA',
      kpi_critical: 'Desabasto Crítico (<5d)',
      kpi_expiry: 'Riesgo de Caducidad (≤30d)',
      kpi_transfers: 'Rutas FEFO Óptimas',
      kpi_procurement: 'Órdenes de Compra',
      voice_placeholder: 'Pregunta en español (ej. "cuánta insulina queda", "alertas críticas")...',
      safety_banner: 'Requiere Verificación de Farmacéutico / Clínico',
    },
  };

  let currentLang = 'en-IN';

  /**
   * Lightweight Unicode + keyword language detector across 5 supported locales.
   */
  const detectLanguage = (text) => {
    const t = String(text || '').trim();
    if (!t) return currentLang;
    if (/[\u0900-\u097F]/.test(t)) return 'hi-IN'; // Devanagari
    if (/[\u0C00-\u0C7F]/.test(t)) return 'te-IN'; // Telugu
    if (/[\u0B80-\u0BFF]/.test(t)) return 'ta-IN'; // Tamil

    const lower = t.toLowerCase();
    if (/(cuánt|cuant|insulina|alerta|caducidad|transferencia|hola|cuanto)/.test(lower)) {
      return 'es-ES';
    }
    if (/(kitna|batao|dava|kahan|bacha|madad)/.test(lower)) {
      return 'hi-IN';
    }
    if (/(entha|ekkuva|thakkuva|mandulu|cheppu)/.test(lower)) {
      return 'te-IN';
    }
    if (/(evvalavu|iruppu|marundhu|sollu)/.test(lower)) {
      return 'ta-IN';
    }
    return 'en-IN';
  };

  const t = (key) => (I18N[currentLang] && I18N[currentLang][key]) || I18N['en-IN'][key] || key;

  const setLanguage = (langCode) => {
    if (I18N[langCode]) currentLang = langCode;
    return currentLang;
  };

  const getLanguage = () => currentLang;

  /**
   * Interpret a clinical supply query and return a localized answer + optional UI action.
   */
  const processCommand = (rawText, intelligence) => {
    const detected = detectLanguage(rawText);
    currentLang = detected;
    const lower = rawText.toLowerCase();
    const k = intelligence.kpis;
    const summary = intelligence.inventory_summary || [];

    // Check medicine keywords across languages
    let targetMed = null;
    if (/insulin|इंसुलिन|ఇన్సులిన్|இன்சுலின்|insulina/.test(lower)) targetMed = 'MED-01';
    else if (/ceftriaxone|सेफ्ट्रिएक्सोन|ceftriaxona/.test(lower)) targetMed = 'MED-02';
    else if (/adrenaline|एड्रेनालिन|adrenalina/.test(lower)) targetMed = 'MED-03';
    else if (/antivenom|snake|सांप/.test(lower)) targetMed = 'MED-13';
    else if (/heparin|हेपरिन|heparina/.test(lower)) targetMed = 'MED-06';

    let targetFac = null;
    if (/facility a|city general|\ba\b/.test(lower)) targetFac = 'FAC-A';
    else if (/facility b|metro care|\bb\b/.test(lower)) targetFac = 'FAC-B';
    else if (/facility c|community|\bc\b/.test(lower)) targetFac = 'FAC-C';
    else if (/facility d|trauma|\bd\b/.test(lower)) targetFac = 'FAC-D';
    else if (/facility e|rural|\be\b/.test(lower)) targetFac = 'FAC-E';

    let answer = '';
    let jumpView = null;

    if (targetMed) {
      const rows = summary.filter(
        (it) => it.medicine_id === targetMed && (!targetFac || it.facility_id === targetFac)
      );
      const top = rows[0];
      if (top) {
        const medName = top.medicine_name;
        const listStr = rows.map((r) => `${r.short_name}: ${r.total_stock}u (${r.days_until_stockout}d)`).join(', ');
        if (detected === 'hi-IN') {
          answer = `${medName} स्थिति — ${listStr}।`;
        } else if (detected === 'te-IN') {
          answer = `${medName} నిల్వ వివరాలు — ${listStr}.`;
        } else if (detected === 'ta-IN') {
          answer = `${medName} இருப்பு நிலை — ${listStr}.`;
        } else if (detected === 'es-ES') {
          answer = `Estado de ${medName}: ${listStr}.`;
        } else {
          answer = `${medName} inventory: ${listStr}.`;
        }
      }
    } else if (/expir|समाप्ति|గడువు|காலாவதி|caduc/.test(lower)) {
      jumpView = 'inventory';
      if (detected === 'hi-IN') {
        answer = `${k.expiring_batches_30d} बैच 30 दिनों में समाप्त हो रहे हैं, संभावित नुकसान ${k.potential_wastage_units} यूनिट।`;
      } else if (detected === 'es-ES') {
        answer = `Hay ${k.expiring_batches_30d} lotes próximos a caducar en 30 días (${k.potential_wastage_units} unidades en riesgo).`;
      } else {
        answer = `${k.expiring_batches_30d} batches expiring within 30 days (${k.potential_wastage_units} units at risk, ₹${k.potential_wastage_value_inr.toLocaleString('en-IN')}).`;
      }
    } else if (/transfer|redistribut|पुनर्वितरण|బదిలీ|பரிமாற்ற|redistribu/.test(lower)) {
      jumpView = 'redistribution';
      const topRec = intelligence.redistribution_recommendations?.[0];
      if (detected === 'es-ES') {
        answer = `${k.recommended_transfers_count} transferencias FEFO recomendadas. Principal: ${topRec ? `${topRec.transfer_qty}u ${topRec.medicine_name}` : 'ninguna'}.`;
      } else if (detected === 'hi-IN') {
        answer = `${k.recommended_transfers_count} FEFO ट्रांसफर उपलब्ध हैं।`;
      } else {
        answer = `${k.recommended_transfers_count} FEFO transfers ready, rescuing ₹${k.rescuable_value_inr.toLocaleString('en-IN')}. Top: ${
          topRec ? `${topRec.transfer_qty}u ${topRec.medicine_name} (${topRec.from_short_name} to ${topRec.to_short_name})` : 'None'
        }.`;
      }
    } else if (/cold|fridge|breach|कोल्ड|frío/.test(lower)) {
      jumpView = 'coldchain';
      answer = `Cold-chain monitor active. Breached facilities: ${
        intelligence.breached_facilities?.length ? intelligence.breached_facilities.join(', ') : 'None (all 2-8°C nominal)'
      }.`;
    } else {
      if (detected === 'hi-IN') {
        answer = `नेटवर्क सारांश: ${k.critical_stockouts} गंभीर कमी, ${k.expiring_batches_30d} समाप्ति बैच, और ${k.recommended_transfers_count} FEFO ट्रांसफर।`;
      } else if (detected === 'te-IN') {
        answer = `నెట్‌వర్క్ సారాంశం: ${k.critical_stockouts} తీవ్ర కొరతలు, ${k.recommended_transfers_count} FEFO బదిలీలు సిద్ధంగా ఉన్నాయి.`;
      } else if (detected === 'ta-IN') {
        answer = `நெட்வொர்க் நிலை: ${k.critical_stockouts} அவசர பற்றாக்குறைகள் மற்றும் ${k.recommended_transfers_count} FEFO பரிமாற்றங்கள்.`;
      } else if (detected === 'es-ES') {
        answer = `Resumen de red: ${k.critical_stockouts} alertas críticas, ${k.expiring_batches_30d} lotes por caducar y ${k.recommended_transfers_count} transferencias FEFO.`;
      } else {
        answer = `Network status: ${k.critical_stockouts} critical stockouts, ${k.expiring_batches_30d} expiring batches, ${k.recommended_transfers_count} FEFO transfers, and ${k.atc_substitutions_count} ATC substitution alert.`;
      }
    }

    return { detectedLang: detected, answer, jumpView };
  };

  /**
   * Speak text using Web Speech Synthesis API in the detected locale.
   */
  const speakAnswer = (text, langCode = currentLang) => {
    try {
      if (!('speechSynthesis' in window)) return false;
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = langCode;
      utter.rate = 1.0;
      window.speechSynthesis.speak(utter);
      return true;
    } catch (_err) {
      return false;
    }
  };

  /**
   * Start Web SpeechRecognition with drug-name biasing where supported.
   */
  const startVoiceRecognition = ({ onResult, onError, onEnd }) => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      onError('Web SpeechRecognition is not supported in this browser. Use the text command bar.');
      return null;
    }
    const recognition = new SR();
    recognition.lang = currentLang;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    // Drug-name biasing via SpeechGrammarList when supported
    const SGL = window.SpeechGrammarList || window.webkitSpeechGrammarList;
    if (SGL) {
      try {
        const grammar =
          '#JSGF V1.0; grammar drugs; public <drug> = Insulin Glargine | Ceftriaxone | Adrenaline | Snake Antivenom | Heparin | Cefotaxime | Facility A | Facility B | Facility C | Facility E ;';
        const list = new SGL();
        list.addFromString(grammar, 1);
        recognition.grammars = list;
      } catch (_err) {
        // Optional browser feature
      }
    }

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      onResult(transcript);
    };
    recognition.onerror = (event) => onError(event.error || 'Speech recognition error');
    recognition.onend = () => onEnd && onEnd();
    recognition.start();
    return recognition;
  };

  global.MedSupplyVoiceI18n = {
    I18N,
    t,
    setLanguage,
    getLanguage,
    detectLanguage,
    processCommand,
    speakAnswer,
    startVoiceRecognition,
  };
})(window);
