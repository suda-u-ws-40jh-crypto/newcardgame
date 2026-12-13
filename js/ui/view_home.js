// ==========================================
// js/ui/view_home.js : 拠点画面（ステージ・最大3人パーティー・仲間解放・無限倉庫・合成）
// ==========================================

import {
  appState,
  persistSaveData,
  getAllEquippedCardUids,
  getCurrentTurnConsumeLimit,
  getCurrentPackDrawCount,
  getMaxSocketsPerEquipment
} from "../core/state.js";

import {
  STAGES,
  ALLIES,
  findCharacterMaster
} from "../core/masters.js";

import {
  getFusionCost,
  buildFusedCardInstance,
  executeCardFusion
} from "../core/synthesis.js";

import {
  syncGlobalHeaderStats,
  getElementBadgeHtml,
  getRoleBadgeHtml,
  createCardElement,
  groupCardsIntoStacks,
  paginateItems,
  filterCardStacks,
  renderPartyGearEditor
} from "./components.js";

const warehouseState = {
  keyword: "",
  rarity: "all",
  element: "all",
  plusStat: "all",
  minusStat: "all",
  page: 1
};

let selectedFusionBaseUid = null;
let selectedFusionMatUid = null;
let homeInitialized = false;

export function renderHomeScreen(callbacks = {}) {
  const { saveData } = appState;
  if (!saveData) return;

  syncGlobalHeaderStats();
  bindHomeStaticEvents(callbacks);

  // 1. 中断セーブデータバナー
  const bannerEl = document.getElementById("suspended-run-banner");
  if (bannerEl) {
    if (saveData.suspendedRun?.runState) {
      const bs = saveData.suspendedRun.runState.battleState;
      bannerEl.classList.remove("hidden");
      bannerEl.innerHTML = `
        <div>
          <strong>⏸ 中断中のバトルデータがあります</strong>
          <span class="sub-text" style="margin-left:8px;">${bs?.stageName || "探索中"}（WAVE ${bs?.waveNumber || 1} / ターン ${bs?.turn || 1}）</span>
        </div>
        <div style="display:flex; gap:8px;">
          <button type="button" id="btn-resume-suspended" class="btn btn-primary">▶ 戦闘を再開する</button>
          <button type="button" id="btn-discard-suspended" class="btn btn-small btn-danger">破棄</button>
        </div>
      `;
      bannerEl.querySelector("#btn-resume-suspended")?.addEventListener("click", () => {
        if (callbacks.onResumeSuspended) callbacks.onResumeSuspended();
      });
      bannerEl.querySelector("#btn-discard-suspended")?.addEventListener("click", () => {
        if (!confirm("中断データを破棄しますか？")) return;
        saveData.suspendedRun = null;
        persistSaveData();
        renderHomeScreen(callbacks);
      });
    } else {
      bannerEl.classList.add("hidden");
      bannerEl.innerHTML = "";
    }
  }

  // 2. ステージ一覧
  const stageListEl = document.getElementById("stage-list");
  if (stageListEl) {
    stageListEl.innerHTML = STAGES.map(st => {
      const isCleared = (saveData.clearedStageIds || []).includes(st.id);
      return `
        <div class="stage-card">
          <div class="stage-card-header">
            <strong>${st.name}</strong>
            <div>
              ${isCleared ? `<span class="badge badge-clear">CLEAR済み</span>` : ""}
              <span class="badge">${st.totalWaves} WAVE / 制限${st.maxTurns}T</span>
            </div>
          </div>
          <p class="sub-text">${st.description}</p>
          <button type="button" class="btn btn-primary btn-start-stage" data-stage-id="${st.id}">
            このステージへ出撃
          </button>
        </div>
      `;
    }).join("");

    stageListEl.querySelectorAll(".btn-start-stage").forEach(btn => {
      btn.addEventListener("click", () => {
        if ((saveData.partyAllyIds || []).length === 0) {
          alert("出撃パーティーに最低1人のキャラクターを編成してください。");
          return;
        }
        if (callbacks.onStartStage) callbacks.onStartStage(btn.dataset.stageId);
      });
    });
  }

  // 3. 強化上限サマリー
  const upgEl = document.getElementById("home-upgrades-summary");
  if (upgEl) {
    upgEl.innerHTML = `
      <h4>現在の強化・上限ステータス</h4>
      <div class="upgrades-grid-mini">
        <div>出撃パーティー上限: <strong>3 人</strong></div>
        <div>1ターン消費上限: <strong>${getCurrentTurnConsumeLimit()} 枚</strong></div>
        <div>パック排出枚数: <strong>${getCurrentPackDrawCount()} 枚</strong></div>
        <div>装備・キャラ枠上限: <strong>${getMaxSocketsPerEquipment()} 枠</strong></div>
        <div>運気レベル: <strong>Lv.${saveData.upgrades?.luckLevel || 0}</strong></div>
      </div>
    `;
  }

  // 4. 出撃パーティー編成（最大3人）
  const partyContainer = document.getElementById("party-slots");
  const partyAllies = (saveData.partyAllyIds || [])
    .slice(0, 3)
    .map(id => findCharacterMaster(id))
    .filter(Boolean);

  renderPartyGearEditor(partyContainer, partyAllies, () => renderHomeScreen(callbacks), {
    allowRemoveFromParty: true
  });

  if (partyContainer && partyAllies.length < 3) {
    const emptyCount = 3 - partyAllies.length;
    const emptyHint = document.createElement("div");
    emptyHint.className = "party-member-card";
    emptyHint.style.cssText =
      "border: 1px dashed rgba(56, 189, 248, 0.5); background: rgba(15, 23, 42, 0.45); text-align: center; padding: 12px;";
    emptyHint.innerHTML = `
      <strong>＋ 空きパーティー枠（残り ${emptyCount} 人編成可能 ／ 現在 ${partyAllies.length} / 3 人）</strong>
      <p class="sub-text" style="margin: 4px 0 0 0;">右側の「仲間解放・控え」タブから最大3人まで編成できます。</p>
    `;
    partyContainer.appendChild(emptyHint);
  }

  // 5. 仲間解放・控えリスト
  renderAllyRosterTab(callbacks);

  // 6. 無限倉庫（4軸検索＆ページ送り）
  renderWarehouseTab();

  // 7. カード合成タブ
  renderSynthesisTab(callbacks);
}

