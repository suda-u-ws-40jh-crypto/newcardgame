// ==========================================
// ui_flow.js : モーダル・装備カード挿入(10枚ページング&検索)・WAVE/ステージクリア報酬(装備ドロップ&エンドレス持ち帰り制限)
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
  groupCardsIntoStacks,
  paginateItems,
  filterCardStacks,
  generateRandomCardInstance
} from "./card.js";

import {
  resolveEquipment,
  formatWeaponStats,
  generateDropEquipment
} from "./weapon.js";

import {
  registerEndlessTempCards,
  cleanupEndlessTempCards,
  generateWaveEnemies
} from "./system.js";

/**
 * グローバルヘッダー（所持ゴールド・カード数）の同期
 */
export function syncGlobalHeaderStats() {
  const { saveData } = appState;
  if (!saveData) return;

  const goldEl = document.getElementById("header-gold") || document.getElementById("gold-display");
  if (goldEl) {
    goldEl.textContent = `${saveData.gold || 0} G`;
  }

  const cardCountEl = document.getElementById("header-card-count");
  if (cardCountEl) {
    cardCountEl.textContent = `${(saveData.ownedCards || []).length} 枚`;
  }
}

/**
 * 汎用モーダル表示
 */
export function openModal(title, renderBodyFn, onCloseCallback = null) {
  let overlay = document.getElementById("modal-overlay");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "modal-overlay";
    document.body.appendChild(overlay);
  }

  overlay.classList.remove("hidden");
  overlay.style.display = "flex";
  overlay.innerHTML = `
    <div class="modal-box" id="modal-content">
      <div class="modal-header">
        <h3 style="margin:0;">${title}</h3>
        <button type="button" class="btn btn-small btn-secondary" id="btn-close-modal">✕ 閉じる</button>
      </div>
      <div id="modal-body-slot"></div>
    </div>
  `;

  const close = () => {
    overlay.style.display = "none";
    overlay.classList.add("hidden");
    if (typeof onCloseCallback === "function") onCloseCallback();
  };

  overlay.querySelector("#btn-close-modal")?.addEventListener("click", close);
  const bodySlot = overlay.querySelector("#modal-body-slot");
  if (bodySlot && typeof renderBodyFn === "function") {
    renderBodyFn(bodySlot, close);
  }
}

export function closeModal() {
  const overlay = document.getElementById("modal-overlay");
  if (overlay) {
    overlay.style.display = "none";
    overlay.classList.add("hidden");
  }
}

/**
 * 装備装着後の実効ステータスを正常計算（重複加算なし・イミュータブル）
 */
export function calculatePreviewAllyGearStats(allyMaster) {
  const { saveData } = appState;
  const allyId = allyMaster.id || allyMaster.allyId;
  const base = allyMaster.baseStats || { physAtk: 20, specAtk: 20, physDef: 15, specDef: 15, speed: 20 };

  const stats = {
    physAtk: Number(base.physAtk || 0),
    specAtk: Number(base.specAtk || 0),
    physDef: Number(base.physDef || 0),
    specDef: Number(base.specDef || 0),
    speed: Number(base.speed || 0)
  };

  const uniqueCardUids = new Set();
  const loadout = saveData?.allyLoadouts?.[allyId];

  if (loadout) {
    for (const cUid of loadout.charCardUids || []) {
      uniqueCardUids.add(cUid);
    }
    for (const slotKey of EQUIP_SLOT_KEYS) {
      const eqInst = getAllyEquippedItem(allyId, slotKey);
      const resEq = resolveEquipment(eqInst);
      if (!resEq) continue;
      stats.physAtk += resEq.physAtk;
      stats.specAtk += resEq.specAtk;
      stats.physDef += resEq.physDef;
      stats.specDef += resEq.specDef;
      stats.speed += resEq.speed;
      for (const cUid of resEq.socketedCardUids) {
        uniqueCardUids.add(cUid);
      }
    }
  }

  const mults = { physAtk: 1, specAtk: 1, physDef: 1, specDef: 1 };
  let speedBonus = 0;

  for (const cUid of uniqueCardUids) {
    const cInst = saveData?.ownedCards?.find(c => c.uid === cUid);
    const rc = resolveCard(cInst);
    if (!rc) continue;

    for (const side of [rc.plus, rc.minus]) {
      if (!side || typeof side !== "object") continue;
      if (side.stat && typeof side.value === "number") {
        if (side.stat === "speed") speedBonus += side.value;
        else if (mults[side.stat] !== undefined) mults[side.stat] *= Math.abs(side.value);
      } else {
        for (const [k, v] of Object.entries(side)) {
          if (typeof v !== "number") continue;
          if (k === "speed") speedBonus += v;
          else if (mults[k] !== undefined) mults[k] *= Math.abs(v);
        }
      }
    }
  }

  return {
    physAtk: Math.max(1, Math.round(stats.physAtk * mults.physAtk)),
    specAtk: Math.max(1, Math.round(stats.specAtk * mults.specAtk)),
    physDef: Math.max(1, Math.round(stats.physDef * mults.physDef)),
    specDef: Math.max(1, Math.round(stats.specDef * mults.specDef)),
    speed: Math.max(1, Math.round(stats.speed + speedBonus))
  };
}

