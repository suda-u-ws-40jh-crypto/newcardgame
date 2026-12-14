// ==========================================
// js/core/masters.js : マスターデータ・9段階レアリティ・効果表記フォーマット
// ==========================================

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
  dark: "🌙",
  none: "⚪"
};

export const CARD_TYPE_LABELS = {
  equip: "装備専用",
  battle: "戦闘消費"
};

export const STAT_LABELS = {
  maxHp: "最大HP",
  physAtk: "物攻",
  specAtk: "特攻",
  physDef: "物防",
  specDef: "特防",
  speed: "速度"
};

export const ALL_STAT_KEYS = ["maxHp", "physAtk", "specAtk", "physDef", "specDef", "speed"];

export const ROLES = {
  tank: { id: "tank", name: "前衛・盾", isBacklineProtected: false },
  attack: { id: "attack", name: "前衛・アタッカー", isBacklineProtected: false },
  magic: { id: "magic", name: "後衛・魔導", isBacklineProtected: true },
  support: { id: "support", name: "後衛・支援", isBacklineProtected: true }
};

// 既存4種 ＋ 追加5種（LR, MR, XR, GR, GOD）の全9段階
export const RARITIES = ["N", "R", "SR", "UR", "LR", "MR", "XR", "GR", "GOD"];

/**
 * レア度順（N < R < SR < UR < LR < MR < XR < GR < GOD）効果テーブル
 * ・割合弱体化(percentWeak)と小数負の乗算(smallNeg)もレアリティが上がるほどデバフ効果が大きくなる
 */
export const RARITY_EFFECT_TABLES = {
  equip: {
    posMult: {
      N: 1.02, R: 1.04, SR: 1.06, UR: 1.08,
      LR: 1.10, MR: 1.12, XR: 1.14, GR: 1.16, GOD: 1.18
    },
    largeNeg: {
      N: -1.02, R: -1.04, SR: -1.06, UR: -1.08,
      LR: -1.10, MR: -1.12, XR: -1.14, GR: -1.16, GOD: -1.18
    },
    smallNeg: {
      N: -0.20, R: -0.28, SR: -0.36, UR: -0.44,
      LR: -0.52, MR: -0.60, XR: -0.68, GR: -0.76, GOD: -0.85
    },
    percentWeak: {
      N: -6, R: -10, SR: -14, UR: -18,
      LR: -22, MR: -26, XR: -30, GR: -35, GOD: -40
    }
  },
  battle: {
    posMult: {
      N: 1.08, R: 1.14, SR: 1.20, UR: 1.26,
      LR: 1.32, MR: 1.38, XR: 1.44, GR: 1.50, GOD: 1.58
    },
    largeNeg: {
      N: -1.10, R: -1.16, SR: -1.22, UR: -1.28,
      LR: -1.35, MR: -1.42, XR: -1.50, GR: -1.58, GOD: -1.68
    },
    smallNeg: {
      N: -0.25, R: -0.34, SR: -0.43, UR: -0.52,
      LR: -0.61, MR: -0.70, XR: -0.79, GR: -0.87, GOD: -0.95
    },
    percentWeak: {
      N: -12, R: -18, SR: -24, UR: -30,
      LR: -36, MR: -42, XR: -48, GR: -55, GOD: -62
    }
  }
};

