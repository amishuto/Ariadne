import { textrankSentences } from './textrank';
const LABELS = ['Who', 'What', 'Evidence', 'Risk', 'Counter'];
export function fiveBullets(input) {
    const ranked = textrankSentences(input.text ?? `${input.h1 ?? ''} ${input.title}`, 5);
    const bullets = [];
    for (let i = 0; i < LABELS.length; i += 1) {
        const sentence = ranked[i] ?? ranked[ranked.length - 1] ?? input.title;
        bullets.push(`${LABELS[i]}: ${sentence}`.trim());
    }
    return bullets;
}
