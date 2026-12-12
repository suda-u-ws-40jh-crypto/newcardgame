// ==========================================
// js/core/masters.js : ステージ・キャラ・役割・技・4部位装備・カード生成＆効果解決
// ==========================================

export const RARITY_ORDER = ["N", "R", "SR", "SSR", "UR", "LR", "MYTHIC"];

export const ELEMENT_NAMES = {
  fire: "火",
  water: "水",
  wind: "風",
  light: "光",
  dark: "闇",
  none: "無"
};

export const ELEMENT_ICONS = {
  fire: "🔥",
  water: "💧",
  wind: "🍃",
  light: "✨",
  dark: "🌑",
  none: "⚪"
};

export const STAT_LABELS = {
  physAtk: "物攻",
  specAtk: "特攻",
  physDef: "物防",
  specDef: "特防",
  speed: "速度"
};

// ==========================================
// 1. ステージマスター
// ==========================================
export const STAGES = [
  {
    id: "stage_1",
    name: "第1層：試練の草原",
    totalWaves: 3,
    maxTurns: 4,
    description: "基本戦術と負乗算反転を学ぶ全3WAVEの入門ステージ。"
  },
  {
    id: "stage_2",
    name: "第2層：蒼氷の古代遺跡",
    totalWaves: 4,
    maxTurns: 3,
    description: "属性相性と役割分担が重要になる全4WAVEの中級ステージ。"
  },
  {
    id: "stage_3",
    name: "第3層：紅蓮の魔城回廊",
    totalWaves: 5,
    maxTurns: 3,
    description: "高耐久の敵とボスが待ち受ける全5WAVEの上級ステージ。"
  },
  {
    id: "stage_4",
    name: "終焉層：虚無の玉座（1T決戦）",
    totalWaves: 4,
    maxTurns: 1,
    description: "全WAVEが制限1ターン！同種負乗算の反転コンボが必須の超難関。"
  }
];

// ==========================================
// 2. 役割・スキル・味方＆敵キャラクターマスター
// ==========================================
export const ROLES = {
  attack: {
    id: "attack",
    name: "攻撃役",
    isBacklineProtected: false,
    description: "高火力アタッカー。敵の単体攻撃対象になります。"
  },
  defense: {
    id: "defense",
    name: "防御役",
    isBacklineProtected: false,
    description: "高HP・高耐久の前衛タンク。補助役を敵の単体攻撃から守ります。"
  },
  support: {
    id: "support",
    name: "補助役",
    isBacklineProtected: true,
    description: "回復・バフ担当。前衛（攻撃役・防御役）が生存中は単体攻撃に狙われません。"
  }
};

