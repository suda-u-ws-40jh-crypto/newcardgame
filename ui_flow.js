// ==========================================
// ui_flow.js : 出撃・ウェーブ遷移・パック開封・中間ショップ・リザルト進行
// ==========================================

import {
  ELEMENT_LABELS,
  generateCardPack,
  createCardElement
} from "./card.js";

import {
  ALLIES,
  ENEMIES,
  createAllyState,
  formatStatsShort,
  getElementBadgeHtml
} from "./character.js";

import {
  getWeaponMaster,
  createWeaponInstance,
  generateShopWeapons,
  formatWeaponStats
} from "./weapon.js";

import { initBattleState, evaluateStageRank } from "./battle.js";
import { appState, persistSaveData, showScreen } from "./state.js";
import { renderPartyEditor } from "./ui_home.js";
import { renderBattleScreen } from "./ui_battle.js";

// ==========================================
// 1. 出撃開始＆ウェーブ初期化
// ==========================================
function ensureCanSortie() {
  if (appState.saveData.partyAllyIds.length === 0) {
    alert("出撃するには1人以上パーティーに編成してください！");
    return false;
  }
  return true;
}

export function startNormalStage(stage) {
  if (!ensureCanSortie()) return;

  appState.runState = {
    mode: "normal",
    stage,
    currentWaveIndex: 0,
    totalTurnsUsed: 0,
    earnedGold: 0,
    stageObtainedCards: [],
    partyAllyIds: [...appState.saveData.partyAllyIds],
    battleState: null,
    plannedActions: {},
    selectedBattleAllyId: null,
    inspectedHandCardUid: null,
    isPartyDrawerOpen: true,
    isLogViewOpen: false
  };

  launchCurrentWaveBattle();
}

export function startEndlessMode() {
  if (!ensureCanSortie()) return;

  appState.runState = {
    mode: "endless",
    stage: {
      id: "endless",
      name: "エンドレス深淵",
      carryOverLimit: 0
    },
    currentWaveIndex: 0,
    totalTurnsUsed: 0,
    earnedGold: 0,
    stageObtainedCards: [],
    partyAllyIds: [...appState.saveData.partyAllyIds],
    battleState: null,
    plannedActions: {},
    selectedBattleAllyId: null,
    inspectedHandCardUid: null,
    isPartyDrawerOpen: true,
    isLogViewOpen: false
  };

  launchCurrentWaveBattle();
}

export function launchCurrentWaveBattle() {
  const { saveData, runState } = appState;
  const waveNumber = runState.currentWaveIndex + 1;
  const isEndless = runState.mode === "endless";

  let enemyIds = [];
  let enemyScale = 1.0;

  if (!isEndless) {
    const waveDef = runState.stage.waves[runState.currentWaveIndex];
    enemyIds = [...waveDef.enemies];
  } else {
    const allEnemyKeys = Object.keys(ENEMIES);
    const enemyCount = Math.min(3, 1 + Math.floor((waveNumber - 1) / 3));
    for (let i = 0; i < enemyCount; i++) {
      if (waveNumber % 5 === 0 && i === 0) {
        enemyIds.push("enm_demon_overlord");
      } else {
        const normalPool = allEnemyKeys.filter(k => k !== "enm_demon_overlord");
        enemyIds.push(normalPool[Math.floor(Math.random() * normalPool.length)]);
      }
    }
    enemyScale = 1.0 + (waveNumber - 1) * 0.18;
  }

  // エンドレスモードでは1バトルあたりの消費カード上限が段階的にインフレ
  const consumeCardLimit = isEndless ? 2 + Math.floor((waveNumber - 1) / 2) : 3;

  const partyStates = runState.partyAllyIds
    .map(id => saveData.allyStates[id])
    .filter(Boolean);

  runState.battleState = initBattleState({
    stageName: runState.stage.name,
    waveNumber,
    totalWaves: isEndless ? Infinity : runState.stage.waves.length,
    isEndless,
    consumeCardLimit,
    partyStates,
    ownedWeapons: saveData.ownedWeapons,
    ownedCards: saveData.ownedCards,
    enemyIds,
    enemyScale
  });

  runState.plannedActions = {};
  for (const ally of runState.battleState.allies) {
    runState.plannedActions[ally.allyId] = {
      skillId: ally.selectedSkills[0],
      targetEnemyUid: runState.battleState.enemies[0]?.uid || null,
      tempCardUids: []
    };
  }

  runState.selectedBattleAllyId = runState.battleState.allies[0]?.allyId || null;
  runState.inspectedHandCardUid = null;
  runState.isPartyDrawerOpen = true;
  runState.isLogViewOpen = false;

  showScreen(
    "screen-battle",
    isEndless ? `エンドレス WAVE ${waveNumber}` : `${runState.stage.name}`
  );
  renderBattleScreen();
}