export const SKILLS = {
  sk_slash: {
    id: "sk_slash",
    name: "烈風斬り",
    element: "wind",
    category: "physical",
    target: "single_enemy",
    power: 1.25,
    description: "単体に物理ダメージ（威力1.25倍）"
  },
  sk_flame_blade: {
    id: "sk_flame_blade",
    name: "紅蓮覇王斬",
    element: "fire",
    category: "physical",
    target: "single_enemy",
    power: 1.55,
    description: "単体に火属性の強力な物理ダメージ（威力1.55倍）"
  },
  sk_whirlwind: {
    id: "sk_whirlwind",
    name: "旋風連撃",
    element: "wind",
    category: "physical",
    target: "all_enemies",
    power: 0.95,
    description: "敵全体に物理ダメージ（威力0.95倍）"
  },
  sk_aqua_lance: {
    id: "sk_aqua_lance",
    name: "蒼氷の穿槍",
    element: "water",
    category: "special",
    target: "single_enemy",
    power: 1.45,
    description: "単体に水属性の特殊ダメージ（威力1.45倍）"
  },
  sk_meteor: {
    id: "sk_meteor",
    name: "星屑の奔流",
    element: "fire",
    category: "special",
    target: "all_enemies",
    power: 1.1,
    description: "敵全体に火属性の特殊ダメージ（威力1.10倍）"
  },
  sk_dark_nova: {
    id: "sk_dark_nova",
    name: "深淵ノヴァ",
    element: "dark",
    category: "special",
    target: "all_enemies",
    power: 1.25,
    description: "敵全体に闇属性の特殊ダメージ（威力1.25倍）"
  },
  sk_heal_light: {
    id: "sk_heal_light",
    name: "聖光の癒し",
    element: "light",
    category: "heal",
    target: "ally",
    power: 1.35,
    description: "味方単体のHPを特攻依存で回復"
  },
  sk_heal_all: {
    id: "sk_heal_all",
    name: "祝福の讃美歌",
    element: "light",
    category: "heal",
    target: "all_allies",
    power: 0.9,
    description: "味方全体のHPを特攻依存で回復"
  },
  sk_war_cry: {
    id: "sk_war_cry",
    name: "戦神の鼓舞",
    element: "fire",
    category: "buff",
    target: "all_allies",
    buffStat: "atk",
    buffValue: 1.25,
    description: "味方全体の物攻・特攻を1.25倍に強化"
  },
  sk_iron_wall: {
    id: "sk_iron_wall",
    name: "鉄壁の陣形",
    element: "water",
    category: "buff",
    target: "all_allies",
    buffStat: "def",
    buffValue: 1.3,
    description: "味方全体の物防・特防を1.30倍に強化"
  },
  sk_tailwind: {
    id: "sk_tailwind",
    name: "神速の追い風",
    element: "wind",
    category: "buff",
    target: "all_allies",
    buffStat: "speed",
    buffValue: 1.25,
    description: "味方全体の速度を1.25倍に加速"
  }
};

export const ALLIES = [
  {
    id: "ally_leon",
    name: "レオン・紅蓮の剣士",
    element: "fire",
    role: "attack",
    unlockedByDefault: true,
    unlockCost: 0,
    baseStats: { maxHp: 240, physAtk: 68, specAtk: 28, physDef: 38, specDef: 30, speed: 42 },
    defaultSkills: ["sk_slash", "sk_flame_blade", "sk_whirlwind", "sk_war_cry"],
    learnableSkills: ["sk_slash", "sk_flame_blade", "sk_whirlwind", "sk_war_cry", "sk_iron_wall"]
  },
  {
    id: "ally_sera",
    name: "セラ・蒼海の魔導師",
    element: "water",
    role: "magic",
    unlockedByDefault: true,
    unlockCost: 0,
    baseStats: { maxHp: 195, physAtk: 24, specAtk: 74, physDef: 28, specDef: 48, speed: 38 },
    defaultSkills: ["sk_aqua_lance", "sk_meteor", "sk_heal_light", "sk_iron_wall"],
    learnableSkills: ["sk_aqua_lance", "sk_meteor", "sk_dark_nova", "sk_heal_light", "sk_iron_wall"]
  },
  {
    id: "ally_lyra",
    name: "ライラ・翠風の聖女",
    element: "wind",
    role: "support",
    unlockedByDefault: true,
    unlockCost: 0,
    baseStats: { maxHp: 210, physAtk: 32, specAtk: 62, physDef: 32, specDef: 44, speed: 48 },
    defaultSkills: ["sk_heal_light", "sk_heal_all", "sk_tailwind", "sk_whirlwind"],
    learnableSkills: ["sk_heal_light", "sk_heal_all", "sk_tailwind", "sk_whirlwind", "sk_war_cry"]
  },
  {
    id: "ally_garrick",
    name: "ガリック・重装の守護者",
    element: "light",
    role: "tank",
    unlockedByDefault: false,
    unlockCost: 450,
    baseStats: { maxHp: 320, physAtk: 52, specAtk: 25, physDef: 64, specDef: 56, speed: 26 },
    defaultSkills: ["sk_slash", "sk_iron_wall", "sk_war_cry", "sk_heal_light"],
    learnableSkills: ["sk_slash", "sk_flame_blade", "sk_iron_wall", "sk_war_cry", "sk_heal_light"]
  },
  {
    id: "ally_nox",
    name: "ノクス・夜影の暗殺者",
    element: "dark",
    role: "attack",
    unlockedByDefault: false,
    unlockCost: 650,
    baseStats: { maxHp: 215, physAtk: 76, specAtk: 58, physDef: 30, specDef: 34, speed: 58 },
    defaultSkills: ["sk_dark_nova", "sk_flame_blade", "sk_tailwind", "sk_whirlwind"],
    learnableSkills: ["sk_dark_nova", "sk_flame_blade", "sk_tailwind", "sk_whirlwind", "sk_slash"]
  }
];

