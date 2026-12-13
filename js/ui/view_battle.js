// ==========================================
// js/ui/view_battle.js : バトル画面UI（行動順バー・左詳細・円弧手札・戦闘中装備挿入・演出）
// ==========================================

import {
  appState,
  EQUIP_SLOT_KEYS,
  EQUIP_SLOT_LABELS,
  persistSaveData,
  saveSuspendedBattleRun,
  getAllEquippedCardUids,
  getAllyEquippedItem,
  getMaxSocketsPerEquipment
} from "../core/state.js";

import {
  getSkillMaster,
  resolveCard,
  resolveEquipment,
  formatWeaponStats
} from "../core/masters.js";

import { computeAllyEffectiveStats } from "../battle/calc_flip.js";
import { buildTurnOrderTimeline, executeBattleTurn } from "../battle/battle_engine.js";

import {
  syncGlobalHeaderStats,
  getElementBadgeHtml,
  getRoleBadgeHtml,
  createCardElement,
  groupCardsIntoStacks,
  paginateItems,
  filterCardStacks
} from "./components.js";

const ELEMENT_FX_COLORS = {
  fire: "#ff5a36",
  water: "#38bdf8",
  wind: "#34d399",
  light: "#facc15",
  dark: "#c084fc",
  none: "#e2e8f0"
};

const handFilterState = {
  rarity: "all",
  element: "all",
  plusStat: "all",
  minusStat: "all",
  page: 1,
  focusedStackIdx: 0
};

let inspectedStackKey = null;
let battleEventsBound = false;
let latestBattleCallbacks = {};

export function renderBattleScreen(callbacks = {}) {
  latestBattleCallbacks = { ...latestBattleCallbacks, ...callbacks };
  const { saveData, runState } = appState;
  const bs = runState?.battleState;
  if (!saveData || !bs) return;

  syncGlobalHeaderStats();
  bindBattleStaticEvents();

  // 操作中味方キャラの確定
  const selectedAlly =
    bs.allies.find(a => a.allyId === runState.selectedBattleAllyId && a.currentHp > 0) ||
    bs.allies.find(a => a.currentHp > 0) ||
    bs.allies[0];
  if (selectedAlly) {
    runState.selectedBattleAllyId = selectedAlly.allyId;
  }

  const activePlan = selectedAlly ? runState.plannedActions[selectedAlly.allyId] : null;
  const activeSkill = activePlan ? getSkillMaster(activePlan.skillId) : null;

  // 1. 上部バー更新
  const stageNameEl = document.getElementById("battle-stage-name");
  const waveInfoEl = document.getElementById("battle-wave-info");
  const turnCountEl = document.getElementById("battle-turn-count");
  const consumeUsedEl = document.getElementById("battle-consume-used");
  const consumeMaxEl = document.getElementById("battle-consume-max");

  if (stageNameEl) stageNameEl.textContent = bs.stageName;
  if (waveInfoEl) {
    waveInfoEl.textContent = `WAVE ${bs.waveNumber} / ${bs.totalWaves === Infinity ? "∞" : bs.totalWaves}`;
  }
  if (turnCountEl) turnCountEl.textContent = `${bs.turn} / ${bs.maxTurns}`;
  if (consumeUsedEl) consumeUsedEl.textContent = String((activePlan?.tempCardUids || []).length);
  if (consumeMaxEl) consumeMaxEl.textContent = String(bs.consumeCardLimitPerAlly);

  // 2. 行動順タイムラインバー描画
  renderTurnOrderBar();

  // 3. 左サイドバー（キャラ一覧・選択キャラ詳細＆4部位装備・ログ）
  renderBattleSidebar(selectedAlly, activePlan, activeSkill);

  // 4. 直前ターン実況パネル
  const feedEl = document.getElementById("battle-action-feed");
  if (feedEl) {
    const lines = bs.lastTurnFeed || [];
    feedEl.innerHTML = lines.map(l => `<div class="feed-line">${l}</div>`).join("");
  }

  // 5. 敵＆味方フィールド描画
  renderEnemyField(selectedAlly, activePlan, activeSkill);
  renderAllyField(selectedAlly);

  // 6. 手札円弧エリア＆4軸検索＆ページ送り描画
  renderBattleHandArea(selectedAlly, activePlan);

  // 7. カード詳細オーバーレイ
  renderCardInspectorOverlay(selectedAlly, activePlan);
}

