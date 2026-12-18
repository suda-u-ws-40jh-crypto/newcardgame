// ==========================================
// js/ui/view_battle.js : バトル画面UI（技カード＆バフ付与先選択・同期再生・途中撤退）
// ==========================================

import {
  appState, EQUIP_SLOT_KEYS, EQUIP_SLOT_LABELS,
  saveSuspendedBattleRun, getAllEquippedCardUids, getAllyEquippedItem
} from "../core/state.js";

import { RARITIES, resolveCard, resolveEquipment, STAGES } from "../core/masters.js";
import { computeAllyEffectiveStats } from "../battle/calc_flip.js";
import {
  buildTurnOrderTimeline, executeBattleTurn, advanceToNextWave,
  getBuffUidsAssignedToAlly, isFinalStageWave
} from "../battle/battle_engine.js";

import {
  syncGlobalHeaderStats, getElementBadgeHtml, getRoleBadgeHtml,
  createCardElement, groupCardsIntoStacks, paginateItems, filterCardStacks
} from "./components.js";

import { ensureBattleEnhancedStyles, playSynchronizedBattleSequence } from "./battle_styles.js";
import { openWavePackSelectionModal, openEndlessCarryoverModal } from "./battle_modals.js";

const handFilterState = { cardType: "all", rarity: "all", element: "all", plusStat: "all", minusStat: "all", page: 1, focusedStackIdx: 0 };
let handInputMode = "mouse";
let inspectedStackKey = null;
let battleEventsBound = false;
let latestBattleCallbacks = {};

function formatStatCell(val) {
  return val < 0 ? `<strong class="stat-neg">${val}</strong>` : `<strong>${val}</strong>`;
}

function renderStatusChips(statuses = {}) {
  const chips = [];
  if (statuses.burn > 0) chips.push(`<span class="status-chip">🔥やけど${statuses.burn}T</span>`);
  if (statuses.poison > 0) chips.push(`<span class="status-chip">☠️猛毒${statuses.poison}T</span>`);
  if (statuses.armorBreak > 0) chips.push(`<span class="status-chip">🛡️防砕${statuses.armorBreak}T</span>`);
  if (statuses.delay > 0) chips.push(`<span class="status-chip">❄️遅延${statuses.delay}T</span>`);
  if (statuses.stun > 0) chips.push(`<span class="status-chip">💫気絶</span>`);
  if (statuses.shield > 0) chips.push(`<span class="status-chip">🔰護壁${statuses.shield}T</span>`);
  return chips.length > 0 ? `<div class="status-chips-row">${chips.join("")}</div>` : "";
}

function getTotalPlannedConsumeCount() {
  const { runState } = appState;
  if (!runState) return 0;
  let total = Object.keys(runState.plannedBuffTargets || {}).length;
  for (const p of Object.values(runState.plannedActions || {})) {
    if (p?.skillCardUid) total += 1;
  }
  return total;
}

function ensureBattleControlsUpdated() {
  const sel = document.getElementById("hand-filter-rarity");
  if (sel && sel.dataset.raritiesSynced !== "1") {
    sel.dataset.raritiesSynced = "1";
    sel.innerHTML = [`<option value="all">レア度: 全て</option>`, ...RARITIES.map(r => `<option value="${r}">${r}</option>`)].join("");
  }

  const suspendBtn = document.getElementById("btn-suspend-battle");
  if (suspendBtn && !document.getElementById("btn-retreat-endless")) {
    const rBtn = document.createElement("button");
    rBtn.id = "btn-retreat-endless";
    rBtn.type = "button";
    rBtn.className = "btn btn-small btn-danger";
    rBtn.textContent = "⏹ 途中撤退(持ち帰り選択)";
    rBtn.addEventListener("click", () => {
      if (!appState.runState?.isEndless) return;
      openEndlessCarryoverModal("エンドレス途中撤退", () => {
        if (typeof latestBattleCallbacks.onBattleDefeat === "function") latestBattleCallbacks.onBattleDefeat();
      });
    });
    suspendBtn.parentNode.insertBefore(rBtn, suspendBtn);
  }
  const retreatEl = document.getElementById("btn-retreat-endless");
  if (retreatEl) retreatEl.classList.toggle("hidden", !appState.runState?.isEndless);
}

