(function (global) {
  'use strict';

  const VALID_EMOTIONS = ['normal', 'happy', 'cheer', 'worry', 'surprised'];

  function normalizeEmotion(val) {
    if (typeof val === 'string') {
      const cleaned = val.trim().toLowerCase();
      if (VALID_EMOTIONS.includes(cleaned)) return cleaned;
    }
    return 'normal';
  }

  function pickRandom(items) {
    return items[Math.floor(Math.random() * items.length)];
  }

  /**
   * Generates a context-aware offline/dummy response covering all 5 emotions
   * (normal / happy / cheer / worry / surprised) when no API key is configured
   * or when the network is unavailable.
   */
  function generateDummyResponse(metrics) {
    if (!metrics || !metrics.hasData) {
      return {
        emotion: 'normal',
        message: 'おはよう！今日の体重を記録して、無理なくペースを作っていこうね。',
        source: 'offline',
      };
    }

    const { weight, prevDiff, ma7, ma7Diff, targetWeight, targetDiff, totalRecords } = metrics;

    // 1. First-ever entry
    if (totalRecords === 1 || prevDiff === null) {
      const goalHint =
        targetWeight !== null
          ? `目標の${targetWeight.toFixed(1)}kgに向けて、一緒にコツコツ続けようね！`
          : 'まずは毎日記録する習慣から、一緒に楽しく始めようね！';
      return {
        emotion: 'cheer',
        message: `最初の記録（${weight.toFixed(1)}kg）ありがとう！${goalHint}`,
        source: 'offline',
      };
    }

    // 2. Goal achieved!
    if (targetDiff !== null && targetDiff <= 0) {
      return {
        emotion: 'happy',
        message: pickRandom([
          `すごい！目標の${targetWeight.toFixed(1)}kgをクリアしてるよ！これまでの頑張りが本当に立派だね！`,
          `目標達成おめでとう！${weight.toFixed(1)}kg、しっかり結果が出てるよ。このまま心地よくキープしていこうね！`,
        ]),
        source: 'offline',
      };
    }

    // 3. Large single-day swing (+/- 1.2kg or more)
    if (Math.abs(prevDiff) >= 1.2) {
      if (prevDiff < 0) {
        return {
          emotion: 'surprised',
          message: `わっ、前回から${Math.abs(prevDiff).toFixed(1)}kgも減ってる！すごい変化だね。体調は大丈夫？無理しすぎずね！`,
          source: 'offline',
        };
      }
      return {
        emotion: 'surprised',
        message: `おっと、前回より+${prevDiff.toFixed(1)}kg動いたね！水分や食事のタイミングかも。まずは7日平均（${ma7.toFixed(1)}kg）を見て落ち着いていこう！`,
        source: 'offline',
      };
    }

    // 4. Meaningful drop (-0.3kg or better, or clearly below 7-day trend)
    if (prevDiff <= -0.3 || (prevDiff < 0 && ma7Diff !== null && ma7Diff <= -0.3)) {
      const goalPhrase =
        targetDiff !== null ? `目標まであと${targetDiff.toFixed(1)}kgだよ！` : '7日平均もきれいに下がりそうだね！';
      return {
        emotion: 'happy',
        message: pickRandom([
          `やったね！前回より${Math.abs(prevDiff).toFixed(1)}kg減ったよ。${goalPhrase}`,
          `ナイスペース！${weight.toFixed(1)}kgまで落ちてきたね。毎日の積み重ねがちゃんと効いてるよ！`,
        ]),
        source: 'offline',
      };
    }

    // 5. Gentle decrease (-0.1 to -0.2kg)
    if (prevDiff < 0) {
      return {
        emotion: 'cheer',
        message: pickRandom([
          `前回から${Math.abs(prevDiff).toFixed(1)}kgダウン！この小さなマイナスが一番リバウンドしにくいんだよ。いい調子！`,
          `じわっと減ってきたね！7日平均は${ma7.toFixed(1)}kg。今日も焦らず心地よく過ごそうね。`,
        ]),
        source: 'offline',
      };
    }

    // 6. Notable increase (+0.4kg or more)
    if (prevDiff >= 0.4) {
      return {
        emotion: 'worry',
        message: pickRandom([
          `今日は+${prevDiff.toFixed(1)}kg増えたみたい。でも塩分や水分ですぐ揺れるから大丈夫！7日平均（${ma7.toFixed(1)}kg）で見守ろうね。`,
          `少し増えちゃったかな？こういう日もちゃんと記録できたのが一番えらいよ。今日は水分を多めにとってリセットしよう！`,
        ]),
        source: 'offline',
      };
    }

    // 7. Flat or tiny uptick (0.0 to +0.3kg)
    if (prevDiff === 0) {
      return {
        emotion: 'normal',
        message: pickRandom([
          `${weight.toFixed(1)}kgでしっかりキープできてるね！安定してるのはとても良いサインだよ。`,
          `前回と同じ${weight.toFixed(1)}kg！増えずにキープできてるし、今日も記録ありがとう。`,
        ]),
        source: 'offline',
      };
    }

    return {
      emotion: 'cheer',
      message: pickRandom([
        `前回より+${prevDiff.toFixed(1)}kgだけど誤差の範囲だよ！7日平均（${ma7.toFixed(1)}kg）を意識して、気楽に続けようね。`,
        `小さな揺らぎは気にしなくてOK！今日も忘れずに記録できた自分をほめてあげよう。`,
      ]),
      source: 'offline',
    };
  }

  /**
   * Generates a lighthearted message when the user taps the character avatar.
   */
  function generateTapDialogue(metrics) {
    if (!metrics || !metrics.hasData) {
      return {
        emotion: 'cheer',
        message: '下のボタンで体重を微調整して、まずは1回目の記録をしてみよう！',
        source: 'offline',
      };
    }

    const candidates = [
      {
        emotion: 'cheer',
        message: `今の7日平均は${metrics.ma7.toFixed(1)}kgだよ。1日の上下より、この平均ラインを見ていこうね！`,
      },
      {
        emotion: 'normal',
        message: '体重は朝起きてすぐ、同じ条件で測ると変化がわかりやすいよ。',
      },
      {
        emotion: 'happy',
        message: `ここまで合計${metrics.totalRecords}日ぶん記録してるよ！続ける力がいちばんの武器だね。`,
      },
    ];

    if (metrics.targetDiff !== null) {
      if (metrics.targetDiff <= 0) {
        candidates.push({
          emotion: 'happy',
          message: `目標体重（${metrics.targetWeight.toFixed(1)}kg）をキープ中！本当にすごいよ！`,
        });
      } else {
        candidates.push({
          emotion: 'cheer',
          message: `目標の${metrics.targetWeight.toFixed(1)}kgまであと${metrics.targetDiff.toFixed(1)}kg！焦らず一歩ずついこうね。`,
        });
      }
    }

    const picked = pickRandom(candidates);
    return {
      emotion: picked.emotion,
      message: picked.message,
      source: 'offline',
    };
  }

  /**
   * Safely parses JSON response text from Gemini (handling optional code fences).
   */
  function parseGeminiJson(text) {
    if (typeof text !== 'string' || !text.trim()) {
      throw new Error('Empty response from Gemini API');
    }
    let cleaned = text.trim();
    const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenceMatch) {
      cleaned = fenceMatch[1].trim();
    }
    const obj = JSON.parse(cleaned);
    if (!obj || typeof obj.message !== 'string' || !obj.message.trim()) {
      throw new Error('Invalid JSON schema: missing message');
    }
    return {
      message: obj.message.trim(),
      emotion: normalizeEmotion(obj.emotion),
    };
  }

  /**
   * Builds the prompt payload for Gemini API containing today's weight,
   * previous diff, 7-day moving average, and goal diff per SPEC.md §3.4.
   */
  function buildGeminiPrompt(metrics, characterName) {
    const name = characterName || 'ミント';
    const prevDiffText =
      metrics.prevDiff === null
        ? '初回記録のためなし'
        : `${metrics.prevDiff > 0 ? '+' : ''}${metrics.prevDiff.toFixed(1)} kg`;
    const ma7Text =
      metrics.ma7 !== null ? `${metrics.ma7.toFixed(1)} kg` : 'データ不足';
    const targetDiffText =
      metrics.targetDiff === null
        ? '目標未設定'
        : metrics.targetDiff <= 0
          ? `目標達成（目標 ${metrics.targetWeight.toFixed(1)} kg に対し ${metrics.targetDiff.toFixed(1)} kg）`
          : `目標 ${metrics.targetWeight.toFixed(1)} kg まであと ${metrics.targetDiff.toFixed(1)} kg`;

    return [
      `あなたはダイエット支援アプリのパートナーキャラクター「${name}」です。`,
      '明るく清潔感があり、ユーザーを責めずに優しく励ますタメ口寄りの丁寧なトーンで話します。',
      '以下の体重データをもとに、短い応援セリフ（日本語で40〜80文字程度、1〜2文）と最も合う表情を1つ選び、指定のJSON形式のみで返答してください。',
      '',
      '【体重データ】',
      `- 記録日: ${metrics.date}`,
      `- 今日の体重: ${metrics.weight.toFixed(1)} kg`,
      `- 前回との差: ${prevDiffText}`,
      `- 7日間移動平均（トレンド体重）: ${ma7Text}`,
      `- 目標との差: ${targetDiffText}`,
      `- 累計記録日数: ${metrics.totalRecords} 日`,
      '',
      '【出力ルール】',
      '- 必ず {"message": "セリフ", "emotion": "normal|happy|cheer|worry|surprised"} のJSONオブジェクトのみを返すこと。',
      '- emotion は必ず normal, happy, cheer, worry, surprised のいずれか1つを選ぶこと。',
    ].join('\n');
  }

  /**
   * Calls Gemini API if apiKey is present, otherwise returns offline dummy response.
   */
  async function requestCharacterReply(metrics, settings) {
    const apiKey = settings && typeof settings.apiKey === 'string' ? settings.apiKey.trim() : '';
    const model =
      settings && typeof settings.geminiModel === 'string' && settings.geminiModel.trim()
        ? settings.geminiModel.trim()
        : 'gemini-2.5-flash';
    const characterName = (settings && settings.characterName) || 'ミント';

    if (!apiKey) {
      return generateDummyResponse(metrics);
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const payload = {
      contents: [
        {
          role: 'user',
          parts: [{ text: buildGeminiPrompt(metrics, characterName) }],
        },
      ],
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: 200,
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            message: { type: 'STRING' },
            emotion: {
              type: 'STRING',
              enum: VALID_EMOTIONS,
            },
          },
          required: ['message', 'emotion'],
        },
      },
    };

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 12000) : null;

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller ? controller.signal : undefined,
      });

      if (!res.ok) {
        let errDetail = `HTTP ${res.status}`;
        try {
          const errJson = await res.json();
          if (errJson && errJson.error && errJson.error.message) {
            errDetail = errJson.error.message;
          }
        } catch (_ignore) {
          // keep HTTP status
        }
        throw new Error(errDetail);
      }

      const data = await res.json();
      const rawText =
        data &&
        data.candidates &&
        data.candidates[0] &&
        data.candidates[0].content &&
        data.candidates[0].content.parts &&
        data.candidates[0].content.parts[0] &&
        data.candidates[0].content.parts[0].text;

      const parsed = parseGeminiJson(rawText);
      return {
        message: parsed.message,
        emotion: parsed.emotion,
        source: 'gemini',
      };
    } catch (err) {
      const fallback = generateDummyResponse(metrics);
      fallback.source = 'fallback';
      fallback.errorReason = err && err.name === 'AbortError' ? 'タイムアウト' : (err && err.message) || '通信エラー';
      return fallback;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  const api = {
    VALID_EMOTIONS,
    normalizeEmotion,
    generateDummyResponse,
    generateTapDialogue,
    parseGeminiJson,
    buildGeminiPrompt,
    requestCharacterReply,
  };

  global.DietApp = global.DietApp || {};
  global.DietApp.AI = api;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
