export function evidenceScore(page) {
    const wCitation = 0.4;
    const wNumbers = 0.3;
    const wLinks = 0.3;
    const score = (page.hasCitation ? wCitation : 0) + (page.hasNumbers ? wNumbers : 0) + wLinks * page.linkDensity;
    return Number(score.toFixed(3));
}