export function renderBattleScreen(callbacks = {}) {
  latestBattleCallbacks = { ...latestBattleCallbacks, ...callbacks };
  const { saveData, runState } = appState;
  const bs = runState?.battleState;
  if (!saveData || !bs) return;

  ensureBattleEnhancedStyles();
  ensureBattleControlsUpdated();
  syncGlobalHeaderStats();
  bindBattleStaticEvents();

  const selectedAlly = bs.allies.find(a => a.allyId === runState.selectedBattleAllyId && a.currentHp > 0)
    || bs.allies.find(a => a.currentHp > 0) || bs.allies[0];
  if (selectedAlly) runState.selectedBattleAllyId = selectedAlly.allyId;

  const activePlan = selectedAlly ? runState.plannedActions[selectedAlly.allyId] : null;
  const stageNameEl = document.getElementById("battle-stage-name");
  const waveInfoEl = document.getElementById("battle-wave-info");
  const turnCountEl = document.getElementById("battle-turn-count");
  const consumeUsedEl = document.getElementById("battle-consume-used");
  const consumeMaxEl = document.getElementById("battle-consume-max");

  if (stageNameEl) stageNameEl.textContent = bs.stageName;
  if (waveInfoEl) waveInfoEl.textContent = `WAVE ${bs.majorWave}-${bs.minorWave}${runState.isEndless ? " (∞)" : ` / ${bs.majorWaves}-${bs.minorWavesPerMajor}`}`;
  if (turnCountEl) turnCountEl.textContent = `${bs.turn} / ${bs.maxTurns}`;
  if (consumeUsedEl) consumeUsedEl.textContent = String(getTotalPlannedConsumeCount());
  if (consumeMaxEl) consumeMaxEl.textContent = String(bs.consumeCardLimitTotal);

  renderTurnOrderBar();
  renderBattleSidebar(selectedAlly, activePlan);
  const feedEl = document.getElementById("battle-action-feed");
  if (feedEl) feedEl.innerHTML = (bs.lastTurnFeed || []).map(l => `<div class="feed-line">${l}</div>`).join("");

  renderEnemyField(activePlan);
  renderAllyField(selectedAlly);
  renderBattleHandArea(selectedAlly, activePlan);
  renderCardInspectorOverlay(selectedAlly, activePlan);
}

