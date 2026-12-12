// ==========================================
// system.js : キャラクターマスター・探索進行・エンドレスカード持ち帰り禁止制御
// ==========================================

import {
  appState,
  persistSaveData,
  getCurrentTurnConsumeLimit
} from "./state.js";

export const CHARACTER_MASTER_LIST = [
  {
    id: "ally_leon",
    name: "レオン・ブレイズ",
    element: "fire",
    role: "attack",
    unlockCost: 0,
    baseStats: { maxHp: 185, physAtk: 42, specAtk: 22, physDef: 22, specDef: 16, speed: 24 },
    defaultSkills: ["sk_slash", "sk_heavy_blow", "sk_power_charge", "sk_aqua_guard"],
    learnableSkills: ["sk_slash", "sk_heavy_blow", "sk_power_charge", "sk_aqua_guard", "sk_wind_cheer", "sk_heal_light"]
  },
  {
    id: "ally_aria",
    name: "アリア・ミスト",
    element: "water",
    role: "support",
    unlockCost: 0,
    baseStats: { maxHp: 155, physAtk: 20, specAtk: 44, physDef: 16, specDef: 26, speed: 28 },
    defaultSkills: ["sk_heal_light", "sk_wind_cheer", "sk_slash", "sk_aqua_guard"],
    learnableSkills: ["sk_heal_light", "sk_wind_cheer", "sk_slash", "sk_aqua_guard", "sk_power_charge", "sk_heavy_blow"]
  },
  {
    id: "ally_galen",
    name: "ガレン・アイアン",
    element: "light",
    role: "defense",
    unlockCost: 220,
    baseStats: { maxHp: 240, physAtk: 34, specAtk: 18, physDef: 36, specDef: 30, speed: 16 },
    defaultSkills: ["sk_aqua_guard", "sk_slash", "sk_heavy_blow", "sk_heal_light"],
    learnableSkills: ["sk_aqua_guard", "sk_slash", "sk_heavy_blow", "sk_heal_light", "sk_power_charge", "sk_wind_cheer"]
  },
  {
    id: "ally_sylph",
    name: "シルフ・ゲイル",
    element: "wind",
    role: "attack",
    unlockCost: 260,
    baseStats: { maxHp: 165, physAtk: 38, specAtk: 36, physDef: 18, specDef: 20, speed: 35 },
    defaultSkills: ["sk_wind_cheer", "sk_slash", "sk_heavy_blow", "sk_power_charge"],
    learnableSkills: ["sk_wind_cheer", "sk_slash", "sk_heavy_blow", "sk_power_charge", "sk_heal_light", "sk_aqua_guard"]
  },
  {
    id: "ally_nox",
    name: "ノクス・シャドウ",
    element: "dark",
    role: "attack",
    unlockCost: 320,
    baseStats: { maxHp: 175, physAtk: 46, specAtk: 46, physDef: 15, specDef: 15, speed: 30 },
    defaultSkills: ["sk_heavy_blow", "sk_power_charge", "sk_slash", "sk_wind_cheer"],
    learnableSkills: ["sk_heavy_blow", "sk_power_charge", "sk_slash", "sk_wind_cheer", "sk_aqua_guard", "sk_heal_light"]
  }
];

export function getAllCharacterMasters() {
  return CHARACTER_MASTER_LIST;
}

export function findCharacterMaster(allyId) {
  return CHARACTER_MASTER_LIST.find(c => c.id === allyId || c.allyId === allyId) || null;
}

/**
 * 探索中に消費されたカードを記録（通常ステージ終了後の復元候補用）
 */
export function markRunCardConsumed(cardUid, cardObj) {
  const { runState } = appState;
  if (!runState) return;

  // エンドレスモード中の一時カードは復元対象にも入れない
  if (runState.isEndless && Array.isArray(runState.endlessTempCardUids) && runState.endlessTempCardUids.includes(cardUid)) {
    return;
  }

  if (!Array.isArray(runState.consumedCards)) {
    runState.consumedCards = [];
  }
  if (!runState.consumedCards.some(c => c.uid === cardUid)) {
    runState.consumedCards.push(JSON.parse(JSON.stringify(cardObj)));
  }
}

/**
 * エンドレスモード中に獲得したカードUIDを記録（持ち帰り不可として終了時に削除するため）
 */
export function registerEndlessTempCards(cardInstances = []) {
  const { runState } = appState;
  if (!runState || !runState.isEndless) return;
  if (!Array.isArray(runState.endlessTempCardUids)) {
    runState.endlessTempCardUids = [];
  }
  for (const c of cardInstances) {
    if (c?.uid && !runState.endlessTempCardUids.includes(c.uid)) {
      runState.endlessTempCardUids.push(c.uid);
    }
  }
}

/**
 * エンドレスモード終了時に、エンドレス内で排出・獲得されたカードを倉庫＆装備枠から完全に破棄する
 */
