// ==========================================
// js/ui/view_battle.js : 毎ターン各キャラ別手札配布(攻撃5枚に1枚・キャラ別配布希望設定・得意分野表示)・1クリック使用/解除・技各キャラ1枚・勝利進行保証
// ==========================================

import {
  appState, EQUIP_SLOT_KEYS, EQUIP_SLOT_LABELS, persistSaveData,
  saveSuspendedBattleRun, getAllEquippedCardUids, getAllyEquippedItem,
  getCurrentTurnHandDrawCount
} from "../core/state.js";

import {
  RARITIES, resolveCard, resolveEquipment, formatWeaponStats,
  STAGES, formatCompactNumber, STAT_LABELS
} from "../core/masters.js";
import { computeAllyEffectiveStats } from "../battle/calc_flip.js";
import {
  buildTurnOrderTimeline, executeBattleTurn, advanceToNextWave,
  getBuffUidsAssignedToAlly, isFinalStageWave, dealTurnHandsForAllies,
  ensureBattleVictoryIfEnemiesCleared, getAllySpecialtyLabel,
  DEAL_PREFERENCE_OPTIONS, getAllyDealPreference, setAllyDealPreference,
  getAllyDealPreferenceLabel
} from "../battle/battle_engine.js";

import {
  syncGlobalHeaderStats, getElementBadgeHtml, getRoleBadgeHtml,
  createCardElement, groupCardsIntoStacks, paginateItems, filterCardStacks,
  getSkillCardMeta, getMinusEffectKind
} from "./components.js";

import { playSynchronizedBattleSequence } from "./battle_styles.js";
import { openWavePackSelectionModal, openEndlessCarryoverModal } from "./battle_modals.js";

const handFilterState = {
  keyword: "",
  cardType: "all",
  rarity: "all",
  element: "all",
  plusStat: "all",
  minusStat: "all",
  minusType: "all",
  skillCategory: "all",
  targetType: "all",
  fusionFilter: "all",
  sortBy: "default",
  page: 1,
  focusedStackIdx: 0
};

let handInputMode = "mouse";
let inspectedStackKey = null;
let battleEventsBound = false;
let isAnimatingTurn = false;
let lastBattleStateRef = null;
let latestBattleCallbacks = {};

function isUnitAlive(unit) {
  if (!unit) return false;
  const hp = Number(unit.currentHp);
  return Number.isFinite(hp) && hp > 0;
}

function getSafeCurrentHp(unit) {
  return isUnitAlive(unit) ? Math.round(Number(unit.currentHp)) : 0;
}

function getSafeMaxHp(unit, fallback = 1) {
  const m = Number(unit?.maxHp);
  return Number.isFinite(m) && m > 0 ? Math.max(1, Math.round(m)) : Math.max(1, fallback);
}

function shortAllyName(name) {
  return String(name || "").split("・")[0];
}

function buildDealPrefOptionsHtml(selectedVal) {
  return DEAL_PREFERENCE_OPTIONS.map(opt =>
    `<option value="${opt.value}" ${opt.value === selectedVal ? "selected" : ""}>${opt.label}</option>`
  ).join("");
}

function formatStatCellWithDelta(val, delta = 0) {
  const safeVal = Number.isFinite(Number(val)) ? Number(val) : 0;
  const safeDelta = Number.isFinite(Number(delta)) ? Number(delta) : 0;
  const txt = formatCompactNumber(safeVal);
  const valHtml = safeVal < 0 ? `<strong class="stat-neg">${txt}</strong>` : `<strong>${txt}</strong>`;
  if (!safeDelta) return valHtml;
  const sign = safeDelta > 0 ? "+" : "";
  const color = safeDelta > 0 ? "#4ade80" : "#fb7185";
  return `${valHtml}<div style="font-size:0.62rem; color:${color}; line-height:1.1; font-weight:700;">(${sign}${formatCompactNumber(safeDelta)})</div>`;
}

// バフ消費上限カウント（技カードは各キャラ1枚の別枠）
function getTotalPlannedBuffCount() {
  const { runState } = appState;
  if (!runState) return 0;
  return Object.keys(runState.plannedBuffTargets || {}).length;
}

function countPlannedSkillAllies(bs, runState) {
  if (!bs || !runState) return 0;
  return (bs.allies || []).filter(a => isUnitAlive(a) && Boolean(runState.plannedActions?.[a.allyId]?.skillCardUid)).length;
}

function getSkillUidsAssignedToOtherAllies(currentAllyId) {
  const { runState } = appState;
  const set = new Set();
  for (const [id, p] of Object.entries(runState?.plannedActions || {})) {
    if (id !== currentAllyId && p?.skillCardUid) set.add(p.skillCardUid);
  }
  return set;
}

function getAvailableBattleHandCards(allyId) {
  const { saveData, runState } = appState;
  const bs = runState?.battleState;
  if (!saveData || !bs || !allyId) return [];

  const handUids = Array.isArray(bs.allyHandCardUids?.[allyId]) ? bs.allyHandCardUids[allyId] : [];
  if (handUids.length === 0) return [];

  const equippedSet = new Set(getAllEquippedCardUids());
  const endlessAllow = runState?.isEndless && Array.isArray(runState.endlessDeckCardUids)
    ? new Set([
        ...runState.endlessDeckCardUids,
        ...(runState.runObtainedCards || []).map(c => c.uid)
      ])
    : null;

  const cardByUid = new Map((saveData.ownedCards || []).map(c => [c.uid, c]));
  const result = [];
  for (const uid of handUids) {
    if (equippedSet.has(uid)) continue;
    if (endlessAllow && !endlessAllow.has(uid)) continue;
    const c = cardByUid.get(uid);
    if (c && ["battle", "skill_attack", "skill_heal"].includes(c.cardType)) {
      result.push(c);
    }
  }
  return result;
}

function getCurrentPagedHandStacks(allyId = null) {
  const targetId = allyId || appState.runState?.selectedBattleAllyId;
  const free = getAvailableBattleHandCards(targetId);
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

  const remaining = Math.max(0, runState.battleState.consumeCardLimitTotal - getTotalPlannedBuffCount());
  const clamped = Math.max(0, Math.min(stack.items.length, remaining, Math.floor(Number(desiredCount) || 0)));
  for (let i = 0; i < clamped; i++) map[stack.items[i].uid] = targetAllyId;
}

function toggleBuffStack(stack, defaultTargetAllyId) {
  const { runState } = appState;
  const map = runState.plannedBuffTargets || (runState.plannedBuffTargets = {});
  const assigned = stack.items.filter(it => map[it.uid]);

  if (assigned.length > 0) {
    // 選択済みのカードを再クリック → 使用キャンセル
    for (const it of stack.items) delete map[it.uid];
    return { ok: true, action: "canceled" };
  }

  const remaining = Math.max(0, runState.battleState.consumeCardLimitTotal - getTotalPlannedBuffCount());
  if (remaining <= 0) {
    return { ok: false, reason: "limit_reached" };
  }
  map[stack.items[0].uid] = defaultTargetAllyId;
  return { ok: true, action: "used" };
}

// 技カードはキャラごとに別枠で1枚までセット可能
function assignSkillStackToAlly(stack, allyId) {
  const { runState } = appState;
  const plan = runState.plannedActions[allyId];
  if (!plan) return { ok: false, reason: "no_ally" };
  const otherAssigned = getSkillUidsAssignedToOtherAllies(allyId);
  const freeItem = stack.items.find(it => !otherAssigned.has(it.uid));
  if (!freeItem) return { ok: false, reason: "no_free_item" };
  plan.skillCardUid = freeItem.uid;
  return { ok: true };
}

function toggleSkillStack(stack, allyId) {
  const { runState } = appState;
  const plan = runState.plannedActions[allyId];
  if (!plan) return { ok: false, reason: "no_ally" };
  const isAssignedHere = stack.items.some(it => plan.skillCardUid === it.uid);
  if (isAssignedHere) {
    plan.skillCardUid = null;
    return { ok: true, action: "canceled" };
  }
  const res = assignSkillStackToAlly(stack, allyId);
  return res.ok ? { ok: true, action: "used" } : res;
}

function clearSkillStackFromAllies(stack) {
  const { runState } = appState;
  const uids = new Set(stack.items.map(it => it.uid));
  for (const p of Object.values(runState.plannedActions || {})) {
    if (p?.skillCardUid && uids.has(p.skillCardUid)) p.skillCardUid = null;
  }
}

function proceedAfterWaveVictory() {
  const { saveData, runState } = appState;
  const bs = runState?.battleState;
  if (!saveData || !runState || !bs) return;

  const finalWave = isFinalStageWave();
  if (finalWave) {
    const st = STAGES.find(s => s.id === runState.stageId);
    if (st) {
      if (!Array.isArray(saveData.clearedStageIds)) saveData.clearedStageIds = [];
      if (!saveData.clearedStageIds.includes(st.id)) {
        saveData.clearedStageIds.push(st.id);
        persistSaveData();
      }
    }
  }

  try {
    openWavePackSelectionModal({
      isFinalWave: finalWave,
      onProceed: () => {
        if (finalWave) {
          latestBattleCallbacks.onWaveCleared?.();
        } else {
          advanceToNextWave();
          renderBattleScreen();
        }
      }
    });
  } catch (err) {
    console.error("openWavePackSelectionModal failed:", err);
    if (finalWave) {
      latestBattleCallbacks.onWaveCleared?.();
    } else {
      advanceToNextWave();
      renderBattleScreen();
    }
  }
}

function ensureBattleOverlayElements() {
  let overlay = document.getElementById("battle-card-overlay");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "battle-card-overlay";
    overlay.className = "battle-card-overlay hidden";
    overlay.innerHTML = `<div id="battle-card-inspector" class="card-inspector-popup"></div>`;
    document.body.appendChild(overlay);
  }
  if (overlay.dataset.overlayBound !== "1") {
    overlay.dataset.overlayBound = "1";
    overlay.addEventListener("click", e => {
      if (e.target.id === "battle-card-overlay") {
        inspectedStackKey = null;
        renderBattleScreen();
      }
    });
  }
  return overlay;
}