function bindBattleStaticEvents() {
  if (battleEventsBound) return;
  battleEventsBound = true;

  document.getElementById("btn-suspend-battle")?.addEventListener("click", () => {
    saveSuspendedBattleRun();
    if (typeof latestBattleCallbacks.onSuspended === "function") latestBattleCallbacks.onSuspended();
  });

  document.getElementById("btn-execute-turn")?.addEventListener("click", () => {
    const execBtn = document.getElementById("btn-execute-turn");
    if (execBtn) execBtn.disabled = true;

    const { outcome, actionSteps } = executeBattleTurn();
    // ここで renderBattleScreen を先に呼ばないことで、HP減少とエフェクトを完全同期させる
    playSynchronizedBattleSequence(actionSteps, () => {
      if (execBtn) execBtn.disabled = false;
      renderBattleScreen();

      if (outcome === "wave_victory") {
        const finalWave = isFinalStageWave();
        if (finalWave) {
          const st = STAGES.find(s => s.id === appState.runState.stageId);
          if (st && !(appState.saveData.clearedStageIds || []).includes(st.id)) {
            appState.saveData.clearedStageIds.push(st.id);
          }
        }
        openWavePackSelectionModal({
          isFinalWave: finalWave,
          onProceed: () => {
            if (finalWave) {
              if (typeof latestBattleCallbacks.onWaveCleared === "function") latestBattleCallbacks.onWaveCleared();
            } else {
              advanceToNextWave();
              renderBattleScreen();
            }
          }
        });
      } else if (outcome === "defeat" || outcome === "turn_limit_over") {
        if (outcome === "turn_limit_over") alert(`制限ターン（${appState.runState?.battleState?.maxTurns || 1}T）を超過しました！`);
        if (appState.runState?.isEndless) {
          openEndlessCarryoverModal("エンドレス終了：持ち帰りカード選択", () => {
            if (typeof latestBattleCallbacks.onBattleDefeat === "function") latestBattleCallbacks.onBattleDefeat();
          });
        } else {
          if (typeof latestBattleCallbacks.onBattleDefeat === "function") latestBattleCallbacks.onBattleDefeat();
        }
      }
    });
  });

  document.getElementById("btn-toggle-party-list")?.addEventListener("click", () => document.getElementById("battle-party-drawer")?.classList.toggle("hidden"));
  document.getElementById("btn-toggle-battle-log")?.addEventListener("click", () => document.getElementById("battle-log-drawer")?.classList.toggle("hidden"));

  ["rarity", "element", "plus", "minus"].forEach(k => {
    document.getElementById(`hand-filter-${k}`)?.addEventListener("change", e => {
      handFilterState[k === "plus" ? "plusStat" : k === "minus" ? "minusStat" : k] = e.target.value;
      handFilterState.page = 1;
      handFilterState.focusedStackIdx = 0;
      renderBattleScreen();
    });
  });

  document.getElementById("btn-reset-hand-filter")?.addEventListener("click", () => {
    Object.assign(handFilterState, { cardType: "all", rarity: "all", element: "all", plusStat: "all", minusStat: "all", page: 1, focusedStackIdx: 0 });
    ["hand-filter-rarity", "hand-filter-element", "hand-filter-plus", "hand-filter-minus"].forEach(id => {
      const sel = document.getElementById(id); if (sel) sel.value = "all";
    });
    renderBattleScreen();
  });

  document.getElementById("btn-hand-prev-page")?.addEventListener("click", () => { if (handFilterState.page > 1) { handFilterState.page -= 1; renderBattleScreen(); } });
  document.getElementById("btn-hand-next-page")?.addEventListener("click", () => { handFilterState.page += 1; renderBattleScreen(); });

  document.addEventListener("keydown", e => {
    if (!document.getElementById("screen-battle")?.classList.contains("active")) return;
    if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
    const paged = getCurrentPagedHandStacks();
    if (e.key === "Escape" && inspectedStackKey) { inspectedStackKey = null; renderBattleScreen(); return; }
    if (paged.slice.length === 0) return;
    if (e.key === "ArrowRight") {
      e.preventDefault(); handInputMode = "keyboard";
      if (handFilterState.focusedStackIdx < paged.slice.length - 1) handFilterState.focusedStackIdx += 1;
      else if (handFilterState.page < paged.totalPages) { handFilterState.page += 1; handFilterState.focusedStackIdx = 0; }
      renderBattleScreen();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault(); handInputMode = "keyboard";
      if (handFilterState.focusedStackIdx > 0) handFilterState.focusedStackIdx -= 1;
      else if (handFilterState.page > 1) { handFilterState.page -= 1; handFilterState.focusedStackIdx = Math.max(0, getCurrentPagedHandStacks().slice.length - 1); }
      renderBattleScreen();
    } else if (e.key === "Enter") {
      e.preventDefault(); handInputMode = "keyboard";
      const st = paged.slice[handFilterState.focusedStackIdx];
      if (st) { inspectedStackKey = inspectedStackKey === st.key ? null : st.key; renderBattleScreen(); }
    }
  });
}

function renderTurnOrderBar() {
  const barEl = document.getElementById("battle-turn-order-bar");
  if (!barEl) return;
  barEl.innerHTML = `<span class="timeline-label">⏱ 行動順:</span>` + buildTurnOrderTimeline().map((it, i) =>
    `<div class="timeline-node ${it.side === "ally" ? "node-ally" : "node-enemy"}"><span class="timeline-rank">${i + 1}</span>${getElementBadgeHtml(it.element)}<strong>${it.name.split("・")[0]}</strong><span class="timeline-spd">SPD:${it.speed}</span></div>`
  ).join('<span class="timeline-arrow">▶</span>');
}

