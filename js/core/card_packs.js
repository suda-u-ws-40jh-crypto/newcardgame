// ==========================================
// js/core/card_packs.js : 5種カードパック定義と開封ロジック（初期5枚）
// ==========================================

import { generateRandomCardInstance } from "./masters.js";

export const CARD_PACKS = [
  {
    id: "equip_pack",
    name: "装備カードパック",
    icon: "🛡️",
    color: "#10b981",
    shopCost: 400,
    description: "装備スロット・キャラ枠に装着できる「装備専用カード」のみ排出。"
  },
  {
    id: "support_pack",
    name: "補助カードパック",
    icon: "👑",
    color: "#38bdf8",
    shopCost: 520,
    description: "属性一致・マイナス効果なしの「キャラ専用カード」と「回復技カード」が排出。"
  },
  {
    id: "buff_pack",
    name: "バフカードパック",
    icon: "⚡",
    color: "#f59e0b",
    shopCost: 350,
    description: "味方に付与してステータスを増減・負乗算強化する「バフカード」のみ排出。"
  },
  {
    id: "skill_pack",
    name: "技カードパック",
    icon: "⚔️",
    color: "#f43f5e",
    shopCost: 420,
    description: "高倍率の「攻撃技カード」と「回復技カード」が排出。"
  },
  {
    id: "battle_pack",
    name: "戦闘消費パック",
    icon: "🎒",
    color: "#a855f7",
    shopCost: 320,
    description: "バフ・攻撃技・回復技をバランスよく含む戦闘用の総合パック。"
  }
];

export function getCardPackMaster(packId) {
  return CARD_PACKS.find(p => p.id === packId) || CARD_PACKS[4];
}

export function pickCardTypeFromPack(packId) {
  const r = Math.random();
  switch (packId) {
    case "equip_pack":
      return "equip";
    case "support_pack":
      return r < 0.60 ? "char_exclusive" : "skill_heal";
    case "buff_pack":
      return "battle";
    case "skill_pack":
      return r < 0.75 ? "skill_attack" : "skill_heal";
    case "battle_pack":
    default:
      if (r < 0.44) return "battle";
      if (r < 0.80) return "skill_attack";
      return "skill_heal";
  }
}

export function openCardPack(packId, drawCount = 5, options = {}) {
  const luckLevel = Number(options.luckLevel || 0);
  const count = Math.max(1, Math.floor(Number(drawCount) || 5));
  const cards = [];

  for (let i = 0; i < count; i++) {
    const forceCardType = pickCardTypeFromPack(packId);
    cards.push(
      generateRandomCardInstance({
        luckLevel,
        forceCardType
      })
    );
  }
  return cards;
}