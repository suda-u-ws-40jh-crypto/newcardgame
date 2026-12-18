// ==========================================
// js/core/masters.js : マスターデータ・5種カード・9段階レアリティ・特殊効果・周回ステージ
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
  char_exclusive: "キャラ専用",
  battle: "バフ",
  skill_attack: "攻撃技",
  skill_heal: "回復技"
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

export const RARITIES = ["N", "R", "SR", "UR", "LR", "MR", "XR", "GR", "GOD"];

export const SKILL_SPECIAL_EFFECTS = {
  none: { id: "none", name: "なし", icon: "", desc: "追加効果なし" },
  burn: { id: "burn", name: "やけど", icon: "🔥", desc: "2T継続ダメージ(最大HP6%)" },
  poison: { id: "poison", name: "猛毒", icon: "☠️", desc: "3T継続ダメージ(最大HP5%)" },
  armor_break: { id: "armor_break", name: "防具砕き", icon: "🛡️", desc: "2T防御25%低下" },
  pierce: { id: "pierce", name: "貫通", icon: "🗡️", desc: "防御力を50%無視" },
  drain: { id: "drain", name: "吸血", icon: "🩸", desc: "与ダメの30%HP回復" },
  stun: { id: "stun", name: "気絶", icon: "💫", desc: "40%(ボス20%)で1T行動不能" },
  delay: { id: "delay", name: "遅延", icon: "❄️", desc: "2T速度25%低下" },
  crit_boost: { id: "crit_boost", name: "急所撃ち", icon: "💥", desc: "35%で1.5倍ダメージ" },
  flip_catalyst: { id: "flip_catalyst", name: "反転触媒", icon: "⚡", desc: "負の攻撃力を絶対値変換" },
  heal_cleanse: { id: "heal_cleanse", name: "浄化", icon: "✨", desc: "弱体化状態を全解除" },
  heal_shield: { id: "heal_shield", name: "護壁", icon: "🔰", desc: "2T物防・特防1.15倍" }
};

export const RARITY_EFFECT_TABLES = {
  equip: {
    posMult: { N: 1.02, R: 1.04, SR: 1.06, UR: 1.08, LR: 1.10, MR: 1.12, XR: 1.14, GR: 1.16, GOD: 1.18 },
    largeNeg: { N: -1.02, R: -1.04, SR: -1.06, UR: -1.08, LR: -1.10, MR: -1.12, XR: -1.14, GR: -1.16, GOD: -1.18 },
    smallNeg: { N: -0.20, R: -0.28, SR: -0.36, UR: -0.44, LR: -0.52, MR: -0.60, XR: -0.68, GR: -0.76, GOD: -0.85 },
    percentWeak: { N: -6, R: -10, SR: -14, UR: -18, LR: -22, MR: -26, XR: -30, GR: -35, GOD: -40 }
  },
  char_exclusive: {
    // 属性一致限定・マイナス効果なし・大幅強化
    posMult: { N: 1.18, R: 1.24, SR: 1.32, UR: 1.40, LR: 1.48, MR: 1.56, XR: 1.66, GR: 1.76, GOD: 1.90 }
  },
  battle: {
    posMult: { N: 1.08, R: 1.14, SR: 1.20, UR: 1.26, LR: 1.32, MR: 1.38, XR: 1.44, GR: 1.50, GOD: 1.58 },
    largeNeg: { N: -1.10, R: -1.16, SR: -1.22, UR: -1.28, LR: -1.35, MR: -1.42, XR: -1.50, GR: -1.58, GOD: -1.68 },
    smallNeg: { N: -0.25, R: -0.34, SR: -0.43, UR: -0.52, LR: -0.61, MR: -0.70, XR: -0.79, GR: -0.87, GOD: -0.95 },
    percentWeak: { N: -12, R: -18, SR: -24, UR: -30, LR: -36, MR: -42, XR: -48, GR: -55, GOD: -62 }
  },
  skill_attack: {
    singlePower: { N: 1.25, R: 1.40, SR: 1.55, UR: 1.75, LR: 1.95, MR: 2.15, XR: 2.38, GR: 2.60, GOD: 2.90 },
    allPower: { N: 0.90, R: 1.02, SR: 1.14, UR: 1.28, LR: 1.42, MR: 1.56, XR: 1.72, GR: 1.88, GOD: 2.10 }
  },
  skill_heal: {
    singlePower: { N: 1.15, R: 1.30, SR: 1.45, UR: 1.62, LR: 1.80, MR: 1.98, XR: 2.18, GR: 2.38, GOD: 2.65 },
    allPower: { N: 0.78, R: 0.88, SR: 1.00, UR: 1.12, LR: 1.26, MR: 1.40, XR: 1.55, GR: 1.70, GOD: 1.90 }
  }
};