function renderBattleSidebar(selectedAlly, activePlan) {
  const { saveData, runState } = appState;
  const bs = runState.battleState;

  const drawer = document.getElementById("battle-party-drawer");
  if (drawer) {
    drawer.innerHTML = bs.allies.map(ally => {
      const skCard = runState.plannedActions[ally.allyId]?.skillCardUid
        ? resolveCard(saveData.ownedCards.find(c => c.uid === runState.plannedActions[ally.allyId].skillCardUid))
        : null;
      const buffCnt = getBuffUidsAssignedToAlly(ally.allyId).length;
      return `<button type="button" class="sidebar-ally-btn ${selectedAlly?.allyId === ally.allyId ? "active" : ""} ${ally.currentHp <= 0 ? "dead" : ""}" data-ally-id="${ally.allyId}" ${ally.currentHp <= 0 ? "disabled" : ""}>
        <div>${getElementBadgeHtml(ally.element)} <strong>${ally.name}</strong></div>
        <div class="sub-text">HP:${ally.currentHp}/${ally.maxHp} ｜ 技:${skCard ? skCard.name : "基本/防御"} ｜ バフ:${buffCnt}</div>
      </button>`;
    }).join("");
    drawer.querySelectorAll(".sidebar-ally-btn").forEach(b => b.addEventListener("click", () => { runState.selectedBattleAllyId = b.dataset.allyId; renderBattleScreen(); }));
  }

  const detail = document.getElementById("battle-char-detail-panel");
  if (detail && selectedAlly && activePlan) {
    const eff = computeAllyEffectiveStats(selectedAlly, getBuffUidsAssignedToAlly(selectedAlly.allyId));
    const skCard = activePlan.skillCardUid ? resolveCard(saveData.ownedCards.find(c => c.uid === activePlan.skillCardUid)) : null;

    detail.innerHTML = `
      <h4>${getElementBadgeHtml(selectedAlly.element)} ${selectedAlly.name} ${getRoleBadgeHtml(selectedAlly.role)}</h4>
      ${eff.flipTriggered ? `<div class="flip-alert-box is-flipped">⚡ 負乗算強化中！${eff.flippedDetails.map(d => `${d.label}×${d.mult}`).join("/")}</div>` : ""}
      <div class="detail-stats-mini">
        <span>HP: ${formatStatCell(eff.rawMaxHp)}</span><span>物攻: ${formatStatCell(eff.physAtk)}</span>
        <span>特攻: ${formatStatCell(eff.specAtk)}</span><span>物防: ${formatStatCell(eff.physDef)}</span>
        <span>特防: ${formatStatCell(eff.specDef)}</span><span>速度: ${formatStatCell(eff.speed)}</span>
      </div>
      <div class="sidebar-sub-section">
        <div class="sidebar-label">🎯 今ターンの行動（技カード未選択時）</div>
        <div style="display:flex; gap:6px; margin-bottom:6px;">
          <button type="button" id="btn-act-basic" class="btn btn-small ${!skCard && activePlan.fallbackAction !== "guard" ? "btn-primary" : "btn-secondary"}">基本攻撃</button>
          <button type="button" id="btn-act-guard" class="btn btn-small ${!skCard && activePlan.fallbackAction === "guard" ? "btn-primary" : "btn-secondary"}">🛡️ 防御</button>
          ${skCard ? `<button type="button" id="btn-act-clear-skill" class="btn btn-small btn-danger">技カード解除</button>` : ""}
        </div>
        ${skCard ? `<div class="sub-text" style="color:#fde047;">発動技カード: <strong>${skCard.name}</strong> (${skCard.plusText})</div>` : ""}
      </div>
      <div class="sidebar-sub-section">
        <div class="sidebar-label">🛡️ 装備</div>
        ${EQUIP_SLOT_KEYS.map(sk => { const eq = resolveEquipment(getAllyEquippedItem(selectedAlly.allyId, sk)); return `<div class="sidebar-gear-row">${EQUIP_SLOT_LABELS[sk]}: ${eq ? eq.name : "なし"}</div>`; }).join("")}
      </div>
    `;
    detail.querySelector("#btn-act-basic")?.addEventListener("click", () => { activePlan.skillCardUid = null; activePlan.fallbackAction = "basic"; renderBattleScreen(); });
    detail.querySelector("#btn-act-guard")?.addEventListener("click", () => { activePlan.skillCardUid = null; activePlan.fallbackAction = "guard"; renderBattleScreen(); });
    detail.querySelector("#btn-act-clear-skill")?.addEventListener("click", () => { activePlan.skillCardUid = null; renderBattleScreen(); });
  }

  const logEl = document.getElementById("battle-log");
  if (logEl) logEl.innerHTML = (bs.logs || []).slice().reverse().map(l => `<div class="log-item ${l.type || ""}">${l.text}</div>`).join("");
}

