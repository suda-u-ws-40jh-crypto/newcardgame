// ==========================================
// js/core/state.js : グローバル状態・初期パック5枚・急上昇ショップコスト・手札配布強化・カード破棄
// ==========================================

import { generateRandomCardInstance, ALLIES, resolveCard } from "./masters.js";

const STORAGE_KEY = "tcg_roguelike_rpg_save_v8";
const CURRENT_BALANCE_VERSION = 2;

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
    label: "1ターンバフ消費上限 +1",
    desc: "1人あたり毎ターン消費できるバフカードの上限が増えます（技カードは別枠で各キャラ1枚まで）。",
    baseCost: 800,
    growth: 2.8,
    mode: "exp"
  },
  handDrawLevel: {
    label: "毎ターンの手札配布枚数 +1（各キャラ）",
    desc: "戦闘中、毎ターン各キャラごとに倉庫から選ばれる使えるカード枚数が増えます（初期5枚）。",
    baseCost: 900,
    growth: 2.7,
    mode: "exp"
  },
  packCountLevel: {
    label: "パック開封枚数 +1",
    desc: "1パックから排出されるカード枚数が増えます（初期5枚）。",
    baseCost: 700,
    growth: 2.6,
    mode: "exp"
  },
  socketLevel: {
    label: "装備・キャラ専用枠 +1",
    desc: "各装備スロットとキャラ専用枠の上限が増えます。",
    baseCost: 1000,
    growth: 3.0,
    mode: "exp"
  },
  luckLevel: {
    label: "運気レベル +1（Lv10ごとに新レア解放）",
    desc: "10上がるたびに次のレアリティが解放（初回5%）され、低レアが消えていきます。",
    baseCost: 300,
    growth: 1.15,
    mode: "luck"
  }
};

export function getShopUpgradeCost(upgradeKey) {
  const cfg = SHOP_UPGRADE_CONFIG[upgradeKey] || { baseCost: 800, growth: 2.5, mode: "exp" };
  const lv = Math.max(0, Number(appState.saveData?.upgrades?.[upgradeKey] || 0));
  if (cfg.mode === "luck") {
    return Math.round(cfg.baseCost * Math.pow(cfg.growth, lv) + lv * lv * 80);
  }
  return Math.round(cfg.baseCost * Math.pow(cfg.growth, lv));
}

export const appState = { saveData: null, runState: null };

// 旧セーブデータの装備専用/キャラ専用カードの倍率を新バランス（消費カードの約1/4基準）へ1度だけ変換
function scaleLegacyEquipMult(val) {
  if (typeof val !== "number" || !Number.isFinite(val)) return val;
  if (val > 1) {
    const next = 1 + (val - 1) * 0.3125;
    return Math.abs(next) < 100 ? Number(next.toFixed(2)) : Math.round(next);
  }
  if (val <= -1) {
    const next = -(1 + (Math.abs(val) - 1) * 0.3125);
    return Math.abs(next) < 100 ? Number(next.toFixed(2)) : Math.round(next);
  }
  return val;
}

