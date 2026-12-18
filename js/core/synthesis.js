// ==========================================
// js/core/synthesis.js : カード合成（レア度据え置き・ステータス上昇・fusionCount +1）
// ==========================================

import { appState, persistSaveData, getAllEquippedCardUids } from "./state.js";
import { RARITIES, resolveCard } from "./masters.js";

export function getFusionCost(baseCard) {
  if (!baseCard) return 0;
  const rank = Math.max(0, RARITIES.indexOf(baseCard.rarity || "N"));
  const cnt = Math.max(0, Number(baseCard.fusionCount || 0));
  return 100 + rank * 80 + cnt * 60;
}

export function buildFusedCardInstance(baseCard, matCard) {
  if (!baseCard || !matCard) return null;

  const base = resolveCard(baseCard);
  const nextCount = Number(base.fusionCount || 0) + 1;
  const matBonus = 1 + Math.max(0, RARITIES.indexOf(matCard.rarity || "N")) * 0.15;

  // レア度は据え置き、種類に応じてステータス／倍率を上昇
  if (base.cardType === "skill_attack" || base.cardType === "skill_heal") {
    const step = (base.targetType === "all_enemies" || base.targetType === "all_allies" ? 0.08 : 0.12) * matBonus;
    const newPower = Number((base.power + step).toFixed(2));
    return resolveCard({
      ...base,
      uid: `card_fused_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      power: newPower,
      rarity: base.rarity,
      fusionCount: nextCount
    });
  }

  const newPlus = { ...(base.plus || {}) };
  for (const [stat, val] of Object.entries(newPlus)) {
    if (typeof val !== "number") continue;
    let delta = 0.04 * matBonus;
    if (base.cardType === "equip") delta = 0.02 * matBonus;
    else if (base.cardType === "char_exclusive") delta = 0.06 * matBonus;

    if (val > 0) {
      newPlus[stat] = Number((val + delta).toFixed(2));
    } else if (val <= -1) {
      newPlus[stat] = Number((val - delta).toFixed(2));
    } else {
      newPlus[stat] = Number(val.toFixed(2));
    }
  }

  return resolveCard({
    ...base,
    uid: `card_fused_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    rarity: base.rarity,
    plus: newPlus,
    minus: base.minus ? { ...base.minus } : null,
    fusionCount: nextCount
  });
}

export function executeCardFusion(baseUid, matUid) {
  const { saveData } = appState;
  if (!saveData) return { ok: false, reason: "セーブデータがありません。" };
  if (!baseUid || !matUid || baseUid === matUid) {
    return { ok: false, reason: "異なる2枚のカードを選択してください。" };
  }

  const equippedSet = new Set(getAllEquippedCardUids());
  if (equippedSet.has(baseUid) || equippedSet.has(matUid)) {
    return { ok: false, reason: "装備中のカードは合成に使用できません。" };
  }

  const baseCard = saveData.ownedCards.find(c => c.uid === baseUid);
  const matCard = saveData.ownedCards.find(c => c.uid === matUid);
  if (!baseCard || !matCard) return { ok: false, reason: "カードが見つかりません。" };

  if ((baseCard.cardType || "battle") !== (matCard.cardType || "battle")) {
    return { ok: false, reason: "同じ種類のカード同士のみ合成できます。" };
  }

  const cost = getFusionCost(baseCard);
  if ((saveData.gold || 0) < cost) {
    return { ok: false, reason: `合成費用（${cost} G）が足りません。` };
  }

  const fusedCard = buildFusedCardInstance(baseCard, matCard);
  saveData.gold -= cost;
  saveData.ownedCards = saveData.ownedCards.filter(c => c.uid !== baseUid && c.uid !== matUid);
  saveData.ownedCards.push(fusedCard);
  persistSaveData();

  return { ok: true, fusedCard };
}