function bindBattleKeyboardOnce() {
  if (battleEventsBound) return;
  battleEventsBound = true;

  document.addEventListener("keydown", e => {
    if (!document.getElementById("screen-battle")?.classList.contains("active")) return;
    if (isAnimatingTurn || appState.runState?.battleState?.status !== "ongoing") return;
    if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
    const modal = document.getElementById("modal-overlay");
    if (modal && !modal.classList.contains("hidden")) return;

    const paged = getCurrentPagedHandStacks();
    if (e.key === "Escape" && inspectedStackKey) {
      inspectedStackKey = null;
      renderBattleScreen();
      return;
    }
    if (paged.slice.length === 0) return;

    if (e.key === "ArrowRight") {
      e.preventDefault();
      handInputMode = "keyboard";
      if (handFilterState.focusedStackIdx < paged.slice.length - 1) handFilterState.focusedStackIdx += 1;
      else if (handFilterState.page < paged.totalPages) { handFilterState.page += 1; handFilterState.focusedStackIdx = 0; }
      renderBattleScreen();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      handInputMode = "keyboard";
      if (handFilterState.focusedStackIdx > 0) handFilterState.focusedStackIdx -= 1;
      else if (handFilterState.page > 1) {
        handFilterState.page -= 1;
        handFilterState.focusedStackIdx = Math.max(0, getCurrentPagedHandStacks().slice.length - 1);
      }
      renderBattleScreen();
    } else if (e.key === "Enter") {
      e.preventDefault();
      handInputMode = "keyboard";
      const st = paged.slice[handFilterState.focusedStackIdx];
      if (st) {
        inspectedStackKey = inspectedStackKey === st.key ? null : st.key;
        renderBattleScreen();
      }
    } else if (e.key === " ") {
      e.preventDefault();
      handInputMode = "keyboard";
      const { runState } = appState;
      const bs = runState?.battleState;
      const selectedAlly = bs?.allies.find(a => a.allyId === runState.selectedBattleAllyId && isUnitAlive(a));
      const st = paged.slice[handFilterState.focusedStackIdx];
      if (st && selectedAlly) {
        const isBuff = st.representative.cardType === "battle";
        const res = isBuff
          ? toggleBuffStack(st, selectedAlly.allyId)
          : toggleSkillStack(st, selectedAlly.allyId);
        if (!res.ok && res.reason === "limit_reached") {
          alert(`今ターンのバフ消費上限（${bs.consumeCardLimitTotal}枚）に達しています。`);
        }
        renderBattleScreen();
      }
    }
  });
}

function buildLeftTargetSelectorHtml(bs, selectedAlly, activePlan, activeSkill) {
  if (!selectedAlly || !activePlan) return `<p class="sub-text">対象情報なし</p>`;
  if (!activeSkill && activePlan.fallbackAction === "guard") {
    return `<div class="detail-chip" style="margin:0; border-color:#38bdf8; text-align:center;"><strong style="color:#7dd3fc;">🛡️ 防御を選択中（被ダメージ軽減）</strong></div>`;
  }
  if (activeSkill?.targetType === "all_enemies") {
    return `<div class="detail-chip" style="margin:0; border-color:#fb7185; text-align:center;"><strong style="color:#fda4af;">💥 敵全体が攻撃対象です</strong></div>`;
  }
  if (activeSkill?.targetType === "all_allies") {
    return `<div class="detail-chip" style="margin:0; border-color:#34d399; text-align:center;"><strong style="color:#6ee7b7;">💖 味方全体が対象です</strong></div>`;
  }
  if (activeSkill?.targetType === "ally") {
    const aliveAllies = bs.allies.filter(isUnitAlive);
    const chosenId = activePlan.targetAllyId && aliveAllies.some(a => a.allyId === activePlan.targetAllyId)
      ? activePlan.targetAllyId
      : aliveAllies[0]?.allyId;
    return bs.allies.map(ally => {
      const isDead = !isUnitAlive(ally);
      const isChosen = !isDead && ally.allyId === chosenId;
      return `
        <button type="button" class="left-choice-btn btn-left-target-ally ${isChosen ? "is-active" : ""} ${isDead ? "is-dead" : ""}"
                data-sb-target-ally-id="${ally.allyId}" ${isDead ? "disabled" : ""}>
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span>${getElementBadgeHtml(ally.element)} <strong>${ally.name}</strong></span>
            ${isChosen ? `<span class="socket-pill" style="background:#059669; color:#fff;">💚 対象</span>` : ""}
          </div>
          <div style="font-size:0.72rem; color:#cbd5e1; margin-top:2px;">HP: ${formatCompactNumber(getSafeCurrentHp(ally))} / ${formatCompactNumber(getSafeMaxHp(ally))}</div>
        </button>
      `;
    }).join("");
  }

  const aliveEnemies = bs.enemies.filter(isUnitAlive);
  const currentTargetUid = activePlan.targetEnemyUid && aliveEnemies.some(e => e.uid === activePlan.targetEnemyUid)
    ? activePlan.targetEnemyUid
    : aliveEnemies[0]?.uid;

  return bs.enemies.map(enemy => {
    const isDead = !isUnitAlive(enemy);
    const isTarget = !isDead && enemy.uid === currentTargetUid;
    return `
      <button type="button" class="left-choice-btn btn-left-target-enemy ${isTarget ? "is-target-active" : ""} ${isDead ? "is-dead" : ""}"
              data-sb-target-enemy-uid="${enemy.uid}" ${isDead ? "disabled" : ""}>
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span>${enemy.isBoss ? "👑 " : ""}${getElementBadgeHtml(enemy.element)} <strong>${enemy.name}</strong></span>
          ${isTarget ? `<span class="socket-pill" style="background:#e11d48; color:#fff;">🎯 狙う</span>` : ""}
        </div>
        <div style="font-size:0.72rem; color:#cbd5e1; margin-top:2px;">
          HP: ${formatCompactNumber(getSafeCurrentHp(enemy))}/${formatCompactNumber(getSafeMaxHp(enemy))} ｜ 物防:${formatCompactNumber(enemy.stats?.physDef || 0)} / 特防:${formatCompactNumber(enemy.stats?.specDef || 0)}
        </div>
      </button>
    `;
  }).join("");
}

function buildSelectedAllyBreakdownHtml(selectedEff) {
  if (!selectedEff) return "";
  const statKeys = ["maxHp", "physAtk", "specAtk", "physDef", "specDef", "speed"];
  const rows = [];

  for (const k of statKeys) {
    const list = selectedEff.statBreakdown?.[k] || [];
    if (list.length === 0) continue;
    const label = STAT_LABELS[k] || k;
    const itemsHtml = list.map(it => {
      const color = it.kind === "plus"
        ? "#4ade80"
        : it.kind === "plus_neg"
          ? "#a3e635"
          : "#fb7185";
      const srcTag = it.sourceKind === "buff" ? "⚡バフ" : `🛡${it.sourceLabel}`;
      return `<span class="socket-pill" style="font-size:0.65rem; padding:1px 5px; border-color:${it.sourceKind === "buff" ? "#f59e0b" : "rgba(148,163,184,0.45)"};">[${srcTag}] ${it.name} <strong style="color:${color};">${it.text}</strong></span>`;
    }).join(" ");
    const delta = selectedEff.deltas?.[k] || 0;
    const deltaStr = delta !== 0
      ? `<span style="color:${delta > 0 ? "#4ade80" : "#fb7185"}; font-weight:700;">(${delta > 0 ? "+" : ""}${formatCompactNumber(delta)})</span>`
      : "";
    rows.push(`
      <div style="margin-top:4px; font-size:0.7rem; line-height:1.35;">
        <strong style="color:#e2e8f0;">${label}:</strong> ${formatCompactNumber(selectedEff.baseAndEquip[k])} → <strong>${formatCompactNumber(k === "maxHp" ? selectedEff.rawMaxHp : selectedEff[k])}</strong> ${deltaStr}
        <div style="display:flex; flex-wrap:wrap; gap:3px; margin-top:2px;">${itemsHtml}</div>
      </div>
    `);
  }

  if (rows.length === 0) {
    return `<div class="sub-text" style="font-size:0.7rem; margin:6px 0 0 0;">現在このキャラに適用中のカード効果はありません。</div>`;
  }

  return `
    <div style="margin-top:7px; padding-top:6px; border-top:1px solid rgba(148,163,184,0.22);">
      <div style="font-size:0.72rem; font-weight:800; color:#7dd3fc;">📊 適用中カード効果の内訳（装備＋今Tバフ）</div>
      ${rows.join("")}
    </div>
  `;
}

function buildAppliedEffectsSummaryHtml(bs, runState, saveData) {
  const aliveAllies = bs.allies.filter(isUnitAlive);
  if (aliveAllies.length === 0) return "";

  const rowsHtml = aliveAllies.map(ally => {
    const plan = runState.plannedActions[ally.allyId] || {};
    const buffUids = getBuffUidsAssignedToAlly(ally.allyId);
    const eff = computeAllyEffectiveStats(ally, buffUids);
    const sk = plan.skillCardUid ? resolveCard(saveData.ownedCards.find(c => c.uid === plan.skillCardUid)) : null;
    const skMeta = sk ? getSkillCardMeta(sk) : null;

    const actionHtml = sk
      ? `<span class="applied-effect-chip is-skill">
           <strong>${sk.name}${sk.fusionCount > 0 ? `+${sk.fusionCount}` : ""}</strong>
           <span style="opacity:0.85;">(${skMeta ? `${skMeta.categoryLabel}/${skMeta.targetLabel}` : ""})</span>
           <button type="button" class="btn-chip-remove btn-summary-clear-skill" data-ally-id="${ally.allyId}" title="この技カードを外す">×</button>
         </span>`
      : `<span class="socket-pill" style="opacity:0.8;">${plan.fallbackAction === "guard" ? "🛡️ 防御" : "基本攻撃"}</span>`;

    const buffChipsHtml = buffUids.map(uid => {
      const rc = resolveCard(saveData.ownedCards.find(c => c.uid === uid));
      if (!rc) return "";
      const minusTxt = rc.minusText && rc.minusText !== "なし" ? ` / ▼${rc.minusText}` : "";
      return `
        <span class="applied-effect-chip is-buff">
          <strong>⚡${rc.name}${rc.fusionCount > 0 ? `+${rc.fusionCount}` : ""}</strong>
          <span style="color:#86efac;">▲${rc.plusText}</span><span style="color:#fda4af;">${minusTxt}</span>
          <button type="button" class="btn-chip-remove btn-summary-remove-buff" data-buff-uid="${uid}" title="このバフを解除">×</button>
        </span>
      `;
    }).join("");

    const flipBadge = eff.flipTriggered
      ? `<span class="socket-pill" style="background:rgba(234,179,8,0.28); color:#fde047; border-color:#facc15;">⚡負乗算反転: ${eff.flippedDetails.map(d => `${d.label}×${formatCompactNumber(d.mult)}`).join(" ")}</span>`
      : "";
    const negWarn = eff.activeNegDetails.length > 0
      ? `<span class="socket-pill" style="background:rgba(244,63,94,0.25); color:#fda4af; border-color:#fb7185;">⚠️負値: ${eff.activeNegDetails.map(d => `${d.label}×${d.negFactor}`).join(" ")}</span>`
      : "";

    const diffTags = ["maxHp", "physAtk", "specAtk", "physDef", "specDef", "speed"]
      .filter(k => (eff.deltas?.[k] || 0) !== 0)
      .map(k => {
        const d = eff.deltas[k];
        return `<span style="color:${d > 0 ? "#4ade80" : "#fb7185"}; font-size:0.68rem; font-weight:700;">${STAT_LABELS[k] || k}${d > 0 ? "+" : ""}${formatCompactNumber(d)}</span>`;
      })
      .join(" ");

    return `
      <div class="applied-summary-row ${runState.selectedBattleAllyId === ally.allyId ? "is-active-ally" : ""}" data-focus-ally-id="${ally.allyId}">
        <div class="applied-summary-ally">
          ${getElementBadgeHtml(ally.element)} <strong>${shortAllyName(ally.name)}</strong>
        </div>
        <div class="applied-summary-chips">
          ${actionHtml}
          ${buffChipsHtml || `<span class="sub-text" style="font-size:0.68rem; margin:0;">バフなし</span>`}
          ${flipBadge}
          ${negWarn}
          ${diffTags ? `<div style="width:100%; display:flex; flex-wrap:wrap; gap:6px; margin-top:2px;">${diffTags}</div>` : ""}
        </div>
      </div>
    `;
  }).join("");

  return `
    <div class="applied-summary-panel">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
        <strong style="font-size:0.78rem; color:#fde047;">📋 今ターンのカード割当・適用効果一覧</strong>
        <span style="font-size:0.68rem; color:#94a3b8;">×ボタンで個別にキャンセルできます</span>
      </div>
      ${rowsHtml}
    </div>
  `;
}

