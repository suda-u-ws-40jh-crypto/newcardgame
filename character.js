// ==========================================
// character.js : 技マスター・味方キャラ・敵キャラ（味方の約2倍の強さ）管理
// ==========================================

import { ELEMENT_LABELS } from "./card.js";

// ==========================================
// 1. 技（スキル）マスターデータ
// ------------------------------------------
// 【技の追加方法】
// SKILLS オブジェクトに新しいキー（skl_xxx）を追記するだけで追加できます。
// ・category: "phys"(物理攻撃) | "spec"(特殊攻撃) | "buff"(自己強化) | "debuff"(敵弱体) | "heal"(回復)
// ・target  : "enemy"(敵単体) | "allEnemies"(敵全体) | "self"(自分) | "allAllies"(味方全体)
// ==========================================
export const SKILLS = {
  // --- 物理攻撃系 ---
  skl_crimson_slash: {
    id: "skl_crimson_slash",
    name: "紅蓮一閃",
    element: "fire",
    category: "phys",
    power: 1.35,
    target: "enemy",
    description: "炎を纏った斬撃で敵単体に物理ダメージ（倍率1.35）"
  },
  skl_gale_pierce: {
    id: "skl_gale_pierce",
    name: "疾風穿ち",
    element: "wind",
    category: "phys",
    power: 1.25,
    prioritySpeed: 10, // 行動順判定時に速度+10補正
    target: "enemy",
    description: "先制しやすい高速突き。速度+10補正で物理ダメージ（倍率1.25）"
  },
  skl_cleave_all: {
    id: "skl_cleave_all",
    name: "旋風薙ぎ払い",
    element: "wind",
    category: "phys",
    power: 0.95,
    target: "allEnemies",
    description: "敵全体に風属性の物理ダメージ（倍率0.95）"
  },
  skl_shadow_fang: {
    id: "skl_shadow_fang",
    name: "影咬み",
    element: "dark",
    category: "phys",
    power: 1.45,
    target: "enemy",
    description: "闇の牙で急所を突く高威力物理攻撃（倍率1.45）"
  },

  // --- 特殊攻撃系 ---
  skl_aqua_lance: {
    id: "skl_aqua_lance",
    name: "蒼氷の槍",
    element: "water",
    category: "spec",
    power: 1.35,
    target: "enemy",
    description: "高圧の水流で敵単体に特殊ダメージ（倍率1.35）"
  },
  skl_tidal_wave: {
    id: "skl_tidal_wave",
    name: "大津波",
    element: "water",
    category: "spec",
    power: 1.0,
    target: "allEnemies",
    description: "敵全体を飲み込む水属性の特殊攻撃（倍率1.0）"
  },
  skl_holy_ray: {
    id: "skl_holy_ray",
    name: "セイントレイ",
    element: "light",
    category: "spec",
    power: 1.4,
    target: "enemy",
    description: "聖なる光線で敵単体に特殊ダメージ（倍率1.4）"
  },
  skl_abyss_nova: {
    id: "skl_abyss_nova",
    name: "アビスノヴァ",
    element: "dark",
    category: "spec",
    power: 1.1,
    target: "allEnemies",
    description: "敵全体に闇の波動を放つ特殊攻撃（倍率1.1）"
  },

  // --- バフ・回復・デバフ（マイナス乗算と組み合わせると強力） ---
  skl_war_cry: {
    id: "skl_war_cry",
    name: "闘気の咆哮",
    element: "fire",
    category: "buff",
    stat: "physAtk",
    value: 1.35,
    target: "self",
    description: "自身の物理攻撃力を1.35倍に高める"
  },
  skl_arcane_mind: {
    id: "skl_arcane_mind",
    name: "魔力覚醒",
    element: "water",
    category: "buff",
    stat: "specAtk",
    value: 1.35,
    target: "self",
    description: "自身の特殊攻撃力を1.35倍に高める"
  },
  skl_iron_fortress: {
    id: "skl_iron_fortress",
    name: "金剛の構え",
    element: "none",
    category: "buff",
    stat: "physDef",
    value: 1.5,
    target: "allAllies",
    description: "味方全体の物理防御力を1.5倍に引き上げる"
  },
  skl_divine_heal: {
    id: "skl_divine_heal",
    name: "祝福の光",
    element: "light",
    category: "heal",
    power: 0.4, // 最大HPの40%回復
    target: "allAllies",
    description: "味方全体のHPを最大HPの40%回復する"
  },
  skl_armor_break: {
    id: "skl_armor_break",
    name: "装甲砕き",
    element: "none",
    category: "debuff",
    stat: "physDef",
    value: 0.7, // 敵の防御を0.7倍にする
    target: "enemy",
    description: "敵単体の物理防御力を30%ダウンさせる"
  },

  // --- 敵専用の大技（格上の脅威） ---
  skl_boss_inferno: {
    id: "skl_boss_inferno",
    name: "煉獄の業火",
    element: "fire",
    category: "spec",
    power: 1.15,
    target: "allEnemies",
    description: "敵全体（プレイヤー側）を焼き尽くす高火力全体攻撃"
  },
  skl_boss_crush: {
    id: "skl_boss_crush",
    name: "覇王粉砕撃",
    element: "dark",
    category: "phys",
    power: 1.55,
    target: "enemy",
    description: "圧倒的質量で単体を叩き潰す一撃"
  }
};

