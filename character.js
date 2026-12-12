// ==========================================
// character.js : 属性・役割・技マスター（各キャラ6種習得）＆キャラクター定義
// ==========================================

export const ELEMENT_NAMES = {
  fire: "火",
  water: "水",
  wind: "風",
  light: "光",
  dark: "闇",
  none: "無"
};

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
    description: "最もHPが減っている味方単体を特攻依存で回復。"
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

/**
 * 味方キャラクター定義（全員6個の習得技から4つを選択して編成）
 */
export const ALLIES = [
  {
    id: "ally_leon",
    allyId: "ally_leon",
    name: "レオン・紅蓮の剣士",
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
    name: "ミラ・蒼氷の守護騎士",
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
    name: "シルフィ・翠風の祈祷師",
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
    name: "ルミナ・聖光の魔導姫",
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
    name: "ノクティス・深淵の双刃",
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

export const ALLY_ROSTER = ALLIES;
export const ALLY_MASTER = ALLIES;

export const ENEMIES = {
  enm_flame_ogre: { id: "enm_flame_ogre", name: "紅蓮オーガ", element: "fire" },
  enm_storm_griffin: { id: "enm_storm_griffin", name: "疾風グリフォン", element: "wind" },
  enm_abyss_siren: { id: "enm_abyss_siren", name: "深淵セイレーン", element: "water" },
  enm_radiant_golem: { id: "enm_radiant_golem", name: "聖光ゴーレム", element: "light" },
  enm_demon_overlord: { id: "enm_demon_overlord", name: "虚無の魔王ヴァルガス", element: "dark" }
};

export function getSkillMaster(skillId) {
  return SKILLS[skillId] || SKILLS.sk_slash;
}

export function getRoleMaster(roleId) {
  return ROLES[roleId] || ROLES.attack;
}

export function getAllyMaster(allyId) {
  return ALLIES.find(a => a.id === allyId || a.allyId === allyId) || null;
}

export function getElementBadgeHtml(element) {
  const el = element || "none";
  const label = ELEMENT_NAMES[el] || "無";
  return `<span class="elem-badge elem-${el}">${label}</span>`;
}

export function getRoleBadgeHtml(role) {
  const r = getRoleMaster(role);
  return `<span class="role-badge role-${r.id}">${r.name}</span>`;
}

export function getElementMultiplier(atkElem, defElem) {
  if (!atkElem || !defElem || atkElem === "none" || defElem === "none") return 1.0;
  if (
    (atkElem === "fire" && defElem === "wind") ||
    (atkElem === "wind" && defElem === "water") ||
    (atkElem === "water" && defElem === "fire")
  ) {
    return 1.3;
  }
  if (
    (atkElem === "light" && defElem === "dark") ||
    (atkElem === "dark" && defElem === "light")
  ) {
    return 1.3;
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
