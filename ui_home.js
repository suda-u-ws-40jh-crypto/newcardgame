// ==========================================
// ui_home.js : 拠点UI（中断再開・4部位装備カスタマイズ・倉庫4軸検索＆ページ送り・カード合成）
// ==========================================

import {
  RARITY_ORDER,
  ELEMENT_LABELS,
  CATEGORY_LABELS,
  resolveCard,
  filterCardInstances,
  synthesizeCards,
  getSynthesizableGroups,
  formatPlusText,
  formatMinusText,
  createCardElement
} from "./card.js";

import * as charMod from "./character.js";

import {
  resolveEquipment,
  formatWeaponStats
} from "./weapon.js";

import {
  appState,
  WAREHOUSE_PAGE_SIZE,
  EQUIP_SLOT_KEYS,
  EQUIP_SLOT_LABELS,
  createDefaultCardFilter,
  getMaxSocketsPerEquipment,
  getCurrentPackDrawCount,
  getCurrentTurnConsumeLimit,
  persistSaveData,
  hasSuspendedBattleRun,
  clearSuspendedBattleRun,
  getAllEquippedCardUids,
  getAllyEquippedItem
} from "./state.js";

const {
  getSkillMaster,
  getElementBadgeHtml,
  getRoleBadgeHtml
} = charMod;

/**
 * ステージ定義一覧
 */
export const STAGE_MASTERS = [
  {
    id: "stage_1",
    name: "第1章：反転の黎明",
    description: "負乗算の基本を学ぶ入門ステージ（全3WAVE・規定18ターン）",
    waves: 3,
    maxTurns: 18,
    enemyLevel: 1,
    clearGold: 220,
    carryoverLimit: 2
  },
  {
    id: "stage_2",
    name: "第2章：蒼炎の回廊",
    description: "属性相性と前衛・後衛の陣形が試される中級ステージ（全4WAVE・規定24ターン）",
    waves: 4,
    maxTurns: 24,
    enemyLevel: 2,
    clearGold: 380,
    carryoverLimit: 3
  },
  {
    id: "stage_3",
    name: "第3章：虚無の双極塔",
    description: "複数の負乗算コンボと4部位装備が鍵を握る上級ステージ（全5WAVE・規定30ターン）",
    waves: 5,
    maxTurns: 30,
    enemyLevel: 3,
    clearGold: 600,
    carryoverLimit: 4
  },
  {
    id: "stage_4",
    name: "第4章：神話の終焉領域",
    description: "UR〜MYTHIC装備・カードが真価を発揮する最高峰ステージ（全6WAVE・規定36ターン）",
    waves: 6,
    maxTurns: 36,
    enemyLevel: 4,
    clearGold: 950,
    carryoverLimit: 5
  }
];

/**
 * character.js の仲間マスター取得（万一未定義でもフォールバック動作）
 */
export function getAllAllyMasters() {
  if (Array.isArray(charMod.ALLY_MASTERS) && charMod.ALLY_MASTERS.length > 0) {
    return charMod.ALLY_MASTERS;
  }
  return [
    {
      id: "ally_ignis",
      name: "イグニス・紅蓮の剣士",
      element: "fire",
      role: "attack",
      unlockCost: 0,
      baseStats: { maxHp: 320, physAtk: 48, specAtk: 22, physDef: 26, specDef: 20, speed: 34 },
      skillPool: ["sk_slash", "sk_flame_burst", "sk_power_charge", "sk_all_cleave"]
    },
    {
      id: "ally_aqua",
      name: "アクア・蒼海の賢者",
      element: "water",
      role: "support",
      unlockCost: 0,
      baseStats: { maxHp: 280, physAtk: 18, specAtk: 46, physDef: 22, specDef: 34, speed: 30 },
      skillPool: ["sk_aqua_bolt", "sk_heal_single", "sk_heal_all", "sk_party_buff"]
    },
    {
      id: "ally_ventus",
      name: "ヴェントゥス・翠風の盾騎士",
      element: "wind",
      role: "defense",
      unlockCost: 0,
      baseStats: { maxHp: 420, physAtk: 30, specAtk: 20, physDef: 44, specDef: 36, speed: 26 },
      skillPool: ["sk_shield_bash", "sk_gale_pierce", "sk_iron_guard", "sk_party_buff"]
    },
    {
      id: "ally_lux",
      name: "ルクス・聖光の審問官",
      element: "light",
      role: "attack",
      unlockCost: 300,
      baseStats: { maxHp: 310, physAtk: 26, specAtk: 54, physDef: 24, specDef: 32, speed: 38 },
      skillPool: ["sk_holy_ray", "sk_judgement_all", "sk_heal_single", "sk_power_charge"]
    },
    {
      id: "ally_nox",
      name: "ノクス・深淵の暗殺者",
      element: "dark",
      role: "attack",
      unlockCost: 450,
      baseStats: { maxHp: 295, physAtk: 56, specAtk: 42, physDef: 20, specDef: 22, speed: 46 },
      skillPool: ["sk_shadow_fang", "sk_abyss_nova", "sk_power_charge", "sk_all_cleave"]
    }
  ];
}

export function getAllyMasterById(allyId) {
  return getAllAllyMasters().find(a => a.id === allyId) || null;
}

let isHomeEventsBound = false;
let homeCallbacks = {};

/**
 * 汎用モーダルを開く
 */
export function openAppModal(title, renderBodyFn) {
  const overlay = document.getElementById("modal-overlay");
  const titleEl = document.getElementById("modal-title");
  const bodyEl = document.getElementById("modal-body");
  if (!overlay || !titleEl || !bodyEl) return;

  titleEl.textContent = title;
  bodyEl.innerHTML = "";
  renderBodyFn(bodyEl, closeAppModal);
  overlay.classList.remove("hidden");
}

