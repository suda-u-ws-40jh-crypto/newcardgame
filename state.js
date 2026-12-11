// ==========================================
// state.js : グローバル状態管理・セーブ＆中断保存・4部位装備＆カード枠ヘルパー
// ==========================================

export const SAVE_STORAGE_KEY = "neg_rpg_save_v1";
export const HAND_PAGE_SIZE = 8;
export const WAREHOUSE_PAGE_SIZE = 12;

export const EQUIP_SLOT_KEYS = ["weapon", "helmet", "necklace", "ring"];
export const EQUIP_SLOT_LABELS = {
  weapon: "武器",
  helmet: "ヘルメット",
  necklace: "ネックレス",
  ring: "指輪"
};

/**
 * アプリケーション全体の共有状態
 */
export const appState = {
  saveData: null,
  runState: null,
  fallbackShopState: null
};

/**
 * 検索フィルターの初期状態を生成
 */
export function createDefaultCardFilter() {
  return {
    keyword: "",
    rarity: "all",
    element: "all",
    category: "all",
    plusType: "all",
    minusType: "all"
  };
}

/**
 * 永久アップグレード（上限解放・運気）の初期状態を生成
 */
export function createDefaultUpgrades() {
  return {
    luckLevel: 0,        // 0〜10（Lv.1でUR、Lv.3でLR、Lv.5でMYTHIC解禁）
    packDrawBonus: 0,    // パック排出枚数ボーナス（基礎6枚 + ボーナス）
    equipSocketBonus: 0, // 装備カード枠ボーナス（基礎2枠 + ボーナス）
    turnConsumeLimit: 3  // 1ターン1キャラ消費上限（3 → … → Infinity）
  };
}

/**
 * 新規セーブデータの初期構造を生成
 */
export function createInitialSaveData() {
  return {
    gold: 300,
    ownedCards: [],
    ownedEquipments: [],
    unlockedAllyIds: [],
    partyAllyIds: [],
    allyLoadouts: {},
    clearedStageIds: [],
    upgrades: createDefaultUpgrades(),
    suspendedRun: null
  };
}

// ==========================================
// 上限・現在値の取得ヘルパー
// ==========================================

/**
 * 1装備あたりのカード挿入スロット上限（基礎2枠 + ショップ解放分）
 */
export function getMaxSocketsPerEquipment() {
  const bonus = appState.saveData?.upgrades?.equipSocketBonus || 0;
  return 2 + bonus;
}

/**
 * パック1回あたりの排出枚数（基礎6枚 + ショップ解放分）
 */
export function getCurrentPackDrawCount() {
  const bonus = appState.saveData?.upgrades?.packDrawBonus || 0;
  return 6 + bonus;
}

/**
 * 1ターンに1キャラが使用できる手札カード上限（初期3枚 → 解放で Infinity）
 */
export function getCurrentTurnConsumeLimit() {
  const limit = appState.saveData?.upgrades?.turnConsumeLimit;
  if (limit === Infinity || limit === "INFINITY" || limit === null) {
    return limit === null ? 3 : Infinity;
  }
  return typeof limit === "number" && limit > 0 ? limit : 3;
}

// ==========================================
// セーブデータ永続化 ＆ 中断セーブ管理
// ==========================================

/**
 * JSON.stringify で Infinity が null になるのを防ぐ変換ヘルパー
 */
function serializeWithInfinity(obj) {
  return JSON.stringify(obj, (_key, val) =>
    val === Infinity ? "__INFINITY__" : val
  );
}

function deserializeWithInfinity(jsonStr) {
  return JSON.parse(jsonStr, (_key, val) =>
    val === "__INFINITY__" ? Infinity : val
  );
}

/**
 * localStorage からセーブデータを読み込み
 */
export function loadSaveData() {
  try {
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) {
      appState.saveData = createInitialSaveData();
      return appState.saveData;
    }
    const parsed = deserializeWithInfinity(raw);
    appState.saveData = {
      ...createInitialSaveData(),
      ...parsed,
      upgrades: {
        ...createDefaultUpgrades(),
        ...(parsed.upgrades || {})
      }
    };
    return appState.saveData;
  } catch (err) {
    console.error("セーブデータ読み込みエラー:", err);
    appState.saveData = createInitialSaveData();
    return appState.saveData;
  }
}

/**
 * 現在の saveData を localStorage に保存
 */
export function persistSaveData() {
  if (!appState.saveData) return;
  try {
    localStorage.setItem(
      SAVE_STORAGE_KEY,
      serializeWithInfinity(appState.saveData)
    );
  } catch (err) {
    console.error("セーブデータ保存エラー:", err);
  }
}

/**
 * セーブデータを完全初期化
 */
export function resetSaveData() {
  localStorage.removeItem(SAVE_STORAGE_KEY);
  appState.saveData = createInitialSaveData();
  appState.runState = null;
  appState.fallbackShopState = null;
  persistSaveData();
  return appState.saveData;
}

/**
 * 戦闘中の runState を中断セーブとして保存
 */