export const STAGES = [
  {
    id: "stage_1",
    name: "Ⅰ. 始まりの草原遺跡",
    totalWaves: 3,
    maxTurns: 5,
    description: "基本戦闘と負乗算コンボの練習に最適な3WAVE構成の遺跡。"
  },
  {
    id: "stage_2",
    name: "Ⅱ. 灼熱と氷結の渓谷",
    totalWaves: 4,
    maxTurns: 5,
    description: "属性相性と2WAVEごとの中間ショップ活用が鍵となる4WAVEステージ。"
  },
  {
    id: "stage_3",
    name: "Ⅲ. 虚無の星霊神殿",
    totalWaves: 5,
    maxTurns: 4,
    description: "制限4ターン以内に強敵を突破する高難易度5WAVE神殿。"
  }
];

export const ENEMY_TEMPLATES = [
  { id: "enm_wolf", name: "魔狼フェンリル", element: "wind" },
  { id: "enm_golem", name: "黒曜の巨兵", element: "fire" },
  { id: "enm_siren", name: "深海の歌姫", element: "water" },
  { id: "enm_knight", name: "堕天の聖騎士", element: "light" },
  { id: "enm_reaper", name: "虚空の死神", element: "dark" },
  { id: "enm_chimera", name: "双頭の煉獄獣", element: "fire" }
];

export const EQUIPMENT_TEMPLATES = [
  { slot: "weapon", name: "烈火の魔剣", element: "fire", physAtk: 32, specAtk: 14, physDef: 0, specDef: 0, speed: 4, maxHp: 30 },
  { slot: "weapon", name: "蒼氷の賢杖", element: "water", physAtk: 8, specAtk: 36, physDef: 0, specDef: 8, speed: 3, maxHp: 25 },
  { slot: "weapon", name: "疾風の双短剣", element: "wind", physAtk: 28, specAtk: 18, physDef: 0, specDef: 0, speed: 12, maxHp: 20 },
  { slot: "helmet", name: "聖騎士のサークレット", element: "light", physAtk: 6, specAtk: 10, physDef: 24, specDef: 24, speed: 2, maxHp: 65 },
  { slot: "helmet", name: "竜鱗の戦兜", element: "fire", physAtk: 12, specAtk: 0, physDef: 30, specDef: 16, speed: 0, maxHp: 80 },
  { slot: "necklace", name: "星霊の護符", element: "light", physAtk: 10, specAtk: 22, physDef: 10, specDef: 22, speed: 5, maxHp: 50 },
  { slot: "necklace", name: "深淵の首飾り", element: "dark", physAtk: 22, specAtk: 22, physDef: 8, specDef: 8, speed: 6, maxHp: 40 },
  { slot: "ring", name: "覇王の指輪", element: "fire", physAtk: 24, specAtk: 12, physDef: 6, specDef: 6, speed: 6, maxHp: 35 },
  { slot: "ring", name: "翠風の指輪", element: "wind", physAtk: 12, specAtk: 16, physDef: 8, specDef: 12, speed: 14, maxHp: 30 }
];

export function findCharacterMaster(allyId) {
  return ALLIES.find(a => a.id === allyId) || null;
}

export function getSkillMaster(skillId) {
  return SKILLS[skillId] || SKILLS.sk_slash;
}

