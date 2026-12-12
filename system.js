// ==========================================
// system.js : ゲーム全体のエントリーポイント・進行制御・難易度選択・カード履歴追跡
// ==========================================

import * as StateMod from "./state.js";
import * as CharMod from "./character.js";
import * as CardMod from "./card.js";
import * as WeaponMod from "./weapon.js";

import {
  appState,
  EQUIP_SLOT_KEYS,
  createDefaultCardFilter,
  createDefaultUpgrades,
  getCurrentTurnConsumeLimit,
  persistSaveData,
  clearSuspendedBattleRun
} from "./state.js";

import {
  renderBattleScreen,
  renderBattleSidebar,
  handleExecuteTurn
} from "./ui_battle.js";

import {
  initShopStock,
  renderShopScreen
} from "./ui_shop.js";

import {
  syncGlobalHeaderStats,
  switchScreen,
  openWavePackScreen,
  openResultScreen,
  openModal,
  closeModal
} from "./ui_flow.js";

import {
  renderHomeScreen
} from "./ui_home.js";

/**
 * ステージマスター定義（1ターン制限ステージを含む）
 */
export const STAGE_LIST = [
  {
    id: "stage_1",
    name: "第1章：境界の廃墟",
    description: "負乗算反転の基本を学ぶ全3ウェーブの入門ステージ（行動可能：3ターン）。",
    totalWaves: 3,
    maxTurns: 3,
    levelScale: 1.0,
    goldMultiplier: 1.0,
    unlockCost: 0
  },
  {
    id: "stage_2",
    name: "第2章：紅蓮と蒼流の峡谷",
    description: "属性相性と役割分担（後衛保護・防御役）が鍵となる全4ウェーブ（行動可能：3ターン）。",
    totalWaves: 4,
    maxTurns: 3,
    levelScale: 1.35,
    goldMultiplier: 1.15,
    unlockCost: 0
  },
  {
    id: "stage_3",
    name: "第3章：反転魔導の尖塔",
    description: "2ウェーブ突破ごとに中間ショップが開く全4ウェーブの難関（行動可能：3ターン）。",
    totalWaves: 4,
    maxTurns: 3,
    levelScale: 1.75,
    goldMultiplier: 1.3,
    unlockCost: 0
  },
  {
    id: "stage_4",
    name: "第4章：虚無と星辰の回廊",
    description: "高火力ボスが待ち受ける全6ウェーブ。中間ショップ2回経由（行動可能：3ターン）。",
    totalWaves: 6,
    maxTurns: 3,
    levelScale: 2.25,
    goldMultiplier: 1.5,
    unlockCost: 0
  },
  {
    id: "stage_5",
    name: "第5章：極限の一閃【1ターン制限】",
    description: "行動可能ターンはわずか1ターン！負乗算反転と高倍率スキルで1ターン殲滅を狙う特殊決戦。",
    totalWaves: 4,
    maxTurns: 1,
    levelScale: 1.3,
    goldMultiplier: 1.65,
    unlockCost: 0
  }
];

/**
 * 敵テンプレートプール
 */
const ENEMY_TEMPLATES = [
  { name: "シャドウハウンド", element: "dark", hp: 165, physAtk: 34, specAtk: 14, physDef: 18, specDef: 16, speed: 35, gold: 45 },
  { name: "フレイムインプ", element: "fire", hp: 155, physAtk: 18, specAtk: 36, physDef: 16, specDef: 22, speed: 38, gold: 48 },
  { name: "アクアゴーレム", element: "water", hp: 230, physAtk: 30, specAtk: 20, physDef: 32, specDef: 24, speed: 20, gold: 55 },
  { name: "ゲイルワイバーン", element: "wind", hp: 175, physAtk: 38, specAtk: 24, physDef: 20, specDef: 20, speed: 46, gold: 55 },
  { name: "セラフィムナイト", element: "light", hp: 210, physAtk: 36, specAtk: 32, physDef: 28, specDef: 28, speed: 33, gold: 65 },
  { name: "アビスキメラ（BOSS）", element: "dark", hp: 360, physAtk: 48, specAtk: 46, physDef: 34, specDef: 34, speed: 36, gold: 130, isBoss: true }
];

