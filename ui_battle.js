// ==========================================
// ui_battle.js : 左パネル ＋ 中央上(敵味方HP・行動決定) ＋ 中央下(10枚ページング円弧手札・負乗算反転計算)
// ==========================================

import {
  appState,
  EQUIP_SLOT_KEYS,
  EQUIP_SLOT_LABELS,
  persistSaveData,
  saveSuspendedBattleRun,
  getAllEquippedCardUids,
  getAllyEquippedItem
} from "./state.js";

import {
  getSkillMaster,
  getElementBadgeHtml,
  getRoleBadgeHtml
} from "./character.js";

import {
  resolveCard,
  createCardElement,
  groupCardsIntoStacks,
  paginateItems,
  filterCardStacks
} from "./card.js";

import {
  resolveEquipment,
  formatWeaponStats
} from "./weapon.js";

import {
  syncGlobalHeaderStats,
  handleWaveVictoryFlow,
  finalizeRunAndReturnHome
} from "./ui_flow.js";

import {
  markRunCardConsumed
} from "./system.js";

const ELEMENT_FX_COLORS = {
  fire: "#ff5a36",
  water: "#38bdf8",
  wind: "#34d399",
  light: "#facc15",
  dark: "#c084fc",
  none: "#e2e8f0"
};

function resolveSkillSafe(skillId) {
  const sk = typeof getSkillMaster === "function" ? getSkillMaster(skillId) : null;
  if (sk) return sk;
  return {
    id: skillId || "sk_slash",
    name: "戦技アタック",
    element: "none",
    category: "physical",
    target: "enemy",
    power: 1.15,
    description: "敵単体に物理攻撃を行う。"
  };
}

function calcElementMultiplierLocal(atkElem, defElem) {
  if (!atkElem || !defElem || atkElem === "none" || defElem === "none") return 1.0;
  if (
    (atkElem === "fire" && defElem === "wind") ||
    (atkElem === "wind" && defElem === "water") ||
    (atkElem === "water" && defElem === "fire") ||
    (atkElem === "light" && defElem === "dark") ||
    (atkElem === "dark" && defElem === "light")
  ) {
    return 1.35;
  }
  if (
    (atkElem === "fire" && defElem === "water") ||
    (atkElem === "water" && defElem === "wind") ||
    (atkElem === "wind" && defElem === "fire")
  ) {
    return 0.8;
  }
  return 1.0;
}

let latestBattleCallbacks = {};

const battleHandFilter = {
  keyword: "",
  rarity: "ALL",
  element: "ALL",
  plusStat: "ALL",
  minusStat: "ALL",
  page: 1
};