export function renderBattleScreen(callbacks = {}) {
  latestBattleCallbacks = { ...latestBattleCallbacks, ...callbacks };
  if (typeof window !== "undefined") {
    window.__refreshGameViews = () => {
      if (document.getElementById("screen-battle")?.classList.contains("active")) {
        renderBattleScreen(latestBattleCallbacks);
      }
    };
  }

  const { saveData, runState } = appState;
  const bs = runState?.battleState;
  if (!saveData || !bs) return;

  const screenBattle = document.getElementById("screen-battle");
  if (!screenBattle) return;

  // 新しい戦闘や再開データに切り替わった場合はアニメーションロックを確実に解除
  if (lastBattleStateRef !== bs) {
    lastBattleStateRef = bs;
    isAnimatingTurn = false;
    inspectedStackKey = null;
  }

  // 敵が既に全滅している場合は手札配布より先に勝利状態へ確定させる
  if (bs.status === "ongoing") {
    ensureBattleVictoryIfEnemiesCleared();
  }

  const isVictory = bs.status === "victory";
  const isOngoing = bs.status === "ongoing";

  // 旧中断データなど各キャラ手札が未初期化ならここで配布
  if (isOngoing && (!bs.allyHandCardUids || typeof bs.allyHandCardUids !== "object")) {
    dealTurnHandsForAllies(bs, runState, null);
    persistSaveData();
  }
  const handDrawLimit = Number(bs.handDrawLimitPerAlly || getCurrentTurnHandDrawCount());
  const atkQuota = Math.floor(handDrawLimit / 5);

  const activeEl = document.activeElement;
  const restoreKwFocus = activeEl?.id === "btl-filter-kw"
    ? { start: activeEl.selectionStart, end: activeEl.selectionEnd }
    : null;

  syncGlobalHeaderStats();
  bindBattleKeyboardOnce();
  ensureBattleOverlayElements();

  Array.from(screenBattle.children).forEach(ch => {
    if (ch.id !== "battle-dynamic-root") ch.style.display = "none";
  });

  let dynamicRoot = document.getElementById("battle-dynamic-root");
  if (!dynamicRoot) {
    dynamicRoot = document.createElement("div");
    dynamicRoot.id = "battle-dynamic-root";
    screenBattle.prepend(dynamicRoot);
  }

  const selectedAlly = bs.allies.find(a => a.allyId === runState.selectedBattleAllyId && isUnitAlive(a))
    || bs.allies.find(isUnitAlive) || bs.allies[0];
  if (selectedAlly) runState.selectedBattleAllyId = selectedAlly.allyId;

  const selectedSpecialty = selectedAlly ? getAllySpecialtyLabel(selectedAlly) : "";
  const selectedPrefVal = selectedAlly ? getAllyDealPreference(selectedAlly.allyId) : "auto";
  const activePlan = selectedAlly ? (runState.plannedActions[selectedAlly.allyId] ||= {}) : null;
  const aliveEnemies = bs.enemies.filter(isUnitAlive);
  const aliveAllies = bs.allies.filter(isUnitAlive);
  if (activePlan && (!activePlan.targetEnemyUid || !aliveEnemies.some(e => e.uid === activePlan.targetEnemyUid))) {
    activePlan.targetEnemyUid = aliveEnemies[0]?.uid || null;
  }

  const activeSkillCard = activePlan?.skillCardUid
    ? resolveCard(saveData.ownedCards.find(c => c.uid === activePlan.skillCardUid))
    : null;
  if (activePlan && activeSkillCard?.targetType === "ally" && (!activePlan.targetAllyId || !aliveAllies.some(a => a.allyId === activePlan.targetAllyId))) {
    activePlan.targetAllyId = aliveAllies[0]?.allyId || null;
  }

  const selectedBuffUids = selectedAlly ? getBuffUidsAssignedToAlly(selectedAlly.allyId) : [];
  const selectedEff = selectedAlly ? computeAllyEffectiveStats(selectedAlly, selectedBuffUids) : null;

  const weaponInst = selectedAlly ? getAllyEquippedItem(selectedAlly.allyId, "weapon") : null;
  const resWeapon = resolveEquipment(weaponInst);
  const otherGearHtml = selectedAlly
    ? EQUIP_SLOT_KEYS.filter(k => k !== "weapon").map(slotKey => {
        const eq = resolveEquipment(getAllyEquippedItem(selectedAlly.allyId, slotKey));
        return `<span class="socket-pill">${EQUIP_SLOT_LABELS[slotKey]}: ${eq ? eq.name : "なし"}</span>`;
      }).join("")
    : "";
  const weaponSocketHtml = resWeapon
    ? (resWeapon.socketedCardUids || []).map(cUid => {
        const rc = resolveCard(saveData.ownedCards.find(c => c.uid === cUid));
        return rc ? `<span class="socket-pill">${getElementBadgeHtml(rc.element)}${rc.name}</span>` : "";
      }).join("")
    : "";

  const totalBuffUsed = getTotalPlannedBuffCount();
  const totalSkillUsed = countPlannedSkillAllies(bs, runState);
  const pagedHand = getCurrentPagedHandStacks(selectedAlly?.allyId);

  const partyActionSummaryHtml = aliveAllies.map(a => {
    const p = runState.plannedActions[a.allyId] || {};
    const sk = p.skillCardUid ? resolveCard(saveData.ownedCards.find(c => c.uid === p.skillCardUid)) : null;
    const buffCnt = getBuffUidsAssignedToAlly(a.allyId).length;
    const actText = sk ? sk.name : p.fallbackAction === "guard" ? "防御" : "基本攻撃";
    return `<span class="socket-pill">${shortAllyName(a.name)}：${actText}${buffCnt > 0 ? ` (バフ${buffCnt})` : ""}</span>`;
  }).join("");

  const allyHandTabsHtml = aliveAllies.map(a => {
    const cardsInHand = getAvailableBattleHandCards(a.allyId).length;
    const isSel = selectedAlly?.allyId === a.allyId;
    const p = runState.plannedActions[a.allyId] || {};
    const hasSkill = Boolean(p.skillCardUid);
    const specLabel = getAllySpecialtyLabel(a);
    const prefLabel = getAllyDealPreferenceLabel(a.allyId);
    const tipParts = [];
    if (specLabel) tipParts.push(`得意：${specLabel}`);
    tipParts.push(`配布希望：${prefLabel}`);
    return `
      <button type="button" class="btn btn-small ${isSel ? "btn-primary" : "btn-secondary"} btn-hand-ally-tab"
              data-sb-ally-id="${a.allyId}"
              title="${tipParts.join(" ／ ")}">
        ${getElementBadgeHtml(a.element)} ${shortAllyName(a.name)}の手札 (${cardsInHand}/${handDrawLimit})${hasSkill ? " ⚔" : ""}
      </button>
    `;
  }).join("");

  const timelineHtml = `<span class="timeline-label">⏱ 行動順:</span>` + buildTurnOrderTimeline().map((it, i) =>
    `<div class="timeline-node ${it.side === "ally" ? "node-ally" : "node-enemy"}"><span class="timeline-rank">${i + 1}</span>${getElementBadgeHtml(it.element)}<strong>${shortAllyName(it.name)}</strong><span class="timeline-spd">SPD:${formatCompactNumber(it.speed)}</span></div>`
  ).join('<span class="timeline-arrow">▶</span>');

  const isInfiniteMode = Boolean(runState.isEndless || runState.isEndlessLike || !Number.isFinite(bs.majorWaves));
  const waveStr = `WAVE ${bs.majorWave}-${bs.minorWave}${isInfiniteMode ? " (∞)" : ` / ${bs.majorWaves}-${bs.minorWavesPerMajor}`}`;
  const floorGoldMult = runState.goldFloorScaling ? (1 + (bs.majorWave - 1) * 0.35).toFixed(2) : null;
  const finalWaveNow = isFinalStageWave();

  dynamicRoot.innerHTML = `
    <div class="battle-workspace">
      <aside class="battle-left-sidebar">
        <div class="left-section-box">
          <div class="left-section-title">
            <span>👥 パーティー選択</span>
            <span style="font-size:0.72rem; color:#94a3b8;">切替で手札も切替</span>
          </div>
          ${bs.allies.map(ally => {
            const isDead = !isUnitAlive(ally);
            const isActive = selectedAlly?.allyId === ally.allyId;
            const p = runState.plannedActions[ally.allyId] || {};
            const sk = p.skillCardUid ? resolveCard(saveData.ownedCards.find(c => c.uid === p.skillCardUid)) : null;
            const buffCnt = getBuffUidsAssignedToAlly(ally.allyId).length;
            const handCnt = isDead || isVictory ? 0 : getAvailableBattleHandCards(ally.allyId).length;
            const specLabel = getAllySpecialtyLabel(ally);
            const prefVal = getAllyDealPreference(ally.allyId);
            return `
              <div style="display:flex; flex-direction:column; gap:3px; margin-bottom:6px;">
                <button type="button" class="left-choice-btn btn-left-select-ally ${isActive ? "is-active" : ""} ${isDead ? "is-dead" : ""}"
                        data-sb-ally-id="${ally.allyId}" ${isDead ? "disabled" : ""} style="margin-bottom:0;">
                  <div style="display:flex; justify-content:space-between; align-items:center;">
                    <span>${getElementBadgeHtml(ally.element)} <strong>${ally.name}</strong></span>
                    <span class="socket-pill">手札${handCnt} / バフ${buffCnt}</span>
                  </div>
                  <div style="display:flex; justify-content:space-between; font-size:0.72rem; color:#cbd5e1; margin-top:3px;">
                    <span>HP: ${formatCompactNumber(getSafeCurrentHp(ally))}/${formatCompactNumber(getSafeMaxHp(ally))}</span>
                    <span>${sk ? `技:${sk.name}` : p.fallbackAction === "guard" ? "防御" : "基本攻撃"}</span>
                  </div>
                  ${specLabel ? `<div style="font-size:0.66rem; color:#93c5fd; margin-top:2px;">★ 得意：${specLabel}</div>` : ""}
                </button>
                <label style="display:flex; align-items:center; gap:5px; font-size:0.67rem; color:#cbd5e1; padding:0 4px;"
                       title="次ターン以降のカード配布で優先する種別を選べます（攻撃カードは5枚につき1枚）">
                  <span style="white-space:nowrap;">🃏 配布希望:</span>
                  <select class="sel-ally-deal-pref" data-pref-ally-id="${ally.allyId}"
                          style="flex:1; min-width:0; padding:2px 4px; font-size:0.67rem; background:#020617; color:#fde047; border:1px solid #475569; border-radius:4px;">
                    ${buildDealPrefOptionsHtml(prefVal)}
                  </select>
                </label>
              </div>
            `;
          }).join("")}
        </div>

        <div class="left-section-box">
          <div class="left-section-title">
            <span>🗡️ キャラクターの武器・装備</span>
            <span>${selectedAlly ? shortAllyName(selectedAlly.name) : ""}</span>
          </div>
          <div class="weapon-showcase-card">
            ${resWeapon ? `
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <span>${getElementBadgeHtml(resWeapon.element)} <strong>${resWeapon.name}</strong></span>
                ${resWeapon.rarity ? `<span class="card-rarity">${resWeapon.rarity}</span>` : ""}
              </div>
              <div class="sub-text" style="font-size:0.73rem; margin-top:4px;">${formatWeaponStats(resWeapon)}</div>
              <div class="socket-chip-row">${weaponSocketHtml || `<span class="sub-text" style="font-size:0.7rem; margin:0;">武器カード未装着</span>`}</div>
            ` : `<div class="sub-text" style="margin:0;">武器：未装備（素手）</div>`}
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:4px; margin-top:6px;">${otherGearHtml}</div>
        </div>

        <div class="left-section-box">
          <div class="left-section-title">
            <span>⚡ 今ターンの行動・適用効果</span>
            <span>${selectedAlly ? shortAllyName(selectedAlly.name) : ""}</span>
          </div>
          ${selectedAlly && selectedEff ? `
            ${selectedEff.flipTriggered ? `<div class="flip-alert-box">⚡ 負乗算強化中！${selectedEff.flippedDetails.map(d => `${d.label}×${formatCompactNumber(d.mult)}`).join(" / ")}</div>` : ""}
            <div style="display:flex; gap:5px; flex-wrap:wrap; margin-bottom:6px;">
              <button type="button" id="btn-act-basic" class="btn btn-small ${!activeSkillCard && activePlan.fallbackAction !== "guard" ? "btn-primary" : "btn-secondary"}" style="flex:1;" ${!isOngoing ? "disabled" : ""}>基本攻撃</button>
              <button type="button" id="btn-act-guard" class="btn btn-small ${!activeSkillCard && activePlan.fallbackAction === "guard" ? "btn-primary" : "btn-secondary"}" style="flex:1;" ${!isOngoing ? "disabled" : ""}>🛡️ 防御</button>
            </div>
            ${activeSkillCard ? (() => {
              const meta = getSkillCardMeta(activeSkillCard);
              return `
                <div class="detail-chip" style="margin:0; border-color:#facc15;">
                  <div style="display:flex; justify-content:space-between; align-items:center; gap:4px;">
                    <strong style="color:#fde047; font-size:0.82rem;">⚔ ${activeSkillCard.name}</strong>
                    <button type="button" id="btn-act-clear-skill" class="btn btn-small btn-danger" style="padding:2px 6px; font-size:0.68rem;">解除</button>
                  </div>
                  ${meta ? `<div style="display:flex; gap:4px; margin-top:3px; flex-wrap:wrap;"><span class="skill-meta-pill">${meta.categoryLabel}</span><span class="skill-meta-pill">${meta.targetLabel}</span></div>` : ""}
                  <div class="sub-text" style="font-size:0.71rem; margin:3px 0 0 0;">${activeSkillCard.plusText}</div>
                </div>
              `;
            })() : `<div class="sub-text" style="font-size:0.72rem; margin:0;">下の円弧手札の技カードをクリックするとこのキャラにセットされます（各キャラ1枚）。</div>`}
            ${selectedBuffUids.length > 0 ? `
              <div style="display:flex; flex-direction:column; gap:4px; margin-top:6px;">
                ${selectedBuffUids.map(uid => {
                  const bc = resolveCard(saveData.ownedCards.find(c => c.uid === uid));
                  if (!bc) return "";
                  return `
                    <div class="detail-chip" style="margin:0; padding:5px 7px; border-color:#f59e0b;">
                      <div style="display:flex; justify-content:space-between; align-items:center; gap:4px;">
                        <strong style="color:#fde047; font-size:0.75rem;">⚡ ${bc.name}${bc.fusionCount > 0 ? `+${bc.fusionCount}` : ""}</strong>
                        <button type="button" class="btn btn-small btn-danger btn-left-remove-buff" data-buff-uid="${uid}" style="padding:1px 5px; font-size:0.66rem;">解除</button>
                      </div>
                      <div style="font-size:0.68rem; margin-top:2px;">
                        <span style="color:#4ade80;">▲${bc.plusText}</span>
                        ${bc.minusText && bc.minusText !== "なし" ? `<br><span style="color:#fb7185;">▼${bc.minusText}</span>` : ""}
                      </div>
                    </div>
                  `;
                }).join("")}
              </div>
            ` : ""}
            ${buildSelectedAllyBreakdownHtml(selectedEff)}
          ` : `<p class="sub-text">行動可能なキャラクターがいません。</p>`}
        </div>

        <div class="left-section-box">
          <div class="left-section-title">
            <span>🎯 対象を選択</span>
            <span>${activeSkillCard ? activeSkillCard.name : activePlan?.fallbackAction === "guard" ? "防御" : "基本攻撃"}</span>
          </div>
          ${buildLeftTargetSelectorHtml(bs, selectedAlly, activePlan, activeSkillCard)}
        </div>

        <div class="left-section-box">
          <div class="left-section-title"><span>📜 バトルログ</span></div>
          <div id="battle-logs-list" style="max-height:150px; overflow-y:auto;">
            ${(bs.logs || []).slice(-20).reverse().map(l => `<div class="log-item ${l.type || ""}">${l.text}</div>`).join("")}
          </div>
        </div>
      </aside>

      <section class="battle-center-stage">
        <div class="battle-center-top-arena">
          <div class="center-top-meta-bar">
            <div style="display:flex; align-items:center; flex-wrap:wrap; gap:8px;">
              <strong style="font-size:1rem;">${bs.stageName}</strong>
              <span class="socket-pill">${waveStr}</span>
              <span class="socket-pill" style="background:rgba(245,158,11,0.22); color:#fde047; border-color:#f59e0b;">
                ⏳ ターン：${bs.turn} / ${bs.maxTurns}
              </span>
              <span class="socket-pill" style="background:rgba(56,189,248,0.2); color:#7dd3fc;">
                ⚡ バフ：${totalBuffUsed} / ${bs.consumeCardLimitTotal} 枚
              </span>
              <span class="socket-pill" style="background:rgba(244,63,94,0.2); color:#fda4af;">
                ⚔ 技カード：${totalSkillUsed} / ${aliveAllies.length} 名（各1枚）
              </span>
              <span class="socket-pill" style="background:rgba(16,185,129,0.2); color:#6ee7b7;">
                🃏 配布：${handDrawLimit}枚/人（攻撃枠${atkQuota}）
              </span>
              ${floorGoldMult ? `<span class="socket-pill" style="background:rgba(202,138,4,0.28); color:#fde047; border-color:#ca8a04;">💰 上層G ×${floorGoldMult}</span>` : ""}
              ${runState.isEndless ? `<span class="socket-pill" style="background:rgba(168,85,247,0.28); color:#e9d5ff; border-color:#a855f7;">♾️ 持帰最大4枚選択可</span>` : ""}
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              ${runState.isEndless ? `<button type="button" class="btn btn-small btn-danger" id="btn-retreat-endless">⏹ 途中撤退(持ち帰り選択)</button>` : ""}
              ${!runState.isEndless && runState.isEndlessLike ? `<button type="button" class="btn btn-small btn-danger" id="btn-retreat-gold-endless">⏹ 探索終了（報酬確定）</button>` : ""}
              <button type="button" class="btn btn-small btn-secondary" id="btn-battle-suspend">⏸ 中断して拠点へ</button>
            </div>
          </div>

          <div id="battle-turn-order-bar">${timelineHtml}</div>
          <div id="battle-action-feed">${(bs.lastTurnFeed || []).map(l => `<div class="feed-line">${l}</div>`).join("")}</div>

          <div class="arena-row-label">👾 ENEMY（クリックでもターゲット指定可）</div>
          <div class="battle-arena-grid" id="enemy-field">
            ${bs.enemies.map(e => {
              const isDead = !isUnitAlive(e);
              const curHp = getSafeCurrentHp(e);
              const maxHp = getSafeMaxHp(e);
              const targeted = !isDead && (activeSkillCard?.targetType === "all_enemies" || activePlan?.targetEnemyUid === e.uid);
              const pct = Math.max(0, Math.min(100, Math.round((curHp / maxHp) * 100)));
              return `
                <div class="combatant-card enemy-card ${e.isBoss ? "is-boss" : ""} ${targeted ? "is-targeted" : ""} ${isDead ? "is-dead" : ""}" data-unit-uid="${e.uid}">
                  <div class="combatant-header">
                    <span>${e.isBoss ? `<span class="boss-crown-banner">👑 BOSS</span> ` : ""}${getElementBadgeHtml(e.element)} <strong style="${e.isBoss ? "font-size:1.1rem; color:#fde047;" : ""}">${e.name}</strong></span>
                    ${targeted ? `<span class="target-badge">🎯 TARGET</span>` : ""}
                  </div>
                  <div class="hp-bar-bg"><div class="hp-bar-fill enemy-hp" style="width:${pct}%;"></div></div>
                  <div class="combatant-hp-text">
                    <span>HP: <strong class="hp-current-num">${formatCompactNumber(curHp)}</strong> / ${formatCompactNumber(maxHp)}</span>
                    <span style="color:#fbbf24;">${formatCompactNumber(e.goldReward || 0)}G</span>
                  </div>
                  <div class="combatant-stats-row">
                    <div>物攻<br><strong>${formatCompactNumber(e.stats?.physAtk || 0)}</strong></div>
                    <div>特攻<br><strong>${formatCompactNumber(e.stats?.specAtk || 0)}</strong></div>
                    <div>物防<br><strong>${formatCompactNumber(e.stats?.physDef || 0)}</strong></div>
                    <div>特防<br><strong>${formatCompactNumber(e.stats?.specDef || 0)}</strong></div>
                    <div>速度<br><strong>${formatCompactNumber(e.stats?.speed || 0)}</strong></div>
                  </div>
                </div>
              `;
            }).join("")}
          </div>

          <div class="center-action-decision-strip" style="${isVictory ? "border-color:#facc15; background:rgba(113,63,18,0.32);" : ""}">
            ${isVictory ? `
              <div style="display:flex; flex-wrap:wrap; gap:6px; align-items:center;">
                <strong style="color:#fde047; font-size:0.95rem;">🏆 敵を全員倒しました！${finalWaveNow ? "（ステージクリア）" : "（WAVEクリア）"}</strong>
              </div>
              <button type="button" class="btn-execute-big" id="btn-proceed-victory" style="background:linear-gradient(135deg,#eab308,#f97316); color:#0f172a;">
                ${finalWaveNow ? "🎁 クリア報酬を受け取る" : "🎁 報酬を選んで次のWAVEへ"}
              </button>
            ` : `
              <div style="display:flex; flex-wrap:wrap; gap:5px; align-items:center;">${partyActionSummaryHtml}</div>
              <button type="button" class="btn-execute-big" id="btn-execute-turn" ${(isAnimatingTurn || !isOngoing) ? "disabled" : ""}>
                ⚔️ 行動決定（ターン実行）
              </button>
            `}
          </div>

          ${isOngoing ? buildAppliedEffectsSummaryHtml(bs, runState, saveData) : ""}

          <div class="arena-row-label">🛡️ PARTY（クリックで操作キャラ・手札切替 ／ 数値の下はカード効果の増減）</div>
          <div class="battle-arena-grid" id="ally-field">
            ${bs.allies.map(ally => {
              const isDead = !isUnitAlive(ally);
              const curHp = getSafeCurrentHp(ally);
              const plan = runState.plannedActions[ally.allyId] || {};
              const myBuffUids = getBuffUidsAssignedToAlly(ally.allyId);
              const eff = computeAllyEffectiveStats(ally, myBuffUids);
              const sk = plan.skillCardUid ? resolveCard(saveData.ownedCards.find(c => c.uid === plan.skillCardUid)) : null;
              const pct = Math.max(0, Math.min(100, Math.round((curHp / Math.max(1, eff.maxHp)) * 100)));
              const specLabel = getAllySpecialtyLabel(ally);
              const prefLabel = getAllyDealPreferenceLabel(ally.allyId);
              const buffTagHtml = myBuffUids.map(uid => {
                const rc = resolveCard(saveData.ownedCards.find(c => c.uid === uid));
                return rc ? `<span class="socket-pill" style="font-size:0.62rem; padding:1px 5px; border-color:#f59e0b; color:#fde047;">⚡${rc.name}</span>` : "";
              }).join("");
              return `
                <div class="combatant-card ally-card ${selectedAlly?.allyId === ally.allyId ? "is-selected" : ""} ${isDead ? "is-dead" : ""}" data-ally-id="${ally.allyId}">
                  <div class="combatant-header">
                    <span>${getElementBadgeHtml(ally.element)} <strong>${ally.name}</strong> ${getRoleBadgeHtml(ally.role)}</span>
                    ${eff.flipTriggered ? `<span class="flip-badge">⚡強化!</span>` : selectedAlly?.allyId === ally.allyId ? `<span class="socket-pill" style="background:rgba(56,189,248,0.28); color:#7dd3fc;">操作中</span>` : ""}
                  </div>
                  <div style="font-size:0.65rem; color:#93c5fd; margin-bottom:2px;">
                    ${specLabel ? `★ 得意：${specLabel} ｜ ` : ""}<span style="color:#fde047;">配布：${prefLabel}</span>
                  </div>
                  <div class="hp-bar-bg"><div class="hp-bar-fill ally-hp" style="width:${pct}%;"></div></div>
                  <div class="combatant-hp-text">
                    <span>HP: <strong class="hp-current-num">${formatCompactNumber(curHp)}</strong> / ${formatCompactNumber(eff.rawMaxHp)}</span>
                    <span style="color:${sk ? "#fde047" : "#93c5fd"}; font-weight:${sk ? "800" : "500"};">${sk ? `⚔${sk.name}` : plan.fallbackAction === "guard" ? "防御" : "基本攻撃"}</span>
                  </div>
                  <div class="combatant-stats-row">
                    <div>物攻<br>${formatStatCellWithDelta(eff.physAtk, eff.deltas?.physAtk)}</div>
                    <div>特攻<br>${formatStatCellWithDelta(eff.specAtk, eff.deltas?.specAtk)}</div>
                    <div>物防<br>${formatStatCellWithDelta(eff.physDef, eff.deltas?.physDef)}</div>
                    <div>特防<br>${formatStatCellWithDelta(eff.specDef, eff.deltas?.specDef)}</div>
                    <div>速度<br>${formatStatCellWithDelta(eff.speed, eff.deltas?.speed)}</div>
                  </div>
                  ${buffTagHtml ? `<div style="display:flex; flex-wrap:wrap; gap:3px; margin-top:4px;">${buffTagHtml}</div>` : ""}
                </div>
              `;
            }).join("")}
          </div>
        </div>

        <div class="battle-center-bottom-hand">
          <div class="section-header" style="margin-bottom:6px; gap:8px; flex-wrap:wrap;">
            <div>
              <h3>🃏 【${selectedAlly ? shortAllyName(selectedAlly.name) : ""}】の今ターン手札（毎ターン更新・各キャラ${handDrawLimit}枚／攻撃枠${atkQuota}枚）</h3>
              <p class="sub-text" style="margin:0;">
                ${selectedSpecialty ? `<span style="color:#7dd3fc; font-weight:700;">★ 得意（${selectedSpecialty}）</span> ／ ` : ""}希望種別は次ターン以降に反映 ／ クリックで即使用・再クリックで解除 ／ <kbd>←</kbd><kbd>→</kbd> 移動・<kbd>Space</kbd> 使用/解除・<kbd>Enter</kbd> 詳細
              </p>
            </div>
            <div style="display:flex; flex-wrap:wrap; gap:6px; align-items:center;">
              ${selectedAlly ? `
                <label style="display:inline-flex; align-items:center; gap:4px; font-size:0.74rem; color:#fde047; background:rgba(15,23,42,0.85); padding:3px 6px; border:1px solid rgba(250,204,21,0.4); border-radius:6px;"
                       title="次ターン以降に${shortAllyName(selectedAlly.name)}へ配られるカードの希望種別（攻撃カードは5枚につき1枚）">
                  <span>配布希望:</span>
                  <select class="sel-ally-deal-pref" data-pref-ally-id="${selectedAlly.allyId}"
                          style="padding:2px 5px; font-size:0.72rem; background:#020617; color:#fde047; border:1px solid #475569; border-radius:4px;">
                    ${buildDealPrefOptionsHtml(selectedPrefVal)}
                  </select>
                </label>
              ` : ""}
              ${allyHandTabsHtml}
            </div>
          </div>

          ${isVictory ? `
            <div class="hand-arc-stage" style="display:flex; align-items:center; justify-content:center;">
              <p class="sub-text" style="text-align:center; color:#fde047; font-size:0.9rem;">
                🏆 このWAVEの敵をすべて倒しました！上の「${finalWaveNow ? "クリア報酬を受け取る" : "報酬を選んで次のWAVEへ"}」ボタンから進んでください。
              </p>
            </div>
          ` : `
            <div class="card-filter-toolbar">
              <input type="text" id="btl-filter-kw" placeholder="🔍 名前・物理/特殊・全体・効果検索..." value="${handFilterState.keyword}" style="flex:1; min-width:140px;" />
              <select id="btl-filter-type">
                <option value="all">種別: 全て</option>
                <option value="battle" ${handFilterState.cardType === "battle" ? "selected" : ""}>バフ</option>
                <option value="skill_attack" ${handFilterState.cardType === "skill_attack" ? "selected" : ""}>攻撃技</option>
                <option value="skill_heal" ${handFilterState.cardType === "skill_heal" ? "selected" : ""}>回復技</option>
              </select>
              <select id="btl-filter-cat">
                <option value="all" ${handFilterState.skillCategory === "all" ? "selected" : ""}>区分: 全て</option>
                <option value="physical" ${handFilterState.skillCategory === "physical" ? "selected" : ""}>⚔️ 物理</option>
                <option value="special" ${handFilterState.skillCategory === "special" ? "selected" : ""}>✨ 特殊</option>
                <option value="heal" ${handFilterState.skillCategory === "heal" ? "selected" : ""}>💚 回復</option>
              </select>
              <select id="btl-filter-tgt">
                <option value="all" ${handFilterState.targetType === "all" ? "selected" : ""}>対象: 全て</option>
                <option value="single_enemy" ${handFilterState.targetType === "single_enemy" ? "selected" : ""}>🎯 敵単体</option>
                <option value="all_enemies" ${handFilterState.targetType === "all_enemies" ? "selected" : ""}>💥 敵全体</option>
                <option value="ally" ${handFilterState.targetType === "ally" ? "selected" : ""}>💚 味方単体</option>
                <option value="all_allies" ${handFilterState.targetType === "all_allies" ? "selected" : ""}>💖 味方全体</option>
              </select>
              <select id="btl-filter-rarity">
                <option value="all">レア度: 全て</option>
                ${RARITIES.map(r => `<option value="${r}" ${handFilterState.rarity === r ? "selected" : ""}>${r}</option>`).join("")}
              </select>
              <select id="btl-filter-elem">
                <option value="all">属性: 全て</option>
                <option value="fire" ${handFilterState.element === "fire" ? "selected" : ""}>火</option>
                <option value="water" ${handFilterState.element === "water" ? "selected" : ""}>水</option>
                <option value="wind" ${handFilterState.element === "wind" ? "selected" : ""}>風</option>
                <option value="light" ${handFilterState.element === "light" ? "selected" : ""}>光</option>
                <option value="dark" ${handFilterState.element === "dark" ? "selected" : ""}>闇</option>
                <option value="none" ${handFilterState.element === "none" ? "selected" : ""}>無</option>
              </select>
              <select id="btl-filter-plus">
                <option value="all">▲プラス: 全て</option>
                <option value="physAtk" ${handFilterState.plusStat === "physAtk" ? "selected" : ""}>物攻</option>
                <option value="specAtk" ${handFilterState.plusStat === "specAtk" ? "selected" : ""}>特攻</option>
                <option value="physDef" ${handFilterState.plusStat === "physDef" ? "selected" : ""}>物防</option>
                <option value="specDef" ${handFilterState.plusStat === "specDef" ? "selected" : ""}>特防</option>
                <option value="speed" ${handFilterState.plusStat === "speed" ? "selected" : ""}>速度</option>
              </select>
              <select id="btl-filter-minus">
                <option value="all">▼マイナス: 全て</option>
                <option value="physAtk" ${handFilterState.minusStat === "physAtk" ? "selected" : ""}>物攻</option>
                <option value="specAtk" ${handFilterState.minusStat === "specAtk" ? "selected" : ""}>特攻</option>
                <option value="physDef" ${handFilterState.minusStat === "physDef" ? "selected" : ""}>物防</option>
                <option value="specDef" ${handFilterState.minusStat === "specDef" ? "selected" : ""}>特防</option>
                <option value="speed" ${handFilterState.minusStat === "speed" ? "selected" : ""}>速度</option>
              </select>
              <select id="btl-filter-mtype">
                <option value="all" ${handFilterState.minusType === "all" ? "selected" : ""}>▼種別: 全て</option>
                <option value="percent" ${handFilterState.minusType === "percent" ? "selected" : ""}>割合(%)</option>
                <option value="small_mult" ${handFilterState.minusType === "small_mult" ? "selected" : ""}>小数負乗算</option>
                <option value="large_mult" ${handFilterState.minusType === "large_mult" ? "selected" : ""}>1超負乗算</option>
                <option value="none" ${handFilterState.minusType === "none" ? "selected" : ""}>なし</option>
              </select>
              <select id="btl-filter-fusion">
                <option value="all" ${handFilterState.fusionFilter === "all" ? "selected" : ""}>強化: 全て</option>
                <option value="fused" ${handFilterState.fusionFilter === "fused" ? "selected" : ""}>+強化済</option>
                <option value="unfused" ${handFilterState.fusionFilter === "unfused" ? "selected" : ""}>未強化(+0)</option>
              </select>
              <select id="btl-filter-sort">
                <option value="default" ${handFilterState.sortBy === "default" ? "selected" : ""}>並替:標準</option>
                <option value="rarity_desc" ${handFilterState.sortBy === "rarity_desc" ? "selected" : ""}>レア度高→低</option>
                <option value="rarity_asc" ${handFilterState.sortBy === "rarity_asc" ? "selected" : ""}>レア度低→高</option>
                <option value="fusion_desc" ${handFilterState.sortBy === "fusion_desc" ? "selected" : ""}>+強化値順</option>
                <option value="count_desc" ${handFilterState.sortBy === "count_desc" ? "selected" : ""}>枚数順</option>
                <option value="name_asc" ${handFilterState.sortBy === "name_asc" ? "selected" : ""}>名前順</option>
              </select>
              <button type="button" class="btn btn-small btn-secondary" id="btn-btl-filter-reset">リセット</button>
            </div>

            <div class="hand-arc-stage">
              <div id="battle-hand-cards" class="hand-arc-fan"></div>
            </div>

            <div class="card-pagination-bar">
              <button type="button" class="btn btn-small btn-secondary" id="btn-btl-page-prev" ${pagedHand.currentPage <= 1 ? "disabled" : ""}>◀ 前のページ</button>
              <span class="card-page-indicator">${pagedHand.currentPage} / ${pagedHand.totalPages} ページ（配布枚数：${pagedHand.totalFreeCards}/${handDrawLimit}）</span>
              <button type="button" class="btn btn-small btn-secondary" id="btn-btl-page-next" ${pagedHand.currentPage >= pagedHand.totalPages ? "disabled" : ""}>次のページ ▶</button>
            </div>
          `}
        </div>
      </section>
    </div>
  `;

  if (!isVictory) {
    renderHandArcCards(dynamicRoot.querySelector("#battle-hand-cards"), pagedHand, selectedAlly, activePlan);
  }
  renderCardInspectorOverlay(selectedAlly);

  if (restoreKwFocus) {
    const input = dynamicRoot.querySelector("#btl-filter-kw");
    if (input) {
      input.focus();
      input.setSelectionRange(restoreKwFocus.start ?? input.value.length, restoreKwFocus.end ?? input.value.length);
    }
  }

  dynamicRoot.querySelectorAll(".sel-ally-deal-pref").forEach(sel => {
    sel.addEventListener("click", e => e.stopPropagation());
    sel.addEventListener("change", e => {
      const allyId = sel.dataset.prefAllyId;
      if (!allyId) return;
      setAllyDealPreference(allyId, e.target.value);
      renderBattleScreen();
    });
  });

  dynamicRoot.querySelector("#btn-battle-suspend")?.addEventListener("click", () => {
    isAnimatingTurn = false;
    saveSuspendedBattleRun();
    latestBattleCallbacks.onSuspended?.();
  });

  dynamicRoot.querySelector("#btn-retreat-endless")?.addEventListener("click", () => {
    if (!appState.runState?.isEndless) return;
    isAnimatingTurn = false;
    openEndlessCarryoverModal("エンドレス途中撤退", () => latestBattleCallbacks.onBattleDefeat?.());
  });

  dynamicRoot.querySelector("#btn-retreat-gold-endless")?.addEventListener("click", () => {
    if (!appState.runState?.isEndlessLike || appState.runState?.isEndless) return;
    if (!confirm("探索を終了してリザルトへ戻りますか？（これまでに獲得したゴールド・カード・装備は保持されます）")) return;
    isAnimatingTurn = false;
    appState.saveData.suspendedRun = null;
    persistSaveData();
    latestBattleCallbacks.onWaveCleared?.();
  });

  dynamicRoot.querySelector("#btn-proceed-victory")?.addEventListener("click", () => {
    isAnimatingTurn = false;
    proceedAfterWaveVictory();
  });

  dynamicRoot.querySelector("#btn-execute-turn")?.addEventListener("click", () => {
    if (isAnimatingTurn) return;
    if (ensureBattleVictoryIfEnemiesCleared()) {
      renderBattleScreen();
      proceedAfterWaveVictory();
      return;
    }
    if (appState.runState?.battleState?.status !== "ongoing") return;

    inspectedStackKey = null;
    isAnimatingTurn = true;
    const execBtn = dynamicRoot.querySelector("#btn-execute-turn");
    if (execBtn) execBtn.disabled = true;

    let turnResult;
    try {
      turnResult = executeBattleTurn();
    } catch (err) {
      console.error("executeBattleTurn failed:", err);
      isAnimatingTurn = false;
      const won = ensureBattleVictoryIfEnemiesCleared();
      renderBattleScreen();
      if (won) {
        proceedAfterWaveVictory();
      } else {
        alert("ターン処理中にエラーが発生しました。もう一度お試しください。");
      }
      return;
    }

    let outcome = turnResult?.outcome || "ongoing";
    const actionSteps = Array.isArray(turnResult?.actionSteps) ? turnResult.actionSteps : [];

    let finished = false;
    let safetyTimer = null;

    const finishOnce = () => {
      if (finished) return;
      finished = true;
      if (safetyTimer) clearTimeout(safetyTimer);
      isAnimatingTurn = false;

      if (outcome !== "wave_victory" && ensureBattleVictoryIfEnemiesCleared()) {
        outcome = "wave_victory";
      }

      renderBattleScreen();

      if (outcome === "wave_victory") {
        proceedAfterWaveVictory();
      } else if (outcome === "defeat" || outcome === "turn_limit_over") {
        if (outcome === "turn_limit_over") {
          alert(`制限ターン（${appState.runState?.battleState?.maxTurns || 3}T）を超過しました！`);
        }
        if (appState.runState?.isEndless) {
          openEndlessCarryoverModal("エンドレス終了：持ち帰りカード選択", () => latestBattleCallbacks.onBattleDefeat?.());
        } else {
          latestBattleCallbacks.onBattleDefeat?.();
        }
      }
    };

    const safetyMs = Math.max(5000, actionSteps.length * 1600 + 3000);
    safetyTimer = setTimeout(() => {
      if (!finished) {
        console.warn("Battle animation timed out; forcing turn completion.");
        finishOnce();
      }
    }, safetyMs);

    try {
      playSynchronizedBattleSequence(actionSteps, finishOnce);
    } catch (err) {
      console.error("playSynchronizedBattleSequence failed:", err);
      finishOnce();
    }
  });

  dynamicRoot.querySelector("#btn-act-basic")?.addEventListener("click", () => {
    if (!activePlan || !isOngoing) return;
    activePlan.skillCardUid = null;
    activePlan.fallbackAction = "basic";
    renderBattleScreen();
  });
  dynamicRoot.querySelector("#btn-act-guard")?.addEventListener("click", () => {
    if (!activePlan || !isOngoing) return;
    activePlan.skillCardUid = null;
    activePlan.fallbackAction = "guard";
    renderBattleScreen();
  });
  dynamicRoot.querySelector("#btn-act-clear-skill")?.addEventListener("click", () => {
    if (!activePlan) return;
    activePlan.skillCardUid = null;
    renderBattleScreen();
  });

  dynamicRoot.querySelectorAll(".btn-left-remove-buff, .btn-summary-remove-buff").forEach(btn => {
    btn.addEventListener("click", e => {
      e.stopPropagation();
      const uid = btn.dataset.buffUid;
      if (uid && runState.plannedBuffTargets) {
        delete runState.plannedBuffTargets[uid];
        renderBattleScreen();
      }
    });
  });
  dynamicRoot.querySelectorAll(".btn-summary-clear-skill").forEach(btn => {
    btn.addEventListener("click", e => {
      e.stopPropagation();
      const allyId = btn.dataset.allyId;
      if (allyId && runState.plannedActions[allyId]) {
        runState.plannedActions[allyId].skillCardUid = null;
        renderBattleScreen();
      }
    });
  });
  dynamicRoot.querySelectorAll(".applied-summary-row").forEach(row => {
    row.addEventListener("click", () => {
      const id = row.dataset.focusAllyId;
      if (id) {
        runState.selectedBattleAllyId = id;
        handFilterState.page = 1;
        handFilterState.focusedStackIdx = 0;
        inspectedStackKey = null;
        renderBattleScreen();
      }
    });
  });

  const switchAlly = id => {
    if (!id) return;
    runState.selectedBattleAllyId = id;
    handFilterState.page = 1;
    handFilterState.focusedStackIdx = 0;
    inspectedStackKey = null;
    renderBattleScreen();
  };

  dynamicRoot.querySelectorAll(".btn-left-select-ally, .btn-hand-ally-tab").forEach(b =>
    b.addEventListener("click", () => switchAlly(b.dataset.sbAllyId))
  );
  dynamicRoot.querySelectorAll(".btn-left-target-enemy").forEach(b => b.addEventListener("click", () => {
    if (!activePlan || !isOngoing) return;
    activePlan.targetEnemyUid = b.dataset.sbTargetEnemyUid;
    renderBattleScreen();
  }));
  dynamicRoot.querySelectorAll(".btn-left-target-ally").forEach(b => b.addEventListener("click", () => {
    if (!activePlan || !isOngoing) return;
    activePlan.targetAllyId = b.dataset.sbTargetAllyId;
    renderBattleScreen();
  }));

  dynamicRoot.querySelectorAll("#enemy-field .enemy-card").forEach(card => card.addEventListener("click", () => {
    const e = bs.enemies.find(item => item.uid === card.dataset.unitUid);
    if (e && isUnitAlive(e) && activePlan && isOngoing) {
      activePlan.targetEnemyUid = e.uid;
      renderBattleScreen();
    }
  }));
  dynamicRoot.querySelectorAll("#ally-field .ally-card").forEach(card => card.addEventListener("click", () => {
    const id = card.dataset.allyId;
    const a = bs.allies.find(item => item.allyId === id);
    if (!a || !isUnitAlive(a)) return;
    if (selectedAlly && runState.plannedActions[selectedAlly.allyId]?.skillCardUid) {
      const sk = resolveCard(saveData.ownedCards.find(c => c.uid === runState.plannedActions[selectedAlly.allyId].skillCardUid));
      if (sk?.targetType === "ally") runState.plannedActions[selectedAlly.allyId].targetAllyId = id;
    }
    switchAlly(id);
  }));

  dynamicRoot.querySelector("#btl-filter-kw")?.addEventListener("input", e => {
    handFilterState.keyword = e.target.value;
    handFilterState.page = 1;
    handFilterState.focusedStackIdx = 0;
    renderBattleScreen();
  });
  const bindSelect = (id, key) => {
    dynamicRoot.querySelector(id)?.addEventListener("change", e => {
      handFilterState[key] = e.target.value;
      handFilterState.page = 1;
      handFilterState.focusedStackIdx = 0;
      renderBattleScreen();
    });
  };
  bindSelect("#btl-filter-type", "cardType");
  bindSelect("#btl-filter-cat", "skillCategory");
  bindSelect("#btl-filter-tgt", "targetType");
  bindSelect("#btl-filter-rarity", "rarity");
  bindSelect("#btl-filter-elem", "element");
  bindSelect("#btl-filter-plus", "plusStat");
  bindSelect("#btl-filter-minus", "minusStat");
  bindSelect("#btl-filter-mtype", "minusType");
  bindSelect("#btl-filter-fusion", "fusionFilter");
  bindSelect("#btl-filter-sort", "sortBy");

  dynamicRoot.querySelector("#btn-btl-filter-reset")?.addEventListener("click", () => {
    Object.assign(handFilterState, {
      keyword: "", cardType: "all", rarity: "all", element: "all",
      plusStat: "all", minusStat: "all", minusType: "all",
      skillCategory: "all", targetType: "all", fusionFilter: "all",
      sortBy: "default", page: 1, focusedStackIdx: 0
    });
    renderBattleScreen();
  });
  dynamicRoot.querySelector("#btn-btl-page-prev")?.addEventListener("click", () => {
    if (handFilterState.page > 1) { handFilterState.page -= 1; renderBattleScreen(); }
  });
  dynamicRoot.querySelector("#btn-btl-page-next")?.addEventListener("click", () => {
    if (handFilterState.page < pagedHand.totalPages) { handFilterState.page += 1; renderBattleScreen(); }
  });
}

