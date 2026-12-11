// ==========================================
// stage.js : ステージマスターデータ＆起動時データ整合性チェック
// ==========================================

import { SKILLS, ALLIES, ENEMIES } from "./character.js";
import { getWeaponMaster } from "./weapon.js";

// ==========================================
// ステージマスターデータ（通常モード）
// ------------------------------------------
// 【ステージの追加方法】
// 以下の配列の末尾に新しいブロックを追記するだけで、
// 前のステージをクリアした際に自動で解放されます。
// ※ 2ウェーブ突破ごとに自動で中間ショップが挟まります。
// ==========================================
export const STAGES = [
  {
    id: "stg_001",
    name: "第1章：灼熱の試練門",
    description: "格上の敵（強さ2倍）とマイナス乗算の基本を体感する最初のステージ。",
    waves: [
      { enemies: ["enm_flame_ogre"] },
      { enemies: ["enm_flame_ogre", "enm_storm_griffin"] },
      { enemies: ["enm_flame_ogre", "enm_abyss_siren"] }
    ],
    baseGoldReward: 150,
    dropWeaponIds: ["wpn_002", "wpn_003", "wpn_004"],
    carryOverLimit: 2,
    rankCriteria: { S: 5, A: 7, B: 9 }
  },
  {
    id: "stg_002",
    name: "第2章：蒼氷と疾風の回廊",
    description: "高速のグリフォンと高火力魔導セイレーンが立ちはだかる中級ステージ。",
    waves: [
      { enemies: ["enm_storm_griffin", "enm_abyss_siren"] },
      { enemies: ["enm_radiant_golem"] },
      { enemies: ["enm_abyss_siren", "enm_abyss_siren"] },
      { enemies: ["enm_storm_griffin", "enm_radiant_golem"] }
    ],
    baseGoldReward: 260,
    dropWeaponIds: ["wpn_005", "wpn_006", "wpn_007", "wpn_008"],
    carryOverLimit: 2,
    rankCriteria: { S: 7, A: 9, B: 12 }
  },
  {
    id: "stg_003",
    name: "第3章：虚無の魔王城",
    description: "全5ウェーブ・途中2回のショップを経て魔王ヴァルガスに挑む総力戦。",
    waves: [
      { enemies: ["enm_flame_ogre", "enm_radiant_golem"] },
      { enemies: ["enm_storm_griffin", "enm_storm_griffin"] },
      { enemies: ["enm_abyss_siren", "enm_radiant_golem"] },
      { enemies: ["enm_flame_ogre", "enm_abyss_siren", "enm_storm_griffin"] },
      { enemies: ["enm_demon_overlord"] }
    ],
    baseGoldReward: 450,
    dropWeaponIds: ["wpn_008", "wpn_009", "wpn_010", "wpn_011", "wpn_012"],
    carryOverLimit: 3,
    rankCriteria: { S: 9, A: 12, B: 15 }
  }
];

/**
 * 起動時にマスターデータ間のID参照ミスがないか自動チェックする
 */
export function validateMasterData() {
  for (const stage of STAGES) {
    for (const wave of stage.waves) {
      for (const eId of wave.enemies) {
        if (!ENEMIES[eId]) {
          console.error(`[データ警告] ステージ ${stage.id} に未定義の敵ID "${eId}" があります`);
        }
      }
    }
    for (const wId of stage.dropWeaponIds || []) {
      if (!getWeaponMaster(wId)) {
        console.error(`[データ警告] ステージ ${stage.id} に未定義の武器ID "${wId}" があります`);
      }
    }
  }
  for (const ally of ALLIES) {
    for (const sId of ally.learnableSkills) {
      if (!SKILLS[sId]) {
        console.error(`[データ警告] キャラ ${ally.id} に未定義の技ID "${sId}" があります`);
      }
    }
  }
}
