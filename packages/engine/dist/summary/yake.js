const STOPWORDS = new Set(['the', 'and', 'of', 'to', 'in', 'a', 'は', 'が', 'の', 'を', 'で']);
export function yakeKeywords(text = '', topK = 6) {
    const tokens = text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((token) => token && !STOPWORDS.has(token));
    const freq = new Map();
    tokens.forEach((token, idx) => {
        const current = freq.get(token) ?? 0;
        const distancePenalty = idx / (tokens.length || 1);
        freq.set(token, current + (1 - distancePenalty));
    });
    return [...freq.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, topK)
        .map(([word]) => word);
}
