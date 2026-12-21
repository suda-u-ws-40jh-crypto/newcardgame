// ==========================================
// js/core/masters.js : マスターデータ・装備1/4倍率・プラス枠負小数削除・装備周回/無限金策ステージ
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

// battle: N=1.85 → GOD=106,168,320
// equip (常時発動): 通常消費カード(battle)の約1/4（N・Rが1倍未満/-1超にならないよう増加分を1/4化）
// char_exclusive (常時発動・属性限定・負効果なし): 装備専用の約1.5倍
export const RARITY_EFFECT_TABLES = {
  equip: {
    posMult: {
      N: 1.21, R: 1.7, SR: 4.5, UR: 23.25, LR: 180,
      MR: 2160, XR: 34560, GR: 829440, GOD: 26542080
    },
    largeNeg: {
      N: -1.21, R: -1.7, SR: -4.5, UR: -23.25, LR: -180,
      MR: -2160, XR: -34560, GR: -829440, GOD: -26542080
    },
    // マイナス効果枠専用（プラス効果枠には使用しない）
    smallNeg: {
      N: -0.25, R: -0.38, SR: -0.50, UR: -0.62, LR: -0.72,
      MR: -0.80, XR: -0.86, GR: -0.91, GOD: -0.96
    },
    percentWeak: {
      N: -10, R: -16, SR: -22, UR: -28, LR: -34,
      MR: -40, XR: -46, GR: -52, GOD: -60
    }
  },
  char_exclusive: {
    // 属性一致限定・マイナス効果なし・装備専用の約1.5倍（増加分ベース）
    posMult: {
      N: 1.32, R: 2.05, SR: 6.25, UR: 34.4, LR: 270,
      MR: 3240, XR: 51840, GR: 1244160, GOD: 39813120
    }
  },
  battle: {
    // 1ターン消費バフ（基準倍率）
    posMult: {
      N: 1.85, R: 3.8, SR: 15.0, UR: 90.0, LR: 720,
      MR: 8640, XR: 138240, GR: 3317760, GOD: 106168320
    },
    largeNeg: {
      N: -1.85, R: -3.8, SR: -15.0, UR: -90.0, LR: -720,
      MR: -8640, XR: -138240, GR: -3317760, GOD: -106168320
    },
    smallNeg: {
      N: -0.30, R: -0.42, SR: -0.55, UR: -0.66, LR: -0.76,
      MR: -0.84, XR: -0.90, GR: -0.94, GOD: -0.98
    },
    percentWeak: {
      N: -15, R: -22, SR: -30, UR: -38, LR: -45,
      MR: -52, XR: -58, GR: -64, GOD: -70
    }
  },
  skill_attack: {
    singlePower: {
      N: 1.6, R: 3.2, SR: 12.8, UR: 76.8, LR: 614,
      MR: 7372, XR: 117964, GR: 2831155, GOD: 90596966
    },
    allPower: {
      N: 1.2, R: 2.4, SR: 9.6, UR: 57.6, LR: 460,
      MR: 5529, XR: 88473, GR: 2123366, GOD: 67947724
    }
  },
  skill_heal: {
    singlePower: {
      N: 1.5, R: 3.0, SR: 12.0, UR: 72.0, LR: 576,
      MR: 6912, XR: 110592, GR: 2654208, GOD: 84934656
    },
    allPower: {
      N: 1.05, R: 2.1, SR: 8.4, UR: 50.4, LR: 403,
      MR: 4838, XR: 77414, GR: 1857945, GOD: 59454259
    }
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
    majorWaves: 2, minorWavesPerMajor: 2, totalWaves: 4, maxTurns: 3,
    goldMultiplier: 1.0, cardBonusDraw: 0, luckBonus: 0, category: "normal",
    equipDropChance: 0.5, equipDropGuaranteed: 0, equipDropExtraChance: 0,
    enemyScaleMult: 1.0,
    description: "WAVE 1-1〜2-2（全4戦・制限3T）。約2WAVEに1回の確率で装備ドロップ。"
  },
  {
    id: "stage_2", name: "Ⅱ. 灼熱と氷結の渓谷",
    majorWaves: 2, minorWavesPerMajor: 3, totalWaves: 6, maxTurns: 3,
    goldMultiplier: 1.45, cardBonusDraw: 0, luckBonus: 3, category: "normal",
    equipDropChance: 0.5, equipDropGuaranteed: 0, equipDropExtraChance: 0,
    enemyScaleMult: 1.85,
    description: "WAVE 1-1〜2-3（全6戦・制限3T）。敵のHP・火力・速度が大きく跳ね上がる渓谷。"
  },
  {
    id: "stage_3", name: "Ⅲ. 虚無の星霊神殿",
    majorWaves: 3, minorWavesPerMajor: 2, totalWaves: 6, maxTurns: 3,
    goldMultiplier: 2.2, cardBonusDraw: 1, luckBonus: 6, category: "normal",
    equipDropChance: 0.5, equipDropGuaranteed: 0, equipDropExtraChance: 0,
    enemyScaleMult: 3.4,
    description: "WAVE 1-1〜3-2（全6戦・制限3T）。UR以上の高倍率戦が必須となる最難関神殿。"
  },
  {
    id: "stage_farm_gold", name: "💰 黄金の鉱脈（ゴールド周回）",
    majorWaves: Infinity, minorWavesPerMajor: 2, totalWaves: Infinity, maxTurns: 3,
    goldMultiplier: 2.5, cardBonusDraw: 0, luckBonus: 0, category: "farm_gold",
    isEndlessLike: true, goldFloorScaling: true,
    equipDropChance: 0.5, equipDropGuaranteed: 0, equipDropExtraChance: 0,
    enemyScaleMult: 0.65,
    description: "エンドレス形式で継続！上層階に行くほどゴールド獲得量UP。エンドレスより易しめだが着実に強敵化（制限3T・途中撤退可）。"
  },
  {
    id: "stage_farm_card", name: "🃏 秘蔵の書庫（カード周回）",
    majorWaves: 2, minorWavesPerMajor: 2, totalWaves: 4, maxTurns: 3,
    goldMultiplier: 0.75, cardBonusDraw: 2, luckBonus: 5, category: "farm_card",
    equipDropChance: 0.5, equipDropGuaranteed: 0, equipDropExtraChance: 0,
    enemyScaleMult: 0.85,
    description: "パック排出枚数+2＆運気+5！カード収集・合成素材集め向け（制限3T）。"
  },
  {
    id: "stage_farm_equip", name: "🛡️ 鍛冶師の宝物庫（装備周回）",
    majorWaves: 2, minorWavesPerMajor: 2, totalWaves: 4, maxTurns: 3,
    goldMultiplier: 0.8, cardBonusDraw: 0, luckBonus: 4, category: "farm_equip",
    equipDropChance: 1.0, equipDropGuaranteed: 1, equipDropExtraChance: 0.5,
    enemyScaleMult: 0.9,
    description: "毎WAVE装備が確定ドロップ（さらに50%で追加1個）！装備集め＆強化向け周回ステージ（制限3T・運気+4）。"
  }
];

