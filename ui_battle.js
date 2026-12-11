// ==========================================
// ui_battle.js : バトル画面UI
// ・戦闘中断＆進行状況セーブ
// ・手札のページ送り（1ページ8枚）＆左右矢印キー操作
// ・4軸検索フィルター（レアリティ・属性・プラス効果・マイナス効果）
// ・戦闘中の4部位装備（武器・ヘルメット・ネックレス・指輪）＆キャラ枠へのカード挿入
// ==========================================

import {
  RARITY_ORDER,
  ELEMENT_LABELS,
  CATEGORY_LABELS,
  STAT_LABELS,
  MULTIPLY_STAT_LABELS,
  resolveCard,
  filterCardInstances,
  formatPlusText,
  formatMinusText,
  createCardElement
} from "./card.js";

import {
  getSkillMaster,
  getElementBadgeHtml,
  getRoleBadgeHtml,
  getRoleMaster
} from "./character.js";

import {
  resolveEquipment,
  formatWeaponStats
} from "./weapon.js";

import {
  computeBattleTurnProfile,
  executeBattleTurn,
  getPredictedTurnOrder,
  resolveAllyActiveGearAndCards
} from "./battle.js";

import {
  appState,
  HAND_PAGE_SIZE,
  EQUIP_SLOT_KEYS,
  EQUIP_SLOT_LABELS,
  createDefaultCardFilter,
  getMaxSocketsPerEquipment,
  getCurrentTurnConsumeLimit,
  persistSaveData,
  saveSuspendedBattleRun,
  clearSuspendedBattleRun,
  getAllEquippedCardUids,
  getAllyEquippedItem,
  insertCardIntoEquipmentInBattle,
  getPlannedConsumeMap,
  getAllyPlannedTempCards,
  getShortAllyName
} from "./state.js";

let isBattleStaticEventsBound = false;
let isKeyboardNavBound = false;

/**
 * 装備されていない全所持カード（＝フィルター前の全手札）を取得
 */
function getAllUnassignedHandCards() {
  const { saveData } = appState;
  if (!saveData) return [];
  const equippedUids = getAllEquippedCardUids();
  return saveData.ownedCards.filter(c => !equippedUids.includes(c.uid));
}

/**
 * 4軸検索フィルター適用後の手札一覧を取得
 */
function getFilteredHandCards() {
  const { runState } = appState;
  const allHand = getAllUnassignedHandCards();
  if (!runState) return allHand;
  if (!runState.handFilter) {
    runState.handFilter = createDefaultCardFilter();
  }
  return filterCardInstances(allHand, runState.handFilter);
}

/**
 * 現在のページの表示カード（最大 HAND_PAGE_SIZE 枚）とページ情報を取得
 */
function getPagedHandSlice() {
  const { runState } = appState;
  const filtered = getFilteredHandCards();
  const totalCount = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / HAND_PAGE_SIZE));

  let currentPage = runState?.handPage ?? 0;
  if (currentPage < 0) currentPage = 0;
  if (currentPage >= totalPages) currentPage = totalPages - 1;
  if (runState) runState.handPage = currentPage;

  const startIdx = currentPage * HAND_PAGE_SIZE;
  const pageCards = filtered.slice(startIdx, startIdx + HAND_PAGE_SIZE);

  return {
    filtered,
    pageCards,
    totalCount,
    totalPages,
    currentPage,
    startIdx
  };
}

/**
 * 戦闘中断ボタン＆手札検索・ページ送りバーをDOM上に確保（HTML未追記でも自動生成）
 */
function ensureBattleEnhancedDom() {
  // 1. バトル上部バーに「戦闘を中断して保存」ボタンを追加
  const topbar = document.querySelector("#screen-battle .battle-topbar");
  if (topbar && !document.getElementById("btn-suspend-battle")) {
    const suspendBtn = document.createElement("button");
    suspendBtn.id = "btn-suspend-battle";
    suspendBtn.className = "btn btn-secondary";
    suspendBtn.textContent = "⏸ 戦闘を中断して保存";
    const execBtn = document.getElementById("btn-execute-turn");
    if (execBtn) {
      topbar.insertBefore(suspendBtn, execBtn);
    } else {
      topbar.appendChild(suspendBtn);
    }
  }

  // 2. 手札ドックに「4軸検索フィルター＆ページ送りバー」を追加
  const handDock = document.querySelector("#screen-battle .battle-hand-dock");
  const arcStage = document.querySelector("#screen-battle .hand-arc-stage");
  if (handDock && arcStage && !document.getElementById("battle-hand-toolbar")) {
    const toolbar = document.createElement("div");
    toolbar.id = "battle-hand-toolbar";
    toolbar.style.cssText =
      "display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:8px; padding:6px 10px; margin-bottom:6px; background:rgba(15,23,42,0.85); border:1px solid #2d3852; border-radius:8px; font-size:0.8rem;";

    toolbar.innerHTML = `
      <div style="display:flex; flex-wrap:wrap; align-items:center; gap:6px;">
        <span style="color:#93c5fd; font-weight:bold;">🔍 手札検索:</span>
        <select id="hand-filter-rarity" style="background:#141a29; color:#f1f5f9; border:1px solid #334155; border-radius:5px; padding:3px 6px;">
          <option value="all">全レアリティ</option>
          ${RARITY_ORDER.map(r => `<option value="${r}">${r}</option>`).join("")}
        </select>
        <select id="hand-filter-element" style="background:#141a29; color:#f1f5f9; border:1px solid #334155; border-radius:5px; padding:3px 6px;">
          <option value="all">全属性</option>
          <option value="fire">火属性</option>
          <option value="water">水属性</option>
          <option value="wind">風属性</option>
          <option value="light">光属性</option>
          <option value="dark">闇属性</option>
          <option value="none">無属性</option>
        </select>
        <select id="hand-filter-plus" style="background:#141a29; color:#f1f5f9; border:1px solid #334155; border-radius:5px; padding:3px 6px;">
          <option value="all">全プラス効果</option>
          <option value="physAtk">物攻アップ</option>
          <option value="specAtk">特攻アップ</option>
          <option value="physDef">物防アップ</option>
          <option value="speed">速度アップ</option>
          <option value="damageBonus">与ダメ倍率</option>
          <option value="healTurn">毎ターンHP回復</option>
          <option value="lifesteal">HP吸収</option>
        </select>
        <select id="hand-filter-minus" style="background:#141a29; color:#f1f5f9; border:1px solid #334155; border-radius:5px; padding:3px 6px;">
          <option value="all">全マイナス効果</option>
          <option value="mul_physAtk">負乗算：物攻</option>
          <option value="mul_specAtk">負乗算：特攻</option>
          <option value="mul_finalDamage">負乗算：最終攻撃</option>
          <option value="mul_speed">負乗算：速度</option>
          <option value="percent_stat">ステータス低下(%)</option>
          <option value="percent_hp">HP代償(%)</option>
        </select>
        <button id="btn-reset-hand-filter" class="btn btn-small btn-secondary">解除</button>
      </div>

      <div style="display:flex; align-items:center; gap:6px;">
        <button id="btn-hand-prev-page" class="btn btn-small btn-secondary">◀ 前ページ</button>
        <span id="hand-page-indicator" style="font-weight:bold; color:#fde047; min-width:110px; text-align:center;">1 / 1 ページ</span>
        <button id="btn-hand-next-page" class="btn btn-small btn-secondary">次ページ ▶</button>
      </div>
    `;

    handDock.insertBefore(toolbar, arcStage);
  }
}

