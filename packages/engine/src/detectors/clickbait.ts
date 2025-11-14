const CLICKBAIT_RE = /(衝撃|驚愕|ヤバい|最強|地獄|天才|!?!!|shock|unbelievable|must see)/i;

export function detectClickbait(title: string): boolean {
  return CLICKBAIT_RE.test(title ?? '');
}
