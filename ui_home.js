// ==========================================
// ui_home.js : 拠点画面UI
// ・中断セーブデータの再開・破棄バナー
// ・ステージ選択 ＆ 現在の強化上限サマリー
// ・出撃パーティー編成（最大3人）＆ 4部位装備＆カード挿入＆技カスタマイズ
// ・無限倉庫（4軸検索フィルター ＋ ページ送り）
// ・同種カード3枚合成進化（N → R → SR → SSR → UR → LR → MYTHIC）
// ==========================================

import {
  RARITY_ORDER,
  filterCardInstances,
  createCardElement,
  resolveCard
} from "./card.js";

import {
  getSkillMaster,
  getElementBadgeHtml,
  getRoleBadgeHtml,
  getRoleMaster
} from "./character.js";

import {
  appState,
  WAREHOUSE_PAGE_SIZE,
  createDefaultCardFilter,
  createDefaultUpgrades,
  getMaxSocketsPerEquipment,
  getCurrentPackDrawCount,
  getCurrentTurnConsumeLimit,
  persistSaveData,
  clearSuspendedBattleRun,
  getAllEquippedCardUids
} from "./state.js";

import {
  syncGlobalHeaderStats,
  openModal,
  closeModal,
  renderPartyGearEditor
} from "./ui_flow.js";

import {
  getAllCharacterMasters,
  findCharacterMaster
} from "./system.js";

let isHomeStaticEventsBound = false;
let homeCallbacks = {};

const homeUiState = {
  activeTab: "tab-allies",
  warehouseFilter: createDefaultCardFilter(),
  warehousePage: 0
};

/**
 * 拠点画面全体の描画エントリーポイント
 */
export function renderHomeScreen(callbacks = {}) {
  homeCallbacks = { ...homeCallbacks, ...callbacks };
  const { saveData } = appState;
  if (!saveData) return;

  if (!saveData.upgrades) {
    saveData.upgrades = createDefaultUpgrades();
  }

  bindHomeStaticEvents();
  syncGlobalHeaderStats();

  renderSuspendedBanner();
  renderStageList();
  renderHomeUpgradesSummary();
  renderPartySlotsSection();
  renderAllyRosterTab();
  renderWarehouseTab();
  renderSynthesisTab();
}

/**
 * 拠点画面の静的イベントバインド
 */
function bindHomeStaticEvents() {
  if (isHomeStaticEventsBound) return;

  // エンドレス出撃ボタン
  document.getElementById("btn-start-endless")?.addEventListener("click", () => {
    if (typeof homeCallbacks.onStartEndless === "function") {
      homeCallbacks.onStartEndless();
    }
  });

  // 右パネルのタブ切替（仲間解放・無限倉庫・同種カード合成）
  document.querySelectorAll("#screen-home .tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const targetTab = btn.dataset.tab;
      if (!targetTab) return;
      homeUiState.activeTab = targetTab;

      document.querySelectorAll("#screen-home .tab-btn").forEach(b => {
        b.classList.toggle("active", b.dataset.tab === targetTab);
      });
      document.querySelectorAll("#screen-home .tab-content").forEach(pane => {
        pane.classList.toggle("active", pane.id === targetTab);
      });

      if (targetTab === "tab-warehouse") renderWarehouseTab();
      if (targetTab === "tab-synthesis") renderSynthesisTab();
    });
  });

  // 倉庫検索フィルターイベント
  const syncWarehouseFilter = () => {
    homeUiState.warehouseFilter = {
      keyword: document.getElementById("filter-card-keyword")?.value || "",
      rarity: document.getElementById("filter-card-rarity")?.value || "all",
      element: document.getElementById("filter-card-element")?.value || "all",
      plusType: document.getElementById("filter-card-plus")?.value || "all",
      minusType: document.getElementById("filter-card-minus")?.value || "all",
      category: document.getElementById("filter-card-category")?.value || "all"
    };
    homeUiState.warehousePage = 0;
    renderWarehouseTab();
  };

  document
    .getElementById("filter-card-keyword")
    ?.addEventListener("input", syncWarehouseFilter);

  [
    "filter-card-rarity",
    "filter-card-element",
    "filter-card-plus",
    "filter-card-minus",
    "filter-card-category"
  ].forEach(id => {
    document.getElementById(id)?.addEventListener("change", syncWarehouseFilter);
  });

  document
    .getElementById("btn-reset-warehouse-filter")
    ?.addEventListener("click", () => {
      homeUiState.warehouseFilter = createDefaultCardFilter();
      homeUiState.warehousePage = 0;

      const kw = document.getElementById("filter-card-keyword");
      if (kw) kw.value = "";
      [
        "filter-card-rarity",
        "filter-card-element",
        "filter-card-plus",
        "filter-card-minus",
        "filter-card-category"
      ].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = "all";
      });

      renderWarehouseTab();
    });

  // 倉庫ページ送りボタン
  document
    .getElementById("btn-warehouse-prev-page")
    ?.addEventListener("click", () => {
      if (homeUiState.warehousePage > 0) {
        homeUiState.warehousePage -= 1;
        renderWarehouseTab();
      }
    });

  document
    .getElementById("btn-warehouse-next-page")
    ?.addEventListener("click", () => {
      homeUiState.warehousePage += 1;
      renderWarehouseTab();
    });

  isHomeStaticEventsBound = true;
}

