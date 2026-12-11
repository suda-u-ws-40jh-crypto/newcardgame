// ==========================================
// state.js : セーブデータ・ラン状態・中断復帰・4部位装備・上限解放管理
// ==========================================

const SAVE_KEY = "negative_x_negative_save_v2";

export const HAND_PAGE_SIZE = 8;
export const WAREHOUSE_PAGE_SIZE = 18;

export const EQUIP_SLOT_KEYS = ["weapon", "helmet", "necklace", "ring"];
export const EQUIP_SLOT_LABELS = {
  weapon: "武器",
  helmet: "ヘルメット",
  necklace: "ネックレス",
  ring: "指輪"
};

/**
 * 初期アップグレード状態（中間ショップで購入・強化）
 */
export function createDefaultUpgrades() {
  return {
    luckLevel: 0,           // 0〜10（Lv1でUR、Lv3でLR、Lv5でMYTHIC排出解禁）
    packDrawBonus: 0,       // パック排出枚数 +N枚（基本6枚 + N枚）
    equipSocketBonus: 0,    // 装備1つあたりのカード挿入枠 +N枠（基本2枠 + N枠）
    turnConsumeLimit: 3     // 1ターン1キャラの手札消費上限（3 → 4 → 5 → 6 → 8 → 10 → Infinity）
  };
}

/**
 * 初期検索フィルター状態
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

export const appState = {
  saveData: null,
  runState: null,
  warehousePage: 0,
  warehouseFilter: createDefaultCardFilter()
};

/**
 * 現在の1装備あたりの最大カード挿入スロット数を取得
 */
export function getMaxSocketsPerEquipment() {
  const bonus = appState.saveData?.upgrades?.equipSocketBonus || 0;
  return 2 + bonus;
}

/**
 * 現在のパック排出枚数を取得
 */
export function getCurrentPackDrawCount() {
  const bonus = appState.saveData?.upgrades?.packDrawBonus || 0;
  return 6 + bonus;
}

/**
 * 現在の1ターン1キャラあたりの消費枚数上限を取得（null保存時はInfinity復元）
 */
export function getCurrentTurnConsumeLimit() {
  const val = appState.saveData?.upgrades?.turnConsumeLimit;
  if (val === null || val === "Infinity" || val === Infinity) return Infinity;
  return typeof val === "number" && val >= 3 ? val : 3;
}

/**
 * セーブデータの読み込み・初期化
 */
export function loadSaveData(createInitialSaveFn) {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (!parsed.upgrades) parsed.upgrades = createDefaultUpgrades();
      // JSON.stringify(Infinity) は null になるため復元
      if (parsed.upgrades.turnConsumeLimit === null) {
        parsed.upgrades.turnConsumeLimit = Infinity;
      }
      if (!parsed.ownedEquipments) parsed.ownedEquipments = [];
      if (!parsed.allyLoadouts) parsed.allyLoadouts = {};
      appState.saveData = parsed;
      return parsed;
    }
  } catch (err) {
    console.warn("セーブ読み込みエラー:", err);
  }
  const initial = createInitialSaveFn();
  appState.saveData = initial;
  persistSaveData();
  return initial;
}

/**
 * セーブデータの永続化（Infinityを安全にシリアライズ）
 */
export function persistSaveData() {
  if (!appState.saveData) return;
  try {
    const serialized = JSON.stringify(appState.saveData, (key, value) => {
      if (value === Infinity) return "Infinity";
      return value;
    });
    localStorage.setItem(SAVE_KEY, serialized);
  } catch (err) {
    console.error("セーブ保存エラー:", err);
  }
}

/**
 * 現在の戦闘ラン（runState）を中断セーブとして保存し、拠点へ戻れるようにする
 */
export function saveSuspendedBattleRun() {
  if (!appState.saveData || !appState.runState) return false;
  const snapshot = JSON.parse(
    JSON.stringify(appState.runState, (key, value) => {
      if (value === Infinity) return "Infinity";
      return value;
    })
  );
  snapshot.suspendedAt = Date.now();
  appState.saveData.suspendedRun = snapshot;
  persistSaveData();
  return true;
}

/**
 * 中断中の戦闘データが存在するか
 */
export function hasSuspendedBattleRun() {
  return Boolean(appState.saveData?.suspendedRun?.battleState);
}

/**
 * 中断中の戦闘データを復元する
 */
