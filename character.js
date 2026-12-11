// ==========================================
// character.js : 味方・敵・技・役割（ロール）マスターデータ
// ==========================================

import { ELEMENT_LABELS } from "./card.js";

// ==========================================
// キャラクターの役割（ロール）定義
// ------------------------------------------
// attacker : 攻撃役（物攻・特攻+15% / 与ダメ+10%）
// defender : 防御役（HP・物防・特防+20% / 被ダメ-15% / 狙われやすい）
// support  : 補助役（回復・バフ効果+30% / 前衛生存中は敵の単体攻撃対象にならない）
// ==========================================
export const ROLES = {
  attacker: {
    id: "attacker",
    label: "攻撃役",
    shortLabel: "攻撃",
    description: "物攻・特攻+15%＆与ダメ+10%。前線で敵を撃破するアタッカー。",
    statMults: { physAtk: 1.15, specAtk: 1.15 },
    damageBonus: 1.1,
    healBonus: 1.0,
    damageTakenMult: 1.0,
    isBacklineProtected: false,
    aggroWeight: 1.2
  },
  defender: {
    id: "defender",
    label: "防御役",
    shortLabel: "防御",
    description: "HP・物防・特防+20%＆被ダメ-15%。敵の単体攻撃を引き受ける盾役。",
    statMults: { hp: 1.2, physDef: 1.2, specDef: 1.2 },
    damageBonus: 1.0,
    healBonus: 1.0,
    damageTakenMult: 0.85,
    isBacklineProtected: false,
    aggroWeight: 2.2
  },
  support: {
    id: "support",
    label: "補助役",
    shortLabel: "補助",
    description: "回復・支援効果+30%。前衛（攻撃/防御役）が生存中は敵の単体攻撃に狙われない。",
    statMults: { speed: 1.1, specDef: 1.1 },
    damageBonus: 1.0,
    healBonus: 1.3,
    damageTakenMult: 1.0,
    isBacklineProtected: true,
    aggroWeight: 0.0
  }
};

export const ROLE_LABELS = {
  attacker: "攻撃役",
  defender: "防御役",
  support: "補助役"
};

export function getRoleMaster(roleId) {
  return ROLES[roleId] || ROLES.attacker;
}

export function getRoleBadgeHtml(roleId) {
  const role = getRoleMaster(roleId);
  return `<span class="role-badge role-${role.id}" title="${role.description}">${role.label}</span>`;
}

export function getElementBadgeHtml(element) {
  const el = element || "none";
  return `<span class="elem-badge elem-${el}">${ELEMENT_LABELS[el] || "無"}</span>`;
}