/**
 * キャラクターマスター一覧を取得
 */
export function getAllCharacterMasters() {
  const candidates = [
    CharMod.ALLIES,
    CharMod.ALLY_ROSTER,
    CharMod.ALLY_MASTER,
    CharMod.CHARACTERS
  ];

  for (const src of candidates) {
    if (Array.isArray(src) && src.length > 0) return src;
    if (src && typeof src === "object") {
      const vals = Object.values(src);
      if (vals.length > 0) return vals;
    }
  }

  for (const val of Object.values(CharMod)) {
    if (Array.isArray(val) && val.length > 0 && val[0]?.baseStats) {
      return val;
    }
  }

  return [];
}

export function findCharacterMaster(allyId) {
  if (typeof CharMod.getAllyMaster === "function") {
    const found = CharMod.getAllyMaster(allyId);
    if (found) return found;
  }
  return getAllCharacterMasters().find(a => (a.id || a.allyId) === allyId) || null;
}

/**
 * 探索中に獲得したカードをスナップショット保存（使用済でも持ち帰り選択可能にする）
 */
export function recordRunAcquiredCard(cardInst) {
  const { runState } = appState;
  if (!runState || !cardInst || !cardInst.uid) return;
  if (!Array.isArray(runState.acquiredCardsThisRun)) {
    runState.acquiredCardsThisRun = [];
  }
  const existingIdx = runState.acquiredCardsThisRun.findIndex(c => c.uid === cardInst.uid);
  const snapshot = {
    ...JSON.parse(JSON.stringify(cardInst)),
    consumedInBattle: false
  };
  if (existingIdx !== -1) {
    runState.acquiredCardsThisRun[existingIdx] = snapshot;
  } else {
    runState.acquiredCardsThisRun.push(snapshot);
  }
}

/**
 * バトル中にカードが消費された際、持ち帰り候補としてマークする
 */
export function markRunCardConsumed(cardUid, fallbackCardInst = null) {
  const { runState } = appState;
  if (!runState || !cardUid) return;
  if (!Array.isArray(runState.acquiredCardsThisRun)) {
    runState.acquiredCardsThisRun = [];
  }
  const found = runState.acquiredCardsThisRun.find(c => c.uid === cardUid);
  if (found) {
    found.consumedInBattle = true;
  } else if (fallbackCardInst) {
    runState.acquiredCardsThisRun.push({
      ...JSON.parse(JSON.stringify(fallbackCardInst)),
      consumedInBattle: true
    });
  }
}

/**
 * セーブデータの初期読み込みと欠損・不整合フィールドの安全な補完
 */