export function renderBattleScreen(callbacks = {}) {
  latestBattleCallbacks = { ...latestBattleCallbacks, ...callbacks };
  const { saveData, runState } = appState;
  if (!saveData || !runState || !runState.battleState) return;

  syncGlobalHeaderStats();

  const screenBattle = document.getElementById("screen-battle");
  if (!screenBattle) return;

  const legacyExecBtn = document.getElementById("btn-execute-turn");
  if (legacyExecBtn) {
    legacyExecBtn.style.display = "none";
  }

  let dynamicRoot = document.getElementById("battle-dynamic-root");
  if (!dynamicRoot) {
    dynamicRoot = document.createElement("div");
    dynamicRoot.id = "battle-dynamic-root";
    screenBattle.prepend(dynamicRoot);
  }

  const bs = runState.battleState;
  const selectedAlly =
    bs.allies.find(a => a.allyId === runState.selectedBattleAllyId && a.currentHp > 0) ||
    bs.allies.find(a => a.currentHp > 0) ||
    bs.allies[0];

  if (selectedAlly) {
    runState.selectedBattleAllyId = selectedAlly.allyId;
  }

  const activePlan = selectedAlly ? runState.plannedActions[selectedAlly.allyId] : null;
  const activeSkill = activePlan ? resolveSkillSafe(activePlan.skillId) : null;
  const equippedCardSet = new Set(getAllEquippedCardUids());

  const cardOwnerMap = new Map();
  for (const ally of bs.allies) {
    const p = runState.plannedActions[ally.allyId];
    if (Array.isArray(p?.tempCardUids)) {
      for (const uid of p.tempCardUids) {
        cardOwnerMap.set(uid, ally);
      }
    }
  }

  const rawHandCards = (saveData.ownedCards || []).filter(c => !equippedCardSet.has(c.uid));
  const allHandStacks = groupCardsIntoStacks(rawHandCards);
  const filteredStacks = filterCardStacks(allHandStacks, battleHandFilter);
  const pagedHand = paginateItems(filteredStacks, battleHandFilter.page, 10);
  battleHandFilter.page = pagedHand.currentPage;

  const isOneTurnMode = bs.maxTurns === 1;

  const weaponInst = selectedAlly ? getAllyEquippedItem(selectedAlly.allyId, "weapon") : null;
  const resWeapon = resolveEquipment(weaponInst);
  const otherGearHtml = selectedAlly
    ? EQUIP_SLOT_KEYS.filter(k => k !== "weapon")
        .map(slotKey => {
          const eq = resolveEquipment(getAllyEquippedItem(selectedAlly.allyId, slotKey));
          return `<span class="socket-pill">${EQUIP_SLOT_LABELS[slotKey]}: ${eq ? eq.name : "なし"}</span>`;
        })
        .join("")
    : "";

  const weaponSocketHtml = resWeapon
    ? (resWeapon.socketedCardUids || [])
        .map(cUid => {
          const rc = resolveCard(saveData.ownedCards.find(c => c.uid === cUid));
          return rc ? `<span class="socket-pill">${getElementBadgeHtml(rc.element)}${rc.name}</span>` : "";
        })
        .join("")
    : "";

  const targetSelectorHtml = buildLeftTargetSelectorHtml(bs, selectedAlly, activePlan, activeSkill);

  const partyActionSummaryHtml = bs.allies
    .filter(a => a.currentHp > 0)
    .map(a => {
      const p = runState.plannedActions[a.allyId] || {};
      const sk = resolveSkillSafe(p.skillId);
      const cnt = (p.tempCardUids || []).length;
      return `<span class="socket-pill">${a.name.split("・")[0]}：${sk?.name || "-"} (${cnt}/${bs.consumeCardLimitPerAlly}枚)</span>`;
    })
    .join("");

  dynamicRoot.innerHTML = `
    <div class="battle-workspace">
      <aside class="battle-left-sidebar">
        <div class="left-section-box">
          <div class="left-section-title">
            <span>👥 パーティー選択</span>
            <span style="font-size:0.72rem; color:#94a3b8;">クリックで切替</span>
          </div>
          ${bs.allies
            .map(ally => {
              const isDead = ally.currentHp <= 0;
              const isActive = selectedAlly?.allyId === ally.allyId;
              const p = runState.plannedActions[ally.allyId] || {};
              const sk = resolveSkillSafe(p.skillId);
              const cardCount = (p.tempCardUids || []).length;
              return `
                <button type="button"
                        class="left-choice-btn btn-left-select-ally ${isActive ? "is-active" : ""} ${isDead ? "is-dead" : ""}"
                        data-ally-id="${ally.allyId}"
                        ${isDead ? "disabled" : ""}>
                  <div style="display:flex; justify-content:space-between; align-items:center;">
                    <span>${getElementBadgeHtml(ally.element)} <strong>${ally.name}</strong></span>
                    <span class="socket-pill">カード ${cardCount}/${bs.consumeCardLimitPerAlly}</span>
                  </div>
                  <div style="display:flex; justify-content:space-between; font-size:0.73rem; color:#cbd5e1; margin-top:3px;">
                    <span>HP: ${Math.max(0, ally.currentHp)}/${ally.maxHp}</span>
                    <span>技: ${sk?.name || "-"}</span>
                  </div>
                </button>
              `;
            })
            .join("")}
        </div>

        <div class="left-section-box">
          <div class="left-section-title">
            <span>🗡️ キャラクターの武器・装備</span>
            <span>${selectedAlly ? selectedAlly.name.split("・")[0] : ""}</span>
          </div>
          <div class="weapon-showcase-card">
            ${
              resWeapon
                ? `
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <span>${getElementBadgeHtml(resWeapon.element)} <strong>${resWeapon.name}</strong></span>
                <span class="card-rarity">${resWeapon.rarity}</span>
              </div>
              <div class="sub-text" style="font-size:0.73rem; margin-top:4px;">${formatWeaponStats(resWeapon)}</div>
              <div class="socket-chip-row">
                ${weaponSocketHtml || `<span class="sub-text" style="font-size:0.7rem; margin:0;">武器カード未装着</span>`}
              </div>
            `
                : `<div class="sub-text" style="margin:0;">武器：未装備（素手）</div>`
            }
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:4px; margin-top:6px;">
            ${otherGearHtml}
          </div>
        </div>

        <div class="left-section-box">
          <div class="left-section-title">
            <span>⚡ 使用する技を選択</span>
            <span>4枠</span>
          </div>
          ${
            selectedAlly && selectedAlly.currentHp > 0
              ? (selectedAlly.selectedSkills || [])
                  .map(sId => {
                    const sk = resolveSkillSafe(sId);
                    const isChosen = activePlan?.skillId === sId;
                    return `
                      <button type="button"
                              class="left-choice-btn btn-left-pick-skill ${isChosen ? "is-active" : ""}"
                              data-skill-id="${sId}">
                        <div style="display:flex; justify-content:space-between; align-items:center;">
                          <span>${getElementBadgeHtml(sk.element)} <strong>${sk.name}</strong></span>
                          ${isChosen ? `<span class="socket-pill" style="background:#0284c7; color:#fff;">選択中</span>` : ""}
                        </div>
                        <div class="sub-text" style="font-size:0.71rem; margin-top:2px;">${sk.description || ""}</div>
                      </button>
                    `;
                  })
                  .join("")
              : `<p class="sub-text">行動可能なキャラクターがいません。</p>`
          }
        </div>

        <div class="left-section-box">
          <div class="left-section-title">
            <span>🎯 技を放つ対象を選択</span>
            <span>${activeSkill?.name || ""}</span>
          </div>
          ${targetSelectorHtml}
        </div>

        <div class="left-section-box" id="battle-log-panel">
          <div class="left-section-title">
            <span>📜 バトルログ</span>
          </div>
          <div id="battle-logs-list" style="max-height:140px; overflow-y:auto;">
            ${(bs.logs || [])
              .slice(-18)
              .reverse()
              .map(l => `<div class="log-item ${l.type || ""}">${l.text}</div>`)
              .join("")}
          </div>
        </div>
      </aside>

      <section class="battle-center-stage">
        <div class="battle-center-top-arena">
          <div class="center-top-meta-bar">
            <div style="display:flex; align-items:center; flex-wrap:wrap; gap:8px;">
              <strong style="font-size:1rem;">${bs.stageName}</strong>
              <span class="socket-pill">WAVE ${bs.waveNumber} / ${bs.totalWaves === Infinity ? "∞" : bs.totalWaves}</span>
              <span class="socket-pill" style="${
                isOneTurnMode
                  ? "background:rgba(244,63,94,0.28); color:#fda4af; border-color:#f43f5e;"
                  : "background:rgba(245,158,11,0.22); color:#fde047; border-color:#f59e0b;"
              }">
                ⏳ ターン：${bs.turn} / ${bs.maxTurns}
              </span>
              ${
                runState.isEndless
                  ? `<span class="socket-pill" style="background:rgba(244,63,94,0.25); color:#fecdd3; border-color:#fb7185;">⚠️ エンドレス：カード持ち帰り不可</span>`
                  : ""
              }
            </div>
            <div style="display:flex; gap:6px;">
              <button type="button" class="btn btn-small btn-secondary" id="btn-battle-suspend">
                ⏸ 中断して拠点へ
              </button>
              <button type="button" class="btn btn-small btn-danger" id="btn-battle-retire">
                🏳️ 撤退する
              </button>
            </div>
          </div>

          <div class="arena-row-label">👾 ENEMY（クリックでもターゲット指定可）</div>
          <div class="battle-arena-grid" id="battle-enemies-grid">
            ${bs.enemies
              .map(enemy => {
                const isDead = enemy.currentHp <= 0;
                const isTargeted =
                  !isDead &&
                  (activeSkill?.target === "all_enemies" || activePlan?.targetEnemyUid === enemy.uid);
                const hpPct = Math.max(0, Math.min(100, Math.round((enemy.currentHp / enemy.maxHp) * 100)));
                return `
                  <div class="unit-card enemy-unit ${isTargeted ? "is-targeted" : ""} ${isDead ? "is-dead" : ""}"
                       data-unit-uid="${enemy.uid}"
                       style="cursor:${isDead ? "default" : "pointer"};">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                      <div>
                        ${getElementBadgeHtml(enemy.element)}
                        <strong>${enemy.name}</strong>
                      </div>
                      ${
                        isTargeted
                          ? `<span class="socket-pill" style="background:rgba(244,63,94,0.32); color:#fecdd3; border-color:#fb7185;">🎯 TARGET</span>`
                          : ""
                      }
                    </div>
                    <div class="hp-bar-track">
                      <div class="hp-bar-fill" style="width:${hpPct}%;"></div>
                    </div>
                    <div style="display:flex; justify-content:space-between; font-size:0.78rem;">
                      <span>HP: <strong>${Math.max(0, enemy.currentHp)}</strong> / ${enemy.maxHp}</span>
                      <span style="color:#fbbf24;">${enemy.goldReward}G</span>
                    </div>
                    <div class="unit-stats-grid">
                      <div class="unit-stat-cell"><span>物攻</span><strong>${enemy.stats.physAtk}</strong></div>
                      <div class="unit-stat-cell"><span>特攻</span><strong>${enemy.stats.specAtk}</strong></div>
                      <div class="unit-stat-cell def-highlight"><span>物防</span><strong>${enemy.stats.physDef}</strong></div>
                      <div class="unit-stat-cell def-highlight"><span>特防</span><strong>${enemy.stats.specDef}</strong></div>
                      <div class="unit-stat-cell"><span>速度</span><strong>${enemy.stats.speed}</strong></div>
                    </div>
                  </div>
                `;
              })
              .join("")}
          </div>

          <div class="center-action-decision-strip">
            <div style="display:flex; flex-wrap:wrap; gap:5px; align-items:center;">
              ${partyActionSummaryHtml}
            </div>
            <button type="button" class="btn-execute-big" id="btn-center-execute-turn">
              ⚔️ 行動決定（ターン実行）
            </button>
          </div>

          <div class="arena-row-label">🛡️ PARTY（クリックで操作キャラ切替 ／ 負乗算2枚以上で＋反転！）</div>
          <div class="battle-arena-grid" id="battle-allies-grid">
            ${bs.allies
              .map(ally => {
                const isDead = ally.currentHp <= 0;
                const isSelected = selectedAlly?.allyId === ally.allyId;
                const plan = runState.plannedActions[ally.allyId] || {};
                const plannedSkill = resolveSkillSafe(plan.skillId);
                const hpPct = Math.max(0, Math.min(100, Math.round((ally.currentHp / ally.maxHp) * 100)));
                const effStats = computeAllyEffectiveStats(ally, plan.tempCardUids || []);

                return `
                  <div class="unit-card ally-unit ${isSelected ? "is-selected" : ""} ${isDead ? "is-dead" : ""}"
                       data-ally-id="${ally.allyId}"
                       style="cursor:pointer;">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                      <div>
                        ${getElementBadgeHtml(ally.element)}
                        <strong>${ally.name}</strong>
                        ${getRoleBadgeHtml(ally.role)}
                      </div>
                      ${
                        effStats.flipTriggered
                          ? `<span class="socket-pill" style="background:rgba(245,158,11,0.3); color:#fde047; border-color:#f59e0b;">⚡ 負×負＝＋反転 (${effStats.flippedBonusText})</span>`
                          : effStats.negativeCount === 1
                          ? `<span class="socket-pill" style="background:rgba(244,63,94,0.25); color:#fda4af;">▼ 負乗算1枚中</span>`
                          : ""
                      }
                    </div>
                    <div class="hp-bar-track">
                      <div class="hp-bar-fill" style="width:${hpPct}%;"></div>
                    </div>
                    <div style="display:flex; justify-content:space-between; font-size:0.78rem;">
                      <span>HP: <strong>${Math.max(0, ally.currentHp)}</strong> / ${ally.maxHp}</span>
                      <span style="color:#93c5fd;">技: <strong>${plannedSkill?.name || "-"}</strong></span>
                    </div>
                    <div class="unit-stats-grid">
                      <div class="unit-stat-cell"><span>物攻</span><strong>${effStats.physAtk}</strong></div>
                      <div class="unit-stat-cell"><span>特攻</span><strong>${effStats.specAtk}</strong></div>
                      <div class="unit-stat-cell def-highlight"><span>物防</span><strong>${effStats.physDef}</strong></div>
                      <div class="unit-stat-cell def-highlight"><span>特防</span><strong>${effStats.specDef}</strong></div>
                      <div class="unit-stat-cell"><span>速度</span><strong>${effStats.speed}</strong></div>
                    </div>
                  </div>
                `;
              })
              .join("")}
          </div>
        </div>

        <div class="battle-center-bottom-hand">
          <div class="section-header" style="margin-bottom:6px;">
            <div>
              <h3>🃏 持ちカード（手札）— 【${selectedAlly ? selectedAlly.name.split("・")[0] : ""}】の使用枚数を選択</h3>
              <p class="sub-text" style="margin:0;">
                同一カードは束で表示されます（1ページ最大10種類 ／ 1人あたり最大 ${bs.consumeCardLimitPerAlly}枚使用可 ／ 負乗算2枚以上で＋反転！）
              </p>
            </div>
            <span class="socket-pill">全${rawHandCards.length}枚（${allHandStacks.length}種類）</span>
          </div>

          <div class="card-filter-toolbar">
            <input type="text" id="btl-filter-kw" placeholder="🔍 カード名・効果検索..." value="${battleHandFilter.keyword}" style="flex:1; min-width:130px;">
            <select id="btl-filter-rarity">
              <option value="ALL">レア度: 全て</option>
              ${["N", "R", "SR", "SSR", "UR", "LR", "MYTHIC"]
                .map(r => `<option value="${r}" ${battleHandFilter.rarity === r ? "selected" : ""}>${r}</option>`)
                .join("")}
            </select>
            <select id="btl-filter-elem">
              <option value="ALL">属性: 全て</option>
              <option value="fire" ${battleHandFilter.element === "fire" ? "selected" : ""}>火</option>
              <option value="water" ${battleHandFilter.element === "water" ? "selected" : ""}>水</option>
              <option value="wind" ${battleHandFilter.element === "wind" ? "selected" : ""}>風</option>
              <option value="light" ${battleHandFilter.element === "light" ? "selected" : ""}>光</option>
              <option value="dark" ${battleHandFilter.element === "dark" ? "selected" : ""}>闇</option>
              <option value="none" ${battleHandFilter.element === "none" ? "selected" : ""}>無</option>
            </select>
            <select id="btl-filter-plus">
              <option value="ALL">▲プラス効果: 全て</option>
              <option value="physAtk" ${battleHandFilter.plusStat === "physAtk" ? "selected" : ""}>▲物攻</option>
              <option value="specAtk" ${battleHandFilter.plusStat === "specAtk" ? "selected" : ""}>▲特攻</option>
              <option value="physDef" ${battleHandFilter.plusStat === "physDef" ? "selected" : ""}>▲物防</option>
              <option value="specDef" ${battleHandFilter.plusStat === "specDef" ? "selected" : ""}>▲特防</option>
              <option value="speed" ${battleHandFilter.plusStat === "speed" ? "selected" : ""}>▲速度</option>
            </select>
            <select id="btl-filter-minus">
              <option value="ALL">▼負乗算効果: 全て</option>
              <option value="physAtk" ${battleHandFilter.minusStat === "physAtk" ? "selected" : ""}>▼負乗算:物攻</option>
              <option value="specAtk" ${battleHandFilter.minusStat === "specAtk" ? "selected" : ""}>▼負乗算:特攻</option>
              <option value="physDef" ${battleHandFilter.minusStat === "physDef" ? "selected" : ""}>▼負乗算:物防</option>
              <option value="specDef" ${battleHandFilter.minusStat === "specDef" ? "selected" : ""}>▼負乗算:特防</option>
              <option value="speed" ${battleHandFilter.minusStat === "speed" ? "selected" : ""}>▼負乗算:速度</option>
            </select>
            <button type="button" class="btn btn-small btn-secondary" id="btn-btl-filter-reset">リセット</button>
          </div>

          <div class="arc-hand-stage" id="battle-arc-hand-stage"></div>

          <div class="card-pagination-bar">
            <button type="button" class="btn btn-small btn-secondary" id="btn-btl-page-prev" ${
              pagedHand.currentPage <= 1 ? "disabled" : ""
            }>◀ 前のページ</button>
            <span class="card-page-indicator">${pagedHand.currentPage} / ${pagedHand.totalPages} ページ</span>
            <button type="button" class="btn btn-small btn-secondary" id="btn-btl-page-next" ${
              pagedHand.currentPage >= pagedHand.totalPages ? "disabled" : ""
            }>次のページ ▶</button>
          </div>
        </div>
      </section>
    </div>
  `;

  const arcStage = dynamicRoot.querySelector("#battle-arc-hand-stage");
  if (arcStage) {
    const pageStacks = pagedHand.slice;
    if (pageStacks.length === 0) {
      arcStage.style.height = "95px";
      arcStage.innerHTML = `<p class="sub-text" style="text-align:center; padding-top:28px;">表示できる手札カードがありません。</p>`;
    } else {
      const total = pageStacks.length;
      const centerIdx = (total - 1) / 2;
      const angleStep = total <= 1 ? 0 : Math.min(5.8, 44 / (total - 1));
      const xStep = total <= 1 ? 0 : Math.min(115, 760 / (total - 1));

      pageStacks.forEach((stack, idx) => {
        const offset = idx - centerIdx;
        const norm = total <= 1 ? 0 : offset / centerIdx;
        const rotDeg = (offset * angleStep).toFixed(2);
        const xPx = Math.round(offset * xStep);
        const yPx = Math.round(norm * norm * 32);

        const slot = document.createElement("div");
        slot.className = "arc-card-slot";
        slot.style.setProperty("--arc-x", `${xPx}px`);
        slot.style.setProperty("--arc-y", `${yPx}px`);
        slot.style.setProperty("--arc-rot", `${rotDeg}deg`);
        slot.style.setProperty("--arc-z", String(10 + idx));

        const totalInStack = stack.items.length;
        const mySelectedItems = stack.items.filter(
          it => selectedAlly && cardOwnerMap.get(it.uid)?.allyId === selectedAlly.allyId
        );
        const otherReservedItems = stack.items.filter(
          it => cardOwnerMap.has(it.uid) && cardOwnerMap.get(it.uid)?.allyId !== selectedAlly?.allyId
        );
        const freeItems = stack.items.filter(it => !cardOwnerMap.has(it.uid));

        const myCount = mySelectedItems.length;
        const otherCount = otherReservedItems.length;

        const cardEl = createCardElement(stack.representative, { stackCount: totalInStack });

        if (myCount > 0) {
          slot.classList.add("is-mine");
          cardEl.classList.add("consume-checked");
        } else if (otherCount > 0) {
          slot.classList.add("is-other");
          cardEl.classList.add("card-assigned-other");
        }

        if (otherCount > 0) {
          const otherTag = document.createElement("div");
          otherTag.className = "other-ally-tag";
          otherTag.textContent = `📌 他キャラ予約: ${otherCount}枚`;
          cardEl.appendChild(otherTag);
        }

        const stepper = document.createElement("div");
        stepper.className = "stack-stepper-bar";
        const myLimitReached = (activePlan?.tempCardUids?.length || 0) >= bs.consumeCardLimitPerAlly;
        stepper.innerHTML = `
          <button type="button" class="stack-step-btn btn-use-dec" ${myCount <= 0 ? "disabled" : ""}>−</button>
          <span class="stack-step-count">使用: ${myCount} / ${totalInStack - otherCount}枚</span>
          <button type="button" class="stack-step-btn btn-use-inc" ${
            freeItems.length === 0 || myLimitReached ? "disabled" : ""
          }>＋</button>
        `;

        const incrementUse = () => {
          if (!selectedAlly || selectedAlly.currentHp <= 0 || !activePlan) return;
          const myList = activePlan.tempCardUids || [];
          if (myList.length >= bs.consumeCardLimitPerAlly) {
            alert(`1ターンに消費できるカードは1人あたり ${bs.consumeCardLimitPerAlly} 枚までです。`);
            return;
          }
          const nextFree = freeItems[0];
          if (!nextFree) return;
          myList.push(nextFree.uid);
          activePlan.tempCardUids = myList;
          renderBattleScreen();
        };

        const decrementUse = () => {
          if (!selectedAlly || !activePlan) return;
          const target = mySelectedItems[mySelectedItems.length - 1];
          if (!target) return;
          activePlan.tempCardUids = (activePlan.tempCardUids || []).filter(id => id !== target.uid);
          renderBattleScreen();
        };

        stepper.querySelector(".btn-use-dec")?.addEventListener("click", e => {
          e.stopPropagation();
          decrementUse();
        });

        stepper.querySelector(".btn-use-inc")?.addEventListener("click", e => {
          e.stopPropagation();
          incrementUse();
        });

        cardEl.appendChild(stepper);
        slot.appendChild(cardEl);

        slot.addEventListener("click", () => {
          if (freeItems.length > 0 && !myLimitReached) {
            incrementUse();
          } else if (myCount > 0) {
            activePlan.tempCardUids = (activePlan.tempCardUids || []).filter(
              id => !mySelectedItems.some(m => m.uid === id)
            );
            renderBattleScreen();
          }
        });

        arcStage.appendChild(slot);
      });
    }
  }

  dynamicRoot.querySelector("#btn-center-execute-turn")?.addEventListener("click", () => {
    handleExecuteTurn({
      onWaveVictory: () =>
        handleWaveVictoryFlow({
          onNextWaveStarted: () => renderBattleScreen(),
          onStageAllCleared: () =>
            finalizeRunAndReturnHome({
              isVictory: true,
              onReturnHome: latestBattleCallbacks.onReturnHome
            })
        }),
      onBattleFailed: () =>
        finalizeRunAndReturnHome({
          isVictory: false,
          onReturnHome: latestBattleCallbacks.onReturnHome
        })
    });
  });

  dynamicRoot.querySelector("#btn-battle-suspend")?.addEventListener("click", () => {
    saveSuspendedBattleRun();
    if (typeof latestBattleCallbacks.onBattleSuspended === "function") {
      latestBattleCallbacks.onBattleSuspended();
    }
  });

  dynamicRoot.querySelector("#btn-battle-retire")?.addEventListener("click", () => {
    if (!confirm("探索を撤退して拠点へ戻りますか？")) return;
    finalizeRunAndReturnHome({
      isVictory: false,
      onReturnHome: latestBattleCallbacks.onReturnHome
    });
  });

  dynamicRoot.querySelector("#btl-filter-kw")?.addEventListener("input", e => {
    battleHandFilter.keyword = e.target.value;
    battleHandFilter.page = 1;
    renderBattleScreen();
  });

  dynamicRoot.querySelector("#btl-filter-rarity")?.addEventListener("change", e => {
    battleHandFilter.rarity = e.target.value;
    battleHandFilter.page = 1;
    renderBattleScreen();
  });

  dynamicRoot.querySelector("#btl-filter-elem")?.addEventListener("change", e => {
    battleHandFilter.element = e.target.value;
    battleHandFilter.page = 1;
    renderBattleScreen();
  });

  dynamicRoot.querySelector("#btl-filter-plus")?.addEventListener("change", e => {
    battleHandFilter.plusStat = e.target.value;
    battleHandFilter.page = 1;
    renderBattleScreen();
  });

  dynamicRoot.querySelector("#btl-filter-minus")?.addEventListener("change", e => {
    battleHandFilter.minusStat = e.target.value;
    battleHandFilter.page = 1;
    renderBattleScreen();
  });

  dynamicRoot.querySelector("#btn-btl-filter-reset")?.addEventListener("click", () => {
    battleHandFilter.keyword = "";
    battleHandFilter.rarity = "ALL";
    battleHandFilter.element = "ALL";
    battleHandFilter.plusStat = "ALL";
    battleHandFilter.minusStat = "ALL";
    battleHandFilter.page = 1;
    renderBattleScreen();
  });

  dynamicRoot.querySelector("#btn-btl-page-prev")?.addEventListener("click", () => {
    if (battleHandFilter.page > 1) {
      battleHandFilter.page -= 1;
      renderBattleScreen();
    }
  });

  dynamicRoot.querySelector("#btn-btl-page-next")?.addEventListener("click", () => {
    if (battleHandFilter.page < pagedHand.totalPages) {
      battleHandFilter.page += 1;
      renderBattleScreen();
    }
  });

  dynamicRoot.querySelectorAll(".btn-left-select-ally").forEach(btn => {
    btn.addEventListener("click", () => {
      runState.selectedBattleAllyId = btn.dataset.allyId;
      renderBattleScreen();
    });
  });

  dynamicRoot.querySelectorAll(".btn-left-pick-skill").forEach(btn => {
    btn.addEventListener("click", () => {
      if (!activePlan) return;
      activePlan.skillId = btn.dataset.skillId;
      renderBattleScreen();
    });
  });

  dynamicRoot.querySelectorAll(".btn-left-target-enemy").forEach(btn => {
    btn.addEventListener("click", () => {
      if (!activePlan) return;
      activePlan.targetEnemyUid = btn.dataset.enemyUid;
      renderBattleScreen();
    });
  });

  dynamicRoot.querySelectorAll(".btn-left-target-ally").forEach(btn => {
    btn.addEventListener("click", () => {
      if (!activePlan) return;
      activePlan.targetAllyId = btn.dataset.targetAllyId;
      renderBattleScreen();
    });
  });

  dynamicRoot.querySelectorAll(".enemy-unit").forEach(el => {
    el.addEventListener("click", () => {
      const uid = el.dataset.unitUid;
      const enemy = bs.enemies.find(e => e.uid === uid);
      if (!enemy || enemy.currentHp <= 0 || !activePlan) return;
      activePlan.targetEnemyUid = uid;
      renderBattleScreen();
    });
  });

  dynamicRoot.querySelectorAll(".ally-unit").forEach(el => {
    el.addEventListener("click", () => {
      const targetAlly = bs.allies.find(a => a.allyId === el.dataset.allyId);
      if (!targetAlly || targetAlly.currentHp <= 0) return;
      runState.selectedBattleAllyId = targetAlly.allyId;
      renderBattleScreen();
    });
  });
}

