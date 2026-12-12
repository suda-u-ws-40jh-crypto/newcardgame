// ==========================================
// ui_flow.js : モーダル制御・ヘッダー同期・装備スロット編集・WAVE勝利＆ステージクリア報酬（ゴールド確定加算）
// ==========================================

import {
  appState,
  EQUIP_SLOT_KEYS,
  EQUIP_SLOT_LABELS,
  persistSaveData,
  getAllEquippedCardUids,
  getAllyEquippedItem,
  getMaxSocketsPerEquipment,
  getCurrentPackDrawCount
} from "./state.js";

import {
  getElementBadgeHtml
} from "./character.js";

import {
  resolveCard,
  createCardElement,
  generateRandomCardInstance
} from "./card.js";

import {
  resolveEquipment,
  formatWeaponStats,
  generateDropEquipment
} from "./weapon.js";

import {
  generateWaveEnemies,
  registerEndlessTempCards,
  cleanupEndlessTempCards
} from "./system.js";

export function syncGlobalHeaderStats() {
  const { saveData } = appState;
  if (!saveData) return;

  const goldEl = document.getElementById("player-gold");
  const cardsCountEl = document.getElementById("total-cards-count");

  if (goldEl) {
    goldEl.textContent = String(Number(saveData.gold || 0));
  }
  if (cardsCountEl) {
    cardsCountEl.textContent = String((saveData.ownedCards || []).length);
  }
}

export function openModal(title, renderBodyFn, onCloseCallback = null) {
  const overlay = document.getElementById("modal-overlay");
  const titleEl = document.getElementById("modal-title");
  const bodyEl = document.getElementById("modal-body");
  const closeBtn = document.getElementById("btn-close-modal");

  if (!overlay || !bodyEl) return;

  if (titleEl) titleEl.textContent = title;
  bodyEl.innerHTML = "";
  overlay.classList.remove("hidden");

  const close = () => {
    overlay.classList.add("hidden");
    bodyEl.innerHTML = "";
    if (typeof onCloseCallback === "function") {
      onCloseCallback();
    }
  };

  if (closeBtn) {
    const newCloseBtn = closeBtn.cloneNode(true);
    closeBtn.parentNode.replaceChild(newCloseBtn, closeBtn);
    newCloseBtn.addEventListener("click", close);
  }

  if (typeof renderBodyFn === "function") {
    renderBodyFn(bodyEl, close);
  }
}

export function renderPartyGearEditor(container, partyAllies = [], onChanged = null) {
  const { saveData } = appState;
  if (!container || !saveData) return;

  const maxSockets = getMaxSocketsPerEquipment();

  if (partyAllies.length === 0) {
    container.innerHTML = `<p class="sub-text">出撃メンバーが選択されていません。</p>`;
    return;
  }

  container.innerHTML = partyAllies
    .map(char => {
      const allyId = char.id || char.allyId;
      const loadout = saveData.allyLoadouts?.[allyId] || {};
      const charCards = loadout.charCardUids || [];

      const slotsHtml = EQUIP_SLOT_KEYS.map(slotKey => {
        const eqInst = getAllyEquippedItem(allyId, slotKey);
        const resEq = resolveEquipment(eqInst);
        const socketCount = resEq ? (resEq.socketedCardUids || []).length : 0;

        return `
          <div style="background:rgba(15,23,42,0.75); border:1px solid rgba(148,163,184,0.22); border-radius:6px; padding:5px 7px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:4px;">
              <span style="font-size:0.72rem; color:#94a3b8;">${EQUIP_SLOT_LABELS[slotKey]}</span>
              <button type="button" class="btn btn-small btn-secondary btn-pick-equip"
                      data-ally-id="${allyId}" data-slot="${slotKey}"
                      style="padding:2px 6px; font-size:0.68rem;">
                変更
              </button>
            </div>
            <div style="font-size:0.76rem; font-weight:700; margin-top:2px;">
              ${resEq ? `${getElementBadgeHtml(resEq.element)}${resEq.name}` : `<span style="color:#64748b;">未装備</span>`}
            </div>
            ${
              resEq
                ? `<div style="display:flex; justify-content:space-between; align-items:center; margin-top:3px;">
                     <span style="font-size:0.68rem; color:#cbd5e1;">枠: ${socketCount}/${maxSockets}</span>
                     <button type="button" class="btn btn-small btn-primary btn-edit-eq-sockets"
                             data-eq-uid="${resEq.uid}"
                             style="padding:1px 6px; font-size:0.66rem;">
                       カード枠
                     </button>
                   </div>`
                : ""
            }
          </div>
        `;
      }).join("");

      return `
        <div class="detail-chip" style="margin-bottom:8px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
            <strong>${getElementBadgeHtml(char.element)} ${char.name} の装備・キャラカード枠</strong>
            <button type="button" class="btn btn-small btn-secondary btn-edit-char-cards" data-ally-id="${allyId}">
              キャラ専用枠 (${charCards.length}/${maxSockets})
            </button>
          </div>
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(145px, 1fr)); gap:6px;">
            ${slotsHtml}
          </div>
        </div>
      `;
    })
    .join("");

  container.querySelectorAll(".btn-pick-equip").forEach(btn => {
    btn.addEventListener("click", () => {
      openEquipmentPickerModal(btn.dataset.allyId, btn.dataset.slot, onChanged);
    });
  });

  container.querySelectorAll(".btn-edit-eq-sockets").forEach(btn => {
    btn.addEventListener("click", () => {
      openCardSocketModal({
        title: "装備カードスロット編集",
        targetType: "equipment",
        targetId: btn.dataset.eqUid,
        onChanged
      });
    });
  });

  container.querySelectorAll(".btn-edit-char-cards").forEach(btn => {
    btn.addEventListener("click", () => {
      openCardSocketModal({
        title: "キャラクター専用カード枠編集",
        targetType: "character",
        targetId: btn.dataset.allyId,
        onChanged
      });
    });
  });
}