function ensureInitializedSaveData() {
  const hadRawSave = Boolean(localStorage.getItem(StateMod.SAVE_STORAGE_KEY || "neg_rpg_save_v1"));

  if (typeof StateMod.loadSaveData === "function") {
    StateMod.loadSaveData();
  } else if (!appState.saveData) {
    appState.saveData = StateMod.createInitialSaveData();
  }

  const sd = appState.saveData;
  if (typeof sd.gold !== "number") sd.gold = 300;
  if (!Array.isArray(sd.ownedCards)) sd.ownedCards = [];
  if (!Array.isArray(sd.ownedEquipments)) sd.ownedEquipments = [];
  if (!Array.isArray(sd.clearedStageIds)) sd.clearedStageIds = [];
  if (!sd.upgrades) sd.upgrades = createDefaultUpgrades();
  if (!sd.allyLoadouts) sd.allyLoadouts = {};

  const roster = getAllCharacterMasters();
  const validIds = new Set(roster.map(c => c.id || c.allyId).filter(Boolean));

  if (Array.isArray(sd.unlockedAllyIds)) {
    sd.unlockedAllyIds = sd.unlockedAllyIds.filter(id => validIds.has(id));
  } else {
    sd.unlockedAllyIds = [];
  }

  if (sd.unlockedAllyIds.length === 0) {
    sd.unlockedAllyIds = roster
      .filter(c => c.unlockedByDefault || !c.unlockCost)
      .map(c => c.id || c.allyId);
    if (sd.unlockedAllyIds.length === 0 && roster.length > 0) {
      sd.unlockedAllyIds = roster.slice(0, 3).map(c => c.id || c.allyId);
    }
  }

  if (Array.isArray(sd.partyAllyIds)) {
    sd.partyAllyIds = sd.partyAllyIds.filter(
      id => validIds.has(id) && sd.unlockedAllyIds.includes(id)
    );
  } else {
    sd.partyAllyIds = [];
  }

  if (sd.partyAllyIds.length === 0) {
    sd.partyAllyIds = sd.unlockedAllyIds.slice(0, 3);
  }

  for (const allyId of sd.unlockedAllyIds) {
    if (!sd.allyLoadouts[allyId]) {
      const m = findCharacterMaster(allyId);
      const initSkills = m?.defaultSkills || m?.learnableSkills?.slice(0, 4) || ["sk_slash"];
      sd.allyLoadouts[allyId] = {
        weapon: null,
        helmet: null,
        necklace: null,
        ring: null,
        charCardUids: [],
        selectedSkills: [...initSkills]
      };
    } else {
      for (const slotKey of EQUIP_SLOT_KEYS) {
        if (!(slotKey in sd.allyLoadouts[allyId])) {
          sd.allyLoadouts[allyId][slotKey] = null;
        }
      }
      if (!Array.isArray(sd.allyLoadouts[allyId].charCardUids)) {
        sd.allyLoadouts[allyId].charCardUids = [];
      }
    }
  }

  if (!hadRawSave && sd.ownedCards.length === 0 && sd.ownedEquipments.length === 0) {
    if (typeof WeaponMod.createEquipmentInstance === "function") {
      const starterSword = WeaponMod.createEquipmentInstance("eq_wp_iron_sword", "N");
      sd.ownedEquipments.push(starterSword);
      const leaderId = sd.partyAllyIds[0];
      if (leaderId && sd.allyLoadouts[leaderId]) {
        sd.allyLoadouts[leaderId].weapon = starterSword.uid;
      }
    }
    if (typeof CardMod.generatePackCards === "function") {
      const starterCards = CardMod.generatePackCards(6, 0);
      sd.ownedCards.push(...starterCards);
    }
  }

  persistSaveData();
}

export function goToHomeScreen() {
  ensureInitializedSaveData();
  switchScreen("screen-home", "拠点・出撃準備");
  renderHomeScreen({
    stages: STAGE_LIST,
    onStartStage: stageId => startStageRun(stageId, false, "normal"),
    onStartEndless: () => openEndlessDifficultyModal(),
    onResumeSuspended: () => resumeSuspendedRun()
  });
}

/**
 * エンドレスモード出撃時の難易度選択モーダル（ノーマル:3ターン / ハード:1ターン）
 */
export function openEndlessDifficultyModal() {
  openModal("エンドレス深淵モード：難易度選択", bodyEl => {
    const desc = document.createElement("p");
    desc.className = "sub-text";
    desc.textContent = "出撃する難易度を選択してください。ハードは行動可能ターンが1回になりますが、獲得ゴールドとレア排出率が大幅に上昇します。";
    bodyEl.appendChild(desc);

    const normalBox = document.createElement("div");
    normalBox.className = "detail-chip";
    normalBox.style.cssText = "border-color: rgba(56, 189, 248, 0.5); margin-top: 10px;";
    normalBox.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
        <div>
          <strong style="font-size:1rem; color:#7dd3fc;">🛡️ ノーマル（NORMAL）</strong>
          <div class="sub-text" style="margin:4px 0 0 0;">
            行動可能ターン数：<strong>3回</strong> ／ 標準報酬・標準スケール
          </div>
        </div>
        <button class="btn btn-primary" id="btn-endless-normal">ノーマルで出撃</button>
      </div>
    `;
    normalBox.querySelector("#btn-endless-normal")?.addEventListener("click", () => {
      closeModal();
      startStageRun("stage_endless", true, "normal");
    });
    bodyEl.appendChild(normalBox);

    const hardBox = document.createElement("div");
    hardBox.className = "detail-chip";
    hardBox.style.cssText = "border-color: rgba(244, 63, 94, 0.65); background: linear-gradient(160deg, rgba(45, 20, 38, 0.94), rgba(18, 22, 42, 0.96));";
    hardBox.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
        <div>
          <strong style="font-size:1rem; color:#fda4af;">🔥 ハード（HARD）</strong>
          <div class="sub-text" style="margin:4px 0 0 0; color:#fecdd3;">
            行動可能ターン数：<strong>1回</strong> ／ 獲得ゴールド <strong>1.6倍</strong>・パック幸運度ボーナスUP！
          </div>
        </div>
        <button class="btn btn-danger" id="btn-endless-hard">ハード（1ターン）で出撃</button>
      </div>
    `;
    hardBox.querySelector("#btn-endless-hard")?.addEventListener("click", () => {
      closeModal();
      startStageRun("stage_endless", true, "hard");
    });
    bodyEl.appendChild(hardBox);
  });
}