export function createInitialSaveData() {
  const starterCards = [
    generateRandomCardInstance({
      forceCardType: "equip", forceRarity: "N", forcePlusStat: "physAtk", forcePlusType: "pos_mult",
      forceMinusObj: { stat: "specDef", type: "percent", value: -10 }
    }),
    generateRandomCardInstance({
      forceCardType: "char_exclusive", forceRarity: "R", element: "fire", forcePlusStat: "physAtk",
      forceName: "紅蓮神の加護紋"
    }),
    generateRandomCardInstance({
      forceCardType: "char_exclusive", forceRarity: "R", element: "water", forcePlusStat: "specAtk",
      forceName: "蒼海神の加護紋"
    }),
    generateRandomCardInstance({
      forceCardType: "battle", forceRarity: "R", forcePlusStat: "physAtk", forcePlusType: "neg_large",
      forceMinusObj: { stat: "specDef", type: "percent", value: -22 }
    }),
    generateRandomCardInstance({
      forceCardType: "battle", forceRarity: "R", forcePlusStat: "speed", forcePlusType: "pos_mult",
      forceMinusObj: { stat: "physAtk", type: "mult", value: -3.8 }
    }),
    generateRandomCardInstance({
      forceCardType: "battle", forceRarity: "N", forcePlusStat: "physDef", forcePlusType: "pos_mult",
      forceMinusObj: { stat: "specAtk", type: "mult", value: -0.30 }
    }),
    generateRandomCardInstance({
      forceCardType: "skill_attack", forceRarity: "R", element: "fire", forceSkillCategory: "physical",
      forceTargetType: "single_enemy", forceName: "紅蓮烈火斬"
    }),
    generateRandomCardInstance({
      forceCardType: "skill_attack", forceRarity: "R", element: "water", forceSkillCategory: "special",
      forceTargetType: "all_enemies", forceName: "蒼氷砕波"
    }),
    generateRandomCardInstance({
      forceCardType: "skill_attack", forceRarity: "N", element: "wind", forceSkillCategory: "physical",
      forceTargetType: "single_enemy", forceName: "疾風突き"
    }),
    generateRandomCardInstance({
      forceCardType: "skill_attack", forceRarity: "R", element: "dark", forceSkillCategory: "special",
      forceTargetType: "single_enemy", forceName: "影喰いの波動"
    }),
    generateRandomCardInstance({
      forceCardType: "skill_heal", forceRarity: "R", element: "light", forceTargetType: "ally",
      forceName: "聖光の癒し"
    }),
    generateRandomCardInstance({
      forceCardType: "skill_heal", forceRarity: "N", element: "wind", forceTargetType: "all_allies",
      forceName: "翠風の大癒し"
    })
  ];

  const starterEquips = [
    {
      uid: "eq_init_weapon_1", equipId: "eq_iron_sword", slot: "weapon", name: "鋼鉄の戦剣",
      rarity: "N", element: "none", maxHp: 30, physAtk: 24, specAtk: 8, physDef: 0, specDef: 0, speed: 2,
      socketedCardUids: []
    },
    {
      uid: "eq_init_helm_1", equipId: "eq_leather_helm", slot: "helmet", name: "旅人の護り兜",
      rarity: "N", element: "none", maxHp: 60, physAtk: 0, specAtk: 0, physDef: 16, specDef: 14, speed: 1,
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
      charCardUids: []
    };
  }

  return {
    balanceVersion: CURRENT_BALANCE_VERSION,
    gold: 800,
    unlockedAllyIds: [...defaultUnlocked],
    partyAllyIds: defaultUnlocked.slice(0, 3),
    clearedStageIds: [],
    endlessMaxMajorWave: 1,
    endlessMaxMinorWave: 1,
    ownedCards: starterCards,
    ownedEquipments: starterEquips,
    allyLoadouts: initialLoadouts,
    upgrades: {
      consumeLimitLevel: 0,
      handDrawLevel: 0,
      packCountLevel: 0,
      socketLevel: 0,
      luckLevel: 0
    },
    suspendedRun: null
  };
}

