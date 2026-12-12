// ==========================================
// ui_flow.js : 画面遷移・モーダル・パック連続めくり演出・リザルト＆持ち帰り選択（+10枚＆使用済対応）
// ==========================================

import {
  generatePackCards,
  createCardElement,
  resolveCard,
  formatPlusText,
  formatMinusText
} from "./card.js";

import {
  getElementBadgeHtml,
  getRoleBadgeHtml
} from "./character.js";

import {
  resolveEquipment,
  formatWeaponStats
} from "./weapon.js";

import {
  appState,
  EQUIP_SLOT_KEYS,
  EQUIP_SLOT_LABELS,
  getMaxSocketsPerEquipment,
  getCurrentPackDrawCount,
  persistSaveData,
  clearSuspendedBattleRun,
  getAllEquippedCardUids,
  getAllEquippedEquipmentUids,
  getAllyEquippedItem
} from "./state.js";

import {
  recordRunAcquiredCard
} from "./system.js";

let isFlowStaticEventsBound = false;
let currentFinishPackCallback = null;
let currentReturnHomeCallback = null;

/**
 * 上部ヘッダーの所持金・所持カード枚数を最新化
 */
export function syncGlobalHeaderStats() {
  const { saveData } = appState;
  if (!saveData) return;
  const goldEl = document.getElementById("player-gold");
  const countEl = document.getElementById("total-cards-count");
  if (goldEl) goldEl.textContent = saveData.gold ?? 0;
  if (countEl) countEl.textContent = (saveData.ownedCards || []).length;
}

/**
 * アクティブ画面の切り替え
 */