export function resumeSuspendedBattleRun() {
  const suspended = appState.saveData?.suspendedRun;
  if (!suspended) return null;

  const restored = JSON.parse(JSON.stringify(suspended), (key, value) => {
    if (value === "Infinity") return Infinity;
    return value;
  });

  if (restored.battleState) {
    restored.battleState.consumeCardLimitPerAlly = getCurrentTurnConsumeLimit();
  }
  appState.runState = restored;
  return restored;
}

/**
 * 中断セーブを破棄（ステージクリア・敗北時）
 */
export function clearSuspendedBattleRun() {
  if (!appState.saveData) return;
  delete appState.saveData.suspendedRun;
  persistSaveData();
}

/**
 * 4部位（武器・ヘルメット・ネックレス・指輪）＋キャラ枠に装備中の全カードUIDを取得
 */
export function getAllEquippedCardUids() {
  const { saveData } = appState;
  if (!saveData) return [];

  const uids = new Set();

  // 所持装備アイテムに挿入されているカード
  for (const eq of saveData.ownedEquipments || []) {
    for (const cUid of eq.socketedCardUids || []) {
      uids.add(cUid);
    }
  }

  // キャラクター固有のキャラ専用カードスロット
  for (const loadout of Object.values(saveData.allyLoadouts || {})) {
    for (const cUid of loadout.charCardUids || []) {
      uids.add(cUid);
    }
  }

  return Array.from(uids);
}

/**
 * キャラクターの特定装備スロット（weapon/helmet/necklace/ring）に装着中の装備インスタンスを取得
 */
export function getAllyEquippedItem(allyId, slotKey) {
  const { saveData } = appState;
  if (!saveData) return null;
  const eqUid = saveData.allyLoadouts?.[allyId]?.[slotKey];
  if (!eqUid) return null;
  return (saveData.ownedEquipments || []).find(eq => eq.uid === eqUid) || null;
}

/**
 * 戦闘中に手札からキャラクターの装備スロット（武器・ヘルメット・ネックレス・指輪）へカードを挿入する
 */
export function insertCardIntoEquipmentInBattle(allyId, slotKey, cardUid) {
  const { saveData, runState } = appState;
  if (!saveData || !runState) return { ok: false, reason: "データ未初期化" };

  const eqInst = getAllyEquippedItem(allyId, slotKey);
  if (!eqInst) {
    return {
      ok: false,
      reason: `${EQUIP_SLOT_LABELS[slotKey]}を装備していません`
    };
  }

  const maxSockets = getMaxSocketsPerEquipment();
  if (!Array.isArray(eqInst.socketedCardUids)) {
    eqInst.socketedCardUids = [];
  }
  if (eqInst.socketedCardUids.length >= maxSockets) {
    return {
      ok: false,
      reason: `${EQUIP_SLOT_LABELS[slotKey]}のカード枠が上限（${maxSockets}枚）です`
    };
  }

  const equippedUids = getAllEquippedCardUids();
  if (equippedUids.includes(cardUid)) {
    return { ok: false, reason: "すでに他の装備に装着されています" };
  }

  // 消費予定リストに入っていたら解除
  for (const plan of Object.values(runState.plannedActions || {})) {
    if (Array.isArray(plan.tempCardUids)) {
      plan.tempCardUids = plan.tempCardUids.filter(id => id !== cardUid);
    }
  }

  eqInst.socketedCardUids.push(cardUid);
  persistSaveData();
  return { ok: true };
}

/**
 * 誰がどの手札カードを今ターン消費予定かのマップ (cardUid -> allyId)
 */
export function getPlannedConsumeMap() {
  const map = new Map();
  const plans = appState.runState?.plannedActions || {};
  for (const [allyId, plan] of Object.entries(plans)) {
    for (const cUid of plan.tempCardUids || []) {
      map.set(cUid, allyId);
    }
  }
  return map;
}

/**
 * 指定キャラが今ターン消費予定の手札カードインスタンス配列
 */
export function getAllyPlannedTempCards(allyId) {
  const { saveData, runState } = appState;
  if (!saveData || !runState) return [];
  const uids = runState.plannedActions?.[allyId]?.tempCardUids || [];
  return uids
    .map(uid => saveData.ownedCards.find(c => c.uid === uid))
    .filter(Boolean);
}

export function getShortAllyName(name) {
  if (!name) return "";
  return name.split("・")[0];
}