function renderHandArcCards(fanEl, paged, selectedAlly, activePlan) {
  if (!fanEl) return;
  const { runState } = appState;
  const bs = runState.battleState;

  fanEl.innerHTML = "";
  fanEl.classList.remove("mode-mouse", "mode-keyboard");
  fanEl.classList.add(handInputMode === "keyboard" ? "mode-keyboard" : "mode-mouse");

  if (paged.slice.length === 0) {
    fanEl.innerHTML = `<p class="sub-text" style="text-align:center; padding-top:120px;">このキャラの今ターン手札はありません（基本攻撃・防御で戦えます）。</p>`;
    return;
  }

  const total = paged.slice.length;
  const centerIdx = (total - 1) / 2;
  const angleStep = total <= 1 ? 0 : Math.min(3.2, 24 / (total - 1));
  const xStep = total <= 1 ? 0 : Math.min(124, 780 / (total - 1));
  const aliveAllies = bs.allies.filter(isUnitAlive);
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

    const isSelected = myCount > 0 || isAssignedSkill;
    const targetAllyObj = aliveAllies.find(a => a.allyId === activeTargetId);
    const targetLabel = targetAllyObj ? shortAllyName(targetAllyObj.name) : "";

    slot.className = `hand-arc-slot hand-card-toggleable ${handInputMode === "keyboard" && idx === handFilterState.focusedStackIdx ? "is-key-focused" : ""} ${isSelected ? "is-selected-card" : ""}`;
    slot.style.setProperty("--arc-x", `${Math.round(offset * xStep)}px`);
    slot.style.setProperty("--arc-y", `${Math.round(offset * offset * (total <= 4 ? 3 : 1.6))}px`);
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

    const visualWrap = document.createElement("div");
    visualWrap.className = "hand-arc-visual";
    const statusLabel = isAssignedSkill
      ? `✓ 技セット中（再クリック解除）`
      : myCount > 0
        ? `✓ ${targetLabel}へ${myCount}枚（再クリック解除）`
        : "";
    const cardEl = createCardElement(rc, {
      stackCount: stack.items.length,
      statusLabel
    });
    cardEl.style.cursor = "pointer";
    cardEl.title = isSelected
      ? "クリックでこのカードの使用をキャンセル"
      : `クリックで「${targetLabel}」に使用`;

    // カード本体クリックでそのまま使用 / 選択中ならキャンセル
    cardEl.addEventListener("click", () => {
      if (isAnimatingTurn || !selectedAlly || bs.status !== "ongoing") return;
      const res = isBuff
        ? toggleBuffStack(stack, activeTargetId)
        : toggleSkillStack(stack, selectedAlly.allyId);
      if (!res.ok && res.reason === "limit_reached") {
        alert(`今ターンのバフ消費上限（${bs.consumeCardLimitTotal}枚）に達しています。`);
      }
      renderBattleScreen();
    });
    visualWrap.appendChild(cardEl);
    slot.appendChild(visualWrap);

    const ctrlBar = document.createElement("div");
    ctrlBar.className = "hand-card-qty-bar";

    if (isBuff) {
      const allyOpts = aliveAllies.map(a =>
        `<option value="${a.allyId}" ${a.allyId === activeTargetId ? "selected" : ""}>先:${shortAllyName(a.name)}</option>`
      ).join("");
      const maxAllow = Math.min(stack.items.length, myCount + Math.max(0, bs.consumeCardLimitTotal - getTotalPlannedBuffCount()));
      ctrlBar.innerHTML = `
        <div class="hand-card-bar-top">
          <button type="button" class="btn btn-small ${myCount > 0 ? "btn-danger" : "btn-primary"} btn-quick-toggle" style="padding:1px 6px; font-size:0.66rem;">
            ${myCount > 0 ? "解除" : "使う"}
          </button>
          <div class="hand-qty-stepper">
            <button type="button" class="hand-qty-btn btn-qty-minus" ${myCount <= 0 ? "disabled" : ""}>−</button>
            <input type="number" class="hand-qty-input" min="0" max="${maxAllow}" value="${myCount}" />
            <button type="button" class="hand-qty-btn btn-qty-plus" ${myCount >= maxAllow ? "disabled" : ""}>＋</button>
          </div>
          <button type="button" class="btn btn-small btn-secondary btn-open-insp" style="padding:1px 5px; font-size:0.64rem;" title="詳細確認">詳細</button>
        </div>
        <select class="hand-target-select">${allyOpts}</select>
      `;
      ctrlBar.querySelector(".btn-quick-toggle").addEventListener("click", () => {
        if (isAnimatingTurn || bs.status !== "ongoing") return;
        const res = toggleBuffStack(stack, activeTargetId);
        if (!res.ok && res.reason === "limit_reached") {
          alert(`今ターンのバフ消費上限（${bs.consumeCardLimitTotal}枚）に達しています。`);
        }
        renderBattleScreen();
      });
      ctrlBar.querySelector(".btn-qty-minus").addEventListener("click", () => {
        if (isAnimatingTurn || bs.status !== "ongoing") return;
        setBuffStackCount(stack, activeTargetId, myCount - 1);
        renderBattleScreen();
      });
      ctrlBar.querySelector(".btn-qty-plus").addEventListener("click", () => {
        if (isAnimatingTurn || bs.status !== "ongoing") return;
        setBuffStackCount(stack, activeTargetId, myCount + 1);
        renderBattleScreen();
      });
      ctrlBar.querySelector(".hand-qty-input").addEventListener("change", e => {
        if (isAnimatingTurn || bs.status !== "ongoing") return;
        setBuffStackCount(stack, activeTargetId, e.target.value);
        renderBattleScreen();
      });
      ctrlBar.querySelector(".hand-target-select").addEventListener("change", e => {
        if (isAnimatingTurn || bs.status !== "ongoing") return;
        setBuffStackCount(stack, e.target.value, Math.max(1, myCount || 1));
        renderBattleScreen();
      });
      ctrlBar.querySelector(".btn-open-insp").addEventListener("click", () => {
        inspectedStackKey = stack.key;
        renderBattleScreen();
      });
    } else {
      ctrlBar.innerHTML = `
        <div class="hand-card-bar-top" style="justify-content:space-between; gap:4px;">
          <button type="button" class="btn btn-small ${isAssignedSkill ? "btn-danger" : "btn-primary"} btn-quick-skill-toggle" style="flex:1; padding:2px 6px; font-size:0.68rem;">
            ${isAssignedSkill ? "使用キャンセル" : `${shortAllyName(selectedAlly?.name)}にセット`}
          </button>
          <button type="button" class="btn btn-small btn-secondary btn-open-insp" style="padding:2px 6px; font-size:0.66rem;" title="詳細確認">詳細</button>
        </div>
      `;
      ctrlBar.querySelector(".btn-quick-skill-toggle").addEventListener("click", () => {
        if (isAnimatingTurn || !selectedAlly || bs.status !== "ongoing") return;
        toggleSkillStack(stack, selectedAlly.allyId);
        renderBattleScreen();
      });
      ctrlBar.querySelector(".btn-open-insp").addEventListener("click", () => {
        inspectedStackKey = stack.key;
        renderBattleScreen();
      });
    }

    slot.appendChild(ctrlBar);
    fanEl.appendChild(slot);
  });
}

