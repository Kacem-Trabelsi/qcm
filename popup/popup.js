/**
 * ============================================================
 *  POPUP — Quiz AI Helper v2
 *  Interface avec IA gratuite (Pollinations AI)
 * ============================================================
 */

// ── Elements ──
const questionInput = document.getElementById('questionInput');
const askBtn = document.getElementById('askBtn');
const askBtnText = document.getElementById('askBtnText');
const askBtnLoading = document.getElementById('askBtnLoading');
const answerArea = document.getElementById('answerArea');
const togglePanel = document.getElementById('togglePanel');
const courseContext = document.getElementById('courseContext');
const saveContextBtn = document.getElementById('saveContext');
const clearContextBtn = document.getElementById('clearContext');
const contextStatus = document.getElementById('contextStatus');
const langSelect = document.getElementById('langSelect');
const formatSelect = document.getElementById('formatSelect');
const saveSettingsBtn = document.getElementById('saveSettings');
const settingsStatus = document.getElementById('settingsStatus');

// ── Init ──
document.addEventListener('DOMContentLoaded', () => {
  setupTabs();
  loadSavedData();
  questionInput.focus();
});

// ── Tab navigation ──
function setupTabs() {
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      tab.classList.add('active');
      document.getElementById(`tab-${tab.dataset.tab}`).classList.add('active');
    });
  });

  const settingsBtn = document.getElementById('settingsBtn');
  if (settingsBtn) {
    settingsBtn.addEventListener('click', () => {
      const settingsTab = document.querySelector('.tab[data-tab="settings"]');
      if (settingsTab) settingsTab.click();
    });
  }
}

// ── Load saved data ──
async function loadSavedData() {
  const data = await chrome.storage.local.get(['courseContext', 'lang', 'format', 'geminiApiKey']);
  if (data.courseContext) courseContext.value = data.courseContext;
  if (data.lang) langSelect.value = data.lang;
  if (data.format) formatSelect.value = data.format;

  // Gemini Key
  const geminiInput = document.getElementById('geminiKeyInput');
  const geminiStatus = document.getElementById('geminiKeyStatus');
  if (geminiInput && data.geminiApiKey) {
    geminiInput.value = data.geminiApiKey;
    if (geminiStatus) {
      geminiStatus.textContent = '✅ Clé Gemini prête';
      geminiStatus.style.color = '#38bdf8';
    }
  }

  setupGeminiControls();
}

// ── Gemini Key Controls (Auto-save, Test, Visibility) ──
function setupGeminiControls() {
  const geminiInput = document.getElementById('geminiKeyInput');
  const toggleGeminiBtn = document.getElementById('toggleGeminiKeyVisibility');
  const testGeminiBtn = document.getElementById('testGeminiKeyBtn');
  const geminiStatus = document.getElementById('geminiKeyStatus');

  if (!geminiInput) return;

  geminiInput.addEventListener('input', async () => {
    const key = geminiInput.value.trim();
    await chrome.storage.local.set({ geminiApiKey: key });
    if (geminiStatus) {
      geminiStatus.textContent = key ? '💾 Enregistrée' : '';
      geminiStatus.style.color = '#38bdf8';
    }
  });

  if (toggleGeminiBtn) {
    toggleGeminiBtn.addEventListener('click', () => {
      const isPass = geminiInput.type === 'password';
      geminiInput.type = isPass ? 'text' : 'password';
      toggleGeminiBtn.textContent = isPass ? '🙈' : '👁️';
    });
  }

  if (testGeminiBtn) {
    testGeminiBtn.addEventListener('click', async () => {
      const key = geminiInput.value.trim();
      if (!key) {
        if (geminiStatus) {
          geminiStatus.textContent = '⚠️ Veuillez coller votre clé Gemini';
          geminiStatus.style.color = '#f87171';
        }
        return;
      }

      testGeminiBtn.disabled = true;
      testGeminiBtn.textContent = '⏳ Test...';
      if (geminiStatus) {
        geminiStatus.textContent = 'Connexion à Google...';
        geminiStatus.style.color = '#94a3b8';
      }

      try {
        const resp = await chrome.runtime.sendMessage({
          action: 'testGeminiKey',
          apiKey: key
        });
        if (resp && resp.success) {
          geminiStatus.textContent = '✅ ' + resp.result;
          geminiStatus.style.color = '#38bdf8';
        } else {
          geminiStatus.textContent = '❌ ' + (resp?.error || 'Erreur');
          geminiStatus.style.color = '#f87171';
        }
      } catch (e) {
        geminiStatus.textContent = '❌ ' + e.message;
        geminiStatus.style.color = '#f87171';
      } finally {
        testGeminiBtn.disabled = false;
        testGeminiBtn.textContent = '⚡ Tester la clé Gemini';
      }
    });
  }
}