function buildLeftTargetSelectorHtml(bs, selectedAlly, activePlan, activeSkill) {
  if (!selectedAlly || !activePlan || !activeSkill) {
    return `<p class="sub-text">対象情報なし</p>`;
  }
  if (activeSkill.target === "all_enemies") {
    return `<div class="detail-chip" style="margin:0; border-color:#fb7185; text-align:center;"><strong style="color:#fda4af;">🔥 敵全体が攻撃対象です</strong></div>`;
  }
  if (activeSkill.target === "all_allies") {
    return `<div class="detail-chip" style="margin:0; border-color:#34d399; text-align:center;"><strong style="color:#6ee7b7;">💚 味方全体が対象です</strong></div>`;
  }
  if (activeSkill.target === "self") {
    return `<div class="detail-chip" style="margin:0; border-color:#38bdf8; text-align:center;"><strong style="color:#7dd3fc;">✨ 自分自身が対象です</strong></div>`;
  }
  if (activeSkill.target === "ally") {
    const aliveAllies = bs.allies.filter(a => a.currentHp > 0);
    const chosenId =
      activePlan.targetAllyId && aliveAllies.some(a => a.allyId === activePlan.targetAllyId)
        ? activePlan.targetAllyId
        : aliveAllies[0]?.allyId;

    return bs.allies
      .map(ally => {
        const isDead = ally.currentHp <= 0;
        const isChosen = !isDead && ally.allyId === chosenId;
        return `
          <button type="button"
                  class="left-choice-btn btn-left-target-ally ${isChosen ? "is-active" : ""} ${isDead ? "is-dead" : ""}"
                  data-target-ally-id="${ally.allyId}"
                  ${isDead ? "disabled" : ""}>
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <span>${getElementBadgeHtml(ally.element)} <strong>${ally.name}</strong></span>
              ${isChosen ? `<span class="socket-pill" style="background:#059669; color:#fff;">💚 対象中</span>` : ""}
            </div>
            <div style="font-size:0.72rem; color:#cbd5e1; margin-top:2px;">HP: ${Math.max(0, ally.currentHp)} / ${ally.maxHp}</div>
          </button>
        `;
      })
      .join("");
  }

  const aliveEnemies = bs.enemies.filter(e => e.currentHp > 0);
  const currentTargetUid =
    activePlan.targetEnemyUid && aliveEnemies.some(e => e.uid === activePlan.targetEnemyUid)
      ? activePlan.targetEnemyUid
      : aliveEnemies[0]?.uid;

  return bs.enemies
    .map(enemy => {
      const isDead = enemy.currentHp <= 0;
      const isTarget = !isDead && enemy.uid === currentTargetUid;
      return `
        <button type="button"
                class="left-choice-btn btn-left-target-enemy ${isTarget ? "is-target-active" : ""} ${isDead ? "is-dead" : ""}"
                data-enemy-uid="${enemy.uid}"
                ${isDead ? "disabled" : ""}>
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span>${getElementBadgeHtml(enemy.element)} <strong>${enemy.name}</strong></span>
            ${isTarget ? `<span class="socket-pill" style="background:#e11d48; color:#fff;">🎯 狙う</span>` : ""}
          </div>
          <div style="font-size:0.72rem; color:#cbd5e1; margin-top:2px;">
            HP: ${Math.max(0, enemy.currentHp)}/${enemy.maxHp} ｜ 物防:${enemy.stats.physDef} / 特防:${enemy.stats.specDef}
          </div>
        </button>
      `;
    })
    .join("");
}

