// ==========================================
// ui_battle.js : バトル画面UI（左サイドバー・円弧手札・中央オーバーレイ詳細＆消費チェック）
// ==========================================

import {
  ELEMENT_LABELS,
  CATEGORY_LABELS,
  STAT_LABELS,
  resolveCard,
  formatPlusText,
  formatMinusText,
  createCardElement
} from "./card.js";

import { getSkillMaster, getElementBadgeHtml } from "./character.js";
import { formatWeaponStats } from "./weapon.js";
import { computeBattleTurnProfile, executeBattleTurn } from "./battle.js";
import {
  appState,
  persistSaveData,
  getAllEquippedCardUids,
  getPlannedConsumeMap,
  getAllyPlannedTempCards,
  getShortAllyName
} from "./state.js";

let isOverlayBackgroundBound = false;

export function renderBattleScreen() {
  const { runState } = appState;
  const bs = runState?.battleState;
  if (!bs) return;

  if (!isOverlayBackgroundBound) {
    const overlay = document.getElementById("battle-card-overlay");
    overlay?.addEventListener("click", e => {
      if (e.target === overlay) {
        closeCardInspectorOverlay();
      }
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

  const consumeMap = getPlannedConsumeMap();
  document.getElementById("battle-consume-used").textContent =
    bs.consumedCardsCount + consumeMap.size;
  document.getElementById("battle-consume-max").textContent = bs.consumeCardLimit;

  const execBtn = document.getElementById("btn-execute-turn");
  if (execBtn) execBtn.disabled = bs.status !== "ongoing";

  renderBattleSidebar();
  renderBattleArenaFields();
  renderBattleHandStrip();
  renderBattleCardInspector();
  renderBattleLogBox();
}

function closeCardInspectorOverlay() {
  if (!appState.runState) return;
  appState.runState.inspectedHandCardUid = null;
  renderBattleHandStrip();
  renderBattleCardInspector();
}

/**
 * 左サイドバー（キャラクター一覧ボタン＋選択キャラの詳細・装備・4つの技）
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
    : `ログ(${bs.logs.length})`;

  if (runState.isLogViewOpen) {
    partyDrawer.classList.add("hidden");
    detailPanel.classList.add("hidden");
    logDrawer.classList.remove("hidden");
    return;
  }

  logDrawer.classList.add("hidden");
  detailPanel.classList.remove("hidden");
  partyDrawer.classList.toggle("hidden", !runState.isPartyDrawerOpen);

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
        <div class="sub-text" style="margin:2px 0 0 0; font-size:0.74rem;">
          技: ${plannedSkill ? plannedSkill.name : "-"} ${consumeCount > 0 ? `/ 消費:${consumeCount}枚` : ""}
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
  const hpPct = Math.max(0, Math.round((selectedAlly.currentHp / selectedAlly.maxHp) * 100));

  let signHtml = `<span class="sub-text" style="margin:0;">マイナス乗算なし (×1.0)</span>`;
  if (preview.signState.multiplyCount > 0) {
    if (preview.signState.isFlippedPositive) {
      signHtml = `<span class="sign-badge sign-positive-flipped">符号反転成功: +${preview.signState.multiplier}倍</span>`;
    } else {
      signHtml = `<span class="sign-badge sign-negative">負符号(危険): ${preview.signState.multiplier}倍</span>`;
    }
  }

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

  const recentLogs = bs.lastTurnLogs.slice(-3);

  detailPanel.innerHTML = `
    <div class="detail-block">
      <div class="unit-header" style="margin-bottom:4px;">
        <div>
          ${getElementBadgeHtml(selectedAlly.element)}
          <strong>${selectedAlly.name}</strong>
        </div>
      </div>
      <div class="hp-bar-bg">
        <div class="hp-bar-fill" style="width:${hpPct}%;"></div>
      </div>
      <div style="display:flex; justify-content:space-between; font-size:0.78rem; margin-bottom:6px;">
        <span>HP: <strong>${selectedAlly.currentHp}</strong> / ${selectedAlly.maxHp}</span>
        <span>一致シナジー: <strong>×${preview.synergy.synergyMultiplier}</strong></span>
      </div>
      <div style="margin-bottom:8px;">${signHtml}</div>

      <div class="stat-grid" style="margin-bottom:0;">
        <div>物攻: <strong>${Math.round(preview.stats.physAtk * selectedAlly.tempModifiers.physAtk)}</strong></div>
        <div>物防: <strong>${Math.round(preview.stats.physDef * selectedAlly.tempModifiers.physDef)}</strong></div>
        <div>速度: <strong>${preview.stats.speed + selectedAlly.tempModifiers.speed}</strong></div>
        <div>特攻: <strong>${Math.round(preview.stats.specAtk * selectedAlly.tempModifiers.specAtk)}</strong></div>
        <div>特防: <strong>${Math.round(preview.stats.specDef * selectedAlly.tempModifiers.specDef)}</strong></div>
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
      <h4>消費予定の手札カード (${tempCards.length}枚)</h4>
      <div class="detail-chip-list">${tempCardsHtml}</div>
    </div>

    <div class="detail-block">
      <h4>装備武器 ＆ 装着カード</h4>
      <div class="detail-chip-list">
        ${weaponHtml}
        ${equippedCardsHtml}
      </div>
    </div>

    <div class="detail-block">
      <h4>直前の戦闘ログ</h4>
      <div style="display:flex; flex-direction:column; gap:3px; font-size:0.75rem;">
        ${recentLogs.map(l => `<div class="${l.type === "flip" ? "log-flip" : l.type === "damage" ? "log-damage" : l.type === "heal" ? "log-heal" : ""}">${l.text}</div>`).join("")}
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

function renderBattleArenaFields() {
  const { runState } = appState;
  const bs = runState.battleState;

  const enemyField = document.getElementById("enemy-field");
  enemyField.innerHTML = "";
  for (const enemy of bs.enemies) {
    const hpPct = Math.max(0, Math.round((enemy.currentHp / enemy.maxHp) * 100));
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
      <div style="font-size:0.82rem; display:flex; justify-content:space-between;">
        <span>HP: <strong>${enemy.currentHp}</strong> / ${enemy.maxHp}</span>
        <span>物攻:${Math.round(enemy.stats.physAtk * enemy.tempModifiers.physAtk)} / 特攻:${Math.round(enemy.stats.specAtk * enemy.tempModifiers.specAtk)}</span>
      </div>
    `;
    enemyField.appendChild(el);
  }

  const allyField = document.getElementById("ally-field");
  allyField.innerHTML = "";
  for (const ally of bs.allies) {
    const isSelected = ally.allyId === runState.selectedBattleAllyId;
    const tempCards = getAllyPlannedTempCards(ally.allyId);
    const preview = computeBattleTurnProfile(ally, tempCards);
    const plan = runState.plannedActions[ally.allyId];
    const plannedSkill = getSkillMaster(plan?.skillId);
    const hpPct = Math.max(0, Math.round((ally.currentHp / ally.maxHp) * 100));

    let signBadge = "";
    if (preview.signState.multiplyCount > 0) {
      if (preview.signState.isFlippedPositive) {
        signBadge = `<span class="sign-badge sign-positive-flipped">+${preview.signState.multiplier}倍</span>`;
      } else {
        signBadge = `<span class="sign-badge sign-negative">${preview.signState.multiplier}倍(負)</span>`;
      }
    }

    const el = document.createElement("div");
    el.className = `unit-card ally-selectable ${isSelected ? "ally-selected" : ""} ${ally.currentHp <= 0 ? "unit-dead" : ""}`;
    el.innerHTML = `
      <div class="unit-header">
        <div>
          ${getElementBadgeHtml(ally.element)}
          <span class="unit-name">${getShortAllyName(ally.name)}</span>
        </div>
        ${signBadge}
      </div>
      <div class="hp-bar-bg">
        <div class="hp-bar-fill" style="width: ${hpPct}%;"></div>
      </div>
      <div style="font-size:0.8rem; display:flex; justify-content:space-between; gap:6px;">
        <span>HP: <strong>${ally.currentHp}</strong>/${ally.maxHp}</span>
        <span>技: <strong>${plannedSkill ? plannedSkill.name : "-"}</strong></span>
      </div>
      ${tempCards.length > 0 ? `<div style="margin-top:4px; font-size:0.75rem; color:var(--accent); font-weight:bold;">消費予定カード: ${tempCards.length}枚</div>` : ""}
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
 * 中央下：大きな円の一部が画面に隠れたような円弧（扇形）レイアウトで手札を描画
 */
function renderBattleHandStrip() {
  const { saveData, runState } = appState;
  const bs = runState.battleState;
  const selectedAlly = bs.allies.find(a => a.allyId === runState.selectedBattleAllyId);

  document.getElementById("hand-target-ally-name").textContent = selectedAlly
    ? selectedAlly.name
    : "未選択";

  const equippedUids = getAllEquippedCardUids();
  const handCards = saveData.ownedCards.filter(c => !equippedUids.includes(c.uid));

  document.getElementById("hand-count-badge").textContent = `手札: ${handCards.length} 枚`;

  const fanContainer = document.getElementById("battle-hand-cards");
  fanContainer.innerHTML = "";

  if (handCards.length === 0) {
    fanContainer.innerHTML = `<p class="sub-text" style="margin:auto; padding-bottom:90px;">消費できる手札カードがありません（装備していない所持カードがここに並びます）。</p>`;
    return;
  }

  const consumeMap = getPlannedConsumeMap();
  const total = handCards.length;
  const centerIdx = (total - 1) / 2;

  // 枚数が多いほど自然に重なり幅を詰めて1つの円弧に収める
  const overlapPx =
    total <= 4
      ? -12
      : total <= 7
      ? -34
      : total <= 11
      ? -58
      : -Math.min(108, 58 + (total - 11) * 5);

  // 枚数に応じた弧の広がり係数（少ないときは緩やか、増えるとしっかりした円弧）
  const spreadFactor = Math.min(1, (total - 1) / 5);

  handCards.forEach((cardInst, index) => {
    const assignedAllyId = consumeMap.get(cardInst.uid) || null;
    const assignedAlly = assignedAllyId
      ? bs.allies.find(a => a.allyId === assignedAllyId)
      : null;
    const isInspected = runState.inspectedHandCardUid === cardInst.uid;

    // -1（左端）〜 0（中央）〜 +1（右端）へ正規化して円弧の傾き＆沈み込みを算出
    const norm = total > 1 ? (index - centerIdx) / centerIdx : 0;
    const angleDeg = Math.round(norm * 26 * spreadFactor * 10) / 10;
    const dropPx = Math.round(norm * norm * 62 * spreadFactor);

    // 動かない当たり判定スロット
    const slotEl = document.createElement("div");
    slotEl.className = "hand-card-slot";
    slotEl.style.setProperty("--card-overlap", `${overlapPx}px`);
    slotEl.style.setProperty("--card-z", `${index + 1}`);
    if (isInspected) slotEl.classList.add("inspected");

    slotEl.addEventListener("click", () => {
      runState.inspectedHandCardUid = cardInst.uid;
      renderBattleHandStrip();
      renderBattleCardInspector();
    });

    // アニメーションするカード本体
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
    const cardMaster = resolveCard(cardInst);
    const rarityClass = getRarityCssClass(cardMaster?.rarity);
    cardEl.classList.add(rarityClass);

    cardEl.style.setProperty("--card-angle", `${angleDeg}deg`);
    cardEl.style.setProperty("--card-drop", `${dropPx}px`);
    cardEl.style.setProperty("--card-overlap", `${overlapPx}px`);
    cardEl.style.setProperty("--card-z", `${index + 1}`);

    if (isInspected) cardEl.classList.add("inspected");
    if (assignedAlly) {
      cardEl.classList.add("consume-checked");
      const tag = document.createElement("div");
      tag.className = "consume-tag";
      tag.textContent = `✓ ${getShortAllyName(assignedAlly.name)}`;
      cardEl.appendChild(tag);
    }

    fanContainer.appendChild(cardEl);
  });
}

/**
 * 真ん中の画面に上からかぶさるカード詳細オーバーレイ＆消費チェックボックス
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
  const rarityClass = getRarityCssClass(card.rarity);
  inspector.className = `card-inspector-popup ${rarityClass}`;

  const selectedAlly = bs.allies.find(a => a.allyId === runState.selectedBattleAllyId);
  const consumeMap = getPlannedConsumeMap();
  const assignedAllyId = consumeMap.get(cardInst.uid) || null;
  const assignedAlly = assignedAllyId
    ? bs.allies.find(a => a.allyId === assignedAllyId)
    : null;
  const isChecked = Boolean(assignedAlly);

  const totalUsed = bs.consumedCardsCount + consumeMap.size;
  const isAtLimit = !isChecked && totalUsed >= bs.consumeCardLimit;
  const isTargetDead = !isChecked && (!selectedAlly || selectedAlly.currentHp <= 0);
  const checkboxDisabled = isAtLimit || isTargetDead;

  const checkAlly = assignedAlly || selectedAlly;
  const isElemMatch =
    checkAlly && checkAlly.element !== "none" && card.element === checkAlly.element;

  const plusDetail = buildDetailedPlusDescription(card.plus, isElemMatch);
  const minusDetail = buildDetailedMinusDescription(card.minus);

  let multiplySimHtml = "";
  if (card.minus.type === "multiply" && checkAlly) {
    const currentTemps = getAllyPlannedTempCards(checkAlly.allyId);
    const beforeProf = computeBattleTurnProfile(checkAlly, currentTemps);
    const simulatedTemps = isChecked
      ? currentTemps.filter(c => c.uid !== cardInst.uid)
      : [...currentTemps, cardInst];
    const afterProf = computeBattleTurnProfile(checkAlly, simulatedTemps);

    const beforeStr =
      beforeProf.signState.multiplier > 0
        ? `+${beforeProf.signState.multiplier}倍`
        : `${beforeProf.signState.multiplier}倍`;
    const afterStr =
      afterProf.signState.multiplier > 0
        ? `+${afterProf.signState.multiplier}倍`
        : `${afterProf.signState.multiplier}倍`;

    const actionWord = isChecked ? "チェックを外すと" : "消費すると";
    const statusLabel = afterProf.signState.isFlippedPositive
      ? `<span style="color:var(--flipped-gold); font-weight:bold;">★ プラス反転！</span>`
      : afterProf.signState.isNegativeDanger
      ? `<span style="color:#fda4af; font-weight:bold;">⚠ 負符号（敵を回復）</span>`
      : `通常倍率`;

    multiplySimHtml = `
      <div class="inspector-section" style="border:1px solid rgba(251,191,36,0.45);">
        <strong>符号変化プレビュー（${getShortAllyName(checkAlly.name)}）</strong><br>
        ${actionWord}: ${beforeStr} → <strong>${afterStr}</strong>（${statusLabel}）
      </div>
    `;
  }

  let checkboxLabel = "このカードを消費する";
  if (isChecked) {
    checkboxLabel = `消費する（適用先: ${getShortAllyName(assignedAlly.name)}）`;
  } else if (isAtLimit) {
    checkboxLabel = `消費上限 (${bs.consumeCardLimit}枚) に達しています`;
  } else if (isTargetDead) {
    checkboxLabel = "選択中キャラは戦闘不能です";
  } else if (selectedAlly) {
    checkboxLabel = `このカードを消費する（適用先: ${getShortAllyName(selectedAlly.name)}）`;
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
      <button id="btn-close-card-inspector" class="btn btn-secondary btn-small">閉じる ×</button>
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
  `;

  inspector
    .querySelector("#btn-close-card-inspector")
    ?.addEventListener("click", closeCardInspectorOverlay);

  const chk = inspector.querySelector("#chk-consume-card");
  chk?.addEventListener("change", () => {
    if (chk.checked) {
      if (!selectedAlly || selectedAlly.currentHp <= 0) return;
      const currentTotal = bs.consumedCardsCount + getPlannedConsumeMap().size;
      if (currentTotal >= bs.consumeCardLimit) return;

      const targetPlan = runState.plannedActions[selectedAlly.allyId];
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
    return `このターン、${statName}が ${Math.abs(minus.value)}% 低下します（他の割合弱体化と加算されます）。`;
  }
  if (minus.type === "multiply") {
    return `最終ダメージ倍率に ×(${minus.value}) が掛かります。奇数枚だと敵を回復させてしまいますが、偶数枚揃えると「負×負＝正」で超強力なプラス倍率に反転します。`;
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
 * ターン実行（チェックされた複数枚のカードを消費して速度順バトルを進行）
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
        bs.consumedCardsCount += 1;
      }
    }

    resolvedPlans[allyId] = {
      skillId: plan.skillId,
      targetEnemyUid: plan.targetEnemyUid,
      tempCardObjs
    };

    plan.tempCardUids = [];
  }

  // ターン実行時は詳細オーバーレイを閉じて戦場の変化を見やすくする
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
    }, 750);
  } else if (bs.status === "defeat" || bs.status === "timeout") {
    setTimeout(() => {
      if (onBattleFailed) onBattleFailed();
    }, 850);
  }
}
function getRarityCssClass(rarity) {
  const map = {
    n: "rarity-n",
    common: "rarity-n",
    r: "rarity-r",
    uncommon: "rarity-r",
    sr: "rarity-sr",
    rare: "rarity-sr",
    ssr: "rarity-ssr",
    epic: "rarity-ssr",
    ur: "rarity-ur",
    legendary: "rarity-ur"
  };
  const key = String(rarity || "n").toLowerCase();
  return map[key] || "rarity-n";
}