export function getRoleMaster(roleId) {
  return ROLES[roleId] || ROLES.attack;
}

export function getElementMultiplier(atkElem, defElem) {
  if (!atkElem || !defElem || atkElem === "none" || defElem === "none") return 1.0;
  if (atkElem === "fire" && defElem === "wind") return 1.35;
  if (atkElem === "wind" && defElem === "water") return 1.35;
  if (atkElem === "water" && defElem === "fire") return 1.35;
  if (atkElem === "light" && defElem === "dark") return 1.35;
  if (atkElem === "dark" && defElem === "light") return 1.35;
  if (atkElem === "fire" && defElem === "water") return 0.75;
  if (atkElem === "water" && defElem === "wind") return 0.75;
  if (atkElem === "wind" && defElem === "fire") return 0.75;
  return 1.0;
}

export function formatPlusEffectText(plusObj) {
  if (!plusObj || typeof plusObj !== "object") return "なし";
  const parts = [];
  for (const [stat, val] of Object.entries(plusObj)) {
    if (typeof val !== "number") continue;
    const label = STAT_LABELS[stat] || stat;
    parts.push(`${label} × ${val}`);
  }
  return parts.length > 0 ? parts.join(" / ") : "なし";
}

export function formatMinusEffectText(minusObj) {
  if (!minusObj || !minusObj.stat || typeof minusObj.value !== "number") return "なし";
  const label = STAT_LABELS[minusObj.stat] || minusObj.stat;
  if (minusObj.type === "percent") {
    return `${label} ${minusObj.value}%`;
  }
  // 小数負の乗算（-1 < value < 0）は ✕-% 表示
  if (minusObj.value > -1 && minusObj.value < 0) {
    const pct = Math.round(Math.abs(minusObj.value) * 100);
    return `${label} ✕-${pct}%`;
  }
  return `${label} × ${minusObj.value}`;
}

export function resolveCard(cardInst) {
  if (!cardInst) return null;
  const plus = { ...(cardInst.plus || {}) };
  const minus = cardInst.minus ? { ...cardInst.minus } : null;
  const cardType = cardInst.cardType === "equip" ? "equip" : "battle";
  return {
    ...cardInst,
    cardType,
    plus,
    minus,
    plusText: formatPlusEffectText(plus),
    minusText: formatMinusEffectText(minus)
  };
}

export function resolveEquipment(eqInst) {
  if (!eqInst) return null;
  return {
    maxHp: 0,
    physAtk: 0,
    specAtk: 0,
    physDef: 0,
    specDef: 0,
    speed: 0,
    socketedCardUids: [],
    ...eqInst
  };
}

export function formatWeaponStats(eq) {
  if (!eq) return "";
  const parts = [];
  if (eq.maxHp) parts.push(`HP+${eq.maxHp}`);
  if (eq.physAtk) parts.push(`物攻+${eq.physAtk}`);
  if (eq.specAtk) parts.push(`特攻+${eq.specAtk}`);
  if (eq.physDef) parts.push(`物防+${eq.physDef}`);
  if (eq.specDef) parts.push(`特防+${eq.specDef}`);
  if (eq.speed) parts.push(`速度+${eq.speed}`);
  return parts.length > 0 ? parts.join(" / ") : "補正なし";
}