/**
 * 戦闘中断セーブ＆拠点帰還処理
 */
export function handleSuspendBattle(onBattleSuspended) {
  const { runState } = appState;
  if (!runState || !runState.battleState) return;

  const ok = saveSuspendedBattleRun();
  if (!ok) return;

  appState.runState = null;

  if (typeof onBattleSuspended === "function") {
    onBattleSuspended();
  } else {
    // フォールバック画面遷移
    document.querySelectorAll(".screen").forEach(s => s.classList.remove("active"));
    document.getElementById("screen-home")?.classList.add("active");
    const badge = document.getElementById("mode-badge");
    if (badge) badge.textContent = "拠点・出撃準備（中断セーブあり）";
    window.dispatchEvent(new CustomEvent("battle-suspended"));
  }
}

/**
 * キーボード操作（← → で手札移動＆ページ跨ぎ、Enter/Space で詳細表示＆消費切替、Esc で閉じる）
 */
function bindBattleKeyboardNavigation() {
  if (isKeyboardNavBound) return;
  isKeyboardNavBound = true;

  window.addEventListener("keydown", e => {
    const battleScreen = document.getElementById("screen-battle");
    if (!battleScreen || !battleScreen.classList.contains("active")) return;

    const modalOverlay = document.getElementById("modal-overlay");
    if (modalOverlay && !modalOverlay.classList.contains("hidden")) return;
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;

    const { runState } = appState;
    if (!runState || !runState.battleState) return;

    const { pageCards, totalPages, currentPage } = getPagedHandSlice();
    if (pageCards.length === 0) return;

    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const curIdx = Math.max(
        0,
        Math.min(runState.focusedHandIndex ?? 0, pageCards.length - 1)
      );
      const delta = e.key === "ArrowLeft" ? -1 : 1;
      let nextIdx = curIdx + delta;

      // ページの端に達したら前後のページへ自動送り
      if (nextIdx < 0) {
        if (totalPages > 1) {
          runState.handPage = (currentPage - 1 + totalPages) % totalPages;
          const prevSlice = getPagedHandSlice();
          nextIdx = Math.max(0, prevSlice.pageCards.length - 1);
        } else {
          nextIdx = pageCards.length - 1;
        }
      } else if (nextIdx >= pageCards.length) {
        if (totalPages > 1) {
          runState.handPage = (currentPage + 1) % totalPages;
          nextIdx = 0;
        } else {
          nextIdx = 0;
        }
      }

      runState.focusedHandIndex = nextIdx;
      const updatedSlice = getPagedHandSlice();

      if (runState.inspectedHandCardUid && updatedSlice.pageCards[nextIdx]) {
        runState.inspectedHandCardUid = updatedSlice.pageCards[nextIdx].uid;
      }

      renderBattleHandStrip();
      renderBattleCardInspector();
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const curIdx = Math.max(
        0,
        Math.min(runState.focusedHandIndex ?? 0, pageCards.length - 1)
      );
      const targetCard = pageCards[curIdx];
      if (!targetCard) return;

      if (!runState.inspectedHandCardUid) {
        runState.inspectedHandCardUid = targetCard.uid;
        renderBattleHandStrip();
        renderBattleCardInspector();
      } else {
        const chk = document.getElementById("chk-consume-card");
        if (chk && !chk.disabled) {
          chk.checked = !chk.checked;
          chk.dispatchEvent(new Event("change"));
        }
      }
    } else if (e.key === "Escape") {
      if (runState.inspectedHandCardUid) {
        e.preventDefault();
        closeCardInspectorOverlay();
      }
    }
  });
}

function closeCardInspectorOverlay() {
  if (!appState.runState) return;
  appState.runState.inspectedHandCardUid = null;
  renderBattleHandStrip();
  renderBattleCardInspector();
}

/**
 * バトル画面全体の描画エントリーポイント
 */
export function renderBattleScreen(callbacks = {}) {
  const { runState } = appState;
  const bs = runState?.battleState;
  if (!bs) return;

  ensureBattleEnhancedDom();
  bindBattleKeyboardNavigation();

  if (!isBattleStaticEventsBound) {
    const overlay = document.getElementById("battle-card-overlay");
    overlay?.addEventListener("click", e => {
      if (e.target === overlay) {
        closeCardInspectorOverlay();
      }
    });

    document
      .getElementById("btn-open-focused-card")
      ?.addEventListener("click", () => {
        const { pageCards } = getPagedHandSlice();
        if (pageCards.length === 0) return;
        const idx = Math.max(
          0,
          Math.min(appState.runState.focusedHandIndex ?? 0, pageCards.length - 1)
        );
        appState.runState.inspectedHandCardUid = pageCards[idx].uid;
        renderBattleHandStrip();
        renderBattleCardInspector();
      });

    document
      .getElementById("btn-suspend-battle")
      ?.addEventListener("click", () => {
        handleSuspendBattle(callbacks.onBattleSuspended);
      });

    // 手札ページ送りボタン
    document
      .getElementById("btn-hand-prev-page")
      ?.addEventListener("click", () => {
        const rs = appState.runState;
        if (!rs) return;
        const { totalPages, currentPage } = getPagedHandSlice();
        rs.handPage = (currentPage - 1 + totalPages) % totalPages;
        rs.focusedHandIndex = 0;
        renderBattleHandStrip();
      });

    document
      .getElementById("btn-hand-next-page")
      ?.addEventListener("click", () => {
        const rs = appState.runState;
        if (!rs) return;
        const { totalPages, currentPage } = getPagedHandSlice();
        rs.handPage = (currentPage + 1) % totalPages;
        rs.focusedHandIndex = 0;
        renderBattleHandStrip();
      });

    // 手札4軸検索フィルターイベント
    const syncFilter = () => {
      const rs = appState.runState;
      if (!rs) return;
      rs.handFilter = {
        keyword: "",
        rarity: document.getElementById("hand-filter-rarity")?.value || "all",
        element: document.getElementById("hand-filter-element")?.value || "all",
        category: "all",
        plusType: document.getElementById("hand-filter-plus")?.value || "all",
        minusType: document.getElementById("hand-filter-minus")?.value || "all"
      };
      rs.handPage = 0;
      rs.focusedHandIndex = 0;
      renderBattleHandStrip();
    };

    ["hand-filter-rarity", "hand-filter-element", "hand-filter-plus", "hand-filter-minus"].forEach(
      id => {
        document.getElementById(id)?.addEventListener("change", syncFilter);
      }
    );

    document
      .getElementById("btn-reset-hand-filter")
      ?.addEventListener("click", () => {
        if (appState.runState) {
          appState.runState.handFilter = createDefaultCardFilter();
          appState.runState.handPage = 0;
          appState.runState.focusedHandIndex = 0;
        }
        ["hand-filter-rarity", "hand-filter-element", "hand-filter-plus", "hand-filter-minus"].forEach(
          id => {
            const el = document.getElementById(id);
            if (el) el.value = "all";
          }
        );
        renderBattleHandStrip();
      });

    isBattleStaticEventsBound = true;
  }

  if (!runState.selectedBattleAllyId && bs.allies.length > 0) {
    const firstAlive = bs.allies.find(a => a.currentHp > 0) || bs.allies[0];
    runState.selectedBattleAllyId = firstAlive.allyId;
  }

  const livingEnemies = bs.enemies.filter(e => e.currentHp > 0);
  for (const plan of Object.values(runState.plannedActions)) {
    if (
      livingEnemies.length > 0 &&
      !livingEnemies.some(e => e.uid === plan.targetEnemyUid)
    ) {
      plan.targetEnemyUid = livingEnemies[0].uid;
    }
  }

  document.getElementById("battle-stage-name").textContent = bs.stageName;
  document.getElementById("battle-wave-info").textContent =
    bs.totalWaves === Infinity
      ? `WAVE ${bs.waveNumber} (∞)`
      : `WAVE ${bs.waveNumber} / ${bs.totalWaves}`;
  document.getElementById("battle-turn-count").textContent = `${bs.turn} / ${bs.maxTurns}`;

  // 1ターンに1キャラあたりの消費上限（初期3枚 → ショップ解放で無限∞）
  const selectedPlan = runState.plannedActions[runState.selectedBattleAllyId];
  const selectedAllyUsed = selectedPlan?.tempCardUids?.length || 0;
  const limitPerAlly = getCurrentTurnConsumeLimit();
  document.getElementById("battle-consume-used").textContent = selectedAllyUsed;
  document.getElementById("battle-consume-max").textContent =
    limitPerAlly === Infinity ? "∞" : limitPerAlly;

  const execBtn = document.getElementById("btn-execute-turn");
  if (execBtn) execBtn.disabled = bs.status !== "ongoing";

  renderTurnOrderBar();
  renderBattleSidebar();
  renderActionDamageFeed();
  renderBattleArenaFields();
  renderBattleHandStrip();
  renderBattleCardInspector();
  renderBattleLogBox();
}