export function renderBattleSidebar() {
  const logPanel = document.getElementById("battle-log-panel");
  if (logPanel) logPanel.style.display = "block";
}

/**
 * 負乗算（マイナスのかけ算）計算を含む実効ステータス算出
 * ・負乗算が1枚だけの場合：そのまま対象ステータスに ×0.75 等の減少倍率がかかる
 * ・負乗算が2枚以上重なった場合：(-0.75) × (-0.80) = +0.60 のように負×負でプラスへ反転し、全能力に乗算ボーナス！
 */
function computeAllyEffectiveStats(ally, tempCardUids = []) {
  const { saveData } = appState;
  const stats = {
    physAtk: Number(ally.baseStats.physAtk || 0),
    specAtk: Number(ally.baseStats.specAtk || 0),
    physDef: Number(ally.baseStats.physDef || 0),
    specDef: Number(ally.baseStats.specDef || 0),
    speed: Number(ally.baseStats.speed || 0)
  };

  const mults = {
    physAtk: Number(ally.tempModifiers?.physAtk || 1),
    specAtk: Number(ally.tempModifiers?.specAtk || 1),
    physDef: Number(ally.tempModifiers?.physDef || 1),
    specDef: Number(ally.tempModifiers?.specDef || 1),
    speed: 1.0
  };
  let speedBonus = Number(ally.tempModifiers?.speed || 0);

  const uniqueCardUids = new Set(tempCardUids);
  const loadout = saveData?.allyLoadouts?.[ally.allyId];

  if (loadout) {
    if (Array.isArray(loadout.charCardUids)) {
      for (const uid of loadout.charCardUids) uniqueCardUids.add(uid);
    }
    for (const slotKey of EQUIP_SLOT_KEYS) {
      const eqInst = getAllyEquippedItem(ally.allyId, slotKey);
      const resEq = resolveEquipment(eqInst);
      if (!resEq) continue;
      stats.physAtk += resEq.physAtk;
      stats.specAtk += resEq.specAtk;
      stats.physDef += resEq.physDef;
      stats.specDef += resEq.specDef;
      stats.speed += resEq.speed;
      for (const uid of resEq.socketedCardUids) {
        uniqueCardUids.add(uid);
      }
    }
  }

  // 負乗算の収集リスト
  const negMultEntries = [];

  for (const cUid of uniqueCardUids) {
    const cInst = saveData?.ownedCards?.find(c => c.uid === cUid);
    const rc = resolveCard(cInst);
    if (!rc) continue;

    // プラス効果適用
    for (const [k, v] of Object.entries(rc.plus || {})) {
      if (typeof v !== "number") continue;
      if (k === "speed") speedBonus += v;
      else if (mults[k] !== undefined) mults[k] *= v;
    }

    // マイナス効果（負乗算：例 -0.75）の収集
    for (const [k, v] of Object.entries(rc.minus || {})) {
      if (typeof v !== "number") continue;
      negMultEntries.push({ stat: k, factor: v });
    }
  }

  const negativeCount = negMultEntries.length;
  const flipTriggered = negativeCount >= 2;
  let flippedBonusText = "";

  if (flipTriggered) {
    // 負 × 負 ＝ 正！負の倍率同士を掛け合わせてプラス倍率へ反転させる
    let product = 1;
    for (const item of negMultEntries) {
      product *= item.factor;
    }
    const positiveProduct = Math.abs(product);
    // 反転後の全体強化倍率（例：(-0.75) × (-0.80) = +0.60 → 1 + 0.60 = 1.60倍）
    const totalFlipMult = Number((1 + positiveProduct).toFixed(2));
    flippedBonusText = `×${totalFlipMult}`;

    mults.physAtk *= totalFlipMult;
    mults.specAtk *= totalFlipMult;
    mults.physDef *= totalFlipMult;
    mults.specDef *= totalFlipMult;
    mults.speed *= totalFlipMult;
  } else if (negativeCount === 1) {
    // 1枚だけの場合はそのまま減少倍率（例：0.75倍）として乗算される
    const single = negMultEntries[0];
    const penaltyMult = Math.abs(single.factor);
    if (mults[single.stat] !== undefined) {
      mults[single.stat] *= penaltyMult;
    }
  }

  return {
    physAtk: Math.max(1, Math.round(stats.physAtk * mults.physAtk)),
    specAtk: Math.max(1, Math.round(stats.specAtk * mults.specAtk)),
    physDef: Math.max(1, Math.round(stats.physDef * mults.physDef)),
    specDef: Math.max(1, Math.round(stats.specDef * mults.specDef)),
    speed: Math.max(1, Math.round((stats.speed + speedBonus) * mults.speed)),
    negativeCount,
    flipTriggered,
    flippedBonusText
  };
}

