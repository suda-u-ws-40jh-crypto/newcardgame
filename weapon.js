// ==========================================
// weapon.js : 4部位装備マスター・ステータス解決・フォーマット・ドロップ生成
// ==========================================

const RARITY_LIST = ["N", "R", "SR", "SSR", "UR", "LR", "MYTHIC"];

const RARITY_STAT_MULT = {
  N: 1.0,
  R: 1.25,
  SR: 1.55,
  SSR: 1.9,
  UR: 2.35,
  LR: 2.9,
  MYTHIC: 3.6
};

export const EQUIPMENT_MASTER_LIST = [
  // --- 武器 (weapon) ---
  {
    equipId: "eq_iron_sword",
    slot: "weapon",
    name: "鋼鉄の戦剣",
    element: "none",
    baseStats: { physAtk: 18, specAtk: 6, physDef: 0, specDef: 0, speed: 2 }
  },
  {
    equipId: "eq_flame_blade",
    slot: "weapon",
    name: "紅蓮の魔剣",
    element: "fire",
    baseStats: { physAtk: 24, specAtk: 14, physDef: 0, specDef: 0, speed: 3 }
  },
  {
    equipId: "eq_aqua_staff",
    slot: "weapon",
    name: "蒼氷の賢者杖",
    element: "water",
    baseStats: { physAtk: 6, specAtk: 26, physDef: 0, specDef: 6, speed: 4 }
  },
  {
    equipId: "eq_gale_bow",
    slot: "weapon",
    name: "疾風の狩猟弓",
    element: "wind",
    baseStats: { physAtk: 20, specAtk: 12, physDef: 0, specDef: 0, speed: 9 }
  },
  {
    equipId: "eq_holy_halberd",
    slot: "weapon",
    name: "聖光の戦槍",
    element: "light",
    baseStats: { physAtk: 22, specAtk: 18, physDef: 4, specDef: 4, speed: 3 }
  },
  {
    equipId: "eq_shadow_scythe",
    slot: "weapon",
    name: "深淵の大鎌",
    element: "dark",
    baseStats: { physAtk: 27, specAtk: 21, physDef: 0, specDef: 0, speed: 5 }
  },

  // --- 兜・頭防具 (helmet) ---
  {
    equipId: "eq_leather_helm",
    slot: "helmet",
    name: "旅人の護り兜",
    element: "none",
    baseStats: { physAtk: 0, specAtk: 0, physDef: 14, specDef: 12, speed: 1 }
  },
  {
    equipId: "eq_knight_visor",
    slot: "helmet",
    name: "重装騎士の鉄兜",
    element: "light",
    baseStats: { physAtk: 4, specAtk: 0, physDef: 22, specDef: 16, speed: -1 }
  },
  {
    equipId: "eq_mystic_circlet",
    slot: "helmet",
    name: "星詠みのサークレット",
    element: "water",
    baseStats: { physAtk: 0, specAtk: 12, physDef: 10, specDef: 22, speed: 4 }
  },

  // --- 首飾り (necklace) ---
  {
    equipId: "eq_ruby_amulet",
    slot: "necklace",
    name: "炎帝の首飾り",
    element: "fire",
    baseStats: { physAtk: 12, specAtk: 12, physDef: 6, specDef: 6, speed: 3 }
  },
  {
    equipId: "eq_wind_pendant",
    slot: "necklace",
    name: "翠風のペンダント",
    element: "wind",
    baseStats: { physAtk: 6, specAtk: 8, physDef: 6, specDef: 8, speed: 11 }
  },
  {
    equipId: "eq_guardian_choker",
    slot: "necklace",
    name: "守護者の聖印",
    element: "light",
    baseStats: { physAtk: 0, specAtk: 6, physDef: 18, specDef: 18, speed: 2 }
  },

  // --- 指輪 (ring) ---
  {
    equipId: "eq_berserk_ring",
    slot: "ring",
    name: "狂戦士の指輪",
    element: "dark",
    baseStats: { physAtk: 18, specAtk: 10, physDef: 0, specDef: 0, speed: 5 }
  },
  {
    equipId: "eq_sage_ring",
    slot: "ring",
    name: "大魔導の指輪",
    element: "water",
    baseStats: { physAtk: 4, specAtk: 20, physDef: 2, specDef: 8, speed: 4 }
  },
  {
    equipId: "eq_swift_band",
    slot: "ring",
    name: "神速の銀指輪",
    element: "wind",
    baseStats: { physAtk: 8, specAtk: 8, physDef: 4, specDef: 4, speed: 13 }
  }
];

export const WEAPON_MASTER_LIST = EQUIPMENT_MASTER_LIST;

export function getAllEquipmentMasters() {
  return EQUIPMENT_MASTER_LIST;
}