function openEquipmentPickerModal(allyId, slotKey, onChanged) {
  const { saveData } = appState;
  const currentUid = saveData.allyLoadouts?.[allyId]?.[slotKey] || null;

  const equippedByOthers = new Set();
  for (const [otherId, ld] of Object.entries(saveData.allyLoadouts || {})) {
    if (otherId !== allyId && ld?.[slotKey]) {
      equippedByOthers.add(ld[slotKey]);
    }
  }

  const candidates = (saveData.ownedEquipments || []).filter(
    eq => eq.slot === slotKey && !equippedByOthers.has(eq.uid)
  );

  openModal(`${EQUIP_SLOT_LABELS[slotKey]} の装備選択`, (bodyEl, close) => {
    const unequipBtn = document.createElement("button");
    unequipBtn.type = "button";
    unequipBtn.className = "btn btn-small btn-danger";
    unequipBtn.style.marginBottom = "8px";
    unequipBtn.textContent = "装備を外す";
    unequipBtn.addEventListener("click", () => {
      saveData.allyLoadouts[allyId][slotKey] = null;
      persistSaveData();
      close();
      if (onChanged) onChanged();
    });
    bodyEl.appendChild(unequipBtn);

    if (candidates.length === 0) {
      const p = document.createElement("p");
      p.className = "sub-text";
      p.textContent = "装備可能なアイテムがありません。";
      bodyEl.appendChild(p);
      return;
    }

    for (const eq of candidates) {
      const resEq = resolveEquipment(eq);
      const isCurrent = eq.uid === currentUid;
      const row = document.createElement("div");
      row.className = "detail-chip";
      row.style.cssText = "display:flex; justify-content:space-between; align-items:center; gap:8px;";
      row.innerHTML = `
        <div>
          ${getElementBadgeHtml(resEq.element)} <strong>${resEq.name}</strong>
          <div class="sub-text" style="margin:2px 0 0 0; font-size:0.75rem;">${formatWeaponStats(resEq)}</div>
        </div>
        <button type="button" class="btn btn-small ${isCurrent ? "btn-secondary" : "btn-primary"}">
          ${isCurrent ? "装備中" : "装備する"}
        </button>
      `;
      row.querySelector("button")?.addEventListener("click", () => {
        saveData.allyLoadouts[allyId][slotKey] = eq.uid;
        persistSaveData();
        close();
        if (onChanged) onChanged();
      });
      bodyEl.appendChild(row);
    }
  });
}