export const SKILLS = {
  // --- 物理攻撃系 ---
  sk_slash: {
    id: "sk_slash",
    name: "烈風斬撃",
    category: "physical",
    element: "none",
    target: "enemy",
    power: 1.15,
    description: "敵単体に無属性の物理攻撃（倍率1.15倍）。"
  },
  sk_heavy_blow: {
    id: "sk_heavy_blow",
    name: "破砕の重撃",
    category: "physical",
    element: "none",
    target: "enemy",
    power: 1.55,
    description: "敵単体に強力な物理ダメージ（倍率1.55倍）。"
  },
  sk_crimson_cleave: {
    id: "sk_crimson_cleave",
    name: "紅蓮薙ぎ払い",
    category: "physical",
    element: "fire",
    target: "all_enemies",
    power: 1.05,
    description: "敵全体に火属性の物理ダメージ（倍率1.05倍）。"
  },
  sk_gale_shot: {
    id: "sk_gale_shot",
    name: "疾風連撃",
    category: "physical",
    element: "wind",
    target: "enemy",
    power: 1.35,
    description: "敵単体に風属性の高速物理攻撃（倍率1.35倍）。"
  },
  sk_shield_bash: {
    id: "sk_shield_bash",
    name: "重盾強襲",
    category: "physical",
    element: "water",
    target: "enemy",
    power: 1.25,
    description: "敵単体に水属性の物理攻撃（倍率1.25倍）。"
  },
  sk_shadow_edge: {
    id: "sk_shadow_edge",
    name: "影縫いの一閃",
    category: "physical",
    element: "dark",
    target: "enemy",
    power: 1.45,
    description: "敵単体に闇属性の鋭い物理攻撃（倍率1.45倍）。"
  },

  // --- 特殊攻撃系 ---
  sk_flame_burst: {
    id: "sk_flame_burst",
    name: "業火バースト",
    category: "special",
    element: "fire",
    target: "enemy",
    power: 1.5,
    description: "敵単体に火属性の特殊攻撃（倍率1.50倍）。"
  },
  sk_aqua_lance: {
    id: "sk_aqua_lance",
    name: "蒼氷の魔槍",
    category: "special",
    element: "water",
    target: "enemy",
    power: 1.45,
    description: "敵単体に水属性の特殊攻撃（倍率1.45倍）。"
  },
  sk_tidal_wave: {
    id: "sk_tidal_wave",
    name: "激流タイダル",
    category: "special",
    element: "water",
    target: "all_enemies",
    power: 1.05,
    description: "敵全体に水属性の特殊ダメージ（倍率1.05倍）。"
  },
  sk_tempest_storm: {
    id: "sk_tempest_storm",
    name: "翠嵐テンペスト",
    category: "special",
    element: "wind",
    target: "all_enemies",
    power: 1.1,
    description: "敵全体に風属性の特殊ダメージ（倍率1.10倍）。"
  },
  sk_holy_ray: {
    id: "sk_holy_ray",
    name: "聖光の裁き",
    category: "special",
    element: "light",
    target: "enemy",
    power: 1.48,
    description: "敵単体に光属性の特殊攻撃（倍率1.48倍）。"
  },
  sk_abyss_nova: {
    id: "sk_abyss_nova",
    name: "深淵ノヴァ",
    category: "special",
    element: "dark",
    target: "all_enemies",
    power: 1.15,
    description: "敵全体に闇属性の特殊ダメージ（倍率1.15倍）。"
  },

  // --- 回復・バフ補助系 ---
  sk_heal_light: {
    id: "sk_heal_light",
    name: "癒やしの光",
    category: "heal",
    element: "light",
    target: "ally",
    power: 1.3,
    description: "味方単体を特攻依存で回復。"
  },
  sk_heal_all: {
    id: "sk_heal_all",
    name: "聖域の全体治癒",
    category: "heal",
    element: "light",
    target: "all_allies",
    power: 0.85,
    description: "味方全体のHPを特攻依存で一斉回復。"
  },
  sk_power_charge: {
    id: "sk_power_charge",
    name: "闘気解放",
    category: "buff",
    element: "fire",
    target: "self",
    buffStat: "atk",
    buffValue: 1.35,
    description: "自身の物攻・特攻を1.35倍に強化。"
  },
  sk_aqua_guard: {
    id: "sk_aqua_guard",
    name: "蒼壁の守護陣",
    category: "buff",
    element: "water",
    target: "all_allies",
    buffStat: "def",
    buffValue: 1.3,
    description: "味方全体の物防・特防を1.30倍に強化。"
  },
  sk_wind_cheer: {
    id: "sk_wind_cheer",
    name: "追い風の鼓舞",
    category: "buff",
    element: "wind",
    target: "all_allies",
    buffStat: "speed",
    buffValue: 12,
    description: "味方全体の速度を+12上昇させ行動順を早める。"
  },
  sk_battle_hymn: {
    id: "sk_battle_hymn",
    name: "勝利の戦歌",
    category: "buff",
    element: "light",
    target: "all_allies",
    buffStat: "atk",
    buffValue: 1.25,
    description: "味方全体の物攻・特攻を1.25倍に引き上げる。"
  }
};

