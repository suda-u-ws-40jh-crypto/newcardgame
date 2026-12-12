// ==========================================
// ui_battle.js : 左端（キャラ・武器・技・対象選択）＋ 中央上（敵味方名前・HP・行動決定ボタン）＋ 中央下（円弧状手札）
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
  getRoleMaster,
  getElementBadgeHtml,
  getRoleBadgeHtml,
  getElementMultiplier
} from "./character.js";

import {
  resolveCard,
  createCardElement
} from "./card.js";

import {
  resolveEquipment,
  formatWeaponStats
} from "./weapon.js";

import {
  syncGlobalHeaderStats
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

let latestBattleCallbacks = {};

/**
 * バトル画面全体の描画
 */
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
  const activeSkill = activePlan ? getSkillMaster(activePlan.skillId) : null;
  const equippedCardSet = new Set(getAllEquippedCardUids());

  // どの手札カードがどの味方キャラに消費予約されているかの逆引きマップ
  const cardOwnerMap = new Map();
  for (const ally of bs.allies) {
    const p = runState.plannedActions[ally.allyId];
    if (Array.isArray(p?.tempCardUids)) {
      for (const uid of p.tempCardUids) {
        cardOwnerMap.set(uid, ally);
      }
    }
  }

  const handCards = (saveData.ownedCards || []).filter(c => !equippedCardSet.has(c.uid));
  const isOneTurnMode = bs.maxTurns === 1;

  // 選択中キャラクターの武器＆その他装備情報の生成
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

  // 左パネル用：技を放つ対象（ターゲット）選択HTML
  const targetSelectorHtml = buildLeftTargetSelectorHtml(bs, selectedAlly, activePlan, activeSkill);

  // 中央上：各味方の行動サマリー
  const partyActionSummaryHtml = bs.allies
    .filter(a => a.currentHp > 0)
    .map(a => {
      const p = runState.plannedActions[a.allyId] || {};
      const sk = getSkillMaster(p.skillId);
      const cnt = (p.tempCardUids || []).length;
      return `<span class="socket-pill">${a.name.split("・")[0]}：${sk?.name || "-"} (カード${cnt}枚)</span>`;
    })
    .join("");

  dynamicRoot.innerHTML = `
    <div class="battle-workspace">
      <!-- ==========================================
           左端：パーティーキャラ・武器・技・対象選択パネル
           ========================================== -->
      <aside class="battle-left-sidebar">
        <!-- 1. パーティーのキャラクター選択 -->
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
              const sk = getSkillMaster(p.skillId);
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

        <!-- 2. 選択中キャラクターの武器＆装備 -->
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

        <!-- 3. 使用する技の選択 -->
        <div class="left-section-box">
          <div class="left-section-title">
            <span>⚡ 使用する技を選択</span>
            <span>4枠</span>
          </div>
          ${
            selectedAlly && selectedAlly.currentHp > 0
              ? (selectedAlly.selectedSkills || [])
                  .map(sId => {
                    const sk = getSkillMaster(sId);
                    if (!sk) return "";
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

        <!-- 4. 技を放つ対象（ターゲット）選択 -->
        <div class="left-section-box">
          <div class="left-section-title">
            <span>🎯 技を放つ対象を選択</span>
            <span>${activeSkill?.name || ""}</span>
          </div>
          ${targetSelectorHtml}
        </div>

        <!-- 5. バトルログ（コンパクト表示） -->
        <div class="left-section-box" id="battle-log-panel">
          <div class="left-section-title">
            <span>📜 バトルログ</span>
          </div>
          <div id="battle-logs-list" style="max-height:145px; overflow-y:auto;">
            ${(bs.logs || [])
              .slice(-18)
              .reverse()
              .map(l => `<div class="log-item ${l.type || ""}">${l.text}</div>`)
              .join("")}
          </div>
        </div>
      </aside>

      <!-- ==========================================
           中央エリア：上（敵味方の名前・HP・行動決定ボタン）＋ 下（円弧状の手札カード）
           ========================================== -->
      <section class="battle-center-stage">
        <!-- 中央上：敵と味方の名前・HP・行動決定ボタン -->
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
            </div>
            <button type="button" class="btn btn-small btn-secondary" id="btn-battle-suspend">
              ⏸ 中断して拠点へ
            </button>
          </div>

          <!-- 敵の名前・HP（物防・特防付き） -->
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

          <!-- 中央上の行動決定ボタンバー -->
          <div class="center-action-decision-strip">
            <div style="display:flex; flex-wrap:wrap; gap:5px; align-items:center;">
              ${partyActionSummaryHtml}
            </div>
            <button type="button" class="btn-execute-big" id="btn-center-execute-turn">
              ⚔️ 行動決定（ターン実行）
            </button>
          </div>

          <!-- 味方の名前・HP -->
          <div class="arena-row-label">🛡️ PARTY（クリックで操作キャラ切替）</div>
          <div class="battle-arena-grid" id="battle-allies-grid">
            ${bs.allies
              .map(ally => {
                const isDead = ally.currentHp <= 0;
                const isSelected = selectedAlly?.allyId === ally.allyId;
                const plan = runState.plannedActions[ally.allyId] || {};
                const plannedSkill = getSkillMaster(plan.skillId);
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
                          ? `<span class="socket-pill" style="background:rgba(245,158,11,0.3); color:#fde047; border-color:#f59e0b;">⚡ 負乗算反転!</span>`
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

        <!-- 中央下：自分の持ちカードを円弧状に選択配置 -->
        <div class="battle-center-bottom-hand">
          <div class="section-header" style="margin-bottom:4px;">
            <div>
              <h3>🃏 持ちカード（手札）— 円弧からクリックで【${selectedAlly ? selectedAlly.name.split("・")[0] : ""}】にセット</h3>
              <p class="sub-text" style="margin:0;">
                カードにカーソルを合わせると拡大表示されます（使用上限：1人あたり ${bs.consumeCardLimitPerAlly}枚/T）
              </p>
            </div>
            <span class="socket-pill">手札枚数：${handCards.length}枚</span>
          </div>

          <div class="arc-hand-stage" id="battle-arc-hand-stage"></div>
        </div>
      </section>
    </div>
  `;

  // ==========================================
  // 中央下：円弧状（ファン状）手札カードの配置とイベント
  // ==========================================
  const arcStage = dynamicRoot.querySelector("#battle-arc-hand-stage");
  if (arcStage) {
    if (handCards.length === 0) {
      arcStage.style.height = "90px";
      arcStage.innerHTML = `<p class="sub-text" style="text-align:center; padding-top:26px;">使用可能な持ちカード（未装備手札）がありません。</p>`;
    } else {
      const total = handCards.length;
      const centerIdx = (total - 1) / 2;
      // 枚数に応じて角度と横幅を自動調整し、綺麗な円弧を描く
      const angleStep = total <= 1 ? 0 : Math.min(6.2, 46 / (total - 1));
      const xStep = total <= 1 ? 0 : Math.min(112, 660 / (total - 1));

      handCards.forEach((cInst, idx) => {
        const offset = idx - centerIdx;
        const norm = total <= 1 ? 0 : offset / centerIdx;
        const rotDeg = (offset * angleStep).toFixed(2);
        const xPx = Math.round(offset * xStep);
        // 中央が高く、左右へ行くほど下がる円弧カーブ
        const yPx = Math.round(norm * norm * 36);

        const slot = document.createElement("div");
        slot.className = "arc-card-slot";
        slot.style.setProperty("--arc-x", `${xPx}px`);
        slot.style.setProperty("--arc-y", `${yPx}px`);
        slot.style.setProperty("--arc-rot", `${rotDeg}deg`);
        slot.style.setProperty("--arc-z", String(10 + idx));

        const cardEl = createCardElement(cInst);
        const ownerAlly = cardOwnerMap.get(cInst.uid) || null;
        const isMine = selectedAlly && ownerAlly?.allyId === selectedAlly.allyId;

        if (isMine) {
          slot.classList.add("is-mine");
          cardEl.classList.add("consume-checked");
          const tag = document.createElement("div");
          tag.className = "consume-tag";
          tag.textContent = `✓ ${selectedAlly.name.split("・")[0]} が使用`;
          cardEl.appendChild(tag);
        } else if (ownerAlly) {
          slot.classList.add("is-other");
          cardEl.classList.add("card-assigned-other");
          const tag = document.createElement("div");
          tag.className = "other-ally-tag";
          tag.textContent = `📌 ${ownerAlly.name.split("・")[0]} 予約中`;
          cardEl.appendChild(tag);
        }

        slot.appendChild(cardEl);

        slot.addEventListener("click", () => {
          if (!selectedAlly || selectedAlly.currentHp <= 0 || !activePlan) return;
          const myList = activePlan.tempCardUids || [];
          const myIdx = myList.indexOf(cInst.uid);

          if (myIdx !== -1) {
            myList.splice(myIdx, 1);
          } else {
            if (myList.length >= bs.consumeCardLimitPerAlly) {
              alert(`1ターンに消費できるカードは1人あたり ${bs.consumeCardLimitPerAlly} 枚までです。`);
              return;
            }
            if (ownerAlly && runState.plannedActions[ownerAlly.allyId]) {
              const otherList = runState.plannedActions[ownerAlly.allyId].tempCardUids || [];
              runState.plannedActions[ownerAlly.allyId].tempCardUids = otherList.filter(
                id => id !== cInst.uid
              );
            }
            myList.push(cInst.uid);
          }
          activePlan.tempCardUids = myList;
          renderBattleScreen();
        });

        arcStage.appendChild(slot);
      });
    }
  }

  // ==========================================
  // イベントバインド
  // ==========================================

  // 行動決定ボタン
  dynamicRoot.querySelector("#btn-center-execute-turn")?.addEventListener("click", () => {
    const sysExec = document.getElementById("btn-execute-turn");
    if (sysExec) {
      sysExec.click();
    } else {
      handleExecuteTurn(latestBattleCallbacks);
    }
  });

  // 中断ボタン
  dynamicRoot.querySelector("#btn-battle-suspend")?.addEventListener("click", () => {
    saveSuspendedBattleRun();
    if (typeof latestBattleCallbacks.onBattleSuspended === "function") {
      latestBattleCallbacks.onBattleSuspended();
    } else {
      window.dispatchEvent(new CustomEvent("battle-suspended"));
    }
  });

  // 左パネル：キャラクター選択
  dynamicRoot.querySelectorAll(".btn-left-select-ally").forEach(btn => {
    btn.addEventListener("click", () => {
      runState.selectedBattleAllyId = btn.dataset.allyId;
      renderBattleScreen();
    });
  });

  // 左パネル：使用する技選択
  dynamicRoot.querySelectorAll(".btn-left-pick-skill").forEach(btn => {
    btn.addEventListener("click", () => {
      if (!activePlan) return;
      activePlan.skillId = btn.dataset.skillId;
      renderBattleScreen();
    });
  });

  // 左パネル：敵ターゲット選択
  dynamicRoot.querySelectorAll(".btn-left-target-enemy").forEach(btn => {
    btn.addEventListener("click", () => {
      if (!activePlan) return;
      activePlan.targetEnemyUid = btn.dataset.enemyUid;
      renderBattleScreen();
    });
  });

  // 左パネル：味方ターゲット選択（単体回復など）
  dynamicRoot.querySelectorAll(".btn-left-target-ally").forEach(btn => {
    btn.addEventListener("click", () => {
      if (!activePlan) return;
      activePlan.targetAllyId = btn.dataset.targetAllyId;
      renderBattleScreen();
    });
  });

  // 中央上：敵カードクリックでターゲット指定
  dynamicRoot.querySelectorAll(".enemy-unit").forEach(el => {
    el.addEventListener("click", () => {
      const uid = el.dataset.unitUid;
      const enemy = bs.enemies.find(e => e.uid === uid);
      if (!enemy || enemy.currentHp <= 0 || !activePlan) return;
      activePlan.targetEnemyUid = uid;
      renderBattleScreen();
    });
  });

  // 中央上：味方カードクリックで操作キャラ切替
  dynamicRoot.querySelectorAll(".ally-unit").forEach(el => {
    el.addEventListener("click", () => {
      const targetAlly = bs.allies.find(a => a.allyId === el.dataset.allyId);
      if (!targetAlly || targetAlly.currentHp <= 0) return;
      runState.selectedBattleAllyId = targetAlly.allyId;
      renderBattleScreen();
    });
  });
}