function renderEnemyField(activePlan) {
  const { runState, saveData } = appState;
  const bs = runState.battleState;
  const el = document.getElementById("enemy-field");
  if (!el) return;

  const alive = bs.enemies.filter(e => e.currentHp > 0);
  if (activePlan && (!activePlan.targetEnemyUid || !alive.some(e => e.uid === activePlan.targetEnemyUid))) {
    activePlan.targetEnemyUid = alive[0]?.uid || null;
  }
  const skCard = activePlan?.skillCardUid ? resolveCard(saveData.ownedCards.find(c => c.uid === activePlan.skillCardUid)) : null;

  el.innerHTML = bs.enemies.map(e => {
    const isDead = e.currentHp <= 0;
    const targeted = !isDead && (skCard?.targetType === "all_enemies" || activePlan?.targetEnemyUid === e.uid);
    const pct = Math.max(0, Math.min(100, Math.round((e.currentHp / e.maxHp) * 100)));
    return `
      <div class="combatant-card enemy-card ${e.isBoss ? "is-boss" : ""} ${targeted ? "is-targeted" : ""} ${isDead ? "is-dead" : ""}" data-unit-uid="${e.uid}">
        <div class="combatant-header">
          <span>${e.isBoss ? `<span class="boss-crown-banner">👑 BOSS</span> ` : ""}${getElementBadgeHtml(e.element)} <strong style="${e.isBoss ? "font-size:1.12rem; color:#fde047;" : ""}">${e.name}</strong></span>
          ${targeted ? `<span class="target-badge">🎯 TARGET</span>` : ""}
        </div>
        <div class="hp-bar-bg"><div class="hp-bar-fill enemy-hp" style="width:${pct}%;"></div></div>
        <div class="combatant-hp-text"><span>HP: <strong class="hp-current-num">${Math.max(0, e.currentHp)}</strong> / ${e.maxHp}</span><span style="color:#fbbf24;">${e.goldReward}G</span></div>
        <div class="combatant-stats-row">
          <div>物攻<br><strong>${e.stats.physAtk}</strong></div><div>特攻<br><strong>${e.stats.specAtk}</strong></div>
          <div>物防<br><strong>${e.stats.physDef}</strong></div><div>特防<br><strong>${e.stats.specDef}</strong></div>
          <div>速度<br><strong>${e.stats.speed}</strong></div>
        </div>
        ${renderStatusChips(e.statuses)}
      </div>
    `;
  }).join("");

  el.querySelectorAll(".enemy-card").forEach(card => card.addEventListener("click", () => {
    const e = bs.enemies.find(item => item.uid === card.dataset.unitUid);
    if (e && e.currentHp > 0 && activePlan) { activePlan.targetEnemyUid = e.uid; renderBattleScreen(); }
  }));
}