/**
 * 技・行動の実行順タイムラインバー
 */
function renderTurnOrderBar() {
  const { saveData, runState } = appState;
  const bs = runState?.battleState;
  const bar = document.getElementById("battle-turn-order-bar");
  if (!bs || !bar) return;

  const orderList = getPredictedTurnOrder(
    bs,
    runState.plannedActions,
    saveData.ownedCards
  );

  if (orderList.length === 0) {
    bar.innerHTML = `<span class="turn-order-title">行動順: なし</span>`;
    return;
  }

  const pillsHtml = orderList
    .map((item, idx) => {
      const isSelected =
        item.side === "ally" && item.uid === runState.selectedBattleAllyId;
      const roleHtml = item.role ? getRoleBadgeHtml(item.role) : "";
      const skillStr = item.side === "ally" ? `《${item.skillName}》` : "";
      return `
        <div class="turn-order-pill side-${item.side} ${isSelected ? "is-selected" : ""}">
          <span class="turn-order-num">${idx + 1}番目</span>
          ${getElementBadgeHtml(item.element)}
          <strong>${getShortAllyName(item.name)}</strong>
          ${roleHtml}
          <span class="sub-text" style="margin:0; font-size:0.74rem;">速度:${item.speed} ${skillStr}</span>
        </div>
      `;
    })
    .join(`<span class="turn-order-arrow">➔</span>`);

  bar.innerHTML = `<span class="turn-order-title">技・行動順（速度順）:</span>${pillsHtml}`;
}

/**
 * 直前ターンの行動＆ダメージ実況パネル
 */
function renderActionDamageFeed() {
  const bs = appState.runState?.battleState;
  const feedEl = document.getElementById("battle-action-feed");
  if (!bs || !feedEl) return;

  const actions = bs.lastTurnActions || [];
  if (actions.length === 0) {
    feedEl.innerHTML = `
      <div class="action-feed-header">直前ターンの行動＆ダメージ実況</div>
      <div class="sub-text" style="margin:0;">
        手札カードは「1ターン消費」または「4部位装備（武器・ヘルメット・ネックレス・指輪）へ直接挿入」が可能です。
      </div>
    `;
    return;
  }

  const rowsHtml = actions
    .map(act => {
      let resultPhrase = "";
      if (act.actionKind === "damage") {
        resultPhrase = `に【${act.damageCategory}】で <strong style="color:#fda4af;">${act.amount} ダメージ</strong>！`;
      } else if (act.actionKind === "heal") {
        resultPhrase = `のHPを <strong style="color:#6ee7b7;">${act.amount} 回復</strong>！`;
      } else if (act.actionKind === "buff") {
        resultPhrase = `に <strong style="color:#6ee7b7;">${act.damageCategory}</strong> を付与！`;
      } else if (act.actionKind === "enemyHeal") {
        resultPhrase = `に【負乗算未反転】で <strong style="color:#fde047;">${act.amount} HP回復</strong>させてしまった！`;
      }

      const noteHtml = act.note
        ? `<span class="badge" style="font-size:0.7rem; padding:1px 6px;">${act.note}</span>`
        : "";

      return `
        <div class="action-feed-row kind-${act.actionKind}">
          <span class="turn-order-num">[${act.order}番目]</span>
          <strong>${getShortAllyName(act.actorName)}</strong>
          <span>▶《${act.skillName}》▶</span>
          <strong>${getShortAllyName(act.targetName)}</strong>
          <span>${resultPhrase}</span>
          ${noteHtml}
        </div>
      `;
    })
    .join("");

  feedEl.innerHTML = `
    <div class="action-feed-header">直前ターンの行動＆ダメージ実況（全${actions.length}行動）</div>
    <div class="action-feed-list">${rowsHtml}</div>
  `;
}

/**
 * 左サイドバー（キャラクター一覧＋選択キャラのバフ・デバフ・4部位装備＆挿入カード）
 */