// ── Ask AI ──
askBtn.addEventListener('click', askAI);
questionInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    askAI();
  }
});

async function askAI() {
  const question = questionInput.value.trim();
  if (!question) return;

  // UI: loading state
  askBtn.disabled = true;
  askBtnText.classList.add('hidden');
  askBtnLoading.classList.remove('hidden');

  // Remove placeholder
  const placeholder = answerArea.querySelector('.placeholder');
  if (placeholder) placeholder.remove();

  // Add question card immediately
  const card = document.createElement('div');
  card.className = 'answer-card';
  card.innerHTML = `
    <div class="card-question">❓ ${escapeHtml(question)}</div>
    <div class="card-answer" style="color:#555872">⏳ L'IA réfléchit...</div>
  `;
  answerArea.prepend(card);

  try {
    // Get context and settings
    const data = await chrome.storage.local.get(['courseContext', 'lang', 'format']);
    const context = data.courseContext || '';
    const lang = data.lang || 'auto';
    const format = data.format || 'concise';

    // Build enhanced question
    const enhancedQ = buildQuestion(question, lang, format);

    // Call AI via background script
    const response = await chrome.runtime.sendMessage({
      action: 'askAI',
      question: enhancedQ,
      context: context
    });

    if (response.success) {
      card.querySelector('.card-answer').innerHTML = formatAnswer(response.answer);
    } else {
      card.classList.add('error');
      card.querySelector('.card-answer').textContent = `❌ Erreur: ${response.error}`;
    }
  } catch (err) {
    card.classList.add('error');
    card.querySelector('.card-answer').textContent = `❌ Erreur: ${err.message}`;
  }

  // UI: reset
  askBtn.disabled = false;
  askBtnText.classList.remove('hidden');
  askBtnLoading.classList.add('hidden');
  answerArea.scrollTop = 0;
}

// ── Build enhanced question with settings ──
function buildQuestion(question, lang, format) {
  let prefix = '';

  if (lang === 'fr') prefix += '[Réponds en français] ';
  else if (lang === 'en') prefix += '[Answer in English] ';

  if (format === 'answer_only') prefix += '[Donne UNIQUEMENT la lettre de la réponse, rien d\'autre] ';
  else if (format === 'detailed') prefix += '[Donne une explication détaillée] ';

  return prefix + question;
}

// ── Format AI answer ──
function formatAnswer(text) {
  // Highlight answer letters (A, B, C, D at start)
  let formatted = escapeHtml(text);

  // Bold the answer letter if it starts with A., B., C., D. or A), B) etc.
  formatted = formatted.replace(
    /^([A-D][\.\):])/m,
    '<span class="answer-letter">$1</span>'
  );

  // Bold text between ** **
  formatted = formatted.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');

  // Handle line breaks
  formatted = formatted.replace(/\n/g, '<br>');

  return formatted;
}

// ── Save course context ──
saveContextBtn.addEventListener('click', async () => {
  await chrome.storage.local.set({ courseContext: courseContext.value });
  showStatus(contextStatus, '✅ Cours sauvegardé !');
});

clearContextBtn.addEventListener('click', async () => {
  courseContext.value = '';
  await chrome.storage.local.set({ courseContext: '' });
  showStatus(contextStatus, '🗑️ Cours effacé');
});

// ── Save settings ──
saveSettingsBtn.addEventListener('click', async () => {
  const geminiKey = document.getElementById('geminiKeyInput')?.value?.trim() || '';
  await chrome.storage.local.set({
    lang: langSelect.value,
    format: formatSelect.value,
    geminiApiKey: geminiKey
  });
  showStatus(settingsStatus, geminiKey ? '✅ Sauvegardé (Gemini actif !)' : '✅ Options sauvegardées !');
});

// ── Toggle floating panel on page ──
togglePanel.addEventListener('click', async () => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.id) {
      await chrome.tabs.sendMessage(tab.id, { action: 'togglePanel' });
      window.close();
    }
  } catch (err) {
    console.warn('Impossible d\'ouvrir le panneau sur cette page:', err);
  }
});

// ── Auto-solve active question on page ──
const autoSolveBtn = document.getElementById('autoSolveBtn');
if (autoSolveBtn) {
  autoSolveBtn.addEventListener('click', async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab && tab.id) {
        await chrome.tabs.sendMessage(tab.id, { action: 'autoSolveCurrent' });
        window.close();
      }
    } catch (err) {
      console.warn('Impossible d\'exécuter sur cette page:', err);
    }
  });
}

// ── Helpers ──
function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showStatus(el, text) {
  el.textContent = text;
  el.style.opacity = '1';
  setTimeout(() => { el.style.opacity = '0'; }, 2500);
}
