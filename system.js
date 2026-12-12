// ==========================================
// system.js : アプリ起動・画面遷移・ステージ定義・キャラクターマスター・探索進行制御
// ==========================================

import {
  appState,
  loadSaveData,
  persistSaveData,
  resetSaveData,
  getCurrentTurnConsumeLimit
} from "./state.js";

import {
  renderHomeScreen
} from "./ui_home.js";

import {
  renderBattleScreen
} from "./ui_battle.js";

import {
  openModal,
  syncGlobalHeaderStats
} from "./ui_flow.js";

// ==========================================
// 1. ステージ定義・キャラクターマスター
// ==========================================

export const STAGES = [
  {
    id: "stage_1",
    name: "第1層：試練の森林",
    totalWaves: 3,
    maxTurns: 4,
    description: "基本の探索ステージ。クリアで防具・装備が確定ドロップします。"
  },
  {
    id: "stage_2",
    name: "第2層：蒼炎の遺跡",
    totalWaves: 4,
    maxTurns: 3,
    description: "属性相性とカード消費のタイミングが重要になる中級ステージ。"
  },
  {
    id: "stage_3",
    name: "第3層：星屑の聖域",
    totalWaves: 5,
    maxTurns: 3,
    description: "高レア装備が狙える5WAVE構成の難関ステージ。"
  },
  {
    id: "stage_4",
    name: "極限試練：一閃の回廊（1T制限）",
    totalWaves: 3,
    maxTurns: 1,
    description: "全WAVEを1ターン以内で殲滅する高火力チャレンジステージ。"
  }
];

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

// ==========================================
// 2. 探索・バトル進行＆エンドレス持ち帰り制限ロジック
// ==========================================

export function markRunCardConsumed(cardUid, cardObj) {
  const { runState } = appState;
  if (!runState) return;

  if (
    runState.isEndless &&
    Array.isArray(runState.endlessTempCardUids) &&
    runState.endlessTempCardUids.includes(cardUid)
  ) {
    return;
  }

  if (!Array.isArray(runState.consumedCards)) {
    runState.consumedCards = [];
  }
  if (!runState.consumedCards.some(c => c.uid === cardUid)) {
    runState.consumedCards.push(JSON.parse(JSON.stringify(cardObj)));
  }
}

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

export function cleanupEndlessTempCards() {
  const { saveData, runState } = appState;
  if (!saveData || !runState || !runState.isEndless) return 0;

  const tempSet = new Set(runState.endlessTempCardUids || []);
  if (tempSet.size === 0) return 0;

  const beforeLen = (saveData.ownedCards || []).length;
  saveData.ownedCards = (saveData.ownedCards || []).filter(c => !tempSet.has(c.uid));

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

// ==========================================
// 3. 画面切り替え・出撃・アプリ初期化エントリーポイント
// ==========================================

function switchScreen(screenName) {
  const allScreens = document.querySelectorAll(".screen");
  allScreens.forEach(el => el.classList.remove("active"));

  const homeEl = document.getElementById("screen-home");
  const battleEl = document.getElementById("screen-battle");
  const badgeEl = document.getElementById("mode-badge");

  if (screenName === "battle") {
    battleEl?.classList.add("active");
    if (badgeEl) {
      badgeEl.textContent = appState.runState?.isEndless
        ? "♾️ エンドレス探索中"
        : "⚔️ ステージ攻略中";
    }
  } else {
    homeEl?.classList.add("active");
    if (badgeEl) {
      badgeEl.textContent = "🏠 拠点・出撃準備";
    }
  }
}

export function goToHomeScreen() {
  switchScreen("home");
  syncGlobalHeaderStats();
  renderHomeScreen({
    stages: STAGES,
    onStartStage: stageId => startStageById(stageId),
    onStartEndless: () => openEndlessDifficultyModal(),
    onResumeSuspended: () => resumeSuspendedBattle()
  });
}

function goToBattleScreen() {
  switchScreen("battle");
  syncGlobalHeaderStats();
  renderBattleScreen({
    onBattleSuspended: () => goToHomeScreen(),
    onReturnHome: () => goToHomeScreen()
  });
}

function startStageById(stageId) {
  const stage = STAGES.find(s => s.id === stageId) || STAGES[0];
  if (!stage) return;

  buildInitialBattleRun({
    stageId: stage.id,
    stageName: stage.name,
    totalWaves: stage.totalWaves,
    maxTurns: stage.maxTurns,
    isEndless: false
  });
  persistSaveData();
  goToBattleScreen();
}

function openEndlessDifficultyModal() {
  openModal("♾️ エンドレス深淵 — 難易度選択", (bodyEl, close) => {
    bodyEl.innerHTML = `
      <div class="detail-chip" style="border-color:#f43f5e; background:rgba(136,19,55,0.28);">
        <strong style="color:#fecdd3;">⚠️ エンドレスモードの特別ルール</strong>
        <p class="sub-text" style="color:#fda4af; margin-top:4px;">
          エンドレス探索中にパックや報酬で排出されたカードは、その探索中のみ使用でき、終了時にすべて回収されます（倉庫への持ち帰り不可）。
        </p>
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-top:10px;">
        <div class="detail-chip" style="margin:0; border-color:#38bdf8;">
          <strong>🛡️ ノーマル深淵（3ターン制限）</strong>
          <p class="sub-text">各WAVEを3ターン以内に突破して深層を目指します。</p>
          <button type="button" class="btn btn-primary" id="btn-launch-endless-normal" style="width:100%; margin-top:6px;">
            ノーマルで出撃（3T）
          </button>
        </div>
        <div class="detail-chip" style="margin:0; border-color:#f43f5e;">
          <strong>🔥 ハード深淵（1ターン制限）</strong>
          <p class="sub-text">全WAVEを1ターンで撃破し続ける超上級者向けモードです。</p>
          <button type="button" class="btn btn-danger" id="btn-launch-endless-hard" style="width:100%; margin-top:6px;">
            ハードで出撃（1T）
          </button>
        </div>
      </div>
    `;

    bodyEl.querySelector("#btn-launch-endless-normal")?.addEventListener("click", () => {
      close();
      buildInitialBattleRun({
        stageId: "endless_normal",
        stageName: "エンドレス深淵（ノーマル）",
        totalWaves: Infinity,
        maxTurns: 3,
        isEndless: true
      });
      persistSaveData();
      goToBattleScreen();
    });

    bodyEl.querySelector("#btn-launch-endless-hard")?.addEventListener("click", () => {
      close();
      buildInitialBattleRun({
        stageId: "endless_hard",
        stageName: "エンドレス深淵（ハード1T）",
        totalWaves: Infinity,
        maxTurns: 1,
        isEndless: true
      });
      persistSaveData();
      goToBattleScreen();
    });
  });
}

function resumeSuspendedBattle() {
  const suspended = appState.saveData?.suspendedRun;
  if (!suspended || !suspended.runState) {
    alert("再開できる中断データがありません。");
    return;
  }
  appState.runState = JSON.parse(JSON.stringify(suspended.runState));
  goToBattleScreen();
}

function initApp() {
  loadSaveData();

  const resetBtn = document.getElementById("btn-reset-save");
  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      if (!confirm("セーブデータを初期化して最初からやり直しますか？")) return;
      resetSaveData();
      goToHomeScreen();
    });
  }

  goToHomeScreen();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initApp);
} else {
  initApp();
}
