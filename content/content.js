/**
 * ============================================================
 *  CONTENT SCRIPT — Quiz AI Helper v2
 *  Moteur Universel de Résolution & Sélection Automatique de QCM
 *  Compatible avec TOUS les types de QCM :
 *  - Blackboard Ultra & SCORM Engine (multi-questions, iframes)
 *  - Moodle (tous thèmes)
 *  - Canvas LMS
 *  - Google Forms & Microsoft Forms
 *  - Cartes React / Tailwind (prepacivique.fr, etc.)
 *  - Kahoot, Quizizz, Wooclap
 * ============================================================
 */

(function () {
  'use strict';

  if (window.__quizAIHelperLoaded) return;
  window.__quizAIHelperLoaded = true;

  let panelVisible = false;
  let panel = null;
  let tooltip = null;
  let isProcessing = false;

  // ── Inject animations & styles into page / iframe ──
  const style = document.createElement('style');
  style.textContent = `
    @keyframes qhSelectedPulse {
      0%   { outline: 2px solid rgba(34,197,94,0.6) !important; outline-offset: 2px !important; background-color: rgba(34,197,94,0.08) !important; }
      50%  { outline: 2px solid rgba(34,197,94,0.2) !important; outline-offset: 2px !important; background-color: transparent !important; }
      100% { outline: 2px solid rgba(34,197,94,0.6) !important; outline-offset: 2px !important; background-color: rgba(34,197,94,0.08) !important; }
    }
    .qh-selected-option {
      animation: qhSelectedPulse 0.5s ease-in-out 2 !important;
      border-radius: 6px !important;
      position: relative !important;
      z-index: 9999 !important;
      transition: all 0.2s ease !important;
    }
    #qh-toast {
      position: fixed !important;
      bottom: 16px !important;
      left: 50% !important;
      transform: translateX(-50%) translateY(0) !important;
      z-index: 2147483647 !important;
      padding: 8px 16px !important;
      border-radius: 10px !important;
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif !important;
      font-size: 13px !important;
      font-weight: 600 !important;
      pointer-events: none !important;
      opacity: 0 !important;
      transition: opacity 0.2s, transform 0.2s !important;
      backdrop-filter: blur(8px) !important;
      display: flex !important;
      align-items: center !important;
      gap: 8px !important;
      max-width: 90vw !important;
      text-align: center !important;
    }
    #qh-toast.qh-show {
      opacity: 1 !important;
      transform: translateX(-50%) translateY(0) !important;
    }
    #qh-toast.qh-hide {
      opacity: 0 !important;
      transform: translateX(-50%) translateY(6px) !important;
    }
    #qh-toast.qh-error {
      background: rgba(26, 5, 5, 0.94) !important;
      color: #f87171 !important;
      border: 1px solid rgba(239, 68, 68, 0.4) !important;
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3) !important;
    }
    #qh-toast.qh-success {
      background: rgba(5, 46, 22, 0.94) !important;
      color: #4ade80 !important;
      border: 1px solid rgba(34, 197, 94, 0.4) !important;
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3) !important;
    }
    #qh-toast.qh-letter-badge {
      bottom: 12px !important;
      padding: 2px 10px !important;
      border-radius: 6px !important;
      background: rgba(15, 23, 42, 0.88) !important;
      border: 1px solid rgba(34, 197, 94, 0.4) !important;
      color: #86efac !important;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35) !important;
      font-size: 11px !important;
      font-weight: 700 !important;
      letter-spacing: 1px !important;
      text-transform: uppercase !important;
      cursor: pointer !important;
      user-select: none !important;
      pointer-events: auto !important;
      min-width: 0 !important;
      line-height: 1.4 !important;
    }
    #qh-toast.qh-info {
      background: rgba(15, 17, 23, 0.96) !important;
      color: #38bdf8 !important;
      border: 1.5px solid rgba(56, 189, 248, 0.45) !important;
      box-shadow: 0 8px 30px rgba(56, 189, 248, 0.25) !important;
    }
    .qh-tooltip-btn {
      background: linear-gradient(135deg, #10b981, #059669) !important;
      color: #fff !important;
      border: none !important;
      border-radius: 50% !important;
      width: 34px !important;
      height: 34px !important;
      cursor: pointer !important;
      box-shadow: 0 4px 14px rgba(16, 185, 129, 0.5) !important;
      display: flex !important;
      align-items: center !important;
      justify-content: center !important;
      font-size: 17px !important;
      transition: transform 0.15s ease !important;
    }
    .qh-tooltip-btn:hover {
      transform: scale(1.15) !important;
    }
  `;
  document.head.appendChild(style);

  // ── Gestionnaire de Toast & Badge de Lettre ──
  let toastTimer = null;

  function removeToast() {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    const toast = document.getElementById('qh-toast');
    if (toast) {
      toast.classList.remove('qh-show');
      toast.classList.add('qh-hide');
      setTimeout(() => toast.remove(), 150);
    }
  }

  // Fait disparaître la lettre ou le halo immédiatement au clic n'importe où sur la page
  document.addEventListener('click', (e) => {
    if (!e.isTrusted) return; // Ne pas fermer sur les clics simulés
    removeToast();
    document.querySelectorAll('.qh-selected-option').forEach(el => el.classList.remove('qh-selected-option'));
  }, { capture: true, passive: true });

  document.addEventListener('mousedown', (e) => {
    if (!e.isTrusted) return; // Ne pas fermer sur les clics simulés
    removeToast();
    document.querySelectorAll('.qh-selected-option').forEach(el => el.classList.remove('qh-selected-option'));
  }, { capture: true, passive: true });

  // Affiche UNIQUEMENT la lettre (disparaît après 1 seconde ou au clic)
  function showLetterBadge(lettersStr) {
    removeToast();

    const toast = document.createElement('div');
    toast.id = 'qh-toast';
    toast.className = 'qh-letter-badge';
    toast.textContent = lettersStr;
    toast.title = 'Cliquer pour fermer';

    toast.addEventListener('click', (e) => {
      e.stopPropagation();
      removeToast();
      document.querySelectorAll('.qh-selected-option').forEach(el => el.classList.remove('qh-selected-option'));
    });

    document.body.appendChild(toast);

    requestAnimationFrame(() => {
      toast.classList.add('qh-show');
    });

    // Disparaît automatiquement après exactement 1 seconde (1000ms)
    toastTimer = setTimeout(() => {
      removeToast();
    }, 1000);
  }

  function showToast(message, type = 'info', duration = 1500) {
    removeToast();

    const toast = document.createElement('div');
    toast.id = 'qh-toast';
    toast.className = `qh-${type}`;
    toast.textContent = message;
    document.body.appendChild(toast);

    requestAnimationFrame(() => {
      toast.classList.add('qh-show');
    });

    toastTimer = setTimeout(() => {
      removeToast();
    }, duration);
  }

  // ── Messages from popup ──
  try {
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg.action === 'togglePanel') {
        panelVisible ? hidePanel() : showPanel();
      }
      if (msg.action === 'autoSolveCurrent') {
        autoSolveVisibleQuestion();
      }
    });
  } catch (e) { /* ignore */ }

  // ═══════════════════════════════════════════════════════════
  //  SELECTION & RACCOURCIS CLAVIER (Alt + A / Alt + S)
  // ═══════════════════════════════════════════════════════════

  let selectionTimeout = null;

  document.addEventListener('mouseup', function (e) {
    if (panel && panel.contains(e.target)) return;
    if (tooltip && tooltip.contains(e.target)) return;

    clearTimeout(selectionTimeout);
    selectionTimeout = setTimeout(() => {
      try {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed) { removeTooltip(); return; }
        const selectedText = sel.toString().trim();
        if (selectedText.length >= 2) {
          showTooltipButton(e.clientX, e.clientY, selectedText, sel.anchorNode);
        } else {
          removeTooltip();
        }
      } catch (err) { /* ignore */ }
    }, 60);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') removeTooltip();

    // Ctrl + Shift + Q: Ouvrir/fermer le panneau flottant
    if (e.ctrlKey && e.shiftKey && (e.key === 'Q' || e.key === 'q')) {
      e.preventDefault();
      panelVisible ? hidePanel() : showPanel();
    }

    // Alt + A ou Alt + S: Détecter et cocher automatiquement la question
    if (e.altKey && (e.key === 'a' || e.key === 'A' || e.key === 's' || e.key === 'S')) {
      e.preventDefault();
      autoSolveVisibleQuestion();
    }
  });

  // ── Bouton flottant 🤖 ──
  function showTooltipButton(clientX, clientY, selectedText, anchorNode) {
    removeTooltip();

    tooltip = document.createElement('div');
    tooltip.id = 'qh-tooltip';

    const btn = document.createElement('button');
    btn.className = 'qh-tooltip-btn';
    btn.textContent = '🤖';
    btn.title = 'Cocher automatiquement la réponse (Alt+A)';
    tooltip.appendChild(btn);
    document.body.appendChild(tooltip);

    const pageX = clientX + window.scrollX;
    const pageY = clientY + window.scrollY;
    let left = pageX + 12;
    let top = pageY - 44;
    if (left + 50 > window.scrollX + window.innerWidth) left = pageX - 45;
    if (top < window.scrollY + 5) top = pageY + 15;

    tooltip.style.cssText = `
      position: absolute !important;
      left: ${left}px !important;
      top: ${top}px !important;
      z-index: 2147483647 !important;
    `;

    btn.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
    btn.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      removeTooltip();
      handleAutoAnswer(selectedText, anchorNode);
    });
  }

  // ═══════════════════════════════════════════════════════════
  //  EXPANSION DE LA QUESTION (Extrait la question complète)
  // ═══════════════════════════════════════════════════════════

  function expandToFullQuestion(anchorNode, selectedText) {
    if (!anchorNode) return selectedText;
    let el = anchorNode.nodeType === 3 ? anchorNode.parentElement : anchorNode;

    // Si le texte surligné contient déjà "Question X" ou a plus de 35 caractères avec un ?, on le garde
    if (selectedText.length > 35 && (selectedText.includes('?') || /Question\s*\d+/i.test(selectedText))) {
      return selectedText;
    }

    // Remonter pour trouver l'élément de titre de la question
    for (let i = 0; i < 6 && el && el !== document.body; i++) {
      const text = el.textContent.trim();
      // Format Blackboard / Moodle : "Question 1. Pourquoi les ODD... ?"
      if ((/Question\s*\d+/i.test(text) || text.includes('?')) && text.length >= 10 && text.length <= 450) {
        return text;
      }
      const headingOrP = el.closest('h1, h2, h3, h4, h5, h6, p, legend, .qtext, [class*="title"], [class*="question"]');
      if (headingOrP) {
        const hText = headingOrP.textContent.trim();
        if (hText.length >= 10 && hText.length <= 450) return hText;
      }
      el = el.parentElement;
    }

    return selectedText;
  }

  // ═══════════════════════════════════════════════════════════
  //  MOTEUR UNIVERSEL DE DÉTECTION DES QUESTIONS & OPTIONS
  // ═══════════════════════════════════════════════════════════

  // Trouve la carte de question spécifique à laquelle appartient anchorNode
  function findSpecificQuestionCard(anchorNode) {
    if (!anchorNode) return findVisibleQuestionElement();
    let el = anchorNode.nodeType === 3 ? anchorNode.parentElement : anchorNode;

    let bestCard = null;

    // Remonter jusqu'à trouver une boîte qui contient 2 à 8 options/radios
    for (let i = 0; i < 10 && el && el !== document.body; i++) {
      const inputs = el.querySelectorAll('input[type="radio"], input[type="checkbox"]');
      // Si cette boîte contient exactement entre 2 et 8 radios, c'est la carte de CETTE question !
      if (inputs.length >= 2 && inputs.length <= 8) {
        return el;
      }

      // Vérifier les cartes avec badges A, B, C, D
      const cards = findLetterBadgedCards(el);
      if (cards.length >= 2 && cards.length <= 8) {
        return el;
      }

      // Vérifier si c'est un conteneur typique de question
      if (el.matches && el.matches('[class*="question"], [class*="quiz-item"], fieldset, [class*="card"]')) {
        bestCard = el;
      }

      el = el.parentElement;
    }

    return bestCard || findVisibleQuestionElement() || document.body;
  }

  // ── Moteur universel de détection des options d'une question ──
  function findUniversalOptions(anchorNode, questionText) {
    const card = findSpecificQuestionCard(anchorNode);

    // Stratégie 1 : Radios ou Checkboxes au sein de CETTE question (Blackboard, Moodle, Canvas, etc.)
    const inputs = [...card.querySelectorAll('input[type="radio"], input[type="checkbox"]')];
    if (inputs.length >= 2) {
      // Regrouper par `name` pour isoler la question courante si plusieurs dans le conteneur
      const groups = {};
      inputs.forEach(inp => {
        const name = inp.name || '__all';
        if (!groups[name]) groups[name] = [];
        groups[name].push(inp);
      });

      let targetInputs = inputs;
      for (const [, grp] of Object.entries(groups)) {
        if (grp.length >= 2 && grp.length <= 8) {
          targetInputs = grp;
          break;
        }
      }

      const res = extractFromInputs(targetInputs);
      if (res.options.length >= 2) return res;
    }

    // Stratégie 2 : Cartes avec lettres A, B, C, D ou symboles (○ A., (A), A.)
    const letterCards = findLetterBadgedCards(card);
    if (letterCards.length >= 2 && letterCards.length <= 8) {
      return {
        options: letterCards.map(c => c.text),
        optionElements: letterCards.map(c => c.element)
      };
    }

    // Stratégie 3 : Rôles ARIA (Google Forms, Tailwind UI, Material UI)
    const ariaEls = [...card.querySelectorAll('[role="radio"], [role="checkbox"], [role="option"]')];
    if (ariaEls.length >= 2 && ariaEls.length <= 8) {
      return {
        options: ariaEls.map(e => cleanOptionText(e.textContent)),
        optionElements: ariaEls
      };
    }

    // Stratégie 4 : Boutons de réponse
    const buttons = [...card.querySelectorAll('button:not(#qh-ask):not(#qh-autosolve):not(#qh-min)')];
    if (buttons.length >= 2 && buttons.length <= 8) {
      return {
        options: buttons.map(b => cleanOptionText(b.textContent)),
        optionElements: buttons
      };
    }

    // Stratégie 5 : Éléments frères sous le titre de la question
    const startEl = anchorNode ? (anchorNode.nodeType === 3 ? anchorNode.parentElement : anchorNode) : null;
    if (startEl) {
      let sibling = startEl.nextElementSibling;
      for (let j = 0; j < 5 && sibling; j++) {
        const cards = findLetterBadgedCards(sibling);
        if (cards.length >= 2) {
          return {
            options: cards.map(c => c.text),
            optionElements: cards.map(c => c.element)
          };
        }
        if (sibling.children.length >= 2 && sibling.children.length <= 8) {
          const childCards = [...sibling.children];
          return {
            options: childCards.map(c => cleanOptionText(c.textContent)),
            optionElements: childCards
          };
        }
        sibling = sibling.nextElementSibling;
      }
    }

    // Stratégie 6 : Recherche globale de cartes A, B, C, D
    const docCards = findLetterBadgedCards(document.body);
    if (docCards.length >= 2 && docCards.length <= 8) {
      return {
        options: docCards.map(c => c.text),
        optionElements: docCards.map(c => c.element)
      };
    }

    return { options: [], optionElements: [] };
  }

  // ── Nettoyage des préfixes de réponse (ex: '○ A.', 'A.', '(A)', 'A)', '1.') ──
  function cleanOptionText(rawText) {
    if (!rawText) return '';
    return rawText
      .trim()
      .replace(/^[○●◯🔘•\-\s]*\(?[A-Da-d0-9]\)?[\.\)\:\-\s]\s*/, '')
      .replace(/^[○●◯🔘•\-\s]+/, '')
      .trim();
  }

  // ── Détection des cartes ou lignes de choix avec lettres A, B, C, D ──
  function findLetterBadgedCards(root) {
    if (!root) return [];
    const found = [];

    const candidates = [...root.querySelectorAll('button, [role="button"], label, li, [class*="card"], [class*="item"], [class*="choice"], [class*="option"], [class*="row"], div')];
    const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
    let currentIdx = 0;

    for (const el of candidates) {
      if (el.children.length > 8 || el.textContent.length > 300) continue;

      const text = el.textContent.trim();
      const expected = letters[currentIdx];

      // Match A., (A), A), ○ A., 🔘 A. même précédé d'un cercle ou d'une puce
      const pattern = new RegExp(`(?:^|[\\s\\n\\r○●◯🔘•\\-\\(\\[])${expected}[\\)\\]\\.:\\-\\s]`, 'i');
      const matchesPattern = pattern.test(text);

      let hasBadge = false;
      if (!matchesPattern) {
        const subEls = el.querySelectorAll('span, div, b, strong, p');
        for (const sub of subEls) {
          const subText = sub.textContent.trim().toUpperCase();
          if (subText === expected || subText === `(${expected})` || subText === `${expected}.`) {
            hasBadge = true;
            break;
          }
        }
      }

      if (matchesPattern || hasBadge) {
        const cleanText = cleanOptionText(text);
        found.push({
          letter: expected,
          text: cleanText || text,
          element: el
        });
        currentIdx++;

        if (currentIdx >= 4) break;
      }
    }

    if (found.length >= 2 && found[0].letter === 'A') {
      return found;
    }
    return [];
  }

  // ── Extraction depuis inputs standards (Blackboard, Moodle, Forms) ──
  function extractFromInputs(inputs) {
    const options = [];
    const optionElements = [];

    inputs.forEach(inp => {
      let labelText = '';
      const label = inp.closest('label') || (inp.id ? document.querySelector(`label[for="${CSS.escape(inp.id)}"]`) : null);
      if (label) {
        labelText = label.textContent.trim();
      } else {
        labelText = (inp.parentElement?.textContent || '').trim();
      }

      const cleanText = cleanOptionText(labelText);
      if (cleanText.length > 0) {
        options.push(cleanText);
        // On enregistre l'input lui-même et son label pour le clic
        optionElements.push(inp);
      }
    });

    return { options, optionElements };
  }

  // ═══════════════════════════════════════════════════════════
  //  SIMULATION DE CLIC UNIVERSEL (React, Vue, Blackboard, Moodle)
  // ═══════════════════════════════════════════════════════════

  function simulateClick(element) {
    if (!element) return;

    // Dérouler doucement jusqu'à l'option pour que l'utilisateur la voie
    try {
      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (_) {}

    // 1. Si un input radio/checkbox est associé ou contenu à l'intérieur
    const input = element.tagName === 'INPUT' ? element : element.querySelector('input[type="radio"], input[type="checkbox"]');
    if (input) {
      try {
        const proto = Object.getPrototypeOf(input);
        const desc = Object.getOwnPropertyDescriptor(proto, 'checked') || Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'checked');
        if (desc && desc.set) desc.set.call(input, true);
        else input.checked = true;
      } catch (_) {
        input.checked = true;
      }
    }

    // 2. Déterminer la cible cliquable (label ou élément lui-même)
    let clickable = element;
    let label = null;

    if (element.tagName === 'INPUT') {
      label = element.closest('label') || (element.id ? document.querySelector(`label[for="${CSS.escape(element.id)}"]`) : null);
      const rect = element.getBoundingClientRect();
      const style = window.getComputedStyle(element);
      const isHidden = style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0' || rect.width === 0;
      clickable = isHidden ? (label || element.parentElement || element) : element;
    } else {
      label = element.querySelector('label') || element.closest('label');
    }

    // 3. Séquence complète d'événements Pointer & Mouse
    const mouseOpts = { bubbles: true, cancelable: true, view: window };
    
    // Déclencher sur le clickable principal
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach(evtName => {
      try { clickable.dispatchEvent(new MouseEvent(evtName, mouseOpts)); } catch (_) {}
    });
    try { clickable.click(); } catch (_) {}

    // Si un label ou input distinct existe, déclencher le clic dessus également
    if (label && label !== clickable) {
      ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach(evtName => {
        try { label.dispatchEvent(new MouseEvent(evtName, mouseOpts)); } catch (_) {}
      });
      try { label.click(); } catch (_) {}
    }

    // 4. Événements `input` et `change` pour valider l'état du formulaire
    if (input) {
      try { input.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
      try { input.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}
    }

    // 5. Attributs ARIA pour Google Forms et frameworks accessibles
    if (clickable.getAttribute('role') === 'radio' || clickable.getAttribute('role') === 'checkbox') {
      clickable.setAttribute('aria-checked', 'true');
      clickable.setAttribute('tabindex', '0');
    }

    // 6. Effet visuel : pulse vert éclatant (1 seconde)
    const highlightTarget = label || clickable.closest('div') || clickable;
    highlightTarget.classList.add('qh-selected-option');
    setTimeout(() => {
      highlightTarget.classList.remove('qh-selected-option');
    }, 1000);
  }

  // ═══════════════════════════════════════════════════════════
  //  GESTIONNAIRE PRINCIPAL : handleAutoAnswer
  // ═══════════════════════════════════════════════════════════

  async function handleAutoAnswer(rawQuestionText, anchorNode) {
    if (isProcessing) return;
    isProcessing = true;

    try {
      // 1. Récupérer la vraie question complète (si l'utilisateur n'a surligné qu'un mot)
      const fullQuestion = expandToFullQuestion(anchorNode, rawQuestionText);

      // 2. Détecter les options de réponse universellement
      const { options, optionElements } = findUniversalOptions(anchorNode, fullQuestion);

      const data = await chrome.storage.local.get(['courseContext']);
      const context = data.courseContext || '';

      let answerLetter = '';

      if (options.length >= 2) {
        // Mode rapide QCM structuré
        const response = await chrome.runtime.sendMessage({
          action: 'askAI_autoSelect',
          question: fullQuestion,
          options: options,
          context: context
        });

        if (!response || !response.success) {
          showToast('❌ ' + (response?.error || 'Erreur IA'), 'error', 2000);
          isProcessing = false;
          return;
        }
        answerLetter = response.answer.trim().toUpperCase();
      } else {
        // Mode secours si les options sont dans le texte brut
        const response = await chrome.runtime.sendMessage({
          action: 'askAI',
          question: `Tu es un expert de QCM. Réponds UNIQUEMENT avec la lettre de la bonne réponse (A, B, C ou D).\n\nQuestion:\n${fullQuestion}`,
          context: context
        });

        if (!response || !response.success) {
          showToast('❌ ' + (response?.error || 'Erreur IA'), 'error', 2000);
          isProcessing = false;
          return;
        }
        answerLetter = response.answer.trim().toUpperCase();
      }

      // 3. Extraire la lettre (A, B, C, D)
      const letters = parseAnswerLetters(answerLetter);
      if (letters.length === 0) {
        const fallback = (answerLetter.match(/[A-D]/i) || [answerLetter.substring(0, 2)])[0].toUpperCase();
        showLetterBadge(fallback);
        isProcessing = false;
        return;
      }

      // 4. Cocher la bonne option automatiquement
      if (optionElements.length > 0) {
        for (const letter of letters) {
          const idx = letter.charCodeAt(0) - 65;
          if (idx >= 0 && idx < optionElements.length) {
            simulateClick(optionElements[idx]);
          }
        }
      }

      // 5. Afficher UNIQUEMENT la lettre (sans description, disparaît après 1s ou au clic)
      showLetterBadge(letters.join(', '));

    } catch (err) {
      console.warn('[Quiz AI]', err);
      if (err.message && err.message.includes('context invalidated')) {
        showToast('⚠️ Extension rechargée : actualisez votre page (F5)', 'error', 3000);
      } else {
        showToast('❌ ' + (err.message || 'Erreur'), 'error', 2000);
      }
    }

    isProcessing = false;
  }

  // ═══════════════════════════════════════════════════════════
  //  AUTO-SOLVE QUESTION VISIBLE À L'ÉCRAN (SANS SÉLECTION)
  // ═══════════════════════════════════════════════════════════

  async function autoSolveVisibleQuestion() {
    if (isProcessing) return;

    // Si du texte est surligné, l'utiliser en priorité
    const sel = window.getSelection();
    const selText = sel ? sel.toString().trim() : '';
    if (selText.length >= 2) {
      return handleAutoAnswer(selText, sel.anchorNode);
    }

    // Trouver le conteneur de question le plus proche du centre de l'écran
    const qEl = findVisibleQuestionElement();
    if (!qEl) {
      showToast('⚠️ Cliquez sur la question ou appuyez sur Alt+A pour cocher.', 'info', 3000);
      return;
    }

    const title = extractQuestionTitle(qEl);
    handleAutoAnswer(title, qEl);
  }

  // ── Trouver l'élément question visible au centre de l'écran ──
  function findVisibleQuestionElement() {
    const questionSelectors = [
      '.que', '.quiz-question', '.question', '[class*="question-card"]', '[class*="question-item"]', '[class*="quiz-item"]',
      'fieldset', '[role="radiogroup"]', '.freebirdFormviewerViewItemsItemItem', '.office-form-question',
      '.formulation', '.card', '[data-testid*="question"]'
    ];

    const elements = [...document.querySelectorAll(questionSelectors.join(','))];
    let best = null;
    let minDistance = Infinity;
    const centerY = window.innerHeight / 2;

    for (const el of elements) {
      const rect = el.getBoundingClientRect();
      if (rect.bottom > 60 && rect.top < window.innerHeight - 60) {
        const dist = Math.abs((rect.top + rect.bottom) / 2 - centerY);
        if (dist < minDistance) {
          minDistance = dist;
          best = el;
        }
      }
    }

    // Fallback Blackboard / SCORM : chercher les éléments commençant par "Question X."
    if (!best) {
      const allHeadings = [...document.querySelectorAll('p, h2, h3, h4, div')];
      for (const h of allHeadings) {
        if (/Question\s*\d+[\.\:\-]/i.test(h.textContent.trim())) {
          const rect = h.getBoundingClientRect();
          if (rect.bottom > 60 && rect.top < window.innerHeight - 60) {
            best = h.closest('div[style*="border"], div[class*="question"], div') || h.parentElement;
            break;
          }
        }
      }
    }

    return best;
  }

  // ── Extraire le texte de l'intitulé de la question ──
  function extractQuestionTitle(qEl) {
    if (!qEl) return '';
    const titleEl = qEl.querySelector('.qtext, .question-text, .question-title, .title, h1, h2, h3, h4, h5, legend, [class*="title"], p');
    if (titleEl) return titleEl.textContent.trim();
    return qEl.textContent.substring(0, 350).trim();
  }

  // ═══════════════════════════════════════════════════════════
  //  PARSE ANSWER LETTERS (Robuste : 'B', '**B**', 'Réponse B')
  // ═══════════════════════════════════════════════════════════

  function parseAnswerLetters(aiAnswer) {
    if (!aiAnswer) return [];
    const text = aiAnswer.trim();

    // Cas multiple: "A, C" ou "A, B, D"
    const multiMatch = text.match(/^([A-D](?:\s*,\s*[A-D])+)/i);
    if (multiMatch) {
      return multiMatch[1].toUpperCase().split(',').map(s => s.trim());
    }

    // 1. Correspondance gras: **B**
    const boldMatch = text.match(/\*\*([A-D])\*\*/i);
    if (boldMatch) return [boldMatch[1].toUpperCase()];

    // 2. Correspondance explicite: "réponse est la B", "Answer: B", "Choix B"
    const explicitMatch = text.match(/(?:réponse|answer|lettre|choix|option)\s*(?:est|:|\bis\b)?\s*(?:la\s*)?([A-D])\b/i);
    if (explicitMatch) return [explicitMatch[1].toUpperCase()];

    // 3. Début de chaîne: "B. Parce que..." ou "B)" ou "B"
    const startMatch = text.match(/^([A-D])[\.\)\:\-\s]/i) || text.match(/^([A-D])$/i);
    if (startMatch) return [startMatch[1].toUpperCase()];

    // 4. Première lettre majuscule isolée
    const isolatedMatch = text.match(/\b([A-D])\b/);
    if (isolatedMatch) return [isolatedMatch[1].toUpperCase()];

    if (/^true\b/i.test(text)) return ['A'];
    if (/^false\b/i.test(text)) return ['B'];

    return [];
  }

  function removeTooltip() {
    if (tooltip) { tooltip.remove(); tooltip = null; }
  }

  // ═══════════════════════════════════════════════════════════
  //  PANEL FLOTTANT SUR LA PAGE
  // ═══════════════════════════════════════════════════════════

  function showPanel() {
    if (panel) { panel.style.display = 'flex'; panel.classList.remove('collapsed'); panelVisible = true; return; }
    panel = document.createElement('div');
    panel.id = 'quiz-ai-panel';
    panel.innerHTML = `
      <div class="qh-header" id="qh-drag">
        <span class="qh-icon">🤖</span>
        <span class="qh-title">Quiz AI Helper</span>
        <button class="qh-min" id="qh-min" title="Réduire">─</button>
      </div>
      <div class="qh-body">
        <div class="qh-input-row">
          <textarea id="qh-input" placeholder="Colle ta question ici..." rows="2"></textarea>
        </div>
        <div class="qh-btn-row">
          <button id="qh-autosolve" class="qh-btn-primary" style="background:linear-gradient(135deg, #16a34a, #22c55e);font-weight:700;">⚡ Cocher (Alt+A)</button>
          <button id="qh-ask" class="qh-btn-secondary">🚀 Demander</button>
        </div>
        <div class="qh-results" id="qh-results">
          <div class="qh-placeholder">🎓 Sélectionne du texte ou appuie sur <b>Alt+A</b> pour cocher automatiquement !</div>
        </div>
      </div>
    `;
    document.body.appendChild(panel);
    panelVisible = true;
    setupPanelEvents();
    setupDrag();
  }

  function hidePanel() { if (panel) { panel.classList.add('collapsed'); panelVisible = false; } }

  function setupPanelEvents() {
    const input = document.getElementById('qh-input');
    const askBtn = document.getElementById('qh-ask');
    const autoSolveBtn = document.getElementById('qh-autosolve');
    const minBtn = document.getElementById('qh-min');

    ['keydown', 'keyup', 'keypress'].forEach(evt => { input.addEventListener(evt, e => e.stopPropagation()); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); askInPanel(input.value); } });
    
    askBtn.addEventListener('click', () => askInPanel(input.value));
    if (autoSolveBtn) {
      autoSolveBtn.addEventListener('click', () => autoSolveVisibleQuestion());
    }
    minBtn.addEventListener('click', (e) => { e.stopPropagation(); hidePanel(); });
    panel.addEventListener('click', () => { if (panel.classList.contains('collapsed')) { panel.classList.remove('collapsed'); panelVisible = true; } });
  }

  async function askInPanel(question) {
    question = question.trim(); if (!question) return;
    const results = document.getElementById('qh-results');
    results.innerHTML = '';
    const card = createCard(question, '⏳ L\'IA réfléchit...');
    results.appendChild(card);
    try {
      const data = await chrome.storage.local.get(['courseContext', 'lang', 'format']);
      let prefix = '';
      if (data.lang === 'fr') prefix += '[Réponds en français] ';
      else if (data.lang === 'en') prefix += '[Answer in English] ';
      if (data.format === 'answer_only') prefix += '[Réponse lettre uniquement] ';
      else if (data.format === 'detailed') prefix += '[Explication détaillée] ';
      const response = await chrome.runtime.sendMessage({ action: 'askAI', question: prefix + question, context: data.courseContext || '' });
      card.querySelector('.qh-answer').innerHTML = (response && response.success) ? formatAnswer(response.answer) : `<span style="color:#fca5a5">❌ ${esc(response?.error || 'Erreur')}</span>`;
    } catch (err) { card.querySelector('.qh-answer').innerHTML = `<span style="color:#fca5a5">❌ ${esc(err.message)}</span>`; }
  }

  function setupDrag() {
    const handle = document.getElementById('qh-drag');
    let dragging = false, sx, sy, sl, sb;
    handle.addEventListener('mousedown', (e) => { if (panel.classList.contains('collapsed')) return; dragging = true; panel.classList.add('dragging'); const r = panel.getBoundingClientRect(); sx = e.clientX; sy = e.clientY; sl = r.left; sb = window.innerHeight - r.bottom; e.preventDefault(); });
    document.addEventListener('mousemove', (e) => { if (!dragging) return; panel.style.right = 'auto'; panel.style.left = (sl + e.clientX - sx) + 'px'; panel.style.bottom = (sb - (e.clientY - sy)) + 'px'; });
    document.addEventListener('mouseup', () => { dragging = false; if (panel) panel.classList.remove('dragging'); });
  }

  function createCard(question, initialAnswer) {
    const card = document.createElement('div'); card.className = 'qh-card';
    card.innerHTML = `<div class="qh-question">❓ ${esc(question.substring(0, 150))}${question.length > 150 ? '...' : ''}</div><div class="qh-answer">${initialAnswer}</div>`;
    return card;
  }

  function formatAnswer(text) {
    let out = esc(text);
    out = out.replace(/^([A-D][\.\):])/m, '<span class="qh-letter">$1</span>');
    out = out.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/\n/g, '<br>');
    return out;
  }

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

})();