function renderCardInspectorOverlay(selectedAlly) {
  const overlay = ensureBattleOverlayElements();
  const inspector = document.getElementById("battle-card-inspector");
  if (!overlay || !inspector) return;
  const bs = appState.runState?.battleState;
  if (!inspectedStackKey || !selectedAlly || bs?.status !== "ongoing") {
    overlay.classList.add("hidden");
    inspector.innerHTML = "";
    return;
  }

  const stack = getCurrentPagedHandStacks(selectedAlly.allyId).slice.find(st => st.key === inspectedStackKey);
  if (!stack) {
    inspectedStackKey = null;
    overlay.classList.add("hidden");
    return;
  }

  const { runState } = appState;
  const rc = stack.representative;
  const isBuff = rc.cardType === "battle";
  const aliveAllies = bs.allies.filter(isUnitAlive);
  const aliveEnemies = bs.enemies.filter(isUnitAlive);
  const meta = getSkillCardMeta(rc);
  const mKind = getMinusEffectKind(rc);
  const mLabels = { none: "なし", percent: "割合弱体化", small_mult: "小数負乗算", large_mult: "1超負乗算" };

  const specSummaryHtml = meta
    ? `<div class="insp-spec-box">
         <div><strong>区分：</strong>${meta.categoryLabel}</div>
         <div><strong>対象：</strong>${meta.targetLabel}</div>
         <div><strong>効果：</strong><span style="color:#4ade80;">${rc.plusText}</span></div>
         ${rc.minusText ? `<div><strong>補足：</strong>${rc.minusText}</div>` : ""}
       </div>`
    : `<div class="insp-spec-box">
         <div><strong>プラス効果：</strong><span style="color:#4ade80;">${rc.plusText}</span></div>
         <div><strong>マイナス効果：</strong>${rc.minusText}（${mLabels[mKind] || "なし"}）</div>
       </div>`;

  let controlsHtml = "";
  if (isBuff) {
    const buffMap = runState.plannedBuffTargets || {};
    const assigned = stack.items.filter(it => buffMap[it.uid]);
    const currentCnt = assigned.length;
    const currentTarget = assigned[0] ? buffMap[assigned[0].uid] : selectedAlly.allyId;
    const maxAllow = Math.min(stack.items.length, currentCnt + Math.max(0, bs.consumeCardLimitTotal - getTotalPlannedBuffCount()));

    controlsHtml = `
      <div style="display:flex; flex-direction:column; gap:8px; margin-top:10px;">
        <label style="font-size:0.84rem;">付与する味方:
          <select id="insp-buff-target" style="padding:5px; background:#020617; color:#7dd3fc; border:1px solid #475569; border-radius:6px;">
            ${aliveAllies.map(a => `<option value="${a.allyId}" ${a.allyId === currentTarget ? "selected" : ""}>${a.name}</option>`).join("")}
          </select>
        </label>
        <label style="font-size:0.84rem;">使用枚数（最大 ${maxAllow} 枚）:
          <input id="insp-buff-qty" type="number" min="1" max="${Math.max(1, maxAllow)}" value="${Math.max(1, currentCnt || 1)}" style="width:68px; padding:5px; background:#020617; color:#fde047; border:1px solid #475569; border-radius:6px; font-weight:800;" />
        </label>
        <div style="display:flex; gap:8px; justify-content:center; flex-wrap:wrap;">
          <button type="button" id="btn-insp-use" class="btn btn-primary" ${maxAllow <= 0 ? "disabled" : ""}>✅ このカードを使う</button>
          <button type="button" id="btn-insp-unuse" class="btn btn-danger">✖ 使わない（解除）</button>
        </div>
      </div>
    `;
  } else {
    const uids = new Set(stack.items.map(it => it.uid));
    const currentUser = aliveAllies.find(a => uids.has(runState.plannedActions[a.allyId]?.skillCardUid)) || selectedAlly;
    const isCurrentlyUsed = uids.has(runState.plannedActions[currentUser.allyId]?.skillCardUid);
    const needEnemyTarget = rc.targetType === "single_enemy";
    const needAllyTarget = rc.targetType === "ally";

    controlsHtml = `
      <div style="display:flex; flex-direction:column; gap:8px; margin-top:10px;">
        <label style="font-size:0.84rem;">使うキャラ:
          <select id="insp-skill-user" style="padding:5px; background:#020617; color:#7dd3fc; border:1px solid #475569; border-radius:6px;">
            ${aliveAllies.map(a => `<option value="${a.allyId}" ${a.allyId === currentUser.allyId ? "selected" : ""}>${a.name}</option>`).join("")}
          </select>
        </label>
        ${needEnemyTarget ? `
          <label style="font-size:0.84rem;">攻撃対象:
            <select id="insp-skill-target" style="padding:5px; background:#020617; color:#fda4af; border:1px solid #475569; border-radius:6px;">
              ${aliveEnemies.map(e => `<option value="${e.uid}" ${e.uid === runState.plannedActions[currentUser.allyId]?.targetEnemyUid ? "selected" : ""}>${e.name}</option>`).join("")}
            </select>
          </label>
        ` : needAllyTarget ? `
          <label style="font-size:0.84rem;">回復対象:
            <select id="insp-skill-target" style="padding:5px; background:#020617; color:#6ee7b7; border:1px solid #475569; border-radius:6px;">
              ${aliveAllies.map(a => `<option value="${a.allyId}" ${a.allyId === runState.plannedActions[currentUser.allyId]?.targetAllyId ? "selected" : ""}>${a.name}</option>`).join("")}
            </select>
          </label>
        ` : ""}
        <div style="display:flex; gap:8px; justify-content:center; flex-wrap:wrap;">
          <button type="button" id="btn-insp-use" class="btn btn-primary">✅ このカードを使う${isCurrentlyUsed ? "（更新）" : ""}</button>
          <button type="button" id="btn-insp-unuse" class="btn btn-danger">✖ 使わない（解除）</button>
        </div>
      </div>
    `;
  }

  overlay.classList.remove("hidden");
  inspector.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
      <strong>カード詳細・使用選択</strong>
      <button type="button" id="btn-close-insp" class="btn btn-small btn-secondary">閉じる</button>
    </div>
    <div id="insp-preview" style="display:flex; justify-content:center;"></div>
    ${specSummaryHtml}
    ${controlsHtml}
  `;
  inspector.querySelector("#insp-preview").appendChild(createCardElement(rc, { stackCount: stack.items.length }));

  inspector.querySelector("#btn-close-insp")?.addEventListener("click", () => {
    inspectedStackKey = null;
    renderBattleScreen();
  });
  inspector.querySelector("#btn-insp-use")?.addEventListener("click", () => {
    if (isBuff) {
      const targetId = inspector.querySelector("#insp-buff-target")?.value || selectedAlly.allyId;
      const qty = Math.max(1, Number(inspector.querySelector("#insp-buff-qty")?.value || 1));
      setBuffStackCount(stack, targetId, qty);
    } else {
      const userId = inspector.querySelector("#insp-skill-user")?.value || selectedAlly.allyId;
      const tgt = inspector.querySelector("#insp-skill-target")?.value;
      let res = assignSkillStackToAlly(stack, userId);
      if (!res.ok && res.reason === "no_free_item") {
        clearSkillStackFromAllies(stack);
        res = assignSkillStackToAlly(stack, userId);
      }
      if (tgt && runState.plannedActions[userId]) {
        if (rc.targetType === "single_enemy") runState.plannedActions[userId].targetEnemyUid = tgt;
        else if (rc.targetType === "ally") runState.plannedActions[userId].targetAllyId = tgt;
      }
      runState.selectedBattleAllyId = userId;
    }
    inspectedStackKey = null;
    renderBattleScreen();
  });
  inspector.querySelector("#btn-insp-unuse")?.addEventListener("click", () => {
    if (isBuff) setBuffStackCount(stack, selectedAlly.allyId, 0);
    else clearSkillStackFromAllies(stack);
    inspectedStackKey = null;
    renderBattleScreen();
  });
}