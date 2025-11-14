export function computeScoreParts(item, context, prefs, now = Date.now()) {
    const semantic = jaccard(item.tags ?? [], prefs.goalTags ?? []);
    const dependency = prefs.mode === 'compare' && context.previous && context.previous.domain === item.domain ? 1 : 0;
    const recency = Math.exp(-Math.abs(now - item.ts) / 3600000);
    const preference = jaccard(item.tags ?? [], prefs.prefTags ?? []);
    const dup = context.duplicates?.has(item.url) ? 1 : 0;
    return { semantic, dependency, recency, preference, dup };
}
function jaccard(a, b) {
    const setA = new Set(a);
    const setB = new Set(b);
    const intersection = [...setA].filter((value) => setB.has(value)).length;
    const union = new Set([...a, ...b]).size;
    return union ? intersection / union : 0;
}
