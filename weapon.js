// ==========================================
// weapon.js : 4部位装備（武器・ヘルメット・ネックレス・指輪）＆7段階レアリティ
// ==========================================

import { RARITY_ORDER, RARITY_STAT_SCALE, rollCardRarity } from "./card.js";

export const EQUIPMENT_MASTERS = [
  // --- 武器 (weapon) ---
  {
    id: "eq_wp_iron_sword",
    slot: "weapon",
    name: "紅蓮の戦刃",
    element: "fire",
    stats: { physAtk: 28, speed: 4 }
  },
  {
    id: "eq_wp_aqua_staff",
    slot: "weapon",
    name: "蒼氷の魔導杖",
    element: "water",
    stats: { specAtk: 30, specDef: 6 }
  },
  {
    id: "eq_wp_gale_dagger",
    slot: "weapon",
    name: "疾風の双短剣",
    element: "wind",
    stats: { physAtk: 20, speed: 16 }
  },
  {
    id: "eq_wp_holy_mace",
    slot: "weapon",
    name: "聖光の戦鎚",
    element: "light",
    stats: { specAtk: 22, physDef: 10 }
  },
  {
    id: "eq_wp_abyss_scythe",
    slot: "weapon",
    name: "深淵の大鎌",
    element: "dark",
    stats: { physAtk: 24, specAtk: 24 }
  },

  // --- ヘルメット (helmet) ---
  {
    id: "eq_hm_knight_helm",
    slot: "helmet",
    name: "重装騎士の兜",
    element: "none",
    stats: { maxHp: 90, physDef: 18, specDef: 10 }
  },
  {
    id: "eq_hm_flame_crown",
    slot: "helmet",
    name: "業火のサークレット",
    element: "fire",
    stats: { maxHp: 65, physAtk: 14, physDef: 12 }
  },
  {
    id: "eq_hm_mist_hood",
    slot: "helmet",
    name: "水霧のフード",
    element: "water",
    stats: { maxHp: 75, specDef: 20, speed: 5 }
  },

  // --- ネックレス (necklace) ---
  {
    id: "eq_nk_sun_amulet",
    slot: "necklace",
    name: "太陽神のアミュレット",
    element: "light",
    stats: { specAtk: 18, specDef: 15, maxHp: 50 }
  },
  {
    id: "eq_nk_shadow_pendant",
    slot: "necklace",
    name: "夜闇のペンダント",
    element: "dark",
    stats: { physAtk: 16, specAtk: 16, speed: 6 }
  },
  {
    id: "eq_nk_breeze_choker",
    slot: "necklace",
    name: "翠風のチョーカー",
    element: "wind",
    stats: { speed: 14, specDef: 12 }
  },

  // --- 指輪 (ring) ---
  {
    id: "eq_rg_ruby_ring",
    slot: "ring",
    name: "紅玉の闘気指輪",
    element: "fire",
    stats: { physAtk: 18, speed: 6 }
  },
  {
    id: "eq_rg_sapphire_ring",
    slot: "ring",
    name: "蒼玉の叡智指輪",
    element: "water",
    stats: { specAtk: 20, specDef: 8 }
  },
  {
    id: "eq_rg_wind_band",
    slot: "ring",
    name: "神速の風精リング",
    element: "wind",
    stats: { speed: 18, physAtk: 8 }
  },
  {
    id: "eq_rg_eclipse_ring",
    slot: "ring",
    name: "日蝕の双極リング",
    element: "dark",
    stats: { physAtk: 14, specAtk: 14, maxHp: 45 }
  }
];

const EQUIPMENT_MASTER_MAP = new Map(EQUIPMENT_MASTERS.map(e => [e.id, e]));

export function getEquipmentMaster(masterId) {
  return EQUIPMENT_MASTER_MAP.get(masterId) || null;
}

/**
 * 装備インスタンスからレアリティ補正済みの最終ステータスを解決
 */
export function resolveEquipment(eqInst) {
  if (!eqInst) return null;
  const master = EQUIPMENT_MASTER_MAP.get(eqInst.masterId);
  if (!master) return null;

  const rarity = RARITY_ORDER.includes(eqInst.rarity) ? eqInst.rarity : "N";
  const scale = RARITY_STAT_SCALE[rarity] || 1.0;

  const scaledStats = {};
  for (const [k, v] of Object.entries(master.stats)) {
    scaledStats[k] = Math.round(v * scale);
  }

  return {
    ...master,
    uid: eqInst.uid,
    rarity,
    socketedCardUids: eqInst.socketedCardUids || [],
    stats: scaledStats
  };
}

export function createEquipmentInstance(masterId, rarity = "N") {
  return {
    uid: `eq_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    masterId,
    rarity,
    socketedCardUids: []
  };
}

/**
 * ショップ用のランダム装備を1つ生成（運気レベル反映）
 */
export function generateShopEquipment(luckLevel = 0) {
  const master =
    EQUIPMENT_MASTERS[Math.floor(Math.random() * EQUIPMENT_MASTERS.length)];
  const rarity = rollCardRarity(luckLevel);
  const inst = createEquipmentInstance(master.id, rarity);
  const resolved = resolveEquipment(inst);
  const scale = RARITY_STAT_SCALE[rarity] || 1.0;
  const price = Math.round(120 * scale);
  return { inst, resolved, price };
}

export function formatWeaponStats(eqOrMaster) {
  if (!eqOrMaster || !eqOrMaster.stats) return "";
  const s = eqOrMaster.stats;
  const parts = [];
  if (s.maxHp) parts.push(`HP+${s.maxHp}`);
  if (s.physAtk) parts.push(`物攻+${s.physAtk}`);
  if (s.specAtk) parts.push(`特攻+${s.specAtk}`);
  if (s.physDef) parts.push(`物防+${s.physDef}`);
  if (s.specDef) parts.push(`特防+${s.specDef}`);
  if (s.speed) parts.push(`速度+${s.speed}`);
  return parts.join(" / ");
}