export const ALLIES = [
  {
    id: "ally_leon", name: "レオン・紅蓮の剣士", element: "fire", role: "attack",
    unlockedByDefault: true, unlockCost: 0,
    baseStats: { maxHp: 240, physAtk: 68, specAtk: 28, physDef: 38, specDef: 30, speed: 42 }
  },
  {
    id: "ally_sera", name: "セラ・蒼海の魔導師", element: "water", role: "magic",
    unlockedByDefault: true, unlockCost: 0,
    baseStats: { maxHp: 195, physAtk: 24, specAtk: 74, physDef: 28, specDef: 48, speed: 38 }
  },
  {
    id: "ally_lyra", name: "ライラ・翠風の聖女", element: "wind", role: "support",
    unlockedByDefault: true, unlockCost: 0,
    baseStats: { maxHp: 210, physAtk: 32, specAtk: 62, physDef: 32, specDef: 44, speed: 48 }
  },
  {
    id: "ally_garrick", name: "ガリック・重装の守護者", element: "light", role: "tank",
    unlockedByDefault: false, unlockCost: 450,
    baseStats: { maxHp: 320, physAtk: 52, specAtk: 25, physDef: 64, specDef: 56, speed: 26 }
  },
  {
    id: "ally_nox", name: "ノクス・夜影の暗殺者", element: "dark", role: "attack",
    unlockedByDefault: false, unlockCost: 650,
    baseStats: { maxHp: 215, physAtk: 76, specAtk: 58, physDef: 30, specDef: 34, speed: 58 }
  }
];