export function renderBattleSidebar() {
  const { runState } = appState;
  const bs = runState?.battleState;
  if (!bs) return;

  const togglePartyBtn = document.getElementById("btn-toggle-party-list");
  const toggleLogBtn = document.getElementById("btn-toggle-battle-log");
  const partyDrawer = document.getElementById("battle-party-drawer");
  const detailPanel = document.getElementById("battle-char-detail-panel");
  const logDrawer = document.getElementById("battle-log-drawer");

  togglePartyBtn.textContent = runState.isPartyDrawerOpen
    ? "キャラクター一覧 ▲"
    : "キャラクター一覧 ▼";
  toggleLogBtn.textContent = runState.isLogViewOpen
    ? "詳細へ"
    : `全ログ(${bs.logs.length})`;

  if (runState.isLogViewOpen) {
    partyDrawer.classList.add("hidden");
    detailPanel.classList.add("hidden");
    logDrawer.classList.remove("hidden");
    return;
  }

  logDrawer.classList.add("hidden");
  detailPanel.classList.remove("hidden");
  partyDrawer.classList.toggle("hidden", !runState.isPartyDrawerOpen);

  const limitPerAlly = getCurrentTurnConsumeLimit();
  const limitLabel = limitPerAlly === Infinity ? "∞" : `${limitPerAlly}枚`;

  partyDrawer.innerHTML = "";
  for (const ally of bs.allies) {
    const isSelected = ally.allyId === runState.selectedBattleAllyId;
    const plan = runState.plannedActions[ally.allyId];
    const plannedSkill = getSkillMaster(plan?.skillId);
    const consumeCount = plan?.tempCardUids?.length || 0;

    const btn = document.createElement("button");
    btn.className = `party-select-btn ${isSelected ? "active" : ""} ${ally.currentHp <= 0 ? "unit-dead" : ""}`;
    btn.innerHTML = `
      <div>
        ${getElementBadgeHtml(ally.element)}
        <strong>${getShortAllyName(ally.name)}</strong>
        ${getRoleBadgeHtml(ally.role)}
        <div class="sub-text" style="margin:2px 0 0 0; font-size:0.74rem;">
          技: ${plannedSkill ? plannedSkill.name : "-"} ／ 消費札: <strong>${consumeCount}/${limitLabel}</strong>
        </div>
      </div>
      <div style="text-align:right; font-size:0.78rem;">
        <div>HP ${ally.currentHp}/${ally.maxHp}</div>
      </div>
    `;
    btn.addEventListener("click", () => {
      runState.selectedBattleAllyId = ally.allyId;
      renderBattleScreen();
    });
    partyDrawer.appendChild(btn);
  }

  const selectedAlly = bs.allies.find(a => a.allyId === runState.selectedBattleAllyId);
  if (!selectedAlly) {
    detailPanel.innerHTML = `<p class="sub-text">キャラクターを選択してください。</p>`;
    return;
  }

  const plan = runState.plannedActions[selectedAlly.allyId];
  const tempCards = getAllyPlannedTempCards(selectedAlly.allyId);
  const preview = computeBattleTurnProfile(selectedAlly, tempCards);
  const { permanentCardMasters } = resolveAllyActiveGearAndCards(selectedAlly, tempCards);
  const hpPct = Math.max(0, Math.round((selectedAlly.currentHp / selectedAlly.maxHp) * 100));

  let signBadgesHtml = "";
  if (preview.typedSign.activeGroups.length === 0) {
    signBadgesHtml = `<span class="sub-text" style="margin:0;">負乗算なし（同種2枚ペアで反転可能）</span>`;
  } else {
    signBadgesHtml = preview.typedSign.activeGroups
      .map(grp =>
        grp.isFlippedPositive
          ? `<span class="sign-badge sign-positive-flipped">★[${grp.label}負乗算] ${grp.count}枚: +${grp.multiplier}倍反転!</span>`
          : `<span class="sign-badge sign-negative">⚠[${grp.label}負乗算] ${grp.count}枚: ${grp.multiplier}倍(未反転)</span>`
      )
      .join(" ");
  }

  const buffItems = [...preview.buffs];
  if (selectedAlly.tempModifiers.physAtk > 1) {
    buffItems.push({
      source: "技バフ",
      text: `物攻・特攻 ×${selectedAlly.tempModifiers.physAtk}`
    });
  }
  if (selectedAlly.tempModifiers.speed > 0) {
    buffItems.push({
      source: "技バフ",
      text: `速度 +${selectedAlly.tempModifiers.speed}`
    });
  }

  const buffsHtml =
    buffItems.length > 0
      ? buffItems
          .map(b => `<div class="buff-tag"><strong>[${b.source}]</strong> ${b.text}</div>`)
          .join("")
      : `<div class="sub-text" style="margin:0;">付与中のバフなし</div>`;

  const debuffsHtml =
    preview.debuffs.length > 0
      ? preview.debuffs
          .map(
            d =>
              `<div class="debuff-tag ${d.isMultiply ? "is-multiply" : ""}"><strong>[${d.source}]</strong> ${d.text}</div>`
          )
          .join("")
      : `<div class="sub-text" style="margin:0;">付与中のデバフなし</div>`;

  // 4部位装備（武器・ヘルメット・ネックレス・指輪）一覧
  const maxSockets = getMaxSocketsPerEquipment();
  const fourSlotHtml = EQUIP_SLOT_KEYS.map(slotKey => {
    const eqInst = getAllyEquippedItem(selectedAlly.allyId, slotKey);
    const resEq = resolveEquipment(eqInst);
    if (!resEq) {
      return `<div class="detail-chip"><strong>[${EQUIP_SLOT_LABELS[slotKey]}]</strong> <span class="sub-text" style="margin:0;">未装備</span></div>`;
    }
    const usedSockets = resEq.socketedCardUids.length;
    return `<div class="detail-chip">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <span><strong>[${EQUIP_SLOT_LABELS[slotKey]}]</strong> ${getElementBadgeHtml(resEq.element)} <strong>${resEq.name}</strong> (${resEq.rarity})</span>
        <span class="badge" style="font-size:0.68rem;">カード枠 ${usedSockets}/${maxSockets}</span>
      </div>
      <div class="sub-text" style="margin:2px 0 0 0; font-size:0.73rem;">${formatWeaponStats(resEq)}</div>
    </div>`;
  }).join("");

  const permanentCardsHtml =
    permanentCardMasters.length > 0
      ? permanentCardMasters
          .map(
            c => `<div class="detail-chip">
              ${getElementBadgeHtml(c.element)} <strong>${c.name}</strong> (${c.rarity})
              <div style="font-size:0.72rem; color:var(--plus-color);">${formatPlusText(c.plus)}</div>
              <div style="font-size:0.72rem; color:${c.minus.type === "multiply" ? "var(--minus-multiply-color)" : "var(--minus-percent-color)"};">${formatMinusText(c.minus)}</div>
            </div>`
          )
          .join("")
      : `<div class="sub-text" style="margin:0;">装備に挿入中のカードなし</div>`;

  const tempCardsHtml =
    tempCards.length > 0
      ? tempCards
          .map(inst => {
            const m = resolveCard(inst);
            return `<div class="detail-chip" style="display:flex; justify-content:space-between; align-items:center; border-color:var(--accent);">
              <span>${getElementBadgeHtml(m.element)} <strong>${m.name}</strong> (${m.rarity})</span>
              <button class="btn btn-small btn-danger btn-uncheck-temp" data-uid="${inst.uid}">解除</button>
            </div>`;
          })
          .join("")
      : `<div class="sub-text" style="margin:0;">なし（下の手札から選択）</div>`;

  const livingEnemies = bs.enemies.filter(e => e.currentHp > 0);
  const selectedSkill = getSkillMaster(plan.skillId);
  const needsSingleTarget = selectedSkill && selectedSkill.target === "enemy";

  const skillsHtml = selectedAlly.selectedSkills
    .map(sId => {
      const sk = getSkillMaster(sId);
      if (!sk) return "";
      const activeCls = plan.skillId === sId ? "active" : "";
      return `<button class="skill-choice-btn ${activeCls}" data-skill="${sId}" ${selectedAlly.currentHp <= 0 ? "disabled" : ""}>
        ${sk.name}
      </button>`;
    })
    .join("");

  const targetSelectHtml =
    needsSingleTarget && livingEnemies.length > 0 && selectedAlly.currentHp > 0
      ? `<div style="margin-top:6px;">
          攻撃対象:
          <select id="sidebar-target-select" style="width:100%; margin-top:3px; background:#141923; color:#fff; border:1px solid #323d54; border-radius:5px; padding:4px;">
            ${livingEnemies
              .map(
                e =>
                  `<option value="${e.uid}" ${plan.targetEnemyUid === e.uid ? "selected" : ""}>${e.name} (HP:${e.currentHp}/${e.maxHp})</option>`
              )
              .join("")}
          </select>
        </div>`
      : "";

  detailPanel.innerHTML = `
    <div class="detail-block">
      <div class="unit-header" style="margin-bottom:4px;">
        <div>
          ${getElementBadgeHtml(selectedAlly.element)}
          <strong>${selectedAlly.name}</strong>
          ${getRoleBadgeHtml(selectedAlly.role)}
        </div>
      </div>
      <div class="hp-bar-bg">
        <div class="hp-bar-fill" style="width:${hpPct}%;"></div>
      </div>
      <div style="display:flex; justify-content:space-between; font-size:0.78rem; margin-bottom:6px;">
        <span>HP: <strong>${selectedAlly.currentHp}</strong> / ${selectedAlly.maxHp}</span>
        <span>属性一致: <strong>×${preview.synergy.synergyMultiplier}</strong></span>
      </div>
      <div style="margin-bottom:8px; display:flex; flex-wrap:wrap; gap:4px;">${signBadgesHtml}</div>

      <div class="stat-grid" style="margin-bottom:0;">
        <div>物攻: <strong>${preview.stats.physAtk}</strong></div>
        <div>物防: <strong>${preview.stats.physDef}</strong></div>
        <div>速度: <strong>${preview.stats.speed}</strong></div>
        <div>特攻: <strong>${preview.stats.specAtk}</strong></div>
        <div>特防: <strong>${preview.stats.specDef}</strong></div>
        <div>与ダメ: <strong>×${preview.damageBonusMult}</strong></div>
      </div>
      ${preview.hpRecoilCost > 0 ? `<div style="color:#fda4af; font-size:0.75rem; margin-top:6px;">※ 消費カードのHP代償: -${preview.hpRecoilCost} HP</div>` : ""}
    </div>

    <div class="detail-block">
      <h4>このターンの行動（4つの技）</h4>
      <div class="skill-btn-grid">${skillsHtml}</div>
      ${selectedSkill ? `<div class="sub-text" style="margin:4px 0 0 0; font-size:0.75rem;">${selectedSkill.description}</div>` : ""}
      ${targetSelectHtml}
    </div>

    <div class="detail-block">
      <h4>消費予定の手札カード (${tempCards.length}/${limitLabel})</h4>
      <div class="detail-chip-list">${tempCardsHtml}</div>
    </div>

    <div class="detail-block">
      <h4>付与中のバフ（強化効果）</h4>
      <div class="buff-debuff-grid">${buffsHtml}</div>
    </div>

    <div class="detail-block">
      <h4>付与中のデバフ（弱体化・負乗算）</h4>
      <div class="buff-debuff-grid">${debuffsHtml}</div>
    </div>

    <div class="detail-block">
      <h4>4部位装備（武器・兜・首飾・指輪）</h4>
      <div class="detail-chip-list">${fourSlotHtml}</div>
    </div>

    <div class="detail-block">
      <h4>装備＆キャラ枠に挿入済みのカード</h4>
      <div class="detail-chip-list">${permanentCardsHtml}</div>
    </div>
  `;

  detailPanel.querySelectorAll(".skill-choice-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      plan.skillId = btn.dataset.skill;
      renderBattleScreen();
    });
  });

  detailPanel.querySelector("#sidebar-target-select")?.addEventListener("change", e => {
    plan.targetEnemyUid = e.target.value;
  });

  detailPanel.querySelectorAll(".btn-uncheck-temp").forEach(btn => {
    btn.addEventListener("click", () => {
      const uid = btn.dataset.uid;
      plan.tempCardUids = plan.tempCardUids.filter(id => id !== uid);
      renderBattleScreen();
    });
  });
}