export function saveSuspendedBattleRun() {
  const { saveData, runState } = appState;
  if (!saveData || !runState || !runState.battleState) return false;

  saveData.suspendedRun = {
    savedAt: Date.now(),
    runState: deserializeWithInfinity(serializeWithInfinity(runState))
  };
  persistSaveData();
  return true;
}

/**
 * 中断セーブデータを削除
 */
export function clearSuspendedBattleRun() {
  if (!appState.saveData) return;
  appState.saveData.suspendedRun = null;
  persistSaveData();
}

// ==========================================
// 4部位装備・ソケット・消費手札ヘルパー
// ==========================================

/**
 * 指定キャラの指定部位（weapon / helmet / necklace / ring）に装備中の装備インスタンスを取得
 */
export function getAllyEquippedItem(allyId, slotKey) {
  const { saveData } = appState;
  if (!saveData || !saveData.allyLoadouts?.[allyId]) return null;
  const eqUid = saveData.allyLoadouts[allyId][slotKey];
  if (!eqUid) return null;
  return (saveData.ownedEquipments || []).find(e => e.uid === eqUid) || null;
}

/**
 * 全キャラクターが現在4部位に装備している全装備の uid 一覧を取得
 */
export function getAllEquippedEquipmentUids() {
  const { saveData } = appState;
  if (!saveData || !saveData.allyLoadouts) return [];

  const uidSet = new Set();
  for (const loadout of Object.values(saveData.allyLoadouts)) {
    if (!loadout) continue;
    for (const slotKey of EQUIP_SLOT_KEYS) {
      if (loadout[slotKey]) {
        uidSet.add(loadout[slotKey]);
      }
    }
  }
  return Array.from(uidSet);
}

/**
 * 全装備ソケット＋全キャラ専用スロットにセット済みの全カード uid 一覧を取得
 */
export function getAllEquippedCardUids() {
  const { saveData } = appState;
  if (!saveData) return [];

  const uidSet = new Set();

  for (const eq of saveData.ownedEquipments || []) {
    for (const cUid of eq.socketedCardUids || []) {
      uidSet.add(cUid);
    }
  }

  for (const loadout of Object.values(saveData.allyLoadouts || {})) {
    for (const cUid of loadout?.charCardUids || []) {
      uidSet.add(cUid);
    }
  }

  return Array.from(uidSet);
}

/**
 * 戦闘中に手札カードをキャラクターの4部位装備スロットへ直接挿入する
 */
export function insertCardIntoEquipmentInBattle(allyId, slotKey, cardUid) {
  const { saveData, runState } = appState;
  if (!saveData) {
    return { ok: false, reason: "セーブデータが読み込まれていません。" };
  }

  const eqInst = getAllyEquippedItem(allyId, slotKey);
  if (!eqInst) {
    return {
      ok: false,
      reason: `${EQUIP_SLOT_LABELS[slotKey] || "指定部位"}に装備がセットされていません。`
    };
  }

  if (!Array.isArray(eqInst.socketedCardUids)) {
    eqInst.socketedCardUids = [];
  }

  const maxSockets = getMaxSocketsPerEquipment();
  if (eqInst.socketedCardUids.length >= maxSockets) {
    return {
      ok: false,
      reason: `この装備のカード挿入枠（上限 ${maxSockets} 枠）が満杯です。`
    };
  }

  const alreadyEquipped = getAllEquippedCardUids();
  if (alreadyEquipped.includes(cardUid)) {
    return {
      ok: false,
      reason: "このカードはすでに他の装備またはキャラ枠にセットされています。"
    };
  }

  eqInst.socketedCardUids.push(cardUid);

  // 1ターン消費予定に入っていた場合は二重適用を防ぐため解除
  if (runState?.plannedActions) {
    for (const plan of Object.values(runState.plannedActions)) {
      if (Array.isArray(plan.tempCardUids)) {
        plan.tempCardUids = plan.tempCardUids.filter(uid => uid !== cardUid);
      }
    }
  }

  persistSaveData();
  return { ok: true };
}

/**
 * 今ターン消費予定のカード uid → 適用先 allyId のマップを取得
 */
export function getPlannedConsumeMap() {
  const map = new Map();
  const plannedActions = appState.runState?.plannedActions;
  if (!plannedActions) return map;

  for (const [allyId, plan] of Object.entries(plannedActions)) {
    for (const cUid of plan?.tempCardUids || []) {
      map.set(cUid, allyId);
    }
  }
  return map;
}

/**
 * 指定味方が今ターン消費予定にしているカードインスタンス一覧を取得
 */
export function getAllyPlannedTempCards(allyId) {
  const { saveData, runState } = appState;
  if (!saveData || !runState?.plannedActions?.[allyId]) return [];

  const uids = runState.plannedActions[allyId].tempCardUids || [];
  return uids
    .map(uid => saveData.ownedCards.find(c => c.uid === uid))
    .filter(Boolean);
}

/**
 * キャラクター名の短縮表記（タイムライン・手札タグ用）
 */
export function getShortAllyName(fullName) {
  if (!fullName) return "";
  return fullName.split("・")[0];
}