/**
 * ① 中断セーブデータの再開・破棄バナー
 */
function renderSuspendedBanner() {
  const banner = document.getElementById("suspended-run-banner");
  if (!banner) return;

  const suspended = appState.saveData?.suspendedRun;
  if (!suspended || !suspended.runState?.battleState) {
    banner.classList.add("hidden");
    banner.innerHTML = "";
    return;
  }

  const bs = suspended.runState.battleState;
  const savedDate = suspended.savedAt
    ? new Date(suspended.savedAt).toLocaleString("ja-JP")
    : "保存済み";

  banner.classList.remove("hidden");
  banner.innerHTML = `
    <div>
      <strong style="color:#fde047; font-size:0.95rem;">⏸ 中断中のバトルデータがあります</strong>
      <div class="sub-text" style="margin:2px 0 0 0;">
        ステージ: <strong>${bs.stageName}</strong> ／ WAVE <strong>${bs.waveNumber}</strong> ／ ターン <strong>${bs.turn}</strong>（保存日時: ${savedDate}）
      </div>
    </div>
    <div style="display:flex; gap:8px;">
      <button id="btn-resume-suspended-run" class="btn btn-accent">▶ 戦闘を再開する</button>
      <button id="btn-discard-suspended-run" class="btn btn-small btn-danger">破棄する</button>
    </div>
  `;

  banner
    .querySelector("#btn-resume-suspended-run")
    ?.addEventListener("click", () => {
      if (typeof homeCallbacks.onResumeSuspended === "function") {
        homeCallbacks.onResumeSuspended();
      }
    });

  banner
    .querySelector("#btn-discard-suspended-run")
    ?.addEventListener("click", () => {
      if (!confirm("中断セーブデータを破棄しますか？")) return;
      clearSuspendedBattleRun();
      renderSuspendedBanner();
    });
}

/**
 * ② ステージ一覧＆現在の永久強化上限サマリー
 */
