// ==========================================
// js/ui/view_screens.js : カードパック開封画面・2WAVE中間ショップ・リザルト持ち帰り画面
// ==========================================

import {
  appState,
  EQUIP_SLOT_LABELS,
  persistSaveData,
  getCurrentTurnConsumeLimit,
  getCurrentPackDrawCount,
  getMaxSocketsPerEquipment
} from "../core/state.js";

import {
  findCharacterMaster,
  formatWeaponStats
} from "../core/masters.js";

import {
  generateMidShopInventory,
  rerollMidShop,
  purchaseShopEquipment,
  purchaseShopPack,
  hireShopMercenary,
  evaluateStageClearRank,
  finalizeStageClearRewards,
  finalizeDefeatOrRetire
} from "../battle/rewards.js";

import {
  syncGlobalHeaderStats,
  getElementBadgeHtml,
  getRoleBadgeHtml,
  createCardElement,
  renderPartyGearEditor,
  openModal
} from "./components.js";

/**
 * 画面3：WAVEクリア・カードパック開封画面
 */
export function renderPackScreen(drawnCards = [], { onProceed } = {}) {
  const { runState } = appState;
  syncGlobalHeaderStats();

  const countEl = document.getElementById("pack-total-count");
  const gridEl = document.getElementById("pack-cards-container");
  const editorEl = document.getElementById("pack-party-editor");
  const finishBtn = document.getElementById("btn-finish-pack");

  if (countEl) countEl.textContent = String(drawnCards.length);

  if (gridEl) {
    gridEl.innerHTML = "";
    for (const card of drawnCards) {
      gridEl.appendChild(createCardElement(card));
    }
  }

  const refreshEditor = () => {
    const allies = (runState?.battleState?.allies || [])
      .map(a => findCharacterMaster(a.allyId))
      .filter(Boolean);
    renderPartyGearEditor(editorEl, allies, refreshEditor);
  };
  refreshEditor();

  if (finishBtn) {
    const cloned = finishBtn.cloneNode(true);
    finishBtn.parentNode.replaceChild(cloned, finishBtn);
    cloned.addEventListener("click", () => {
      if (typeof onProceed === "function") onProceed();
    });
  }
}

/**
 * 画面4：2WAVEごとの中間ショップ画面
 */
