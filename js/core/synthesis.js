// ==========================================
// js/core/synthesis.js : カード合成（コスト計算・強化プレビュー・合成実行）
// ==========================================

import { appState, persistSaveData } from "./state.js";
import { RARITY_ORDER, resolveCard } from "./masters.js";

/**
 * ベースカードのレアリティに応じた合成ゴールド費用を算出
 */
export function getFusionCost(baseCardInst) {
  const baseResolved = resolveCard(baseCardInst);
  if (!baseResolved) return 100;
  const idx = Math.max(0, RARITY_ORDER.indexOf(baseResolved.rarity));
  return (idx + 1) * 90;
}

/**
 * ベースカードと素材カードから、合成後のカードプレビューを生成する
 * ・プラス効果は1.18倍に強化され、レアリティも条件に応じて昇格（最大MYTHIC）
 * ・マイナス効果（割合弱体化 / 乗算弱体化）は種類と対象を保持したまま引き継がれる
 */
export function buildFusedCardInstance(baseInst, matInst) {
  if (!baseInst || !matInst) return null;

  const baseRes = resolveCard(baseInst);
  const matRes = resolveCard(matInst);
  if (!baseRes || !matRes) return null;

  const baseRarIdx = Math.max(0, RARITY_ORDER.indexOf(baseRes.rarity || "N"));
  const matRarIdx = Math.max(0, RARITY_ORDER.indexOf(matRes.rarity || "N"));
  const nextRarIdx = Math.min(
    RARITY_ORDER.length - 1,
    matRarIdx >= baseRarIdx ? baseRarIdx + 1 : baseRarIdx
  );
  const nextRarity = RARITY_ORDER[nextRarIdx];

  const nextFusionLv = (baseInst.fusionLevel || 0) + 1;
  const rawBaseName = (baseRes.name || baseInst.name || "強化カード").replace(/\+\d+$/, "");

  const boostedPlus = {};
  for (const [k, v] of Object.entries(baseRes.plus || {})) {
    if (typeof v === "number") {
      boostedPlus[k] = k === "speed" ? Math.round(v * 1.18) : Number((v * 1.18).toFixed(2));
    }
  }

  return {
    ...baseInst,
    uid: baseInst.uid,
    name: `${rawBaseName}+${nextFusionLv}`,
    rarity: nextRarity,
    element: baseRes.element || "none",
    fusionLevel: nextFusionLv,
    plus: boostedPlus,
    minus: { ...baseRes.minus }
  };
}

/**
 * カード合成を実行し、所持金・倉庫データを更新する
 */
export function executeCardFusion(baseUid, materialUid) {
  const { saveData } = appState;
  if (!saveData || !baseUid || !materialUid || baseUid === materialUid) {
    return { ok: false, reason: "ベースカードと素材カードを正しく選択してください。" };
  }

  const baseCard = saveData.ownedCards.find(c => c.uid === baseUid);
  const matCard = saveData.ownedCards.find(c => c.uid === materialUid);
  if (!baseCard || !matCard) {
    return { ok: false, reason: "選択されたカードが見つかりません。" };
  }

  const cost = getFusionCost(baseCard);
  if ((saveData.gold || 0) < cost) {
    return { ok: false, reason: `合成に必要なゴールド（${cost} G）が足りません。` };
  }

  const fusedCard = buildFusedCardInstance(baseCard, matCard);
  if (!fusedCard) {
    return { ok: false, reason: "合成データの生成に失敗しました。" };
  }

  saveData.gold -= cost;
  saveData.ownedCards = saveData.ownedCards
    .filter(c => c.uid !== materialUid)
    .map(c => (c.uid === baseUid ? fusedCard : c));

  persistSaveData();
  return { ok: true, fusedCard, cost };
}