function bindBattleStaticEvents() {
  if (battleEventsBound) return;
  battleEventsBound = true;

  // 中断して保存
  document.getElementById("btn-suspend-battle")?.addEventListener("click", () => {
    saveSuspendedBattleRun();
    if (typeof latestBattleCallbacks.onSuspended === "function") {
      latestBattleCallbacks.onSuspended();
    }
  });

  // ターン実行
  document.getElementById("btn-execute-turn")?.addEventListener("click", () => {
    const execBtn = document.getElementById("btn-execute-turn");
    if (execBtn) execBtn.disabled = true;

    const { outcome, visualEvents } = executeBattleTurn();
    renderBattleScreen();

    playBattleVisualEffects(visualEvents, () => {
      if (execBtn) execBtn.disabled = false;

      if (outcome === "wave_victory") {
        if (typeof latestBattleCallbacks.onWaveCleared === "function") {
          latestBattleCallbacks.onWaveCleared();
        }
      } else if (outcome === "defeat" || outcome === "turn_limit_over") {
        if (outcome === "turn_limit_over") {
          const maxT = appState.runState?.battleState?.maxTurns || 1;
          alert(`制限ターン（${maxT}ターン）以内に敵を倒しきれませんでした！`);
        }
        if (typeof latestBattleCallbacks.onBattleDefeat === "function") {
          latestBattleCallbacks.onBattleDefeat();
        }
      }
    });
  });

  // 左サイドバー切り替えボタン
  document.getElementById("btn-toggle-party-list")?.addEventListener("click", () => {
    document.getElementById("battle-party-drawer")?.classList.toggle("hidden");
  });
  document.getElementById("btn-toggle-battle-log")?.addEventListener("click", () => {
    document.getElementById("battle-log-drawer")?.classList.toggle("hidden");
  });

  // 手札検索フィルター
  document.getElementById("hand-filter-rarity")?.addEventListener("change", e => {
    handFilterState.rarity = e.target.value;
    handFilterState.page = 1;
    handFilterState.focusedStackIdx = 0;
    renderBattleScreen();
  });
  document.getElementById("hand-filter-element")?.addEventListener("change", e => {
    handFilterState.element = e.target.value;
    handFilterState.page = 1;
    handFilterState.focusedStackIdx = 0;
    renderBattleScreen();
  });
  document.getElementById("hand-filter-plus")?.addEventListener("change", e => {
    handFilterState.plusStat = e.target.value;
    handFilterState.page = 1;
    handFilterState.focusedStackIdx = 0;
    renderBattleScreen();
  });
  document.getElementById("hand-filter-minus")?.addEventListener("change", e => {
    handFilterState.minusStat = e.target.value;
    handFilterState.page = 1;
    handFilterState.focusedStackIdx = 0;
    renderBattleScreen();
  });

  document.getElementById("btn-reset-hand-filter")?.addEventListener("click", () => {
    handFilterState.rarity = "all";
    handFilterState.element = "all";
    handFilterState.plusStat = "all";
    handFilterState.minusStat = "all";
    handFilterState.page = 1;
    handFilterState.focusedStackIdx = 0;
    ["hand-filter-rarity", "hand-filter-element", "hand-filter-plus", "hand-filter-minus"].forEach(id => {
      const sel = document.getElementById(id);
      if (sel) sel.value = "all";
    });
    renderBattleScreen();
  });

  document.getElementById("btn-hand-prev-page")?.addEventListener("click", () => {
    if (handFilterState.page > 1) {
      handFilterState.page -= 1;
      handFilterState.focusedStackIdx = 0;
      renderBattleScreen();
    }
  });
  document.getElementById("btn-hand-next-page")?.addEventListener("click", () => {
    handFilterState.page += 1;
    handFilterState.focusedStackIdx = 0;
    renderBattleScreen();
  });

  document.getElementById("btn-open-focused-card")?.addEventListener("click", () => {
    const stacks = getCurrentPagedHandStacks().slice;
    const focused = stacks[handFilterState.focusedStackIdx] || stacks[0];
    if (focused) {
      inspectedStackKey = focused.key;
      renderBattleScreen();
    }
  });

  // キーボード操作（← → Enter Esc）
  document.addEventListener("keydown", e => {
    const battleScreen = document.getElementById("screen-battle");
    if (!battleScreen || !battleScreen.classList.contains("active")) return;
    if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;

    const paged = getCurrentPagedHandStacks();
    if (e.key === "Escape") {
      if (inspectedStackKey) {
        inspectedStackKey = null;
        renderBattleScreen();
      }
      return;
    }
    if (paged.slice.length === 0) return;

    if (e.key === "ArrowRight") {
      e.preventDefault();
      if (handFilterState.focusedStackIdx < paged.slice.length - 1) {
        handFilterState.focusedStackIdx += 1;
      } else if (handFilterState.page < paged.totalPages) {
        handFilterState.page += 1;
        handFilterState.focusedStackIdx = 0;
      }
      if (inspectedStackKey) {
        const nextSt = getCurrentPagedHandStacks().slice[handFilterState.focusedStackIdx];
        inspectedStackKey = nextSt ? nextSt.key : null;
      }
      renderBattleScreen();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      if (handFilterState.focusedStackIdx > 0) {
        handFilterState.focusedStackIdx -= 1;
      } else if (handFilterState.page > 1) {
        handFilterState.page -= 1;
        const prevSlice = getCurrentPagedHandStacks().slice;
        handFilterState.focusedStackIdx = Math.max(0, prevSlice.length - 1);
      }
      if (inspectedStackKey) {
        const nextSt = getCurrentPagedHandStacks().slice[handFilterState.focusedStackIdx];
        inspectedStackKey = nextSt ? nextSt.key : null;
      }
      renderBattleScreen();
    } else if (e.key === "Enter") {
      e.preventDefault();
      const targetSt = paged.slice[handFilterState.focusedStackIdx];
      if (!targetSt) return;
      inspectedStackKey = inspectedStackKey === targetSt.key ? null : targetSt.key;
      renderBattleScreen();
    }
  });
}