// 各敵に異なる物防/特防比率と性格（速度・火力差）を設定
export const ENEMY_TEMPLATES = [
  { id: "enm_wolf", name: "魔狼フェンリル", element: "wind", hpRatio: 0.85, physAtkRatio: 1.25, specAtkRatio: 0.70, physDefRatio: 0.65, specDefRatio: 1.15, speedBonus: 14 },
  { id: "enm_golem", name: "黒曜の巨兵", element: "fire", hpRatio: 1.35, physAtkRatio: 1.18, specAtkRatio: 0.62, physDefRatio: 1.65, specDefRatio: 0.55, speedBonus: -4 },
  { id: "enm_siren", name: "深海の歌姫", element: "water", hpRatio: 0.90, physAtkRatio: 0.62, specAtkRatio: 1.32, physDefRatio: 0.58, specDefRatio: 1.62, speedBonus: 8 },
  { id: "enm_knight", name: "堕天の聖騎士", element: "light", hpRatio: 1.15, physAtkRatio: 1.12, specAtkRatio: 0.95, physDefRatio: 1.38, specDefRatio: 0.82, speedBonus: 3 },
  { id: "enm_reaper", name: "虚空の死神", element: "dark", hpRatio: 0.95, physAtkRatio: 0.68, specAtkRatio: 1.36, physDefRatio: 0.52, specDefRatio: 1.48, speedBonus: 11 },
  { id: "enm_chimera", name: "双頭の煉獄獣", element: "fire", hpRatio: 1.25, physAtkRatio: 1.22, specAtkRatio: 1.10, physDefRatio: 1.22, specDefRatio: 0.74, speedBonus: 6 }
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

export function formatCompactNumber(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value);
  const sign = num < 0 ? "-" : "";
  const abs = Math.abs(num);
  if (abs === 0) return "0";
  if (abs < 10000) {
    if (abs < 100 && !Number.isInteger(abs)) return `${sign}${Number(abs.toFixed(2))}`;
    return `${sign}${Math.round(abs).toLocaleString("ja-JP")}`;
  }
  if (abs < 1e8) return `${sign}${(abs / 1e4).toFixed(abs >= 1e6 ? 0 : 1)}万`;
  if (abs < 1e12) return `${sign}${(abs / 1e8).toFixed(abs >= 1e10 ? 0 : 1)}億`;
  if (abs < 1e16) return `${sign}${(abs / 1e12).toFixed(abs >= 1e14 ? 0 : 1)}兆`;
  return `${sign}${abs.toExponential(2)}`;
}