export function ensureSaveDataDefaults(data) {
  const needsBalanceMigration = Boolean(data) && Number(data.balanceVersion || 0) < CURRENT_BALANCE_VERSION;
  const base = createInitialSaveData();
  const merged = { ...base, ...(data || {}) };

  merged.balanceVersion = CURRENT_BALANCE_VERSION;
  merged.gold = Number(merged.gold ?? 800);
  merged.endlessMaxMajorWave = Math.max(1, Number(merged.endlessMaxMajorWave || 1));
  merged.endlessMaxMinorWave = Math.max(1, Number(merged.endlessMaxMinorWave || 1));

  const validAllyIds = new Set(ALLIES.map(a => a.id));
  const cleanedUnlocked = (Array.isArray(merged.unlockedAllyIds) ? merged.unlockedAllyIds : [])
    .filter(id => validAllyIds.has(id));
  for (const defId of base.unlockedAllyIds) {
    if (!cleanedUnlocked.includes(defId)) cleanedUnlocked.push(defId);
  }
  merged.unlockedAllyIds = cleanedUnlocked;

  let cleanedParty = (Array.isArray(merged.partyAllyIds) ? merged.partyAllyIds : [])
    .filter(id => validAllyIds.has(id));
  if (cleanedParty.length === 0) cleanedParty = base.unlockedAllyIds.slice(0, 3);
  merged.partyAllyIds = cleanedParty.slice(0, 3);

  if (!Array.isArray(merged.clearedStageIds)) merged.clearedStageIds = [];

  if (!Array.isArray(merged.ownedCards)) {
    merged.ownedCards = [...base.ownedCards];
  } else {
    merged.ownedCards = merged.ownedCards.map(c => {
      const m = String(c.name || "").match(/\+(\d+)$/);
      const fusionCount = c.fusionCount !== undefined ? Number(c.fusionCount) : m ? Number(m[1]) : 0;
      const cleaned = { ...c, fusionCount };
      delete cleaned.specialEffect;

      if (needsBalanceMigration && (cleaned.cardType === "equip" || cleaned.cardType === "char_exclusive")) {
        if (cleaned.plus && typeof cleaned.plus === "object") {
          const scaledPlus = { ...cleaned.plus };
          for (const [stat, val] of Object.entries(scaledPlus)) {
            scaledPlus[stat] = scaleLegacyEquipMult(val);
          }
          cleaned.plus = scaledPlus;
        }
        if (
          cleaned.cardType === "equip" &&
          cleaned.minus &&
          cleaned.minus.type === "mult" &&
          typeof cleaned.minus.value === "number" &&
          cleaned.minus.value <= -1
        ) {
          cleaned.minus = { ...cleaned.minus, value: scaleLegacyEquipMult(cleaned.minus.value) };
        }
      }

      return resolveCard(cleaned);
    });
  }

  if (!Array.isArray(merged.ownedEquipments)) merged.ownedEquipments = [...base.ownedEquipments];

  const savedLoadouts = merged.allyLoadouts && typeof merged.allyLoadouts === "object" ? merged.allyLoadouts : {};
  const normalizedLoadouts = { ...base.allyLoadouts };
  for (const [allyId, ld] of Object.entries(savedLoadouts)) {
    if (!ld || typeof ld !== "object" || !validAllyIds.has(allyId)) continue;
    normalizedLoadouts[allyId] = {
      weapon: ld.weapon ?? null,
      helmet: ld.helmet ?? null,
      necklace: ld.necklace ?? null,
      ring: ld.ring ?? null,
      charCardUids: Array.isArray(ld.charCardUids) ? ld.charCardUids : []
    };
  }
  merged.allyLoadouts = normalizedLoadouts;

  const rawUpg = merged.upgrades && typeof merged.upgrades === "object" ? merged.upgrades : {};
  merged.upgrades = {
    consumeLimitLevel: Math.max(0, Number(rawUpg.consumeLimitLevel || 0)),
    handDrawLevel: Math.max(0, Number(rawUpg.handDrawLevel || 0)),
    packCountLevel: Math.max(0, Number(rawUpg.packCountLevel || 0)),
    socketLevel: Math.max(0, Number(rawUpg.socketLevel || 0)),
    luckLevel: Math.max(0, Number(rawUpg.luckLevel || 0))
  };

  return merged;
}

export function loadSaveData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("tcg_roguelike_rpg_save_v7");
    if (!raw) {
      appState.saveData = createInitialSaveData();
      persistSaveData();
      return appState.saveData;
    }
    appState.saveData = ensureSaveDataDefaults(JSON.parse(raw));
    persistSaveData();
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

export function updateEndlessMaxWave(majorWave, minorWave) {
  const { saveData } = appState;
  if (!saveData) return;
  const curMaj = Number(saveData.endlessMaxMajorWave || 1);
  const curMin = Number(saveData.endlessMaxMinorWave || 1);
  if (majorWave > curMaj || (majorWave === curMaj && minorWave > curMin)) {
    saveData.endlessMaxMajorWave = majorWave;
    saveData.endlessMaxMinorWave = minorWave;
    persistSaveData();
  }
}

export function getCurrentTurnConsumeLimit() {
  return 3 + Number(appState.saveData?.upgrades?.consumeLimitLevel || 0);
}

// 毎ターン各キャラに選ばれる使用可能カード枚数（初期5枚）
export function getCurrentTurnHandDrawCount() {
  return 5 + Math.max(0, Number(appState.saveData?.upgrades?.handDrawLevel || 0));
}

