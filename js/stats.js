(function (global) {
  'use strict';

  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  const WEEKDAYS_JA = ['日', '月', '火', '水', '木', '金', '土'];

  function round1(value) {
    return Math.round(value * 10) / 10;
  }

  function round2(value) {
    return Math.round(value * 100) / 100;
  }

  function getTodayDateStr(now) {
    const d = now instanceof Date ? now : new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function parseDateStr(dateStr) {
    const parts = String(dateStr).split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function diffDays(dateStrA, dateStrB) {
    const a = parseDateStr(dateStrA);
    const b = parseDateStr(dateStrB);
    if (!a || !b) return 0;
    return Math.round((b.getTime() - a.getTime()) / MS_PER_DAY);
  }

  function formatDisplayDate(dateStr, todayStr) {
    const today = todayStr || getTodayDateStr();
    const d = parseDateStr(dateStr);
    if (!d) return dateStr;
    const m = d.getMonth() + 1;
    const day = d.getDate();
    const wd = WEEKDAYS_JA[d.getDay()];
    if (dateStr === today) {
      return `今日 (${m}/${day} ${wd})`;
    }
    return `${d.getFullYear()}/${m}/${day} (${wd})`;
  }

  function formatShortDate(dateStr) {
    const d = parseDateStr(dateStr);
    if (!d) return dateStr;
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }

  function formatSignedKg(diff) {
    if (diff === null || diff === undefined || !Number.isFinite(diff)) return '--';
    const rounded = round1(diff);
    if (rounded === 0) return '±0.0 kg';
    const sign = rounded > 0 ? '+' : '';
    return `${sign}${rounded.toFixed(1)} kg`;
  }

  /**
   * Computes 7-day rolling moving average (calendar 7-day window [date - 6d, date])
   * and previous-entry diff for each record sorted chronologically ascending.
   */
  function computeSeriesWithMA7(records) {
    if (!Array.isArray(records) || records.length === 0) return [];

    const sorted = records
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date));

    const result = [];
    for (let i = 0; i < sorted.length; i++) {
      const current = sorted[i];
      const currentDate = parseDateStr(current.date);
      const currentMs = currentDate ? currentDate.getTime() : 0;

      let sum = 0;
      let count = 0;
      for (let j = i; j >= 0; j--) {
        const candidateDate = parseDateStr(sorted[j].date);
        const daysApart = candidateDate
          ? Math.round((currentMs - candidateDate.getTime()) / MS_PER_DAY)
          : i - j;
        if (daysApart > 6) break;
        sum += Number(sorted[j].weight);
        count += 1;
      }

      const prevWeight = i > 0 ? Number(sorted[i - 1].weight) : null;
      const prevDiff =
        prevWeight !== null ? round1(Number(current.weight) - prevWeight) : null;
      const ma7 = count > 0 ? round2(sum / count) : Number(current.weight);

      result.push({
        date: current.date,
        weight: round1(Number(current.weight)),
        ma7,
        ma7Count: count,
        prevWeight,
        prevDiff,
      });
    }

    return result;
  }

  /**
   * Filters already-computed series (preserving true MA7 values) by range:
   * '7' (latest 7 days), '30' (latest 30 days), or 'all'.
   */
  function filterSeriesByRange(series, range) {
    if (!Array.isArray(series) || series.length === 0) return [];
    if (range === 'all') return series;

    const days = range === '30' ? 30 : 7;
    const latestDate = series[series.length - 1].date;
    return series.filter((point) => {
      const delta = diffDays(point.date, latestDate);
      return delta >= 0 && delta < days;
    });
  }

  /**
   * Computes consecutive recorded calendar days ending at anchorDate.
   */
  function computeStreakDays(records, anchorDate) {
    if (!Array.isArray(records) || records.length === 0 || !anchorDate) return 0;

    const dateSet = new Set(records.map((r) => r.date));
    if (!dateSet.has(anchorDate)) return 0;

    const anchor = parseDateStr(anchorDate);
    if (!anchor) return 0;

    let streak = 0;
    const cursor = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate());
    while (true) {
      const y = cursor.getFullYear();
      const m = String(cursor.getMonth() + 1).padStart(2, '0');
      const d = String(cursor.getDate()).padStart(2, '0');
      const key = `${y}-${m}-${d}`;
      if (!dateSet.has(key)) break;
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
  }

  /**
   * Builds structured metrics for a given date (or the latest entry) to drive
   * KPI cards and rule-based message selection.
   */
  function buildMetrics(records, targetDate, targetWeight, todayStr) {
    const today = todayStr || getTodayDateStr();
    const series = computeSeriesWithMA7(records);
    if (series.length === 0) {
      return {
        hasData: false,
        date: targetDate || today,
        weight: null,
        prevWeight: null,
        prevDiff: null,
        ma7: null,
        ma7Diff: null,
        targetWeight: targetWeight ?? null,
        targetDiff: null,
        totalRecords: 0,
        streakDays: 0,
      };
    }

    let entry = series[series.length - 1];
    if (targetDate) {
      const exact = series.find((item) => item.date === targetDate);
      if (exact) entry = exact;
    }

    const ma7Rounded = round1(entry.ma7);
    const ma7Diff = round1(entry.weight - entry.ma7);
    const hasTarget =
      targetWeight !== null &&
      targetWeight !== undefined &&
      Number.isFinite(Number(targetWeight));
    const targetDiff = hasTarget
      ? round1(entry.weight - Number(targetWeight))
      : null;

    // For a specific targetDate (e.g. just recorded), compute streak ending on that date.
    // For startup (targetDate omitted), count active streak if latest record is today or yesterday.
    const rawStreak = computeStreakDays(series, entry.date);
    const streakDays = targetDate
      ? rawStreak
      : diffDays(entry.date, today) <= 1
        ? rawStreak
        : 0;

    return {
      hasData: true,
      date: entry.date,
      weight: entry.weight,
      prevWeight: entry.prevWeight,
      prevDiff: entry.prevDiff,
      ma7: ma7Rounded,
      ma7Exact: entry.ma7,
      ma7Diff,
      targetWeight: hasTarget ? round1(Number(targetWeight)) : null,
      targetDiff,
      totalRecords: series.length,
      streakDays,
    };
  }

  const api = {
    round1,
    round2,
    getTodayDateStr,
    parseDateStr,
    diffDays,
    formatDisplayDate,
    formatShortDate,
    formatSignedKg,
    computeSeriesWithMA7,
    computeStreakDays,
    filterSeriesByRange,
    buildMetrics,
  };

  global.DietApp = global.DietApp || {};
  global.DietApp.Stats = api;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