// ==========================================
// 2. ウェーブクリア・カードパック開封（10枚中7枚ピック）
// ==========================================
export function openWaveClearPackScreen(
  customPackSize = null,
  customPickLimit = null,
  returnToShopAfter = false
) {
  const { runState } = appState;
  const waveNumber = runState.currentWaveIndex + 1;
  const isEndless = runState.mode === "endless";

  const packSize =
    customPackSize ?? (isEndless ? 10 + Math.floor((waveNumber - 1) / 2) * 2 : 10);
  const pickLimit =
    customPickLimit ?? (isEndless ? 7 + Math.floor((waveNumber - 1) / 2) : 7);

  const packCards = generateCardPack(packSize, Math.floor(waveNumber / 2));

  appState.currentPackState = {
    cards: packCards,
    selectedUids: new Set(),
    pickLimit,
    returnToShopAfter
  };

  showScreen("screen-pack", "カードパック開封");
  renderPackScreen();
}

function renderPackScreen() {
  const ps = appState.currentPackState;
  document.getElementById("pack-pick-max").textContent = ps.pickLimit;
  document.getElementById("pack-pick-remaining").textContent =
    ps.pickLimit - ps.selectedUids.size;

  const grid = document.getElementById("pack-cards-container");
  grid.innerHTML = "";

  for (const cardInst of ps.cards) {
    const isSelected = ps.selectedUids.has(cardInst.uid);
    const el = createCardElement(cardInst, {
      selected: isSelected,
      extraBadge: isSelected ? "獲得予定" : "",
      onClick: () => {
        if (ps.selectedUids.has(cardInst.uid)) {
          ps.selectedUids.delete(cardInst.uid);
        } else {
          if (ps.selectedUids.size >= ps.pickLimit) {
            alert(`選択できるのは最大 ${ps.pickLimit} 枚までです！`);
            return;
          }
          ps.selectedUids.add(cardInst.uid);
        }
        renderPackScreen();
      }
    });
    grid.appendChild(el);
  }

  renderPartyEditor("pack-party-editor", true);
}

export function handleFinishPackSelection() {
  const { saveData, runState, currentPackState: ps } = appState;
  if (!ps) return;

  for (const cardInst of ps.cards) {
    if (ps.selectedUids.has(cardInst.uid)) {
      saveData.ownedCards.push(cardInst);
      runState.stageObtainedCards.push(cardInst);
    }
  }
  persistSaveData();

  if (ps.returnToShopAfter) {
    appState.currentPackState = null;
    openIntermediateShopScreen();
    return;
  }

  appState.currentPackState = null;
  const completedWaveNum = runState.currentWaveIndex + 1;
  runState.currentWaveIndex += 1;

  if (
    runState.mode === "normal" &&
    runState.currentWaveIndex >= runState.stage.waves.length
  ) {
    openResultScreen(true);
    return;
  }

  if (completedWaveNum % 2 === 0) {
    openIntermediateShopScreen();
  } else {
    launchCurrentWaveBattle();
  }
}

// ==========================================
// 3. 2ウェーブごとの中間ショップ
// ==========================================
function openIntermediateShopScreen() {
  const waveNum = appState.runState.currentWaveIndex;
  appState.currentShopState = {
    rerollCost: 50,
    weapons: generateShopWeapons(3, waveNum),
    packs: [
      { id: "pack_std", name: "標準カードパック (10枚開封/7枚選択)", size: 10, pick: 7, price: 120 },
      { id: "pack_hi", name: "増量カードパック (14枚開封/9枚選択)", size: 14, pick: 9, price: 220 }
    ],
    mercenaries: pickShopMercenaries(2)
  };

  showScreen("screen-shop", "中間ショップ");
  renderShopScreen();
}

function pickShopMercenaries(count = 2) {
  const candidates = ALLIES.filter(
    a => !appState.runState.partyAllyIds.includes(a.id)
  );
  const pool = candidates.length > 0 ? candidates : ALLIES;
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}

export function handleShopReroll() {
  const { saveData, runState, currentShopState: ss } = appState;
  if (!ss || saveData.gold < ss.rerollCost) return;

  saveData.gold -= ss.rerollCost;
  ss.rerollCost += 25;
  ss.weapons = generateShopWeapons(3, runState.currentWaveIndex);
  ss.mercenaries = pickShopMercenaries(2);
  persistSaveData();
  renderShopScreen();
}

