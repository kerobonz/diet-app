(function (global) {
  'use strict';

  const RECORDS_KEY = 'karulog_records_v1';
  const SETTINGS_KEY = 'karulog_settings_v1';
  const MESSAGE_HISTORY_KEY = 'karulog_message_history_v1';

  const DEFAULT_SETTINGS = {
    targetWeight: null,
    characterName: 'ミント',
    useCustomPng: false,
  };

  function safeParse(raw, fallback) {
    if (!raw) return fallback;
    try {
      return JSON.parse(raw);
    } catch (_err) {
      return fallback;
    }
  }

  function round1(num) {
    return Math.round(Number(num) * 10) / 10;
  }

  function normalizeRecords(list) {
    if (!Array.isArray(list)) return [];
    const byDate = new Map();
    for (const item of list) {
      if (!item || typeof item.date !== 'string') continue;
      const weight = Number(item.weight);
      if (!Number.isFinite(weight) || weight < 20 || weight > 300) continue;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(item.date)) continue;
      byDate.set(item.date, {
        date: item.date,
        weight: round1(weight),
        updatedAt: item.updatedAt || new Date().toISOString(),
      });
    }
    return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  }

  function getRecords() {
    const raw = global.localStorage.getItem(RECORDS_KEY);
    return normalizeRecords(safeParse(raw, []));
  }

  function setRecords(records) {
    const normalized = normalizeRecords(records);
    global.localStorage.setItem(RECORDS_KEY, JSON.stringify(normalized));
    return normalized;
  }

  function saveRecord(date, weight) {
    const rounded = round1(weight);
    const records = getRecords().filter((r) => r.date !== date);
    records.push({
      date,
      weight: rounded,
      updatedAt: new Date().toISOString(),
    });
    return setRecords(records);
  }

  function deleteRecord(date) {
    const records = getRecords().filter((r) => r.date !== date);
    return setRecords(records);
  }

  function clearRecords() {
    global.localStorage.removeItem(RECORDS_KEY);
    return [];
  }

  function getSettings() {
    const raw = global.localStorage.getItem(SETTINGS_KEY);
    const parsed = safeParse(raw, {});
    const target =
      parsed.targetWeight !== null &&
      parsed.targetWeight !== undefined &&
      parsed.targetWeight !== '' &&
      Number.isFinite(Number(parsed.targetWeight))
        ? round1(parsed.targetWeight)
        : null;

    return {
      targetWeight: target,
      characterName:
        typeof parsed.characterName === 'string' && parsed.characterName.trim()
          ? parsed.characterName.trim().slice(0, 16)
          : DEFAULT_SETTINGS.characterName,
      useCustomPng: Boolean(parsed.useCustomPng),
    };
  }

  function saveSettings(partial) {
    const current = getSettings();
    const next = {
      targetWeight:
        partial && Object.prototype.hasOwnProperty.call(partial, 'targetWeight')
          ? partial.targetWeight
          : current.targetWeight,
      characterName:
        partial && Object.prototype.hasOwnProperty.call(partial, 'characterName')
          ? partial.characterName
          : current.characterName,
      useCustomPng:
        partial && Object.prototype.hasOwnProperty.call(partial, 'useCustomPng')
          ? partial.useCustomPng
          : current.useCustomPng,
    };

    if (
      next.targetWeight === '' ||
      next.targetWeight === null ||
      next.targetWeight === undefined ||
      !Number.isFinite(Number(next.targetWeight))
    ) {
      next.targetWeight = null;
    } else {
      next.targetWeight = round1(next.targetWeight);
    }

    next.characterName =
      typeof next.characterName === 'string' && next.characterName.trim()
        ? next.characterName.trim().slice(0, 16)
        : DEFAULT_SETTINGS.characterName;
    next.useCustomPng = Boolean(next.useCustomPng);

    global.localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    return next;
  }

  function getMessageHistory() {
    const raw = global.localStorage.getItem(MESSAGE_HISTORY_KEY);
    const parsed = safeParse(raw, null);
    if (!parsed || typeof parsed !== 'object') {
      return { lastText: '', byCategory: {} };
    }
    return {
      lastText: typeof parsed.lastText === 'string' ? parsed.lastText : '',
      byCategory:
        parsed.byCategory && typeof parsed.byCategory === 'object'
          ? parsed.byCategory
          : {},
    };
  }

  function saveMessageHistory(categoryId, text) {
    if (typeof text !== 'string' || !text.trim()) return;
    const history = getMessageHistory();
    history.lastText = text;
    if (typeof categoryId === 'string' && categoryId) {
      history.byCategory[categoryId] = text;
    }
    global.localStorage.setItem(MESSAGE_HISTORY_KEY, JSON.stringify(history));
  }

  function formatDateLocal(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function seedDemoRecords() {
    const today = new Date();
    // 14 days of natural gentle downward trend (61.4kg -> 59.8kg)
    const sampleWeights = [
      61.4, 61.2, 61.5, 61.0, 60.8, 61.1, 60.7,
      60.5, 60.6, 60.3, 60.1, 60.2, 59.9, 59.8,
    ];
    const records = sampleWeights.map((weight, idx) => {
      const d = new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate() - (sampleWeights.length - 1 - idx)
      );
      return {
        date: formatDateLocal(d),
        weight,
        updatedAt: new Date().toISOString(),
      };
    });
    setRecords(records);
    const settings = getSettings();
    if (settings.targetWeight === null) {
      saveSettings({ targetWeight: 58.0 });
    }
    return records;
  }

  function exportDataJson() {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        app: 'karulog-pwa',
        settings: getSettings(),
        records: getRecords(),
      },
      null,
      2
    );
  }

  const api = {
    DEFAULT_SETTINGS,
    getRecords,
    setRecords,
    saveRecord,
    deleteRecord,
    clearRecords,
    getSettings,
    saveSettings,
    getMessageHistory,
    saveMessageHistory,
    seedDemoRecords,
    exportDataJson,
  };

  global.DietApp = global.DietApp || {};
  global.DietApp.Storage = api;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