// ==========================================
// 技マスターデータ
// ------------------------------------------
// type: "attack" | "heal" | "buff"
// damageType: "phys" | "spec" (attack時)
// target: "enemy" | "all_enemies" | "ally" | "all_allies"
// ==========================================
export const SKILLS = {
  // --- 物理攻撃技 ---
  skl_flame_slash: {
    id: "skl_flame_slash",
    name: "紅蓮一閃",
    element: "fire",
    type: "attack",
    damageType: "phys",
    target: "enemy",
    power: 1.35,
    description: "敵単体に火属性の物理斬撃（威力1.35倍）"
  },
  skl_meteor_cleave: {
    id: "skl_meteor_cleave",
    name: "爆炎薙ぎ払い",
    element: "fire",
    type: "attack",
    damageType: "phys",
    target: "all_enemies",
    power: 0.95,
    description: "敵全体に火属性の物理攻撃（威力0.95倍）"
  },
  skl_gale_thrust: {
    id: "skl_gale_thrust",
    name: "疾風連突き",
    element: "wind",
    type: "attack",
    damageType: "phys",
    target: "enemy",
    power: 1.25,
    description: "敵単体に風属性の高速物理攻撃（威力1.25倍）"
  },
  skl_shield_bash: {
    id: "skl_shield_bash",
    name: "重装シールドバッシュ",
    element: "none",
    type: "attack",
    damageType: "phys",
    target: "enemy",
    power: 1.15,
    description: "敵単体に無属性の物理打撃（威力1.15倍）"
  },
  skl_abyss_execute: {
    id: "skl_abyss_execute",
    name: "常闇の断罪刃",
    element: "dark",
    type: "attack",
    damageType: "phys",
    target: "enemy",
    power: 1.5,
    description: "敵単体に闇属性の超火力物理斬撃（威力1.50倍）"
  },
  skl_shadow_reap: {
    id: "skl_shadow_reap",
    name: "影薙ぎの鎌",
    element: "dark",
    type: "attack",
    damageType: "phys",
    target: "all_enemies",
    power: 1.0,
    description: "敵全体に闇属性の物理攻撃（威力1.00倍）"
  },

  // --- 特殊攻撃技 ---
  skl_aqua_lance: {
    id: "skl_aqua_lance",
    name: "蒼氷の魔槍",
    element: "water",
    type: "attack",
    damageType: "spec",
    target: "enemy",
    power: 1.38,
    description: "敵単体に水属性の特殊魔法攻撃（威力1.38倍）"
  },
  skl_blizzard_nova: {
    id: "skl_blizzard_nova",
    name: "絶対零度ノヴァ",
    element: "water",
    type: "attack",
    damageType: "spec",
    target: "all_enemies",
    power: 0.98,
    description: "敵全体に水属性の特殊魔法攻撃（威力0.98倍）"
  },
  skl_holy_ray: {
    id: "skl_holy_ray",
    name: "聖光の裁き",
    element: "light",
    type: "attack",
    damageType: "spec",
    target: "enemy",
    power: 1.25,
    description: "敵単体に光属性の特殊魔法攻撃（威力1.25倍）"
  },
  skl_tempest_aria: {
    id: "skl_tempest_aria",
    name: "烈風の共鳴曲",
    element: "wind",
    type: "attack",
    damageType: "spec",
    target: "all_enemies",
    power: 0.9,
    description: "敵全体に風属性の特殊音波攻撃（威力0.90倍）"
  },

  // --- 回復・補助技（補助役・防御役が後ろから支援） ---
  skl_holy_heal: {
    id: "skl_holy_heal",
    name: "聖女の慈愛ヒール",
    element: "light",
    type: "heal",
    target: "ally",
    healRatio: 0.42,
    description: "最もHPが減っている味方1人のHPを特攻応じて大幅回復"
  },
  skl_sanctuary_wave: {
    id: "skl_sanctuary_wave",
    name: "聖域の全体癒やし",
    element: "light",
    type: "heal",
    target: "all_allies",
    healRatio: 0.25,
    description: "味方全員のHPを同時に回復する"
  },
  skl_war_anthem: {
    id: "skl_war_anthem",
    name: "鼓舞の戦歌",
    element: "fire",
    type: "buff",
    target: "all_allies",
    buffStat: "attack",
    buffMult: 1.25,
    description: "味方全員の物攻・特攻を1.25倍に強化（補助役ならさらに効果増）"
  },
  skl_aegis_fortress: {
    id: "skl_aegis_fortress",
    name: "鉄壁の守護陣",
    element: "none",
    type: "buff",
    target: "all_allies",
    buffStat: "defense",
    buffMult: 1.3,
    description: "味方全員の物防・特防を1.30倍に強化し前衛を守る"
  },
  skl_tailwind_song: {
    id: "skl_tailwind_song",
    name: "追い風の輪舞曲",
    element: "wind",
    type: "buff",
    target: "all_allies",
    buffStat: "speed",
    buffFlat: 28,
    description: "味方全員の速度を+28上昇させ行動順を早める"
  }
};

export function getSkillMaster(skillId) {
  return SKILLS[skillId] || null;
}

// ==========================================
// 味方キャラクターマスターデータ（role付き）
// ==========================================
export const ALLIES = [
  {
    id: "ally_kain",
    name: "烈火の剣士カイン",
    element: "fire",
    role: "attacker",
    unlockCost: 0,
    hireCost: 120,
    cardSlots: 2,
    baseStats: {
      hp: 340,
      physAtk: 118,
      physDef: 76,
      specAtk: 55,
      specDef: 64,
      speed: 98
    },
    learnableSkills: [
      "skl_flame_slash",
      "skl_meteor_cleave",
      "skl_war_anthem",
      "skl_shield_bash"
    ]
  },
  {
    id: "ally_lyra",
    name: "蒼氷の魔導士ライラ",
    element: "water",
    role: "attacker",
    unlockCost: 0,
    hireCost: 120,
    cardSlots: 2,
    baseStats: {
      hp: 295,
      physAtk: 50,
      physDef: 64,
      specAtk: 126,
      specDef: 88,
      speed: 106
    },
    learnableSkills: [
      "skl_aqua_lance",
      "skl_blizzard_nova",
      "skl_holy_ray",
      "skl_tailwind_song"
    ]
  },
  {
    id: "ally_seraphina",
    name: "聖光の神官セラフィナ（補助）",
    element: "light",
    role: "support",
    unlockCost: 0,
    hireCost: 130,
    cardSlots: 2,
    baseStats: {
      hp: 310,
      physAtk: 48,
      physDef: 74,
      specAtk: 108,
      specDef: 102,
      speed: 102
    },
    learnableSkills: [
      "skl_holy_heal",
      "skl_sanctuary_wave",
      "skl_aegis_fortress",
      "skl_holy_ray"
    ]
  },
  {
    id: "ally_garrick",
    name: "鉄壁の重装騎士ガリック",
    element: "none",
    role: "defender",
    unlockCost: 150,
    hireCost: 150,
    cardSlots: 2,
    baseStats: {
      hp: 450,
      physAtk: 88,
      physDef: 122,
      specAtk: 45,
      specDef: 105,
      speed: 74
    },
    learnableSkills: [
      "skl_aegis_fortress",
      "skl_shield_bash",
      "skl_war_anthem",
      "skl_flame_slash"
    ]
  },
  {
    id: "ally_sylphie",
    name: "疾風の吟遊詩人シルフィ",
    element: "wind",
    role: "support",
    unlockCost: 220,
    hireCost: 170,
    cardSlots: 2,
    baseStats: {
      hp: 300,
      physAtk: 68,
      physDef: 70,
      specAtk: 98,
      specDef: 92,
      speed: 122
    },
    learnableSkills: [
      "skl_tailwind_song",
      "skl_sanctuary_wave",
      "skl_war_anthem",
      "skl_tempest_aria"
    ]
  },
  {
    id: "ally_velvet",
    name: "常闇の処刑人ヴェルヴェット",
    element: "dark",
    role: "attacker",
    unlockCost: 300,
    hireCost: 210,
    cardSlots: 3,
    baseStats: {
      hp: 330,
      physAtk: 136,
      physDef: 70,
      specAtk: 85,
      specDef: 72,
      speed: 114
    },
    learnableSkills: [
      "skl_abyss_execute",
      "skl_shadow_reap",
      "skl_gale_thrust",
      "skl_war_anthem"
    ]
  }
];

