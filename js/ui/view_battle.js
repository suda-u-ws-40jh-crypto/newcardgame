// ==========================================
// js/ui/view_battle.js : バトル画面UI（マウス/矢印キー排他制御・チェック＋数値直接入力＆±ボタン選択）
// ==========================================

import {
  appState,
  EQUIP_SLOT_KEYS,
  EQUIP_SLOT_LABELS,
  saveSuspendedBattleRun,
  getAllEquippedCardUids,
  getAllyEquippedItem
} from "../core/state.js";

import {
  getSkillMaster,
  resolveCard,
  resolveEquipment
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

let handInputMode = "mouse";
let inspectedStackKey = null;
let battleEventsBound = false;
let latestBattleCallbacks = {};

function ensureBattleEnhancedStyles() {
  if (document.getElementById("battle-enhanced-layout-style")) return;
  const style = document.createElement("style");
  style.id = "battle-enhanced-layout-style";
  style.textContent = `
    #screen-battle .battle-arena {
      display: flex;
      flex-direction: column;
      gap: 16px;
      padding: 12px;
      background: rgba(9, 13, 26, 0.72);
      border: 1px solid rgba(148, 163, 184, 0.25);
      border-radius: 12px;
    }

    #screen-battle .field-section {
      border-radius: 10px;
      padding: 12px 14px;
      position: relative;
    }

    #screen-battle .field-section:first-child {
      background: linear-gradient(180deg, rgba(69, 18, 32, 0.55), rgba(26, 14, 28, 0.78));
      border: 2px solid rgba(244, 63, 94, 0.55);
      box-shadow: inset 0 0 24px rgba(244, 63, 94, 0.14);
    }

    #screen-battle .field-section:last-child {
      background: linear-gradient(180deg, rgba(16, 38, 68, 0.55), rgba(14, 22, 42, 0.82));
      border: 2px solid rgba(56, 189, 248, 0.55);
      box-shadow: inset 0 0 24px rgba(56, 189, 248, 0.14);
    }

    #screen-battle .field-label {
      font-size: 0.8rem;
      font-weight: 800;
      letter-spacing: 0.06em;
      padding: 4px 10px;
      border-radius: 6px;
      display: inline-block;
      margin-bottom: 10px;
    }

    #screen-battle .field-section:first-child .field-label {
      background: rgba(244, 63, 94, 0.24);
      color: #fda4af;
      border: 1px solid rgba(244, 63, 94, 0.5);
    }

    #screen-battle .field-section:last-child .field-label {
      background: rgba(56, 189, 248, 0.22);
      color: #7dd3fc;
      border: 1px solid rgba(56, 189, 248, 0.5);
    }

    #screen-battle .combatant-row {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(195px, 1fr));
      gap: 14px;
      align-items: stretch;
    }

    #screen-battle .combatant-card {
      position: relative;
      border-radius: 10px;
      padding: 10px 12px;
      cursor: pointer;
      transition: transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease;
    }

    #screen-battle .combatant-card.enemy-card {
      background: linear-gradient(160deg, rgba(44, 18, 34, 0.96), rgba(20, 14, 28, 0.98));
      border: 2px solid rgba(251, 113, 133, 0.52);
    }

    #screen-battle .combatant-card.enemy-card.is-targeted {
      border-color: #f43f5e;
      box-shadow: 0 0 0 2px rgba(244, 63, 94, 0.45), 0 6px 18px rgba(244, 63, 94, 0.3);
      transform: translateY(-2px);
    }

    #screen-battle .combatant-card.ally-card {
      background: linear-gradient(160deg, rgba(18, 36, 66, 0.96), rgba(12, 20, 38, 0.98));
      border: 2px solid rgba(96, 165, 250, 0.45);
    }

    #screen-battle .combatant-card.ally-card.is-selected {
      border-color: #38bdf8;
      box-shadow: 0 0 0 2px rgba(56, 189, 248, 0.5), 0 6px 18px rgba(56, 189, 248, 0.28);
      transform: translateY(-2px);
    }

    #screen-battle .combatant-card.is-dead {
      opacity: 0.42;
      filter: grayscale(0.85);
      cursor: default;
    }

    #screen-battle .combatant-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 6px;
      margin-bottom: 6px;
      padding-bottom: 5px;
      border-bottom: 1px solid rgba(148, 163, 184, 0.2);
    }

    #screen-battle .hp-bar-bg {
      width: 100%;
      height: 9px;
      background: rgba(15, 23, 42, 0.9);
      border-radius: 999px;
      overflow: hidden;
      border: 1px solid rgba(148, 163, 184, 0.28);
      margin-bottom: 5px;
    }

    #screen-battle .hp-bar-fill {
      height: 100%;
      transition: width 0.25s ease;
    }
    #screen-battle .hp-bar-fill.enemy-hp {
      background: linear-gradient(90deg, #e11d48, #fb7185);
    }
    #screen-battle .hp-bar-fill.ally-hp {
      background: linear-gradient(90deg, #0284c7, #34d399);
    }

    #screen-battle .combatant-hp-text {
      display: flex;
      justify-content: space-between;
      font-size: 0.78rem;
      margin-bottom: 6px;
      color: #e2e8f0;
    }

    #screen-battle .combatant-stats-row {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 4px;
      font-size: 0.7rem;
      text-align: center;
      background: rgba(15, 23, 42, 0.68);
      padding: 4px;
      border-radius: 6px;
      border: 1px solid rgba(148, 163, 184, 0.16);
    }

    #screen-battle .stat-neg {
      color: #fb7185;
      font-weight: 800;
    }

    #screen-battle .hand-arc-stage {
      position: relative;
      width: 100%;
      height: 335px;
      margin-top: 8px;
      display: flex;
      justify-content: center;
      align-items: flex-end;
      overflow: visible;
      background: radial-gradient(ellipse at 50% 105%, rgba(56, 189, 248, 0.14), transparent 70%);
      border-radius: 12px;
      border-bottom: 2px solid rgba(56, 189, 248, 0.28);
    }

    #screen-battle .hand-arc-fan {
      position: relative;
      width: 100%;
      height: 100%;
    }

    #screen-battle .hand-arc-slot {
      position: absolute;
      left: 50%;
      bottom: 12px;
      width: 178px;
      transform-origin: center 150%;
      transform: translateX(calc(-50% + var(--arc-x, 0px)))
                 translateY(var(--arc-y, 0px))
                 rotate(var(--arc-rot, 0deg));
      transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), filter 0.18s ease;
      user-select: none;
    }

    #screen-battle .hand-arc-fan.mode-mouse .hand-arc-slot:hover {
      transform: translateX(calc(-50% + var(--arc-x, 0px)))
                 translateY(-32px)
                 rotate(0deg)
                 scale(1.07);
      z-index: 95 !important;
      filter: drop-shadow(0 12px 20px rgba(0, 0, 0, 0.72));
    }

    #screen-battle .hand-arc-fan.mode-keyboard .hand-arc-slot.is-key-focused {
      transform: translateX(calc(-50% + var(--arc-x, 0px)))
                 translateY(-32px)
                 rotate(0deg)
                 scale(1.07);
      z-index: 95 !important;
      filter: drop-shadow(0 12px 20px rgba(56, 189, 248, 0.55));
    }

    #screen-battle .hand-arc-slot.is-selected-card .tcg-card {
      border-color: #facc15 !important;
      box-shadow: 0 0 0 2px rgba(250, 204, 21, 0.75), 0 8px 20px rgba(250, 204, 21, 0.3);
    }

    .hand-card-qty-bar {
      margin-top: 5px;
      padding: 5px 6px;
      background: rgba(15, 23, 42, 0.95);
      border: 1px solid rgba(148, 163, 184, 0.4);
      border-radius: 8px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
      box-shadow: 0 4px 10px rgba(0, 0, 0, 0.5);
    }

    .hand-card-check-label {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      font-size: 0.72rem;
      font-weight: 700;
      color: #f8fafc;
      cursor: pointer;
    }

    .hand-card-check-label input[type="checkbox"] {
      width: 15px;
      height: 15px;
      accent-color: #facc15;
      cursor: pointer;
      margin: 0;
    }

    .hand-qty-stepper {
      display: inline-flex;
      align-items: center;
      gap: 2px;
    }

    .hand-qty-btn {
      width: 22px;
      height: 22px;
      padding: 0;
      border-radius: 4px;
      border: 1px solid #475569;
      background: #1e293b;
      color: #f8fafc;
      font-weight: 800;
      font-size: 0.85rem;
      line-height: 1;
      cursor: pointer;
    }
    .hand-qty-btn:hover:not(:disabled) {
      background: #38bdf8;
      color: #0f172a;
    }
    .hand-qty-btn:disabled {
      opacity: 0.35;
      cursor: not-allowed;
    }

    .hand-qty-input {
      width: 34px;
      height: 22px;
      padding: 0 2px;
      text-align: center;
      border-radius: 4px;
      border: 1px solid #64748b;
      background: #020617;
      color: #facc15;
      font-weight: 800;
      font-size: 0.8rem;
    }
  `;
  document.head.appendChild(style);
}

function formatStatCell(val) {
  return val < 0 ? `<strong class="stat-neg">${val}</strong>` : `<strong>${val}</strong>`;
}

export function renderBattleScreen(callbacks = {}) {
  latestBattleCallbacks = { ...latestBattleCallbacks, ...callbacks };
  const { saveData, runState } = appState;
  const bs = runState?.battleState;
  if (!saveData || !bs) return;

  ensureBattleEnhancedStyles();
  syncGlobalHeaderStats();
  bindBattleStaticEvents();

  const selectedAlly =
    bs.allies.find(a => a.allyId === runState.selectedBattleAllyId && a.currentHp > 0) ||
    bs.allies.find(a => a.currentHp > 0) ||
    bs.allies[0];
  if (selectedAlly) {
    runState.selectedBattleAllyId = selectedAlly.allyId;
  }

  const activePlan = selectedAlly ? runState.plannedActions[selectedAlly.allyId] : null;
  const activeSkill = activePlan ? getSkillMaster(activePlan.skillId) : null;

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

  renderTurnOrderBar();
  renderBattleSidebar(selectedAlly, activePlan, activeSkill);

  const feedEl = document.getElementById("battle-action-feed");
  if (feedEl) {
    const lines = bs.lastTurnFeed || [];
    feedEl.innerHTML = lines.map(l => `<div class="feed-line">${l}</div>`).join("");
  }

  renderEnemyField(selectedAlly, activePlan, activeSkill);
  renderAllyField(selectedAlly);
  renderBattleHandArea(selectedAlly, activePlan);
  renderCardInspectorOverlay(selectedAlly, activePlan);
}

function setStackUseCountForAlly(stack, selectedAlly, desiredCount) {
  const { runState } = appState;
  const bs = runState?.battleState;
  if (!bs || !selectedAlly) return;

  const activePlan = runState.plannedActions[selectedAlly.allyId];
  if (!activePlan) return;
  if (!Array.isArray(activePlan.tempCardUids)) activePlan.tempCardUids = [];

  const reservedByOthers = new Set();
  for (const ally of bs.allies) {
    if (ally.allyId === selectedAlly.allyId) continue;
    const p = runState.plannedActions[ally.allyId];
    for (const uid of p?.tempCardUids || []) {
      reservedByOthers.add(uid);
    }
  }

  const stackUidSet = new Set(stack.items.map(it => it.uid));
  const otherStackUids = activePlan.tempCardUids.filter(uid => !stackUidSet.has(uid));
  const availableItems = stack.items.filter(it => !reservedByOthers.has(it.uid));

  const remainingSlots = Math.max(0, bs.consumeCardLimitPerAlly - otherStackUids.length);
  const maxAllowed = Math.min(availableItems.length, remainingSlots);
  const clamped = Math.max(0, Math.min(maxAllowed, Math.floor(Number(desiredCount) || 0)));

  const chosenUids = availableItems.slice(0, clamped).map(it => it.uid);
  activePlan.tempCardUids = [...otherStackUids, ...chosenUids];
}

function bindBattleStaticEvents() {
  if (battleEventsBound) return;
  battleEventsBound = true;

  document.getElementById("btn-suspend-battle")?.addEventListener("click", () => {
    saveSuspendedBattleRun();
    if (typeof latestBattleCallbacks.onSuspended === "function") {
      latestBattleCallbacks.onSuspended();
    }
  });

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

  document.getElementById("btn-toggle-party-list")?.addEventListener("click", () => {
    document.getElementById("battle-party-drawer")?.classList.toggle("hidden");
  });
  document.getElementById("btn-toggle-battle-log")?.addEventListener("click", () => {
    document.getElementById("battle-log-drawer")?.classList.toggle("hidden");
  });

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
      handInputMode = "keyboard";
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
      handInputMode = "keyboard";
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
      handInputMode = "keyboard";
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

  const detailEl = document.getElementById("battle-char-detail-panel");
  if (detailEl && selectedAlly) {
    const eff = computeAllyEffectiveStats(selectedAlly, activePlan?.tempCardUids || []);
    const isNegativeAtk = eff.physAtk < 0 || eff.specAtk < 0;

    let alertBoxesHtml = "";
    if (eff.flipTriggered) {
      alertBoxesHtml += `<div class="flip-alert-box is-flipped">⚡ 負乗算大幅強化中！ ${eff.flippedDetails
        .map(d => `${d.label} ×${d.mult}`)
        .join(" / ")}</div>`;
    }
    if (eff.mitigatedDetails.length > 0) {
      alertBoxesHtml += `<div class="flip-alert-box is-flipped" style="border-color:#38bdf8;">🛡️ 小数負乗算緩和中！ ${eff.mitigatedDetails
        .map(d => `${d.label} ×${d.mult}`)
        .join(" / ")}</div>`;
    }
    if (eff.activeNegDetails.length > 0) {
      alertBoxesHtml += `<div class="flip-alert-box is-pending">▼ 未ペア負乗算発動中: ${eff.activeNegDetails
        .map(d => `${d.label} (×${d.negFactor} → ${d.finalVal})`)
        .join(" / ")}</div>`;
    }
    if (isNegativeAtk) {
      alertBoxesHtml += `<div class="flip-alert-box is-pending" style="background:rgba(225,29,72,0.25); color:#fda4af;">⚠️ 攻撃力がマイナスのため、攻撃すると敵のHPを回復させてしまいます！</div>`;
    }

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
      ${alertBoxesHtml}
      <div class="detail-stats-mini">
        <span>最大HP: ${formatStatCell(eff.rawMaxHp)}</span>
        <span>物攻: ${formatStatCell(eff.physAtk)}</span>
        <span>特攻: ${formatStatCell(eff.specAtk)}</span>
        <span>物防: ${formatStatCell(eff.physDef)}</span>
        <span>特防: ${formatStatCell(eff.specDef)}</span>
        <span>速度: ${formatStatCell(eff.speed)}</span>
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
          <div class="combatant-hp-text">
            <span>HP: <strong>${Math.max(0, enemy.currentHp)}</strong> / ${enemy.maxHp}</span>
            <span style="color:#fbbf24;">${enemy.goldReward}G</span>
          </div>
          <div class="combatant-stats-row">
            <div>物攻<br><strong>${enemy.stats.physAtk}</strong></div>
            <div>特攻<br><strong>${enemy.stats.specAtk}</strong></div>
            <div>物防<br><strong>${enemy.stats.physDef}</strong></div>
            <div>特防<br><strong>${enemy.stats.specDef}</strong></div>
            <div>速度<br><strong>${enemy.stats.speed}</strong></div>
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
      const displayMaxHp = eff.maxHp;
      const hpPct = Math.max(0, Math.min(100, Math.round((ally.currentHp / displayMaxHp) * 100)));

      return `
        <div class="combatant-card ally-card ${isSelected ? "is-selected" : ""} ${isDead ? "is-dead" : ""}"
          data-ally-id="${ally.allyId}">
          <div class="combatant-header">
            <span>${getElementBadgeHtml(ally.element)} <strong>${ally.name}</strong> ${getRoleBadgeHtml(ally.role)}</span>
            ${
              eff.flipTriggered
                ? `<span class="flip-badge">⚡ 大幅強化中!</span>`
                : eff.physAtk < 0 || eff.specAtk < 0
                ? `<span class="pending-neg-badge" style="background:#be123c;color:#fff;">⚠️ 攻撃マイナス</span>`
                : eff.activeNegDetails.length > 0
                ? `<span class="pending-neg-badge">▼ 負乗算発動</span>`
                : isSelected
                ? `<span class="badge">操作中</span>`
                : ""
            }
          </div>
          <div class="hp-bar-bg"><div class="hp-bar-fill ally-hp" style="width:${hpPct}%;"></div></div>
          <div class="combatant-hp-text">
            <span>HP: ${Math.max(0, ally.currentHp)} / ${eff.rawMaxHp}</span>
            <span>予定技: <strong>${sk?.name || "-"}</strong></span>
          </div>
          <div class="combatant-stats-row">
            <div>物攻<br>${formatStatCell(eff.physAtk)}</div>
            <div>特攻<br>${formatStatCell(eff.specAtk)}</div>
            <div>物防<br>${formatStatCell(eff.physDef)}</div>
            <div>特防<br>${formatStatCell(eff.specDef)}</div>
            <div>速度<br>${formatStatCell(eff.speed)}</div>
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

function getAvailableBattleHandCards() {
  const { saveData, runState } = appState;
  const equippedSet = new Set(getAllEquippedCardUids());
  let freeBattleCards = (saveData?.ownedCards || []).filter(
    c => !equippedSet.has(c.uid) && (c.cardType || "battle") === "battle"
  );

  if (runState?.isEndless && Array.isArray(runState.endlessDeckCardUids)) {
    const allowedSet = new Set(runState.endlessDeckCardUids);
    freeBattleCards = freeBattleCards.filter(c => allowedSet.has(c.uid));
  }
  return freeBattleCards;
}

function getCurrentPagedHandStacks() {
  const freeCards = getAvailableBattleHandCards();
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
  if (countBadgeEl) {
    countBadgeEl.textContent = runState.isEndless
      ? `持ち込み戦闘札: ${paged.totalFreeCards} 枚`
      : `戦闘消費札: ${paged.totalFreeCards} 枚`;
  }
  if (pageIndEl) pageIndEl.textContent = `${paged.currentPage} / ${paged.totalPages} ページ`;
  if (prevBtn) prevBtn.disabled = paged.currentPage <= 1;
  if (nextBtn) nextBtn.disabled = paged.currentPage >= paged.totalPages;

  if (!fanEl) return;
  fanEl.innerHTML = "";
  fanEl.classList.remove("mode-mouse", "mode-keyboard");
  fanEl.classList.add(handInputMode === "keyboard" ? "mode-keyboard" : "mode-mouse");

  if (paged.slice.length === 0) {
    fanEl.innerHTML = `<p class="sub-text" style="text-align:center; padding-top:110px;">使用できる「戦闘消費カード」がありません。</p>`;
    return;
  }

  const ownerMap = new Map();
  for (const ally of bs.allies) {
    const p = runState.plannedActions[ally.allyId];
    for (const uid of p?.tempCardUids || []) {
      ownerMap.set(uid, ally);
    }
  }

  const total = paged.slice.length;
  const centerIdx = (total - 1) / 2;
  const angleStep = total <= 1 ? 0 : Math.min(5.6, 44 / (total - 1));
  const xStep = total <= 1 ? 0 : Math.min(115, 760 / (total - 1));
  const curveDrop = total <= 4 ? 4.2 : 2.1;

  if (handFilterState.focusedStackIdx >= total) {
    handFilterState.focusedStackIdx = Math.max(0, total - 1);
  }

  const totalUsedByAlly = (activePlan?.tempCardUids || []).length;

  paged.slice.forEach((stack, idx) => {
    const offset = idx - centerIdx;
    const rotDeg = (offset * angleStep).toFixed(2);
    const xPx = Math.round(offset * xStep);
    const yPx = Math.round(offset * offset * curveDrop);

    const myItems = stack.items.filter(
      it => selectedAlly && ownerMap.get(it.uid)?.allyId === selectedAlly.allyId
    );
    const otherItems = stack.items.filter(
      it => ownerMap.has(it.uid) && ownerMap.get(it.uid)?.allyId !== selectedAlly?.allyId
    );
    const freeCount = stack.items.length - otherItems.length;
    const myUseCount = myItems.length;
    const remainingSlots = Math.max(0, bs.consumeCardLimitPerAlly - (totalUsedByAlly - myUseCount));
    const maxSelectable = Math.min(freeCount, remainingSlots);

    const statusLabel =
      myUseCount > 0
        ? `使用中: ${myUseCount}枚`
        : otherItems.length > 0
        ? `他キャラ予約: ${otherItems.length}枚`
        : "";

    const isKeyFocused = handInputMode === "keyboard" && idx === handFilterState.focusedStackIdx;

    const slot = document.createElement("div");
    slot.className = `hand-arc-slot ${isKeyFocused ? "is-key-focused" : ""} ${
      myUseCount > 0 ? "is-selected-card" : ""
    }`;
    slot.style.setProperty("--arc-x", `${xPx}px`);
    slot.style.setProperty("--arc-y", `${yPx}px`);
    slot.style.setProperty("--arc-rot", `${rotDeg}deg`);
    slot.style.zIndex = String(isKeyFocused ? 60 : 10 + idx);

    slot.addEventListener("mousemove", () => {
      if (handInputMode !== "mouse" || handFilterState.focusedStackIdx !== idx) {
        handInputMode = "mouse";
        handFilterState.focusedStackIdx = idx;
        fanEl.classList.remove("mode-keyboard");
        fanEl.classList.add("mode-mouse");
        fanEl.querySelectorAll(".hand-arc-slot.is-key-focused").forEach(el => {
          el.classList.remove("is-key-focused");
        });
      }
    });

    const cardEl = createCardElement(stack.representative, {
      stackCount: stack.items.length,
      statusLabel
    });
    cardEl.style.cursor = "pointer";
    cardEl.title = "クリックでカード詳細拡大表示";
    cardEl.addEventListener("click", () => {
      inspectedStackKey = stack.key;
      renderBattleScreen();
    });
    slot.appendChild(cardEl);

    const ctrlBar = document.createElement("div");
    ctrlBar.className = "hand-card-qty-bar";
    ctrlBar.innerHTML = `
      <label class="hand-card-check-label" title="チェックで使用ON/OFF">
        <input type="checkbox" class="chk-use-card" ${myUseCount > 0 ? "checked" : ""} ${
          maxSelectable === 0 && myUseCount === 0 ? "disabled" : ""
        } />
        <span>使う</span>
      </label>
      <div class="hand-qty-stepper">
        <button type="button" class="hand-qty-btn btn-qty-minus" ${myUseCount <= 0 ? "disabled" : ""}>−</button>
        <input type="number" class="hand-qty-input" min="0" max="${maxSelectable}" value="${myUseCount}" />
        <button type="button" class="hand-qty-btn btn-qty-plus" ${myUseCount >= maxSelectable ? "disabled" : ""}>＋</button>
      </div>
    `;

    const chkEl = ctrlBar.querySelector(".chk-use-card");
    const numEl = ctrlBar.querySelector(".hand-qty-input");
    const minusBtn = ctrlBar.querySelector(".btn-qty-minus");
    const plusBtn = ctrlBar.querySelector(".btn-qty-plus");

    chkEl?.addEventListener("change", e => {
      e.stopPropagation();
      const targetVal = e.target.checked ? Math.max(1, Math.min(1, maxSelectable)) : 0;
      setStackUseCountForAlly(stack, selectedAlly, targetVal);
      renderBattleScreen();
    });

    numEl?.addEventListener("change", e => {
      e.stopPropagation();
      setStackUseCountForAlly(stack, selectedAlly, e.target.value);
      renderBattleScreen();
    });

    minusBtn?.addEventListener("click", e => {
      e.stopPropagation();
      setStackUseCountForAlly(stack, selectedAlly, myUseCount - 1);
      renderBattleScreen();
    });

    plusBtn?.addEventListener("click", e => {
      e.stopPropagation();
      setStackUseCountForAlly(stack, selectedAlly, myUseCount + 1);
      renderBattleScreen();
    });

    slot.appendChild(ctrlBar);
    fanEl.appendChild(slot);
  });
}

function renderCardInspectorOverlay(selectedAlly, activePlan) {
  const { runState } = appState;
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
  const otherItems = stack.items.filter(
    it => ownerMap.has(it.uid) && ownerMap.get(it.uid)?.allyId !== selectedAlly.allyId
  );
  const freeCount = stack.items.length - otherItems.length;
  const myUseCount = myItems.length;
  const totalUsedByAlly = (activePlan.tempCardUids || []).length;
  const remainingSlots = Math.max(0, bs.consumeCardLimitPerAlly - (totalUsedByAlly - myUseCount));
  const maxSelectable = Math.min(freeCount, remainingSlots);

  inspector.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
      <strong>戦闘消費カード詳細（対象: ${selectedAlly.name}）</strong>
      <button type="button" id="btn-close-inspector" class="btn btn-small btn-secondary">閉じる (Esc)</button>
    </div>
    <div id="inspector-card-preview" style="display:flex; justify-content:center; margin-bottom:12px;"></div>
    <div class="inspector-actions-box" style="display:flex; flex-direction:column; align-items:center; gap:8px;">
      <div class="sub-text">今ターン使用枚数（上限 ${bs.consumeCardLimitPerAlly} 枚まで）</div>
      <div style="display:flex; align-items:center; gap:10px;">
        <label style="display:inline-flex; align-items:center; gap:6px; cursor:pointer; font-weight:700;">
          <input type="checkbox" id="insp-chk-use" ${myUseCount > 0 ? "checked" : ""} ${
            maxSelectable === 0 && myUseCount === 0 ? "disabled" : ""
          } />
          <span>使用する</span>
        </label>
        <button type="button" id="insp-btn-minus" class="btn btn-small btn-danger" ${myUseCount <= 0 ? "disabled" : ""}>−</button>
        <input type="number" id="insp-num-input" min="0" max="${maxSelectable}" value="${myUseCount}"
          style="width:54px; text-align:center; padding:4px; border-radius:6px; border:1px solid #64748b; background:#0f172a; color:#facc15; font-weight:800;" />
        <button type="button" id="insp-btn-plus" class="btn btn-small btn-primary" ${myUseCount >= maxSelectable ? "disabled" : ""}>＋</button>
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

  inspector.querySelector("#insp-chk-use")?.addEventListener("change", e => {
    const val = e.target.checked ? Math.max(1, Math.min(1, maxSelectable)) : 0;
    setStackUseCountForAlly(stack, selectedAlly, val);
    renderBattleScreen();
  });

  inspector.querySelector("#insp-num-input")?.addEventListener("change", e => {
    setStackUseCountForAlly(stack, selectedAlly, e.target.value);
    renderBattleScreen();
  });

  inspector.querySelector("#insp-btn-minus")?.addEventListener("click", () => {
    setStackUseCountForAlly(stack, selectedAlly, myUseCount - 1);
    renderBattleScreen();
  });

  inspector.querySelector("#insp-btn-plus")?.addEventListener("click", () => {
    setStackUseCountForAlly(stack, selectedAlly, myUseCount + 1);
    renderBattleScreen();
  });
}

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