export function findEquipmentMaster(equipId) {
  return EQUIPMENT_MASTER_LIST.find(m => m.equipId === equipId || m.id === equipId) || null;
}

export function resolveEquipment(equipInst) {
  if (!equipInst) return null;

  if (typeof equipInst === "string") {
    const master = findEquipmentMaster(equipInst);
    if (!master) return null;
    return {
      uid: equipInst,
      equipId: master.equipId,
      slot: master.slot,
      name: master.name,
      rarity: "N",
      element: master.element || "none",
      physAtk: Number(master.baseStats?.physAtk || 0),
      specAtk: Number(master.baseStats?.specAtk || 0),
      physDef: Number(master.baseStats?.physDef || 0),
      specDef: Number(master.baseStats?.specDef || 0),
      speed: Number(master.baseStats?.speed || 0),
      socketedCardUids: []
    };
  }

  const master = findEquipmentMaster(equipInst.equipId);
  const base = master?.baseStats || {};

  return {
    ...equipInst,
    uid: equipInst.uid || `eq_${Date.now()}`,
    equipId: equipInst.equipId || master?.equipId || "eq_custom",
    slot: equipInst.slot || master?.slot || "weapon",
    name: equipInst.name || master?.name || "名称不明の装備",
    rarity: equipInst.rarity || "N",
    element: equipInst.element || master?.element || "none",
    physAtk: Number(equipInst.physAtk ?? base.physAtk ?? 0),
    specAtk: Number(equipInst.specAtk ?? base.specAtk ?? 0),
    physDef: Number(equipInst.physDef ?? base.physDef ?? 0),
    specDef: Number(equipInst.specDef ?? base.specDef ?? 0),
    speed: Number(equipInst.speed ?? base.speed ?? 0),
    socketedCardUids: Array.isArray(equipInst.socketedCardUids)
      ? equipInst.socketedCardUids
      : []
  };
}

export function formatWeaponStats(equipOrResolved) {
  const eq = resolveEquipment(equipOrResolved);
  if (!eq) return "未装備";

  const parts = [];
  if (eq.physAtk) parts.push(`物攻${eq.physAtk > 0 ? "+" : ""}${eq.physAtk}`);
  if (eq.specAtk) parts.push(`特攻${eq.specAtk > 0 ? "+" : ""}${eq.specAtk}`);
  if (eq.physDef) parts.push(`物防${eq.physDef > 0 ? "+" : ""}${eq.physDef}`);
  if (eq.specDef) parts.push(`特防${eq.specDef > 0 ? "+" : ""}${eq.specDef}`);
  if (eq.speed) parts.push(`速度${eq.speed > 0 ? "+" : ""}${eq.speed}`);

  return parts.length > 0 ? parts.join(" / ") : "ステータス補正なし";
}

export const formatEquipmentStats = formatWeaponStats;

function rollEquipmentRarity(waveNumber = 1, isStageClear = false, luckLevel = 0) {
  const bonus = waveNumber * 4 + (isStageClear ? 14 : 0) + luckLevel * 5;
  const roll = Math.random() * 100 + bonus;

  if (roll >= 155) return "MYTHIC";
  if (roll >= 135) return "LR";
  if (roll >= 115) return "UR";
  if (roll >= 92) return "SSR";
  if (roll >= 68) return "SR";
  if (roll >= 40) return "R";
  return "N";
}

export function generateDropEquipment({
  waveNumber = 1,
  isStageClear = false,
  luckLevel = 0,
  forceSlot = null
} = {}) {
  const pool = forceSlot
    ? EQUIPMENT_MASTER_LIST.filter(m => m.slot === forceSlot)
    : EQUIPMENT_MASTER_LIST;
  const candidates = pool.length > 0 ? pool : EQUIPMENT_MASTER_LIST;
  const master = candidates[Math.floor(Math.random() * candidates.length)];

  const rarity = rollEquipmentRarity(waveNumber, isStageClear, luckLevel);
  const mult = RARITY_STAT_MULT[rarity] || 1.0;

  const scaleStat = val => {
    if (!val) return 0;
    return val > 0 ? Math.max(1, Math.round(val * mult)) : Math.round(val);
  };

  return {
    uid: `eq_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    equipId: master.equipId,
    slot: master.slot,
    name: rarity === "N" ? master.name : `${master.name} [${rarity}]`,
    rarity,
    element: master.element || "none",
    physAtk: scaleStat(master.baseStats.physAtk),
    specAtk: scaleStat(master.baseStats.specAtk),
    physDef: scaleStat(master.baseStats.physDef),
    specDef: scaleStat(master.baseStats.specDef),
    speed: scaleStat(master.baseStats.speed),
    socketedCardUids: []
  };
}