// 初期パック排出枚数：5枚
export function getCurrentPackDrawCount() {
  return 5 + Number(appState.saveData?.upgrades?.packCountLevel || 0);
}

export function getMaxSocketsPerEquipment() {
  return 2 + Number(appState.saveData?.upgrades?.socketLevel || 0);
}

export function getAllyEquippedItem(allyId, slotKey) {
  const eqUid = appState.saveData?.allyLoadouts?.[allyId]?.[slotKey];
  if (!eqUid) return null;
  return (appState.saveData?.ownedEquipments || []).find(e => e.uid === eqUid) || null;
}

export function getAllEquippedCardUids() {
  const { saveData } = appState;
  const uids = [];
  if (!saveData) return uids;
  for (const loadout of Object.values(saveData.allyLoadouts || {})) {
    if (Array.isArray(loadout?.charCardUids)) uids.push(...loadout.charCardUids);
  }
  for (const eq of saveData.ownedEquipments || []) {
    if (Array.isArray(eq?.socketedCardUids)) uids.push(...eq.socketedCardUids);
  }
  return uids;
}

// カード倉庫からカードを破棄する（装備中のカードは保護）
export function discardCardsByUids(cardUids = []) {
  const { saveData, runState } = appState;
  if (!saveData) {
    return { ok: false, removedCount: 0, skippedEquippedCount: 0, reason: "セーブデータがありません。" };
  }

  const targetSet = new Set((Array.isArray(cardUids) ? cardUids : []).filter(Boolean));
  if (targetSet.size === 0) {
    return { ok: false, removedCount: 0, skippedEquippedCount: 0, reason: "捨てるカードが選択されていません。" };
  }

  const equippedSet = new Set(getAllEquippedCardUids());
  const removableSet = new Set();
  let skippedEquippedCount = 0;

  for (const uid of targetSet) {
    if (equippedSet.has(uid)) {
      skippedEquippedCount += 1;
    } else {
      removableSet.add(uid);
    }
  }

  if (removableSet.size === 0) {
    return {
      ok: false,
      removedCount: 0,
      skippedEquippedCount,
      reason: "装備中のカードは捨てられません。先に装備を解除してください。"
    };
  }

  const beforeLen = (saveData.ownedCards || []).length;
  saveData.ownedCards = (saveData.ownedCards || []).filter(c => !removableSet.has(c.uid));
  const removedCount = beforeLen - saveData.ownedCards.length;

  // 進行中ラン・中断データに破棄済みUIDが残っていたら整理
  const cleanRunStateRefs = rs => {
    if (!rs) return;
    if (rs.plannedBuffTargets) {
      for (const uid of removableSet) delete rs.plannedBuffTargets[uid];
    }
    if (rs.plannedActions) {
      for (const plan of Object.values(rs.plannedActions)) {
        if (plan?.skillCardUid && removableSet.has(plan.skillCardUid)) {
          plan.skillCardUid = null;
        }
      }
    }
    if (rs.battleState?.allyHandCardUids) {
      for (const allyId of Object.keys(rs.battleState.allyHandCardUids)) {
        if (Array.isArray(rs.battleState.allyHandCardUids[allyId])) {
          rs.battleState.allyHandCardUids[allyId] = rs.battleState.allyHandCardUids[allyId].filter(
            uid => !removableSet.has(uid)
          );
        }
      }
    }
    if (Array.isArray(rs.endlessDeckCardUids)) {
      rs.endlessDeckCardUids = rs.endlessDeckCardUids.filter(uid => !removableSet.has(uid));
    }
  };

  cleanRunStateRefs(runState);
  cleanRunStateRefs(saveData.suspendedRun?.runState);

  persistSaveData();
  return { ok: removedCount > 0, removedCount, skippedEquippedCount };
}

export function discardCardByUid(cardUid) {
  return discardCardsByUids(cardUid ? [cardUid] : []);
}

export function saveSuspendedBattleRun() {
  if (!appState.saveData || !appState.runState) return;
  appState.saveData.suspendedRun = {
    savedAt: Date.now(),
    runState: JSON.parse(JSON.stringify(appState.runState))
  };
  persistSaveData();
}