export const STAGES = [
  {
    id: "stage_1", name: "Ⅰ. 始まりの草原遺跡",
    majorWaves: 2, minorWavesPerMajor: 2, totalWaves: 4, maxTurns: 5,
    goldMultiplier: 1.0, cardBonusDraw: 0, luckBonus: 0, category: "normal",
    description: "WAVE 1-1〜2-2（全4戦）。2-2でボスが登場する基本遺跡ステージ。"
  },
  {
    id: "stage_2", name: "Ⅱ. 灼熱と氷結の渓谷",
    majorWaves: 2, minorWavesPerMajor: 3, totalWaves: 6, maxTurns: 5,
    goldMultiplier: 1.25, cardBonusDraw: 0, luckBonus: 2, category: "normal",
    description: "WAVE 1-1〜2-3（全6戦）。技カードと属性相性が鍵を握る渓谷。"
  },
  {
    id: "stage_3", name: "Ⅲ. 虚無の星霊神殿",
    majorWaves: 3, minorWavesPerMajor: 2, totalWaves: 6, maxTurns: 4,
    goldMultiplier: 1.6, cardBonusDraw: 1, luckBonus: 5, category: "normal",
    description: "WAVE 1-1〜3-2（全6戦）。制限4T以内に強敵ボスを討伐する神殿。"
  },
  {
    id: "stage_farm_gold", name: "💰 黄金の鉱脈（ゴールド周回）",
    majorWaves: 2, minorWavesPerMajor: 2, totalWaves: 4, maxTurns: 5,
    goldMultiplier: 3.2, cardBonusDraw: 0, luckBonus: 0, category: "farm_gold",
    enemyScaleMult: 0.78,
    description: "ゴールド獲得量3.2倍！敵も控えめで周回に最適な金策専用ステージ。"
  },
  {
    id: "stage_farm_card", name: "🃏 秘蔵の書庫（カード周回）",
    majorWaves: 2, minorWavesPerMajor: 2, totalWaves: 4, maxTurns: 5,
    goldMultiplier: 0.75, cardBonusDraw: 2, luckBonus: 10, category: "farm_card",
    enemyScaleMult: 0.85,
    description: "パック排出枚数+2＆高レア率大幅UP！カード収集・合成素材集め向け。"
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

// 互換用ダミー（他ファイルからの参照エラー防止）
export const SKILLS = {};
export function getSkillMaster() {
  return { id: "basic_attack", name: "基本攻撃", element: "none", category: "physical", target: "single_enemy", power: 0.7, description: "技カード未選択時の基本攻撃" };
}

export function findCharacterMaster(allyId) {
  return ALLIES.find(a => a.id === allyId) || null;
}

export function getRoleMaster(roleId) {
  return ROLES[roleId] || ROLES.attack;
}

export function getSpecialEffectMaster(effectId) {
  return SKILL_SPECIAL_EFFECTS[effectId] || SKILL_SPECIAL_EFFECTS.none;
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
    parts.push(`${STAT_LABELS[stat] || stat} × ${val}`);
  }
  return parts.length > 0 ? parts.join(" / ") : "なし";
}

export function formatMinusEffectText(minusObj) {
  if (!minusObj || !minusObj.stat || typeof minusObj.value !== "number") return "なし";
  const label = STAT_LABELS[minusObj.stat] || minusObj.stat;
  if (minusObj.type === "percent") return `${label} ${minusObj.value}%`;
  if (minusObj.value > -1 && minusObj.value < 0) {
    return `${label} ✕-${Math.round(Math.abs(minusObj.value) * 100)}%`;
  }
  return `${label} × ${minusObj.value}`;
}

export function resolveCard(cardInst) {
  if (!cardInst) return null;
  const cardType = CARD_TYPE_LABELS[cardInst.cardType] ? cardInst.cardType : "battle";
  const fusionCount = Math.max(0, Number(cardInst.fusionCount || 0));
  const cleanName = String(cardInst.name || "札").replace(/\s*\+\d+$/, "").trim();

  if (cardType === "skill_attack" || cardType === "skill_heal") {
    const isHeal = cardType === "skill_heal";
    const skillCat = isHeal ? "heal" : cardInst.skillCategory === "special" ? "special" : "physical";
    const targetType = cardInst.targetType || (isHeal ? "ally" : "single_enemy");
    const power = Number(cardInst.power || (isHeal ? 1.15 : 1.25));
    const spEff = getSpecialEffectMaster(cardInst.specialEffect || "none");
    const tgtLabel =
      targetType === "all_enemies" ? "敵全体" : targetType === "all_allies" ? "味方全体" : targetType === "ally" ? "味方単体" : "敵単体";
    const catLabel = isHeal ? "回復(特攻依存)" : skillCat === "special" ? "特殊(特攻依存)" : "物理(物攻依存)";
    const plusText = `${catLabel} / ${tgtLabel} / 倍率×${power.toFixed(2)}`;
    const minusText = spEff.id !== "none" ? `${spEff.icon}${spEff.name}: ${spEff.desc}` : "特殊効果なし";

    return {
      ...cardInst,
      name: cleanName,
      fusionCount,
      cardType,
      skillCategory: skillCat,
      targetType,
      power,
      specialEffect: spEff.id,
      plus: cardInst.plus || {},
      minus: null,
      plusText,
      minusText
    };
  }

  const plus = { ...(cardInst.plus || {}) };
  const minus = cardType === "char_exclusive" ? null : cardInst.minus ? { ...cardInst.minus } : null;
  return {
    ...cardInst,
    name: cleanName,
    fusionCount,
    cardType,
    plus,
    minus,
    plusText: formatPlusEffectText(plus),
    minusText: cardType === "char_exclusive" ? "マイナス効果なし（属性一致限定）" : formatMinusEffectText(minus)
  };
}

export function resolveEquipment(eqInst) {
  if (!eqInst) return null;
  return { maxHp: 0, physAtk: 0, specAtk: 0, physDef: 0, specDef: 0, speed: 0, socketedCardUids: [], ...eqInst };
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

export function rollCardRarity(luckLv = 0) {
  const roll = Math.random() * 100 + Number(luckLv || 0) * 3.5;
  if (roll >= 118) return "GOD";
  if (roll >= 111) return "GR";
  if (roll >= 103) return "XR";
  if (roll >= 95) return "MR";
  if (roll >= 86) return "LR";
  if (roll >= 74) return "UR";
  if (roll >= 56) return "SR";
  if (roll >= 32) return "R";
  return "N";
}

export function generateRandomCardInstance(options = {}) {
  const luckLv = Number(options.luckLevel || 0);
  const allElems = ["fire", "water", "wind", "light", "dark", "none"];
  const charElems = ["fire", "water", "wind", "light", "dark"];
  const rarity = options.forceRarity || options.forceMinRarity || rollCardRarity(luckLv);

  let cardType = options.forceCardType;
  if (!cardType || !CARD_TYPE_LABELS[cardType]) {
    const r = Math.random();
    if (r < 0.24) cardType = "equip";
    else if (r < 0.34) cardType = "char_exclusive";
    else if (r < 0.62) cardType = "battle";
    else if (r < 0.88) cardType = "skill_attack";
    else cardType = "skill_heal";
  }

  const element = options.element || (
    cardType === "char_exclusive"
      ? charElems[Math.floor(Math.random() * charElems.length)]
      : allElems[Math.floor(Math.random() * allElems.length)]
  );

  const uid = `card_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  if (cardType === "skill_attack") {
    const skillCategory = options.forceSkillCategory || (Math.random() < 0.5 ? "physical" : "special");
    const targetType = options.forceTargetType || (Math.random() < 0.62 ? "single_enemy" : "all_enemies");
    const table = RARITY_EFFECT_TABLES.skill_attack;
    const power = options.forcePower !== undefined
      ? Number(options.forcePower)
      : targetType === "all_enemies" ? table.allPower[rarity] : table.singlePower[rarity];
    const atkEffects = ["none", "burn", "poison", "armor_break", "pierce", "drain", "stun", "delay", "crit_boost", "flip_catalyst"];
    const specialEffect = options.forceSpecialEffect || atkEffects[Math.floor(Math.random() * atkEffects.length)];
    const catName = skillCategory === "special" ? "魔導" : "武技";
    const tgtName = targetType === "all_enemies" ? "全体撃" : "連斬";
    const name = options.forceName || `${ELEMENT_NAMES[element]}の${catName}${tgtName}`;
    return resolveCard({ uid, cardType, name, rarity, element, skillCategory, targetType, power, specialEffect, fusionCount: 0 });
  }

  if (cardType === "skill_heal") {
    const targetType = options.forceTargetType || (Math.random() < 0.55 ? "ally" : "all_allies");
    const table = RARITY_EFFECT_TABLES.skill_heal;
    const power = options.forcePower !== undefined
      ? Number(options.forcePower)
      : targetType === "all_allies" ? table.allPower[rarity] : table.singlePower[rarity];
    const healEffects = ["none", "heal_cleanse", "heal_shield"];
    const specialEffect = options.forceSpecialEffect || healEffects[Math.floor(Math.random() * healEffects.length)];
    const name = options.forceName || `${ELEMENT_NAMES[element]}霊の${targetType === "all_allies" ? "大癒し" : "癒し"}`;
    return resolveCard({ uid, cardType, name, rarity, element, skillCategory: "heal", targetType, power, specialEffect, fusionCount: 0 });
  }

  if (cardType === "char_exclusive") {
    const plusStat = options.forcePlusStat || ALL_STAT_KEYS[Math.floor(Math.random() * ALL_STAT_KEYS.length)];
    const secondStat = ALL_STAT_KEYS.filter(s => s !== plusStat)[Math.floor(Math.random() * 5)];
    const mainMult = options.forcePlusValue !== undefined
      ? Number(options.forcePlusValue)
      : RARITY_EFFECT_TABLES.char_exclusive.posMult[rarity];
    const subMult = Number((1 + (mainMult - 1) * 0.45).toFixed(2));
    const plusObj = options.forcePlusObj || { [plusStat]: mainMult, [secondStat]: subMult };
    const name = options.forceName || `${ELEMENT_NAMES[element]}神の加護紋`;
    return resolveCard({ uid, cardType, name, rarity, element, plus: plusObj, minus: null, fusionCount: 0 });
  }

  const table = RARITY_EFFECT_TABLES[cardType === "equip" ? "equip" : "battle"];
  const plusStat = options.forcePlusStat || ALL_STAT_KEYS[Math.floor(Math.random() * ALL_STAT_KEYS.length)];
  let plusKind = options.forcePlusType || null;
  if (!plusKind) {
    const r = Math.random();
    plusKind = r < 0.55 ? "pos_mult" : r < 0.82 ? "neg_large" : "neg_small";
  }
  const plusValue = options.forcePlusValue !== undefined
    ? Number(options.forcePlusValue)
    : plusKind === "neg_large" ? table.largeNeg[rarity] : plusKind === "neg_small" ? table.smallNeg[rarity] : table.posMult[rarity];

  const candidateMinus = ALL_STAT_KEYS.filter(s => s !== plusStat);
  const minusStat = options.forceMinusStat || candidateMinus[Math.floor(Math.random() * candidateMinus.length)];
  let minusKind = options.forceMinusType || null;
  if (!minusKind) {
    const r = Math.random();
    minusKind = r < 0.35 ? "mult_large" : r < 0.70 ? "mult_small" : "percent";
  }
  const minusObj = options.forceMinusObj
    ? { ...options.forceMinusObj }
    : minusKind === "mult_large" || minusKind === "mult"
    ? { stat: minusStat, type: "mult", value: table.largeNeg[rarity] }
    : minusKind === "mult_small"
    ? { stat: minusStat, type: "mult", value: table.smallNeg[rarity] }
    : { stat: minusStat, type: "percent", value: table.percentWeak[rarity] };

  const typeTag = cardType === "equip" ? "刻印" : "鼓舞札";
  const prefix = plusValue < -1 ? "反転の" : plusValue < 0 ? "逆転の" : element !== "none" ? `${ELEMENT_NAMES[element]}霊の` : "古の";
  const name = options.forceName || `${prefix}${STAT_LABELS[plusStat]}${typeTag}`;
  return resolveCard({ uid, cardType, name, rarity, element, plus: { [plusStat]: plusValue }, minus: minusObj, fusionCount: 0 });
}

export function generateDropEquipment(options = {}) {
  const wave = Number(options.waveNumber || 1);
  const luckLv = Number(options.luckLevel || 0);
  const pool = options.forceSlot ? EQUIPMENT_TEMPLATES.filter(t => t.slot === options.forceSlot) : EQUIPMENT_TEMPLATES;
  const tpl = pool[Math.floor(Math.random() * pool.length)] || EQUIPMENT_TEMPLATES[0];
  const scale = 1 + (wave - 1) * 0.18 + luckLv * 0.05 + (options.isStageClear ? 0.25 : 0);
  const rarity = wave >= 8 ? "LR" : wave >= 5 || options.isStageClear ? "SR" : wave >= 3 ? "R" : "N";
  return {
    uid: `eq_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    equipId: `tpl_${tpl.slot}`, slot: tpl.slot, name: `${tpl.name} +${wave}`, rarity, element: tpl.element,
    maxHp: Math.round((tpl.maxHp || 0) * scale), physAtk: Math.round((tpl.physAtk || 0) * scale),
    specAtk: Math.round((tpl.specAtk || 0) * scale), physDef: Math.round((tpl.physDef || 0) * scale),
    specDef: Math.round((tpl.specDef || 0) * scale), speed: Math.round((tpl.speed || 0) * (1 + (wave - 1) * 0.08)),
    socketedCardUids: []
  };
}