function renderShopScreen() {
  const { saveData, runState, currentShopState: ss } = appState;
  document.getElementById("reroll-cost").textContent = ss.rerollCost;
  document.getElementById("btn-shop-reroll").disabled = saveData.gold < ss.rerollCost;

  const wList = document.getElementById("shop-weapons-list");
  wList.innerHTML = "";
  ss.weapons.forEach((wpn, idx) => {
    const row = document.createElement("div");
    row.className = "shop-item-card";
    row.innerHTML = `
      <div>
        <div>${getElementBadgeHtml(wpn.element)} <strong>${wpn.name}</strong> (${wpn.rarity})</div>
        <div class="sub-text" style="margin:3px 0 0 0;">${formatWeaponStats(wpn)}</div>
      </div>
      <button class="btn btn-accent btn-small" ${wpn.sold || saveData.gold < wpn.price ? "disabled" : ""}>
        ${wpn.sold ? "購入済" : `${wpn.price} G`}
      </button>
    `;
    row.querySelector("button").addEventListener("click", () => {
      if (wpn.sold || saveData.gold < wpn.price) return;
      saveData.gold -= wpn.price;
      saveData.ownedWeapons.push(createWeaponInstance(wpn.id));
      ss.weapons[idx] = { ...wpn, sold: true };
      persistSaveData();
      renderShopScreen();
    });
    wList.appendChild(row);
  });

  const pList = document.getElementById("shop-packs-list");
  pList.innerHTML = "";
  ss.packs.forEach(pk => {
    const row = document.createElement("div");
    row.className = "shop-item-card";
    row.innerHTML = `
      <div>
        <strong>${pk.name}</strong>
        <div class="sub-text" style="margin:3px 0 0 0;">購入すると即座に開封＆デッキ入れ替え可能</div>
      </div>
      <button class="btn btn-primary btn-small" ${saveData.gold < pk.price ? "disabled" : ""}>
        ${pk.price} G
      </button>
    `;
    row.querySelector("button").addEventListener("click", () => {
      if (saveData.gold < pk.price) return;
      saveData.gold -= pk.price;
      persistSaveData();
      openWaveClearPackScreen(pk.size, pk.pick, true);
    });
    pList.appendChild(row);
  });

  const mList = document.getElementById("shop-mercenaries-list");
  mList.innerHTML = "";
  ss.mercenaries.forEach((ally, idx) => {
    const alreadyInParty = runState.partyAllyIds.includes(ally.id);
    const partyFull = runState.partyAllyIds.length >= 4;
    const row = document.createElement("div");
    row.className = "shop-item-card";
    row.innerHTML = `
      <div>
        <div>${getElementBadgeHtml(ally.element)} <strong>${ally.name}</strong></div>
        <div class="sub-text" style="margin:3px 0 0 0;">${formatStatsShort(ally.baseStats)}</div>
      </div>
      <button class="btn btn-accent btn-small" ${ally.hired || alreadyInParty || partyFull || saveData.gold < ally.hireCost ? "disabled" : ""}>
        ${ally.hired || alreadyInParty ? "雇用済" : partyFull ? "満員" : `${ally.hireCost} G`}
      </button>
    `;
    row.querySelector("button").addEventListener("click", () => {
      if (ally.hired || alreadyInParty || partyFull || saveData.gold < ally.hireCost) return;
      saveData.gold -= ally.hireCost;
      if (!saveData.unlockedAllyIds.includes(ally.id)) {
        saveData.unlockedAllyIds.push(ally.id);
        saveData.allyStates[ally.id] = createAllyState(ally.id);
      }
      runState.partyAllyIds.push(ally.id);
      ss.mercenaries[idx] = { ...ally, hired: true };
      persistSaveData();
      renderShopScreen();
    });
    mList.appendChild(row);
  });
}