const ALLY_MAP = new Map(ALLIES.map(a => [a.id, a]));

export function getAllyMaster(allyId) {
  return ALLY_MAP.get(allyId) || null;
}

export function createAllyState(allyId) {
  const master = getAllyMaster(allyId);
  if (!master) return null;
  return {
    allyId: master.id,
    equippedWeaponUid: null,
    equippedCardUids: [],
    selectedSkills: master.learnableSkills.slice(0, 4)
  };
}

export function changeCharacterSkill(allyState, slotIndex, newSkillId) {
  if (!allyState || !Array.isArray(allyState.selectedSkills)) return;
  const existingIdx = allyState.selectedSkills.indexOf(newSkillId);
  if (existingIdx !== -1 && existingIdx !== slotIndex) {
    const temp = allyState.selectedSkills[slotIndex];
    allyState.selectedSkills[slotIndex] = newSkillId;
    allyState.selectedSkills[existingIdx] = temp;
  } else {
    allyState.selectedSkills[slotIndex] = newSkillId;
  }
}

export function formatStatsShort(stats) {
  if (!stats) return "";
  return `HP:${stats.hp} 物攻:${stats.physAtk} 特攻:${stats.specAtk} 速度:${stats.speed}`;
}

// ==========================================
// 敵マスターデータ
// ==========================================
export const ENEMIES = {
  enm_flame_ogre: {
    id: "enm_flame_ogre",
    name: "炎鬼オーガ",
    element: "fire",
    goldReward: 55,
    baseStats: {
      hp: 460,
      physAtk: 105,
      physDef: 72,
      specAtk: 55,
      specDef: 60,
      speed: 78
    },
    skills: ["skl_flame_slash", "skl_shield_bash"]
  },
  enm_storm_griffin: {
    id: "enm_storm_griffin",
    name: "烈風グリフォン",
    element: "wind",
    goldReward: 65,
    baseStats: {
      hp: 410,
      physAtk: 102,
      physDef: 68,
      specAtk: 88,
      specDef: 74,
      speed: 118
    },
    skills: ["skl_gale_thrust", "skl_tempest_aria"]
  },
  enm_abyss_siren: {
    id: "enm_abyss_siren",
    name: "深淵セイレーン",
    element: "water",
    goldReward: 70,
    baseStats: {
      hp: 430,
      physAtk: 60,
      physDef: 70,
      specAtk: 116,
      specDef: 92,
      speed: 96
    },
    skills: ["skl_aqua_lance", "skl_blizzard_nova"]
  },
  enm_radiant_golem: {
    id: "enm_radiant_golem",
    name: "白亜の聖像ゴーレム",
    element: "light",
    goldReward: 85,
    baseStats: {
      hp: 640,
      physAtk: 112,
      physDef: 115,
      specAtk: 85,
      specDef: 105,
      speed: 62
    },
    skills: ["skl_shield_bash", "skl_holy_ray"]
  },
  enm_demon_overlord: {
    id: "enm_demon_overlord",
    name: "虚無の魔王ヴァルガス",
    element: "dark",
    goldReward: 180,
    baseStats: {
      hp: 1150,
      physAtk: 142,
      physDef: 98,
      specAtk: 138,
      specDef: 98,
      speed: 112
    },
    skills: ["skl_abyss_execute", "skl_shadow_reap", "skl_blizzard_nova"]
  }
};

export function getEnemyMaster(enemyId) {
  return ENEMIES[enemyId] || null;
}