/**
 * 汎用モーダルを閉じる
 */
export function closeAppModal() {
  const overlay = document.getElementById("modal-overlay");
  if (overlay) overlay.classList.add("hidden");
}

/**
 * 拠点UIに必要な動的DOM要素（中断バナー・倉庫検索・合成・ページ送り）を構築
 */
function ensureHomeEnhancedDom() {
  // 1. 中断戦闘再開バナー（#screen-home の先頭に挿入）
  const homeScreen = document.getElementById("screen-home");
  const homeGrid = homeScreen?.querySelector(".home-grid");
  if (homeScreen && homeGrid && !document.getElementById("suspended-run-banner")) {
    const banner = document.createElement("div");
    banner.id = "suspended-run-banner";
    banner.className = "panel hidden";
    banner.style.cssText =
      "margin-bottom:14px; border:2px solid #f59e0b; background:linear-gradient(90deg, rgba(245,158,11,0.18), rgba(30,41,59,0.95)); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;";
    homeScreen.insertBefore(banner, homeGrid);
  }

  // 2. 無限倉庫タブ内の検索・合成・ページ送りコントロール
  const tabWarehouse = document.getElementById("tab-warehouse");
  const ownedCardsList = document.getElementById("owned-cards-list");
  if (tabWarehouse && ownedCardsList && !document.getElementById("warehouse-synth-panel")) {
    // 既存の簡易フィルターバーを置き換える形で高機能コントロールを構築
    const oldFilterBar = tabWarehouse.querySelector(".filter-bar");
    if (oldFilterBar) oldFilterBar.remove();

    const synthPanel = document.createElement("div");
    synthPanel.id = "warehouse-synth-panel";
    synthPanel.style.cssText =
      "margin-bottom:12px; padding:10px 12px; border-radius:8px; background:rgba(168,85,247,0.14); border:1px solid rgba(192,132,252,0.45);";

    const filterPanel = document.createElement("div");
    filterPanel.id = "warehouse-advanced-filter";
    filterPanel.style.cssText =
      "margin-bottom:10px; padding:10px; border-radius:8px; background:rgba(15,23,42,0.85); border:1px solid #2d3852; display:flex; flex-direction:column; gap:8px;";
    filterPanel.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
        <strong style="color:#93c5fd; font-size:0.86rem;">🔍 倉庫カード4軸検索（レアリティ・属性・プラス効果・マイナス効果）</strong>
        <button id="btn-wh-filter-reset" class="btn btn-small btn-secondary">条件リセット</button>
      </div>
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(135px, 1fr)); gap:6px;">
        <select id="wh-filter-rarity" style="background:#141a29; color:#fff; border:1px solid #334155; border-radius:5px; padding:5px;">
          <option value="all">全レアリティ</option>
          ${RARITY_ORDER.map(r => `<option value="${r}">${r}</option>`).join("")}
        </select>
        <select id="wh-filter-element" style="background:#141a29; color:#fff; border:1px solid #334155; border-radius:5px; padding:5px;">
          <option value="all">全属性</option>
          <option value="fire">火属性</option>
          <option value="water">水属性</option>
          <option value="wind">風属性</option>
          <option value="light">光属性</option>
          <option value="dark">闇属性</option>
          <option value="none">無属性</option>
        </select>
        <select id="wh-filter-plus" style="background:#141a29; color:#fff; border:1px solid #334155; border-radius:5px; padding:5px;">
          <option value="all">全プラス効果</option>
          <option value="physAtk">物攻アップ</option>
          <option value="specAtk">特攻アップ</option>
          <option value="physDef">物防アップ</option>
          <option value="speed">速度アップ</option>
          <option value="damageBonus">与ダメ倍率</option>
          <option value="healTurn">毎ターンHP回復</option>
          <option value="lifesteal">HP吸収</option>
        </select>
        <select id="wh-filter-minus" style="background:#141a29; color:#fff; border:1px solid #334155; border-radius:5px; padding:5px;">
          <option value="all">全マイナス効果</option>
          <option value="mul_physAtk">負乗算：物攻</option>
          <option value="mul_specAtk">負乗算：特攻</option>
          <option value="mul_finalDamage">負乗算：最終攻撃</option>
          <option value="mul_speed">負乗算：速度</option>
          <option value="percent_stat">ステータス低下(%)</option>
          <option value="percent_hp">HP代償(%)</option>
        </select>
        <select id="wh-filter-category" style="background:#141a29; color:#fff; border:1px solid #334155; border-radius:5px; padding:5px;">
          <option value="all">全カテゴリ</option>
          <option value="weapon">装備専用</option>
          <option value="character">キャラ専用</option>
          <option value="general">汎用</option>
        </select>
        <input id="wh-filter-keyword" type="text" placeholder="カード名・効果検索..." style="background:#141a29; color:#fff; border:1px solid #334155; border-radius:5px; padding:5px 8px;" />
      </div>
    `;

    const pagerBar = document.createElement("div");
    pagerBar.id = "warehouse-pager-bar";
    pagerBar.style.cssText =
      "display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; padding:6px 10px; background:#141a29; border:1px solid #2d3852; border-radius:6px; font-size:0.84rem;";
    pagerBar.innerHTML = `
      <span id="wh-count-info" style="color:#cbd5e1;">表示中: 0 枚</span>
      <div style="display:flex; align-items:center; gap:8px;">
        <button id="btn-wh-prev-page" class="btn btn-small btn-secondary">◀ 前ページ</button>
        <strong id="wh-page-indicator" style="color:#fde047;">1 / 1 ページ</strong>
        <button id="btn-wh-next-page" class="btn btn-small btn-secondary">次ページ ▶</button>
      </div>
    `;

    tabWarehouse.insertBefore(synthPanel, ownedCardsList);
    tabWarehouse.insertBefore(filterPanel, ownedCardsList);
    tabWarehouse.insertBefore(pagerBar, ownedCardsList);
  }
}

/**
 * 拠点画面全体の描画エントリーポイント
 */
export function renderHomeScreen(callbacks = {}) {
  homeCallbacks = { ...homeCallbacks, ...callbacks };
  ensureHomeEnhancedDom();

  if (!isHomeEventsBound) {
    bindHomeEvents();
    isHomeEventsBound = true;
  }

  updateTopResourceHeader();
  renderSuspendedBattleBanner();
  renderStageSelectionList();
  renderPartySlotsEditor(document.getElementById("party-slots"), false);
  renderAllyRosterTab();
  renderWarehouseTab();
}

export function updateTopResourceHeader() {
  const { saveData } = appState;
  if (!saveData) return;
  const goldEl = document.getElementById("player-gold");
  const cardsEl = document.getElementById("total-cards-count");
  if (goldEl) goldEl.textContent = saveData.gold ?? 0;
  if (cardsEl) cardsEl.textContent = saveData.ownedCards?.length ?? 0;
}

function bindHomeEvents() {
  // タブ切り替え（仲間解放・控え / 無限倉庫）
  document.querySelectorAll("#screen-home .tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const targetId = btn.dataset.tab;
      document
        .querySelectorAll("#screen-home .tab-btn")
        .forEach(b => b.classList.remove("active"));
      document
        .querySelectorAll("#screen-home .tab-content")
        .forEach(c => c.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(targetId)?.classList.add("active");
    });
  });

  // 汎用モーダル閉じる
  document.getElementById("btn-close-modal")?.addEventListener("click", closeAppModal);
  document.getElementById("modal-overlay")?.addEventListener("click", e => {
    if (e.target.id === "modal-overlay") closeAppModal();
  });

  // エンドレスモード出撃
  document.getElementById("btn-start-endless")?.addEventListener("click", () => {
    if (homeCallbacks.onStartStage) {
      homeCallbacks.onStartStage({
        id: "stage_endless",
        name: "エンドレス深淵モード",
        waves: Infinity,
        maxTurns: 999,
        enemyLevel: 2,
        clearGold: 0,
        carryoverLimit: Infinity,
        isEndless: true
      });
    }
  });

  // 倉庫4軸検索フィルターイベント
  const syncWhFilter = () => {
    appState.warehouseFilter = {
      rarity: document.getElementById("wh-filter-rarity")?.value || "all",
      element: document.getElementById("wh-filter-element")?.value || "all",
      plusType: document.getElementById("wh-filter-plus")?.value || "all",
      minusType: document.getElementById("wh-filter-minus")?.value || "all",
      category: document.getElementById("wh-filter-category")?.value || "all",
      keyword: document.getElementById("wh-filter-keyword")?.value || ""
    };
    appState.warehousePage = 0;
    renderWarehouseTab();
  };

  [
    "wh-filter-rarity",
    "wh-filter-element",
    "wh-filter-plus",
    "wh-filter-minus",
    "wh-filter-category"
  ].forEach(id => {
    document.getElementById(id)?.addEventListener("change", syncWhFilter);
  });

  document
    .getElementById("wh-filter-keyword")
    ?.addEventListener("input", syncWhFilter);

  document
    .getElementById("btn-wh-filter-reset")
    ?.addEventListener("click", () => {
      appState.warehouseFilter = createDefaultCardFilter();
      appState.warehousePage = 0;
      [
        "wh-filter-rarity",
        "wh-filter-element",
        "wh-filter-plus",
        "wh-filter-minus",
        "wh-filter-category"
      ].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = "all";
      });
      const kw = document.getElementById("wh-filter-keyword");
      if (kw) kw.value = "";
      renderWarehouseTab();
    });

  // 倉庫ページ送り
  document.getElementById("btn-wh-prev-page")?.addEventListener("click", () => {
    appState.warehousePage = Math.max(0, appState.warehousePage - 1);
    renderWarehouseTab();
  });

  document.getElementById("btn-wh-next-page")?.addEventListener("click", () => {
    appState.warehousePage += 1;
    renderWarehouseTab();
  });
}

/**
 * 中断中の戦闘セーブ再開バナー
 */
function renderSuspendedBattleBanner() {
  const banner = document.getElementById("suspended-run-banner");
  if (!banner) return;

  if (!hasSuspendedBattleRun()) {
    banner.classList.add("hidden");
    banner.innerHTML = "";
    return;
  }

  const bs = appState.saveData.suspendedRun.battleState;
  const waveText =
    bs.totalWaves === Infinity
      ? `WAVE ${bs.waveNumber} (∞)`
      : `WAVE ${bs.waveNumber} / ${bs.totalWaves}`;

  banner.classList.remove("hidden");
  banner.innerHTML = `
    <div>
      <div style="font-weight:bold; color:#fbbf24; font-size:1rem;">
        ⏸ 中断中の戦闘データがあります：『${bs.stageName}』
      </div>
      <div class="sub-text" style="margin:2px 0 0 0;">
        進行状況: <strong>${waveText}</strong> ／ 経過ターン: <strong>${bs.turn} / ${bs.maxTurns}</strong>（いつでも続きから再開できます）
      </div>
    </div>
    <div style="display:flex; gap:8px;">
      <button id="btn-resume-suspended-battle" class="btn btn-accent">▶ 戦闘を再開する</button>
      <button id="btn-discard-suspended-battle" class="btn btn-small btn-danger">中断データ破棄</button>
    </div>
  `;

  banner
    .querySelector("#btn-resume-suspended-battle")
    ?.addEventListener("click", () => {
      if (homeCallbacks.onResumeSuspendedBattle) {
        homeCallbacks.onResumeSuspendedBattle();
      }
    });

  banner
    .querySelector("#btn-discard-suspended-battle")
    ?.addEventListener("click", () => {
      if (confirm("中断保存されている戦闘データを破棄しますか？")) {
        clearSuspendedBattleRun();
        renderSuspendedBattleBanner();
      }
    });
}

/**
 * ステージ選択リストの描画
 */
function renderStageSelectionList() {
  const container = document.getElementById("stage-list");
  if (!container) return;
  container.innerHTML = "";

  const upgrades = appState.saveData?.upgrades || {};
  const statusSummary = document.createElement("div");
  statusSummary.style.cssText =
    "padding:8px 10px; border-radius:8px; background:rgba(59,130,246,0.12); border:1px solid rgba(96,165,250,0.4); font-size:0.8rem; margin-bottom:6px;";
  const limitVal = getCurrentTurnConsumeLimit();
  statusSummary.innerHTML = `
    <strong style="color:#93c5fd;">現在のショップ強化状況:</strong><br>
    運気Lv: <strong>Lv.${upgrades.luckLevel || 0}</strong> ／
    パック排出: <strong>${getCurrentPackDrawCount()}枚</strong> ／
    装備カード枠: <strong>${getMaxSocketsPerEquipment()}枠</strong> ／
    1ターン消費上限: <strong>${limitVal === Infinity ? "無限(∞)" : `${limitVal}枚`}</strong>
  `;
  container.appendChild(statusSummary);

  for (const st of STAGE_MASTERS) {
    const card = document.createElement("div");
    card.className = "panel";
    card.style.cssText = "padding:12px; background:#192133;";
    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
        <div>
          <strong style="font-size:1rem;">${st.name}</strong>
          <div class="sub-text" style="margin:3px 0;">${st.description}</div>
          <div style="font-size:0.78rem; color:#fde047;">
            クリア報酬: ${st.clearGold} G ／ 持ち帰り上限: ${st.carryoverLimit} 枚
          </div>
        </div>
        <button class="btn btn-primary btn-start-stage" data-stage-id="${st.id}">出撃</button>
      </div>
    `;
    card.querySelector(".btn-start-stage")?.addEventListener("click", () => {
      if (homeCallbacks.onStartStage) {
        homeCallbacks.onStartStage(st);
      }
    });
    container.appendChild(card);
  }
}