// ==========================================
// 4. リザルト＆持ち帰りカード選択
// ==========================================
export function openResultScreen(isVictory) {
  const { saveData, runState } = appState;
  const isEndless = runState.mode === "endless";
  showScreen("screen-result", "リザルト");

  const titleEl = document.getElementById("result-title");
  const rankEl = document.getElementById("result-rank");
  const detailEl = document.getElementById("result-turn-detail");
  const goldEl = document.getElementById("result-gold");
  const dropEl = document.getElementById("result-dropped-weapons");
  const carrySection = document.getElementById("carryover-section");

  if (isEndless) {
    const reachedWave = runState.currentWaveIndex;
    if (reachedWave > saveData.endlessBestWave) {
      saveData.endlessBestWave = reachedWave;
    }
    titleEl.textContent = `ENDLESS RESULT - ${reachedWave} WAVE 突破！`;
    rankEl.textContent = reachedWave >= 10 ? "S" : reachedWave >= 6 ? "A" : "B";
    detailEl.textContent = `突破ウェーブ数: ${reachedWave} ／ 合計ターン: ${runState.totalTurnsUsed}`;
    goldEl.textContent = runState.earnedGold;
    dropEl.innerHTML = `<p class="sub-text">エンドレスモードで獲得したカードはすべて倉庫に保存されました。</p>`;
    carrySection.classList.add("hidden");
    persistSaveData();
    return;
  }

  if (!isVictory) {
    titleEl.textContent = "STAGE FAILED...（敗北・ターン制限）";
    rankEl.textContent = "-";
    detailEl.textContent = `到達ウェーブ: ${runState.currentWaveIndex + 1} / ${runState.stage.waves.length}`;
    goldEl.textContent = runState.earnedGold;
    dropEl.innerHTML = "";
    carrySection.classList.add("hidden");
    cleanupNonCarriedCards([]);
    persistSaveData();
    return;
  }

  const stage = runState.stage;
  saveData.gold += stage.baseGoldReward;
  runState.earnedGold += stage.baseGoldReward;

  const rank = evaluateStageRank(runState.totalTurnsUsed, stage.rankCriteria);
  const prevRecord = saveData.stageRecords[stage.id];
  const rankOrder = { S: 4, A: 3, B: 2, C: 1 };
  const bestRank =
    prevRecord && rankOrder[prevRecord.bestRank] > rankOrder[rank]
      ? prevRecord.bestRank
      : rank;

  saveData.stageRecords[stage.id] = { cleared: true, bestRank };

  const droppedMasters = [];
  if (stage.dropWeaponIds && stage.dropWeaponIds.length > 0) {
    const pickedId =
      stage.dropWeaponIds[Math.floor(Math.random() * stage.dropWeaponIds.length)];
    const wInst = createWeaponInstance(pickedId);
    if (wInst) {
      saveData.ownedWeapons.push(wInst);
      droppedMasters.push(getWeaponMaster(pickedId));
    }
  }

  titleEl.textContent = `STAGE CLEAR! - ${stage.name}`;
  rankEl.textContent = rank;
  detailEl.textContent = `合計経過ターン: ${runState.totalTurnsUsed}ターン（S基準: ${stage.rankCriteria.S}ターン以内）`;
  goldEl.textContent = runState.earnedGold;
  dropEl.innerHTML = droppedMasters
    .map(w => `<p>ドロップ装備: <strong>${w.name}</strong> (${ELEMENT_LABELS[w.element]} / スロット${w.slots})</p>`)
    .join("");

  appState.carryoverSelection = new Set();
  carrySection.classList.remove("hidden");
  document.getElementById("carryover-max").textContent = stage.carryOverLimit;
  renderCarryoverCards();
  persistSaveData();
}

function renderCarryoverCards() {
  const { saveData, runState, carryoverSelection } = appState;
  const limit = runState.stage.carryOverLimit;
  document.getElementById("carryover-selected-count").textContent =
    carryoverSelection.size;

  const list = document.getElementById("carryover-cards-list");
  list.innerHTML = "";

  if (runState.stageObtainedCards.length === 0) {
    list.innerHTML = `<p class="sub-text">このステージで新たに獲得したカードはありません。</p>`;
    return;
  }

  for (const cardInst of runState.stageObtainedCards) {
    if (!saveData.ownedCards.some(c => c.uid === cardInst.uid)) continue;

    const isSelected = carryoverSelection.has(cardInst.uid);
    const el = createCardElement(cardInst, {
      selected: isSelected,
      extraBadge: isSelected ? "持ち帰り決定" : "",
      onClick: () => {
        if (carryoverSelection.has(cardInst.uid)) {
          carryoverSelection.delete(cardInst.uid);
        } else {
          if (carryoverSelection.size >= limit) {
            alert(`持ち帰りできるカードは最大 ${limit} 枚までです！`);
            return;
          }
          carryoverSelection.add(cardInst.uid);
        }
        renderCarryoverCards();
      }
    });
    list.appendChild(el);
  }
}

function cleanupNonCarriedCards(keptUids) {
  const { saveData, runState } = appState;
  const obtainedUids = new Set(runState.stageObtainedCards.map(c => c.uid));
  const keptSet = new Set(keptUids);
  const removeSet = new Set([...obtainedUids].filter(uid => !keptSet.has(uid)));

  if (removeSet.size === 0) return;

  saveData.ownedCards = saveData.ownedCards.filter(c => !removeSet.has(c.uid));

  for (const w of saveData.ownedWeapons) {
    w.insertedCardUids = (w.insertedCardUids || []).filter(uid => !removeSet.has(uid));
  }
  for (const aState of Object.values(saveData.allyStates)) {
    aState.equippedCardUids = (aState.equippedCardUids || []).filter(
      uid => !removeSet.has(uid)
    );
  }
}

export function handleReturnHome(onReturnDone) {
  const { runState, carryoverSelection } = appState;
  if (runState && runState.mode === "normal") {
    cleanupNonCarriedCards([...carryoverSelection]);
    persistSaveData();
  }
  appState.runState = null;
  if (onReturnDone) onReturnDone();
}