function renderStageList() {
  const container = document.getElementById("stage-list");
  if (!container) return;

  const stages = homeCallbacks.stages || [];
  const clearedIds = appState.saveData?.clearedStageIds || [];
  container.innerHTML = "";

  for (const st of stages) {
    const isCleared = clearedIds.includes(st.id);
    const card = document.createElement("div");
    card.className = "detail-chip";
    card.style.cssText =
      "display:flex; flex-direction:column; gap:6px; padding:10px;";

    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
        <strong>${st.name}</strong>
        ${
          isCleared
            ? `<span class="badge" style="background:rgba(16,185,129,0.2); border-color:#34d399; color:#6ee7b7;">CLEAR済</span>`
            : `<span class="badge">全${st.totalWaves}WAVE</span>`
        }
      </div>
      <div class="sub-text" style="margin:0; font-size:0.78rem;">${st.description}</div>
      <div style="display:flex; justify-content:space-between; align-items:center; margin-top:2px;">
        <span style="font-size:0.75rem; color:#94a3b8;">制限: ${st.maxTurns}ターン / WAVE</span>
        <button class="btn btn-small btn-primary">出撃する</button>
      </div>
    `;

    card.querySelector("button")?.addEventListener("click", () => {
      if (typeof homeCallbacks.onStartStage === "function") {
        homeCallbacks.onStartStage(st.id);
      }
    });

    container.appendChild(card);
  }
}

function renderHomeUpgradesSummary() {
  const box = document.getElementById("home-upgrades-summary");
  if (!box) return;

  const upg = appState.saveData?.upgrades || createDefaultUpgrades();
  const consumeLimit = getCurrentTurnConsumeLimit();
  const consumeText = consumeLimit === Infinity ? "無限 (∞)" : `${consumeLimit} 枚`;

  box.innerHTML = `
    <div style="font-weight:bold; color:#93c5fd; margin-bottom:4px;">✨ 現在の強化上限ステータス（中間ショップで解放）</div>
    <div style="display:grid; grid-template-columns:1fr 1fr; gap:4px; font-size:0.78rem;">
      <div>🍀 パック運気: <strong>Lv.${upg.luckLevel || 0}</strong></div>
      <div>📦 パック排出枚数: <strong>${getCurrentPackDrawCount()} 枚</strong></div>
      <div>💎 装備カード枠: <strong>${getMaxSocketsPerEquipment()} 枠</strong></div>
      <div>🔥 1ターン消費上限: <strong>${consumeText}</strong></div>
    </div>
  `;
}

/**
 * ③ 中央：出撃パーティー編成（最大3人）＆ 4部位装備カスタマイズ
 */
function renderPartySlotsSection() {
  const container = document.getElementById("party-slots");
  const { saveData } = appState;
  if (!container || !saveData) return;

  const partyIds = saveData.partyAllyIds || [];
  container.innerHTML = "";

  if (partyIds.length === 0) {
    container.innerHTML = `<p class="sub-text">出撃パーティーが空です。右の「仲間解放・控え」から編成してください。</p>`;
    return;
  }

  const partyMasters = partyIds
    .map(id => findCharacterMaster(id))
    .filter(Boolean);

  // 4部位装備＆カードソケットエディタを描画
  const gearContainer = document.createElement("div");
  gearContainer.className = "stack-list";
  renderPartyGearEditor(gearContainer, partyMasters, () => renderHomeScreen());
  container.appendChild(gearContainer);

  // 各キャラの技変更・パーティー外し操作バー
  for (const m of partyMasters) {
    const allyId = m.id || m.allyId;
    const loadout = saveData.allyLoadouts[allyId] || {};
    const skills = loadout.selectedSkills || m.defaultSkills || [];
    const skillNames = skills
      .map(sId => getSkillMaster(sId)?.name || sId)
      .join(" / ");

    const bar = document.createElement("div");
    bar.className = "detail-chip";
    bar.style.cssText =
      "display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; background:#0f1523;";
    bar.innerHTML = `
      <div style="font-size:0.76rem;">
        <strong>${m.name}</strong> のセット技: <span style="color:#93c5fd;">${skillNames}</span>
      </div>
      <div style="display:flex; gap:6px;">
        <button class="btn btn-small btn-secondary btn-edit-skills">技変更</button>
        <button class="btn btn-small btn-danger btn-remove-party" ${partyIds.length <= 1 ? "disabled" : ""}>控えへ戻す</button>
      </div>
    `;

    bar.querySelector(".btn-edit-skills")?.addEventListener("click", () => {
      openSkillSelectModal(m, () => renderHomeScreen());
    });

    bar.querySelector(".btn-remove-party")?.addEventListener("click", () => {
      if (saveData.partyAllyIds.length <= 1) return;
      saveData.partyAllyIds = saveData.partyAllyIds.filter(id => id !== allyId);
      persistSaveData();
      renderHomeScreen();
    });

    container.appendChild(bar);
  }
}

/**
 * モーダル：キャラクターの技4枠カスタマイズ
 */
/**
 * モーダル：キャラクターの技4枠カスタマイズ（6個の習得技から4つ選択）
 */
function openSkillSelectModal(charMaster, onUpdated) {
  const { saveData } = appState;
  const allyId = charMaster.id || charMaster.allyId;
  const loadout = saveData.allyLoadouts[allyId];
  if (!Array.isArray(loadout.selectedSkills)) {
    loadout.selectedSkills = [...(charMaster.defaultSkills || [])];
  }

  // 習得技が6個未満の場合は汎用技を補完して6個表示
  const baseLearnable = [...(charMaster.learnableSkills || charMaster.defaultSkills || [])];
  const fallbackSkills = ["sk_slash", "sk_heavy_blow", "sk_heal_light", "sk_power_charge", "sk_aqua_guard", "sk_wind_cheer"];
  for (const sId of fallbackSkills) {
    if (baseLearnable.length >= 6) break;
    if (!baseLearnable.includes(sId)) {
      baseLearnable.push(sId);
    }
  }

  openModal(`${charMaster.name} の技セット編集（${baseLearnable.length}種から最大4つ選択）`, bodyEl => {
    for (const sId of baseLearnable) {
      const sk = getSkillMaster(sId);
      if (!sk) continue;
      const isSelected = loadout.selectedSkills.includes(sId);

      const row = document.createElement("div");
      row.className = "detail-chip";
      row.style.cssText =
        "display:flex; justify-content:space-between; align-items:center; gap:8px;";
      row.innerHTML = `
        <div>
          <strong>${sk.name}</strong>
          <div class="sub-text" style="margin:2px 0 0 0; font-size:0.76rem;">${sk.description || ""}</div>
        </div>
        <button class="btn btn-small ${isSelected ? "btn-danger" : "btn-primary"}">
          ${isSelected ? "外す" : "セット"}
        </button>
      `;

      row.querySelector("button")?.addEventListener("click", () => {
        if (isSelected) {
          if (loadout.selectedSkills.length <= 1) {
            alert("最低1つの技が必要です。");
            return;
          }
          loadout.selectedSkills = loadout.selectedSkills.filter(id => id !== sId);
        } else {
          if (loadout.selectedSkills.length >= 4) {
            alert("セットできる技は最大4つまでです。");
            return;
          }
          loadout.selectedSkills.push(sId);
        }
        persistSaveData();
        if (onUpdated) onUpdated();
        openSkillSelectModal(charMaster, onUpdated);
      });

      bodyEl.appendChild(row);
    }
  });
}

/**
 * ④ 右タブ1：仲間解放・控えメンバー一覧
 */
function renderAllyRosterTab() {
  const container = document.getElementById("ally-roster-list");
  const { saveData } = appState;
  if (!container || !saveData) return;

  const roster = getAllCharacterMasters();
  const unlockedIds = saveData.unlockedAllyIds || [];
  const partyIds = saveData.partyAllyIds || [];
  container.innerHTML = "";

  for (const m of roster) {
    const allyId = m.id || m.allyId;
    const isUnlocked = unlockedIds.includes(allyId);
    const inParty = partyIds.includes(allyId);
    const unlockCost = m.unlockCost || 200;
    const roleInfo = getRoleMaster(m.role);

    const card = document.createElement("div");
    card.className = "detail-chip";
    card.style.cssText = "display:flex; flex-direction:column; gap:6px; padding:10px;";

    let actionBtnHtml = "";
    if (!isUnlocked) {
      actionBtnHtml = `<button class="btn btn-small btn-accent btn-unlock-ally" ${saveData.gold < unlockCost ? "disabled" : ""}>解放する (${unlockCost}G)</button>`;
    } else if (inParty) {
      actionBtnHtml = `<span class="badge" style="color:#6ee7b7; border-color:#34d399;">出撃メンバー中</span>`;
    } else {
      actionBtnHtml = `<button class="btn btn-small btn-primary btn-join-party" ${partyIds.length >= 3 ? "disabled" : ""}>${partyIds.length >= 3 ? "編成満員(3人)" : "パーティーへ編成"}</button>`;
    }

    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
        <div>
          ${getElementBadgeHtml(m.element)}
          <strong>${m.name}</strong>
          ${getRoleBadgeHtml(m.role)}
        </div>
        ${actionBtnHtml}
      </div>
      <div class="sub-text" style="margin:0; font-size:0.76rem;">
        ${roleInfo?.description || ""} ／ HP:${m.baseStats?.maxHp || 300} 物攻:${m.baseStats?.physAtk || 30} 特攻:${m.baseStats?.specAtk || 30} 速度:${m.baseStats?.speed || 30}
      </div>
    `;

    card.querySelector(".btn-unlock-ally")?.addEventListener("click", () => {
      if (saveData.gold < unlockCost) return;
      saveData.gold -= unlockCost;
      saveData.unlockedAllyIds.push(allyId);
      if (!saveData.allyLoadouts[allyId]) {
        saveData.allyLoadouts[allyId] = {
          weapon: null,
          helmet: null,
          necklace: null,
          ring: null,
          charCardUids: [],
          selectedSkills: m.defaultSkills ? [...m.defaultSkills] : ["sk_slash"]
        };
      }
      persistSaveData();
      renderHomeScreen();
    });

    card.querySelector(".btn-join-party")?.addEventListener("click", () => {
      if (saveData.partyAllyIds.length >= 3) return;
      saveData.partyAllyIds.push(allyId);
      persistSaveData();
      renderHomeScreen();
    });

    container.appendChild(card);
  }
}