function bindHomeStaticEvents(callbacks) {
  if (homeInitialized) return;
  homeInitialized = true;

  document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
      document.querySelectorAll(".tab-content").forEach(c => c.classList.remove("active"));
      btn.classList.add("active");
      const targetId = btn.dataset.tab;
      document.getElementById(targetId)?.classList.add("active");
    });
  });

  document.getElementById("btn-start-endless")?.addEventListener("click", () => {
    if ((appState.saveData?.partyAllyIds || []).length === 0) {
      alert("出撃パーティーに最低1人のキャラクターを編成してください。");
      return;
    }
    if (callbacks.onStartEndless) callbacks.onStartEndless();
  });

  document.getElementById("filter-card-keyword")?.addEventListener("input", e => {
    warehouseState.keyword = e.target.value;
    warehouseState.page = 1;
    renderWarehouseTab();
  });

  document.getElementById("filter-card-rarity")?.addEventListener("change", e => {
    warehouseState.rarity = e.target.value;
    warehouseState.page = 1;
    renderWarehouseTab();
  });

  document.getElementById("filter-card-element")?.addEventListener("change", e => {
    warehouseState.element = e.target.value;
    warehouseState.page = 1;
    renderWarehouseTab();
  });

  document.getElementById("filter-card-plus")?.addEventListener("change", e => {
    warehouseState.plusStat = e.target.value;
    warehouseState.page = 1;
    renderWarehouseTab();
  });

  document.getElementById("filter-card-minus")?.addEventListener("change", e => {
    warehouseState.minusStat = e.target.value;
    warehouseState.page = 1;
    renderWarehouseTab();
  });

  document.getElementById("btn-reset-warehouse-filter")?.addEventListener("click", () => {
    warehouseState.keyword = "";
    warehouseState.rarity = "all";
    warehouseState.element = "all";
    warehouseState.plusStat = "all";
    warehouseState.minusStat = "all";
    warehouseState.page = 1;

    const kwEl = document.getElementById("filter-card-keyword");
    if (kwEl) kwEl.value = "";
    ["filter-card-rarity", "filter-card-element", "filter-card-plus", "filter-card-minus"].forEach(id => {
      const sel = document.getElementById(id);
      if (sel) sel.value = "all";
    });
    renderWarehouseTab();
  });

  document.getElementById("btn-warehouse-prev-page")?.addEventListener("click", () => {
    if (warehouseState.page > 1) {
      warehouseState.page -= 1;
      renderWarehouseTab();
    }
  });

  document.getElementById("btn-warehouse-next-page")?.addEventListener("click", () => {
    warehouseState.page += 1;
    renderWarehouseTab();
  });
}