export function renderShopScreen({ onLeaveShop } = {}) {
  const { saveData, runState } = appState;
  if (!saveData || !runState) return;

  syncGlobalHeaderStats();

  const waveNum = runState.battleState?.waveNumber || 2;
  const shop = runState.midShopState || generateMidShopInventory(waveNum);

  const rerollCostEl = document.getElementById("reroll-cost");
  if (rerollCostEl) rerollCostEl.textContent = String(shop.rerollCost);

  // 1. 4大上限解放・運気強化パネル
  const upgPanel = document.getElementById("shop-upgrades-panel");
  if (upgPanel) {
    const u = saveData.upgrades;
    const upgradeDefs = [
      {
        key: "consumeLimitLevel",
        name: "1ターンカード消費上限 +1",
        curText: `現在: ${getCurrentTurnConsumeLimit()} 枚`,
        cost: 150 + u.consumeLimitLevel * 120
      },
      {
        key: "packCountLevel",
        name: "パック排出枚数 +1",
        curText: `現在: ${getCurrentPackDrawCount()} 枚`,
        cost: 160 + u.packCountLevel * 130
      },
      {
        key: "socketLevel",
        name: "装備・キャラカード枠 +1",
        curText: `現在: ${getMaxSocketsPerEquipment()} 枠`,
        cost: 180 + u.socketLevel * 140
      },
      {
        key: "luckLevel",
        name: "運気レベル +1（高レア率＆持ち帰り枠UP）",
        curText: `現在: Lv.${u.luckLevel}`,
        cost: 140 + u.luckLevel * 110
      }
    ];

    upgPanel.innerHTML = `
      <h3>✨ 永続上限解放・運気強化</h3>
      <div class="shop-upgrades-grid">
        ${upgradeDefs
          .map(
            item => `
          <div class="shop-item-card">
            <strong>${item.name}</strong>
            <div class="sub-text">${item.curText}</div>
            <button type="button" class="btn btn-small btn-accent btn-buy-upgrade"
              data-upg-key="${item.key}" data-cost="${item.cost}">
              強化する (${item.cost} G)
            </button>
          </div>
        `
          )
          .join("")}
      </div>
    `;

    upgPanel.querySelectorAll(".btn-buy-upgrade").forEach(btn => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.upgKey;
        const cost = Number(btn.dataset.cost);
        if ((saveData.gold || 0) < cost) {
          alert(`ゴールドが足りません（必要: ${cost} G）。`);
          return;
        }
        saveData.gold -= cost;
        saveData.upgrades[key] = (saveData.upgrades[key] || 0) + 1;
        if (runState.battleState && key === "consumeLimitLevel") {
          runState.battleState.consumeCardLimitPerAlly = getCurrentTurnConsumeLimit();
        }
        persistSaveData();
        renderShopScreen({ onLeaveShop });
      });
    });
  }

  // 2. 4部位装備リスト
  const eqListEl = document.getElementById("shop-weapons-list");
  if (eqListEl) {
    eqListEl.innerHTML =
      shop.equipments.length === 0
        ? `<p class="sub-text">売り切れです。</p>`
        : shop.equipments
            .map(
              eq => `
          <div class="shop-item-card">
            <div>
              <span class="badge">${EQUIP_SLOT_LABELS[eq.slot] || eq.slot}</span>
              ${getElementBadgeHtml(eq.element)}
              <strong>${eq.name}</strong>
            </div>
            <div class="sub-text">${formatWeaponStats(eq)}</div>
            <button type="button" class="btn btn-small btn-primary btn-buy-eq" data-eq-uid="${eq.uid}">
              購入する (${eq.price} G)
            </button>
          </div>
        `
            )
            .join("");

    eqListEl.querySelectorAll(".btn-buy-eq").forEach(btn => {
      btn.addEventListener("click", () => {
        const res = purchaseShopEquipment(btn.dataset.eqUid);
        if (!res.ok) {
          alert(res.reason);
          return;
        }
        alert(`「${res.equipment.name}」を購入しました！`);
        renderShopScreen({ onLeaveShop });
      });
    });
  }

  // 3. 追加カードパックリスト
  const packsEl = document.getElementById("shop-packs-list");
  if (packsEl) {
    packsEl.innerHTML = shop.packs
      .map(
        pk => `
        <div class="shop-item-card">
          <strong>${pk.name}</strong>
          <button type="button" class="btn btn-small btn-primary btn-buy-pack" data-pack-id="${pk.id}">
            購入して開封 (${pk.price} G)
          </button>
        </div>
      `
      )
      .join("");

    packsEl.querySelectorAll(".btn-buy-pack").forEach(btn => {
      btn.addEventListener("click", () => {
        const res = purchaseShopPack(btn.dataset.packId);
        if (!res.ok) {
          alert(res.reason);
          return;
        }
        renderShopScreen({ onLeaveShop });
        openModal(`🎴 パック開封結果（全${res.drawnCards.length}枚獲得！）`, bodyEl => {
          const grid = document.createElement("div");
          grid.className = "card-grid";
          res.drawnCards.forEach(c => grid.appendChild(createCardElement(c)));
          bodyEl.appendChild(grid);
        });
      });
    });
  }

  // 4. 傭兵雇用リスト
  const mercEl = document.getElementById("shop-mercenaries-list");
  if (mercEl) {
    const partyFull = (runState.battleState?.allies?.length || 0) >= 4;
    mercEl.innerHTML =
      shop.mercenaries.length === 0
        ? `<p class="sub-text">現在雇用できる傭兵はいません。</p>`
        : shop.mercenaries
            .map(
              m => `
          <div class="shop-item-card">
            <div>
              ${getElementBadgeHtml(m.element)}
              <strong>${m.name}</strong>
              ${getRoleBadgeHtml(m.role)}
            </div>
            <button type="button" class="btn btn-small btn-accent btn-hire-merc"
              data-ally-id="${m.allyId}" ${partyFull ? "disabled" : ""}>
              ${partyFull ? "パーティー満員(4人)" : `雇用して参戦 (${m.price} G)`}
            </button>
          </div>
        `
            )
            .join("");

    mercEl.querySelectorAll(".btn-hire-merc").forEach(btn => {
      btn.addEventListener("click", () => {
        const res = hireShopMercenary(btn.dataset.allyId);
        if (!res.ok) {
          alert(res.reason);
          return;
        }
        alert(`${res.allyName} が戦闘パーティーに加わりました！`);
        renderShopScreen({ onLeaveShop });
      });
    });
  }

  // リロールボタン
  const rerollBtn = document.getElementById("btn-shop-reroll");
  if (rerollBtn) {
    const cloned = rerollBtn.cloneNode(true);
    rerollBtn.parentNode.replaceChild(cloned, rerollBtn);
    cloned.addEventListener("click", () => {
      const res = rerollMidShop();
      if (!res.ok) {
        alert(res.reason);
        return;
      }
      renderShopScreen({ onLeaveShop });
    });
  }

  // 次のウェーブへ出撃ボタン
  const leaveBtn = document.getElementById("btn-leave-shop");
  if (leaveBtn) {
    const cloned = leaveBtn.cloneNode(true);
    leaveBtn.parentNode.replaceChild(cloned, leaveBtn);
    cloned.addEventListener("click", () => {
      if (typeof onLeaveShop === "function") onLeaveShop();
    });
  }
}