function renderAllyField(selectedAlly) {
  const { runState, saveData } = appState;
  const bs = runState.battleState;
  const el = document.getElementById("ally-field");
  if (!el) return;

  el.innerHTML = bs.allies.map(ally => {
    const isDead = ally.currentHp <= 0;
    const plan = runState.plannedActions[ally.allyId] || {};
    const eff = computeAllyEffectiveStats(ally, getBuffUidsAssignedToAlly(ally.allyId));
    const skCard = plan.skillCardUid ? resolveCard(saveData.ownedCards.find(c => c.uid === plan.skillCardUid)) : null;
    const pct = Math.max(0, Math.min(100, Math.round((ally.currentHp / eff.maxHp) * 100)));
    return `
      <div class="combatant-card ally-card ${selectedAlly?.allyId === ally.allyId ? "is-selected" : ""} ${isDead ? "is-dead" : ""}" data-ally-id="${ally.allyId}">
        <div class="combatant-header">
          <span>${getElementBadgeHtml(ally.element)} <strong>${ally.name}</strong> ${getRoleBadgeHtml(ally.role)}</span>
          ${eff.flipTriggered ? `<span class="flip-badge">⚡強化!</span>` : selectedAlly?.allyId === ally.allyId ? `<span class="badge">操作中</span>` : ""}
        </div>
        <div class="hp-bar-bg"><div class="hp-bar-fill ally-hp" style="width:${pct}%;"></div></div>
        <div class="combatant-hp-text"><span>HP: <strong class="hp-current-num">${Math.max(0, ally.currentHp)}</strong> / ${eff.rawMaxHp}</span><span>${skCard ? skCard.name : plan.fallbackAction === "guard" ? "防御" : "基本攻撃"}</span></div>
        <div class="combatant-stats-row">
          <div>物攻<br>${formatStatCell(eff.physAtk)}</div><div>特攻<br>${formatStatCell(eff.specAtk)}</div>
          <div>物防<br>${formatStatCell(eff.physDef)}</div><div>特防<br>${formatStatCell(eff.specDef)}</div>
          <div>速度<br>${formatStatCell(eff.speed)}</div>
        </div>
        ${renderStatusChips(ally.statuses)}
      </div>
    `;
  }).join("");

  el.querySelectorAll(".ally-card").forEach(card => card.addEventListener("click", () => {
    const id = card.dataset.allyId;
    const a = bs.allies.find(item => item.allyId === id);
    if (!a || a.currentHp <= 0) return;
    if (selectedAlly && runState.plannedActions[selectedAlly.allyId]?.skillCardUid) {
      const sk = resolveCard(saveData.ownedCards.find(c => c.uid === runState.plannedActions[selectedAlly.allyId].skillCardUid));
      if (sk?.targetType === "ally") runState.plannedActions[selectedAlly.allyId].targetAllyId = id;
    }
    runState.selectedBattleAllyId = id;
    renderBattleScreen();
  }));
}

function getAvailableBattleHandCards() {
  const { saveData, runState } = appState;
  const equippedSet = new Set(getAllEquippedCardUids());
  let list = (saveData?.ownedCards || []).filter(c =>
    !equippedSet.has(c.uid) && ["battle", "skill_attack", "skill_heal"].includes(c.cardType)
  );
  if (runState?.isEndless && Array.isArray(runState.endlessDeckCardUids)) {
    const allow = new Set(runState.endlessDeckCardUids);
    list = list.filter(c => allow.has(c.uid));
  }
  return list;
}

function getCurrentPagedHandStacks() {
  const free = getAvailableBattleHandCards();
  const filtered = filterCardStacks(groupCardsIntoStacks(free), handFilterState);
  const paged = paginateItems(filtered, handFilterState.page, 10);
  handFilterState.page = paged.currentPage;
  return { ...paged, totalFreeCards: free.length };
}

function setBuffStackCount(stack, targetAllyId, desiredCount) {
  const { runState } = appState;
  const map = runState.plannedBuffTargets || (runState.plannedBuffTargets = {});
  const stackUids = new Set(stack.items.map(it => it.uid));
  for (const uid of stackUids) delete map[uid];

  const remaining = Math.max(0, runState.battleState.consumeCardLimitTotal - getTotalPlannedConsumeCount());
  const clamped = Math.max(0, Math.min(stack.items.length, remaining, Math.floor(Number(desiredCount) || 0)));
  for (let i = 0; i < clamped; i++) map[stack.items[i].uid] = targetAllyId;
}

