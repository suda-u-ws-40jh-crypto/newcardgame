// ==========================================
// ui_battle.js : バトル画面描画（押しやすい上部行動決定・キャラ別カード選択・敵物防/特防表示・攻撃/被弾エフェクト）
// ==========================================

import {
  appState,
  EQUIP_SLOT_KEYS,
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
  resolveEquipment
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
  const { runState } = appState;
  if (!runState || !runState.battleState) return;

  syncGlobalHeaderStats();

  const screenBattle = document.getElementById("screen-battle");
  if (!screenBattle) return;

  // 古い静的ボタンが二重に見えないよう隠しつつイベント連携は維持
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
  const equippedCardSet = new Set(getAllEquippedCardUids());

  // どのカードがどのキャラクターに消費予約されているかの逆引きマップ
  const cardOwnerMap = new Map();
  for (const ally of bs.allies) {
    const p = runState.plannedActions[ally.allyId];
    if (Array.isArray(p?.tempCardUids)) {
      for (const uid of p.tempCardUids) {
        cardOwnerMap.set(uid, ally);
      }
    }
  }

  // 未装備の手札カード全件（他キャラ予約中も含めて一覧表示し、誰が使うか一目瞭然にする）
  const handCards = (appState.saveData?.ownedCards || []).filter(
    c => !equippedCardSet.has(c.uid)
  );

  const isOneTurnMode = bs.maxTurns === 1;

  // 各味方の行動サマリーテキスト
  const planSummaryHtml = bs.allies
    .filter(a => a.currentHp > 0)
    .map(a => {
      const p = runState.plannedActions[a.allyId] || {};
      const sk = getSkillMaster(p.skillId);
      const cnt = (p.tempCardUids || []).length;
      return `<span class="socket-pill">${a.name.split("・")[0]}：${sk?.name || "-"}（カード${cnt}枚）</span>`;
    })
    .join(" ");

  dynamicRoot.innerHTML = `
    <!-- 押しやすい上部固定・行動決定バー -->
    <div class="battle-sticky-actionbar">
      <div>
        <div style="display:flex; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:4px;">
          <strong>${bs.stageName}</strong>
          <span class="socket-pill">WAVE ${bs.waveNumber} / ${bs.totalWaves === Infinity ? "∞" : bs.totalWaves}</span>
          <span class="socket-pill" style="${
            isOneTurnMode
              ? "background:rgba(244,63,94,0.28); color:#fda4af; border-color:#f43f5e;"
              : "background:rgba(245,158,11,0.22); color:#fde047; border-color:#f59e0b;"
          }">
            ⏳ ターン：${bs.turn} / ${bs.maxTurns}
          </span>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:4px;">
          ${planSummaryHtml}
        </div>
      </div>

      <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
        <button type="button" class="btn btn-small btn-secondary" id="btn-battle-suspend">
          ⏸ 中断して拠点へ
        </button>
        <button type="button" class="btn btn-execute-big" id="btn-sticky-execute-turn">
          ⚔️ 行動決定・ターン実行
        </button>
      </div>
    </div>

    <!-- 敵・味方バトルフィールド（2カラム並置で見やすく表示） -->
    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(340px, 1fr)); gap:12px; margin-bottom:10px;">
      <!-- 敵フィールド（物防・特防を常時表示） -->
      <div class="panel" style="margin-bottom:0;">
        <div class="section-header">
          <h3>👾 敵ユニット（クリックでターゲット指定）</h3>
        </div>
        <div class="battle-arena-grid" id="battle-enemies-grid">
          ${bs.enemies
            .map(enemy => {
              const isDead = enemy.currentHp <= 0;
              const isTargeted = !isDead && activePlan?.targetEnemyUid === enemy.uid;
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
                    ${isTargeted ? `<span class="socket-pill" style="background:rgba(244,63,94,0.3); color:#fecdd3; border-color:#fb7185;">🎯 TARGET</span>` : ""}
                  </div>
                  <div class="hp-bar-track">
                    <div class="hp-bar-fill" style="width:${hpPct}%;"></div>
                  </div>
                  <div style="display:flex; justify-content:space-between; font-size:0.78rem;">
                    <span>HP: <strong>${Math.max(0, enemy.currentHp)}</strong> / ${enemy.maxHp}</span>
                    <span style="color:#fbbf24;">報酬: ${enemy.goldReward}G</span>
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
      </div>

      <!-- 味方フィールド -->
      <div class="panel" style="margin-bottom:0;">
        <div class="section-header">
          <h3>🛡️ 味方パーティー（クリックで操作キャラ切替）</h3>
        </div>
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
                    <span style="color:#93c5fd;">予定技: <strong>${plannedSkill?.name || "-"}</strong></span>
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
    </div>

    <!-- キャラクターごとの行動技＆使用カード選択エリア -->
    ${
      selectedAlly && selectedAlly.currentHp > 0
        ? `
      <div class="panel">
        <div class="section-header">
          <div>
            <h3>⚡ キャラクター別：行動技＆消費カード設定</h3>
            <p class="sub-text">下のタブでキャラクターを切り替え、それぞれが使う技と消費カード（1人最大${bs.consumeCardLimitPerAlly}枚）を選択してください。</p>
          </div>
        </div>

        <!-- キャラクター切り替えタブ（誰がどのカードを使っているか一目で確認可能） -->
        <div class="ally-char-tabs">
          ${bs.allies
            .map(ally => {
              const isDead = ally.currentHp <= 0;
              const isTabActive = ally.allyId === selectedAlly.allyId;
              const p = runState.plannedActions[ally.allyId] || { tempCardUids: [] };
              const sk = getSkillMaster(p.skillId);
              const assignedBadges = (p.tempCardUids || [])
                .map(cUid => {
                  const ci = appState.saveData?.ownedCards?.find(c => c.uid === cUid);
                  const rc = resolveCard(ci);
                  return rc ? `<span class="socket-pill">${rc.name}</span>` : "";
                })
                .join("");

              return `
                <div class="ally-char-tab ${isTabActive ? "active" : ""} ${isDead ? "is-dead" : ""}"
                     data-tab-ally-id="${ally.allyId}">
                  <div style="display:flex; justify-content:space-between; align-items:center;">
                    <strong>${getElementBadgeHtml(ally.element)} ${ally.name}</strong>
                    <span class="socket-pill">${(p.tempCardUids || []).length}/${bs.consumeCardLimitPerAlly}枚</span>
                  </div>
                  <div class="sub-text" style="font-size:0.75rem; margin:3px 0;">
                    使用技：<strong>${sk?.name || "-"}</strong>
                  </div>
                  <div style="display:flex; flex-wrap:wrap; gap:4px; margin-top:4px;">
                    ${assignedBadges || `<span class="sub-text" style="font-size:0.72rem; margin:0;">消費カード未選択</span>`}
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>

        <!-- 選択中キャラの技一覧 -->
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(215px, 1fr)); gap:8px; margin-bottom:12px;">
          ${(selectedAlly.selectedSkills || [])
            .map(sId => {
              const sk = getSkillMaster(sId);
              if (!sk) return "";
              const isChosen = activePlan?.skillId === sId;
              return `
                <div class="detail-chip btn-pick-skill" data-skill-id="${sId}"
                     style="margin:0; cursor:pointer; ${isChosen ? "border-color:#38bdf8; background:rgba(30, 58, 138, 0.55);" : ""}">
                  <div style="display:flex; justify-content:space-between; align-items:center;">
                    <span>${getElementBadgeHtml(sk.element)} <strong>${sk.name}</strong></span>
                    ${isChosen ? `<span class="socket-pill" style="background:#0284c7; color:#fff;">選択中</span>` : ""}
                  </div>
                  <div class="sub-text" style="font-size:0.74rem; margin-top:4px;">${sk.description || ""}</div>
                </div>
              `;
            })
            .join("")}
        </div>

        <!-- 手札カード一覧（どのキャラに割り当てられているか明示＆クリックで割当/解除） -->
        <h4>🃏 【${selectedAlly.name}】が使用する手札カードを選択（クリックで割当／解除）</h4>
        <div class="cards-grid" id="battle-hand-cards-grid"></div>
      </div>
    `
        : ""
    }

    <!-- バトルログ -->
    <div class="panel" id="battle-log-panel">
      <div class="section-header">
        <h3>📜 バトルログ</h3>
      </div>
      <div id="battle-logs-list" style="max-height:175px; overflow-y:auto;">
        ${(bs.logs || [])
          .slice(-25)
          .reverse()
          .map(l => `<div class="log-item ${l.type || ""}">${l.text}</div>`)
          .join("")}
      </div>
    </div>
  `;

  // 手札カードの描画（キャラ別割当バッジ付き）
  const handGrid = dynamicRoot.querySelector("#battle-hand-cards-grid");
  if (handGrid && selectedAlly && activePlan) {
    if (handCards.length === 0) {
      handGrid.innerHTML = `<p class="sub-text">消費可能な未装備手札カードがありません。</p>`;
    } else {
      for (const cInst of handCards) {
        const cardEl = createCardElement(cInst);
        cardEl.style.cursor = "pointer";

        const ownerAlly = cardOwnerMap.get(cInst.uid) || null;
        const isMine = ownerAlly?.allyId === selectedAlly.allyId;

        if (isMine) {
          cardEl.classList.add("consume-checked");
          const tag = document.createElement("div");
          tag.className = "consume-tag";
          tag.textContent = `✓ ${selectedAlly.name.split("・")[0]} が使用`;
          cardEl.appendChild(tag);
        } else if (ownerAlly) {
          cardEl.classList.add("card-assigned-other");
          const tag = document.createElement("div");
          tag.className = "other-ally-tag";
          tag.textContent = `📌 ${ownerAlly.name.split("・")[0]} が予約中（クリックで変更）`;
          cardEl.appendChild(tag);
        }

        cardEl.addEventListener("click", () => {
          const myList = activePlan.tempCardUids || [];
          const myIdx = myList.indexOf(cInst.uid);

          if (myIdx !== -1) {
            // 自分の選択を解除
            myList.splice(myIdx, 1);
          } else {
            if (myList.length >= bs.consumeCardLimitPerAlly) {
              alert(`1ターンに消費できるカードは1人あたり ${bs.consumeCardLimitPerAlly} 枚までです。`);
              return;
            }
            // 他キャラが予約中だった場合はそちらから外して現在のキャラへ割り当て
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

        handGrid.appendChild(cardEl);
      }
    }
  }

  // イベントバインド
  dynamicRoot.querySelector("#btn-sticky-execute-turn")?.addEventListener("click", () => {
    const sysExec = document.getElementById("btn-execute-turn");
    if (sysExec) {
      sysExec.click();
    } else {
      handleExecuteTurn(latestBattleCallbacks);
    }
  });

  dynamicRoot.querySelector("#btn-battle-suspend")?.addEventListener("click", () => {
    saveSuspendedBattleRun();
    if (typeof latestBattleCallbacks.onBattleSuspended === "function") {
      latestBattleCallbacks.onBattleSuspended();
    } else {
      window.dispatchEvent(new CustomEvent("battle-suspended"));
    }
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
      runState.selectedBattleAllyId = el.dataset.allyId;
      renderBattleScreen();
    });
  });

  dynamicRoot.querySelectorAll(".ally-char-tab").forEach(el => {
    el.addEventListener("click", () => {
      const targetId = el.dataset.tabAllyId;
      const targetAlly = bs.allies.find(a => a.allyId === targetId);
      if (!targetAlly || targetAlly.currentHp <= 0) return;
      runState.selectedBattleAllyId = targetId;
      renderBattleScreen();
    });
  });

  dynamicRoot.querySelectorAll(".btn-pick-skill").forEach(el => {
    el.addEventListener("click", () => {
      if (!activePlan) return;
      activePlan.skillId = el.dataset.skillId;
      renderBattleScreen();
    });
  });
}

export function renderBattleSidebar() {
  const { runState } = appState;
  const logPanel = document.getElementById("battle-log-panel");
  if (logPanel && runState) {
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
        const targets =
          skill.target === "all_allies"
            ? bs.allies.filter(a => a.currentHp > 0)
            : [
                bs.allies
                  .filter(a => a.currentHp > 0)
                  .sort((a, b) => a.currentHp / a.maxHp - b.currentHp / b.maxHp)[0]
              ].filter(Boolean);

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
