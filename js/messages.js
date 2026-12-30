(function (global) {
  'use strict';

  const VALID_EMOTIONS = ['normal', 'happy', 'cheer', 'worry', 'surprised'];
  const DEFAULT_MESSAGES_URL = './messages.json';
  const FLOAT_EPSILON = 1e-9;

  // Minimal safe fallback messages used if messages.json fails to load or parse
  const FALLBACK_MESSAGES = [
    {
      text: '今日も来てくれてありがとう！無理のないペースで体重を記録していこうね。',
      emotion: 'normal',
    },
    {
      text: '毎日のちょっとした記録が、いちばんの力になるよ。一緒に頑張ろうね！',
      emotion: 'cheer',
    },
  ];

  function normalizeEmotion(val) {
    if (typeof val === 'string') {
      const cleaned = val.trim().toLowerCase();
      if (VALID_EMOTIONS.includes(cleaned)) return cleaned;
    }
    return 'normal';
  }

  function sanitizeMessages(list) {
    if (!Array.isArray(list)) return [];
    const valid = [];
    for (const item of list) {
      if (!item || typeof item.text !== 'string') continue;
      const text = item.text.trim();
      if (!text) continue;
      valid.push({
        text,
        emotion: normalizeEmotion(item.emotion),
      });
    }
    return valid;
  }

  function parseMessagesConfig(rawData) {
    if (!rawData || typeof rawData !== 'object' || !Array.isArray(rawData.categories)) {
      throw new Error('messages.json の形式が不正です（categories 配列が必要です）。');
    }

    const categories = [];
    rawData.categories.forEach((cat, idx) => {
      if (!cat || typeof cat !== 'object') {
        console.warn(`[かるログ] categories[${idx}] がオブジェクトではないためスキップしました。`);
        return;
      }
      if (!cat.condition || typeof cat.condition.type !== 'string' || !cat.condition.type.trim()) {
        console.warn(`[かるログ] カテゴリ "${cat.id || idx}" に condition.type がないためスキップしました。`);
        return;
      }
      const messages = sanitizeMessages(cat.messages);
      if (messages.length === 0) {
        console.warn(`[かるログ] カテゴリ "${cat.id || idx}" に有効な messages がないためスキップしました。`);
        return;
      }

      const priorityNum = Number(cat.priority);
      categories.push({
        id: typeof cat.id === 'string' && cat.id.trim() ? cat.id.trim() : `category_${idx}`,
        name: typeof cat.name === 'string' && cat.name.trim() ? cat.name.trim() : 'メッセージ',
        priority: Number.isFinite(priorityNum) ? priorityNum : Number.MAX_SAFE_INTEGER,
        _order: idx,
        condition: {
          type: cat.condition.type.trim(),
          value: cat.condition.value,
        },
        messages,
      });
    });

    if (categories.length === 0) {
      throw new Error('messages.json に有効なカテゴリが1件もありません。');
    }

    // Sort by priority ascending (smaller number takes precedence), keeping file order on ties
    categories.sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      return a._order - b._order;
    });

    return { ok: true, categories };
  }

  /**
   * Loads and validates messages.json safely.
   * Never throws: logs errors to console and returns ok:false so callers can fall back.
   */
  async function loadMessages(url) {
    const targetUrl = url || DEFAULT_MESSAGES_URL;
    try {
      const response = await fetch(targetUrl, { cache: 'no-cache' });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} (${response.statusText || 'Fetch error'})`);
      }
      const rawText = await response.text();
      let parsedJson;
      try {
        parsedJson = JSON.parse(rawText);
      } catch (syntaxErr) {
        throw new Error(`JSON構文エラー（カンマ抜け・括弧の不一致などを確認してください）: ${syntaxErr.message}`);
      }
      return parseMessagesConfig(parsedJson);
    } catch (err) {
      console.error('[かるログ] messages.json の読み込みに失敗したため、フォールバックセリフを使用します:', err);
      return {
        ok: false,
        categories: [],
        error: err && err.message ? err.message : String(err),
      };
    }
  }

  /**
   * Evaluates a single condition rule generically without hardcoding category IDs.
   * Supported types:
   * - no_record
   * - goal_reached
   * - first
   * - diff_min (prevDiff >= value)
   * - diff_max (prevDiff <= value)
   * - streak_min (streakDays >= value)
   * - default
   */
  function evaluateCondition(condition, metrics) {
    if (!condition || typeof condition.type !== 'string') return false;
    const type = condition.type.trim();
    const val = condition.value;
    const m = metrics || { hasData: false, totalRecords: 0, prevDiff: null, targetDiff: null, streakDays: 0 };

    switch (type) {
      case 'no_record': {
        const isNoRecord = !m.hasData || Number(m.totalRecords || 0) === 0;
        return val === false ? !isNoRecord : isNoRecord;
      }

      case 'goal_reached': {
        const isReached =
          Boolean(m.hasData) &&
          m.targetDiff !== null &&
          m.targetDiff !== undefined &&
          Number.isFinite(Number(m.targetDiff)) &&
          Number(m.targetDiff) <= FLOAT_EPSILON;
        return val === false ? !isReached : isReached;
      }

      case 'first': {
        const isFirst =
          Boolean(m.hasData) &&
          (Number(m.totalRecords) === 1 || m.prevDiff === null || m.prevDiff === undefined);
        return val === false ? !isFirst : isFirst;
      }

      case 'diff_min': {
        const threshold = Number(val);
        if (!m.hasData || m.prevDiff === null || m.prevDiff === undefined) return false;
        if (!Number.isFinite(threshold) || !Number.isFinite(Number(m.prevDiff))) return false;
        return Number(m.prevDiff) >= threshold - FLOAT_EPSILON;
      }

      case 'diff_max': {
        const threshold = Number(val);
        if (!m.hasData || m.prevDiff === null || m.prevDiff === undefined) return false;
        if (!Number.isFinite(threshold) || !Number.isFinite(Number(m.prevDiff))) return false;
        return Number(m.prevDiff) <= threshold + FLOAT_EPSILON;
      }

      case 'streak_min': {
        const minDays = Number(val);
        if (!m.hasData || !Number.isFinite(minDays)) return false;
        return Number(m.streakDays || 0) >= minDays;
      }

      case 'default':
        return true;

      default:
        console.warn(`[かるログ] 未対応の condition.type "${type}" が指定されています。`);
        return false;
    }
  }

  /**
   * Evaluates categories in ascending priority order and returns the first match.
   */
  function selectCategory(categories, metrics) {
    if (!Array.isArray(categories) || categories.length === 0) return null;

    const sorted = categories
      .map((cat, idx) => ({ cat, idx }))
      .sort((a, b) => {
        const pa = Number.isFinite(Number(a.cat.priority)) ? Number(a.cat.priority) : Number.MAX_SAFE_INTEGER;
        const pb = Number.isFinite(Number(b.cat.priority)) ? Number(b.cat.priority) : Number.MAX_SAFE_INTEGER;
        if (pa !== pb) return pa - pb;
        return a.idx - b.idx;
      });

    for (const { cat } of sorted) {
      if (evaluateCondition(cat.condition, metrics)) {
        const validMessages = sanitizeMessages(cat.messages);
        if (validMessages.length > 0) {
          return Object.assign({}, cat, { messages: validMessages });
        }
      }
    }

    return null;
  }

  /**
   * Picks a random message from candidates while avoiding repeating the previous message
   * whenever 2 or more distinct candidates are available.
   */
  function pickRandomNonRepeating(candidates, excludeTexts, randomFn) {
    const rand = typeof randomFn === 'function' ? randomFn : Math.random;
    if (!Array.isArray(candidates) || candidates.length === 0) {
      return FALLBACK_MESSAGES[0];
    }

    let pool = candidates;
    if (candidates.length >= 2 && Array.isArray(excludeTexts) && excludeTexts.length > 0) {
      const blocked = new Set(excludeTexts.filter((t) => typeof t === 'string' && t.length > 0));
      const filtered = candidates.filter((item) => !blocked.has(item.text));
      if (filtered.length > 0) {
        pool = filtered;
      } else if (excludeTexts[0]) {
        // If excluding both global & category history emptied the pool, at least avoid immediate repeat
        const relaxed = candidates.filter((item) => item.text !== excludeTexts[0]);
        if (relaxed.length > 0) {
          pool = relaxed;
        }
      }
    }

    const index = Math.min(pool.length - 1, Math.floor(rand() * pool.length));
    return pool[index];
  }

  /**
   * Main entry point: picks the highest-priority matching category and selects a
   * non-repeating random message + emotion, falling back gracefully if unavailable.
   */
  function selectMessage(config, metrics, history, randomFn) {
    const hist = history && typeof history === 'object' ? history : { lastText: '', byCategory: {} };
    const categories = config && Array.isArray(config.categories) ? config.categories : [];
    const matched = selectCategory(categories, metrics);

    if (!matched) {
      const fallbackPicked = pickRandomNonRepeating(
        FALLBACK_MESSAGES,
        [hist.lastText],
        randomFn
      );
      return {
        text: fallbackPicked.text,
        message: fallbackPicked.text,
        emotion: normalizeEmotion(fallbackPicked.emotion),
        categoryId: '_fallback',
        categoryName: 'フォールバック',
        source: 'fallback',
      };
    }

    const lastInCategory =
      hist.byCategory && typeof hist.byCategory[matched.id] === 'string'
        ? hist.byCategory[matched.id]
        : '';
    const picked = pickRandomNonRepeating(
      matched.messages,
      [hist.lastText, lastInCategory],
      randomFn
    );

    return {
      text: picked.text,
      message: picked.text,
      emotion: normalizeEmotion(picked.emotion),
      categoryId: matched.id,
      categoryName: matched.name,
      source: 'rule',
    };
  }

  const api = {
    VALID_EMOTIONS,
    DEFAULT_MESSAGES_URL,
    FALLBACK_MESSAGES,
    normalizeEmotion,
    parseMessagesConfig,
    loadMessages,
    evaluateCondition,
    selectCategory,
    pickRandomNonRepeating,
    selectMessage,
  };

  global.DietApp = global.DietApp || {};
  global.DietApp.Messages = api;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
