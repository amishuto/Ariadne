// 軽量・ローカル名詞句抽出（日本語優先／他言語も可）
const JA_STOPS = new Set(['こと', 'もの', 'これ', 'それ', 'ため', 'よう', 'さん', 'です', 'ます', 'する', 'いる', 'ある', 'なる']);
const EN_STOPS = new Set(['the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'with', 'by', 'is', 'are', 'was', 'were']);

export type Keyphrase = { text: string; score: number };

export function extractKeyphrases(title: string, bodySample: string, maxTerms = 5): Keyphrase[] {
  const segmenter =
    typeof (Intl as any).Segmenter !== 'undefined'
      ? new (Intl as any).Segmenter('ja', { granularity: 'word' })
      : null;

  const tokens: string[] = [];
  const pushTok = (t: string) => {
    const s = t.trim();
    if (!s) return;
    if (/^[\p{P}\p{S}]+$/u.test(s)) return;
    tokens.push(s);
  };

  const feed = (txt: string) => {
    if (segmenter) {
      for (const part of segmenter.segment(txt)) pushTok((part as { segment: string }).segment);
    } else {
      for (const part of txt.split(/[\s\u3000、。・,.:;!?()\[\]{}"“”『』]+/)) pushTok(part);
    }
  };

  feed(title);
  feed(bodySample.slice(0, 800));

  const score = new Map<string, number>();
  tokens.forEach((token, index) => {
    const isJa = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(token);
    const isEn = /[A-Za-z]/.test(token);
    if (isJa && (JA_STOPS.has(token) || token.length <= 1)) return;
    if (isEn && (EN_STOPS.has(token.toLowerCase()) || token.length <= 2)) return;
    const properBonus = /^[A-Z]/.test(token) || /[\p{Script=Han}][\p{Script=Katakana}]/u.test(token) ? 0.5 : 0;
    const posBonus = Math.max(0, 1 - index / 20);
    const next = (score.get(token) || 0) + 1 + properBonus + posBonus;
    score.set(token, next);
  });

  return [...score.entries()]
    .map(([text, sc]) => ({ text, score: sc }))
    .filter((k) => k.text.length <= 12)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxTerms);
}