function renderAllyRosterTab(callbacks) {
  const { saveData } = appState;
  const rosterEl = document.getElementById("ally-roster-list");
  if (!rosterEl) return;

  rosterEl.innerHTML = ALLIES.map(ally => {
    const isUnlocked = (saveData.unlockedAllyIds || []).includes(ally.id);
    const inParty = (saveData.partyAllyIds || []).includes(ally.id);

    let actionBtnHtml = "";
    if (!isUnlocked) {
      actionBtnHtml = `<button type="button" class="btn btn-small btn-accent btn-unlock-ally" data-ally-id="${ally.id}" data-cost="${ally.unlockCost}">
        🔓 仲間にする (${ally.unlockCost} G)
      </button>`;
    } else if (inParty) {
      actionBtnHtml = `<span class="badge badge-clear">出撃パーティー編成中</span>`;
    } else {
      actionBtnHtml = `<button type="button" class="btn btn-small btn-primary btn-join-party" data-ally-id="${ally.id}">
        ＋ パーティーに入れる (${(saveData.partyAllyIds || []).length}/3)
      </button>`;
    }

    return `
      <div class="roster-card">
        <div class="roster-card-top">
          <div>
            ${getElementBadgeHtml(ally.element)}
            <strong>${ally.name}</strong>
            ${getRoleBadgeHtml(ally.role)}
          </div>
          ${actionBtnHtml}
        </div>
        <div class="sub-text" style="margin:4px 0 0 0;">
          HP:${ally.baseStats.maxHp} ／ 物攻:${ally.baseStats.physAtk} ／ 特攻:${ally.baseStats.specAtk} ／ 物防:${ally.baseStats.physDef} ／ 特防:${ally.baseStats.specDef} ／ 速度:${ally.baseStats.speed}
        </div>
      </div>
    `;
  }).join("");

  rosterEl.querySelectorAll(".btn-unlock-ally").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.allyId;
      const cost = Number(btn.dataset.cost || 0);
      if ((saveData.gold || 0) < cost) {
        alert(`解放に必要なゴールド（${cost} G）が足りません。`);
        return;
      }
      saveData.gold -= cost;
      saveData.unlockedAllyIds.push(id);
      if (saveData.partyAllyIds.length < 3) {
        saveData.partyAllyIds.push(id);
      }
      persistSaveData();
      renderHomeScreen(callbacks);
    });
  });

  rosterEl.querySelectorAll(".btn-join-party").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.allyId;
      if ((saveData.partyAllyIds || []).length >= 3) {
        alert("拠点からの出撃パーティーは最大3人までです。先に誰かを外してください。");
        return;
      }
      saveData.partyAllyIds.push(id);
      persistSaveData();
      renderHomeScreen(callbacks);
    });
  });
}

function renderWarehouseTab() {
  const { saveData } = appState;
  const gridEl = document.getElementById("owned-cards-list");
  const indicatorEl = document.getElementById("warehouse-page-indicator");
  const prevBtn = document.getElementById("btn-warehouse-prev-page");
  const nextBtn = document.getElementById("btn-warehouse-next-page");
  if (!gridEl) return;

  const equippedSet = new Set(getAllEquippedCardUids());
  const allStacks = groupCardsIntoStacks(saveData.ownedCards || []);
  const filtered = filterCardStacks(allStacks, warehouseState);
  const paged = paginateItems(filtered, warehouseState.page, 12);
  warehouseState.page = paged.currentPage;

  if (indicatorEl) {
    indicatorEl.textContent = `${paged.currentPage} / ${paged.totalPages} ページ (全${(saveData.ownedCards || []).length}枚 / ${filtered.length}種)`;
  }
  if (prevBtn) prevBtn.disabled = paged.currentPage <= 1;
  if (nextBtn) nextBtn.disabled = paged.currentPage >= paged.totalPages;

  gridEl.innerHTML = "";
  if (paged.slice.length === 0) {
    gridEl.innerHTML = `<p class="sub-text">条件に一致するカードがありません。</p>`;
    return;
  }

  for (const st of paged.slice) {
    const equippedCount = st.items.filter(it => equippedSet.has(it.uid)).length;
    const statusLabel = equippedCount > 0 ? `装備中: ${equippedCount}/${st.items.length}枚` : "";
    const cardEl = createCardElement(st.representative, {
      stackCount: st.items.length,
      statusLabel
    });
    gridEl.appendChild(cardEl);
  }
}

