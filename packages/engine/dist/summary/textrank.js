const sentenceSplit = /(?<=[。.!?])/;
export function textrankSentences(text = '', topK = 5) {
    const sentences = text.split(sentenceSplit).map((s) => s.trim()).filter(Boolean);
    if (sentences.length <= topK)
        return sentences;
    const scores = sentences.map((sent) => scoreSentence(sent, sentences));
    return sentences
        .map((sentence, idx) => ({ sentence, score: scores[idx] }))
        .sort((a, b) => b.score - a.score)
        .slice(0, topK)
        .map((item) => item.sentence);
}
function scoreSentence(sentence, sentences) {
    const words = tokenize(sentence);
    if (words.length === 0)
        return 0;
    let score = 0;
    for (const other of sentences) {
        if (other === sentence)
            continue;
        const overlap = intersection(words, tokenize(other)).length;
        score += overlap / (Math.log(words.length) + Math.log(tokenize(other).length) || 1);
    }
    return score;
}
function tokenize(text) {
    return text
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter(Boolean);
}
function intersection(a, b) {
    const B = new Set(b);
    return a.filter((item) => B.has(item));
}