/**
 * 戦場フィールド（敵陣・味方陣）の描画
 */
function renderBattleArenaFields() {
  const { runState } = appState;
  const bs = runState.battleState;
  const limitPerAlly = getCurrentTurnConsumeLimit();
  const limitLabel = limitPerAlly === Infinity ? "∞" : `${limitPerAlly}枚`;

  const enemyField = document.getElementById("enemy-field");
  enemyField.innerHTML = "";
  for (const enemy of bs.enemies) {
    const hpPct = Math.max(0, Math.round((enemy.currentHp / enemy.maxHp) * 100));
    const hitHtml = enemy.latestHitInfo
      ? `<div class="hit-callout ${enemy.latestHitInfo.kind}">${enemy.latestHitInfo.text}</div>`
      : "";

    const el = document.createElement("div");
    el.className = `unit-card ${enemy.currentHp <= 0 ? "unit-dead" : ""}`;
    el.innerHTML = `
      <div class="unit-header">
        <div>
          ${getElementBadgeHtml(enemy.element)}
          <span class="unit-name">${enemy.name}</span>
        </div>
        <span class="sub-text" style="margin:0;">速度: ${enemy.stats.speed}</span>
      </div>
      <div class="hp-bar-bg">
        <div class="hp-bar-fill enemy-hp" style="width: ${hpPct}%;"></div>
      </div>
      <div style="font-size:0.81rem; display:flex; justify-content:space-between;">
        <span>HP: <strong>${enemy.currentHp}</strong> / ${enemy.maxHp}</span>
        <span>物攻:${Math.round(enemy.stats.physAtk * enemy.tempModifiers.physAtk)} / 特攻:${Math.round(enemy.stats.specAtk * enemy.tempModifiers.specAtk)}</span>
      </div>
      ${hitHtml}
    `;
    enemyField.appendChild(el);
  }

  const hasFrontlineAlive = bs.allies.some(
    a => a.currentHp > 0 && !getRoleMaster(a.role).isBacklineProtected
  );

  const allyField = document.getElementById("ally-field");
  allyField.innerHTML = "";
  for (const ally of bs.allies) {
    const isSelected = ally.allyId === runState.selectedBattleAllyId;
    const tempCards = getAllyPlannedTempCards(ally.allyId);
    const preview = computeBattleTurnProfile(ally, tempCards);
    const plan = runState.plannedActions[ally.allyId];
    const plannedSkill = getSkillMaster(plan?.skillId);
    const hpPct = Math.max(0, Math.round((ally.currentHp / ally.maxHp) * 100));

    const signBadges = preview.typedSign.activeGroups
      .map(grp =>
        grp.isFlippedPositive
          ? `<span class="sign-badge sign-positive-flipped">${grp.label}+${grp.multiplier}倍</span>`
          : `<span class="sign-badge sign-negative">${grp.label}${grp.multiplier}倍(負)</span>`
      )
      .join(" ");

    const isProtected =
      ally.currentHp > 0 &&
      getRoleMaster(ally.role).isBacklineProtected &&
      hasFrontlineAlive;

    const hitHtml = ally.latestHitInfo
      ? `<div class="hit-callout ${ally.latestHitInfo.kind}">${ally.latestHitInfo.text}</div>`
      : "";

    const el = document.createElement("div");
    el.className = `unit-card ally-selectable ${isSelected ? "ally-selected" : ""} ${ally.currentHp <= 0 ? "unit-dead" : ""}`;
    el.innerHTML = `
      <div class="unit-header">
        <div>
          ${getElementBadgeHtml(ally.element)}
          <span class="unit-name">${getShortAllyName(ally.name)}</span>
          ${getRoleBadgeHtml(ally.role)}
        </div>
      </div>
      <div class="hp-bar-bg">
        <div class="hp-bar-fill" style="width: ${hpPct}%;"></div>
      </div>
      <div style="font-size:0.8rem; display:flex; justify-content:space-between; gap:6px;">
        <span>HP: <strong>${ally.currentHp}</strong>/${ally.maxHp}</span>
        <span>技: <strong>${plannedSkill ? plannedSkill.name : "-"}</strong></span>
      </div>
      <div style="margin-top:4px; display:flex; flex-wrap:wrap; gap:4px; align-items:center; font-size:0.74rem;">
        <span style="color:var(--accent); font-weight:bold;">消費札: ${tempCards.length}/${limitLabel}</span>
        <span style="color:#6ee7b7;">バフ:${preview.buffs.length}</span>
        <span style="color:#fda4af;">デバフ:${preview.debuffs.length}</span>
        ${isProtected ? `<span class="badge" style="font-size:0.68rem; padding:1px 5px;">後衛保護中</span>` : ""}
      </div>
      ${signBadges ? `<div style="margin-top:4px; display:flex; flex-wrap:wrap; gap:4px;">${signBadges}</div>` : ""}
      ${hitHtml}
    `;
    el.addEventListener("click", () => {
      runState.selectedBattleAllyId = ally.allyId;
      runState.isLogViewOpen = false;
      renderBattleScreen();
    });
    allyField.appendChild(el);
  }
}

