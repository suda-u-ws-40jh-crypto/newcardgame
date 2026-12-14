// ==========================================
// js/core/state.js : グローバル状態・セーブデータ永続化・アップグレード高価格化・エンドレス持ち帰り4枚定数
// ==========================================

import { generateRandomCardInstance, ALLIES } from "./masters.js";

const STORAGE_KEY = "tcg_roguelike_rpg_save_v5";

export const EQUIP_SLOT_KEYS = ["weapon", "helmet", "necklace", "ring"];

export const EQUIP_SLOT_LABELS = {
  weapon: "武器",
  helmet: "兜・頭防具",
  necklace: "首飾り",
  ring: "指輪"
};

export const ENDLESS_CARRYOVER_CARD_LIMIT = 4;

export const SHOP_UPGRADE_CONFIG = {
  consumeLimitLevel: {
    label: "1ターンカード消費上限 +1",
    baseCost: 650,
    stepCost: 550
  },
  packCountLevel: {
    label: "パック開封枚数 +1",
    baseCost: 550,
    stepCost: 480
  },
  socketLevel: {
    label: "装備・キャラ専用枠 +1",
    baseCost: 850,
    stepCost: 750
  },
  luckLevel: {
    label: "運気レベル +1（高レア率UP）",
    baseCost: 500,
    stepCost: 420
  }
};

export function getShopUpgradeCost(upgradeKey) {
  const cfg = SHOP_UPGRADE_CONFIG[upgradeKey] || { baseCost: 600, stepCost: 500 };
  const lv = Number(appState.saveData?.upgrades?.[upgradeKey] || 0);
  return cfg.baseCost + lv * cfg.stepCost;
}

export const appState = {
  saveData: null,
  runState: null
};

export function createInitialSaveData() {
  const starterCards = [
    generateRandomCardInstance({
      forceCardType: "equip",
      forceMinRarity: "N",
      forcePlusStat: "physAtk",
      forcePlusType: "pos_mult",
      forceMinusObj: { stat: "specDef", type: "percent", value: -22 }
    }),
    generateRandomCardInstance({
      forceCardType: "equip",
      forceMinRarity: "R",
      forcePlusStat: "specAtk",
      forcePlusType: "pos_mult",
      forceMinusObj: { stat: "physDef", type: "percent", value: -17 }
    }),
    generateRandomCardInstance({
      forceCardType: "battle",
      forceMinRarity: "R",
      forcePlusStat: "physAtk",
      forcePlusType: "neg_large",
      forceMinusObj: { stat: "specDef", type: "percent", value: -28 }
    }),
    generateRandomCardInstance({
      forceCardType: "battle",
      forceMinRarity: "R",
      forcePlusStat: "speed",
      forcePlusType: "pos_mult",
      forceMinusObj: { stat: "physAtk", type: "mult", value: -1.25 }
    }),
    generateRandomCardInstance({
      forceCardType: "battle",
      forceMinRarity: "N",
      forcePlusStat: "physDef",
      forcePlusType: "pos_mult",
      forceMinusObj: { stat: "specAtk", type: "mult", value: -0.60 }
    }),
    generateRandomCardInstance({
      forceCardType: "battle",
      forceMinRarity: "N",
      forcePlusStat: "specDef",
      forcePlusType: "pos_mult",
      forceMinusObj: { stat: "specAtk", type: "mult", value: -0.60 }
    })
  ];

  const starterEquips = [
    {
      uid: "eq_init_weapon_1",
      equipId: "eq_iron_sword",
      slot: "weapon",
      name: "鋼鉄の戦剣",
      rarity: "N",
      element: "none",
      maxHp: 30,
      physAtk: 24,
      specAtk: 8,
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
      maxHp: 60,
      physAtk: 0,
      specAtk: 0,
      physDef: 16,
      specDef: 14,
      speed: 1,
      socketedCardUids: []
    }
  ];

  const defaultUnlocked = ALLIES.filter(a => a.unlockedByDefault).map(a => a.id);
  const initialLoadouts = {};
  for (const ally of ALLIES) {
    initialLoadouts[ally.id] = {
      weapon: ally.id === "ally_leon" ? "eq_init_weapon_1" : null,
      helmet: ally.id === "ally_leon" ? "eq_init_helm_1" : null,
      necklace: null,
      ring: null,
      charCardUids: [],
      selectedSkills: [...(ally.defaultSkills || ["sk_slash"])]
    };
  }

  return {
    gold: 400,
    unlockedAllyIds: [...defaultUnlocked],
    partyAllyIds: defaultUnlocked.slice(0, 3),
    clearedStageIds: [],
    ownedCards: starterCards,
    ownedEquipments: starterEquips,
    allyLoadouts: initialLoadouts,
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

  const validAllyIds = new Set(ALLIES.map(a => a.id));

  const rawUnlocked = Array.isArray(merged.unlockedAllyIds) ? merged.unlockedAllyIds : [];
  const cleanedUnlocked = rawUnlocked.filter(id => validAllyIds.has(id));
  for (const defId of base.unlockedAllyIds) {
    if (!cleanedUnlocked.includes(defId)) {
      cleanedUnlocked.push(defId);
    }
  }
  merged.unlockedAllyIds = cleanedUnlocked;

  const rawParty = Array.isArray(merged.partyAllyIds) ? merged.partyAllyIds : [];
  let cleanedParty = rawParty.filter(id => validAllyIds.has(id));
  if (cleanedParty.length === 0) {
    cleanedParty = base.unlockedAllyIds.slice(0, 3);
  }
  merged.partyAllyIds = cleanedParty.slice(0, 3);

  if (!Array.isArray(merged.clearedStageIds)) {
    merged.clearedStageIds = [];
  }
  if (!Array.isArray(merged.ownedCards)) {
    merged.ownedCards = [...base.ownedCards];
  } else {
    merged.ownedCards = merged.ownedCards.map(c => ({
      ...c,
      cardType: c.cardType === "equip" ? "equip" : "battle"
    }));
  }

  if (!Array.isArray(merged.ownedEquipments)) {
    merged.ownedEquipments = [...base.ownedEquipments];
  }

  const savedLoadouts =
    merged.allyLoadouts && typeof merged.allyLoadouts === "object" ? merged.allyLoadouts : {};
  const normalizedLoadouts = { ...base.allyLoadouts };

  for (const [allyId, ld] of Object.entries(savedLoadouts)) {
    if (!ld || typeof ld !== "object" || !validAllyIds.has(allyId)) continue;
    normalizedLoadouts[allyId] = {
      weapon: ld.weapon ?? null,
      helmet: ld.helmet ?? null,
      necklace: ld.necklace ?? null,
      ring: ld.ring ?? null,
      charCardUids: Array.isArray(ld.charCardUids) ? ld.charCardUids : [],
      selectedSkills: Array.isArray(ld.selectedSkills)
        ? ld.selectedSkills
        : normalizedLoadouts[allyId]?.selectedSkills || ["sk_slash"]
    };
  }
  merged.allyLoadouts = normalizedLoadouts;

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
