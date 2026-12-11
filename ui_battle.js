// ==========================================
// ui_battle.js : バトル画面UI（行動順・ダメージ実況・バフデバフ・円弧手札・キーボード操作）
// ==========================================

import {
  ELEMENT_LABELS,
  CATEGORY_LABELS,
  STAT_LABELS,
  MULTIPLY_STAT_LABELS,
  resolveCard,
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

import { formatWeaponStats } from "./weapon.js";
import {
  computeBattleTurnProfile,
  executeBattleTurn,
  getPredictedTurnOrder
} from "./battle.js";

import {
  appState,
  persistSaveData,
  getAllEquippedCardUids,
  getPlannedConsumeMap,
  getAllyPlannedTempCards,
  getShortAllyName
} from "./state.js";

let isOverlayBackgroundBound = false;
let isKeyboardNavBound = false;

/**
 * 装備されていない所持カード（＝手札）の一覧を取得
 */
function getCurrentHandCards() {
  const { saveData } = appState;
  if (!saveData) return [];
  const equippedUids = getAllEquippedCardUids();
  return saveData.ownedCards.filter(c => !equippedUids.includes(c.uid));
}

/**
 * キーボード操作（← → で手札移動、Enter/Space で詳細表示＆消費切替、Esc で閉じる）
 */
function bindBattleKeyboardNavigation() {
  if (isKeyboardNavBound) return;
  isKeyboardNavBound = true;

  window.addEventListener("keydown", e => {
    const battleScreen = document.getElementById("screen-battle");
    if (!battleScreen || !battleScreen.classList.contains("active")) return;

    // 汎用モーダルやフォーム要素操作中は干渉しない
    const modalOverlay = document.getElementById("modal-overlay");
    if (modalOverlay && !modalOverlay.classList.contains("hidden")) return;
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;

    const { runState } = appState;
    if (!runState || !runState.battleState) return;

    const handCards = getCurrentHandCards();
    if (handCards.length === 0) return;

    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const total = handCards.length;
      const curIdx = Math.max(
        0,
        Math.min(runState.focusedHandIndex ?? 0, total - 1)
      );
      const delta = e.key === "ArrowLeft" ? -1 : 1;
      const nextIdx = (curIdx + delta + total) % total;

      runState.focusedHandIndex = nextIdx;

      // 詳細オーバーレイが開いている最中なら、隣のカードの詳細へそのまま切替
      if (runState.inspectedHandCardUid) {
        runState.inspectedHandCardUid = handCards[nextIdx].uid;
      }

      renderBattleHandStrip();
      renderBattleCardInspector();
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const total = handCards.length;
      const curIdx = Math.max(
        0,
        Math.min(runState.focusedHandIndex ?? 0, total - 1)
      );
      const targetCard = handCards[curIdx];
      if (!targetCard) return;

      if (!runState.inspectedHandCardUid) {
        // 詳細画面を開く
        runState.inspectedHandCardUid = targetCard.uid;
        renderBattleHandStrip();
        renderBattleCardInspector();
      } else {
        // 詳細画面が既に開いていれば「このカードを消費する」チェックを切り替え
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
export function renderBattleScreen() {
  const { runState } = appState;
  const bs = runState?.battleState;
  if (!bs) return;

  bindBattleKeyboardNavigation();

  if (!isOverlayBackgroundBound) {
    const overlay = document.getElementById("battle-card-overlay");
    overlay?.addEventListener("click", e => {
      if (e.target === overlay) {
        closeCardInspectorOverlay();
      }
    });

    document
      .getElementById("btn-open-focused-card")
      ?.addEventListener("click", () => {
        const handCards = getCurrentHandCards();
        if (handCards.length === 0) return;
        const idx = Math.max(
          0,
          Math.min(appState.runState.focusedHandIndex ?? 0, handCards.length - 1)
        );
        appState.runState.inspectedHandCardUid = handCards[idx].uid;
        renderBattleHandStrip();
        renderBattleCardInspector();
      });

    isOverlayBackgroundBound = true;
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

  // 1ターンに1キャラあたり3枚までの消費カウンターを表示
  const selectedPlan = runState.plannedActions[runState.selectedBattleAllyId];
  const selectedAllyUsed = selectedPlan?.tempCardUids?.length || 0;
  const limitPerAlly = bs.consumeCardLimitPerAlly || 3;
  document.getElementById("battle-consume-used").textContent = selectedAllyUsed;
  document.getElementById("battle-consume-max").textContent = limitPerAlly;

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
 * 技の打つ順番（速度順タイムラインバー）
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
 * 誰が何にどんなダメージを与えたかの直前ターン実況パネル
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
        各キャラの技と消費手札（1キャラ毎ターン3枚まで）を選んで「ターン実行」を押すと、誰が・誰に・何属性の何ダメージを与えたかがここに表示されます。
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
 * 左サイドバー（キャラクター一覧＋選択キャラのバフ・デバフ・装備・4つの技）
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

  const limitPerAlly = bs.consumeCardLimitPerAlly || 3;

  // 1. パーティーメンバー一覧ボタン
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
          技: ${plannedSkill ? plannedSkill.name : "-"} ／ 消費札: <strong>${consumeCount}/${limitPerAlly}枚</strong>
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

  // 2. 選択中キャラクターの詳細情報
  const selectedAlly = bs.allies.find(a => a.allyId === runState.selectedBattleAllyId);
  if (!selectedAlly) {
    detailPanel.innerHTML = `<p class="sub-text">キャラクターを選択してください。</p>`;
    return;
  }

  const plan = runState.plannedActions[selectedAlly.allyId];
  const tempCards = getAllyPlannedTempCards(selectedAlly.allyId);
  const preview = computeBattleTurnProfile(selectedAlly, tempCards);
  const hpPct = Math.max(0, Math.round((selectedAlly.currentHp / selectedAlly.maxHp) * 100));

  // 同種負乗算ごとの符号状態バッジ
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

  // 現在のバフ・デバフ一覧の組み立て
  const buffItems = [...preview.buffs];
  if (selectedAlly.tempModifiers.physAtk > 1) {
    buffItems.push({
      source: "技バフ",
      text: `物攻・特攻 ×${selectedAlly.tempModifiers.physAtk}（戦闘中強化）`
    });
  }
  if (selectedAlly.tempModifiers.physDef > 1) {
    buffItems.push({
      source: "技バフ",
      text: `物防・特防 ×${selectedAlly.tempModifiers.physDef}（戦闘中強化）`
    });
  }
  if (selectedAlly.tempModifiers.speed > 0) {
    buffItems.push({
      source: "技バフ",
      text: `速度 +${selectedAlly.tempModifiers.speed}（戦闘中強化）`
    });
  }

  const buffsHtml =
    buffItems.length > 0
      ? buffItems
          .map(
            b =>
              `<div class="buff-tag"><strong>[${b.source}]</strong> ${b.text}</div>`
          )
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

  const weaponHtml = selectedAlly.weaponMaster
    ? `<div class="detail-chip">
        <strong>${selectedAlly.weaponMaster.name}</strong> (${ELEMENT_LABELS[selectedAlly.weaponMaster.element]} / ${selectedAlly.weaponMaster.rarity})
        <div class="sub-text" style="margin:2px 0 0 0; font-size:0.74rem;">${formatWeaponStats(selectedAlly.weaponMaster)}</div>
      </div>`
    : `<div class="sub-text" style="margin:0;">武器なし</div>`;

  const equippedCardsHtml =
    selectedAlly.equippedCardMasters.length > 0
      ? selectedAlly.equippedCardMasters
          .map(
            c => `<div class="detail-chip">
              ${getElementBadgeHtml(c.element)} <strong>${c.name}</strong>
              <span class="sub-text" style="margin:0; font-size:0.72rem;">(${CATEGORY_LABELS[c.category]})</span>
              <div style="font-size:0.73rem; color:var(--plus-color);">${formatPlusText(c.plus)}</div>
              <div style="font-size:0.73rem; color:${c.minus.type === "multiply" ? "var(--minus-multiply-color)" : "var(--minus-percent-color)"};">${formatMinusText(c.minus)}</div>
            </div>`
          )
          .join("")
      : `<div class="sub-text" style="margin:0;">装着中の装備カードなし</div>`;

  const tempCardsHtml =
    tempCards.length > 0
      ? tempCards
          .map(inst => {
            const m = resolveCard(inst);
            return `<div class="detail-chip" style="display:flex; justify-content:space-between; align-items:center; border-color:var(--accent);">
              <span>${getElementBadgeHtml(m.element)} <strong>${m.name}</strong></span>
              <button class="btn btn-small btn-danger btn-uncheck-temp" data-uid="${inst.uid}">解除</button>
            </div>`;
          })
          .join("")
      : `<div class="sub-text" style="margin:0;">なし（下の手札から選択＆チェック）</div>`;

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
      <h4>消費予定の手札カード (${tempCards.length}/${limitPerAlly}枚)</h4>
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
      <h4>装備武器 ＆ 装着カード</h4>
      <div class="detail-chip-list">
        ${weaponHtml}
        ${equippedCardsHtml}
      </div>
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
  const limitPerAlly = bs.consumeCardLimitPerAlly || 3;

  // 敵フィールド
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

  // 前衛（非補助役）が生存しているか判定（補助役のターゲット保護表示用）
  const hasFrontlineAlive = bs.allies.some(
    a => a.currentHp > 0 && !getRoleMaster(a.role).isBacklineProtected
  );

  // 味方フィールド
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
        <span style="color:var(--accent); font-weight:bold;">消費札: ${tempCards.length}/${limitPerAlly}枚</span>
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
 * 中央下：少し高めに配置された円弧（扇形）手札エリア（キーボード選択対応）
 */
function renderBattleHandStrip() {
  const { runState } = appState;
  const bs = runState.battleState;
  const selectedAlly = bs.allies.find(a => a.allyId === runState.selectedBattleAllyId);

  document.getElementById("hand-target-ally-name").textContent = selectedAlly
    ? selectedAlly.name
    : "未選択";

  const handCards = getCurrentHandCards();
  document.getElementById("hand-count-badge").textContent = `手札: ${handCards.length} 枚`;

  const openFocusedBtn = document.getElementById("btn-open-focused-card");
  if (openFocusedBtn) openFocusedBtn.disabled = handCards.length === 0;

  const fanContainer = document.getElementById("battle-hand-cards");
  fanContainer.innerHTML = "";

  if (handCards.length === 0) {
    runState.focusedHandIndex = 0;
    fanContainer.innerHTML = `<p class="sub-text" style="margin:auto; padding-bottom:90px;">消費できる手札カードがありません（装備していない所持カードがここに並びます）。</p>`;
    return;
  }

  // 手札枚数が変化したときにインデックスが範囲外にならないよう補正
  if (
    typeof runState.focusedHandIndex !== "number" ||
    runState.focusedHandIndex < 0
  ) {
    runState.focusedHandIndex = 0;
  } else if (runState.focusedHandIndex >= handCards.length) {
    runState.focusedHandIndex = handCards.length - 1;
  }

  const consumeMap = getPlannedConsumeMap();
  const total = handCards.length;
  const centerIdx = (total - 1) / 2;

  const overlapPx =
    total <= 4
      ? -12
      : total <= 7
      ? -34
      : total <= 11
      ? -58
      : -Math.min(112, 58 + (total - 11) * 5);

  const spreadFactor = Math.min(1, (total - 1) / 5);

  handCards.forEach((cardInst, index) => {
    const assignedAllyId = consumeMap.get(cardInst.uid) || null;
    const assignedAlly = assignedAllyId
      ? bs.allies.find(a => a.allyId === assignedAllyId)
      : null;
    const isInspected = runState.inspectedHandCardUid === cardInst.uid;
    const isKeyboardFocused = runState.focusedHandIndex === index;

    const norm = total > 1 ? (index - centerIdx) / centerIdx : 0;
    const angleDeg = Math.round(norm * 26 * spreadFactor * 10) / 10;
    const dropPx = Math.round(norm * norm * 62 * spreadFactor);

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
 * 真ん中の画面に上からかぶさるカード詳細オーバーレイ（1キャラ毎ターン3枚＆同種負乗算プレビュー対応）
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

  // 1キャラあたりの今ターン消費枚数制限（3枚）で判定
  const limitPerAlly = bs.consumeCardLimitPerAlly || 3;
  const selectedAllyCount = selectedAlly
    ? runState.plannedActions[selectedAlly.allyId]?.tempCardUids?.length || 0
    : 0;
  const isAllyAtLimit = !isChecked && selectedAllyCount >= limitPerAlly;
  const isTargetDead = !isChecked && (!selectedAlly || selectedAlly.currentHp <= 0);
  const checkboxDisabled = isAllyAtLimit || isTargetDead;

  const checkAlly = assignedAlly || selectedAlly;
  const isElemMatch =
    checkAlly && checkAlly.element !== "none" && card.element === checkAlly.element;

  const plusDetail = buildDetailedPlusDescription(card.plus, isElemMatch);
  const minusDetail = buildDetailedMinusDescription(card.minus);

  // 同種の負乗算プレビュー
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

    const actionWord = isChecked ? "チェックを外すと" : "消費すると";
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

  let checkboxLabel = "このカードを消費する";
  if (isChecked) {
    checkboxLabel = `消費する（適用先: ${getShortAllyName(assignedAlly.name)}）※Enterまたはクリックで解除`;
  } else if (isAllyAtLimit) {
    checkboxLabel = `${getShortAllyName(selectedAlly.name)} の今ターン消費上限 (${limitPerAlly}枚) に達しています`;
  } else if (isTargetDead) {
    checkboxLabel = "選択中キャラは戦闘不能です";
  } else if (selectedAlly) {
    checkboxLabel = `このカードを消費する（適用先: ${getShortAllyName(selectedAlly.name)} / ${selectedAllyCount + 1}枚目）`;
  }

  inspector.innerHTML = `
    <div class="inspector-header">
      <div>
        <div style="display:flex; align-items:center; gap:6px; margin-bottom:4px;">
          ${getElementBadgeHtml(card.element)}
          <span class="card-category">${CATEGORY_LABELS[card.category]} / ${card.rarity}</span>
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

    <div class="sub-text" style="margin:0; text-align:center; font-size:0.76rem;">
      ⌨ <strong>← →</strong> で隣のカードへ移動 ／ <strong>Enter</strong> で消費チェック切替 ／ <strong>Esc</strong> で閉じる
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
      if ((targetPlan.tempCardUids?.length || 0) >= limitPerAlly) return;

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
}

function buildDetailedPlusDescription(plus, isElemMatch) {
  const statName = STAT_LABELS[plus.stat] || "";
  switch (plus.type) {
    case "statMult": {
      const effectiveVal = isElemMatch
        ? Math.round((1 + (plus.value - 1) * 1.25) * 100) / 100
        : plus.value;
      return `このターン、${statName}を ${effectiveVal}倍 に強化します。`;
    }
    case "statFlat": {
      const effectiveVal = isElemMatch ? Math.round(plus.value * 1.25) : plus.value;
      return `このターン、${statName}に +${effectiveVal} を加算します。`;
    }
    case "damageBonus": {
      const effectiveVal = isElemMatch
        ? Math.round((1 + (plus.value - 1) * 1.25) * 100) / 100
        : plus.value;
      return `このターンの最終与ダメージを ${effectiveVal}倍 に引き上げます。`;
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
    return `このターン、${statName}が ${Math.abs(minus.value)}% 低下します。`;
  }
  if (minus.type === "multiply") {
    const kindLabel = MULTIPLY_STAT_LABELS[minus.stat] || "最終攻撃";
    return `【${kindLabel}負乗算】×(${minus.value})。同じ「${kindLabel}負乗算」同士が偶数枚揃ったときだけ「負×負＝正」でプラス倍率に反転します（別の種類の負乗算とは掛け合わさりません）。`;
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
 * ターン実行（各キャラ最大3枚までの消費カードを消費して行動順どおりに実行）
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

    // 1ターンごとのリセットなので次ターンにはまた各キャラ3枚まで使用可能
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
    setTimeout(() => {
      if (onBattleFailed) onBattleFailed();
    }, 950);
  }
}