function renderTurnOrderBar() {
  const barEl = document.getElementById("battle-turn-order-bar");
  if (!barEl) return;

  const timeline = buildTurnOrderTimeline();
  barEl.innerHTML = `
    <span class="timeline-label">⏱ 行動順:</span>
    ${timeline
      .map(
        (item, idx) => `
      <div class="timeline-node ${item.side === "ally" ? "node-ally" : "node-enemy"}">
        <span class="timeline-rank">${idx + 1}</span>
        ${getElementBadgeHtml(item.element)}
        <strong>${item.name.split("・")[0]}</strong>
        <span class="timeline-spd">SPD:${item.speed}</span>
      </div>
    `
      )
      .join('<span class="timeline-arrow">▶</span>')}
  `;
}

function renderBattleSidebar(selectedAlly, activePlan, activeSkill) {
  const { saveData, runState } = appState;
  const bs = runState.battleState;

  // キャラ一覧ドロワー
  const drawerEl = document.getElementById("battle-party-drawer");
  if (drawerEl) {
    drawerEl.innerHTML = bs.allies
      .map(ally => {
        const isDead = ally.currentHp <= 0;
        const isActive = selectedAlly?.allyId === ally.allyId;
        const plan = runState.plannedActions[ally.allyId] || {};
        const sk = getSkillMaster(plan.skillId);
        const usedCnt = (plan.tempCardUids || []).length;
        return `
          <button type="button" class="sidebar-ally-btn ${isActive ? "active" : ""} ${isDead ? "dead" : ""}"
            data-ally-id="${ally.allyId}" ${isDead ? "disabled" : ""}>
            <div style="display:flex; justify-content:space-between;">
              <span>${getElementBadgeHtml(ally.element)} <strong>${ally.name}</strong></span>
              <span>カード ${usedCnt}/${bs.consumeCardLimitPerAlly}</span>
            </div>
            <div class="sub-text" style="margin:2px 0 0 0;">
              HP: ${Math.max(0, ally.currentHp)}/${ally.maxHp} ｜ 技: ${sk?.name || "-"}
            </div>
          </button>
        `;
      })
      .join("");

    drawerEl.querySelectorAll(".sidebar-ally-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        runState.selectedBattleAllyId = btn.dataset.allyId;
        renderBattleScreen();
      });
    });
  }

  // 選択中キャラの詳細・技選択・ターゲット選択・4部位装備
  const detailEl = document.getElementById("battle-char-detail-panel");
  if (detailEl && selectedAlly) {
    const eff = computeAllyEffectiveStats(selectedAlly, activePlan?.tempCardUids || []);

    const flipStatusHtml = eff.flipTriggered
      ? `<div class="flip-alert-box is-flipped">⚡ 同種負乗算反転中！ ${eff.flippedDetails
          .map(d => `${d.label} ×${d.mult}`)
          .join(" / ")}</div>`
      : eff.pendingNegDetails.length > 0
      ? `<div class="flip-alert-box is-pending">▼ 負乗算待機中（あと同種1枚で反転！）: ${eff.pendingNegDetails
          .map(d => `${d.label} (${d.factor})`)
          .join(" / ")}</div>`
      : "";

    const skillsHtml = (selectedAlly.selectedSkills || [])
      .map(skId => {
        const sk = getSkillMaster(skId);
        const isSel = activePlan?.skillId === skId;
        return `
          <button type="button" class="battle-skill-btn ${isSel ? "active" : ""}" data-skill-id="${skId}">
            <div>${getElementBadgeHtml(sk.element)} <strong>${sk.name}</strong></div>
            <div class="sub-text" style="margin:2px 0 0 0;">${sk.description}</div>
          </button>
        `;
      })
      .join("");

    const gearHtml = EQUIP_SLOT_KEYS.map(slotKey => {
      const eq = resolveEquipment(getAllyEquippedItem(selectedAlly.allyId, slotKey));
      const cards = (eq?.socketedCardUids || [])
        .map(uid => resolveCard(saveData.ownedCards.find(c => c.uid === uid))?.name)
        .filter(Boolean);
      return `
        <div class="sidebar-gear-row">
          <span><strong>${EQUIP_SLOT_LABELS[slotKey]}:</strong> ${eq ? eq.name : "なし"}</span>
          ${cards.length > 0 ? `<div class="sub-text" style="margin:0;">装着: ${cards.join(", ")}</div>` : ""}
        </div>
      `;
    }).join("");

    detailEl.innerHTML = `
      <h4>${getElementBadgeHtml(selectedAlly.element)} ${selectedAlly.name} ${getRoleBadgeHtml(selectedAlly.role)}</h4>
      ${flipStatusHtml}
      <div class="detail-stats-mini">
        <span>物攻: <strong>${eff.physAtk}</strong></span>
        <span>特攻: <strong>${eff.specAtk}</strong></span>
        <span>物防: <strong>${eff.physDef}</strong></span>
        <span>特防: <strong>${eff.specDef}</strong></span>
        <span>速度: <strong>${eff.speed}</strong></span>
      </div>
      <div class="sidebar-sub-section">
        <div class="sidebar-label">⚡ 使用する技（${activeSkill?.name || ""}）</div>
        <div class="stack-list">${skillsHtml}</div>
      </div>
      <div class="sidebar-sub-section">
        <div class="sidebar-label">🛡️ 現在の4部位装備</div>
        ${gearHtml}
      </div>
    `;

    detailEl.querySelectorAll(".battle-skill-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        if (!activePlan) return;
        activePlan.skillId = btn.dataset.skillId;
        renderBattleScreen();
      });
    });
  }

  // バトルログドロワー
  const logEl = document.getElementById("battle-log");
  if (logEl) {
    logEl.innerHTML = (bs.logs || [])
      .slice()
      .reverse()
      .map(l => `<div class="log-item ${l.type || ""}">${l.text}</div>`)
      .join("");
  }
}