function renderBattleHandArea(selectedAlly, activePlan) {
  const { runState } = appState;
  const bs = runState.battleState;
  const fanEl = document.getElementById("battle-hand-cards");
  const paged = getCurrentPagedHandStacks();

  const tgtEl = document.getElementById("hand-target-ally-name");
  if (tgtEl) tgtEl.textContent = selectedAlly ? selectedAlly.name : "未選択";
  const badgeEl = document.getElementById("hand-count-badge");
  if (badgeEl) badgeEl.textContent = `使用可能札: ${paged.totalFreeCards}枚`;
  const pageEl = document.getElementById("hand-page-indicator");
  if (pageEl) pageEl.textContent = `${paged.currentPage} / ${paged.totalPages} ページ`;
  if (!fanEl) return;

  fanEl.innerHTML = "";
  fanEl.classList.remove("mode-mouse", "mode-keyboard");
  fanEl.classList.add(handInputMode === "keyboard" ? "mode-keyboard" : "mode-mouse");

  if (paged.slice.length === 0) {
    fanEl.innerHTML = `<p class="sub-text" style="text-align:center; padding-top:110px;">使用できるバフ/技カードがありません。</p>`;
    return;
  }

  const total = paged.slice.length;
  const centerIdx = (total - 1) / 2;
  const angleStep = total <= 1 ? 0 : Math.min(5.2, 40 / (total - 1));
  const xStep = total <= 1 ? 0 : Math.min(118, 780 / (total - 1));
  const aliveAllies = bs.allies.filter(a => a.currentHp > 0);
  const buffMap = runState.plannedBuffTargets || {};

  paged.slice.forEach((stack, idx) => {
    const rc = stack.representative;
    const isBuff = rc.cardType === "battle";
    const offset = idx - centerIdx;
    const slot = document.createElement("div");

    let myCount = 0;
    let activeTargetId = selectedAlly?.allyId || aliveAllies[0]?.allyId;
    let isAssignedSkill = false;

    if (isBuff) {
      const assigned = stack.items.filter(it => buffMap[it.uid]);
      myCount = assigned.length;
      if (assigned[0]) activeTargetId = buffMap[assigned[0].uid];
    } else {
      isAssignedSkill = stack.items.some(it => activePlan?.skillCardUid === it.uid);
    }

    slot.className = `hand-arc-slot ${handInputMode === "keyboard" && idx === handFilterState.focusedStackIdx ? "is-key-focused" : ""} ${(myCount > 0 || isAssignedSkill) ? "is-selected-card" : ""}`;
    slot.style.setProperty("--arc-x", `${Math.round(offset * xStep)}px`);
    slot.style.setProperty("--arc-y", `${Math.round(offset * offset * (total <= 4 ? 4 : 2))}px`);
    slot.style.setProperty("--arc-rot", `${(offset * angleStep).toFixed(2)}deg`);
    slot.style.zIndex = String(10 + idx);

    slot.addEventListener("mousemove", () => {
      if (handInputMode !== "mouse") {
        handInputMode = "mouse";
        fanEl.classList.remove("mode-keyboard");
        fanEl.classList.add("mode-mouse");
        fanEl.querySelectorAll(".is-key-focused").forEach(x => x.classList.remove("is-key-focused"));
      }
    });

    const cardEl = createCardElement(rc, {
      stackCount: stack.items.length,
      statusLabel: isAssignedSkill ? "使用技セット✓" : myCount > 0 ? `付与:${myCount}枚` : ""
    });
    cardEl.style.cursor = "pointer";
    cardEl.addEventListener("click", () => { inspectedStackKey = stack.key; renderBattleScreen(); });
    slot.appendChild(cardEl);

    const ctrlBar = document.createElement("div");
    ctrlBar.className = "hand-card-qty-bar";

    if (isBuff) {
      const allyOpts = aliveAllies.map(a => `<option value="${a.allyId}" ${a.allyId === activeTargetId ? "selected" : ""}>先:${a.name.split("・")[0]}</option>`).join("");
      const maxAllow = Math.min(stack.items.length, myCount + Math.max(0, bs.consumeCardLimitTotal - getTotalPlannedConsumeCount()));
      ctrlBar.innerHTML = `
        <div class="hand-card-bar-top">
          <label class="hand-card-check-label"><input type="checkbox" class="chk-use-card" ${myCount > 0 ? "checked" : ""} /><span>使う</span></label>
          <div class="hand-qty-stepper">
            <button type="button" class="hand-qty-btn btn-qty-minus" ${myCount <= 0 ? "disabled" : ""}>−</button>
            <input type="number" class="hand-qty-input" min="0" max="${maxAllow}" value="${myCount}" />
            <button type="button" class="hand-qty-btn btn-qty-plus" ${myCount >= maxAllow ? "disabled" : ""}>＋</button>
          </div>
        </div>
        <select class="hand-target-select">${allyOpts}</select>
      `;
      ctrlBar.querySelector(".chk-use-card").addEventListener("change", e => { setBuffStackCount(stack, activeTargetId, e.target.checked ? Math.max(1, myCount || 1) : 0); renderBattleScreen(); });
      ctrlBar.querySelector(".btn-qty-minus").addEventListener("click", () => { setBuffStackCount(stack, activeTargetId, myCount - 1); renderBattleScreen(); });
      ctrlBar.querySelector(".btn-qty-plus").addEventListener("click", () => { setBuffStackCount(stack, activeTargetId, myCount + 1); renderBattleScreen(); });
      ctrlBar.querySelector(".hand-qty-input").addEventListener("change", e => { setBuffStackCount(stack, activeTargetId, e.target.value); renderBattleScreen(); });
      ctrlBar.querySelector(".hand-target-select").addEventListener("change", e => {
        const nextTarget = e.target.value;
        if (myCount > 0) setBuffStackCount(stack, nextTarget, myCount);
        else setBuffStackCount(stack, nextTarget, 1);
        renderBattleScreen();
      });
    } else {
      ctrlBar.innerHTML = `
        <label class="hand-card-check-label" style="justify-content:center; padding:2px 0;">
          <input type="checkbox" class="chk-use-skill" ${isAssignedSkill ? "checked" : ""} />
          <span>${isAssignedSkill ? `${selectedAlly?.name.split("・")[0]}の技に使用中` : `${selectedAlly?.name.split("・")[0]}に使う`}</span>
        </label>
      `;
      ctrlBar.querySelector(".chk-use-skill").addEventListener("change", e => {
        if (!activePlan) return;
        activePlan.skillCardUid = e.target.checked ? stack.items[0].uid : null;
        renderBattleScreen();
      });
    }

    slot.appendChild(ctrlBar);
    fanEl.appendChild(slot);
  });
}

function renderCardInspectorOverlay(selectedAlly, activePlan) {
  const overlay = document.getElementById("battle-card-overlay");
  const inspector = document.getElementById("battle-card-inspector");
  if (!overlay || !inspector) return;
  if (!inspectedStackKey || !selectedAlly) { overlay.classList.add("hidden"); inspector.innerHTML = ""; return; }
  const stack = getCurrentPagedHandStacks().slice.find(st => st.key === inspectedStackKey);
  if (!stack) { inspectedStackKey = null; overlay.classList.add("hidden"); return; }

  overlay.classList.remove("hidden");
  inspector.innerHTML = `
    <div style="display:flex; justify-content:space-between; margin-bottom:10px;">
      <strong>カード詳細</strong>
      <button type="button" id="btn-close-insp" class="btn btn-small btn-secondary">閉じる</button>
    </div>
    <div id="insp-preview" style="display:flex; justify-content:center;"></div>
  `;
  inspector.querySelector("#insp-preview").appendChild(createCardElement(stack.representative, { stackCount: stack.items.length }));
  inspector.querySelector("#btn-close-insp").addEventListener("click", () => { inspectedStackKey = null; renderBattleScreen(); });
}