export const ALLIES = [
  {
    id: "ally_leon",
    allyId: "ally_leon",
    name: "アレス",
    element: "fire",
    role: "attack",
    unlockedByDefault: true,
    unlockCost: 0,
    baseStats: { maxHp: 320, physAtk: 58, specAtk: 30, physDef: 28, specDef: 24, speed: 36 },
    defaultSkills: ["sk_slash", "sk_flame_burst", "sk_crimson_cleave", "sk_power_charge"],
    learnableSkills: [
      "sk_slash",
      "sk_flame_burst",
      "sk_crimson_cleave",
      "sk_power_charge",
      "sk_heavy_blow",
      "sk_battle_hymn"
    ]
  },
  {
    id: "ally_mira",
    allyId: "ally_mira",
    name: "ミラ",
    element: "water",
    role: "defense",
    unlockedByDefault: true,
    unlockCost: 0,
    baseStats: { maxHp: 430, physAtk: 32, specAtk: 36, physDef: 52, specDef: 48, speed: 24 },
    defaultSkills: ["sk_shield_bash", "sk_aqua_lance", "sk_aqua_guard", "sk_heal_light"],
    learnableSkills: [
      "sk_shield_bash",
      "sk_aqua_lance",
      "sk_tidal_wave",
      "sk_aqua_guard",
      "sk_heal_light",
      "sk_heavy_blow"
    ]
  },
  {
    id: "ally_sylph",
    allyId: "ally_sylph",
    name: "シルフィ･ハイエンド",
    element: "wind",
    role: "support",
    unlockedByDefault: true,
    unlockCost: 0,
    baseStats: { maxHp: 285, physAtk: 24, specAtk: 50, physDef: 26, specDef: 38, speed: 44 },
    defaultSkills: ["sk_gale_shot", "sk_tempest_storm", "sk_heal_all", "sk_wind_cheer"],
    learnableSkills: [
      "sk_gale_shot",
      "sk_tempest_storm",
      "sk_heal_light",
      "sk_heal_all",
      "sk_wind_cheer",
      "sk_battle_hymn"
    ]
  },
  {
    id: "ally_lumina",
    allyId: "ally_lumina",
    name: "ルミナ･ルミナス",
    element: "light",
    role: "support",
    unlockedByDefault: false,
    unlockCost: 220,
    baseStats: { maxHp: 295, physAtk: 22, specAtk: 56, physDef: 28, specDef: 42, speed: 38 },
    defaultSkills: ["sk_holy_ray", "sk_heal_all", "sk_battle_hymn", "sk_aqua_guard"],
    learnableSkills: [
      "sk_holy_ray",
      "sk_heal_light",
      "sk_heal_all",
      "sk_battle_hymn",
      "sk_aqua_guard",
      "sk_wind_cheer"
    ]
  },
  {
    id: "ally_noctis",
    allyId: "ally_noctis",
    name: "ヴェルヴェット･ダーカー",
    element: "dark",
    role: "attack",
    unlockedByDefault: false,
    unlockCost: 280,
    baseStats: { maxHp: 305, physAtk: 54, specAtk: 52, physDef: 24, specDef: 26, speed: 46 },
    defaultSkills: ["sk_shadow_edge", "sk_abyss_nova", "sk_heavy_blow", "sk_power_charge"],
    learnableSkills: [
      "sk_shadow_edge",
      "sk_abyss_nova",
      "sk_heavy_blow",
      "sk_power_charge",
      "sk_slash",
      "sk_gale_shot"
    ]
  }
];

export const ENEMY_TEMPLATES = [
  { id: "enm_flame_ogre", name: "紅蓮オーガ", element: "fire" },
  { id: "enm_storm_griffin", name: "疾風グリフォン", element: "wind" },
  { id: "enm_abyss_siren", name: "深淵セイレーン", element: "water" },
  { id: "enm_radiant_golem", name: "聖光ゴーレム", element: "light" },
  { id: "enm_demon_overlord", name: "虚無の魔王ヴァルガス", element: "dark" }
];

export function getSkillMaster(skillId) {
  return SKILLS[skillId] || SKILLS.sk_slash;
}

export function getRoleMaster(roleId) {
  return ROLES[roleId] || ROLES.attack;
}

export function getAllCharacterMasters() {
  return ALLIES;
}

export function findCharacterMaster(allyId) {
  return ALLIES.find(a => a.id === allyId || a.allyId === allyId) || null;
}