function renderEnemyField(selectedAlly, activePlan, activeSkill) {
  const { runState } = appState;
  const bs = runState.battleState;
  const fieldEl = document.getElementById("enemy-field");
  if (!fieldEl) return;

  const aliveEnemies = bs.enemies.filter(e => e.currentHp > 0);
  if (
    activePlan &&
    (!activePlan.targetEnemyUid || !aliveEnemies.some(e => e.uid === activePlan.targetEnemyUid))
  ) {
    activePlan.targetEnemyUid = aliveEnemies[0]?.uid || null;
  }

  fieldEl.innerHTML = bs.enemies
    .map(enemy => {
      const isDead = enemy.currentHp <= 0;
      const isTargeted =
        !isDead &&
        (activeSkill?.target === "all_enemies" || activePlan?.targetEnemyUid === enemy.uid);
      const hpPct = Math.max(0, Math.min(100, Math.round((enemy.currentHp / enemy.maxHp) * 100)));

      return `
        <div class="combatant-card enemy-card ${isTargeted ? "is-targeted" : ""} ${isDead ? "is-dead" : ""}"
          data-unit-uid="${enemy.uid}">
          <div class="combatant-header">
            <span>${getElementBadgeHtml(enemy.element)} <strong>${enemy.name}</strong></span>
            ${isTargeted ? `<span class="target-badge">🎯 TARGET</span>` : ""}
          </div>
          <div class="hp-bar-bg"><div class="hp-bar-fill enemy-hp" style="width:${hpPct}%;"></div></div>
          <div class="combatant-hp-text">HP: ${Math.max(0, enemy.currentHp)} / ${enemy.maxHp}</div>
          <div class="combatant-stats-row">
            <span>物攻:${enemy.stats.physAtk}</span>
            <span>特攻:${enemy.stats.specAtk}</span>
            <span>物防:${enemy.stats.physDef}</span>
            <span>特防:${enemy.stats.specDef}</span>
            <span>速度:${enemy.stats.speed}</span>
          </div>
        </div>
      `;
    })
    .join("");

  fieldEl.querySelectorAll(".enemy-card").forEach(card => {
    card.addEventListener("click", () => {
      const uid = card.dataset.unitUid;
      const enemy = bs.enemies.find(e => e.uid === uid);
      if (!enemy || enemy.currentHp <= 0 || !activePlan) return;
      activePlan.targetEnemyUid = uid;
      renderBattleScreen();
    });
  });
}