function openCardSocketModal({ title, targetType, targetId, onChanged }) {
  const { saveData } = appState;
  const maxSockets = getMaxSocketsPerEquipment();

  let targetArray = [];
  if (targetType === "equipment") {
    const eq = (saveData.ownedEquipments || []).find(e => e.uid === targetId);
    if (!eq) return;
    if (!Array.isArray(eq.socketedCardUids)) eq.socketedCardUids = [];
    targetArray = eq.socketedCardUids;
  } else {
    const ld = saveData.allyLoadouts?.[targetId];
    if (!ld) return;
    if (!Array.isArray(ld.charCardUids)) ld.charCardUids = [];
    targetArray = ld.charCardUids;
  }

  const allEquipped = new Set(getAllEquippedCardUids());

  openModal(`${title}（最大 ${maxSockets} 枚）`, bodyEl => {
    const installedSection = document.createElement("div");
    installedSection.innerHTML = `<strong>装着中のカード（${targetArray.length} / ${maxSockets}）</strong>`;
    const installedGrid = document.createElement("div");
    installedGrid.className = "cards-grid";
    installedGrid.style.margin = "6px 0 12px 0";

    if (targetArray.length === 0) {
      installedGrid.innerHTML = `<p class="sub-text">装着中のカードはありません。</p>`;
    } else {
      for (const cUid of targetArray) {
        const cInst = saveData.ownedCards.find(c => c.uid === cUid);
        if (!cInst) continue;
        const wrap = document.createElement("div");
        wrap.appendChild(createCardElement(cInst));
        const rmBtn = document.createElement("button");
        rmBtn.type = "button";
        rmBtn.className = "btn btn-small btn-danger";
        rmBtn.style.cssText = "width:100%; margin-top:4px;";
        rmBtn.textContent = "外す";
        rmBtn.addEventListener("click", () => {
          const idx = targetArray.indexOf(cUid);
          if (idx !== -1) targetArray.splice(idx, 1);
          persistSaveData();
          if (onChanged) onChanged();
          openCardSocketModal({ title, targetType, targetId, onChanged });
        });
        wrap.appendChild(rmBtn);
        installedGrid.appendChild(wrap);
      }
    }
    installedSection.appendChild(installedGrid);
    bodyEl.appendChild(installedSection);

    const availSection = document.createElement("div");
    availSection.innerHTML = `<strong>倉庫の未装備カードから装着する</strong>`;
    const availGrid = document.createElement("div");
    availGrid.className = "cards-grid";
    availGrid.style.marginTop = "6px";

    const freeCards = (saveData.ownedCards || []).filter(c => !allEquipped.has(c.uid));
    if (freeCards.length === 0) {
      availGrid.innerHTML = `<p class="sub-text">装着できる未装備カードがありません。</p>`;
    } else {
      for (const cInst of freeCards) {
        const wrap = document.createElement("div");
        wrap.appendChild(createCardElement(cInst));
        const addBtn = document.createElement("button");
        addBtn.type = "button";
        addBtn.className = "btn btn-small btn-primary";
        addBtn.style.cssText = "width:100%; margin-top:4px;";
        addBtn.textContent = "装着する";
        addBtn.disabled = targetArray.length >= maxSockets;
        addBtn.addEventListener("click", () => {
          if (targetArray.length >= maxSockets) return;
          targetArray.push(cInst.uid);
          persistSaveData();
          if (onChanged) onChanged();
          openCardSocketModal({ title, targetType, targetId, onChanged });
        });
        wrap.appendChild(addBtn);
        availGrid.appendChild(wrap);
      }
    }
    availSection.appendChild(availGrid);
    bodyEl.appendChild(availSection);
  });
}

/**
 * WAVE勝利時の報酬パック開封・次WAVE進行フロー
 */
export function handleWaveVictoryFlow({ onNextWaveStarted, onStageAllCleared } = {}) {
  const { saveData, runState } = appState;
  if (!saveData || !runState || !runState.battleState) return;

  const bs = runState.battleState;
  const luckLv = Number(saveData.upgrades?.luckLevel || 0);
  const packCount = getCurrentPackDrawCount();

  // WAVE勝利カードパック生成
  const drawnCards = [];
  for (let i = 0; i < packCount; i++) {
    drawnCards.push(generateRandomCardInstance({ luckLevel: luckLv }));
  }
  saveData.ownedCards.push(...drawnCards);

  if (runState.isEndless) {
    registerEndlessTempCards(drawnCards);
  }

  persistSaveData();
  syncGlobalHeaderStats();

  const isLastWave = bs.totalWaves !== Infinity && bs.waveNumber >= bs.totalWaves;

  openModal(
    `🎉 WAVE ${bs.waveNumber} 突破！報酬パック開封（${drawnCards.length}枚獲得）`,
    (bodyEl, close) => {
      const info = document.createElement("p");
      info.className = "sub-text";
      info.innerHTML = runState.isEndless
        ? `現在の累計獲得ゴールド：<strong>${runState.earnedGold || 0} G</strong>（注意：エンドレス獲得カードは終了時に回収されます）`
        : `現在の累計獲得ゴールド：<strong>${runState.earnedGold || 0} G</strong>`;
      bodyEl.appendChild(info);

      const grid = document.createElement("div");
      grid.className = "cards-grid";
      drawnCards.forEach(c => grid.appendChild(createCardElement(c)));
      bodyEl.appendChild(grid);

      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "btn btn-primary btn-large";
      nextBtn.style.cssText = "width:100%; margin-top:12px;";
      nextBtn.textContent = isLastWave
        ? "🏆 ステージクリア報酬を受け取る"
        : `⚔️ WAVE ${bs.waveNumber + 1} へ進む`;

      nextBtn.addEventListener("click", () => {
        close();
        if (isLastWave) {
          if (typeof onStageAllCleared === "function") onStageAllCleared();
        } else {
          bs.waveNumber += 1;
          bs.turn = 1;
          bs.status = "ongoing";
          bs.enemies = generateWaveEnemies(bs.waveNumber, runState.isEndless, bs.maxTurns);

          for (const ally of bs.allies) {
            if (ally.currentHp > 0) {
              // WAVE間でHPを25%回復
              ally.currentHp = Math.min(ally.maxHp, ally.currentHp + Math.round(ally.maxHp * 0.25));
            }
            const plan = runState.plannedActions[ally.allyId];
            if (plan) {
              plan.targetEnemyUid = bs.enemies[0]?.uid || null;
              plan.tempCardUids = [];
            }
          }

          bs.logs.push({
            type: "flip",
            text: `⚔️ WAVE ${bs.waveNumber} 開始！（制限ターン：${bs.maxTurns}T）`
          });
          persistSaveData();
          if (typeof onNextWaveStarted === "function") onNextWaveStarted();
        }
      });

      bodyEl.appendChild(nextBtn);
    }
  );
}