export function getElementMultiplier(atkElem, defElem) {
  if (!atkElem || !defElem || atkElem === "none" || defElem === "none") return 1.0;
  if (
    (atkElem === "fire" && defElem === "wind") ||
    (atkElem === "wind" && defElem === "water") ||
    (atkElem === "water" && defElem === "fire") ||
    (atkElem === "light" && defElem === "dark") ||
    (atkElem === "dark" && defElem === "light")
  ) {
    return 1.35;
  }
  if (
    (atkElem === "fire" && defElem === "water") ||
    (atkElem === "water" && defElem === "wind") ||
    (atkElem === "wind" && defElem === "fire")
  ) {
    return 0.8;
  }
  return 1.0;
}

// ==========================================
// 3. 4部位装備マスター＆解決ロジック
// ==========================================
const EQUIP_RARITY_STAT_MULT = {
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
  { equipId: "eq_iron_sword", slot: "weapon", name: "鋼鉄の戦剣", element: "none", baseStats: { physAtk: 18, specAtk: 6, physDef: 0, specDef: 0, speed: 2 } },
  { equipId: "eq_flame_blade", slot: "weapon", name: "紅蓮の魔剣", element: "fire", baseStats: { physAtk: 24, specAtk: 14, physDef: 0, specDef: 0, speed: 3 } },
  { equipId: "eq_aqua_staff", slot: "weapon", name: "蒼氷の賢者杖", element: "water", baseStats: { physAtk: 6, specAtk: 26, physDef: 0, specDef: 6, speed: 4 } },
  { equipId: "eq_gale_bow", slot: "weapon", name: "疾風の狩猟弓", element: "wind", baseStats: { physAtk: 20, specAtk: 12, physDef: 0, specDef: 0, speed: 9 } },
  { equipId: "eq_holy_halberd", slot: "weapon", name: "聖光の戦槍", element: "light", baseStats: { physAtk: 22, specAtk: 18, physDef: 4, specDef: 4, speed: 3 } },
  { equipId: "eq_shadow_scythe", slot: "weapon", name: "深淵の大鎌", element: "dark", baseStats: { physAtk: 27, specAtk: 21, physDef: 0, specDef: 0, speed: 5 } },
  // --- 兜・頭防具 (helmet) ---
  { equipId: "eq_leather_helm", slot: "helmet", name: "旅人の護り兜", element: "none", baseStats: { physAtk: 0, specAtk: 0, physDef: 14, specDef: 12, speed: 1 } },
  { equipId: "eq_knight_visor", slot: "helmet", name: "重装騎士の鉄兜", element: "light", baseStats: { physAtk: 4, specAtk: 0, physDef: 22, specDef: 16, speed: -1 } },
  { equipId: "eq_mystic_circlet", slot: "helmet", name: "星詠みのサークレット", element: "water", baseStats: { physAtk: 0, specAtk: 12, physDef: 10, specDef: 22, speed: 4 } },
  // --- 首飾り (necklace) ---
  { equipId: "eq_ruby_amulet", slot: "necklace", name: "炎帝の首飾り", element: "fire", baseStats: { physAtk: 12, specAtk: 12, physDef: 6, specDef: 6, speed: 3 } },
  { equipId: "eq_wind_pendant", slot: "necklace", name: "翠風のペンダント", element: "wind", baseStats: { physAtk: 6, specAtk: 8, physDef: 6, specDef: 8, speed: 11 } },
  { equipId: "eq_guardian_choker", slot: "necklace", name: "守護者の聖印", element: "light", baseStats: { physAtk: 0, specAtk: 6, physDef: 18, specDef: 18, speed: 2 } },
  // --- 指輪 (ring) ---
  { equipId: "eq_berserk_ring", slot: "ring", name: "狂戦士の指輪", element: "dark", baseStats: { physAtk: 18, specAtk: 10, physDef: 0, specDef: 0, speed: 5 } },
  { equipId: "eq_sage_ring", slot: "ring", name: "大魔導の指輪", element: "water", baseStats: { physAtk: 4, specAtk: 20, physDef: 2, specDef: 8, speed: 4 } },
  { equipId: "eq_swift_band", slot: "ring", name: "神速の銀指輪", element: "wind", baseStats: { physAtk: 8, specAtk: 8, physDef: 4, specDef: 4, speed: 13 } }
];

export function findEquipmentMaster(equipId) {
  return EQUIPMENT_MASTER_LIST.find(m => m.equipId === equipId || m.id === equipId) || null;
}