function renderAllyField(selectedAlly) {
  const { runState } = appState;
  const bs = runState.battleState;
  const fieldEl = document.getElementById("ally-field");
  if (!fieldEl) return;

  fieldEl.innerHTML = bs.allies
    .map(ally => {
      const isDead = ally.currentHp <= 0;
      const isSelected = selectedAlly?.allyId === ally.allyId;
      const plan = runState.plannedActions[ally.allyId] || {};
      const sk = getSkillMaster(plan.skillId);
      const eff = computeAllyEffectiveStats(ally, plan.tempCardUids || []);
      const hpPct = Math.max(0, Math.min(100, Math.round((ally.currentHp / ally.maxHp) * 100)));

      return `
        <div class="combatant-card ally-card ${isSelected ? "is-selected" : ""} ${isDead ? "is-dead" : ""}"
          data-ally-id="${ally.allyId}">
          <div class="combatant-header">
            <span>${getElementBadgeHtml(ally.element)} <strong>${ally.name}</strong> ${getRoleBadgeHtml(ally.role)}</span>
            ${
              eff.flipTriggered
                ? `<span class="flip-badge">⚡ 負×負反転!</span>`
                : eff.pendingNegDetails.length > 0
                ? `<span class="pending-neg-badge">▼ 負乗算×1</span>`
                : ""
            }
          </div>
          <div class="hp-bar-bg"><div class="hp-bar-fill ally-hp" style="width:${hpPct}%;"></div></div>
          <div class="combatant-hp-text">
            <span>HP: ${Math.max(0, ally.currentHp)} / ${ally.maxHp}</span>
            <span>予定技: <strong>${sk?.name || "-"}</strong></span>
          </div>
          <div class="combatant-stats-row">
            <span>物攻:${eff.physAtk}</span>
            <span>特攻:${eff.specAtk}</span>
            <span>物防:${eff.physDef}</span>
            <span>特防:${eff.specDef}</span>
            <span>速度:${eff.speed}</span>
          </div>
        </div>
      `;
    })
    .join("");

  fieldEl.querySelectorAll(".ally-card").forEach(card => {
    card.addEventListener("click", () => {
      const id = card.dataset.allyId;
      const target = bs.allies.find(a => a.allyId === id);
      if (!target || target.currentHp <= 0) return;

      // 現在の操作キャラが単体回復スキルを選択中の場合は回復対象にも指定
      const curPlan = selectedAlly ? runState.plannedActions[selectedAlly.allyId] : null;
      const curSkill = curPlan ? getSkillMaster(curPlan.skillId) : null;
      if (curSkill?.target === "ally") {
        curPlan.targetAllyId = id;
      }

      runState.selectedBattleAllyId = id;
      renderBattleScreen();
    });
  });
}