/**
 * 左パネル用：技種別に応じた対象（ターゲット）選択UI生成
 */
function buildLeftTargetSelectorHtml(bs, selectedAlly, activePlan, activeSkill) {
  if (!selectedAlly || !activePlan || !activeSkill) {
    return `<p class="sub-text">対象情報なし</p>`;
  }

  if (activeSkill.target === "all_enemies") {
    return `
      <div class="detail-chip" style="margin:0; border-color:#fb7185; text-align:center;">
        <strong style="color:#fda4af;">🔥 敵全体が攻撃対象です</strong>
      </div>
    `;
  }

  if (activeSkill.target === "all_allies") {
    return `
      <div class="detail-chip" style="margin:0; border-color:#34d399; text-align:center;">
        <strong style="color:#6ee7b7;">💚 味方全体が対象です</strong>
      </div>
    `;
  }

  if (activeSkill.target === "self") {
    return `
      <div class="detail-chip" style="margin:0; border-color:#38bdf8; text-align:center;">
        <strong style="color:#7dd3fc;">✨ 自分自身（${selectedAlly.name.split("・")[0]}）が対象です</strong>
      </div>
    `;
  }

  if (activeSkill.target === "ally") {
    const aliveAllies = bs.allies.filter(a => a.currentHp > 0);
    const chosenId =
      activePlan.targetAllyId && aliveAllies.some(a => a.allyId === activePlan.targetAllyId)
        ? activePlan.targetAllyId
        : aliveAllies.sort((a, b) => a.currentHp / a.maxHp - b.currentHp / b.maxHp)[0]?.allyId;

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
            <div style="font-size:0.72rem; color:#cbd5e1; margin-top:2px;">
              HP: ${Math.max(0, ally.currentHp)} / ${ally.maxHp}
            </div>
          </button>
        `;
      })
      .join("");
  }

  // デフォルト：敵単体ターゲット選択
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
  if (logPanel) {
    logPanel.style.display = "block";
  }
}

/**
 * 味方の装備・ソケットカード・一時消費カード・負乗算反転を反映した実効ステータス計算
 */
function computeAllyEffectiveStats(ally, tempCardUids = []) {
  const { saveData } = appState;
  const stats = {
    physAtk: ally.baseStats.physAtk,
    specAtk: ally.baseStats.specAtk,
    physDef: ally.baseStats.physDef,
    specDef: ally.baseStats.specDef,
    speed: ally.baseStats.speed
  };

  let mults = {
    physAtk: ally.tempModifiers?.physAtk || 1,
    specAtk: ally.tempModifiers?.specAtk || 1,
    physDef: ally.tempModifiers?.physDef || 1,
    specDef: ally.tempModifiers?.specDef || 1
  };
  let speedBonus = ally.tempModifiers?.speed || 0;

  const activeCardUids = [...tempCardUids];
  const loadout = saveData?.allyLoadouts?.[ally.allyId];
  if (loadout) {
    if (Array.isArray(loadout.charCardUids)) {
      activeCardUids.push(...loadout.charCardUids);
    }
    for (const slotKey of EQUIP_SLOT_KEYS) {
      const eqInst = getAllyEquippedItem(ally.allyId, slotKey);
      const resEq = resolveEquipment(eqInst);
      if (resEq) {
        stats.physAtk += resEq.physAtk || 0;
        stats.specAtk += resEq.specAtk || 0;
        stats.physDef += resEq.physDef || 0;
        stats.specDef += resEq.specDef || 0;
        stats.speed += resEq.speed || 0;
        if (Array.isArray(resEq.socketedCardUids)) {
          activeCardUids.push(...resEq.socketedCardUids);
        }
      }
    }
  }

  let negativeCount = 0;

  const applyModifierEntry = (entry, isMinusSide) => {
    if (!entry) return;
    if (typeof entry === "object" && !Array.isArray(entry)) {
      if (entry.stat && typeof entry.value === "number") {
        const val = entry.value;
        if (val < 0 || (entry.isMultiplier && val < 1)) {
          if (isMinusSide) negativeCount++;
        }
        if (entry.stat === "speed") speedBonus += val;
        else if (mults[entry.stat] !== undefined) mults[entry.stat] *= Math.abs(val);
        return;
      }
      for (const [k, v] of Object.entries(entry)) {
        if (typeof v !== "number") continue;
        if (v < 0 || (isMinusSide && v < 1)) negativeCount++;
        if (k === "speed") {
          speedBonus += v;
        } else if (mults[k] !== undefined) {
          mults[k] *= v < 0 ? Math.abs(v) : v;
        }
      }
    }
  };

  for (const cUid of activeCardUids) {
    const cInst = saveData?.ownedCards?.find(c => c.uid === cUid);
    const rc = resolveCard(cInst);
    if (!rc) continue;
    applyModifierEntry(rc.plus, false);
    applyModifierEntry(rc.minus, true);
  }

  const flipTriggered = negativeCount >= 2;
  if (flipTriggered) {
    mults.physAtk *= 1.45;
    mults.specAtk *= 1.45;
    mults.physDef *= 1.35;
    mults.specDef *= 1.35;
  }

  return {
    physAtk: Math.max(1, Math.round(stats.physAtk * mults.physAtk)),
    specAtk: Math.max(1, Math.round(stats.specAtk * mults.specAtk)),
    physDef: Math.max(1, Math.round(stats.physDef * mults.physDef)),
    specDef: Math.max(1, Math.round(stats.specDef * mults.specDef)),
    speed: Math.max(1, Math.round(stats.speed + speedBonus)),
    flipTriggered
  };
}

/**
 * ターン実行処理（行動順ソート・攻撃／被弾エフェクト再生・カード消費記録・勝敗判定）
 */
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
        text: `⚡【負乗算反転】${ally.name} の負効果同士が掛け合わさりプラスへ反転！能力大幅上昇！`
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
      const skill = getSkillMaster(plan.skillId || ally.selectedSkills?.[0]);
      const eff = allyEffMap[ally.allyId];

      if (skill.category === "heal") {
        const aliveAllies = bs.allies.filter(a => a.currentHp > 0);
        let targets = [];
        if (skill.target === "all_allies") {
          targets = aliveAllies;
        } else {
          const picked = aliveAllies.find(a => a.allyId === plan.targetAllyId);
          const lowest = [...aliveAllies].sort(
            (a, b) => a.currentHp / a.maxHp - b.currentHp / b.maxHp
          )[0];
          targets = [picked || lowest].filter(Boolean);
        }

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

        let targets = [];
        if (skill.target === "all_enemies") {
          targets = aliveEnemies;
        } else {
          const chosen =
            aliveEnemies.find(e => e.uid === plan.targetEnemyUid) || aliveEnemies[0];
          targets = [chosen];
        }

        const isPhys = skill.category === "physical";
        const atkVal = isPhys ? eff.physAtk : eff.specAtk;
        const atkElem = skill.element && skill.element !== "none" ? skill.element : ally.element;

        for (const enemy of targets) {
          const defVal = isPhys ? enemy.stats.physDef : enemy.stats.specDef;
          const elemMult = getElementMultiplier(atkElem, enemy.element);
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

      const frontliners = aliveAllies.filter(a => !getRoleMaster(a.role).isBacklineProtected);
      const pool = frontliners.length > 0 ? frontliners : aliveAllies;
      const targetAlly = pool[Math.floor(Math.random() * pool.length)];

      const useSpec = enemy.stats.specAtk > enemy.stats.physAtk;
      const eAtk = useSpec ? enemy.stats.specAtk : enemy.stats.physAtk;
      const aDef = useSpec ? targetAlly.baseStats.specDef : targetAlly.baseStats.physDef;
      const elemMult = getElementMultiplier(enemy.element, targetAlly.element);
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
      const waveGold = bs.enemies.reduce((sum, e) => sum + (e.goldReward || 40), 0);
      saveData.gold = (saveData.gold || 0) + waveGold;
      runState.earnedGold = (runState.earnedGold || 0) + waveGold;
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
