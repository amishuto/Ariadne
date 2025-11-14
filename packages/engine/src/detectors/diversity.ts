export function diversityScore(domains: string[]): number {
  if (domains.length === 0) return 0;
  const total = domains.length;
  const freq = domains.reduce<Map<string, number>>((map, domain) => {
    map.set(domain, (map.get(domain) ?? 0) + 1);
    return map;
  }, new Map());
  const hhi = [...freq.values()].reduce((sum, count) => {
    const share = count / total;
    return sum + share * share;
  }, 0);
  return 1 - Math.min(1, hhi);
}