function getCurrentPagedHandStacks() {
  const { saveData } = appState;
  const equippedSet = new Set(getAllEquippedCardUids());
  const freeCards = (saveData?.ownedCards || []).filter(c => !equippedSet.has(c.uid));
  const stacks = groupCardsIntoStacks(freeCards);
  const filtered = filterCardStacks(stacks, handFilterState);
  const paged = paginateItems(filtered, handFilterState.page, 10);
  handFilterState.page = paged.currentPage;
  return { ...paged, totalFreeCards: freeCards.length, totalFilteredStacks: filtered.length };
}

function renderBattleHandArea(selectedAlly, activePlan) {
  const { runState } = appState;
  const bs = runState.battleState;

  const targetNameEl = document.getElementById("hand-target-ally-name");
  const countBadgeEl = document.getElementById("hand-count-badge");
  const pageIndEl = document.getElementById("hand-page-indicator");
  const prevBtn = document.getElementById("btn-hand-prev-page");
  const nextBtn = document.getElementById("btn-hand-next-page");
  const fanEl = document.getElementById("battle-hand-cards");

  const paged = getCurrentPagedHandStacks();

  if (targetNameEl) targetNameEl.textContent = selectedAlly ? selectedAlly.name : "未選択";
  if (countBadgeEl) countBadgeEl.textContent = `手札: ${paged.totalFreeCards} 枚`;
  if (pageIndEl) pageIndEl.textContent = `${paged.currentPage} / ${paged.totalPages} ページ`;
  if (prevBtn) prevBtn.disabled = paged.currentPage <= 1;
  if (nextBtn) nextBtn.disabled = paged.currentPage >= paged.totalPages;

  if (!fanEl) return;
  fanEl.innerHTML = "";

  if (paged.slice.length === 0) {
    fanEl.innerHTML = `<p class="sub-text" style="text-align:center; padding:24px;">使用できる手札カードがありません。</p>`;
    return;
  }

  // 全味方の予約カードマップを作成
  const ownerMap = new Map();
  for (const ally of bs.allies) {
    const p = runState.plannedActions[ally.allyId];
    for (const uid of p?.tempCardUids || []) {
      ownerMap.set(uid, ally);
    }
  }

  const total = paged.slice.length;
  const centerIdx = (total - 1) / 2;
  const angleStep = total <= 1 ? 0 : Math.min(5.2, 42 / (total - 1));
  const xStep = total <= 1 ? 0 : Math.min(110, 740 / (total - 1));

  if (handFilterState.focusedStackIdx >= total) {
    handFilterState.focusedStackIdx = Math.max(0, total - 1);
  }

  paged.slice.forEach((stack, idx) => {
    const offset = idx - centerIdx;
    const norm = total <= 1 ? 0 : offset / Math.max(1, centerIdx);
    const rotDeg = (offset * angleStep).toFixed(2);
    const xPx = Math.round(offset * xStep);
    const yPx = Math.round(norm * norm * 28);

    const myItems = stack.items.filter(
      it => selectedAlly && ownerMap.get(it.uid)?.allyId === selectedAlly.allyId
    );
    const otherItems = stack.items.filter(
      it => ownerMap.has(it.uid) && ownerMap.get(it.uid)?.allyId !== selectedAlly?.allyId
    );

    const statusLabel =
      myItems.length > 0
        ? `今ターン使用: ${myItems.length}枚`
        : otherItems.length > 0
        ? `他キャラ予約: ${otherItems.length}枚`
        : "";

    const slot = document.createElement("div");
    slot.className = `hand-arc-slot ${idx === handFilterState.focusedStackIdx ? "is-focused" : ""} ${
      myItems.length > 0 ? "is-selected-card" : ""
    }`;
    slot.style.setProperty("--arc-x", `${xPx}px`);
    slot.style.setProperty("--arc-y", `${yPx}px`);
    slot.style.setProperty("--arc-rot", `${rotDeg}deg`);
    slot.style.zIndex = String(idx === handFilterState.focusedStackIdx ? 50 : 10 + idx);

    const cardEl = createCardElement(stack.representative, {
      stackCount: stack.items.length,
      statusLabel
    });

    slot.appendChild(cardEl);
    slot.addEventListener("click", () => {
      handFilterState.focusedStackIdx = idx;
      inspectedStackKey = stack.key;
      renderBattleScreen();
    });

    fanEl.appendChild(slot);
  });
}