/**
 * 出撃パーティー編成＆4部位装備・カード挿入・技カスタマイズ描画
 * （拠点画面とパック開封後の即時入れ替え画面の両方から利用可能）
 */
export function renderPartySlotsEditor(container, isInRun = false, onChangedCallback = null) {
  const { saveData } = appState;
  if (!saveData || !container) return;

  container.innerHTML = "";
  const partyIds = saveData.partyAllyIds || [];
  const maxParty = saveData.maxPartySize || 3;
  const maxSockets = getMaxSocketsPerEquipment();

  const refreshAll = () => {
    persistSaveData();
    updateTopResourceHeader();
    renderPartySlotsEditor(container, isInRun, onChangedCallback);
    if (!isInRun) {
      renderAllyRosterTab();
      renderWarehouseTab();
    }
    if (typeof onChangedCallback === "function") onChangedCallback();
  };

  for (let slotIdx = 0; slotIdx < maxParty; slotIdx++) {
    const allyId = partyIds[slotIdx];
    const allyMaster = allyId ? getAllyMasterById(allyId) : null;

    const slotBox = document.createElement("div");
    slotBox.className = "panel";
    slotBox.style.cssText = "padding:12px; background:#182032; border:1px solid #303d59;";

    if (!allyMaster) {
      slotBox.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="sub-text" style="margin:0;">パーティー枠 ${slotIdx + 1}（空きスロット）</span>
          <span class="badge">控えメンバーから追加可能</span>
        </div>
      `;
      container.appendChild(slotBox);
      continue;
    }

    if (!saveData.allyLoadouts[allyId]) {
      saveData.allyLoadouts[allyId] = {
        weapon: null,
        helmet: null,
        necklace: null,
        ring: null,
        charCardUids: [],
        selectedSkills: (allyMaster.skillPool || []).slice(0, 4)
      };
    }
    const loadout = saveData.allyLoadouts[allyId];

    // 4部位装備（武器・ヘルメット・ネックレス・指輪）のHTML生成
    const equipRowsHtml = EQUIP_SLOT_KEYS.map(slotKey => {
      const eqInst = getAllyEquippedItem(allyId, slotKey);
      const resEq = resolveEquipment(eqInst);
      const socketedCards = (resEq?.socketedCardUids || [])
        .map(uid => resolveCard(saveData.ownedCards.find(c => c.uid === uid)))
        .filter(Boolean);

      const socketChipsHtml =
        socketedCards.length > 0
          ? socketedCards
              .map(
                c =>
                  `<span class="badge" style="font-size:0.72rem; background:#1e293b; border:1px solid #38bdf8;">
                    ${getElementBadgeHtml(c.element)} ${c.name} (${c.rarity})
                  </span>`
              )
              .join(" ")
          : `<span class="sub-text" style="margin:0; font-size:0.74rem;">挿入カードなし</span>`;

      return `
        <div style="padding:7px 9px; border-radius:6px; background:#111726; border:1px solid #263149; margin-bottom:6px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
            <div>
              <strong style="color:#93c5fd;">[${EQUIP_SLOT_LABELS[slotKey]}]</strong>
              ${
                resEq
                  ? `${getElementBadgeHtml(resEq.element)} <strong>${resEq.name}</strong> <span class="badge" style="font-size:0.7rem;">${resEq.rarity}</span> <span class="sub-text" style="margin:0; font-size:0.74rem;">(${formatWeaponStats(resEq)})</span>`
                  : `<span class="sub-text" style="margin:0;">未装備</span>`
              }
            </div>
            <div style="display:flex; gap:5px;">
              <button class="btn btn-small btn-secondary btn-change-equip" data-ally="${allyId}" data-slot="${slotKey}">装備変更</button>
              ${
                resEq
                  ? `<button class="btn btn-small btn-accent btn-manage-sockets" data-ally="${allyId}" data-slot="${slotKey}">カード枠 (${socketedCards.length}/${maxSockets})</button>`
                  : ""
              }
            </div>
          </div>
          ${
            resEq
              ? `<div style="margin-top:5px; display:flex; flex-wrap:wrap; gap:4px; align-items:center;">${socketChipsHtml}</div>`
              : ""
          }
        </div>
      `;
    }).join("");

    // キャラ専用カード枠（最大2枚）
    const charCards = (loadout.charCardUids || [])
      .map(uid => resolveCard(saveData.ownedCards.find(c => c.uid === uid)))
      .filter(Boolean);

    const charCardsHtml =
      charCards.length > 0
        ? charCards
            .map(
              c =>
                `<span class="badge" style="font-size:0.72rem; background:#1e293b; border:1px solid #34d399;">
                  ${getElementBadgeHtml(c.element)} ${c.name} (${c.rarity})
                </span>`
            )
            .join(" ")
        : `<span class="sub-text" style="margin:0; font-size:0.74rem;">キャラ枠カードなし</span>`;

    // 4つの技一覧
    const skillsHtml = (loadout.selectedSkills || [])
      .map(sId => {
        const sk = getSkillMaster(sId);
        return sk ? `<span class="badge" style="font-size:0.73rem;">${sk.name}</span>` : "";
      })
      .join(" ");

    slotBox.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; flex-wrap:wrap; gap:6px;">
        <div>
          ${getElementBadgeHtml(allyMaster.element)}
          <strong style="font-size:1.05rem;">${allyMaster.name}</strong>
          ${getRoleBadgeHtml(allyMaster.role)}
        </div>
        <div style="display:flex; gap:6px;">
          <button class="btn btn-small btn-secondary btn-edit-skills" data-ally="${allyId}">技変更</button>
          ${
            !isInRun && partyIds.length > 1
              ? `<button class="btn btn-small btn-danger btn-remove-party" data-ally="${allyId}">外す</button>`
              : ""
          }
        </div>
      </div>

      ${equipRowsHtml}

      <div style="padding:7px 9px; border-radius:6px; background:#111726; border:1px solid #263149; margin-bottom:6px;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <div>
            <strong style="color:#6ee7b7;">[キャラカード枠]</strong>
            ${charCardsHtml}
          </div>
          <button class="btn btn-small btn-primary btn-manage-char-cards" data-ally="${allyId}">
            枠編集 (${charCards.length}/2)
          </button>
        </div>
      </div>

      <div style="font-size:0.78rem; display:flex; flex-wrap:wrap; gap:4px; align-items:center;">
        <span style="color:#94a3b8;">セット技:</span> ${skillsHtml}
      </div>
    `;

    // イベント接続
    slotBox.querySelectorAll(".btn-change-equip").forEach(btn => {
      btn.addEventListener("click", () => {
        openEquipmentSelectModal(btn.dataset.ally, btn.dataset.slot, refreshAll);
      });
    });

    slotBox.querySelectorAll(".btn-manage-sockets").forEach(btn => {
      btn.addEventListener("click", () => {
        openEquipmentSocketModal(btn.dataset.ally, btn.dataset.slot, refreshAll);
      });
    });

    slotBox.querySelector(".btn-manage-char-cards")?.addEventListener("click", () => {
      openCharCardSlotModal(allyId, refreshAll);
    });

    slotBox.querySelector(".btn-edit-skills")?.addEventListener("click", () => {
      openSkillEditModal(allyId, refreshAll);
    });

    slotBox.querySelector(".btn-remove-party")?.addEventListener("click", () => {
      saveData.partyAllyIds = saveData.partyAllyIds.filter(id => id !== allyId);
      refreshAll();
    });

    container.appendChild(slotBox);
  }
}

/**
 * モーダル①：4部位装備（武器・ヘルメット・ネックレス・指輪）の付け替え
 */
function openEquipmentSelectModal(allyId, slotKey, onDone) {
  const { saveData } = appState;
  const ally = getAllyMasterById(allyId);
  const slotLabel = EQUIP_SLOT_LABELS[slotKey];

  // 他キャラが装備中の装備UIDを収集
  const equippedByOthers = new Set();
  for (const [otherAllyId, ld] of Object.entries(saveData.allyLoadouts || {})) {
    if (otherAllyId !== allyId && ld[slotKey]) {
      equippedByOthers.add(ld[slotKey]);
    }
  }

  const candidates = (saveData.ownedEquipments || [])
    .map(inst => resolveEquipment(inst))
    .filter(res => res && res.slot === slotKey && !equippedByOthers.has(res.uid));

  openAppModal(`${ally.name} の【${slotLabel}】を選択`, (bodyEl, close) => {
    const currentUid = saveData.allyLoadouts[allyId]?.[slotKey] || null;

    if (currentUid) {
      const unequipBtn = document.createElement("button");
      unequipBtn.className = "btn btn-danger btn-small";
      unequipBtn.style.marginBottom = "10px";
      unequipBtn.textContent = `現在の${slotLabel}を外す`;
      unequipBtn.addEventListener("click", () => {
        saveData.allyLoadouts[allyId][slotKey] = null;
        close();
        onDone();
      });
      bodyEl.appendChild(unequipBtn);
    }

    if (candidates.length === 0) {
      const p = document.createElement("p");
      p.className = "sub-text";
      p.textContent = `装備可能な${slotLabel}がありません（中間ショップやドロップで入手できます）。`;
      bodyEl.appendChild(p);
      return;
    }

    const list = document.createElement("div");
    list.className = "stack-list";

    for (const eq of candidates) {
      const isCurrent = eq.uid === currentUid;
      const row = document.createElement("div");
      row.className = "panel";
      row.style.cssText = `padding:10px; background:#192236; border:1px solid ${isCurrent ? "#38bdf8" : "#2d3852"}; display:flex; justify-content:space-between; align-items:center; gap:8px;`;
      row.innerHTML = `
        <div>
          ${getElementBadgeHtml(eq.element)}
          <strong>${eq.name}</strong>
          <span class="badge">${eq.rarity}</span>
          <span class="sub-text" style="margin:0; font-size:0.75rem;">(カード枠: ${eq.socketedCardUids.length}/${getMaxSocketsPerEquipment()})</span>
          <div class="sub-text" style="margin:3px 0 0 0;">${formatWeaponStats(eq)}</div>
        </div>
        <button class="btn btn-small ${isCurrent ? "btn-secondary" : "btn-primary"}" ${isCurrent ? "disabled" : ""}>
          ${isCurrent ? "装備中" : "装備する"}
        </button>
      `;
      row.querySelector("button")?.addEventListener("click", () => {
        saveData.allyLoadouts[allyId][slotKey] = eq.uid;
        close();
        onDone();
      });
      list.appendChild(row);
    }

    bodyEl.appendChild(list);
  });
}

/**
 * モーダル②：装備スロット（武器・ヘルメット・ネックレス・指輪）へのカード挿入・取り外し
 */
function openEquipmentSocketModal(allyId, slotKey, onDone) {
  const { saveData } = appState;
  const eqInst = getAllyEquippedItem(allyId, slotKey);
  const resEq = resolveEquipment(eqInst);
  if (!eqInst || !resEq) return;

  const maxSockets = getMaxSocketsPerEquipment();

  openAppModal(
    `『${resEq.name}』のカード挿入枠（最大 ${maxSockets} 枚）`,
    (bodyEl, close) => {
      const renderModalContent = () => {
        bodyEl.innerHTML = "";
        const allEquippedCardUids = new Set(getAllEquippedCardUids());

        // 1. 現在この装備に挿入中のカード
        const currentHeader = document.createElement("h4");
        currentHeader.textContent = `現在挿入中のカード (${eqInst.socketedCardUids.length} / ${maxSockets} 枚)`;
        bodyEl.appendChild(currentHeader);

        const currentGrid = document.createElement("div");
        currentGrid.className = "card-grid";
        currentGrid.style.marginBottom = "14px";

        if (eqInst.socketedCardUids.length === 0) {
          currentGrid.innerHTML = `<p class="sub-text">まだカードが挿入されていません。</p>`;
        } else {
          for (const cUid of eqInst.socketedCardUids) {
            const cInst = saveData.ownedCards.find(c => c.uid === cUid);
            if (!cInst) continue;
            const wrap = document.createElement("div");
            wrap.style.cssText = "display:flex; flex-direction:column; gap:4px;";
            wrap.appendChild(createCardElement(cInst));

            const removeBtn = document.createElement("button");
            removeBtn.className = "btn btn-small btn-danger";
            removeBtn.textContent = "取り外す";
            removeBtn.addEventListener("click", () => {
              eqInst.socketedCardUids = eqInst.socketedCardUids.filter(id => id !== cUid);
              onDone();
              renderModalContent();
            });
            wrap.appendChild(removeBtn);
            currentGrid.appendChild(wrap);
          }
        }
        bodyEl.appendChild(currentGrid);

        // 2. 挿入可能な未装備カード一覧（装備専用 または 汎用）
        const availHeader = document.createElement("h4");
        availHeader.textContent = "挿入可能な所持カード（装備専用・汎用）";
        bodyEl.appendChild(availHeader);

        const isFull = eqInst.socketedCardUids.length >= maxSockets;
        const availableCards = saveData.ownedCards.filter(inst => {
          if (allEquippedCardUids.has(inst.uid)) return false;
          const m = resolveCard(inst);
          return m && (m.category === "weapon" || m.category === "general");
        });

        const availGrid = document.createElement("div");
        availGrid.className = "card-grid";

        if (availableCards.length === 0) {
          availGrid.innerHTML = `<p class="sub-text">挿入できる未装備のカードがありません。</p>`;
        } else {
          for (const cInst of availableCards) {
            const wrap = document.createElement("div");
            wrap.style.cssText = "display:flex; flex-direction:column; gap:4px;";
            wrap.appendChild(createCardElement(cInst));

            const insertBtn = document.createElement("button");
            insertBtn.className = "btn btn-small btn-primary";
            insertBtn.disabled = isFull;
            insertBtn.textContent = isFull ? "枠上限" : "挿入する";
            insertBtn.addEventListener("click", () => {
              if (eqInst.socketedCardUids.length >= maxSockets) return;
              eqInst.socketedCardUids.push(cInst.uid);
              onDone();
              renderModalContent();
            });
            wrap.appendChild(insertBtn);
            availGrid.appendChild(wrap);
          }
        }
        bodyEl.appendChild(availGrid);
      };

      renderModalContent();
    }
  );
}

/**
 * モーダル③：キャラ専用カード枠（最大2枠）の編集
 */
function openCharCardSlotModal(allyId, onDone) {
  const { saveData } = appState;
  const ally = getAllyMasterById(allyId);
  const loadout = saveData.allyLoadouts[allyId];
  if (!Array.isArray(loadout.charCardUids)) loadout.charCardUids = [];

  openAppModal(`${ally.name} のキャラカード枠（最大 2 枚）`, bodyEl => {
    const renderContent = () => {
      bodyEl.innerHTML = "";
      const allEquipped = new Set(getAllEquippedCardUids());

      const h1 = document.createElement("h4");
      h1.textContent = `装着中のカード (${loadout.charCardUids.length} / 2 枚)`;
      bodyEl.appendChild(h1);

      const g1 = document.createElement("div");
      g1.className = "card-grid";
      g1.style.marginBottom = "14px";

      if (loadout.charCardUids.length === 0) {
        g1.innerHTML = `<p class="sub-text">装着中のカードはありません。</p>`;
      } else {
        for (const cUid of loadout.charCardUids) {
          const cInst = saveData.ownedCards.find(c => c.uid === cUid);
          if (!cInst) continue;
          const wrap = document.createElement("div");
          wrap.style.cssText = "display:flex; flex-direction:column; gap:4px;";
          wrap.appendChild(createCardElement(cInst));
          const rmBtn = document.createElement("button");
          rmBtn.className = "btn btn-small btn-danger";
          rmBtn.textContent = "外す";
          rmBtn.addEventListener("click", () => {
            loadout.charCardUids = loadout.charCardUids.filter(id => id !== cUid);
            onDone();
            renderContent();
          });
          wrap.appendChild(rmBtn);
          g1.appendChild(wrap);
        }
      }
      bodyEl.appendChild(g1);

      const h2 = document.createElement("h4");
      h2.textContent = "装着可能なカード（キャラ専用・汎用）";
      bodyEl.appendChild(h2);

      const isFull = loadout.charCardUids.length >= 2;
      const candidates = saveData.ownedCards.filter(inst => {
        if (allEquipped.has(inst.uid)) return false;
        const m = resolveCard(inst);
        return m && (m.category === "character" || m.category === "general");
      });

      const g2 = document.createElement("div");
      g2.className = "card-grid";

      if (candidates.length === 0) {
        g2.innerHTML = `<p class="sub-text">装着できる未装備カードがありません。</p>`;
      } else {
        for (const cInst of candidates) {
          const wrap = document.createElement("div");
          wrap.style.cssText = "display:flex; flex-direction:column; gap:4px;";
          wrap.appendChild(createCardElement(cInst));
          const addBtn = document.createElement("button");
          addBtn.className = "btn btn-small btn-primary";
          addBtn.disabled = isFull;
          addBtn.textContent = isFull ? "枠上限" : "装着する";
          addBtn.addEventListener("click", () => {
            if (loadout.charCardUids.length >= 2) return;
            loadout.charCardUids.push(cInst.uid);
            onDone();
            renderContent();
          });
          wrap.appendChild(addBtn);
          g2.appendChild(wrap);
        }
      }
      bodyEl.appendChild(g2);
    };

    renderContent();
  });
}

/**
 * モーダル④：4つの技カスタマイズ
 */
function openSkillEditModal(allyId, onDone) {
  const { saveData } = appState;
  const ally = getAllyMasterById(allyId);
  const loadout = saveData.allyLoadouts[allyId];
  const pool = ally.skillPool || [];

  openAppModal(`${ally.name} の技セット編集（最大4つ）`, (bodyEl, close) => {
    const selectedSet = new Set(loadout.selectedSkills || []);

    const list = document.createElement("div");
    list.className = "stack-list";

    for (const sId of pool) {
      const sk = getSkillMaster(sId);
      if (!sk) continue;
      const label = document.createElement("label");
      label.className = "panel";
      label.style.cssText =
        "padding:10px; background:#192236; display:flex; align-items:center; gap:10px; cursor:pointer;";
      label.innerHTML = `
        <input type="checkbox" value="${sId}" ${selectedSet.has(sId) ? "checked" : ""} />
        <div>
          <strong>${sk.name}</strong>
          <div class="sub-text" style="margin:2px 0 0 0;">${sk.description}</div>
        </div>
      `;
      list.appendChild(label);
    }

    const saveBtn = document.createElement("button");
    saveBtn.className = "btn btn-primary";
    saveBtn.style.marginTop = "12px";
    saveBtn.textContent = "この技構成で決定";
    saveBtn.addEventListener("click", () => {
      const checked = Array.from(list.querySelectorAll("input:checked")).map(el => el.value);
      if (checked.length === 0 || checked.length > 4) {
        alert("技は1つ以上4つ以下で選択してください。");
        return;
      }
      loadout.selectedSkills = checked;
      close();
      onDone();
    });

    bodyEl.appendChild(list);
    bodyEl.appendChild(saveBtn);
  });
}

/**
 * 仲間解放・控えタブの描画
 */
function renderAllyRosterTab() {
  const { saveData } = appState;
  const container = document.getElementById("ally-roster-list");
  if (!saveData || !container) return;

  container.innerHTML = "";
  const unlockedSet = new Set(saveData.unlockedAllyIds || []);
  const partySet = new Set(saveData.partyAllyIds || []);
  const maxParty = saveData.maxPartySize || 3;

  for (const ally of getAllAllyMasters()) {
    const isUnlocked = unlockedSet.has(ally.id);
    const inParty = partySet.has(ally.id);

    const card = document.createElement("div");
    card.className = "panel";
    card.style.cssText = "padding:10px 12px; background:#182032;";

    let actionBtnHtml = "";
    if (!isUnlocked) {
      const canAfford = (saveData.gold || 0) >= ally.unlockCost;
      actionBtnHtml = `<button class="btn btn-small btn-accent btn-unlock-ally" ${canAfford ? "" : "disabled"}>
        解放する (${ally.unlockCost} G)
      </button>`;
    } else if (inParty) {
      actionBtnHtml = `<span class="badge">出撃メンバー中</span>`;
    } else {
      const isPartyFull = partySet.size >= maxParty;
      actionBtnHtml = `<button class="btn btn-small btn-primary btn-add-party" ${isPartyFull ? "disabled" : ""}>
        ${isPartyFull ? "編成枠満員" : "パーティーに加える"}
      </button>`;
    }

    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
        <div>
          ${getElementBadgeHtml(ally.element)}
          <strong>${ally.name}</strong>
          ${getRoleBadgeHtml(ally.role)}
          <div class="sub-text" style="margin:3px 0 0 0; font-size:0.75rem;">
            HP:${ally.baseStats.maxHp} / 物攻:${ally.baseStats.physAtk} / 特攻:${ally.baseStats.specAtk} / 速度:${ally.baseStats.speed}
          </div>
        </div>
        <div>${actionBtnHtml}</div>
      </div>
    `;

    card.querySelector(".btn-unlock-ally")?.addEventListener("click", () => {
      if (saveData.gold < ally.unlockCost) return;
      saveData.gold -= ally.unlockCost;
      saveData.unlockedAllyIds.push(ally.id);
      persistSaveData();
      renderHomeScreen();
    });

    card.querySelector(".btn-add-party")?.addEventListener("click", () => {
      if (saveData.partyAllyIds.length >= maxParty) return;
      saveData.partyAllyIds.push(ally.id);
      persistSaveData();
      renderHomeScreen();
    });

    container.appendChild(card);
  }
}

/**
 * 無限倉庫タブの描画（同種カード3枚合成 ＋ 4軸検索 ＋ ページ送り）
 */
function renderWarehouseTab() {
  const { saveData } = appState;
  const grid = document.getElementById("owned-cards-list");
  if (!saveData || !grid) return;

  const equippedUids = getAllEquippedCardUids();
  const equippedSet = new Set(equippedUids);

  // 1. 同種カード3枚合成進化パネルの描画
  const synthPanel = document.getElementById("warehouse-synth-panel");
  if (synthPanel) {
    const groups = getSynthesizableGroups(saveData.ownedCards, equippedUids);
    if (groups.length === 0) {
      synthPanel.innerHTML = `
        <div style="font-size:0.82rem; color:#d8b4fe;">
          <strong>✨ カード進化合成：</strong> 未装備の「同名・同レアリティ」カードを<strong>3枚</strong>集めると、上位レアリティ1枚へ進化合成できます！
        </div>
      `;
    } else {
      const itemsHtml = groups
        .map(
          g => `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:6px 8px; background:#141a29; border-radius:6px; margin-top:6px;">
            <span style="font-size:0.82rem;">
              ${getElementBadgeHtml(g.sampleResolved.element)}
              <strong>${g.sampleResolved.name}</strong>
              <span class="badge">${g.rarity} × ${g.count}枚</span>
              ➔ <strong style="color:#fde047;">${g.nextRarity}</strong>
            </span>
            <button class="btn btn-small btn-accent btn-synth-card" data-master="${g.masterId}" data-rarity="${g.rarity}">
              3枚合成して進化！
            </button>
          </div>
        `
        )
        .join("");

      synthPanel.innerHTML = `
        <div style="font-size:0.84rem; font-weight:bold; color:#e9d5ff;">
          ✨ 進化合成可能なカードがあります（同名・同レア3枚 → 上位レア1枚）
        </div>
        ${itemsHtml}
      `;

      synthPanel.querySelectorAll(".btn-synth-card").forEach(btn => {
        btn.addEventListener("click", () => {
          const res = synthesizeCards(
            saveData.ownedCards,
            getAllEquippedCardUids(),
            btn.dataset.master,
            btn.dataset.rarity
          );
          if (!res.ok) {
            alert(res.reason);
            return;
          }
          persistSaveData();
          updateTopResourceHeader();
          renderWarehouseTab();
        });
      });
    }
  }

  // 2. 4軸検索フィルター適用＆ページ分割
  const filtered = filterCardInstances(saveData.ownedCards, appState.warehouseFilter);
  const totalCount = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / WAREHOUSE_PAGE_SIZE));

  if (appState.warehousePage < 0) appState.warehousePage = 0;
  if (appState.warehousePage >= totalPages) appState.warehousePage = totalPages - 1;

  const startIdx = appState.warehousePage * WAREHOUSE_PAGE_SIZE;
  const pageSlice = filtered.slice(startIdx, startIdx + WAREHOUSE_PAGE_SIZE);

  const countInfo = document.getElementById("wh-count-info");
  if (countInfo) {
    countInfo.textContent = `該当: ${totalCount} 枚 / 全所持 ${saveData.ownedCards.length} 枚`;
  }

  const pageInd = document.getElementById("wh-page-indicator");
  if (pageInd) {
    pageInd.textContent = `${appState.warehousePage + 1} / ${totalPages} ページ`;
  }

  const prevBtn = document.getElementById("btn-wh-prev-page");
  const nextBtn = document.getElementById("btn-wh-next-page");
  if (prevBtn) prevBtn.disabled = totalPages <= 1;
  if (nextBtn) nextBtn.disabled = totalPages <= 1;

  grid.innerHTML = "";
  if (pageSlice.length === 0) {
    grid.innerHTML = `<p class="sub-text">条件に一致するカードがありません。</p>`;
    return;
  }

  for (const cInst of pageSlice) {
    const isEquipped = equippedSet.has(cInst.uid);
    const wrap = document.createElement("div");
    wrap.style.cssText = "position:relative;";

    const cardEl = createCardElement(cInst);
    if (isEquipped) {
      const badge = document.createElement("div");
      badge.className = "badge";
      badge.style.cssText =
        "position:absolute; top:6px; right:6px; background:#0284c7; color:#fff; font-size:0.68rem;";
      badge.textContent = "装備中";
      wrap.appendChild(badge);
    }

    wrap.appendChild(cardEl);
    grid.appendChild(wrap);
  }
}
