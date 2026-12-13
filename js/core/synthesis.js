// ==========================================
// js/core/synthesis.js : カード合成強化システム（乗算専用化対応）
// ==========================================

import { appState, persistSaveData, getAllEquippedCardUids } from "./state.js";
import { RARITIES, formatPlusEffectText, formatMinusEffectText } from "./masters.js";

export function getFusionCost(baseCard) {
  if (!baseCard) return 0;
  const rank = RARITIES.indexOf(baseCard.rarity || "N");
  return 80 + Math.max(0, rank) * 70;
}

export function buildFusedCardInstance(baseCard, matCard) {
  if (!baseCard || !matCard) return null;

  const curIdx = Math.max(0, RARITIES.indexOf(baseCard.rarity || "N"));
  const nextRarity = RARITIES[Math.min(RARITIES.length - 1, curIdx + 1)];

  const newPlus = { ...(baseCard.plus || {}) };
  for (const [stat, val] of Object.entries(newPlus)) {
    if (typeof val !== "number") continue;
    if (val > 0) {
      // 通常プラス乗算は倍率強化
      newPlus[stat] = Number((val + 0.12).toFixed(2));
    } else if (val <= -1) {
      // プラス枠の1超負乗算はさらに大きな負乗算に強化（マイナス枠1超と掛けたときの爆発力アップ）
      newPlus[stat] = Number((val - 0.15).toFixed(2));
    } else {
      // プラス枠の小数負乗算は絶対値を少し抑える
      newPlus[stat] = Number(Math.min(-0.5, val + 0.05).toFixed(2));
    }
  }

  const newMinus = baseCard.minus ? { ...baseCard.minus } : null;
  if (newMinus && typeof newMinus.value === "number") {
    if (newMinus.type === "percent") {
      newMinus.value = Math.min(-5, newMinus.value + 5);
    } else if (newMinus.value <= -1) {
      // マイナス枠の1超負乗算は相殺コンボ時の倍率をさらに伸ばす
      newMinus.value = Number((newMinus.value - 0.1).toFixed(2));
    } else {
      // マイナス枠の小数負乗算は緩和後の数値を大きくする（例: -0.9 -> -0.92）
      newMinus.value = Number(Math.max(-0.95, newMinus.value - 0.02).toFixed(2));
    }
  }

  const baseName = (baseCard.name || "紋章").replace(/\+\d+$/, "").trim();
  const prevLvMatch = (baseCard.name || "").match(/\+(\d+)$/);
  const nextLv = prevLvMatch ? Number(prevLvMatch[1]) + 1 : 1;

  return {
    ...baseCard,
    uid: `card_fused_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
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