/**
 * カード詳細＆1ターン消費＆戦闘中装備直接挿入オーバーレイ
 */
function renderCardInspectorOverlay(selectedAlly, activePlan) {
  const { saveData, runState } = appState;
  const bs = runState.battleState;
  const overlay = document.getElementById("battle-card-overlay");
  const inspector = document.getElementById("battle-card-inspector");
  if (!overlay || !inspector) return;

  if (!inspectedStackKey || !selectedAlly || !activePlan) {
    overlay.classList.add("hidden");
    inspector.innerHTML = "";
    return;
  }

  const paged = getCurrentPagedHandStacks();
  const stack = paged.slice.find(st => st.key === inspectedStackKey);
  if (!stack) {
    inspectedStackKey = null;
    overlay.classList.add("hidden");
    return;
  }

  overlay.classList.remove("hidden");

  const ownerMap = new Map();
  for (const ally of bs.allies) {
    const p = runState.plannedActions[ally.allyId];
    for (const uid of p?.tempCardUids || []) {
      ownerMap.set(uid, ally);
    }
  }

  const myItems = stack.items.filter(it => ownerMap.get(it.uid)?.allyId === selectedAlly.allyId);
  const freeItems = stack.items.filter(it => !ownerMap.has(it.uid));
  const limitReached = (activePlan.tempCardUids || []).length >= bs.consumeCardLimitPerAlly;
  const maxSockets = getMaxSocketsPerEquipment();

  // 選択中キャラの装備スロット・キャラ枠一覧（戦闘中直接挿入用）
  const loadout = saveData.allyLoadouts?.[selectedAlly.allyId] || {};
  const charCards = loadout.charCardUids || [];

  const equipInsertButtonsHtml = EQUIP_SLOT_KEYS.map(slotKey => {
    const eq = resolveEquipment(getAllyEquippedItem(selectedAlly.allyId, slotKey));
    if (!eq) return "";
    const curCnt = (eq.socketedCardUids || []).length;
    const isFull = curCnt >= maxSockets || freeItems.length === 0;
    return `
      <button type="button" class="btn btn-small btn-secondary btn-insert-to-eq"
        data-eq-uid="${eq.uid}" ${isFull ? "disabled" : ""}>
        ${EQUIP_SLOT_LABELS[slotKey]}「${eq.name}」へ挿入 (${curCnt}/${maxSockets})
      </button>
    `;
  }).join("");

  const charSlotFull = charCards.length >= maxSockets || freeItems.length === 0;

  inspector.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
      <strong>カード操作（対象: ${selectedAlly.name}）</strong>
      <button type="button" id="btn-close-inspector" class="btn btn-small btn-secondary">閉じる (Esc)</button>
    </div>
    <div id="inspector-card-preview" style="display:flex; justify-content:center; margin-bottom:12px;"></div>
    <div class="inspector-actions-box">
      <div class="inspector-section">
        <div class="sub-text">① 1ターン消費して発動（今ターン使用中: ${myItems.length}枚 / 上限${bs.consumeCardLimitPerAlly}枚）</div>
        <div style="display:flex; gap:8px;">
          <button type="button" id="btn-insp-add-consume" class="btn btn-primary" ${
            freeItems.length === 0 || limitReached ? "disabled" : ""
          }>
            ＋ 今ターン消費に追加（負乗算反転狙い）
          </button>
          <button type="button" id="btn-insp-rem-consume" class="btn btn-danger" ${
            myItems.length === 0 ? "disabled" : ""
          }>
            − 1枚解除
          </button>
        </div>
      </div>
      <div class="inspector-section" style="margin-top:10px;">
        <div class="sub-text">② 戦闘中に装備スロット・キャラ枠へ直接挿入（永続強化）</div>
        <div style="display:flex; flex-wrap:wrap; gap:6px;">
          <button type="button" id="btn-insp-insert-char" class="btn btn-small btn-secondary" ${
            charSlotFull ? "disabled" : ""
          }>
            キャラ専用枠へ挿入 (${charCards.length}/${maxSockets})
          </button>
          ${equipInsertButtonsHtml}
        </div>
      </div>
    </div>
  `;

  inspector.querySelector("#inspector-card-preview")?.appendChild(
    createCardElement(stack.representative, { stackCount: stack.items.length })
  );

  inspector.querySelector("#btn-close-inspector")?.addEventListener("click", () => {
    inspectedStackKey = null;
    renderBattleScreen();
  });

  inspector.querySelector("#btn-insp-add-consume")?.addEventListener("click", () => {
    if (freeItems.length === 0 || limitReached) return;
    activePlan.tempCardUids.push(freeItems[0].uid);
    renderBattleScreen();
  });

  inspector.querySelector("#btn-insp-rem-consume")?.addEventListener("click", () => {
    if (myItems.length === 0) return;
    const targetUid = myItems[myItems.length - 1].uid;
    activePlan.tempCardUids = activePlan.tempCardUids.filter(id => id !== targetUid);
    renderBattleScreen();
  });

  inspector.querySelector("#btn-insp-insert-char")?.addEventListener("click", () => {
    if (charSlotFull) return;
    if (!Array.isArray(loadout.charCardUids)) loadout.charCardUids = [];
    loadout.charCardUids.push(freeItems[0].uid);
    persistSaveData();
    inspectedStackKey = null;
    renderBattleScreen();
  });

  inspector.querySelectorAll(".btn-insert-to-eq").forEach(btn => {
    btn.addEventListener("click", () => {
      const eq = saveData.ownedEquipments.find(e => e.uid === btn.dataset.eqUid);
      if (!eq || freeItems.length === 0) return;
      if (!Array.isArray(eq.socketedCardUids)) eq.socketedCardUids = [];
      if (eq.socketedCardUids.length >= maxSockets) return;
      eq.socketedCardUids.push(freeItems[0].uid);
      persistSaveData();
      inspectedStackKey = null;
      renderBattleScreen();
    });
  });
}

/**
 * 戦闘アクションのヒットエフェクト＆ダメージポップアップ演出
 */
function playBattleVisualEffects(events, onComplete) {
  if (!Array.isArray(events) || events.length === 0) {
    if (typeof onComplete === "function") onComplete();
    return;
  }

  events.forEach((ev, idx) => {
    setTimeout(() => {
      const attackerEl = document.querySelector(ev.attackerSelector);
      const targetEl = document.querySelector(ev.targetSelector);

      if (attackerEl) {
        const lungeClass = ev.isEnemyAttack ? "fx-attacker-lunge-down" : "fx-attacker-lunge-up";
        attackerEl.classList.remove("fx-attacker-lunge-up", "fx-attacker-lunge-down");
        void attackerEl.offsetWidth;
        attackerEl.classList.add(lungeClass);
      }

      if (targetEl) {
        targetEl.classList.remove("fx-hit-shake");
        void targetEl.offsetWidth;
        targetEl.classList.add("fx-hit-shake");

        const fxColor = ELEMENT_FX_COLORS[ev.element] || "#ff5a36";
        const slash = document.createElement("div");
        slash.className = "fx-impact-slash";
        slash.style.setProperty("--fx-color", fxColor);
        targetEl.appendChild(slash);
        setTimeout(() => slash.remove(), 480);

        const popup = document.createElement("div");
        popup.className = `fx-float-popup ${ev.popupType || "is-damage"}`;
        popup.textContent = ev.popupText || "";
        targetEl.appendChild(popup);
        setTimeout(() => popup.remove(), 880);
      }
    }, idx * 200);
  });

  setTimeout(() => {
    if (typeof onComplete === "function") onComplete();
  }, events.length * 200 + 360);
}