/**
 * 中央下：ページ送り対応（1ページ8枚）の円弧（扇形）手札エリア
 */
function renderBattleHandStrip() {
  const { runState } = appState;
  const bs = runState.battleState;
  const selectedAlly = bs.allies.find(a => a.allyId === runState.selectedBattleAllyId);

  document.getElementById("hand-target-ally-name").textContent = selectedAlly
    ? selectedAlly.name
    : "未選択";

  const allUnassigned = getAllUnassignedHandCards();
  const {
    pageCards,
    totalCount,
    totalPages,
    currentPage
  } = getPagedHandSlice();

  const badgeText =
    totalCount === allUnassigned.length
      ? `手札: ${totalCount} 枚`
      : `手札: ${totalCount} / 全${allUnassigned.length} 枚`;
  document.getElementById("hand-count-badge").textContent = badgeText;

  const pageIndicator = document.getElementById("hand-page-indicator");
  if (pageIndicator) {
    pageIndicator.textContent = `${currentPage + 1} / ${totalPages} ページ`;
  }

  const prevBtn = document.getElementById("btn-hand-prev-page");
  const nextBtn = document.getElementById("btn-hand-next-page");
  if (prevBtn) prevBtn.disabled = totalPages <= 1;
  if (nextBtn) nextBtn.disabled = totalPages <= 1;

  const openFocusedBtn = document.getElementById("btn-open-focused-card");
  if (openFocusedBtn) openFocusedBtn.disabled = pageCards.length === 0;

  const fanContainer = document.getElementById("battle-hand-cards");
  fanContainer.innerHTML = "";

  if (pageCards.length === 0) {
    runState.focusedHandIndex = 0;
    const msg =
      allUnassigned.length === 0
        ? "手札カードがありません（未装備の所持カードがここに並びます）。"
        : "検索条件に一致する手札カードがありません（「解除」で全表示）。";
    fanContainer.innerHTML = `<p class="sub-text" style="margin:auto; padding-bottom:90px;">${msg}</p>`;
    return;
  }

  if (
    typeof runState.focusedHandIndex !== "number" ||
    runState.focusedHandIndex < 0
  ) {
    runState.focusedHandIndex = 0;
  } else if (runState.focusedHandIndex >= pageCards.length) {
    runState.focusedHandIndex = pageCards.length - 1;
  }

  const consumeMap = getPlannedConsumeMap();
  const total = pageCards.length;
  const centerIdx = (total - 1) / 2;

  // 1ページ最大8枚なので重なりが広くて見やすい
  const overlapPx = total <= 4 ? -10 : total <= 6 ? -24 : -36;
  const spreadFactor = Math.min(1, (total - 1) / 6);

  pageCards.forEach((cardInst, index) => {
    const assignedAllyId = consumeMap.get(cardInst.uid) || null;
    const assignedAlly = assignedAllyId
      ? bs.allies.find(a => a.allyId === assignedAllyId)
      : null;
    const isInspected = runState.inspectedHandCardUid === cardInst.uid;
    const isKeyboardFocused = runState.focusedHandIndex === index;

    const norm = total > 1 ? (index - centerIdx) / centerIdx : 0;
    const angleDeg = Math.round(norm * 20 * spreadFactor * 10) / 10;
    const dropPx = Math.round(norm * norm * 42 * spreadFactor);

    const slotEl = document.createElement("div");
    slotEl.className = "hand-card-slot";
    slotEl.style.setProperty("--card-overlap", `${overlapPx}px`);
    slotEl.style.setProperty("--card-z", `${index + 1}`);
    if (isKeyboardFocused) slotEl.classList.add("keyboard-focused");
    if (isInspected) slotEl.classList.add("inspected");

    slotEl.addEventListener("click", () => {
      runState.focusedHandIndex = index;
      runState.inspectedHandCardUid = cardInst.uid;
      renderBattleHandStrip();
      renderBattleCardInspector();
    });

    const cardEl = createCardElement(cardInst);
    cardEl.style.setProperty("--card-angle", `${angleDeg}deg`);
    cardEl.style.setProperty("--card-drop", `${dropPx}px`);

    if (assignedAlly) {
      cardEl.classList.add("consume-checked");
      const tag = document.createElement("div");
      tag.className = "consume-tag";
      tag.textContent = `✓ ${getShortAllyName(assignedAlly.name)}`;
      cardEl.appendChild(tag);
    }

    slotEl.appendChild(cardEl);
    fanContainer.appendChild(slotEl);
  });
}

/**
 * カード詳細オーバーレイ（1ターン消費 ＋ 戦闘中の4部位装備への直接挿入）
 */