export function handleExecuteTurn({ onWaveVictory, onBattleFailed } = {}) {
  const { saveData, runState } = appState;
  if (!saveData || !runState || !runState.battleState) return;

  const bs = runState.battleState;
  if (bs.status !== "ongoing") return;

  const visualEvents = [];
  const consumedThisTurn = [];
  const allyEffMap = {};

  for (const ally of bs.allies) {
    if (ally.currentHp <= 0) continue;
    const plan = runState.plannedActions[ally.allyId] || { tempCardUids: [] };
    const tempUids = [...(plan.tempCardUids || [])];
    allyEffMap[ally.allyId] = computeAllyEffectiveStats(ally, tempUids);

    if (allyEffMap[ally.allyId].flipTriggered && tempUids.length > 0) {
      bs.logs.push({
        type: "flip",
        text: `⚡【負乗算反転】${ally.name} の負乗算（${allyEffMap[ally.allyId].negativeCount}個）が掛け合わさり全能力 ${allyEffMap[ally.allyId].flippedBonusText} に反転！`
      });
    }

    for (const cUid of tempUids) {
      const cardObj = saveData.ownedCards.find(c => c.uid === cUid);
      if (cardObj) {
        markRunCardConsumed(cUid, cardObj);
        consumedThisTurn.push(cUid);
      }
    }
    plan.tempCardUids = [];
  }

  if (consumedThisTurn.length > 0) {
    const removeSet = new Set(consumedThisTurn);
    saveData.ownedCards = saveData.ownedCards.filter(c => !removeSet.has(c.uid));
  }

  const timeline = [];
  for (const ally of bs.allies) {
    if (ally.currentHp > 0) {
      timeline.push({
        side: "ally",
        actor: ally,
        speed: allyEffMap[ally.allyId]?.speed || ally.baseStats.speed
      });
    }
  }
  for (const enemy of bs.enemies) {
    if (enemy.currentHp > 0) {
      timeline.push({
        side: "enemy",
        actor: enemy,
        speed: enemy.stats.speed
      });
    }
  }
  timeline.sort((a, b) => b.speed - a.speed);

  for (const entry of timeline) {
    if (entry.actor.currentHp <= 0) continue;

    if (entry.side === "ally") {
      const ally = entry.actor;
      const plan = runState.plannedActions[ally.allyId] || {};
      const skill = resolveSkillSafe(plan.skillId || ally.selectedSkills?.[0]);
      const eff = allyEffMap[ally.allyId];

      if (skill.category === "heal") {
        const aliveAllies = bs.allies.filter(a => a.currentHp > 0);
        const targets =
          skill.target === "all_allies"
            ? aliveAllies
            : [aliveAllies.find(a => a.allyId === plan.targetAllyId) || aliveAllies[0]].filter(Boolean);

        for (const t of targets) {
          const healAmt = Math.max(12, Math.round(eff.specAtk * (skill.power || 1.1)));
          t.currentHp = Math.min(t.maxHp, t.currentHp + healAmt);
          bs.logs.push({
            type: "heal",
            text: `💚 ${ally.name} の「${skill.name}」！ ${t.name} のHPが ${healAmt} 回復！`
          });
          visualEvents.push({
            attackerSelector: `[data-ally-id="${ally.allyId}"]`,
            targetSelector: `[data-ally-id="${t.allyId}"]`,
            isEnemyAttack: false,
            element: skill.element || ally.element,
            popupText: `+${healAmt} HP`,
            popupType: "is-heal"
          });
        }
      } else if (skill.category === "buff") {
        const targets =
          skill.target === "self" ? [ally] : bs.allies.filter(a => a.currentHp > 0);
        for (const t of targets) {
          if (skill.buffStat === "atk") {
            t.tempModifiers.physAtk *= skill.buffValue || 1.25;
            t.tempModifiers.specAtk *= skill.buffValue || 1.25;
          } else if (skill.buffStat === "def") {
            t.tempModifiers.physDef *= skill.buffValue || 1.25;
            t.tempModifiers.specDef *= skill.buffValue || 1.25;
          } else if (skill.buffStat === "speed") {
            t.tempModifiers.speed += skill.buffValue || 10;
          }
          visualEvents.push({
            attackerSelector: `[data-ally-id="${ally.allyId}"]`,
            targetSelector: `[data-ally-id="${t.allyId}"]`,
            isEnemyAttack: false,
            element: skill.element || ally.element,
            popupText: `UP!`,
            popupType: "is-buff"
          });
        }
        bs.logs.push({
          type: "flip",
          text: `✨ ${ally.name} の「${skill.name}」！味方の能力が上昇した！`
        });
      } else {
        const aliveEnemies = bs.enemies.filter(e => e.currentHp > 0);
        if (aliveEnemies.length === 0) break;

        const targets =
          skill.target === "all_enemies"
            ? aliveEnemies
            : [aliveEnemies.find(e => e.uid === plan.targetEnemyUid) || aliveEnemies[0]];

        const isPhys = skill.category === "physical";
        const atkVal = isPhys ? eff.physAtk : eff.specAtk;
        const atkElem = skill.element && skill.element !== "none" ? skill.element : ally.element;

        for (const enemy of targets) {
          const defVal = isPhys ? enemy.stats.physDef : enemy.stats.specDef;
          const elemMult = calcElementMultiplierLocal(atkElem, enemy.element);
          const rawDmg = Math.max(8, (atkVal * (skill.power || 1.2) - defVal * 0.45) * elemMult);
          const finalDmg = Math.max(5, Math.round(rawDmg));
          enemy.currentHp = Math.max(0, enemy.currentHp - finalDmg);

          const isCrit = elemMult > 1.0 || eff.flipTriggered;
          bs.logs.push({
            type: eff.flipTriggered ? "flip" : "",
            text: `⚔️ ${ally.name} の「${skill.name}」▶ ${enemy.name} に ${finalDmg} ダメージ！${
              elemMult > 1 ? "（弱点！）" : ""
            }`
          });

          visualEvents.push({
            attackerSelector: `[data-ally-id="${ally.allyId}"]`,
            targetSelector: `[data-unit-uid="${enemy.uid}"]`,
            isEnemyAttack: false,
            element: atkElem,
            popupText: `${isCrit ? "💥 " : "-"}${finalDmg}`,
            popupType: isCrit ? "is-crit" : "is-damage"
          });
        }
      }
    } else {
      const enemy = entry.actor;
      const aliveAllies = bs.allies.filter(a => a.currentHp > 0);
      if (aliveAllies.length === 0) break;

      const frontliners = aliveAllies.filter(a => a.role !== "support");
      const pool = frontliners.length > 0 ? frontliners : aliveAllies;
      const targetAlly = pool[Math.floor(Math.random() * pool.length)];

      const useSpec = enemy.stats.specAtk > enemy.stats.physAtk;
      const eAtk = useSpec ? enemy.stats.specAtk : enemy.stats.physAtk;
      const aDef = useSpec ? targetAlly.baseStats.specDef : targetAlly.baseStats.physDef;
      const elemMult = calcElementMultiplierLocal(enemy.element, targetAlly.element);
      const dmg = Math.max(4, Math.round((eAtk * 1.05 - aDef * 0.42) * elemMult));

      targetAlly.currentHp = Math.max(0, targetAlly.currentHp - dmg);
      bs.logs.push({
        type: "enemy",
        text: `🔥 ${enemy.name} の攻撃 ▶ ${targetAlly.name} に ${dmg} ダメージ！`
      });

      visualEvents.push({
        attackerSelector: `[data-unit-uid="${enemy.uid}"]`,
        targetSelector: `[data-ally-id="${targetAlly.allyId}"]`,
        isEnemyAttack: true,
        element: enemy.element,
        popupText: `-${dmg}`,
        popupType: "is-damage"
      });
    }
  }

  bs.turn += 1;
  runState.totalTurnsUsed = (runState.totalTurnsUsed || 0) + 1;
  persistSaveData();

  renderBattleScreen();
  playBattleVisualEffects(visualEvents, () => {
    const allEnemiesDead = bs.enemies.every(e => e.currentHp <= 0);
    const allAlliesDead = bs.allies.every(a => a.currentHp <= 0);

    if (allEnemiesDead) {
      bs.status = "victory";
      const waveGold = bs.enemies.reduce((sum, e) => sum + (e.goldReward || 45), 0);
      saveData.gold = Number(saveData.gold || 0) + waveGold;
      runState.earnedGold = Number(runState.earnedGold || 0) + waveGold;
      persistSaveData();
      syncGlobalHeaderStats();
      if (typeof onWaveVictory === "function") onWaveVictory();
      return;
    }

    if (allAlliesDead || bs.turn > bs.maxTurns) {
      bs.status = "defeat";
      if (bs.turn > bs.maxTurns && !allAlliesDead) {
        alert(`行動制限ターン（${bs.maxTurns}ターン）以内に敵を倒しきれませんでした！`);
      }
      if (typeof onBattleFailed === "function") onBattleFailed();
    }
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
    }, idx * 210);
  });

  const totalWait = events.length * 210 + 380;
  setTimeout(() => {
    if (typeof onComplete === "function") onComplete();
  }, totalWait);
}
