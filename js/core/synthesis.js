// ==========================================
// js/core/synthesis.js : カード合成（レア度据え置き・倍率比例強化・プラス枠負小数排除）
// ==========================================

import { appState, persistSaveData, getAllEquippedCardUids } from "./state.js";
import { RARITIES, resolveCard } from "./masters.js";

function roundScaled(val) {
  return Math.abs(val) < 100 ? Number(val.toFixed(2)) : Math.round(val);
}

export function getFusionCost(baseCard) {
  if (!baseCard) return 0;
  const rank = Math.max(0, RARITIES.indexOf(baseCard.rarity || "N"));
  const cnt = Math.max(0, Number(baseCard.fusionCount || 0));
  return Math.round(150 * Math.pow(2.2, rank) + cnt * (120 + rank * 150));
}

export function buildFusedCardInstance(baseCard, matCard) {
  if (!baseCard || !matCard) return null;

  const base = resolveCard(baseCard);
  const nextCount = Number(base.fusionCount || 0) + 1;
  const matRank = Math.max(0, RARITIES.indexOf(matCard.rarity || "N"));
  const baseRatio =
    base.cardType === "char_exclusive" ? 0.16 : base.cardType === "equip" ? 0.08 : 0.12;
  const gainRatio = baseRatio * (1 + matRank * 0.25);

  if (base.cardType === "skill_attack" || base.cardType === "skill_heal") {
    const newPower = roundScaled(base.power * (1 + gainRatio));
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
    if (val > 0 || val <= -1) {
      newPlus[stat] = roundScaled(val * (1 + gainRatio));
    } else {
      // プラス効果枠のマイナス小数乗算は廃止済みのため保持しない
      delete newPlus[stat];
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
    return { ok: false, reason: `合成費用（${cost.toLocaleString("ja-JP")} G）が足りません。` };
  }

  const fusedCard = buildFusedCardInstance(baseCard, matCard);
  saveData.gold -= cost;
  saveData.ownedCards = saveData.ownedCards.filter(c => c.uid !== baseUid && c.uid !== matUid);
  saveData.ownedCards.push(fusedCard);
  persistSaveData();

  return { ok: true, fusedCard };
}