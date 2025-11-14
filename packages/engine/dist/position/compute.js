import { diversityScore } from '../detectors/diversity';
import { evidenceScore } from '../detectors/evidence';
import { emotionScore } from '../detectors/emotion';
const PRO_WORDS = /(support|推進|賛成|pro)/i;
const CON_WORDS = /(反対|懸念|oppose|critics?)/i;
export function computePosition(page, history) {
    const domains = history.map((item) => item.domain);
    const diversity = diversityScore([...domains, page.domain]);
    const evidence = evidenceScore(page);
    const emotion = emotionScore(page);
    const recency = Math.exp(-Math.abs(Date.now() - page.ts) / 3600000);
    const topic = page.tags?.[0];
    const stance = stanceFromText(page.text ?? `${page.title} ${page.h1 ?? ''}`);
    return {
        diversity: Number(diversity.toFixed(3)),
        evidence,
        emotion,
        recency: Number(recency.toFixed(3)),
        topic,
        stance
    };
}
function stanceFromText(text) {
    if (PRO_WORDS.test(text))
        return 'pro';
    if (CON_WORDS.test(text))
        return 'con';
    return 'neutral';
}