export function cleanupEndlessTempCards() {
  const { saveData, runState } = appState;
  if (!saveData || !runState || !runState.isEndless) return 0;

  const tempSet = new Set(runState.endlessTempCardUids || []);
  if (tempSet.size === 0) return 0;

  const beforeLen = (saveData.ownedCards || []).length;
  saveData.ownedCards = (saveData.ownedCards || []).filter(c => !tempSet.has(c.uid));

  // 万が一エンドレス中に装備ソケットへ装着していた場合も解除
  for (const eq of saveData.ownedEquipments || []) {
    if (Array.isArray(eq.socketedCardUids)) {
      eq.socketedCardUids = eq.socketedCardUids.filter(uid => !tempSet.has(uid));
    }
  }
  for (const loadout of Object.values(saveData.allyLoadouts || {})) {
    if (Array.isArray(loadout.charCardUids)) {
      loadout.charCardUids = loadout.charCardUids.filter(uid => !tempSet.has(uid));
    }
  }

  runState.endlessTempCardUids = [];
  persistSaveData();
  return Math.max(0, beforeLen - saveData.ownedCards.length);
}

/**
 * 敵WAVE生成
 */
export function generateWaveEnemies(waveNumber = 1, isEndless = false, maxTurns = 3) {
  const count = Math.min(3, 1 + Math.floor((waveNumber + 1) / 2));
  const elements = ["fire", "water", "wind", "light", "dark"];
  const names = ["深淵の魔狼", "呪われた石像", "黒炎の術師", "暴風の翼獣", "混沌の騎士"];

  const diffMult = isEndless && maxTurns === 1 ? 1.25 : 1.0;
  const scale = (1 + (waveNumber - 1) * 0.22) * diffMult;

  const enemies = [];
  for (let i = 0; i < count; i++) {
    const elem = elements[(waveNumber + i) % elements.length];
    const baseName = names[(waveNumber + i) % names.length];
    const maxHp = Math.round((95 + i * 20) * scale);
    enemies.push({
      uid: `enemy_w${waveNumber}_${i}_${Date.now()}`,
      name: `${baseName} Lv.${waveNumber}`,
      element: elem,
      maxHp,
      currentHp: maxHp,
      goldReward: Math.round((35 + waveNumber * 12) * diffMult),
      stats: {
        physAtk: Math.round(28 * scale),
        specAtk: Math.round(28 * scale),
        physDef: Math.round(14 * scale),
        specDef: Math.round(14 * scale),
        speed: Math.round(18 + waveNumber * 1.5 + i * 2)
      }
    });
  }
  return enemies;
}

/**
 * 探索（ステージ / エンドレス）開始時のバトルステート構築
 */
export function buildInitialBattleRun({
  stageId,
  stageName,
  totalWaves,
  maxTurns,
  isEndless = false
}) {
  const { saveData } = appState;
  const partyIds = saveData?.partyAllyIds || ["ally_leon"];

  const allies = partyIds
    .map(id => {
      const m = findCharacterMaster(id);
      if (!m) return null;
      const loadout = saveData.allyLoadouts?.[id] || {};
      return {
        allyId: m.id,
        name: m.name,
        element: m.element,
        role: m.role,
        maxHp: m.baseStats.maxHp,
        currentHp: m.baseStats.maxHp,
        baseStats: { ...m.baseStats },
        selectedSkills: [...(loadout.selectedSkills || m.defaultSkills)],
        tempModifiers: { physAtk: 1, specAtk: 1, physDef: 1, specDef: 1, speed: 0 }
      };
    })
    .filter(Boolean);

  const enemies = generateWaveEnemies(1, isEndless, maxTurns);
  const consumeLimit = getCurrentTurnConsumeLimit();

  const plannedActions = {};
  for (const a of allies) {
    plannedActions[a.allyId] = {
      skillId: a.selectedSkills[0] || "sk_slash",
      targetEnemyUid: enemies[0]?.uid || null,
      targetAllyId: a.allyId,
      tempCardUids: []
    };
  }

  appState.runState = {
    stageId,
    isEndless,
    selectedBattleAllyId: allies[0]?.allyId || null,
    earnedGold: 0,
    earnedEquipments: [],
    consumedCards: [],
    endlessTempCardUids: [],
    totalTurnsUsed: 0,
    plannedActions,
    battleState: {
      status: "ongoing",
      stageName,
      waveNumber: 1,
      totalWaves,
      turn: 1,
      maxTurns,
      consumeCardLimitPerAlly: consumeLimit,
      allies,
      enemies,
      logs: [
        {
          type: "flip",
          text: isEndless
            ? `♾️ ${stageName} 開始！（注意：エンドレス中に獲得したカードは持ち帰り不可）`
            : `⚔️ ${stageName} WAVE 1 開始！（制限ターン：${maxTurns}T）`
        }
      ]
    }
  };

  return appState.runState;
}
