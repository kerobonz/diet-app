(function (global) {
  'use strict';

  let chartInstance = null;

  function renderWeightChart(canvas, series, options) {
    const opts = options || {};
    const targetWeight =
      opts.targetWeight !== null &&
      opts.targetWeight !== undefined &&
      Number.isFinite(Number(opts.targetWeight))
        ? Number(opts.targetWeight)
        : null;
    const legendTargetEl = opts.legendTargetEl || null;

    if (!canvas) return { rendered: false, reason: 'no-canvas' };

    if (!Array.isArray(series) || series.length === 0) {
      if (chartInstance) {
        chartInstance.destroy();
        chartInstance = null;
      }
      if (legendTargetEl) legendTargetEl.hidden = true;
      return { rendered: false, reason: 'empty' };
    }

    if (typeof global.Chart === 'undefined') {
      return { rendered: false, reason: 'chartjs-unavailable' };
    }

    const Stats = global.DietApp.Stats;
    const labels = series.map((p) => Stats.formatShortDate(p.date));
    const dailyValues = series.map((p) => p.weight);
    const ma7Values = series.map((p) => p.ma7);

    const allDataWeights = dailyValues.concat(ma7Values);
    const minData = Math.min.apply(null, allDataWeights);
    const maxData = Math.max.apply(null, allDataWeights);

    // Show target line on chart when configured and within a sensible visual range
    const showTargetLine =
      targetWeight !== null &&
      targetWeight >= minData - 6 &&
      targetWeight <= maxData + 6;

    if (legendTargetEl) {
      legendTargetEl.hidden = !showTargetLine;
    }

    const yMinRaw = showTargetLine ? Math.min(minData, targetWeight) : minData;
    const yMaxRaw = showTargetLine ? Math.max(maxData, targetWeight) : maxData;
    const span = Math.max(yMaxRaw - yMinRaw, 1.0);
    const pad = Math.max(0.4, span * 0.18);
    const yMin = Math.floor((yMinRaw - pad) * 2) / 2;
    const yMax = Math.ceil((yMaxRaw + pad) * 2) / 2;

    const ctx = canvas.getContext('2d');
    const gradient = ctx.createLinearGradient(0, 0, 0, canvas.parentElement.clientHeight || 220);
    gradient.addColorStop(0, 'rgba(16, 155, 128, 0.20)');
    gradient.addColorStop(1, 'rgba(16, 155, 128, 0.0)');

    const datasets = [
      {
        label: '日々の体重',
        data: dailyValues,
        borderColor: '#109B80',
        backgroundColor: gradient,
        borderWidth: 2.5,
        fill: true,
        tension: 0.22,
        pointRadius: series.length > 24 ? 2.5 : 4,
        pointHoverRadius: 6,
        pointBackgroundColor: '#FFFFFF',
        pointBorderColor: '#109B80',
        pointBorderWidth: 2.2,
        order: 2,
      },
      {
        label: '7日移動平均',
        data: ma7Values,
        borderColor: '#F07855',
        backgroundColor: 'transparent',
        borderWidth: 2.8,
        fill: false,
        tension: 0.38,
        pointRadius: series.length <= 7 ? 3 : 0,
        pointHoverRadius: 5,
        pointBackgroundColor: '#F07855',
        pointBorderColor: '#FFFFFF',
        pointBorderWidth: 1.5,
        order: 1,
      },
    ];

    if (showTargetLine) {
      datasets.push({
        label: '目標体重',
        data: series.map(() => targetWeight),
        borderColor: '#3B82F6',
        borderWidth: 1.8,
        borderDash: [6, 5],
        fill: false,
        pointRadius: 0,
        pointHoverRadius: 0,
        order: 3,
      });
    }

    if (chartInstance) {
      chartInstance.destroy();
    }

    chartInstance = new global.Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets,
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          mode: 'index',
          intersect: false,
        },
        plugins: {
          legend: {
            display: false,
          },
          tooltip: {
            backgroundColor: 'rgba(22, 43, 40, 0.94)',
            titleColor: '#FFFFFF',
            bodyColor: '#F1F5F4',
            padding: 10,
            cornerRadius: 12,
            displayColors: true,
            boxWidth: 8,
            boxHeight: 8,
            usePointStyle: true,
            callbacks: {
              title: function (items) {
                if (!items.length) return '';
                const idx = items[0].dataIndex;
                return series[idx] ? series[idx].date : items[0].label;
              },
              label: function (context) {
                const val = context.parsed.y;
                if (val === null || val === undefined) return '';
                return ` ${context.dataset.label}: ${Number(val).toFixed(1)} kg`;
              },
            },
          },
        },
        scales: {
          x: {
            grid: {
              display: false,
            },
            border: {
              display: false,
            },
            ticks: {
              color: '#738A86',
              font: {
                family: "'Plus Jakarta Sans', sans-serif",
                size: 11,
                weight: 600,
              },
              maxRotation: 0,
              autoSkip: true,
              maxTicksLimit: 7,
            },
          },
          y: {
            min: yMin,
            max: yMax,
            border: {
              display: false,
            },
            grid: {
              color: 'rgba(20, 82, 74, 0.08)',
            },
            ticks: {
              color: '#738A86',
              font: {
                family: "'Plus Jakarta Sans', sans-serif",
                size: 11,
                weight: 600,
              },
              maxTicksLimit: 6,
              callback: function (value) {
                return Number(value).toFixed(1);
              },
            },
          },
        },
      },
    });

    return { rendered: true };
  }

  global.DietApp = global.DietApp || {};
  global.DietApp.ChartView = {
    renderWeightChart,
  };
})(typeof window !== 'undefined' ? window : globalThis);
