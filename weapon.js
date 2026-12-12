// ==========================================
// weapon.js : 4部位装備（武器・兜・首飾り・指輪）解決・ドロップ生成・ステータス計算分離
// ==========================================

import { EQUIP_SLOT_KEYS } from "./state.js";

const RARITIES = ["N", "R", "SR", "SSR", "UR"];
const ELEMENTS = ["fire", "water", "wind", "light", "dark", "none"];

export const EQUIPMENT_MASTER_LIST = [
  {
    equipId: "eq_iron_sword",
    slot: "weapon",
    name: "鋼鉄の戦剣",
    rarity: "N",
    element: "none",
    physAtk: 18,
    specAtk: 6,
    physDef: 0,
    specDef: 0,
    speed: 2
  },
  {
    equipId: "eq_flame_blade",
    slot: "weapon",
    name: "紅蓮の魔剣",
    rarity: "R",
    element: "fire",
    physAtk: 28,
    specAtk: 14,
    physDef: 0,
    specDef: 0,
    speed: 4
  },
  {
    equipId: "eq_astral_staff",
    slot: "weapon",
    name: "星詠みの聖杖",
    rarity: "SR",
    element: "light",
    physAtk: 12,
    specAtk: 42,
    physDef: 4,
    specDef: 10,
    speed: 6
  },
  {
    equipId: "eq_leather_helm",
    slot: "helmet",
    name: "旅人の護り兜",
    rarity: "N",
    element: "none",
    physAtk: 0,
    specAtk: 0,
    physDef: 14,
    specDef: 12,
    speed: 1
  },
  {
    equipId: "eq_knight_helm",
    slot: "helmet",
    name: "聖騎士のサークレット",
    rarity: "SR",
    element: "light",
    physAtk: 4,
    specAtk: 4,
    physDef: 28,
    specDef: 24,
    speed: 3
  },
  {
    equipId: "eq_aqua_amulet",
    slot: "necklace",
    name: "蒼海の首飾り",
    rarity: "R",
    element: "water",
    physAtk: 4,
    specAtk: 16,
    physDef: 6,
    specDef: 20,
    speed: 4
  },
  {
    equipId: "eq_wind_ring",
    slot: "ring",
    name: "疾風の指輪",
    rarity: "R",
    element: "wind",
    physAtk: 12,
    specAtk: 12,
    physDef: 4,
    specDef: 4,
    speed: 11
  }
];

const EQUIP_MASTER_MAP = new Map(EQUIPMENT_MASTER_LIST.map(e => [e.equipId, e]));

/**
 * 装備インスタンスを純粋関数として解決（元のオブジェクトは絶対に書き換えない）
 * ※ ソケットカードの効果はここでは合算せず、バトル計算側で重複なく1回だけ適用する
 */
export function resolveEquipment(eqInst) {
  if (!eqInst) return null;
  const master = EQUIP_MASTER_MAP.get(eqInst.equipId || eqInst.id) || {};

  return {
    uid: eqInst.uid,
    equipId: eqInst.equipId || master.equipId || "eq_custom",
    slot: eqInst.slot || master.slot || "weapon",
    name: eqInst.name || master.name || "精霊の武具",
    rarity: eqInst.rarity || master.rarity || "N",
    element: eqInst.element || master.element || "none",
    physAtk: Number(eqInst.physAtk ?? master.physAtk ?? 0),
    specAtk: Number(eqInst.specAtk ?? master.specAtk ?? 0),
    physDef: Number(eqInst.physDef ?? master.physDef ?? 0),
    specDef: Number(eqInst.specDef ?? master.specDef ?? 0),
    speed: Number(eqInst.speed ?? master.speed ?? 0),
    socketedCardUids: Array.isArray(eqInst.socketedCardUids) ? [...eqInst.socketedCardUids] : []
  };
}

/**
 * 装備基礎ステータスの整形表示
 */
export function formatWeaponStats(resEq) {
  if (!resEq) return "";
  const parts = [];
  if (resEq.physAtk) parts.push(`物攻+${resEq.physAtk}`);
  if (resEq.specAtk) parts.push(`特攻+${resEq.specAtk}`);
  if (resEq.physDef) parts.push(`物防+${resEq.physDef}`);
  if (resEq.specDef) parts.push(`特防+${resEq.specDef}`);
  if (resEq.speed) parts.push(`速度+${resEq.speed}`);
  return parts.length > 0 ? parts.join(" / ") : "基本性能";
}

/**
 * ステージクリア・WAVE報酬用の装備・防具ドロップ生成
 */
export function generateDropEquipment({ waveNumber = 1, isStageClear = false, luckLevel = 0 } = {}) {
  const slot = EQUIP_SLOT_KEYS[Math.floor(Math.random() * EQUIP_SLOT_KEYS.length)];
  const element = ELEMENTS[Math.floor(Math.random() * ELEMENTS.length)];

  const bonusRoll = Math.random() * 100 + luckLevel * 4 + waveNumber * 3 + (isStageClear ? 22 : 0);
  let rarity = "N";
  if (bonusRoll > 96) rarity = "UR";
  else if (bonusRoll > 82) rarity = "SSR";
  else if (bonusRoll > 58) rarity = "SR";
  else if (bonusRoll > 28) rarity = "R";

  const rarIdx = RARITIES.indexOf(rarity);
  const scale = 1 + rarIdx * 0.36 + Math.min(0.6, waveNumber * 0.05);

  const slotTitleMap = {
    weapon: ["戦乙女の魔剣", "烈火の大剣", "星屑の魔導杖", "龍牙の双刃"],
    helmet: ["守護騎士の兜", "星詠みのサークレット", "竜鱗のヘルム", "聖光の冠"],
    necklace: ["深海の護符", "太陽神の首飾り", "精霊のロケット", "賢者のペンダント"],
    ring: ["疾風の指輪", "覇王のリング", "魔導の印章指輪", "不屈の誓約輪"]
  };
  const titles = slotTitleMap[slot] || ["冒険者の武具"];
  const title = titles[Math.floor(Math.random() * titles.length)];

  return {
    uid: `eq_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    slot,
    name: `${title}`,
    rarity,
    element,
    physAtk: slot === "weapon" ? Math.round(20 * scale) : slot === "ring" ? Math.round(8 * scale) : Math.round(3 * scale),
    specAtk: slot === "weapon" ? Math.round(20 * scale) : slot === "necklace" ? Math.round(10 * scale) : Math.round(3 * scale),
    physDef: slot === "helmet" ? Math.round(18 * scale) : Math.round(6 * scale),
    specDef: slot === "helmet" || slot === "necklace" ? Math.round(18 * scale) : Math.round(6 * scale),
    speed: slot === "ring" ? Math.round(11 * scale) : Math.round(3 * scale),
    socketedCardUids: []
  };
}
