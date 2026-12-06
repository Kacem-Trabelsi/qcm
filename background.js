/**
 * ============================================================
 *  BACKGROUND SERVICE WORKER — Quiz AI Helper v2
 *  100% Google Gemini AI
 * ============================================================
 */

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ── Listen for messages ──
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === 'askAI') {
    handleAIRequest(msg.question, msg.context)
      .then(answer => sendResponse({ success: true, answer }))
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }

  if (msg.action === 'askAI_autoSelect') {
    handleAutoSelectRequest(msg.question, msg.options, msg.context)
      .then(answer => sendResponse({ success: true, answer }))
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }

  if (msg.action === 'testGeminiKey') {
    testGeminiKey(msg.apiKey)
      .then(result => sendResponse({ success: true, result }))
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }
  return false;
});

// ═══════════════════════════════════════════════════════════
//  GOOGLE GEMINI MULTI-MODEL RESILIENT CALLING
// ═══════════════════════════════════════════════════════════

// Modèles ordonnés par rapidité et stabilité éprouvées
const CANDIDATE_MODELS = [
  'gemini-3.5-flash-lite',  // ~400ms ultra-rapide, 0 file d'attente
  'gemini-3.5-flash',       // ~600ms haute précision
  'gemini-flash-lite-latest',
  'gemini-3.6-flash',
  'gemini-3.8-flash'
];

let preferredModel = 'gemini-3.5-flash-lite';
let lastSuccessfulModel = 'gemini-3.5-flash-lite';

async function fetchFromModel(model, apiKey, prompt, maxTokens = 300) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);

  try {
    const payload = {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: maxTokens
      }
    };

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    clearTimeout(timer);

    if (response.ok) {
      const data = await response.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (text && text.trim().length > 0) {
        return { ok: true, text: text.trim() };
      }
      return { ok: false, error: 'Réponse vide' };
    }

    const errJson = await response.json().catch(() => ({}));
    const errMessage = errJson?.error?.message || `HTTP ${response.status}`;
    const isKeyError = response.status === 401 || errMessage.includes('API key not valid') || errMessage.includes('API_KEY_INVALID');
    return { ok: false, status: response.status, error: errMessage, isKeyError };
  } catch (err) {
    clearTimeout(timer);
    return { ok: false, error: err.message || 'Délai d\'attente dépassé' };
  }
}

// ── Appel résilient de Gemini avec bascule automatique ──
async function callGemini(apiKey, systemPrompt, question, maxTokens = 250) {
  const fullPrompt = systemPrompt 
    ? `${systemPrompt}\n\nQuestion:\n${question}` 
    : question;

  const modelsToTry = [
    preferredModel,
    ...CANDIDATE_MODELS.filter(m => m !== preferredModel)
  ];

  let lastError = null;

  for (const model of modelsToTry) {
    const res = await fetchFromModel(model, apiKey, fullPrompt, maxTokens);
    if (res.ok) {
      preferredModel = model;
      lastSuccessfulModel = model;
      return res.text;
    }

    if (res.isKeyError) {
      throw new Error('Clé API Gemini invalide. Vérifiez votre clé sur Google AI Studio.');
    }

    lastError = new Error(res.error || `Erreur avec ${model}`);
    console.warn(`[Quiz AI] Modèle ${model} indisponible (${res.error}), bascule sur le modèle suivant...`);
  }

  throw lastError || new Error('Erreur de connexion aux serveurs Google Gemini.');
}

// ── Test de la clé Gemini ──
async function testGeminiKey(key) {
  const apiKey = (key || '').trim();
  if (!apiKey) throw new Error('Veuillez entrer votre clé API Gemini');

  const answer = await callGemini(apiKey, '', 'Say OK', 10);
  if (answer) {
    return `Clé Gemini connectée et 100% opérationnelle (${lastSuccessfulModel}) ! 🚀`;
  }
  return 'Clé Gemini connectée ! 🚀';
}

// ═══════════════════════════════════════════════════════════
//  MAIN REQUEST — handleAIRequest
// ═══════════════════════════════════════════════════════════

async function handleAIRequest(question, context = '') {
  const data = await chrome.storage.local.get(['geminiApiKey']);
  const geminiKey = (data.geminiApiKey || '').trim();

  if (!geminiKey) {
    throw new Error('⚠️ Aucune clé Gemini configurée. Ouvrez les Options de l\'extension pour coller votre clé API Gemini.');
  }

  const systemPrompt = buildSystemPrompt(context);
  return await callGemini(geminiKey, systemPrompt, question, 300);
}

// ═══════════════════════════════════════════════════════════
//  AUTO-SELECT — returns only the letter (0.2s ultra rapide)
// ═══════════════════════════════════════════════════════════

async function handleAutoSelectRequest(question, options, context = '') {
  const data = await chrome.storage.local.get(['geminiApiKey']);
  const geminiKey = (data.geminiApiKey || '').trim();

  if (!geminiKey) {
    throw new Error('⚠️ Aucune clé Gemini configurée. Ouvrez les Options de l\'extension pour coller votre clé API Gemini.');
  }

  const optionsList = options.map((opt, i) => `${String.fromCharCode(65 + i)}. ${opt}`).join('\n');

  const systemPrompt = `Tu es un expert de quiz. Réponds UNIQUEMENT avec la lettre de la bonne réponse (A, B, C, D).
Si plusieurs réponses sont correctes, donne les lettres séparées par des virgules.
RIEN D'AUTRE. Pas d'explication.`
    + (context ? `\n\nContexte du cours:\n${context}` : '');

  const fullQuestion = `Question: ${question}\n\nOptions:\n${optionsList}\n\nLettre(s):`;

  // maxTokens = 50 pour une réponse ultra-rapide instantanée sans coupure
  return await callGemini(geminiKey, systemPrompt, fullQuestion, 50);
}

// ═══════════════════════════════════════════════════════════
//  SYSTEM PROMPT
// ═══════════════════════════════════════════════════════════

function buildSystemPrompt(context) {
  let prompt = `Tu es un assistant expert qui aide à répondre aux quiz et examens.
Règles STRICTES :
- Donne la réponse correcte directement (la lettre si c'est un QCM : A, B, C, ou D).
- Ajoute une explication courte après la réponse.
- Si c'est Vrai/Faux, réponds "True" ou "False" puis explique.
- Si c'est un choix multiple, indique TOUTES les bonnes réponses.
- Sois précis et concis.
- Réponds dans la même langue que la question.`;

  if (context) {
    prompt += `\n\nContenu du cours :\n\n${context}`;
  }

  return prompt;
}

chrome.runtime.onInstalled.addListener(() => {
  console.log('[Quiz AI Helper] Extension prête avec Google Gemini !');
});