export function formatPlusEffectText(plusObj) {
  if (!plusObj || typeof plusObj !== "object") return "なし";
  const parts = [];
  for (const [stat, val] of Object.entries(plusObj)) {
    if (typeof val !== "number") continue;
    parts.push(`${STAT_LABELS[stat] || stat} × ${formatCompactNumber(val)}`);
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
  return `${label} × ${formatCompactNumber(minusObj.value)}`;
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
    const power = Number(cardInst.power || (isHeal ? 1.5 : 1.6));
    const tgtLabel =
      targetType === "all_enemies" ? "敵全体" : targetType === "all_allies" ? "味方全体" : targetType === "ally" ? "味方単体" : "敵単体";
    const catLabel = isHeal ? "回復(特攻依存)" : skillCat === "special" ? "特殊(特攻依存)" : "物理(物攻依存)";
    const plusText = `${catLabel} / ${tgtLabel} / 倍率×${formatCompactNumber(power)}`;

    return {
      ...cardInst,
      name: cleanName,
      fusionCount,
      cardType,
      skillCategory: skillCat,
      targetType,
      power,
      plus: cardInst.plus || {},
      minus: null,
      plusText,
      minusText: isHeal ? "味方のHPを回復" : "属性相性・防御で威力変動"
    };
  }

  const plus = { ...(cardInst.plus || {}) };
  // 既存セーブデータ等に残っていたプラス効果枠のマイナス小数乗算を安全に除外
  if (cardType === "equip" || cardType === "battle") {
    const fallbackTbl = RARITY_EFFECT_TABLES[cardType];
    const rar = RARITIES.includes(cardInst.rarity) ? cardInst.rarity : "N";
    for (const [stat, val] of Object.entries(plus)) {
      if (typeof val === "number" && val > -1 && val < 0) {
        plus[stat] = fallbackTbl.posMult[rar];
      }
    }
  }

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

// 運気レベルに応じた解放済み最大レアリティ index (0=N, 1=R, 2=SR, ... 8=GOD)
export function getMaxUnlockedRarityIndex(luckLv = 0) {
  const lv = Math.max(0, Math.floor(Number(luckLv) || 0));
  return Math.min(RARITIES.length - 1, 1 + Math.floor(lv / 10));
}

// 運気レベルごとの正確な排出率(%)テーブルを返す（合計100.0%）
export function getRarityDropRates(luckLv = 0) {
  const lv = Math.max(0, Math.floor(Number(luckLv) || 0));
  const rates = {};
  for (const r of RARITIES) rates[r] = 0;

  if (lv < 10) {
    const rShare = 30 + lv * 3.5; // Lv0: N70%/R30% → Lv9: N38.5%/R61.5%
    rates.N = 100 - rShare;
    rates.R = rShare;
    return rates;
  }

  const maxIdx = getMaxUnlockedRarityIndex(lv);
  const center = lv / 10;

  let topShare = 5.0;
  if (lv < 80) {
    const progress = lv - (maxIdx - 1) * 10; // 解放直後=0 → ぴったり5.0%
    topShare = 5 + progress * 2.5; // 5.0% 〜 27.5%
  } else {
    // Lv80以降はGODが30% → Lv100で100%へ収束
    topShare = Math.min(100, 30 + (lv - 80) * 3.5);
  }

  rates[RARITIES[maxIdx]] = topShare;
  const rem = 100 - topShare;

  if (rem > 0) {
    const weights = [];
    let totalW = 0;
    for (let i = 0; i < maxIdx; i++) {
      const dist = center - i;
      const w = dist >= 2.2 ? 0 : Math.pow(Math.max(0, 2.2 - dist), 2.2);
      weights.push({ i, w });
      totalW += w;
    }
    if (totalW <= 0) {
      rates[RARITIES[maxIdx - 1]] = rem;
    } else {
      for (const item of weights) {
        rates[RARITIES[item.i]] = (rem * item.w) / totalW;
      }
    }
  }

  return rates;
}

export function rollCardRarity(luckLv = 0) {
  const rates = getRarityDropRates(luckLv);
  const roll = Math.random() * 100;
  let acc = 0;
  for (const r of RARITIES) {
    acc += rates[r] || 0;
    if (roll <= acc) return r;
  }
  return RARITIES[getMaxUnlockedRarityIndex(luckLv)];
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
    const catName = skillCategory === "special" ? "魔導" : "武技";
    const tgtName = targetType === "all_enemies" ? "全体撃" : "連斬";
    const name = options.forceName || `${ELEMENT_NAMES[element]}の${catName}${tgtName}`;
    return resolveCard({ uid, cardType, name, rarity, element, skillCategory, targetType, power, fusionCount: 0 });
  }

  if (cardType === "skill_heal") {
    const targetType = options.forceTargetType || (Math.random() < 0.55 ? "ally" : "all_allies");
    const table = RARITY_EFFECT_TABLES.skill_heal;
    const power = options.forcePower !== undefined
      ? Number(options.forcePower)
      : targetType === "all_allies" ? table.allPower[rarity] : table.singlePower[rarity];
    const name = options.forceName || `${ELEMENT_NAMES[element]}霊の${targetType === "all_allies" ? "大癒し" : "癒し"}`;
    return resolveCard({ uid, cardType, name, rarity, element, skillCategory: "heal", targetType, power, fusionCount: 0 });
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

  // プラス効果枠のマイナス小数乗算を廃止（pos_mult と neg_large のみ）
  let plusKind = options.forcePlusType || null;
  if (!plusKind || plusKind === "neg_small") {
    const r = Math.random();
    plusKind = r < 0.65 ? "pos_mult" : "neg_large";
  }

  const rawForceVal = options.forcePlusValue !== undefined ? Number(options.forcePlusValue) : undefined;
  const plusValue = rawForceVal !== undefined
    ? (rawForceVal > -1 && rawForceVal < 0 ? table.posMult[rarity] : rawForceVal)
    : plusKind === "neg_large" ? table.largeNeg[rarity] : table.posMult[rarity];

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
  const prefix = plusValue <= -1 ? "反転の" : element !== "none" ? `${ELEMENT_NAMES[element]}霊の` : "古の";
  const name = options.forceName || `${prefix}${STAT_LABELS[plusStat]}${typeTag}`;
  return resolveCard({ uid, cardType, name, rarity, element, plus: { [plusStat]: plusValue }, minus: minusObj, fusionCount: 0 });
}

export function generateDropEquipment(options = {}) {
  const wave = Number(options.waveNumber || 1);
  const luckLv = Number(options.luckLevel || 0);
  const pool = options.forceSlot ? EQUIPMENT_TEMPLATES.filter(t => t.slot === options.forceSlot) : EQUIPMENT_TEMPLATES;
  const tpl = pool[Math.floor(Math.random() * pool.length)] || EQUIPMENT_TEMPLATES[0];
  const scale = 1 + (wave - 1) * 0.28 + luckLv * 0.08 + (options.isStageClear ? 0.35 : 0);
  const rarity = rollCardRarity(luckLv);
  return {
    uid: `eq_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    equipId: `tpl_${tpl.slot}`, slot: tpl.slot, name: `${tpl.name} +${Math.max(1, wave)}`, rarity, element: tpl.element,
    maxHp: Math.round((tpl.maxHp || 0) * scale), physAtk: Math.round((tpl.physAtk || 0) * scale),
    specAtk: Math.round((tpl.specAtk || 0) * scale), physDef: Math.round((tpl.physDef || 0) * scale),
    specDef: Math.round((tpl.specDef || 0) * scale), speed: Math.round((tpl.speed || 0) * (1 + (wave - 1) * 0.12)),
    socketedCardUids: []
  };
}