function renderBattleCardInspector() {
  const { saveData, runState } = appState;
  const overlay = document.getElementById("battle-card-overlay");
  const inspector = document.getElementById("battle-card-inspector");
  const bs = runState.battleState;

  if (!runState.inspectedHandCardUid) {
    overlay.classList.add("hidden");
    inspector.innerHTML = "";
    return;
  }

  const cardInst = saveData.ownedCards.find(c => c.uid === runState.inspectedHandCardUid);
  const card = resolveCard(cardInst);
  if (!cardInst || !card) {
    runState.inspectedHandCardUid = null;
    overlay.classList.add("hidden");
    inspector.innerHTML = "";
    return;
  }

  overlay.classList.remove("hidden");
  const rarityClass = `rarity-${String(card.rarity || "n").toLowerCase()}`;
  inspector.className = `card-inspector-popup ${rarityClass}`;

  const selectedAlly = bs.allies.find(a => a.allyId === runState.selectedBattleAllyId);
  const consumeMap = getPlannedConsumeMap();
  const assignedAllyId = consumeMap.get(cardInst.uid) || null;
  const assignedAlly = assignedAllyId
    ? bs.allies.find(a => a.allyId === assignedAllyId)
    : null;
  const isChecked = Boolean(assignedAlly);

  const limitPerAlly = getCurrentTurnConsumeLimit();
  const selectedAllyCount = selectedAlly
    ? runState.plannedActions[selectedAlly.allyId]?.tempCardUids?.length || 0
    : 0;
  const isAllyAtLimit =
    !isChecked && limitPerAlly !== Infinity && selectedAllyCount >= limitPerAlly;
  const isTargetDead = !isChecked && (!selectedAlly || selectedAlly.currentHp <= 0);
  const checkboxDisabled = isAllyAtLimit || isTargetDead;

  const checkAlly = assignedAlly || selectedAlly;
  const isElemMatch =
    checkAlly && checkAlly.element !== "none" && card.element === checkAlly.element;

  const plusDetail = buildDetailedPlusDescription(card.plus, isElemMatch);
  const minusDetail = buildDetailedMinusDescription(card.minus);

  // 同種負乗算プレビュー
  let multiplySimHtml = "";
  if (card.minus.type === "multiply" && checkAlly) {
    const statKey = card.minus.stat || "finalDamage";
    const kindLabel = MULTIPLY_STAT_LABELS[statKey] || "最終攻撃";
    const currentTemps = getAllyPlannedTempCards(checkAlly.allyId);
    const beforeProf = computeBattleTurnProfile(checkAlly, currentTemps);
    const simulatedTemps = isChecked
      ? currentTemps.filter(c => c.uid !== cardInst.uid)
      : [...currentTemps, cardInst];
    const afterProf = computeBattleTurnProfile(checkAlly, simulatedTemps);

    const beforeGrp = beforeProf.typedSign.byStat[statKey];
    const afterGrp = afterProf.typedSign.byStat[statKey];

    const beforeStr =
      beforeGrp.count === 0
        ? "なし (×1.0)"
        : beforeGrp.multiplier > 0
        ? `+${beforeGrp.multiplier}倍 (${beforeGrp.count}枚)`
        : `${beforeGrp.multiplier}倍 (${beforeGrp.count}枚)`;

    const afterStr =
      afterGrp.count === 0
        ? "なし (×1.0)"
        : afterGrp.multiplier > 0
        ? `+${afterGrp.multiplier}倍 (${afterGrp.count}枚)`
        : `${afterGrp.multiplier}倍 (${afterGrp.count}枚)`;

    const actionWord = isChecked ? "チェックを外すと" : "消費・挿入すると";
    const statusLabel = afterGrp.isFlippedPositive
      ? `<span style="color:var(--flipped-gold); font-weight:bold;">★ 同種ペア成立でプラス反転！</span>`
      : afterGrp.isNegativeDanger
      ? `<span style="color:#fda4af; font-weight:bold;">⚠ 奇数枚のため負符号（同じ「${kindLabel}負乗算」がもう1枚必要）</span>`
      : `通常倍率`;

    multiplySimHtml = `
      <div class="inspector-section" style="border:1px solid rgba(251,191,36,0.45);">
        <strong>[${kindLabel}負乗算] 符号変化プレビュー（${getShortAllyName(checkAlly.name)}）</strong><br>
        ${actionWord}: ${beforeStr} → <strong>${afterStr}</strong><br>${statusLabel}
      </div>
    `;
  }

  let checkboxLabel = "このカードを1ターン消費する";
  if (isChecked) {
    checkboxLabel = `1ターン消費する（適用先: ${getShortAllyName(assignedAlly.name)}）※Enterで解除`;
  } else if (isAllyAtLimit) {
    checkboxLabel = `${getShortAllyName(selectedAlly.name)} の今ターン消費上限 (${limitPerAlly}枚) に達しています`;
  } else if (isTargetDead) {
    checkboxLabel = "選択中キャラは戦闘不能です";
  } else if (selectedAlly) {
    checkboxLabel = `① 1ターンだけ消費する（適用先: ${getShortAllyName(selectedAlly.name)} / ${selectedAllyCount + 1}枚目）`;
  }

  // ② 戦闘中に装備スロット（武器・ヘルメット・ネックレス・指輪）へ直接挿入するボタン群
  let socketSectionHtml = "";
  if (selectedAlly && selectedAlly.currentHp > 0) {
    const maxSockets = getMaxSocketsPerEquipment();
    const canInsertIntoEquip =
      card.category === "weapon" || card.category === "general";

    const slotButtonsHtml = EQUIP_SLOT_KEYS.map(slotKey => {
      const eqInst = getAllyEquippedItem(selectedAlly.allyId, slotKey);
      const resEq = resolveEquipment(eqInst);
      if (!resEq) {
        return `<button class="btn btn-small btn-secondary" disabled style="opacity:0.5;">
          ${EQUIP_SLOT_LABELS[slotKey]}: 未装備
        </button>`;
      }
      const used = resEq.socketedCardUids.length;
      const isFull = used >= maxSockets;
      const disabled = !canInsertIntoEquip || isFull;
      return `<button class="btn btn-small btn-accent btn-battle-socket-insert" data-slot="${slotKey}" ${disabled ? "disabled" : ""}>
        ${EQUIP_SLOT_LABELS[slotKey]}『${resEq.name}』に挿入 (${used}/${maxSockets})
      </button>`;
    }).join("");

    socketSectionHtml = `
      <div class="inspector-section" style="border:1px solid rgba(56,189,248,0.45); background:rgba(14,23,42,0.9);">
        <div style="font-weight:bold; color:#7dd3fc; margin-bottom:6px;">
          ② 戦闘中に装備へ永続挿入（${getShortAllyName(selectedAlly.name)} の装備枠）
        </div>
        ${
          canInsertIntoEquip
            ? `<div style="display:flex; flex-wrap:wrap; gap:6px;">${slotButtonsHtml}</div>`
            : `<div class="sub-text" style="margin:0;">※「キャラ専用」カードは装備スロット（武器・兜・首飾・指輪）には挿入できません。</div>`
        }
      </div>
    `;
  }

  inspector.innerHTML = `
    <div class="inspector-header">
      <div>
        <div style="display:flex; align-items:center; gap:6px; margin-bottom:4px;">
          ${getElementBadgeHtml(card.element)}
          <span class="card-category">${CATEGORY_LABELS[card.category]} / <strong>${card.rarity}</strong></span>
        </div>
        <strong style="font-size:1.15rem;">${card.name}</strong>
      </div>
      <button id="btn-close-card-inspector" class="btn btn-secondary btn-small">閉じる (Esc)</button>
    </div>

    ${
      checkAlly
        ? `<div style="font-size:0.82rem; color:${isElemMatch ? "var(--plus-color)" : "var(--text-sub)"};">
            ${
              isElemMatch
                ? `★ ${getShortAllyName(checkAlly.name)} と属性一致！（プラス効果1.25倍＆シナジー強化）`
                : `${getShortAllyName(checkAlly.name)} とは別属性（基本効果で発動）`
            }
          </div>`
        : ""
    }

    <div class="inspector-section" style="border-left:4px solid var(--plus-color);">
      <div style="color:var(--plus-color); font-weight:bold; margin-bottom:3px;">${formatPlusText(card.plus)}</div>
      <div>${plusDetail}</div>
    </div>

    <div class="inspector-section" style="border-left:4px solid ${card.minus.type === "multiply" ? "var(--minus-multiply-color)" : "var(--minus-percent-color)"};">
      <div style="color:${card.minus.type === "multiply" ? "var(--minus-multiply-color)" : "var(--minus-percent-color)"}; font-weight:bold; margin-bottom:3px;">${formatMinusText(card.minus)}</div>
      <div>${minusDetail}</div>
    </div>

    ${multiplySimHtml}

    <label class="consume-checkbox-box ${checkboxDisabled ? "disabled" : ""}">
      <input type="checkbox" id="chk-consume-card" ${isChecked ? "checked" : ""} ${checkboxDisabled ? "disabled" : ""}>
      <span>${checkboxLabel}</span>
    </label>

    ${socketSectionHtml}

    <div class="sub-text" style="margin:0; text-align:center; font-size:0.75rem;">
      ⌨ <strong>← →</strong>: 移動・ページ送り ／ <strong>Enter</strong>: 1ターン消費切替 ／ <strong>Esc</strong>: 閉じる
    </div>
  `;

  inspector
    .querySelector("#btn-close-card-inspector")
    ?.addEventListener("click", closeCardInspectorOverlay);

  const chk = inspector.querySelector("#chk-consume-card");
  chk?.addEventListener("change", () => {
    if (chk.checked) {
      if (!selectedAlly || selectedAlly.currentHp <= 0) return;
      const targetPlan = runState.plannedActions[selectedAlly.allyId];
      const currentCount = targetPlan.tempCardUids?.length || 0;
      if (limitPerAlly !== Infinity && currentCount >= limitPerAlly) return;

      if (!targetPlan.tempCardUids.includes(cardInst.uid)) {
        targetPlan.tempCardUids.push(cardInst.uid);
      }
    } else if (assignedAllyId && runState.plannedActions[assignedAllyId]) {
      runState.plannedActions[assignedAllyId].tempCardUids =
        runState.plannedActions[assignedAllyId].tempCardUids.filter(
          uid => uid !== cardInst.uid
        );
    }
    renderBattleScreen();
  });

  // 戦闘中の装備スロット挿入ボタンのクリック処理
  inspector.querySelectorAll(".btn-battle-socket-insert").forEach(btn => {
    btn.addEventListener("click", () => {
      if (!selectedAlly) return;
      const slotKey = btn.dataset.slot;
      const res = insertCardIntoEquipmentInBattle(
        selectedAlly.allyId,
        slotKey,
        cardInst.uid
      );
      if (!res.ok) {
        alert(res.reason);
        return;
      }

      bs.logs.push({
        type: "flip",
        text: `⚙ ${selectedAlly.name} の${EQUIP_SLOT_LABELS[slotKey]}に『${card.name} (${card.rarity})』を挿入した！`
      });

      runState.inspectedHandCardUid = null;
      renderBattleScreen();
    });
  });
}