// ==========================================
// 2. 味方キャラクターマスターデータ
// ------------------------------------------
// 【味方キャラの追加方法】
// ALLIES 配列に新しいオブジェクトを追記するだけです。
// ・unlockCost: 0 のキャラは初期解放済み。それ以外は拠点でお金を払って解放。
// ・hireCost  : 2ウェーブごとのショップで傭兵として雇う際の価格。
// ・cardSlots : キャラクター自身に持たせられるカード枠数。
// ・learnableSkills: このキャラが習得できる技ID一覧（ここから最大4つ選択して装備）。
// ==========================================
export const ALLIES = [
  {
    id: "chr_001",
    name: "アレス（紅蓮の剣士）",
    element: "fire",
    unlockCost: 0, // 初期メンバー
    hireCost: 120,
    cardSlots: 2,
    baseStats: {
      hp: 140,
      physAtk: 34,
      physDef: 22,
      specAtk: 14,
      specDef: 16,
      speed: 26
    },
    learnableSkills: [
      "skl_crimson_slash",
      "skl_war_cry",
      "skl_cleave_all",
      "skl_armor_break",
      "skl_iron_fortress"
    ],
    defaultSkills: [
      "skl_crimson_slash",
      "skl_war_cry",
      "skl_cleave_all",
      "skl_armor_break"
    ]
  },
  {
    id: "chr_002",
    name: "セレス（蒼穹の魔導師）",
    element: "water",
    unlockCost: 0, // 初期メンバー
    hireCost: 120,
    cardSlots: 2,
    baseStats: {
      hp: 115,
      physAtk: 12,
      physDef: 16,
      specAtk: 38,
      specDef: 26,
      speed: 24
    },
    learnableSkills: [
      "skl_aqua_lance",
      "skl_tidal_wave",
      "skl_arcane_mind",
      "skl_divine_heal",
      "skl_iron_fortress"
    ],
    defaultSkills: [
      "skl_aqua_lance",
      "skl_tidal_wave",
      "skl_arcane_mind",
      "skl_divine_heal"
    ]
  },
  {
    id: "chr_003",
    name: "ゼファー（疾風の斥候）",
    element: "wind",
    unlockCost: 200,
    hireCost: 150,
    cardSlots: 2,
    baseStats: {
      hp: 125,
      physAtk: 30,
      physDef: 18,
      specAtk: 22,
      specDef: 18,
      speed: 38
    },
    learnableSkills: [
      "skl_gale_pierce",
      "skl_cleave_all",
      "skl_armor_break",
      "skl_war_cry",
      "skl_shadow_fang"
    ],
    defaultSkills: [
      "skl_gale_pierce",
      "skl_cleave_all",
      "skl_armor_break",
      "skl_war_cry"
    ]
  },
  {
    id: "chr_004",
    name: "ルミナ（聖光の神官騎士）",
    element: "light",
    unlockCost: 350,
    hireCost: 180,
    cardSlots: 2,
    baseStats: {
      hp: 155,
      physAtk: 22,
      physDef: 28,
      specAtk: 32,
      specDef: 30,
      speed: 20
    },
    learnableSkills: [
      "skl_holy_ray",
      "skl_divine_heal",
      "skl_iron_fortress",
      "skl_arcane_mind",
      "skl_tidal_wave"
    ],
    defaultSkills: [
      "skl_holy_ray",
      "skl_divine_heal",
      "skl_iron_fortress",
      "skl_arcane_mind"
    ]
  },
  {
    id: "chr_005",
    name: "ノクス（深淵の執行者）",
    element: "dark",
    unlockCost: 500,
    hireCost: 220,
    cardSlots: 3, // 高コストキャラはカード枠が3つあり、マイナス乗算の多重コンボに最適
    baseStats: {
      hp: 130,
      physAtk: 36,
      physDef: 17,
      specAtk: 36,
      specDef: 17,
      speed: 31
    },
    learnableSkills: [
      "skl_shadow_fang",
      "skl_abyss_nova",
      "skl_war_cry",
      "skl_arcane_mind",
      "skl_armor_break"
    ],
    defaultSkills: [
      "skl_shadow_fang",
      "skl_abyss_nova",
      "skl_war_cry",
      "skl_arcane_mind"
    ]
  }
];

