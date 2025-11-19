// 共通定数（ポスター仕様と一致）
export const EWMA_ALPHA = 0.1; // 距離の基準ベクトル更新係数
export const NOVELTY_WINDOW_K = 10; // 新しさの参照窓幅

// Evidence用：1,000語あたりの“経験的上限”でmin–maxスケール（0〜1）
export const EVIDENCE_MAX_PER_K = {
  citationsPerK: 8,
  quoteLikePerK: 12,
  numericPerK: 30,
  certaintyCuePerK: 15
};

// Curationの重み（検出フラグ→スコア合成→sigmoid）
export const CURATION_WEIGHTS = {
  hasRecBlocks: 1.2,
  hasInfiniteScroll: 1.0,
  hasExtVendorScripts: 0.8,
  hasUtmParams: 0.6
};