export function resolveEquipment(equipInst) {
  if (!equipInst) return null;
  const master = typeof equipInst === "string"
    ? findEquipmentMaster(equipInst)
    : findEquipmentMaster(equipInst.equipId);

  if (typeof equipInst === "string") {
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
    socketedCardUids: Array.isArray(equipInst.socketedCardUids) ? equipInst.socketedCardUids : []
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

  const bonus = waveNumber * 4 + (isStageClear ? 14 : 0) + luckLevel * 5;
  const roll = Math.random() * 100 + bonus;
  let rarity = "N";
  if (roll >= 155) rarity = "MYTHIC";
  else if (roll >= 135) rarity = "LR";
  else if (roll >= 115) rarity = "UR";
  else if (roll >= 92) rarity = "SSR";
  else if (roll >= 68) rarity = "SR";
  else if (roll >= 40) rarity = "R";

  const mult = EQUIP_RARITY_STAT_MULT[rarity] || 1.0;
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

// ==========================================
// 4. カード生成＆効果解決（プラス効果 ＋ 割合弱体化 or 乗算弱体化）
// ==========================================
const CARD_RARITY_WEIGHTS = [
  { rarity: "N", weight: 45 },
  { rarity: "R", weight: 30 },
  { rarity: "SR", weight: 15 },
  { rarity: "SSR", weight: 7 },
  { rarity: "UR", weight: 2.2 },
  { rarity: "LR", weight: 0.6 },
  { rarity: "MYTHIC", weight: 0.2 }
];

const CARD_RARITY_MULT = {
  N: 1.0,
  R: 1.15,
  SR: 1.32,
  SSR: 1.5,
  UR: 1.72,
  LR: 1.95,
  MYTHIC: 2.25
};

const CARD_PREFIXES = [
  "逆転の", "禁忌の", "双刃の", "深淵の", "狂気の",
  "背理の", "虚無の", "混沌の", "反転する", "歪曲の"
];

const CARD_CORES = [
  "契約書", "魔導書", "刻印", "天秤", "歯車",
  "結晶", "紋章", "聖杯", "呪印", "鏡像"
];

function rollCardRarity(forceMinRarity = null, luckLevel = 0) {
  const minIdx = forceMinRarity ? Math.max(0, RARITY_ORDER.indexOf(forceMinRarity)) : 0;
  const adjusted = CARD_RARITY_WEIGHTS.map((item, idx) => {
    if (idx < minIdx) return { ...item, weight: 0 };
    const bonus = idx >= 2 ? 1 + luckLevel * 0.18 : 1;
    return { ...item, weight: item.weight * bonus };
  });

  const total = adjusted.reduce((s, it) => s + it.weight, 0);
  let r = Math.random() * total;
  for (const it of adjusted) {
    if (r < it.weight) return it.rarity;
    r -= it.weight;
  }
  return forceMinRarity || "N";
}

/**
 * ランダムカード生成
 * ・プラス効果：必ず1つ付与
 * ・マイナス効果：必ず1つ付与（「割合弱体化 -30%〜-55%」または「乗算弱体化 × -1.3〜-2.2」）
 */
export function generateRandomCardInstance({
  forceMinRarity = null,
  luckLevel = 0,
  forceMinusType = null // "mult" | "percent" | null
} = {}) {
  const rarity = rollCardRarity(forceMinRarity, luckLevel);
  const pMult = CARD_RARITY_MULT[rarity] || 1.0;
  const elements = ["fire", "water", "wind", "light", "dark", "none"];
  const element = elements[Math.floor(Math.random() * elements.length)];

  const statKeys = ["physAtk", "specAtk", "physDef", "specDef", "speed"];
  const plusStat = statKeys[Math.floor(Math.random() * statKeys.length)];
  const minusCandidates = statKeys.filter(k => k !== plusStat);
  const minusStat = minusCandidates[Math.floor(Math.random() * minusCandidates.length)];

  // プラス効果（倍率または速度加算）
  const plusVal =
    plusStat === "speed"
      ? Math.round(6 * pMult)
      : Number((1.18 + (pMult - 1) * 0.45).toFixed(2));

  // マイナス効果の種別決定（約60%で乗算弱体化、約40%で割合弱体化）
  const minusType = forceMinusType || (Math.random() < 0.6 ? "mult" : "percent");

  let minusObj;
  if (minusType === "mult") {
    // 乗算弱体化（例：× -1.5 〜 × -2.2）
    // 1つだけだと弱体化だが、同じ弱体化効果（同じ対象ステータス）の乗算弱体化が2つ合わさるとプラスへ反転！
    const negFactor = -Number((1.35 + Math.random() * 0.75).toFixed(2));
    minusObj = {
      type: "mult",
      stat: minusStat,
      value: negFactor
    };
  } else {
    // 割合弱体化（例：-25% 〜 -50%）
    // 割合弱体化同士が重なっても反転せず、そのまま弱体化する
    const pct = -(25 + Math.floor(Math.random() * 6) * 5);
    minusObj = {
      type: "percent",
      stat: minusStat,
      value: pct
    };
  }

  const prefix = CARD_PREFIXES[Math.floor(Math.random() * CARD_PREFIXES.length)];
  const core = CARD_CORES[Math.floor(Math.random() * CARD_CORES.length)];

  return {
    uid: `card_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    name: `${prefix}${STAT_LABELS[plusStat]}${core}`,
    rarity,
    element,
    plus: { [plusStat]: plusVal },
    minus: minusObj
  };
}

/**
 * カードインスタンスを正規化し、表示テキスト・計算用データを揃える
 */
export function resolveCard(cardInst) {
  if (!cardInst) return null;

  // 1. プラス効果の解決
  const plus = {};
  if (cardInst.plus && typeof cardInst.plus === "object") {
    if (cardInst.plus.stat && typeof cardInst.plus.value === "number") {
      plus[cardInst.plus.stat] = cardInst.plus.value;
    } else {
      for (const [k, v] of Object.entries(cardInst.plus)) {
        if (typeof v === "number") plus[k] = v;
      }
    }
  }
  if (Object.keys(plus).length === 0) {
    plus.physAtk = 1.2;
  }

  // 2. マイナス効果の解決（type: "mult" 乗算弱体化 / type: "percent" 割合弱体化）
  let minusEffect = null;
  const rawMinus = cardInst.minus;

  if (rawMinus && typeof rawMinus === "object") {
    if ((rawMinus.type === "mult" || rawMinus.type === "percent") && rawMinus.stat) {
      minusEffect = {
        type: rawMinus.type,
        stat: rawMinus.stat,
        value: Number(rawMinus.value)
      };
    } else {
      // 旧形式データ（{ speed: -0.75 } や { speed: -3 } など）からの互換変換
      const entries = Object.entries(rawMinus).filter(([, v]) => typeof v === "number");
      if (entries.length > 0) {
        const [rawK, rawV] = entries[0];
        const stat = rawK.replace(/^mul_/, "");
        if (rawV <= -1.01) {
          minusEffect = { type: "mult", stat, value: Number(rawV.toFixed(2)) };
        } else if (rawV > -1 && rawV < 0) {
          // -0.75 のような小数は乗算弱体化へ変換（例: -1.5）
          minusEffect = { type: "mult", stat, value: -1.5 };
        } else {
          minusEffect = { type: "percent", stat, value: -30 };
        }
      }
    }
  }

  if (!minusEffect) {
    minusEffect = { type: "percent", stat: "speed", value: -30 };
  }

  const plusTexts = Object.entries(plus).map(([k, v]) => {
    const label = STAT_LABELS[k] || k;
    return k === "speed" ? `${label} +${v}` : `${label} ×${v}`;
  });

  const minusLabel = STAT_LABELS[minusEffect.stat] || minusEffect.stat;
  const minusText =
    minusEffect.type === "mult"
      ? `${minusLabel} × (${minusEffect.value})`
      : `${minusLabel} ${minusEffect.value}%`;

  return {
    ...cardInst,
    name: cardInst.name || "反転の魔導札",
    rarity: cardInst.rarity || "N",
    element: cardInst.element || "none",
    plus,
    minus: minusEffect,
    plusText: plusTexts.join(" / "),
    minusText
  };
}