/**
 * 出撃メンバーの4部位装備＆カード枠エディタ
 */
export function renderPartyGearEditor(container, partyAllies, onRefresh) {
  const { saveData } = appState;
  if (!container || !saveData) return;

  const maxSockets = getMaxSocketsPerEquipment();
  container.innerHTML = "";

  for (const allyMaster of partyAllies) {
    const allyId = allyMaster.id || allyMaster.allyId;
    if (!saveData.allyLoadouts[allyId]) {
      saveData.allyLoadouts[allyId] = {
        weapon: null,
        helmet: null,
        necklace: null,
        ring: null,
        charCardUids: [],
        selectedSkills: [...(allyMaster.defaultSkills || ["sk_slash"])]
      };
    }

    const preview = calculatePreviewAllyGearStats(allyMaster);
    const block = document.createElement("div");
    block.className = "detail-chip";
    block.style.marginBottom = "8px";

    block.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
        <div>
          ${getElementBadgeHtml(allyMaster.element)}
          <strong>${allyMaster.name}</strong>
        </div>
        <div class="sub-text" style="margin:0; font-size:0.74rem; color:#7dd3fc;">
          実効値 ▶ 物攻:<strong>${preview.physAtk}</strong> / 特攻:<strong>${preview.specAtk}</strong> / 物防:<strong>${preview.physDef}</strong> / 特防:<strong>${preview.specDef}</strong> / 速度:<strong>${preview.speed}</strong>
        </div>
      </div>
      <div class="four-equip-grid">
        ${EQUIP_SLOT_KEYS.map(slotKey => {
          const eqInst = getAllyEquippedItem(allyId, slotKey);
          const resEq = resolveEquipment(eqInst);
          const socketCount = resEq ? resEq.socketedCardUids.length : 0;

          const socketChips = resEq
            ? resEq.socketedCardUids
                .map(cUid => {
                  const rc = resolveCard(saveData.ownedCards.find(c => c.uid === cUid));
                  return rc
                    ? `<span class="socket-pill">${getElementBadgeHtml(rc.element)}${rc.name}</span>`
                    : "";
                })
                .join("")
            : "";

          return `
            <div class="equip-slot-card">
              <div class="equip-slot-header">
                <strong>${EQUIP_SLOT_LABELS[slotKey]}</strong>
                <button type="button" class="btn btn-small btn-secondary btn-change-equip"
                        data-ally="${allyId}" data-slot="${slotKey}">
                  装備変更
                </button>
              </div>
              ${
                resEq
                  ? `
                <div style="margin-top:4px; font-size:0.8rem;">
                  ${getElementBadgeHtml(resEq.element)}<strong>${resEq.name}</strong>
                  <span class="card-rarity">${resEq.rarity}</span>
                </div>
                <div class="sub-text" style="font-size:0.71rem;">${formatWeaponStats(resEq)}</div>
                <div class="socket-chip-row">
                  ${socketChips || `<span class="sub-text" style="font-size:0.7rem; margin:0;">カード未挿入</span>`}
                </div>
                <button type="button" class="btn btn-small btn-primary btn-edit-sockets"
                        data-equip-uid="${resEq.uid}"
                        style="width:100%; margin-top:6px;">
                  🃏 カード挿入・検索 (${socketCount}/${maxSockets}枠)
                </button>
              `
                  : `<div class="sub-text" style="font-size:0.74rem; margin-top:4px;">未装備</div>`
              }
            </div>
          `;
        }).join("")}
      </div>
    `;

    block.querySelectorAll(".btn-change-equip").forEach(btn => {
      btn.addEventListener("click", () => {
        openEquipSelectModal(btn.dataset.ally, btn.dataset.slot, onRefresh);
      });
    });

    block.querySelectorAll(".btn-edit-sockets").forEach(btn => {
      btn.addEventListener("click", () => {
        openEquipmentSocketModal(btn.dataset.equipUid, onRefresh);
      });
    });

    container.appendChild(block);
  }
}

/**
 * 装備部位の変更モーダル
 */
function openEquipSelectModal(allyId, slotKey, onRefresh) {
  const { saveData } = appState;
  const currentUid = saveData.allyLoadouts?.[allyId]?.[slotKey] || null;

  // 他キャラが装備している装備UIDを把握
  const usedByOther = new Set();
  for (const [aId, ld] of Object.entries(saveData.allyLoadouts || {})) {
    if (aId === allyId) continue;
    for (const sk of EQUIP_SLOT_KEYS) {
      if (ld?.[sk]) usedByOther.add(ld[sk]);
    }
  }

  const candidates = (saveData.ownedEquipments || []).filter(
    eq => eq.slot === slotKey && !usedByOther.has(eq.uid)
  );

  openModal(`${EQUIP_SLOT_LABELS[slotKey]} の選択`, (bodyEl, close) => {
    const unequipBtn = document.createElement("button");
    unequipBtn.className = "btn btn-small btn-danger";
    unequipBtn.style.marginBottom = "10px";
    unequipBtn.textContent = "装備を外す（未装備にする）";
    unequipBtn.addEventListener("click", () => {
      saveData.allyLoadouts[allyId][slotKey] = null;
      persistSaveData();
      close();
      if (onRefresh) onRefresh();
    });
    bodyEl.appendChild(unequipBtn);

    if (candidates.length === 0) {
      const p = document.createElement("p");
      p.className = "sub-text";
      p.textContent = `装備可能な「${EQUIP_SLOT_LABELS[slotKey]}」がありません。ステージクリアやショップで獲得できます。`;
      bodyEl.appendChild(p);
      return;
    }

    for (const eq of candidates) {
      const resEq = resolveEquipment(eq);
      const isCurrent = eq.uid === currentUid;
      const row = document.createElement("div");
      row.className = "detail-chip";
      row.style.cssText = `display:flex; justify-content:space-between; align-items:center; gap:8px; ${
        isCurrent ? "border-color:#38bdf8;" : ""
      }`;
      row.innerHTML = `
        <div>
          ${getElementBadgeHtml(resEq.element)}
          <strong>${resEq.name}</strong>
          <span class="card-rarity">${resEq.rarity}</span>
          <div class="sub-text" style="font-size:0.75rem;">${formatWeaponStats(resEq)}（カード枠: ${resEq.socketedCardUids.length}枚挿入中）</div>
        </div>
        <button class="btn btn-small ${isCurrent ? "btn-secondary" : "btn-primary"}">
          ${isCurrent ? "装備中" : "装備する"}
        </button>
      `;
      row.querySelector("button")?.addEventListener("click", () => {
        saveData.allyLoadouts[allyId][slotKey] = eq.uid;
        persistSaveData();
        close();
        if (onRefresh) onRefresh();
      });
      bodyEl.appendChild(row);
    }
  });
}

/**
 * 武器・装備へのカード挿入モーダル（10枚ページング＋同一カード重ね表示＋レア度/属性/プラス/マイナス検索付き）
 */
export function openEquipmentSocketModal(equipUid, onRefresh) {
  const { saveData } = appState;
  const eqInst = (saveData.ownedEquipments || []).find(e => e.uid === equipUid);
  if (!eqInst) return;
  if (!Array.isArray(eqInst.socketedCardUids)) {
    eqInst.socketedCardUids = [];
  }

  const maxSockets = getMaxSocketsPerEquipment();
  const filterState = {
    keyword: "",
    rarity: "ALL",
    element: "ALL",
    plusStat: "ALL",
    minusStat: "ALL",
    page: 1
  };

  openModal(`🃏 ${eqInst.name} のカード挿入（最大 ${maxSockets} 枠）`, bodyEl => {
    const renderSocketEditor = () => {
      const resEq = resolveEquipment(eqInst);
      const allEquippedSet = new Set(getAllEquippedCardUids());
      const thisSocketSet = new Set(eqInst.socketedCardUids);

      // この装備に装着中のカード＋未装備の所持カードを対象にする
      const availableCards = (saveData.ownedCards || []).filter(
        c => thisSocketSet.has(c.uid) || !allEquippedSet.has(c.uid)
      );

      const allStacks = groupCardsIntoStacks(availableCards);
      const filteredStacks = filterCardStacks(allStacks, filterState);
      const paged = paginateItems(filteredStacks, filterState.page, 10);
      filterState.page = paged.currentPage;

      bodyEl.innerHTML = `
        <div class="detail-chip" style="margin-bottom:8px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
            <div>
              <strong>現在の装着状況：${eqInst.socketedCardUids.length} / ${maxSockets} 枠</strong>
              <span class="sub-text" style="margin-left:8px;">${formatWeaponStats(resEq)}</span>
            </div>
            <button type="button" class="btn btn-small btn-danger" id="btn-socket-clear-all" ${
              eqInst.socketedCardUids.length === 0 ? "disabled" : ""
            }>
              すべて外す
            </button>
          </div>
          <div class="socket-chip-row" style="margin-top:6px;">
            ${
              eqInst.socketedCardUids
                .map(cUid => {
                  const rc = resolveCard(saveData.ownedCards.find(c => c.uid === cUid));
                  return rc
                    ? `<span class="socket-pill">${getElementBadgeHtml(rc.element)}${rc.name}</span>`
                    : "";
                })
                .join("") || `<span class="sub-text" style="margin:0;">まだカードが挿入されていません</span>`
            }
          </div>
        </div>

        <!-- 検索・絞り込みバー -->
        <div class="card-filter-toolbar">
          <input type="text" id="sock-filter-kw" placeholder="🔍 カード名・効果検索..." value="${filterState.keyword}" style="flex:1; min-width:130px;">
          <select id="sock-filter-rarity">
            <option value="ALL">レア度: 全て</option>
            ${["N", "R", "SR", "SSR", "UR"]
              .map(r => `<option value="${r}" ${filterState.rarity === r ? "selected" : ""}>${r}</option>`)
              .join("")}
          </select>
          <select id="sock-filter-elem">
            <option value="ALL">属性: 全て</option>
            <option value="fire" ${filterState.element === "fire" ? "selected" : ""}>火</option>
            <option value="water" ${filterState.element === "water" ? "selected" : ""}>水</option>
            <option value="wind" ${filterState.element === "wind" ? "selected" : ""}>風</option>
            <option value="light" ${filterState.element === "light" ? "selected" : ""}>光</option>
            <option value="dark" ${filterState.element === "dark" ? "selected" : ""}>闇</option>
            <option value="none" ${filterState.element === "none" ? "selected" : ""}>無</option>
          </select>
          <select id="sock-filter-plus">
            <option value="ALL">▲プラス効果: 全て</option>
            <option value="physAtk" ${filterState.plusStat === "physAtk" ? "selected" : ""}>▲物攻UP</option>
            <option value="specAtk" ${filterState.plusStat === "specAtk" ? "selected" : ""}>▲特攻UP</option>
            <option value="physDef" ${filterState.plusStat === "physDef" ? "selected" : ""}>▲物防UP</option>
            <option value="specDef" ${filterState.plusStat === "specDef" ? "selected" : ""}>▲特防UP</option>
            <option value="speed" ${filterState.plusStat === "speed" ? "selected" : ""}>▲速度UP</option>
          </select>
          <select id="sock-filter-minus">
            <option value="ALL">▼マイナス効果: 全て</option>
            <option value="physAtk" ${filterState.minusStat === "physAtk" ? "selected" : ""}>▼物攻DOWN</option>
            <option value="specAtk" ${filterState.minusStat === "specAtk" ? "selected" : ""}>▼特攻DOWN</option>
            <option value="physDef" ${filterState.minusStat === "physDef" ? "selected" : ""}>▼物防DOWN</option>
            <option value="specDef" ${filterState.minusStat === "specDef" ? "selected" : ""}>▼特防DOWN</option>
            <option value="speed" ${filterState.minusStat === "speed" ? "selected" : ""}>▼速度DOWN</option>
          </select>
        </div>

        <div class="cards-grid" id="socket-modal-cards-grid"></div>

        <!-- 10枚ごとのページネーション -->
        <div class="card-pagination-bar">
          <button type="button" class="btn btn-small btn-secondary" id="btn-sock-prev" ${
            paged.currentPage <= 1 ? "disabled" : ""
          }>◀ 前の10枚</button>
          <span class="card-page-indicator">${paged.currentPage} / ${paged.totalPages} ページ（全${paged.totalItems}種類）</span>
          <button type="button" class="btn btn-small btn-secondary" id="btn-sock-next" ${
            paged.currentPage >= paged.totalPages ? "disabled" : ""
          }>次の10枚 ▶</button>
        </div>
      `;

      const grid = bodyEl.querySelector("#socket-modal-cards-grid");
      if (grid) {
        if (paged.slice.length === 0) {
          grid.innerHTML = `<p class="sub-text" style="grid-column:1/-1; text-align:center;">条件に一致するカードがありません。</p>`;
        } else {
          for (const stack of paged.slice) {
            const totalInStack = stack.items.length;
            const insertedItems = stack.items.filter(it => thisSocketSet.has(it.uid));
            const uninsertedItems = stack.items.filter(it => !thisSocketSet.has(it.uid));
            const insertedCount = insertedItems.length;

            const cardEl = createCardElement(stack.representative, { stackCount: totalInStack });
            if (insertedCount > 0) {
              cardEl.classList.add("consume-checked");
            }

            // 何枚挿入するかを選ぶステッパー
            const stepper = document.createElement("div");
            stepper.className = "stack-stepper-bar";
            stepper.innerHTML = `
              <button type="button" class="stack-step-btn btn-dec" ${insertedCount <= 0 ? "disabled" : ""}>−</button>
              <span class="stack-step-count">挿入: ${insertedCount} / ${totalInStack}枚</span>
              <button type="button" class="stack-step-btn btn-inc" ${
                uninsertedItems.length === 0 || eqInst.socketedCardUids.length >= maxSockets
                  ? "disabled"
                  : ""
              }>＋</button>
            `;

            stepper.querySelector(".btn-dec")?.addEventListener("click", e => {
              e.stopPropagation();
              const target = insertedItems[insertedItems.length - 1];
              if (!target) return;
              eqInst.socketedCardUids = eqInst.socketedCardUids.filter(uid => uid !== target.uid);
              persistSaveData();
              if (onRefresh) onRefresh();
              renderSocketEditor();
            });

            stepper.querySelector(".btn-inc")?.addEventListener("click", e => {
              e.stopPropagation();
              if (eqInst.socketedCardUids.length >= maxSockets) return;
              const nextItem = uninsertedItems[0];
              if (!nextItem) return;
              eqInst.socketedCardUids.push(nextItem.uid);
              persistSaveData();
              if (onRefresh) onRefresh();
              renderSocketEditor();
            });

            cardEl.appendChild(stepper);
            grid.appendChild(cardEl);
          }
        }
      }

      bodyEl.querySelector("#btn-socket-clear-all")?.addEventListener("click", () => {
        eqInst.socketedCardUids = [];
        persistSaveData();
        if (onRefresh) onRefresh();
        renderSocketEditor();
      });

      bodyEl.querySelector("#sock-filter-kw")?.addEventListener("input", e => {
        filterState.keyword = e.target.value;
        filterState.page = 1;
        renderSocketEditor();
      });

      bodyEl.querySelector("#sock-filter-rarity")?.addEventListener("change", e => {
        filterState.rarity = e.target.value;
        filterState.page = 1;
        renderSocketEditor();
      });

      bodyEl.querySelector("#sock-filter-elem")?.addEventListener("change", e => {
        filterState.element = e.target.value;
        filterState.page = 1;
        renderSocketEditor();
      });

      bodyEl.querySelector("#sock-filter-plus")?.addEventListener("change", e => {
        filterState.plusStat = e.target.value;
        filterState.page = 1;
        renderSocketEditor();
      });

      bodyEl.querySelector("#sock-filter-minus")?.addEventListener("change", e => {
        filterState.minusStat = e.target.value;
        filterState.page = 1;
        renderSocketEditor();
      });

      bodyEl.querySelector("#btn-sock-prev")?.addEventListener("click", () => {
        if (filterState.page > 1) {
          filterState.page -= 1;
          renderSocketEditor();
        }
      });

      bodyEl.querySelector("#btn-sock-next")?.addEventListener("click", () => {
        if (filterState.page < paged.totalPages) {
          filterState.page += 1;
          renderSocketEditor();
        }
      });
    };

    renderSocketEditor();
  });
}

/**
 * WAVE勝利時の報酬処理（カードパック開封＋防具/装備ドロップ＋次WAVE進行）
 * ※ エンドレスモード時は獲得カードを「持ち帰り不可の一時カード」として登録
 */
export function handleWaveVictoryFlow({ onNextWaveStarted, onStageAllCleared } = {}) {
  const { saveData, runState } = appState;
  if (!saveData || !runState || !runState.battleState) return;

  const bs = runState.battleState;
  const isFinalWave = !runState.isEndless && bs.waveNumber >= bs.totalWaves;
  const packCount = getCurrentPackDrawCount();
  const luckLv = Number(saveData.upgrades?.luckLevel || 0);

  // パックカード生成（白紙カード防止済みの完全データ）
  const drawnCards = [];
  for (let i = 0; i < packCount; i++) {
    drawnCards.push(
      generateRandomCardInstance({
        forceMinRarity: isFinalWave && i === 0 ? "SR" : null,
        luckLevel: luckLv
      })
    );
  }
  saveData.ownedCards.push(...drawnCards);

  // エンドレスモードの場合は探索終了時に自動回収される一時カードとして登録
  if (runState.isEndless) {
    registerEndlessTempCards(drawnCards);
  }

  // 装備・防具ドロップ判定（最終WAVEクリア時は100%確定、通常WAVEも60%確率でドロップ）
  const droppedEquips = [];
  if (isFinalWave || Math.random() < 0.6) {
    const dropEq = generateDropEquipment({
      waveNumber: bs.waveNumber,
      isStageClear: isFinalWave,
      luckLevel: luckLv
    });
    saveData.ownedEquipments.push(dropEq);
    runState.earnedEquipments.push(dropEq);
    droppedEquips.push(dropEq);
  }

  persistSaveData();
  syncGlobalHeaderStats();

  openModal(
    isFinalWave
      ? `🎉 ${bs.stageName} 制覇報酬！`
      : `✨ WAVE ${bs.waveNumber} クリア報酬！`,
    (bodyEl, close) => {
      if (runState.isEndless) {
        const warn = document.createElement("div");
        warn.className = "detail-chip";
        warn.style.cssText =
          "border-color:#f43f5e; background:rgba(136,19,55,0.35); color:#fecdd3; font-size:0.8rem;";
        warn.innerHTML = `⚠️ <strong>エンドレスモード制限：</strong>ここで獲得したカードは今回のエンドレス探索中のみ使用でき、終了時に倉庫へ持ち帰ることはできません。`;
        bodyEl.appendChild(warn);
      }

      if (droppedEquips.length > 0) {
        const eqBox = document.createElement("div");
        eqBox.className = "detail-chip";
        eqBox.style.borderColor = "#facc15";
        eqBox.innerHTML = `
          <strong style="color:#fde047;">🛡️ 装備・防具ドロップ獲得！</strong>
          ${droppedEquips
            .map(eq => {
              const r = resolveEquipment(eq);
              return `<div style="margin-top:4px;">${getElementBadgeHtml(r.element)}<strong>[${EQUIP_SLOT_LABELS[r.slot]}] ${r.name}</strong> <span class="card-rarity">${r.rarity}</span> — <span class="sub-text">${formatWeaponStats(r)}</span></div>`;
            })
            .join("")}
        `;
        bodyEl.appendChild(eqBox);
      }

      const grid = document.createElement("div");
      grid.className = "cards-grid";
      drawnCards.forEach((cInst, idx) => {
        const wrap = document.createElement("div");
        wrap.className = "pack-card-flip-wrapper is-dealing";
        wrap.style.setProperty("--deal-idx", String(idx));
        wrap.appendChild(createCardElement(cInst));
        grid.appendChild(wrap);
      });
      bodyEl.appendChild(grid);

      const nextBtn = document.createElement("button");
      nextBtn.className = "btn btn-accent";
      nextBtn.style.cssText = "width:100%; margin-top:10px; font-size:0.95rem;";
      nextBtn.textContent = isFinalWave
        ? "🏆 ステージクリア結果へ進む"
        : `⚔️ WAVE ${bs.waveNumber + 1} へ進む`;

      nextBtn.addEventListener("click", () => {
        close();
        if (isFinalWave) {
          if (!saveData.clearedStageIds.includes(runState.stageId)) {
            saveData.clearedStageIds.push(runState.stageId);
          }
          persistSaveData();
          if (typeof onStageAllCleared === "function") onStageAllCleared();
        } else {
          bs.waveNumber += 1;
          bs.turn = 1;
          bs.status = "ongoing";
          bs.enemies = generateWaveEnemies(bs.waveNumber, runState.isEndless, bs.maxTurns);
          for (const a of bs.allies) {
            if (a.currentHp > 0) {
              a.currentHp = Math.min(a.maxHp, a.currentHp + Math.round(a.maxHp * 0.25));
              runState.plannedActions[a.allyId].targetEnemyUid = bs.enemies[0]?.uid || null;
              runState.plannedActions[a.allyId].tempCardUids = [];
            }
          }
          bs.logs.push({
            type: "flip",
            text: `⚔️ WAVE ${bs.waveNumber} 開始！（味方HP25%回復）`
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
 * 探索終了（クリア / 敗北 / リタイア）時の精算処理
 * ※ エンドレスモード時は一時獲得カードをすべて回収し持ち帰らせない
 */
export function finalizeRunAndReturnHome({ isVictory = false, onReturnHome } = {}) {
  const { saveData, runState } = appState;
  if (!saveData || !runState) {
    if (typeof onReturnHome === "function") onReturnHome();
    return;
  }

  let removedEndlessCount = 0;
  if (runState.isEndless) {
    removedEndlessCount = cleanupEndlessTempCards();
  } else if (isVictory && Array.isArray(runState.consumedCards) && runState.consumedCards.length > 0) {
    // 通常ステージクリア時は消費したカードを倉庫へ復元
    for (const cObj of runState.consumedCards) {
      if (!saveData.ownedCards.some(c => c.uid === cObj.uid)) {
        saveData.ownedCards.push(cObj);
      }
    }
  }

  saveData.suspendedRun = null;
  const summaryGold = runState.earnedGold || 0;
  const summaryEquips = [...(runState.earnedEquipments || [])];
  const wasEndless = Boolean(runState.isEndless);
  const reachedWave = runState.battleState?.waveNumber || 1;

  appState.runState = null;
  persistSaveData();
  syncGlobalHeaderStats();

  openModal(
    isVictory ? "🏆 ステージクリア精算" : "💀 探索終了リザルト",
    (bodyEl, close) => {
      bodyEl.innerHTML = `
        <div class="detail-chip">
          <div>到達WAVE：<strong>WAVE ${reachedWave}</strong></div>
          <div>獲得ゴールド：<strong>+${summaryGold} G</strong></div>
          <div>獲得装備・防具：<strong>${summaryEquips.length} 個</strong></div>
          ${
            wasEndless
              ? `<div style="color:#fda4af; margin-top:6px;">♾️ エンドレスモード規約により、探索中に排出されたカード（${removedEndlessCount}枚）は回収され持ち帰り不可となりました。</div>`
              : isVictory
              ? `<div style="color:#6ee7b7; margin-top:6px;">✓ ステージクリア特典により、バトル中に消費した手札カードが復元されました！</div>`
              : ""
          }
        </div>
      `;

      const okBtn = document.createElement("button");
      okBtn.className = "btn btn-primary";
      okBtn.style.cssText = "width:100%; margin-top:8px;";
      okBtn.textContent = "🏠 拠点へ戻る";
      okBtn.addEventListener("click", () => {
        close();
        if (typeof onReturnHome === "function") onReturnHome();
      });
      bodyEl.appendChild(okBtn);
    }
  );
}