/**
 * 画面5：ステージクリア・リザルト＆持ち帰り選択画面
 */
export function renderResultScreen({ isVictory = false, onReturnHome } = {}) {
  const { saveData, runState } = appState;
  const bs = runState?.battleState;

  const titleEl = document.getElementById("result-title");
  const rankEl = document.getElementById("result-rank");
  const turnDetailEl = document.getElementById("result-turn-detail");
  const goldEl = document.getElementById("result-gold");
  const dropEqEl = document.getElementById("result-dropped-weapons");
  const carryoverSec = document.getElementById("carryover-section");
  const carryoverMaxEl = document.getElementById("carryover-max");
  const carryoverSelCntEl = document.getElementById("carryover-selected-count");
  const carryoverListEl = document.getElementById("carryover-cards-list");
  const returnBtn = document.getElementById("btn-return-home");

  const totalTurns = runState?.totalTurnsUsed || 0;
  const wavesCleared = bs?.waveNumber || 1;
  const rank = isVictory ? evaluateStageClearRank(totalTurns, wavesCleared) : "D";

  if (titleEl) {
    titleEl.textContent = isVictory
      ? "🏆 STAGE CLEAR!"
      : runState?.isEndless
      ? "♾️ ENDLESS RECORD"
      : "💀 DEFEAT / RETIRE";
  }
  if (rankEl) rankEl.textContent = rank;
  if (turnDetailEl) {
    turnDetailEl.textContent = `到達WAVE: ${wavesCleared} ／ 合計経過ターン: ${totalTurns}ターン`;
  }

  const clearBonus = isVictory ? 120 + wavesCleared * 35 : 0;
  if (goldEl) {
    goldEl.textContent = `${(runState?.earnedGold || 0) + clearBonus} G`;
  }
  if (dropEqEl) {
    dropEqEl.innerHTML = isVictory
      ? `<p class="sub-text">クリア確定装備ドロップあり！</p>`
      : "";
  }

  const obtainedCards = runState?.runObtainedCards || [];
  const luckBonus = Math.floor((saveData?.upgrades?.luckLevel || 0) / 2);
  const maxCarryover = runState?.isEndless ? obtainedCards.length : 2 + luckBonus;
  const selectedUids = new Set(
    runState?.isEndless
      ? obtainedCards.map(c => c.uid)
      : obtainedCards.slice(0, maxCarryover).map(c => c.uid)
  );

  if (carryoverSec && carryoverListEl) {
    if ((!isVictory && !runState?.isEndless) || obtainedCards.length === 0) {
      carryoverSec.classList.add("hidden");
    } else {
      carryoverSec.classList.remove("hidden");
      if (carryoverMaxEl) {
        carryoverMaxEl.textContent = runState?.isEndless
          ? `${obtainedCards.length}（エンドレス全持ち帰り）`
          : String(maxCarryover);
      }

      const renderCarryoverCards = () => {
        if (carryoverSelCntEl) carryoverSelCntEl.textContent = String(selectedUids.size);
        carryoverListEl.innerHTML = "";

        for (const c of obtainedCards) {
          const isPicked = selectedUids.has(c.uid);
          const cardEl = createCardElement(c, {
            statusLabel: isPicked ? "持ち帰り選択中 ✓" : ""
          });
          cardEl.style.cursor = runState?.isEndless ? "default" : "pointer";
          if (isPicked) cardEl.classList.add("is-carryover-selected");

          if (!runState?.isEndless) {
            cardEl.addEventListener("click", () => {
              if (selectedUids.has(c.uid)) {
                selectedUids.delete(c.uid);
              } else {
                if (selectedUids.size >= maxCarryover) {
                  alert(`持ち帰りできるカードは最大 ${maxCarryover} 枚までです。`);
                  return;
                }
                selectedUids.add(c.uid);
              }
              renderCarryoverCards();
            });
          }
          carryoverListEl.appendChild(cardEl);
        }
      };

      renderCarryoverCards();
    }
  }

  if (returnBtn) {
    const cloned = returnBtn.cloneNode(true);
    returnBtn.parentNode.replaceChild(cloned, returnBtn);
    cloned.addEventListener("click", () => {
      if (isVictory || runState?.isEndless) {
        finalizeStageClearRewards(Array.from(selectedUids));
      } else {
        finalizeDefeatOrRetire();
      }
      syncGlobalHeaderStats();
      if (typeof onReturnHome === "function") onReturnHome();
    });
  }
}
