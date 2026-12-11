// ==========================================
// state.js : セーブデータ・進行状態・共通ヘルパー・モーダル管理
// ==========================================

import { createCardInstance } from "./card.js";
import { ALLIES, createAllyState } from "./character.js";
import { createWeaponInstance } from "./weapon.js";

export const SAVE_KEY = "negative_x_negative_save_v1";
export const MAX_HOME_PARTY_SIZE = 3;

/**
 * 全UIモジュールで共有するアプリケーション状態
 */
export const appState = {
  saveData: null,
  runState: null,
  currentPackState: null,
  currentShopState: null,
  carryoverSelection: new Set()
};

// ==========================================
// セーブデータの作成・読み込み・保存・初期化
// ------------------------------------------
// 最初のステージからしっかり戦えるよう、初期所持カードを16枚に増量！
// （同じ種類の負乗算ペアを含めており、1ターン目から符号反転を体験できます）
// ==========================================
export function createDefaultSaveData() {
  const initialAllies = ALLIES.filter(a => a.unlockCost === 0);
  const allyStates = {};
  for (const ally of initialAllies) {
    allyStates[ally.id] = createAllyState(ally.id);
  }

  const w1 = createWeaponInstance("wpn_002");
  const w2 = createWeaponInstance("wpn_003");
  const w3 = createWeaponInstance("wpn_001");

  const starterCardIds = [
    // 物理攻撃負乗算ペア（2枚揃えると物攻が+2.25倍反転！）
    "crd_004", "crd_004",
    // 特殊攻撃負乗算ペア（2枚揃えると特攻が+2.25倍反転！）
    "crd_005", "crd_005",
    // 最終攻撃負乗算ペア（2枚揃えると与ダメが+2.56倍反転！）
    "crd_025", "crd_025",
    // 基本強化・属性一致用カード群
    "crd_001", "crd_001",
    "crd_002", "crd_002",
    "crd_003", "crd_003",
    "crd_006", "crd_007",
    "crd_008", "crd_009"
  ];
  const ownedCards = starterCardIds.map(id => createCardInstance(id)).filter(Boolean);

  return {
    gold: 200,
    unlockedAllyIds: initialAllies.map(a => a.id),
    partyAllyIds: initialAllies.slice(0, MAX_HOME_PARTY_SIZE).map(a => a.id),
    allyStates,
    ownedWeapons: [w1, w2, w3].filter(Boolean),
    ownedCards,
    stageRecords: {},
    endlessBestWave: 0
  };
}

export function loadSaveData() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) {
      appState.saveData = createDefaultSaveData();
      persistSaveData();
      return;
    }
    const parsed = JSON.parse(raw);
    const validIds = new Set(ALLIES.map(a => a.id));
    const fallback = createDefaultSaveData();

    const cleanedUnlocked = Array.isArray(parsed.unlockedAllyIds)
      ? parsed.unlockedAllyIds.filter(id => validIds.has(id))
      : [];
    const cleanedParty = Array.isArray(parsed.partyAllyIds)
      ? parsed.partyAllyIds.filter(id => validIds.has(id))
      : [];

    const cleanedAllyStates = {};
    for (const id of cleanedUnlocked.length > 0 ? cleanedUnlocked : fallback.unlockedAllyIds) {
      cleanedAllyStates[id] =
        parsed.allyStates && parsed.allyStates[id]
          ? parsed.allyStates[id]
          : createAllyState(id);
    }

    appState.saveData = {
      ...fallback,
      ...parsed,
      unlockedAllyIds:
        cleanedUnlocked.length > 0 ? cleanedUnlocked : fallback.unlockedAllyIds,
      partyAllyIds:
        cleanedParty.length > 0 ? cleanedParty : fallback.partyAllyIds,
      allyStates: cleanedAllyStates
    };
  } catch (e) {
    console.warn("セーブデータの読み込みに失敗したため初期化します:", e);
    appState.saveData = createDefaultSaveData();
  }
}

export function persistSaveData() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(appState.saveData));
  } catch (e) {
    console.warn("セーブ保存エラー:", e);
  }
  updateHeaderUI();
}

export function resetSaveData() {
  localStorage.removeItem(SAVE_KEY);
  appState.saveData = createDefaultSaveData();
  appState.runState = null;
  appState.currentPackState = null;
  appState.currentShopState = null;
  appState.carryoverSelection = new Set();
  persistSaveData();
}

// ==========================================
// 画面切り替え＆共通ヘッダー・モーダル
// ==========================================
export function showScreen(screenId, badgeText) {
  document.querySelectorAll(".screen").forEach(el => el.classList.remove("active"));
  const target = document.getElementById(screenId);
  if (target) target.classList.add("active");

  if (badgeText) {
    document.getElementById("mode-badge").textContent = badgeText;
  }
  updateHeaderUI();
}

export function updateHeaderUI() {
  if (!appState.saveData) return;
  document.getElementById("player-gold").textContent =
    appState.saveData.gold.toLocaleString();
  document.getElementById("total-cards-count").textContent =
    appState.saveData.ownedCards.length.toLocaleString();
}

export function openModal(title, renderBodyFn) {
  document.getElementById("modal-title").textContent = title;
  const body = document.getElementById("modal-body");
  body.innerHTML = "";
  renderBodyFn(body);
  document.getElementById("modal-overlay").classList.remove("hidden");
}

export function closeModal() {
  document.getElementById("modal-overlay").classList.add("hidden");
}

// ==========================================
// カード・キャラ参照の共通ヘルパー
// ==========================================
export function getAllEquippedCardUids() {
  const { saveData } = appState;
  const uids = [];
  for (const w of saveData.ownedWeapons) {
    uids.push(...(w.insertedCardUids || []));
  }
  for (const aState of Object.values(saveData.allyStates)) {
    uids.push(...(aState.equippedCardUids || []));
  }
  return uids;
}

export function getPlannedConsumeMap() {
  const map = new Map(); // cardUid -> allyId
  const { runState } = appState;
  if (!runState || !runState.plannedActions) return map;

  for (const [allyId, plan] of Object.entries(runState.plannedActions)) {
    for (const uid of plan.tempCardUids || []) {
      map.set(uid, allyId);
    }
  }
  return map;
}

export function getAllyPlannedTempCards(allyId) {
  const { runState, saveData } = appState;
  const plan = runState?.plannedActions?.[allyId];
  if (!plan || !Array.isArray(plan.tempCardUids)) return [];

  return plan.tempCardUids
    .map(uid => saveData.ownedCards.find(c => c.uid === uid))
    .filter(Boolean);
}

export function getShortAllyName(fullName) {
  return fullName.split("（")[0];
}