function buildDetailedPlusDescription(plus, isElemMatch) {
  const statName = STAT_LABELS[plus.stat] || "";
  switch (plus.type) {
    case "statMult": {
      const effectiveVal = isElemMatch
        ? Math.round((1 + (plus.value - 1) * 1.25) * 100) / 100
        : plus.value;
      return `${statName}を ${effectiveVal}倍 に強化します。`;
    }
    case "statFlat": {
      const effectiveVal = isElemMatch ? Math.round(plus.value * 1.25) : plus.value;
      return `${statName}に +${effectiveVal} を加算します。`;
    }
    case "damageBonus": {
      const effectiveVal = isElemMatch
        ? Math.round((1 + (plus.value - 1) * 1.25) * 100) / 100
        : plus.value;
      return `最終与ダメージを ${effectiveVal}倍 に引き上げます。`;
    }
    case "healTurn": {
      const pct = Math.round(plus.value * (isElemMatch ? 1.25 : 1) * 100);
      return `ターン終了時、最大HPの ${pct}% を自動回復します。`;
    }
    case "lifesteal": {
      const pct = Math.round(plus.value * (isElemMatch ? 1.25 : 1) * 100);
      return `攻撃で与えたダメージの ${pct}% 分、自身のHPを吸収回復します。`;
    }
    default:
      return "キャラクターを強化します。";
  }
}

function buildDetailedMinusDescription(minus) {
  const statName = STAT_LABELS[minus.stat] || "";
  if (minus.type === "percent") {
    if (minus.stat === "hp") {
      return `代償として発動時に現在HPの ${Math.abs(minus.value)}% を消費します（HPは最低1残ります）。`;
    }
    return `${statName}が ${Math.abs(minus.value)}% 低下します。`;
  }
  if (minus.type === "multiply") {
    const kindLabel = MULTIPLY_STAT_LABELS[minus.stat] || "最終攻撃";
    return `【${kindLabel}負乗算】×(${minus.value})。同じ「${kindLabel}負乗算」同士が偶数枚揃ったときだけ「負×負＝正」でプラス倍率に反転します。`;
  }
  return "ハイリスクなマイナス効果が発生します。";
}

function renderBattleLogBox() {
  const bs = appState.runState.battleState;
  const logBox = document.getElementById("battle-log");
  logBox.innerHTML = "";
  for (const entry of bs.logs) {
    const div = document.createElement("div");
    div.className = `log-entry ${entry.type === "flip" ? "log-flip" : entry.type === "damage" ? "log-damage" : entry.type === "heal" ? "log-heal" : ""}`;
    div.textContent = entry.text;
    logBox.appendChild(div);
  }
  logBox.scrollTop = logBox.scrollHeight;
}

/**
 * ターン実行
 */
export function handleExecuteTurn({ onWaveVictory, onBattleFailed }) {
  const { saveData, runState } = appState;
  const bs = runState?.battleState;
  if (!bs || bs.status !== "ongoing") return;

  const resolvedPlans = {};

  for (const [allyId, plan] of Object.entries(runState.plannedActions)) {
    const tempCardObjs = [];
    for (const cUid of plan.tempCardUids || []) {
      const idx = saveData.ownedCards.findIndex(c => c.uid === cUid);
      if (idx !== -1) {
        tempCardObjs.push(saveData.ownedCards[idx]);
        saveData.ownedCards.splice(idx, 1);
      }
    }

    resolvedPlans[allyId] = {
      skillId: plan.skillId,
      targetEnemyUid: plan.targetEnemyUid,
      tempCardObjs
    };

    plan.tempCardUids = [];
  }

  runState.inspectedHandCardUid = null;
  persistSaveData();

  executeBattleTurn(bs, resolvedPlans);
  renderBattleScreen();

  if (bs.status === "victory") {
    runState.totalTurnsUsed += bs.turn;
    const waveGold = bs.enemies.reduce((sum, e) => sum + (e.goldReward || 50), 0);
    runState.earnedGold += waveGold;
    saveData.gold += waveGold;
    persistSaveData();

    setTimeout(() => {
      if (onWaveVictory) onWaveVictory();
    }, 850);
  } else if (bs.status === "defeat" || bs.status === "timeout") {
    // 敗北・ターン切れ時は中断セーブをクリア
    clearSuspendedBattleRun();
    setTimeout(() => {
      if (onBattleFailed) onBattleFailed();
    }, 950);
  }
}