/**
 * ステージ終了（勝利・敗北・撤退）時のゴールド精算＆拠点帰還
 */
export function finalizeRunAndReturnHome({ isVictory = false, onReturnHome } = {}) {
  const { saveData, runState } = appState;
  if (!saveData || !runState) {
    if (typeof onReturnHome === "function") onReturnHome();
    return;
  }

  const bs = runState.battleState;
  const luckLv = Number(saveData.upgrades?.luckLevel || 0);

  let clearBonusGold = 0;
  let droppedEquip = null;
  let removedEndlessCount = 0;

  if (runState.isEndless) {
    removedEndlessCount = cleanupEndlessTempCards();
  }

  if (isVictory) {
    // ステージクリア確定ボーナスゴールドを加算
    clearBonusGold = 120 + Number(bs?.waveNumber || 1) * 35;
    saveData.gold = Number(saveData.gold || 0) + clearBonusGold;
    runState.earnedGold = Number(runState.earnedGold || 0) + clearBonusGold;

    if (runState.stageId && !saveData.clearedStageIds.includes(runState.stageId)) {
      saveData.clearedStageIds.push(runState.stageId);
    }

    // ステージクリア確定装備ドロップ
    droppedEquip = generateDropEquipment({
      waveNumber: Number(bs?.waveNumber || 1),
      isStageClear: true,
      luckLevel: luckLv
    });
    saveData.ownedEquipments.push(droppedEquip);
  }

  // 中断データをクリアして確実に保存＆ヘッダー反映
  saveData.suspendedRun = null;
  appState.runState = null;
  persistSaveData();
  syncGlobalHeaderStats();

  openModal(
    isVictory ? "🏆 STAGE CLEAR! 探索リザルト" : "🏳️ 探索終了リザルト",
    (bodyEl, close) => {
      bodyEl.innerHTML = `
        <div class="detail-chip" style="border-color:${isVictory ? "#f59e0b" : "#64748b"};">
          <div style="font-size:1rem; margin-bottom:6px;">
            💰 今回の獲得ゴールド合計： <strong style="color:#fde047; font-size:1.15rem;">+${runState.earnedGold || 0} G</strong>
            ${isVictory ? `<span class="sub-text" style="margin-left:6px;">（うちクリアボーナス +${clearBonusGold} G）</span>` : ""}
          </div>
          <div style="font-size:0.88rem; color:#cbd5e1;">
            現在の所持ゴールド： <strong style="color:#fbbf24;">${saveData.gold} G</strong>
          </div>
          ${
            droppedEquip
              ? `<div style="margin-top:8px; padding-top:8px; border-top:1px solid rgba(148,163,184,0.2);">
                   🛡️ クリア報酬装備獲得： <strong>${droppedEquip.name}</strong>（${formatWeaponStats(droppedEquip)}）
                 </div>`
              : ""
          }
          ${
            removedEndlessCount > 0
              ? `<div style="margin-top:6px; color:#fda4af; font-size:0.82rem;">
                   ♾️ エンドレス一時カード ${removedEndlessCount} 枚はルールにより回収されました。
                 </div>`
              : ""
          }
        </div>
      `;

      const returnBtn = document.createElement("button");
      returnBtn.type = "button";
      returnBtn.className = "btn btn-primary btn-large";
      returnBtn.style.cssText = "width:100%; margin-top:10px;";
      returnBtn.textContent = "🏠 拠点へ戻る";
      returnBtn.addEventListener("click", () => {
        close();
        syncGlobalHeaderStats();
        if (typeof onReturnHome === "function") onReturnHome();
      });
      bodyEl.appendChild(returnBtn);
    },
    () => {
      syncGlobalHeaderStats();
      if (typeof onReturnHome === "function") onReturnHome();
    }
  );
}
