// ==========================================
// system.js : ゲーム全体のエントリーポイント・進行制御・ウェーブ遷移・中断再開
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
  openResultScreen
} from "./ui_flow.js";

import {
  renderHomeScreen
} from "./ui_home.js";

/**
 * ステージマスター定義
 */
export const STAGE_LIST = [
  {
    id: "stage_1",
    name: "第1章：境界の廃墟",
    description: "負乗算反転の基本を学ぶ全3ウェーブの入門ステージ。",
    totalWaves: 3,
    maxTurns: 7,
    levelScale: 1.0,
    unlockCost: 0
  },
  {
    id: "stage_2",
    name: "第2章：紅蓮と蒼流の峡谷",
    description: "属性相性と役割分担（後衛保護・防御役）が鍵となる全4ウェーブ。",
    totalWaves: 4,
    maxTurns: 8,
    levelScale: 1.35,
    unlockCost: 0
  },
  {
    id: "stage_3",
    name: "第3章：反転魔導の尖塔",
    description: "2ウェーブ突破ごとに中間ショップが開く全4ウェーブの難関。",
    totalWaves: 4,
    maxTurns: 8,
    levelScale: 1.75,
    unlockCost: 0
  },
  {
    id: "stage_4",
    name: "第4章：虚無と星辰の回廊",
    description: "高火力ボスが待ち受ける全6ウェーブ。中間ショップ2回経由。",
    totalWaves: 6,
    maxTurns: 9,
    levelScale: 2.25,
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
 * キャラクターマスター一覧を取得（character.js の ALLIES / ALLY_ROSTER 等をすべて吸収）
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

  // 万一別名でエクスポートされている場合も自動検出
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
 * セーブデータの初期読み込みと欠損フィールドの安全な補完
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
  if (!Array.isArray(sd.unlockedAllyIds) || sd.unlockedAllyIds.length === 0) {
    sd.unlockedAllyIds = roster
      .filter(c => c.unlockedByDefault || !c.unlockCost)
      .map(c => c.id || c.allyId);
    if (sd.unlockedAllyIds.length === 0 && roster.length > 0) {
      sd.unlockedAllyIds = roster.slice(0, 3).map(c => c.id || c.allyId);
    }
  }

  if (!Array.isArray(sd.partyAllyIds) || sd.partyAllyIds.length === 0) {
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

  // 初回起動時（またはカード・装備が完全空の初期状態）にスターター装備と手札6枚を配布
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

/**
 * 拠点画面へ遷移して描画
 */
export function goToHomeScreen() {
  ensureInitializedSaveData();
  switchScreen("screen-home", "拠点・出撃準備");
  renderHomeScreen({
    stages: STAGE_LIST,
    onStartStage: stageId => startStageRun(stageId, false),
    onStartEndless: () => startStageRun("stage_endless", true),
    onResumeSuspended: () => resumeSuspendedRun()
  });
}

/**
 * ウェーブに応じた敵編成を生成
 */
function generateWaveEnemies(waveNumber, totalWaves, levelScale) {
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
      stats: {
        physAtk: Math.round(tpl.physAtk * scale),
        specAtk: Math.round(tpl.specAtk * scale),
        physDef: Math.round(tpl.physDef * scale),
        specDef: Math.round(tpl.specDef * scale),
        speed: Math.round(tpl.speed * (1 + (waveNumber - 1) * 0.05))
      },
      goldReward: Math.round(tpl.gold * scale),
      tempModifiers: { physAtk: 1, specAtk: 1, physDef: 1, specDef: 1, speed: 0 },
      latestHitInfo: null
    });
  }

  return enemies;
}

/**
 * 新規ステージまたはエンドレスモードに出撃開始
 */
export function startStageRun(stageId, isEndless = false) {
  const { saveData } = appState;
  if (!saveData) return;

  if (!saveData.partyAllyIds || saveData.partyAllyIds.length === 0) {
    alert("出撃パーティーに1人以上のキャラクターを編成してください。");
    return;
  }

  clearSuspendedBattleRun();

  const stageMeta = isEndless
    ? {
        id: "stage_endless",
        name: "エンドレス深淵モード",
        totalWaves: Infinity,
        maxTurns: 9,
        levelScale: 1.2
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

/**
 * 中断セーブデータからバトルを再開
 */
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

/**
 * 指定ウェーブの敵配置・味方一時バフ初期化・行動予定初期化
 */
function setupWaveBattle(waveNumber) {
  const { runState } = appState;
  if (!runState || !runState.battleState) return;

  const bs = runState.battleState;
  const meta = runState.stageMeta || {
    name: bs.stageName,
    totalWaves: bs.totalWaves,
    maxTurns: bs.maxTurns,
    levelScale: 1.0
  };

  bs.waveNumber = waveNumber;
  bs.turn = 1;
  bs.status = "ongoing";
  bs.consumeCardLimitPerAlly = getCurrentTurnConsumeLimit();
  bs.enemies = generateWaveEnemies(waveNumber, meta.totalWaves, meta.levelScale || 1.0);
  bs.lastTurnActions = [];
  bs.logs.push({
    type: "flip",
    text: `--- ${bs.stageName} WAVE ${waveNumber} 開始！ ---`
  });

  // ウェーブ開始時の味方状態リセット（HPは2ウェーブ目以降25%回復）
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

  // 各味方の初期行動プランを設定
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

/**
 * バトル画面を表示して描画
 */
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

/**
 * ウェーブ勝利後の遷移（パック開封 → ステージクリア または 2ウェーブ毎の中間ショップ または 次ウェーブ）
 */
function handleWaveVictoryFlow() {
  const { runState } = appState;
  if (!runState) return;

  openWavePackScreen({
    onFinishPack: () => {
      const bs = runState.battleState;
      const waveNum = bs?.waveNumber || 1;
      const totalWaves = bs?.totalWaves || 3;

      // 最終ウェーブ突破時
      if (!runState.isEndless && waveNum >= totalWaves) {
        openResultScreen({
          isVictory: true,
          onReturnHome: () => goToHomeScreen()
        });
        return;
      }

      // 2ウェーブ突破ごとに中間ショップへ遷移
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

      // 次のウェーブへ進む
      setupWaveBattle(waveNum + 1);
      enterBattleScreen();
    }
  });
}

/**
 * 全画面共通の静的イベントバインド
 */
function bindGlobalSystemEvents() {
  // セーブ初期化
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

  // ターン実行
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

  // バトル左サイドバー：キャラクター一覧開閉
  document.getElementById("btn-toggle-party-list")?.addEventListener("click", () => {
    if (!appState.runState) return;
    appState.runState.isPartyDrawerOpen = !appState.runState.isPartyDrawerOpen;
    appState.runState.isLogViewOpen = false;
    renderBattleSidebar();
  });

  // バトル左サイドバー：全ログ切替
  document.getElementById("btn-toggle-battle-log")?.addEventListener("click", () => {
    if (!appState.runState) return;
    appState.runState.isLogViewOpen = !appState.runState.isLogViewOpen;
    renderBattleSidebar();
  });

  // カスタムイベントによるフォールバック連携
  window.addEventListener("battle-suspended", () => goToHomeScreen());
  window.addEventListener("return-home", () => goToHomeScreen());
}

// ==========================================
// アプリケーション起動
// ==========================================
window.addEventListener("DOMContentLoaded", () => {
  ensureInitializedSaveData();
  bindGlobalSystemEvents();
  syncGlobalHeaderStats();
  goToHomeScreen();
});
