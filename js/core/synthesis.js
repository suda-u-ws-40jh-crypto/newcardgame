// ==========================================
// js/core/synthesis.js : カード合成強化システム（2種分離・レア度順テーブル連動）
// ==========================================

import { appState, persistSaveData, getAllEquippedCardUids } from "./state.js";
import {
  RARITIES,
  RARITY_EFFECT_TABLES,
  formatPlusEffectText,
  formatMinusEffectText
} from "./masters.js";

export function getFusionCost(baseCard) {
  if (!baseCard) return 0;
  const rank = RARITIES.indexOf(baseCard.rarity || "N");
  return 120 + Math.max(0, rank) * 110;
}

export function buildFusedCardInstance(baseCard, matCard) {
  if (!baseCard || !matCard) return null;

  const cardType = baseCard.cardType === "equip" ? "equip" : "battle";
  const curIdx = Math.max(0, RARITIES.indexOf(baseCard.rarity || "N"));
  const nextRarity = RARITIES[Math.min(RARITIES.length - 1, curIdx + 1)];
  const table = RARITY_EFFECT_TABLES[cardType];

  const newPlus = { ...(baseCard.plus || {}) };
  for (const [stat, val] of Object.entries(newPlus)) {
    if (typeof val !== "number") continue;
    if (val > 0) {
      newPlus[stat] = table.posMult[nextRarity];
    } else if (val <= -1) {
      newPlus[stat] = table.largeNeg[nextRarity];
    } else {
      newPlus[stat] = table.smallNeg[nextRarity];
    }
  }

  const newMinus = baseCard.minus ? { ...baseCard.minus } : null;
  if (newMinus && typeof newMinus.value === "number") {
    if (newMinus.type === "percent") {
      newMinus.value = table.percentWeak[nextRarity];
    } else if (newMinus.value <= -1) {
      newMinus.value = table.largeNeg[nextRarity];
    } else {
      newMinus.value = table.smallNeg[nextRarity];
    }
  }

  const baseName = (baseCard.name || "札").replace(/\+\d+$/, "").trim();
  const prevLvMatch = (baseCard.name || "").match(/\+(\d+)$/);
  const nextLv = prevLvMatch ? Number(prevLvMatch[1]) + 1 : 1;

  return {
    ...baseCard,
    uid: `card_fused_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    cardType,
    name: `${baseName} +${nextLv}`,
    rarity: nextRarity,
    plus: newPlus,
    minus: newMinus,
    plusText: formatPlusEffectText(newPlus),
    minusText: formatMinusEffectText(newMinus)
  };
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
  if (!baseCard || !matCard) {
    return { ok: false, reason: "選択されたカードが見つかりません。" };
  }

  if ((baseCard.cardType || "battle") !== (matCard.cardType || "battle")) {
    return { ok: false, reason: "「装備専用」と「戦闘消費」は異なる種類のため合成できません。" };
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