export function generateRandomCardInstance(options = {}) {
  const luckLv = Number(options.luckLevel || 0);
  const elements = ["fire", "water", "wind", "light", "dark", "none"];
  const element = options.element || elements[Math.floor(Math.random() * elements.length)];

  const cardType =
    options.forceCardType === "equip" || options.forceCardType === "battle"
      ? options.forceCardType
      : Math.random() < 0.45
      ? "equip"
      : "battle";

  let rarity = options.forceRarity || options.forceMinRarity || "N";
  if (!options.forceRarity && !options.forceMinRarity) {
    const roll = Math.random() * 100 + luckLv * 3.5;
    if (roll >= 118) rarity = "GOD";
    else if (roll >= 111) rarity = "GR";
    else if (roll >= 103) rarity = "XR";
    else if (roll >= 95) rarity = "MR";
    else if (roll >= 86) rarity = "LR";
    else if (roll >= 74) rarity = "UR";
    else if (roll >= 56) rarity = "SR";
    else if (roll >= 32) rarity = "R";
    else rarity = "N";
  }

  const table = RARITY_EFFECT_TABLES[cardType];
  const plusStat = options.forcePlusStat || ALL_STAT_KEYS[Math.floor(Math.random() * ALL_STAT_KEYS.length)];

  let plusKind = options.forcePlusType || null;
  if (!plusKind) {
    const r = Math.random();
    if (r < 0.55) plusKind = "pos_mult";
    else if (r < 0.82) plusKind = "neg_large";
    else plusKind = "neg_small";
  }

  let plusValue = table.posMult[rarity];
  if (options.forcePlusValue !== undefined) {
    plusValue = Number(options.forcePlusValue);
  } else if (plusKind === "neg_large") {
    plusValue = table.largeNeg[rarity];
  } else if (plusKind === "neg_small") {
    plusValue = table.smallNeg[rarity];
  }

  const candidateMinusStats = ALL_STAT_KEYS.filter(s => s !== plusStat);
  const minusStat =
    options.forceMinusStat ||
    candidateMinusStats[Math.floor(Math.random() * candidateMinusStats.length)];

  let minusKind = options.forceMinusType || null;
  if (!minusKind) {
    const r = Math.random();
    if (r < 0.35) minusKind = "mult_large";
    else if (r < 0.70) minusKind = "mult_small";
    else minusKind = "percent";
  }

  let minusObj;
  if (options.forceMinusObj) {
    minusObj = { ...options.forceMinusObj };
  } else if (minusKind === "mult_large" || minusKind === "mult") {
    minusObj = { stat: minusStat, type: "mult", value: table.largeNeg[rarity] };
  } else if (minusKind === "mult_small") {
    minusObj = { stat: minusStat, type: "mult", value: table.smallNeg[rarity] };
  } else {
    minusObj = { stat: minusStat, type: "percent", value: table.percentWeak[rarity] };
  }

  const plusObj = { [plusStat]: plusValue };
  const typeTag = cardType === "equip" ? "刻印" : "戦術札";
  const prefix =
    plusValue < -1
      ? "反転の"
      : plusValue < 0
      ? "逆転の"
      : element !== "none"
      ? `${ELEMENT_NAMES[element]}霊の`
      : "古の";
  const name = options.forceName || `${prefix}${STAT_LABELS[plusStat]}${typeTag}`;

  return {
    uid: `card_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    cardType,
    name,
    rarity,
    element,
    plus: plusObj,
    minus: minusObj,
    plusText: formatPlusEffectText(plusObj),
    minusText: formatMinusEffectText(minusObj)
  };
}

export function generateDropEquipment(options = {}) {
  const wave = Number(options.waveNumber || 1);
  const luckLv = Number(options.luckLevel || 0);
  const pool = options.forceSlot
    ? EQUIPMENT_TEMPLATES.filter(t => t.slot === options.forceSlot)
    : EQUIPMENT_TEMPLATES;
  const tpl = pool[Math.floor(Math.random() * pool.length)] || EQUIPMENT_TEMPLATES[0];

  const scale = 1 + (wave - 1) * 0.18 + luckLv * 0.05 + (options.isStageClear ? 0.25 : 0);
  const rarity = wave >= 8 ? "LR" : wave >= 5 || options.isStageClear ? "SR" : wave >= 3 ? "R" : "N";

  return {
    uid: `eq_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    equipId: `tpl_${tpl.slot}`,
    slot: tpl.slot,
    name: `${tpl.name} +${wave}`,
    rarity,
    element: tpl.element,
    maxHp: Math.round((tpl.maxHp || 0) * scale),
    physAtk: Math.round((tpl.physAtk || 0) * scale),
    specAtk: Math.round((tpl.specAtk || 0) * scale),
    physDef: Math.round((tpl.physDef || 0) * scale),
    specDef: Math.round((tpl.specDef || 0) * scale),
    speed: Math.round((tpl.speed || 0) * (1 + (wave - 1) * 0.08)),
    socketedCardUids: []
  };
}