function renderSynthesisTab(callbacks) {
  const { saveData } = appState;
  const container = document.getElementById("synthesis-candidates-list");
  if (!container) return;

  const equippedSet = new Set(getAllEquippedCardUids());
  const freeCards = (saveData.ownedCards || []).filter(c => !equippedSet.has(c.uid));

  if (selectedFusionBaseUid && !freeCards.some(c => c.uid === selectedFusionBaseUid)) {
    selectedFusionBaseUid = null;
  }
  if (
    selectedFusionMatUid &&
    (!freeCards.some(c => c.uid === selectedFusionMatUid) || selectedFusionMatUid === selectedFusionBaseUid)
  ) {
    selectedFusionMatUid = null;
  }

  const baseCard = freeCards.find(c => c.uid === selectedFusionBaseUid) || null;
  const matCard = freeCards.find(c => c.uid === selectedFusionMatUid) || null;
  const previewCard = baseCard && matCard ? buildFusedCardInstance(baseCard, matCard) : null;
  const cost = baseCard ? getFusionCost(baseCard) : 0;

  container.innerHTML = `
    <div class="fusion-workbench">
      <div class="fusion-slots-row">
        <div class="fusion-slot-box">
          <div class="sub-text">① 強化ベースカード</div>
          <div id="fusion-base-slot"></div>
        </div>
        <div class="fusion-plus-sign">＋</div>
        <div class="fusion-slot-box">
          <div class="sub-text">② 素材カード（消費）</div>
          <div id="fusion-mat-slot"></div>
        </div>
        <div class="fusion-plus-sign">＝</div>
        <div class="fusion-slot-box">
          <div class="sub-text">③ 合成結果プレビュー</div>
          <div id="fusion-preview-slot"></div>
        </div>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center; margin-top:10px;">
        <span>合成費用: <strong>${baseCard ? `${cost} G` : "-"}</strong></span>
        <div style="display:flex; gap:8px;">
          <button type="button" id="btn-clear-fusion" class="btn btn-small btn-secondary">選択解除</button>
          <button type="button" id="btn-exec-fusion" class="btn btn-primary" ${!previewCard ? "disabled" : ""}>
            ✨ カード合成を実行する
          </button>
        </div>
      </div>
    </div>
    <h4 style="margin:12px 0 6px 0;">未装備カード一覧（クリックでベース／素材にセット）</h4>
    <div id="fusion-pool-grid" class="card-grid"></div>
  `;

  const baseSlotEl = container.querySelector("#fusion-base-slot");
  const matSlotEl = container.querySelector("#fusion-mat-slot");
  const prevSlotEl = container.querySelector("#fusion-preview-slot");

  if (baseCard) baseSlotEl.appendChild(createCardElement(baseCard));
  else baseSlotEl.innerHTML = `<p class="sub-text">未選択</p>`;

  if (matCard) matSlotEl.appendChild(createCardElement(matCard));
  else matSlotEl.innerHTML = `<p class="sub-text">未選択</p>`;

  if (previewCard) prevSlotEl.appendChild(createCardElement(previewCard));
  else prevSlotEl.innerHTML = `<p class="sub-text">2枚選択で表示</p>`;

  const poolGrid = container.querySelector("#fusion-pool-grid");
  if (freeCards.length === 0) {
    poolGrid.innerHTML = `<p class="sub-text">合成に使用できる未装備カードがありません。</p>`;
  } else {
    for (const c of freeCards) {
      const isBase = c.uid === selectedFusionBaseUid;
      const isMat = c.uid === selectedFusionMatUid;
      const statusLabel = isBase ? "ベース選択中" : isMat ? "素材選択中" : "";
      const cardEl = createCardElement(c, { statusLabel });
      cardEl.style.cursor = "pointer";
      cardEl.addEventListener("click", () => {
        if (isBase) {
          selectedFusionBaseUid = null;
        } else if (isMat) {
          selectedFusionMatUid = null;
        } else if (!selectedFusionBaseUid) {
          selectedFusionBaseUid = c.uid;
        } else {
          selectedFusionMatUid = c.uid;
        }
        renderSynthesisTab(callbacks);
      });
      poolGrid.appendChild(cardEl);
    }
  }

  container.querySelector("#btn-clear-fusion")?.addEventListener("click", () => {
    selectedFusionBaseUid = null;
    selectedFusionMatUid = null;
    renderSynthesisTab(callbacks);
  });

  container.querySelector("#btn-exec-fusion")?.addEventListener("click", () => {
    const res = executeCardFusion(selectedFusionBaseUid, selectedFusionMatUid);
    if (!res.ok) {
      alert(res.reason);
      return;
    }
    selectedFusionMatUid = null;
    alert(`「${res.fusedCard.name}」への合成に成功しました！`);
    renderHomeScreen(callbacks);
  });
}
