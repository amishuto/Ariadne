import { extractKeyphrases } from './phrase';

export function buildAltPerspectiveQuery(title: string, bodySample: string, domain: string): string {
  const keys = extractKeyphrases(title, bodySample, 4).map((k) => `"${k.text}"`);
  const terms = keys.length ? keys.join(' OR ') : `"${title.slice(0, 60)}"`;
  return `(${terms}) -site:${domain} -site:news.google.com`;
}

export function buildPrimarySourceQuery(title: string, bodySample: string): string {
  const keys = extractKeyphrases(title, bodySample, 3).map((k) => `"${k.text}"`);
  const terms = keys.length ? keys.join(' OR ') : `"${title.slice(0, 60)}"`;
  return `(${terms}) (site:gov OR site:edu OR site:doi.org) filetype:pdf`;
}