// ==========================================
// 3. 敵キャラクターマスターデータ（味方の約2倍の強さ）
// ------------------------------------------
// 【敵キャラの追加方法】
// ENEMIES オブジェクトに新しいキー（enm_xxx）を追記するだけです。
// 味方の平均ステータス（HP130 / 攻34 / 防22）に対し、約2倍の数値で設計しています。
// ==========================================
export const ENEMIES = {
  enm_flame_ogre: {
    id: "enm_flame_ogre",
    name: "紅蓮のオーガ",
    element: "fire",
    baseStats: {
      hp: 270,
      physAtk: 64,
      physDef: 42,
      specAtk: 28,
      specDef: 32,
      speed: 22
    },
    skills: ["skl_crimson_slash", "skl_war_cry", "skl_armor_break"],
    goldReward: 80
  },
  enm_abyss_siren: {
    id: "enm_abyss_siren",
    name: "深海のセイレーン",
    element: "water",
    baseStats: {
      hp: 240,
      physAtk: 26,
      physDef: 36,
      specAtk: 70,
      specDef: 48,
      speed: 28
    },
    skills: ["skl_aqua_lance", "skl_tidal_wave", "skl_arcane_mind"],
    goldReward: 90
  },
  enm_storm_griffin: {
    id: "enm_storm_griffin",
    name: "嵐のグリフォン",
    element: "wind",
    baseStats: {
      hp: 250,
      physAtk: 60,
      physDef: 38,
      specAtk: 44,
      specDef: 38,
      speed: 42
    },
    skills: ["skl_gale_pierce", "skl_cleave_all", "skl_war_cry"],
    goldReward: 95
  },
  enm_radiant_golem: {
    id: "enm_radiant_golem",
    name: "聖櫃のガーディアン",
    element: "light",
    baseStats: {
      hp: 320,
      physAtk: 52,
      physDef: 56,
      specAtk: 58,
      specDef: 54,
      speed: 16
    },
    skills: ["skl_holy_ray", "skl_iron_fortress", "skl_divine_heal"],
    goldReward: 110
  },
  enm_demon_overlord: {
    id: "enm_demon_overlord",
    name: "【BOSS】虚無の魔王・ヴァルガス",
    element: "dark",
    isBoss: true,
    baseStats: {
      hp: 420,
      physAtk: 76,
      physDef: 48,
      specAtk: 76,
      specDef: 48,
      speed: 30
    },
    skills: ["skl_boss_crush", "skl_boss_inferno", "skl_abyss_nova", "skl_war_cry"],
    goldReward: 220
  }
};

// ==========================================
// 4. 検索・インスタンス生成・スキル変更ヘルパー
// ==========================================

export function getSkillMaster(skillId) {
  return SKILLS[skillId] || null;
}

export function getAllyMaster(allyId) {
  return ALLIES.find(a => a.id === allyId) || null;
}

export function getEnemyMaster(enemyId) {
  return ENEMIES[enemyId] || null;
}

/**
 * 味方キャラクターのセーブ・編成用データ構造を生成する
 */