function generateWaveEnemies(waveNumber, totalWaves, levelScale, goldMultiplier = 1.0) {
  const isBossWave =
    (totalWaves !== Infinity && waveNumber === totalWaves) ||
    waveNumber % 3 === 0;

  const scale = levelScale * (1 + (waveNumber - 1) * 0.22);
  const count = isBossWave ? 2 : Math.min(3, 1 + Math.floor((waveNumber + 1) / 2));
  const normalPool = ENEMY_TEMPLATES.filter(e => !e.isBoss);
  const bossPool = ENEMY_TEMPLATES.filter(e => e.isBoss);

  const enemies = [];
  for (let i = 0; i < count; i++) {
    const useBoss = isBossWave && i === 0 && bossPool.length > 0;
    const tpl = useBoss
      ? bossPool[Math.floor(Math.random() * bossPool.length)]
      : normalPool[Math.floor(Math.random() * normalPool.length)];

    const maxHp = Math.round(tpl.hp * scale);
    enemies.push({
      uid: `enemy_${waveNumber}_${i}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: count > 1 && !useBoss ? `${tpl.name} ${String.fromCharCode(65 + i)}` : tpl.name,
      element: tpl.element,
      maxHp,
      currentHp: maxHp,
      isBoss: Boolean(useBoss),
      stats: {
        physAtk: Math.round(tpl.physAtk * scale),
        specAtk: Math.round(tpl.specAtk * scale),
        physDef: Math.round(tpl.physDef * scale),
        specDef: Math.round(tpl.specDef * scale),
        speed: Math.round(tpl.speed * (1 + (waveNumber - 1) * 0.05))
      },
      goldReward: Math.round(tpl.gold * scale * goldMultiplier),
      tempModifiers: { physAtk: 1, specAtk: 1, physDef: 1, specDef: 1, speed: 0 },
      latestHitInfo: null
    });
  }

  return enemies;
}

/**
 * 新規ステージまたはエンドレスモードに出撃開始
 */
export function startStageRun(stageId, isEndless = false, difficulty = "normal") {
  const { saveData } = appState;
  if (!saveData) return;

  if (!saveData.partyAllyIds || saveData.partyAllyIds.length === 0) {
    alert("出撃パーティーに1人以上のキャラクターを編成してください。");
    return;
  }

  clearSuspendedBattleRun();

  const isHard = difficulty === "hard";
  const stageMeta = isEndless
    ? {
        id: "stage_endless",
        name: isHard ? "エンドレス深淵【HARD・1ターン】" : "エンドレス深淵【NORMAL・3ターン】",
        totalWaves: Infinity,
        maxTurns: isHard ? 1 : 3,
        levelScale: isHard ? 1.32 : 1.15,
        goldMultiplier: isHard ? 1.6 : 1.0,
        difficulty
      }
    : STAGE_LIST.find(s => s.id === stageId) || STAGE_LIST[0];

  const allies = saveData.partyAllyIds
    .map(allyId => {
      const m = findCharacterMaster(allyId);
      if (!m) return null;
      const loadout = saveData.allyLoadouts?.[allyId] || {};
      const skills =
        Array.isArray(loadout.selectedSkills) && loadout.selectedSkills.length > 0
          ? [...loadout.selectedSkills]
          : m.defaultSkills
          ? [...m.defaultSkills]
          : m.learnableSkills
          ? m.learnableSkills.slice(0, 4)
          : ["sk_slash"];

      const baseStats = {
        maxHp: m.baseStats?.maxHp || 300,
        physAtk: m.baseStats?.physAtk || 35,
        specAtk: m.baseStats?.specAtk || 35,
        physDef: m.baseStats?.physDef || 25,
        specDef: m.baseStats?.specDef || 25,
        speed: m.baseStats?.speed || 30
      };

      return {
        allyId,
        name: m.name,
        element: m.element || "none",
        role: m.role || "attack",
        baseStats,
        maxHp: baseStats.maxHp,
        currentHp: baseStats.maxHp,
        selectedSkills: skills,
        tempModifiers: { physAtk: 1, specAtk: 1, physDef: 1, specDef: 1, speed: 0 },
        latestHitInfo: null
      };
    })
    .filter(Boolean);

  appState.runState = {
    stageId: stageMeta.id,
    stageMeta,
    isEndless,
    difficulty: isEndless ? difficulty : stageMeta.maxTurns === 1 ? "hard" : "normal",
    totalTurnsUsed: 0,
    earnedGold: 0,
    acquiredCardsThisRun: [],
    currentPackCards: null,
    shopState: null,
    resultMeta: null,
    selectedBattleAllyId: allies[0]?.allyId || null,
    isPartyDrawerOpen: false,
    isLogViewOpen: false,
    handPage: 0,
    handFilter: createDefaultCardFilter(),
    focusedHandIndex: 0,
    inspectedHandCardUid: null,
    plannedActions: {},
    battleState: {
      stageName: stageMeta.name,
      waveNumber: 1,
      totalWaves: stageMeta.totalWaves,
      turn: 1,
      maxTurns: stageMeta.maxTurns,
      status: "ongoing",
      consumeCardLimitPerAlly: getCurrentTurnConsumeLimit(),
      allies,
      enemies: [],
      logs: [],
      lastTurnActions: []
    }
  };

  setupWaveBattle(1);
  enterBattleScreen();
}

export function resumeSuspendedRun() {
  const { saveData } = appState;
  const suspended = saveData?.suspendedRun;
  if (!suspended || !suspended.runState) {
    alert("再開できる中断データが見つかりません。");
    return;
  }

  appState.runState = JSON.parse(JSON.stringify(suspended.runState));
  if (appState.runState.stageMeta?.totalWaves === null) {
    appState.runState.stageMeta.totalWaves = Infinity;
  }
  if (appState.runState.battleState?.totalWaves === null) {
    appState.runState.battleState.totalWaves = Infinity;
  }
  if (!appState.runState.handFilter) {
    appState.runState.handFilter = createDefaultCardFilter();
  }
  if (typeof appState.runState.handPage !== "number") {
    appState.runState.handPage = 0;
  }

  enterBattleScreen();
}

function setupWaveBattle(waveNumber) {
  const { runState } = appState;
  if (!runState || !runState.battleState) return;

  const bs = runState.battleState;
  const meta = runState.stageMeta || {
    name: bs.stageName,
    totalWaves: bs.totalWaves,
    maxTurns: 3,
    levelScale: 1.0,
    goldMultiplier: 1.0
  };

  bs.waveNumber = waveNumber;
  bs.turn = 1;
  bs.maxTurns = meta.maxTurns || 3;
  bs.status = "ongoing";
  bs.consumeCardLimitPerAlly = getCurrentTurnConsumeLimit();
  bs.enemies = generateWaveEnemies(
    waveNumber,
    meta.totalWaves,
    meta.levelScale || 1.0,
    meta.goldMultiplier || 1.0
  );
  bs.lastTurnActions = [];
  bs.logs.push({
    type: "flip",
    text: `--- ${bs.stageName} WAVE ${waveNumber} 開始！（行動制限：${bs.maxTurns}ターン） ---`
  });

  for (const ally of bs.allies) {
    ally.tempModifiers = { physAtk: 1, specAtk: 1, physDef: 1, specDef: 1, speed: 0 };
    ally.latestHitInfo = null;
    if (waveNumber > 1) {
      if (ally.currentHp > 0) {
        const heal = Math.round(ally.maxHp * 0.25);
        ally.currentHp = Math.min(ally.maxHp, ally.currentHp + heal);
      } else {
        ally.currentHp = Math.max(1, Math.round(ally.maxHp * 0.2));
      }
    }
  }

  const firstEnemy = bs.enemies[0] || null;
  runState.plannedActions = {};
  for (const ally of bs.allies) {
    runState.plannedActions[ally.allyId] = {
      skillId: ally.selectedSkills?.[0] || "sk_slash",
      targetEnemyUid: firstEnemy ? firstEnemy.uid : null,
      tempCardUids: []
    };
  }

  if (
    !runState.selectedBattleAllyId ||
    !bs.allies.some(a => a.allyId === runState.selectedBattleAllyId && a.currentHp > 0)
  ) {
    const alive = bs.allies.find(a => a.currentHp > 0) || bs.allies[0];
    runState.selectedBattleAllyId = alive ? alive.allyId : null;
  }
}

function enterBattleScreen() {
  const { runState } = appState;
  if (!runState?.battleState) return;
  switchScreen(
    "screen-battle",
    `${runState.battleState.stageName} - WAVE ${runState.battleState.waveNumber}`
  );
  renderBattleScreen({
    onBattleSuspended: () => goToHomeScreen()
  });
}

function handleWaveVictoryFlow() {
  const { runState } = appState;
  if (!runState) return;

  openWavePackScreen({
    onFinishPack: () => {
      const bs = runState.battleState;
      const waveNum = bs?.waveNumber || 1;
      const totalWaves = bs?.totalWaves || 3;

      if (!runState.isEndless && waveNum >= totalWaves) {
        openResultScreen({
          isVictory: true,
          onReturnHome: () => goToHomeScreen()
        });
        return;
      }

      if (waveNum % 2 === 0) {
        initShopStock(true);
        switchScreen("screen-shop", `中間ショップ（WAVE ${waveNum} 突破報酬）`);
        renderShopScreen({
          onLeaveShop: () => {
            setupWaveBattle(waveNum + 1);
            enterBattleScreen();
          }
        });
        return;
      }

      setupWaveBattle(waveNum + 1);
      enterBattleScreen();
    }
  });
}

function bindGlobalSystemEvents() {
  document.getElementById("btn-reset-save")?.addEventListener("click", () => {
    if (!confirm("セーブデータを初期化して最初からやり直しますか？")) return;
    if (typeof StateMod.resetSaveData === "function") {
      StateMod.resetSaveData();
    } else {
      localStorage.removeItem("neg_rpg_save_v1");
      appState.saveData = null;
    }
    localStorage.removeItem("neg_rpg_save_v1");
    appState.runState = null;
    ensureInitializedSaveData();
    goToHomeScreen();
  });

  document.getElementById("btn-execute-turn")?.addEventListener("click", () => {
    handleExecuteTurn({
      onWaveVictory: () => handleWaveVictoryFlow(),
      onBattleFailed: () => {
        openResultScreen({
          isVictory: false,
          onReturnHome: () => goToHomeScreen()
        });
      }
    });
  });

  document.getElementById("btn-toggle-party-list")?.addEventListener("click", () => {
    if (!appState.runState) return;
    appState.runState.isPartyDrawerOpen = !appState.runState.isPartyDrawerOpen;
    appState.runState.isLogViewOpen = false;
    renderBattleSidebar();
  });

  document.getElementById("btn-toggle-battle-log")?.addEventListener("click", () => {
    if (!appState.runState) return;
    appState.runState.isLogViewOpen = !appState.runState.isLogViewOpen;
    renderBattleSidebar();
  });

  window.addEventListener("battle-suspended", () => goToHomeScreen());
  window.addEventListener("return-home", () => goToHomeScreen());
}

window.addEventListener("DOMContentLoaded", () => {
  ensureInitializedSaveData();
  bindGlobalSystemEvents();
  syncGlobalHeaderStats();
  goToHomeScreen();
});
