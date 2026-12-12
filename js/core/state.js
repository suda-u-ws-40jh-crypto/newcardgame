// ==========================================
// state.js : グローバル状態・セーブデータ永続化・アップグレード全項目正規化
// ==========================================

import { generateRandomCardInstance } from "./card.js";

const STORAGE_KEY = "tcg_roguelike_rpg_save_v3";

export const EQUIP_SLOT_KEYS = ["weapon", "helmet", "necklace", "ring"];

export const EQUIP_SLOT_LABELS = {
  weapon: "武器",
  helmet: "兜・頭防具",
  necklace: "首飾り",
  ring: "指輪"
};

export const appState = {
  saveData: null,
  runState: null
};

export function createInitialSaveData() {
  const starterCards = [
    generateRandomCardInstance({ forceMinRarity: "N" }),
    generateRandomCardInstance({ forceMinRarity: "N" }),
    generateRandomCardInstance({ forceMinRarity: "R" }),
    generateRandomCardInstance({ forceMinRarity: "R" }),
    generateRandomCardInstance({ forceMinRarity: "SR" })
  ];

  const starterEquips = [
    {
      uid: "eq_init_weapon_1",
      equipId: "eq_iron_sword",
      slot: "weapon",
      name: "鋼鉄の戦剣",
      rarity: "N",
      element: "none",
      physAtk: 18,
      specAtk: 6,
      physDef: 0,
      specDef: 0,
      speed: 2,
      socketedCardUids: []
    },
    {
      uid: "eq_init_helm_1",
      equipId: "eq_leather_helm",
      slot: "helmet",
      name: "旅人の護り兜",
      rarity: "N",
      element: "none",
      physAtk: 0,
      specAtk: 0,
      physDef: 14,
      specDef: 12,
      speed: 1,
      socketedCardUids: []
    }
  ];

  return {
    gold: 400,
    unlockedAllyIds: ["ally_leon", "ally_aria"],
    partyAllyIds: ["ally_leon", "ally_aria"],
    clearedStageIds: [],
    ownedCards: starterCards,
    ownedEquipments: starterEquips,
    allyLoadouts: {
      ally_leon: {
        weapon: "eq_init_weapon_1",
        helmet: "eq_init_helm_1",
        necklace: null,
        ring: null,
        charCardUids: [],
        selectedSkills: ["sk_slash", "sk_heavy_blow", "sk_power_charge", "sk_aqua_guard"]
      },
      ally_aria: {
        weapon: null,
        helmet: null,
        necklace: null,
        ring: null,
        charCardUids: [],
        selectedSkills: ["sk_heal_light", "sk_wind_cheer", "sk_slash", "sk_aqua_guard"]
      }
    },
    upgrades: {
      consumeLimitLevel: 0,
      packCountLevel: 0,
      socketLevel: 0,
      luckLevel: 0
    },
    suspendedRun: null
  };
}

export function ensureSaveDataDefaults(data) {
  const base = createInitialSaveData();
  const merged = {
    ...base,
    ...(data || {})
  };

  merged.gold = Number(merged.gold ?? 400);
  if (!Array.isArray(merged.unlockedAllyIds) || merged.unlockedAllyIds.length === 0) {
    merged.unlockedAllyIds = [...base.unlockedAllyIds];
  }
  if (!Array.isArray(merged.partyAllyIds) || merged.partyAllyIds.length === 0) {
    merged.partyAllyIds = [merged.unlockedAllyIds[0]];
  }
  if (!Array.isArray(merged.clearedStageIds)) {
    merged.clearedStageIds = [];
  }
  if (!Array.isArray(merged.ownedCards)) {
    merged.ownedCards = [...base.ownedCards];
  }
  if (!Array.isArray(merged.ownedEquipments)) {
    merged.ownedEquipments = [...base.ownedEquipments];
  }
  if (!merged.allyLoadouts || typeof merged.allyLoadouts === "object") {
    merged.allyLoadouts = { ...base.allyLoadouts };
  }

  const rawUpg = merged.upgrades && typeof merged.upgrades === "object" ? merged.upgrades : {};
  merged.upgrades = {
    consumeLimitLevel: Math.max(0, Number(rawUpg.consumeLimitLevel || 0)),
    packCountLevel: Math.max(0, Number(rawUpg.packCountLevel || 0)),
    socketLevel: Math.max(0, Number(rawUpg.socketLevel || 0)),
    luckLevel: Math.max(0, Number(rawUpg.luckLevel || 0))
  };

  return merged;
}

export function loadSaveData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      appState.saveData = createInitialSaveData();
      persistSaveData();
      return appState.saveData;
    }
    const parsed = JSON.parse(raw);
    appState.saveData = ensureSaveDataDefaults(parsed);
    return appState.saveData;
  } catch {
    appState.saveData = createInitialSaveData();
    return appState.saveData;
  }
}

export function persistSaveData() {
  if (!appState.saveData) return;
  appState.saveData = ensureSaveDataDefaults(appState.saveData);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appState.saveData));
  } catch (e) {
    console.warn("Save failed:", e);
  }
}

export const saveSaveData = persistSaveData;

export function resetSaveData() {
  appState.saveData = createInitialSaveData();
  appState.runState = null;
  persistSaveData();
  return appState.saveData;
}

export function getCurrentTurnConsumeLimit() {
  const lv = Number(appState.saveData?.upgrades?.consumeLimitLevel || 0);
  return 2 + lv;
}

export function getCurrentPackDrawCount() {
  const lv = Number(appState.saveData?.upgrades?.packCountLevel || 0);
  return 3 + lv;
}

export function getMaxSocketsPerEquipment() {
  const lv = Number(appState.saveData?.upgrades?.socketLevel || 0);
  return 2 + lv;
}

export function getAllyEquippedItem(allyId, slotKey) {
  const { saveData } = appState;
  const eqUid = saveData?.allyLoadouts?.[allyId]?.[slotKey];
  if (!eqUid) return null;
  return (saveData.ownedEquipments || []).find(e => e.uid === eqUid) || null;
}

export function getAllEquippedCardUids() {
  const { saveData } = appState;
  const uids = [];
  if (!saveData) return uids;

  for (const loadout of Object.values(saveData.allyLoadouts || {})) {
    if (Array.isArray(loadout?.charCardUids)) {
      uids.push(...loadout.charCardUids);
    }
  }
  for (const eq of saveData.ownedEquipments || []) {
    if (Array.isArray(eq?.socketedCardUids)) {
      uids.push(...eq.socketedCardUids);
    }
  }
  return uids;
}

export function saveSuspendedBattleRun() {
  if (!appState.saveData || !appState.runState) return;
  appState.saveData.suspendedRun = {
    savedAt: Date.now(),
    runState: JSON.parse(JSON.stringify(appState.runState))
  };
  persistSaveData();
}