export function createAllyState(allyId) {
  const master = getAllyMaster(allyId);
  if (!master) return null;

  return {
    allyId: master.id,
    equippedWeaponUid: null, // 装備中の武器インスタンスUID
    equippedCardUids: [],    // キャラ自身にセットしているカードインスタンスUID配列
    selectedSkills: [...master.defaultSkills].slice(0, 4) // 最大4つの技ID
  };
}

/**
 * キャラクターの4つの技のうち指定スロット（0〜3）の技を入れ替える
 * 同じ技の重複セットは不可とし、習得可能リスト内の技のみ許可する
 */
export function changeCharacterSkill(allyState, slotIndex, newSkillId) {
  const master = getAllyMaster(allyState.allyId);
  if (!master) return false;
  if (slotIndex < 0 || slotIndex >= 4) return false;
  if (!master.learnableSkills.includes(newSkillId)) return false;

  // すでに別スロットに入っている場合は入れ替え（スワップ）する
  const existingIdx = allyState.selectedSkills.indexOf(newSkillId);
  if (existingIdx !== -1 && existingIdx !== slotIndex) {
    const temp = allyState.selectedSkills[slotIndex];
    allyState.selectedSkills[slotIndex] = newSkillId;
    allyState.selectedSkills[existingIdx] = temp;
    return true;
  }

  allyState.selectedSkills[slotIndex] = newSkillId;
  return true;
}

/**
 * バトル用の敵インスタンスを生成する
 * @param {string} enemyId 敵マスターID
 * @param {number} scaleMultiplier 強さ倍率（通常モードは1.0、エンドレスモードの深層では徐々に上昇）
 */
let enemyUidCounter = 1;

export function createBattleEnemy(enemyId, scaleMultiplier = 1.0) {
  const master = getEnemyMaster(enemyId);
  if (!master) return null;

  const scaledStats = {
    hp: Math.round(master.baseStats.hp * scaleMultiplier),
    physAtk: Math.round(master.baseStats.physAtk * scaleMultiplier),
    physDef: Math.round(master.baseStats.physDef * scaleMultiplier),
    specAtk: Math.round(master.baseStats.specAtk * scaleMultiplier),
    specDef: Math.round(master.baseStats.specDef * scaleMultiplier),
    speed: Math.round(master.baseStats.speed * (1 + (scaleMultiplier - 1) * 0.35))
  };

  return {
    uid: `enemy_${Date.now()}_${enemyUidCounter++}`,
    enemyId: master.id,
    name: master.name,
    element: master.element,
    isBoss: !!master.isBoss,
    maxHp: scaledStats.hp,
    currentHp: scaledStats.hp,
    stats: scaledStats,
    skills: [...master.skills],
    goldReward: Math.round(master.goldReward * scaleMultiplier),
    // バトル中のバフ・デバフ倍率
    tempModifiers: {
      physAtk: 1.0,
      physDef: 1.0,
      specAtk: 1.0,
      specDef: 1.0,
      speed: 0
    }
  };
}

/**
 * 敵AIの行動決定（4つまでの所持技から状況に応じてランダムまたは賢く選択）
 */
export function chooseEnemySkill(enemyUnit) {
  const validSkills = enemyUnit.skills
    .map(id => getSkillMaster(id))
    .filter(Boolean);

  if (validSkills.length === 0) return null;

  // HPが50%以下で回復技を持っていれば優先度アップ
  if (enemyUnit.currentHp < enemyUnit.maxHp * 0.5) {
    const healSkill = validSkills.find(s => s.category === "heal");
    if (healSkill && Math.random() < 0.6) return healSkill;
  }

  return validSkills[Math.floor(Math.random() * validSkills.length)];
}

/**
 * ステータス概要を1行の短縮テキストに整形する（UI表示用）
 */
export function formatStatsShort(stats) {
  return `HP:${stats.hp} 物攻:${stats.physAtk} 物防:${stats.physDef} 特攻:${stats.specAtk} 特防:${stats.specDef} 速:${stats.speed}`;
}

export function getElementBadgeHtml(element) {
  const label = ELEMENT_LABELS[element] || "無";
  return `<span class="elem-badge elem-${element}">${label}</span>`;
}
