(function (global) {
  'use strict';

  const DEFAULT_INITIAL_WEIGHT = 60.0;
  const MIN_WEIGHT = 20.0;
  const MAX_WEIGHT = 300.0;
  const TYPEWRITER_INTERVAL_MS = 35;

  let currentRange = '7';
  let showAllHistory = false;
  let currentEmotion = 'normal';
  let currentDialogue = null;
  let messagesConfig = { ok: false, categories: [] };
  let deferredInstallPrompt = null;
  let toastTimer = null;

  // Typewriter state
  let typewriterTimer = null;
  let typewriterFullText = '';
  let isTypewriting = false;

  function $(id) {
    return document.getElementById(id);
  }

  function clampWeight(val) {
    const num = Number(val);
    if (!Number.isFinite(num)) return DEFAULT_INITIAL_WEIGHT;
    const clamped = Math.min(MAX_WEIGHT, Math.max(MIN_WEIGHT, num));
    return Math.round(clamped * 10) / 10;
  }

  function showToast(message) {
    const el = $('toast');
    if (!el) return;
    el.textContent = message;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 2800);
  }

  function stopTypewriter() {
    if (typewriterTimer !== null) {
      clearInterval(typewriterTimer);
      typewriterTimer = null;
    }
    isTypewriting = false;
    const bubble = $('speech-bubble');
    if (bubble) bubble.classList.remove('is-typing');
  }

  function finishTypewriter() {
    if (!isTypewriting) return false;
    stopTypewriter();
    const speechText = $('speech-text');
    if (speechText) {
      speechText.textContent = typewriterFullText;
    }
    return true;
  }

  function startTypewriter(text, instant) {
    // Always clear previous timer before starting so text never interleaves
    stopTypewriter();

    const speechText = $('speech-text');
    const bubble = $('speech-bubble');
    typewriterFullText = typeof text === 'string' ? text : '';

    if (!speechText) return;

    const chars = Array.from(typewriterFullText);
    if (instant || chars.length === 0) {
      speechText.textContent = typewriterFullText;
      return;
    }

    speechText.textContent = '';
    isTypewriting = true;
    if (bubble) bubble.classList.add('is-typing');

    let index = 0;
    typewriterTimer = setInterval(() => {
      index += 1;
      speechText.textContent = chars.slice(0, index).join('');
      if (index >= chars.length) {
        stopTypewriter();
      }
    }, TYPEWRITER_INTERVAL_MS);
  }

  function updateCharacterDisplay(dialogue, options) {
    const { Character, Storage } = global.DietApp;
    const settings = Storage.getSettings();
    const emotion = Character.normalizeEmotion(dialogue.emotion);
    const text = dialogue.message || dialogue.text || '';
    const instant = Boolean(options && options.instant);

    currentEmotion = emotion;
    currentDialogue = Object.assign({}, dialogue, { emotion, message: text });

    const stage = $('character-stage');
    const visual = $('character-visual');
    const badge = $('emotion-badge');
    const label = $('emotion-label');
    const sourceTag = $('speech-source-tag');
    const nameEl = $('character-name-display');

    if (stage) stage.dataset.emotion = emotion;
    if (badge) badge.dataset.emotion = emotion;
    if (label) label.textContent = Character.EMOTION_META[emotion].label;
    if (nameEl) nameEl.textContent = settings.characterName;

    Character.renderCharacterVisual(visual, emotion, {
      keepCurrent: Boolean(options && options.keepCurrent),
    });

    if (sourceTag) {
      if (dialogue.source === 'preview') {
        sourceTag.textContent = 'プレビュー';
      } else if (dialogue.categoryName) {
        sourceTag.textContent = dialogue.categoryName;
      } else {
        sourceTag.textContent = 'パートナー';
      }
    }

    startTypewriter(text, instant);

    if (!options || options.recordHistory !== false) {
      Storage.saveMessageHistory(dialogue.categoryId, text);
    }
  }

  function showContextualMessage(targetDate) {
    const { Storage, Stats, Messages } = global.DietApp;
    const records = Storage.getRecords();
    const settings = Storage.getSettings();
    const metrics = Stats.buildMetrics(records, targetDate || null, settings.targetWeight);
    const history = Storage.getMessageHistory();
    const selected = Messages.selectMessage(messagesConfig, metrics, history);
    updateCharacterDisplay(selected);
  }

  function syncDateControls() {
    const { Storage, Stats } = global.DietApp;
    const dateInput = $('input-date');
    const dateText = $('date-display-text');
    const jumpTodayBtn = $('btn-jump-today');
    const saveLabel = $('btn-save-label');
    const hint = $('record-hint');
    const weightInput = $('input-weight');

    const today = Stats.getTodayDateStr();
    const selectedDate = dateInput.value || today;
    const records = Storage.getRecords();
    const existing = records.find((r) => r.date === selectedDate);

    dateText.textContent = Stats.formatDisplayDate(selectedDate, today);
    jumpTodayBtn.hidden = selectedDate === today;

    if (existing) {
      weightInput.value = existing.weight.toFixed(1);
      saveLabel.textContent =
        selectedDate === today ? '今日の体重を更新する' : 'この日の記録を更新する';
      hint.textContent = '記録済みの日付です（上書き更新されます）';
    } else {
      // Default to latest recorded weight prior to selectedDate, or overall latest
      const prior = records.filter((r) => r.date < selectedDate);
      const ref = prior.length > 0 ? prior[prior.length - 1] : records[records.length - 1];
      const baseWeight = ref ? ref.weight : DEFAULT_INITIAL_WEIGHT;
      weightInput.value = baseWeight.toFixed(1);
      saveLabel.textContent =
        selectedDate === today ? '今日の体重を記録する' : 'この日の体重を記録する';
      hint.textContent = ref
        ? `前回体重（${ref.weight.toFixed(1)} kg）を初期表示しています`
        : '数値入力や微調整ボタンで最初の体重を記録しましょう';
    }
  }

  function renderSummaryAndChart() {
    const { Storage, Stats, ChartView } = global.DietApp;
    const records = Storage.getRecords();
    const settings = Storage.getSettings();
    const fullSeries = Stats.computeSeriesWithMA7(records);
    const metrics = Stats.buildMetrics(records, null, settings.targetWeight);

    // KPI 1: Previous diff
    const prevEl = $('stat-prev-diff');
    prevEl.classList.remove('is-down', 'is-up');
    if (metrics.hasData && metrics.prevDiff !== null) {
      prevEl.textContent = Stats.formatSignedKg(metrics.prevDiff);
      if (metrics.prevDiff < 0) prevEl.classList.add('is-down');
      else if (metrics.prevDiff > 0) prevEl.classList.add('is-up');
    } else {
      prevEl.textContent = '--';
    }

    // KPI 2: 7-day moving average
    const ma7El = $('stat-ma7');
    ma7El.textContent =
      metrics.hasData && metrics.ma7 !== null ? `${metrics.ma7.toFixed(1)} kg` : '--';

    // KPI 3: Goal diff
    const goalEl = $('stat-goal-diff');
    goalEl.classList.remove('is-goal-reached');
    if (settings.targetWeight === null) {
      goalEl.textContent = '未設定';
    } else if (!metrics.hasData) {
      goalEl.textContent = `目標 ${settings.targetWeight.toFixed(1)}`;
    } else if (metrics.targetDiff <= 0) {
      goalEl.textContent = '達成！';
      goalEl.classList.add('is-goal-reached');
    } else {
      goalEl.textContent = `あと ${metrics.targetDiff.toFixed(1)} kg`;
    }

    // Chart
    const filteredSeries = Stats.filterSeriesByRange(fullSeries, currentRange);
    const chartEmpty = $('chart-empty');
    const canvas = $('weight-chart');
    const legendTarget = $('legend-target');

    const result = ChartView.renderWeightChart(canvas, filteredSeries, {
      targetWeight: settings.targetWeight,
      legendTargetEl: legendTarget,
    });

    if (result.rendered) {
      chartEmpty.hidden = true;
    } else {
      chartEmpty.hidden = false;
      const titleEl = chartEmpty.querySelector('.chart-empty-title');
      const subEl = chartEmpty.querySelector('.chart-empty-sub');
      if (result.reason === 'chartjs-unavailable') {
        titleEl.textContent = 'グラフの読み込み待機中';
        subEl.textContent = 'オンライン接続時にChart.jsを読み込むとグラフが表示されます。';
      } else {
        titleEl.textContent = 'まだ記録がありません';
        subEl.textContent = '最初の体重を記録すると、日々の変化と7日平均の推移が表示されます。';
      }
    }

    renderHistory(fullSeries);
  }

  function renderHistory(fullSeries) {
    const { Stats } = global.DietApp;
    const listEl = $('history-list');
    const countEl = $('history-count');
    const toggleBtn = $('btn-toggle-history');

    countEl.textContent = `${fullSeries.length}件`;
    listEl.innerHTML = '';

    if (fullSeries.length === 0) {
      const li = document.createElement('li');
      li.className = 'history-empty-row';
      li.textContent = '記録するとここに履歴が表示されます';
      listEl.appendChild(li);
      toggleBtn.hidden = true;
      return;
    }

    const reversed = fullSeries.slice().reverse();
    const visible = showAllHistory ? reversed : reversed.slice(0, 7);
    const today = Stats.getTodayDateStr();

    for (const item of visible) {
      const li = document.createElement('li');
      li.className = 'history-item';

      const deltaText =
        item.prevDiff === null ? '初回' : Stats.formatSignedKg(item.prevDiff);
      const deltaClass =
        item.prevDiff === null
          ? ''
          : item.prevDiff < 0
            ? 'is-down'
            : item.prevDiff > 0
              ? 'is-up'
              : '';

      li.innerHTML = `
        <div class="history-left">
          <span class="history-date">${Stats.formatDisplayDate(item.date, today)}</span>
          <span class="history-ma7">7日平均 ${item.ma7.toFixed(1)} kg</span>
        </div>
        <div class="history-right">
          <div class="history-numbers">
            <span class="history-weight">${item.weight.toFixed(1)} kg</span>
            <span class="history-delta ${deltaClass}">${deltaText}</span>
          </div>
          <div class="history-actions">
            <button type="button" class="history-action-btn is-edit" data-edit-date="${item.date}" aria-label="${item.date}の記録を編集" title="編集">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
              </svg>
            </button>
            <button type="button" class="history-action-btn is-delete" data-delete-date="${item.date}" aria-label="${item.date}の記録を削除" title="削除">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                <path d="M10 11v6" />
                <path d="M14 11v6" />
              </svg>
            </button>
          </div>
        </div>
      `;
      listEl.appendChild(li);
    }

    if (reversed.length > 7) {
      toggleBtn.hidden = false;
      toggleBtn.textContent = showAllHistory
        ? '直近7件に戻す'
        : `すべての記録を表示（全${reversed.length}件）`;
    } else {
      toggleBtn.hidden = true;
    }
  }

  function adjustWeight(delta) {
    const input = $('input-weight');
    const current = clampWeight(input.value);
    const next = clampWeight(current + delta);
    input.value = next.toFixed(1);
  }

  function attachStepperHold(button) {
    const delta = Number(button.dataset.delta);
    let holdTimeout = null;
    let repeatInterval = null;
    let didRepeat = false;

    const clearTimers = () => {
      clearTimeout(holdTimeout);
      clearInterval(repeatInterval);
      holdTimeout = null;
      repeatInterval = null;
    };

    button.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      didRepeat = false;
      holdTimeout = setTimeout(() => {
        didRepeat = true;
        adjustWeight(delta);
        repeatInterval = setInterval(() => adjustWeight(delta), 95);
      }, 380);
    });

    button.addEventListener('pointerup', clearTimers);
    button.addEventListener('pointerleave', clearTimers);
    button.addEventListener('pointercancel', clearTimers);

    button.addEventListener('click', () => {
      if (didRepeat) {
        didRepeat = false;
        return;
      }
      adjustWeight(delta);
    });
  }

  function handleWeightSubmit(event) {
    event.preventDefault();
    const { Storage, Stats } = global.DietApp;
    const dateInput = $('input-date');
    const weightInput = $('input-weight');

    const date = dateInput.value || Stats.getTodayDateStr();
    const rawVal = Number(weightInput.value);

    if (!Number.isFinite(rawVal) || rawVal < MIN_WEIGHT || rawVal > MAX_WEIGHT) {
      showToast(`${MIN_WEIGHT}〜${MAX_WEIGHT} kgの範囲で入力してください`);
      weightInput.focus();
      return;
    }

    const weight = clampWeight(rawVal);
    weightInput.value = weight.toFixed(1);

    Storage.saveRecord(date, weight);
    syncDateControls();
    renderSummaryAndChart();
    showContextualMessage(date);
    showToast(`${weight.toFixed(1)} kg を記録しました`);
  }

  function openSettingsModal(focusId) {
    const { Storage } = global.DietApp;
    const settings = Storage.getSettings();

    $('setting-target-weight').value =
      settings.targetWeight !== null ? settings.targetWeight.toFixed(1) : '';
    $('setting-character-name').value = settings.characterName;

    document.querySelectorAll('.preview-chip').forEach((chip) => {
      chip.classList.toggle('is-active', chip.dataset.previewEmotion === currentEmotion);
    });

    const modal = $('settings-modal');
    modal.hidden = false;
    document.body.style.overflow = 'hidden';

    if (focusId && $(focusId)) {
      setTimeout(() => $(focusId).focus(), 60);
    }
  }

  function closeSettingsModal() {
    $('settings-modal').hidden = true;
    document.body.style.overflow = '';
  }

  function handleSettingsSubmit(event) {
    event.preventDefault();
    const { Storage, Character } = global.DietApp;

    const targetRaw = $('setting-target-weight').value.trim();
    let targetWeight = null;
    if (targetRaw !== '') {
      const parsed = Number(targetRaw);
      if (!Number.isFinite(parsed) || parsed < MIN_WEIGHT || parsed > MAX_WEIGHT) {
        showToast(`目標体重は${MIN_WEIGHT}〜${MAX_WEIGHT} kgの範囲で入力してください`);
        return;
      }
      targetWeight = clampWeight(parsed);
    }

    Storage.saveSettings({
      targetWeight,
      characterName: $('setting-character-name').value.trim() || 'ミント',
    });

    renderSummaryAndChart();

    const active = currentDialogue || {
      emotion: currentEmotion,
      message: Character.EMOTION_META[currentEmotion].sampleLine,
      source: 'rule',
    };
    updateCharacterDisplay(active, {
      recordHistory: false,
      instant: true,
      keepCurrent: true,
    });

    closeSettingsModal();
    showToast('設定を保存しました');
  }

  function seedDemoDataWithConfirm() {
    const { Storage, Stats } = global.DietApp;
    const existing = Storage.getRecords();
    if (existing.length > 0) {
      const ok = global.confirm(
        '現在の体重データをサンプルデータ（直近14日分）で置き換えますか？'
      );
      if (!ok) return;
    }

    Storage.seedDemoRecords();
    $('input-date').value = Stats.getTodayDateStr();
    syncDateControls();
    renderSummaryAndChart();
    showContextualMessage(null);
    closeSettingsModal();
    showToast('14日分のサンプルデータを読み込みました');
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && global.location.protocol !== 'file:') {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {
          // Ignore SW registration failure in restricted environments
        });
      });
    }
  }

  function setupInstallBanner() {
    const banner = $('install-banner');
    const installBtn = $('btn-install-pwa');
    const dismissBtn = $('btn-dismiss-install');

    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      deferredInstallPrompt = event;
      banner.hidden = false;
    });

    installBtn.addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      try {
        await deferredInstallPrompt.userChoice;
      } finally {
        deferredInstallPrompt = null;
        banner.hidden = true;
      }
    });

    dismissBtn.addEventListener('click', () => {
      banner.hidden = true;
    });

    window.addEventListener('appinstalled', () => {
      banner.hidden = true;
      showToast('ホーム画面に追加されました！');
    });
  }

  function bindEvents() {
    const { Storage, Stats, Character } = global.DietApp;

    // Weight form
    $('weight-form').addEventListener('submit', handleWeightSubmit);
    $('input-weight').addEventListener('blur', () => {
      const val = Number($('input-weight').value);
      if (Number.isFinite(val)) {
        $('input-weight').value = clampWeight(val).toFixed(1);
      }
    });

    // Stepper micro-adjustment buttons
    document.querySelectorAll('.stepper-btn').forEach(attachStepperHold);

    // Date picker
    $('input-date').addEventListener('change', syncDateControls);
    $('btn-jump-today').addEventListener('click', () => {
      $('input-date').value = Stats.getTodayDateStr();
      syncDateControls();
    });

    // Speech bubble tap: immediately finish typewriter if typing
    $('speech-bubble').addEventListener('click', (event) => {
      if (finishTypewriter()) {
        event.stopPropagation();
      }
    });

    // Character avatar tap: skip typewriter if typing, otherwise show another message
    $('character-trigger').addEventListener('click', (event) => {
      event.stopPropagation();
      if (finishTypewriter()) return;
      showContextualMessage(null);
    });

    // Character stage area tap: skip typewriter if typing
    $('character-stage').addEventListener('click', () => {
      finishTypewriter();
    });

    // Period switcher (7d / 30d / all)
    document.querySelectorAll('.segment-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentRange = btn.dataset.range || '7';
        document.querySelectorAll('.segment-btn').forEach((b) => {
          const active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-selected', String(active));
        });
        renderSummaryAndChart();
      });
    });

    // History edit / delete delegation
    $('history-list').addEventListener('click', (event) => {
      const editBtn = event.target.closest('[data-edit-date]');
      if (editBtn) {
        const date = editBtn.dataset.editDate;
        $('input-date').value = date;
        syncDateControls();
        $('weight-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
        showToast(`${date} の記録を読み込みました`);
        return;
      }

      const deleteBtn = event.target.closest('[data-delete-date]');
      if (deleteBtn) {
        const date = deleteBtn.dataset.deleteDate;
        if (global.confirm(`${date} の記録を削除しますか？`)) {
          Storage.deleteRecord(date);
          syncDateControls();
          renderSummaryAndChart();
          showContextualMessage(null);
          showToast(`${date} の記録を削除しました`);
        }
      }
    });

    $('btn-toggle-history').addEventListener('click', () => {
      showAllHistory = !showAllHistory;
      renderSummaryAndChart();
    });

    // Settings modal open/close triggers
    $('btn-open-settings').addEventListener('click', () => openSettingsModal());
    $('tile-goal-btn').addEventListener('click', () => openSettingsModal('setting-target-weight'));
    $('btn-close-settings').addEventListener('click', closeSettingsModal);
    $('settings-modal').addEventListener('click', (event) => {
      if (event.target === $('settings-modal')) {
        closeSettingsModal();
      }
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !$('settings-modal').hidden) {
        closeSettingsModal();
      }
    });

    $('settings-form').addEventListener('submit', handleSettingsSubmit);

    // 5-Emotion preview buttons in settings
    document.querySelectorAll('.preview-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const emo = chip.dataset.previewEmotion;
        document.querySelectorAll('.preview-chip').forEach((c) => {
          c.classList.toggle('is-active', c === chip);
        });
        updateCharacterDisplay(
          {
            emotion: emo,
            message: Character.EMOTION_META[emo].sampleLine,
            source: 'preview',
          },
          { recordHistory: false }
        );
      });
    });

    // Data management actions
    $('btn-seed-demo').addEventListener('click', seedDemoDataWithConfirm);
    $('btn-seed-demo-inline').addEventListener('click', seedDemoDataWithConfirm);

    $('btn-export-json').addEventListener('click', () => {
      const json = Storage.exportDataJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `karulog-backup-${Stats.getTodayDateStr()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('バックアップJSONを書き出しました');
    });

    $('btn-reset-data').addEventListener('click', () => {
      if (global.confirm('保存されているすべての体重記録を削除します。よろしいですか？')) {
        Storage.clearRecords();
        syncDateControls();
        renderSummaryAndChart();
        showContextualMessage(null);
        closeSettingsModal();
        showToast('体重データをすべて削除しました');
      }
    });
  }

  async function init() {
    const { Stats, Messages, Character } = global.DietApp;
    const today = Stats.getTodayDateStr();

    $('input-date').value = today;
    syncDateControls();
    renderSummaryAndChart();
    bindEvents();
    setupInstallBanner();
    registerServiceWorker();

    // Load messages.json and images/manifest.json in parallel (both fall back gracefully on error)
    const [loadedMessages] = await Promise.all([
      Messages.loadMessages(),
      Character.loadImageManifest(),
    ]);
    messagesConfig = loadedMessages;
    showContextualMessage(null);

    // Preload all registered character images in the background (prioritizing the initial emotion)
    Character.preloadImages(currentEmotion);
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