export function switchScreen(screenId, badgeText = "") {
  document.querySelectorAll(".screen").forEach(el => {
    el.classList.remove("active");
  });
  const target = document.getElementById(screenId);
  if (target) {
    target.classList.add("active");
  }

  const badge = document.getElementById("mode-badge");
  if (badge && badgeText) {
    badge.textContent = badgeText;
  }

  syncGlobalHeaderStats();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/**
 * 汎用モーダルを開く
 */
export function openModal(title, renderBodyFn) {
  ensureFlowStaticEvents();

  const overlay = document.getElementById("modal-overlay");
  const titleEl = document.getElementById("modal-title");
  const bodyEl = document.getElementById("modal-body");
  if (!overlay || !titleEl || !bodyEl) return;

  titleEl.textContent = title;
  bodyEl.innerHTML = "";
  if (typeof renderBodyFn === "function") {
    renderBodyFn(bodyEl);
  }
  overlay.classList.remove("hidden");
}

/**
 * 汎用モーダルを閉じる
 */
export function closeModal() {
  const overlay = document.getElementById("modal-overlay");
  const bodyEl = document.getElementById("modal-body");
  if (overlay) overlay.classList.add("hidden");
  if (bodyEl) bodyEl.innerHTML = "";
}

/**
 * フロー系静的イベントの初期化
 */
function ensureFlowStaticEvents() {
  if (isFlowStaticEventsBound) return;

  const modalOverlay = document.getElementById("modal-overlay");
  modalOverlay?.addEventListener("click", e => {
    if (e.target === modalOverlay) closeModal();
  });

  document.getElementById("btn-close-modal")?.addEventListener("click", () => {
    closeModal();
  });

  document.getElementById("btn-finish-pack")?.addEventListener("click", () => {
    if (appState.runState) {
      appState.runState.currentPackCards = null;
    }
    if (typeof currentFinishPackCallback === "function") {
      currentFinishPackCallback();
    } else {
      window.dispatchEvent(new CustomEvent("pack-finished"));
    }
  });

  document.getElementById("btn-return-home")?.addEventListener("click", () => {
    finalizeCarryoverAndReturnHome();
  });

  isFlowStaticEventsBound = true;
}

// ==========================================
// 1. ウェーブクリア・カードパック開封画面（バババババッ！連続高速めくり演出）
// ==========================================

export function openWavePackScreen({ onFinishPack } = {}) {
  const { saveData, runState } = appState;
  if (!saveData || !runState) return;

  ensureFlowStaticEvents();
  if (typeof onFinishPack === "function") {
    currentFinishPackCallback = onFinishPack;
  }

  const baseLuck = saveData.upgrades?.luckLevel || 0;
  const hardBonus = runState.difficulty === "hard" ? 2 : 0;
  const drawCount = getCurrentPackDrawCount();
  const drawnCards = generatePackCards(drawCount, baseLuck + hardBonus);

  saveData.ownedCards.push(...drawnCards);
  for (const c of drawnCards) {
    recordRunAcquiredCard(c);
  }
  runState.currentPackCards = drawnCards;
  runState.shouldAnimatePackFlip = true;

  persistSaveData();
  switchScreen("screen-pack", `WAVE ${runState.battleState?.waveNumber || 1} クリア報酬パック`);
  renderPackScreen();
}

export function renderPackScreen() {
  const { runState } = appState;
  if (!runState) return;

  const packCards = runState.currentPackCards || [];
  const totalCountEl = document.getElementById("pack-total-count");
  if (totalCountEl) totalCountEl.textContent = packCards.length;

  const container = document.getElementById("pack-cards-container");
  if (container) {
    container.innerHTML = "";
    const animateNow = Boolean(runState.shouldAnimatePackFlip);
    runState.shouldAnimatePackFlip = false;

    packCards.forEach((cInst, idx) => {
      const resolved = resolveCard(cInst);
      if (!resolved) return;
      const wrapper = document.createElement("div");
      wrapper.className = animateNow
        ? "pack-card-flip-wrapper is-dealing"
        : "pack-card-flip-wrapper";
      wrapper.style.setProperty("--deal-idx", String(idx));

      const cardEl = createCardElement(cInst);
      wrapper.appendChild(cardEl);
      container.appendChild(wrapper);
    });

    // 再めくり演出ボタンをコンテナ直下に配置
    let replayRow = document.getElementById("pack-replay-flip-row");
    if (!replayRow && container.parentElement) {
      replayRow = document.createElement("div");
      replayRow.id = "pack-replay-flip-row";
      replayRow.style.cssText = "display:flex; justify-content:flex-end; margin-bottom:10px;";
      replayRow.innerHTML = `
        <button type="button" class="btn btn-small btn-secondary" id="btn-replay-pack-flip">
          ⚡ もう一度めくる演出を見る
        </button>
      `;
      container.insertAdjacentElement("afterend", replayRow);
      replayRow.querySelector("#btn-replay-pack-flip")?.addEventListener("click", () => {
        runState.shouldAnimatePackFlip = true;
        renderPackScreen();
      });
    }
  }

  const partyEditor = document.getElementById("pack-party-editor");
  const partyAllies = runState.battleState?.allies || [];
  if (partyEditor) {
    renderPartyGearEditor(partyEditor, partyAllies, () => {
      syncGlobalHeaderStats();
      renderPackScreen();
    });
  }
}

export function renderPartyGearEditor(containerEl, alliesList, onUpdated) {
  const { saveData } = appState;
  if (!containerEl || !saveData) return;

  const maxSockets = getMaxSocketsPerEquipment();
  containerEl.innerHTML = "";

  for (const ally of alliesList) {
    const allyId = ally.allyId || ally.id;
    if (!saveData.allyLoadouts) saveData.allyLoadouts = {};
    if (!saveData.allyLoadouts[allyId]) {
      saveData.allyLoadouts[allyId] = {
        weapon: null,
        helmet: null,
        necklace: null,
        ring: null,
        charCardUids: []
      };
    }
    const loadout = saveData.allyLoadouts[allyId];

    const cardBox = document.createElement("div");
    cardBox.className = "detail-chip";
    cardBox.style.padding = "12px";

    const fourSlotsHtml = EQUIP_SLOT_KEYS.map(slotKey => {
      const slotLabel = EQUIP_SLOT_LABELS[slotKey];
      const eqInst = getAllyEquippedItem(allyId, slotKey);
      const resEq = resolveEquipment(eqInst);

      if (!resEq) {
        return `
          <div class="equip-slot-card">
            <div class="equip-slot-header">
              <strong>[${slotLabel}] 未装備</strong>
              <button class="btn btn-small btn-primary btn-change-equip" data-ally="${allyId}" data-slot="${slotKey}">
                装備する
              </button>
            </div>
            <div class="sub-text" style="margin:0; font-size:0.74rem;">装備なし（スロット 0/${maxSockets}）</div>
          </div>
        `;
      }

      const socketedCardsHtml = resEq.socketedCardUids
        .map(cUid => {
          const cInst = saveData.ownedCards.find(c => c.uid === cUid);
          const rc = resolveCard(cInst);
          if (!rc) return "";
          return `<span class="socket-pill">${getElementBadgeHtml(rc.element)} ${rc.name} (${rc.rarity})</span>`;
        })
        .join("");

      return `
        <div class="equip-slot-card">
          <div class="equip-slot-header">
            <span>
              <strong>[${slotLabel}]</strong>
              ${getElementBadgeHtml(resEq.element)}
              <strong>${resEq.name}</strong> (${resEq.rarity})
            </span>
            <div style="display:flex; gap:4px;">
              <button class="btn btn-small btn-secondary btn-change-equip" data-ally="${allyId}" data-slot="${slotKey}">変更</button>
              <button class="btn btn-small btn-accent btn-edit-sockets" data-ally="${allyId}" data-slot="${slotKey}">
                カード(${resEq.socketedCardUids.length}/${maxSockets})
              </button>
            </div>
          </div>
          <div class="sub-text" style="margin:2px 0 0 0; font-size:0.74rem;">${formatWeaponStats(resEq)}</div>
          <div class="socket-chip-row">
            ${socketedCardsHtml || `<span class="sub-text" style="margin:0; font-size:0.72rem;">挿入カードなし</span>`}
          </div>
        </div>
      `;
    }).join("");

    const charCardBadges = (loadout.charCardUids || [])
      .map(cUid => {
        const cInst = saveData.ownedCards.find(c => c.uid === cUid);
        const rc = resolveCard(cInst);
        if (!rc) return "";
        return `<span class="socket-pill">${getElementBadgeHtml(rc.element)} ${rc.name} (${rc.rarity})</span>`;
      })
      .join("");

    cardBox.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:6px;">
        <div>
          ${getElementBadgeHtml(ally.element)}
          <strong style="font-size:0.98rem;">${ally.name}</strong>
          ${getRoleBadgeHtml(ally.role)}
        </div>
        <button class="btn btn-small btn-secondary btn-edit-char-cards" data-ally="${allyId}">
          キャラ枠カード編集 (${(loadout.charCardUids || []).length}/2)
        </button>
      </div>

      <div class="four-equip-grid">${fourSlotsHtml}</div>

      <div style="margin-top:6px; display:flex; align-items:center; flex-wrap:wrap; gap:6px; font-size:0.76rem;">
        <span style="color:#93c5fd; font-weight:bold;">キャラ枠カード:</span>
        ${charCardBadges || `<span class="sub-text" style="margin:0;">なし</span>`}
      </div>
    `;

    cardBox.querySelectorAll(".btn-change-equip").forEach(btn => {
      btn.addEventListener("click", () => {
        openEquipmentSelectModal(btn.dataset.ally, btn.dataset.slot, onUpdated);
      });
    });

    cardBox.querySelectorAll(".btn-edit-sockets").forEach(btn => {
      btn.addEventListener("click", () => {
        openEquipmentSocketModal(btn.dataset.ally, btn.dataset.slot, onUpdated);
      });
    });

    cardBox.querySelectorAll(".btn-edit-char-cards").forEach(btn => {
      btn.addEventListener("click", () => {
        openCharCardSlotModal(btn.dataset.ally, onUpdated);
      });
    });

    containerEl.appendChild(cardBox);
  }
}

function openEquipmentSelectModal(allyId, slotKey, onUpdated) {
  const { saveData } = appState;
  const slotLabel = EQUIP_SLOT_LABELS[slotKey] || "装備";
  const loadout = saveData.allyLoadouts[allyId];
  const currentEqUid = loadout?.[slotKey] || null;
  const equippedElsewhere = getAllEquippedEquipmentUids();

  const candidates = (saveData.ownedEquipments || []).filter(eq => {
    const res = resolveEquipment(eq);
    if (!res || res.slot !== slotKey) return false;
    return eq.uid === currentEqUid || !equippedElsewhere.includes(eq.uid);
  });

  openModal(`${slotLabel}の変更`, bodyEl => {
    if (currentEqUid) {
      const unequipBtn = document.createElement("button");
      unequipBtn.className = "btn btn-danger btn-small";
      unequipBtn.textContent = `現在の${slotLabel}を外す`;
      unequipBtn.addEventListener("click", () => {
        loadout[slotKey] = null;
        persistSaveData();
        closeModal();
        if (onUpdated) onUpdated();
      });
      bodyEl.appendChild(unequipBtn);
    }

    if (candidates.length === 0) {
      const emptyMsg = document.createElement("p");
      emptyMsg.className = "sub-text";
      emptyMsg.textContent = `装備可能な${slotLabel}が倉庫にありません。`;
      bodyEl.appendChild(emptyMsg);
      return;
    }

    for (const eqInst of candidates) {
      const res = resolveEquipment(eqInst);
      const isCurrent = eqInst.uid === currentEqUid;
      const row = document.createElement("div");
      row.className = "detail-chip";
      row.style.cssText = "display:flex; justify-content:space-between; align-items:center; gap:8px;";
      row.innerHTML = `
        <div>
          ${getElementBadgeHtml(res.element)}
          <strong>${res.name}</strong> (${res.rarity})
          <div class="sub-text" style="margin:2px 0 0 0; font-size:0.76rem;">${formatWeaponStats(res)}</div>
        </div>
        <button class="btn btn-small ${isCurrent ? "btn-secondary" : "btn-primary"}" ${isCurrent ? "disabled" : ""}>
          ${isCurrent ? "装備中" : "これに装備変更"}
        </button>
      `;
      row.querySelector("button")?.addEventListener("click", () => {
        loadout[slotKey] = eqInst.uid;
        persistSaveData();
        closeModal();
        if (onUpdated) onUpdated();
      });
      bodyEl.appendChild(row);
    }
  });
}

function openEquipmentSocketModal(allyId, slotKey, onUpdated) {
  const { saveData } = appState;
  const eqInst = getAllyEquippedItem(allyId, slotKey);
  const resEq = resolveEquipment(eqInst);
  if (!eqInst || !resEq) return;

  const maxSockets = getMaxSocketsPerEquipment();
  const slotLabel = EQUIP_SLOT_LABELS[slotKey] || "装備";

  openModal(`${slotLabel}『${resEq.name}』のカード枠編集（最大${maxSockets}枠）`, bodyEl => {
    const curHeader = document.createElement("h4");
    curHeader.textContent = `挿入中のカード (${eqInst.socketedCardUids.length} / ${maxSockets})`;
    bodyEl.appendChild(curHeader);

    if (eqInst.socketedCardUids.length === 0) {
      const p = document.createElement("p");
      p.className = "sub-text";
      p.textContent = "挿入されているカードはありません。";
      bodyEl.appendChild(p);
    } else {
      for (const cUid of [...eqInst.socketedCardUids]) {
        const cInst = saveData.ownedCards.find(c => c.uid === cUid);
        const rc = resolveCard(cInst);
        if (!rc) continue;
        const row = document.createElement("div");
        row.className = "detail-chip";
        row.style.cssText = "display:flex; justify-content:space-between; align-items:center; gap:8px;";
        row.innerHTML = `
          <div>
            ${getElementBadgeHtml(rc.element)} <strong>${rc.name}</strong> (${rc.rarity})
            <div style="font-size:0.74rem; color:var(--plus-color);">${formatPlusText(rc.plus)}</div>
            <div style="font-size:0.74rem; color:#fda4af;">${formatMinusText(rc.minus)}</div>
          </div>
          <button class="btn btn-small btn-danger">取り外す</button>
        `;
        row.querySelector("button")?.addEventListener("click", () => {
          eqInst.socketedCardUids = eqInst.socketedCardUids.filter(id => id !== cUid);
          persistSaveData();
          if (onUpdated) onUpdated();
          openEquipmentSocketModal(allyId, slotKey, onUpdated);
        });
        bodyEl.appendChild(row);
      }
    }

    const addHeader = document.createElement("h4");
    addHeader.style.marginTop = "10px";
    addHeader.textContent = "挿入可能なカード（装備専用・汎用）";
    bodyEl.appendChild(addHeader);

    const equippedCardUids = getAllEquippedCardUids();
    const availableCards = saveData.ownedCards.filter(cInst => {
      if (equippedCardUids.includes(cInst.uid)) return false;
      const rc = resolveCard(cInst);
      return rc && (rc.category === "weapon" || rc.category === "general");
    });

    if (availableCards.length === 0) {
      const p = document.createElement("p");
      p.className = "sub-text";
      p.textContent = "挿入可能な未装備カードがありません。";
      bodyEl.appendChild(p);
      return;
    }

    const isFull = eqInst.socketedCardUids.length >= maxSockets;
    for (const cInst of availableCards) {
      const rc = resolveCard(cInst);
      const row = document.createElement("div");
      row.className = "detail-chip";
      row.style.cssText = "display:flex; justify-content:space-between; align-items:center; gap:8px;";
      row.innerHTML = `
        <div>
          ${getElementBadgeHtml(rc.element)} <strong>${rc.name}</strong> (${rc.rarity})
          <div style="font-size:0.74rem; color:var(--plus-color);">${formatPlusText(rc.plus)}</div>
          <div style="font-size:0.74rem; color:#fda4af;">${formatMinusText(rc.minus)}</div>
        </div>
        <button class="btn btn-small btn-primary" ${isFull ? "disabled" : ""}>
          ${isFull ? "枠満杯" : "挿入する"}
        </button>
      `;
      row.querySelector("button")?.addEventListener("click", () => {
        if (eqInst.socketedCardUids.length >= maxSockets) return;
        eqInst.socketedCardUids.push(cInst.uid);
        persistSaveData();
        if (onUpdated) onUpdated();
        openEquipmentSocketModal(allyId, slotKey, onUpdated);
      });
      bodyEl.appendChild(row);
    }
  });
}

function openCharCardSlotModal(allyId, onUpdated) {
  const { saveData } = appState;
  const loadout = saveData.allyLoadouts[allyId];
  if (!loadout) return;
  if (!Array.isArray(loadout.charCardUids)) loadout.charCardUids = [];

  const maxCharSlots = 2;

  openModal(`キャラクター専用カード枠（最大${maxCharSlots}枠）`, bodyEl => {
    const curHeader = document.createElement("h4");
    curHeader.textContent = `セット中のカード (${loadout.charCardUids.length} / ${maxCharSlots})`;
    bodyEl.appendChild(curHeader);

    for (const cUid of [...loadout.charCardUids]) {
      const cInst = saveData.ownedCards.find(c => c.uid === cUid);
      const rc = resolveCard(cInst);
      if (!rc) continue;
      const row = document.createElement("div");
      row.className = "detail-chip";
      row.style.cssText = "display:flex; justify-content:space-between; align-items:center; gap:8px;";
      row.innerHTML = `
        <div>
          ${getElementBadgeHtml(rc.element)} <strong>${rc.name}</strong> (${rc.rarity})
          <div style="font-size:0.74rem; color:var(--plus-color);">${formatPlusText(rc.plus)}</div>
        </div>
        <button class="btn btn-small btn-danger">外す</button>
      `;
      row.querySelector("button")?.addEventListener("click", () => {
        loadout.charCardUids = loadout.charCardUids.filter(id => id !== cUid);
        persistSaveData();
        if (onUpdated) onUpdated();
        openCharCardSlotModal(allyId, onUpdated);
      });
      bodyEl.appendChild(row);
    }

    const addHeader = document.createElement("h4");
    addHeader.style.marginTop = "10px";
    addHeader.textContent = "セット可能なカード（キャラ専用・汎用）";
    bodyEl.appendChild(addHeader);

    const equippedCardUids = getAllEquippedCardUids();
    const available = saveData.ownedCards.filter(cInst => {
      if (equippedCardUids.includes(cInst.uid)) return false;
      const rc = resolveCard(cInst);
      return rc && (rc.category === "character" || rc.category === "general");
    });

    const isFull = loadout.charCardUids.length >= maxCharSlots;
    for (const cInst of available) {
      const rc = resolveCard(cInst);
      const row = document.createElement("div");
      row.className = "detail-chip";
      row.style.cssText = "display:flex; justify-content:space-between; align-items:center; gap:8px;";
      row.innerHTML = `
        <div>
          ${getElementBadgeHtml(rc.element)} <strong>${rc.name}</strong> (${rc.rarity})
          <div style="font-size:0.74rem; color:var(--plus-color);">${formatPlusText(rc.plus)}</div>
        </div>
        <button class="btn btn-small btn-primary" ${isFull ? "disabled" : ""}>
          ${isFull ? "枠満杯" : "セットする"}
        </button>
      `;
      row.querySelector("button")?.addEventListener("click", () => {
        if (loadout.charCardUids.length >= maxCharSlots) return;
        loadout.charCardUids.push(cInst.uid);
        persistSaveData();
        if (onUpdated) onUpdated();
        openCharCardSlotModal(allyId, onUpdated);
      });
      bodyEl.appendChild(row);
    }
  });
}

// ==========================================
// 2. ステージクリア・リザルト＆持ち帰り選択画面（+10枚＆使用済カード対応）
// ==========================================

function evaluateRunResult(runState, isVictory) {
  const totalTurns = runState.totalTurnsUsed || 1;
  const waveCleared = runState.battleState?.waveNumber || 1;
  const isEndless = Boolean(runState.isEndless);

  if (!isVictory) {
    return {
      rank: isEndless && waveCleared >= 5 ? "B" : "D",
      maxCarryover: (isEndless ? Math.min(5, Math.floor(waveCleared / 2)) : 1) + 10
    };
  }

  if (isEndless) {
    return {
      rank: waveCleared >= 10 ? "S+" : waveCleared >= 6 ? "S" : "A",
      maxCarryover: Math.min(6, 2 + Math.floor(waveCleared / 2)) + 10
    };
  }

  if (totalTurns <= 8) return { rank: "S", maxCarryover: 14 };
  if (totalTurns <= 12) return { rank: "A", maxCarryover: 13 };
  if (totalTurns <= 18) return { rank: "B", maxCarryover: 12 };
  return { rank: "C", maxCarryover: 11 };
}

export function openResultScreen({ isVictory = true, onReturnHome } = {}) {
  const { saveData, runState } = appState;
  if (!saveData || !runState) return;

  ensureFlowStaticEvents();
  if (typeof onReturnHome === "function") {
    currentReturnHomeCallback = onReturnHome;
  }

  clearSuspendedBattleRun();

  const { rank, maxCarryover } = evaluateRunResult(runState, isVictory);
  runState.resultMeta = {
    isVictory,
    rank,
    maxCarryover,
    selectedCarryoverUids: []
  };

  if (isVictory && runState.stageId && !runState.isEndless) {
    if (!Array.isArray(saveData.clearedStageIds)) {
      saveData.clearedStageIds = [];
    }
    if (!saveData.clearedStageIds.includes(runState.stageId)) {
      saveData.clearedStageIds.push(runState.stageId);
    }
  }

  // バトル中に消費したカードも含めて候補リスト化
  const candidateCards = runState.acquiredCardsThisRun || [];
  runState.resultMeta.selectedCarryoverUids = candidateCards
    .slice(0, maxCarryover)
    .map(c => c.uid);

  persistSaveData();
  switchScreen("screen-result", isVictory ? "STAGE CLEAR!" : "BATTLE RESULT");
  renderResultScreen();
}

export function renderResultScreen() {
  const { saveData, runState } = appState;
  if (!saveData || !runState || !runState.resultMeta) return;

  const { isVictory, rank, maxCarryover, selectedCarryoverUids } = runState.resultMeta;

  const titleEl = document.getElementById("result-title");
  if (titleEl) {
    titleEl.textContent = isVictory
      ? `${runState.battleState?.stageName || "ステージ"} CLEAR!`
      : "DEFEAT / 撤退リザルト";
  }

  const rankEl = document.getElementById("result-rank");
  if (rankEl) rankEl.textContent = rank;

  const turnEl = document.getElementById("result-turn-detail");
  if (turnEl) {
    turnEl.textContent = `合計経過ターン: ${runState.totalTurnsUsed || 0}ターン（到達WAVE: ${runState.battleState?.waveNumber || 1}）`;
  }

  const goldEl = document.getElementById("result-gold");
  if (goldEl) goldEl.textContent = runState.earnedGold || 0;

  const maxEl = document.getElementById("carryover-max");
  const countEl = document.getElementById("carryover-selected-count");
  if (maxEl) maxEl.textContent = maxCarryover;
  if (countEl) countEl.textContent = selectedCarryoverUids.length;

  const listEl = document.getElementById("carryover-cards-list");
  if (!listEl) return;
  listEl.innerHTML = "";

  // 使用済カードも含め、今回の探索で獲得・使用したカード全件を表示
  const candidateCards = runState.acquiredCardsThisRun || [];

  if (candidateCards.length === 0) {
    listEl.innerHTML = `<p class="sub-text">今回の探索で獲得・使用した持ち帰り対象カードはありません。</p>`;
    return;
  }

  for (const acq of candidateCards) {
    const liveInst = saveData.ownedCards.find(c => c.uid === acq.uid);
    const displayInst = liveInst || acq;
    const isConsumed = !liveInst || Boolean(acq.consumedInBattle);
    const isSelected = selectedCarryoverUids.includes(displayInst.uid);

    const cardEl = createCardElement(displayInst);
    cardEl.style.cursor = "pointer";

    if (isConsumed) {
      const usedTag = document.createElement("div");
      usedTag.className = "consumed-restore-badge";
      usedTag.textContent = "🔥 バトル使用済（持ち帰り復元可）";
      cardEl.appendChild(usedTag);
    }

    if (isSelected) {
      cardEl.classList.add("consume-checked");
      const badge = document.createElement("div");
      badge.className = "consume-tag";
      badge.textContent = isConsumed ? "✓ 復元して持ち帰り" : "✓ 持ち帰り選択中";
      cardEl.appendChild(badge);
    }

    cardEl.addEventListener("click", () => {
      const idx = selectedCarryoverUids.indexOf(displayInst.uid);
      if (idx !== -1) {
        selectedCarryoverUids.splice(idx, 1);
      } else if (selectedCarryoverUids.length < maxCarryover) {
        selectedCarryoverUids.push(displayInst.uid);
      } else {
        alert(`持ち帰り上限は ${maxCarryover} 枚までです。他のカードの選択を解除してください。`);
        return;
      }
      renderResultScreen();
    });

    listEl.appendChild(cardEl);
  }
}

function finalizeCarryoverAndReturnHome() {
  const { saveData, runState } = appState;
  if (saveData && runState && runState.resultMeta) {
    const keepSet = new Set(runState.resultMeta.selectedCarryoverUids || []);
    const allRunCards = runState.acquiredCardsThisRun || [];

    // 1. 持ち帰り選択されたカードのうち、バトル中に消費されたものは復元して手持ちへ戻す
    for (const acq of allRunCards) {
      if (keepSet.has(acq.uid)) {
        const alreadyOwned = saveData.ownedCards.some(c => c.uid === acq.uid);
        if (!alreadyOwned) {
          const restored = JSON.parse(JSON.stringify(acq));
          delete restored.consumedInBattle;
          saveData.ownedCards.push(restored);
        }
      }
    }

    // 2. 持ち帰り選択されなかった探索入手カードは手持ち・装備から除外
    const discardUids = new Set(
      allRunCards
        .map(c => c.uid)
        .filter(uid => !keepSet.has(uid))
    );

    if (discardUids.size > 0) {
      saveData.ownedCards = saveData.ownedCards.filter(c => !discardUids.has(c.uid));

      for (const eq of saveData.ownedEquipments || []) {
        if (Array.isArray(eq.socketedCardUids)) {
          eq.socketedCardUids = eq.socketedCardUids.filter(uid => !discardUids.has(uid));
        }
      }

      for (const loadout of Object.values(saveData.allyLoadouts || {})) {
        if (Array.isArray(loadout.charCardUids)) {
          loadout.charCardUids = loadout.charCardUids.filter(uid => !discardUids.has(uid));
        }
      }
    }

    persistSaveData();
  }

  appState.runState = null;

  if (typeof currentReturnHomeCallback === "function") {
    currentReturnHomeCallback();
  } else {
    switchScreen("screen-home", "拠点・出撃準備");
    window.dispatchEvent(new CustomEvent("return-home"));
  }
}