/**
 * ⑤ 右タブ2：無限倉庫（4軸検索フィルター ＋ ページ送り）
 */
function renderWarehouseTab() {
  const listEl = document.getElementById("owned-cards-list");
  const { saveData } = appState;
  if (!listEl || !saveData) return;

  const equippedSet = new Set(getAllEquippedCardUids());
  const filtered = filterCardInstances(
    saveData.ownedCards || [],
    homeUiState.warehouseFilter
  );

  const totalCount = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / WAREHOUSE_PAGE_SIZE));
  if (homeUiState.warehousePage >= totalPages) {
    homeUiState.warehousePage = totalPages - 1;
  }
  if (homeUiState.warehousePage < 0) {
    homeUiState.warehousePage = 0;
  }

  const indicator = document.getElementById("warehouse-page-indicator");
  if (indicator) {
    indicator.textContent = `${homeUiState.warehousePage + 1} / ${totalPages} ページ (全${totalCount}枚)`;
  }

  const prevBtn = document.getElementById("btn-warehouse-prev-page");
  const nextBtn = document.getElementById("btn-warehouse-next-page");
  if (prevBtn) prevBtn.disabled = homeUiState.warehousePage <= 0;
  if (nextBtn) nextBtn.disabled = homeUiState.warehousePage >= totalPages - 1;

  const start = homeUiState.warehousePage * WAREHOUSE_PAGE_SIZE;
  const slice = filtered.slice(start, start + WAREHOUSE_PAGE_SIZE);

  listEl.innerHTML = "";
  if (slice.length === 0) {
    listEl.innerHTML = `<p class="sub-text">条件に一致するカードが倉庫にありません。</p>`;
    return;
  }

  for (const cInst of slice) {
    const cardEl = createCardElement(cInst);
    if (equippedSet.has(cInst.uid)) {
      const tag = document.createElement("div");
      tag.className = "consume-tag";
      tag.style.background = "#38bdf8";
      tag.textContent = "装備中";
      cardEl.appendChild(tag);
    }
    listEl.appendChild(cardEl);
  }
}

/**
 * ⑥ 右タブ3：同種カード3枚合成進化（N → R → SR → SSR → UR → LR → MYTHIC）
 */
function renderSynthesisTab() {
  const container = document.getElementById("synthesis-candidates-list");
  const { saveData } = appState;
  if (!container || !saveData) return;

  const equippedSet = new Set(getAllEquippedCardUids());
  const groups = new Map();

  for (const cInst of saveData.ownedCards || []) {
    if (equippedSet.has(cInst.uid)) continue; // 装備中のカードは誤合成防止のため除外
    const resolved = resolveCard(cInst);
    if (!resolved) continue;

    const rIdx = RARITY_ORDER.indexOf(resolved.rarity);
    if (rIdx === -1 || rIdx >= RARITY_ORDER.length - 1) continue; // MYTHICは最高位

    const key = `${resolved.masterId}__${resolved.rarity}`;
    if (!groups.has(key)) {
      groups.set(key, {
        masterId: resolved.masterId,
        name: resolved.name,
        element: resolved.element,
        rarity: resolved.rarity,
        nextRarity: RARITY_ORDER[rIdx + 1],
        instances: []
      });
    }
    groups.get(key).instances.push(cInst);
  }

  const candidateList = Array.from(groups.values()).sort(
    (a, b) => b.instances.length - a.instances.length
  );

  container.innerHTML = "";
  if (candidateList.length === 0) {
    container.innerHTML = `<p class="sub-text">合成可能な未装備カード（同種・同レアリティ3枚以上）がありません。</p>`;
    return;
  }

  for (const grp of candidateList) {
    const canSynthesize = grp.instances.length >= 3;
    const row = document.createElement("div");
    row.className = "detail-chip";
    row.style.cssText =
      "display:flex; justify-content:space-between; align-items:center; gap:8px; padding:10px;";

    row.innerHTML = `
      <div>
        ${getElementBadgeHtml(grp.element)}
        <strong>${grp.name}</strong>
        <div style="font-size:0.78rem; margin-top:2px;">
          <span style="color:#94a3b8;">${grp.rarity}</span> ➔ <strong style="color:#fde047;">${grp.nextRarity}</strong>
          （未装備所持: <strong>${grp.instances.length}</strong> / 3枚）
        </div>
      </div>
      <button class="btn btn-small ${canSynthesize ? "btn-accent" : "btn-secondary"}" ${canSynthesize ? "" : "disabled"}>
        ${canSynthesize ? "3枚合成して進化!" : "枚数不足"}
      </button>
    `;

    row.querySelector("button")?.addEventListener("click", () => {
      if (grp.instances.length < 3) return;
      const toConsume = grp.instances.slice(0, 3).map(c => c.uid);
      const consumeSet = new Set(toConsume);

      saveData.ownedCards = saveData.ownedCards.filter(c => !consumeSet.has(c.uid));
      saveData.ownedCards.push({
        uid: `card_syn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        masterId: grp.masterId,
        rarity: grp.nextRarity
      });

      persistSaveData();
      renderHomeScreen();
    });

    container.appendChild(row);
  }
}
