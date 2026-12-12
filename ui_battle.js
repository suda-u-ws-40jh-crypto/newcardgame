// ==========================================
// ui_battle.js : バトル画面描画（敵の物防・特防表示）・負乗算反転計算・攻撃/被弾エフェクト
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
  createCardElement,
  formatPlusText,
  formatMinusText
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

  // 既存の静的ボタン（#btn-execute-turn 等）を保持したまま動的エリアを構築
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

  // 他の味方がこのターン消費予約中のカード
  const reservedByOthers = new Set();
  for (const [aId, plan] of Object.entries(runState.plannedActions || {})) {
    if (aId !== selectedAlly?.allyId && Array.isArray(plan?.tempCardUids)) {
      plan.tempCardUids.forEach(uid => reservedByOthers.add(uid));
    }
  }

  const handCards = (appState.saveData?.ownedCards || []).filter(
    c => !equippedCardSet.has(c.uid) && !reservedByOthers.has(c.uid)
  );

  const isOneTurnMode = bs.maxTurns === 1;

  dynamicRoot.innerHTML = `
    <!-- バトル上部ステータスバー -->
    <div class="panel" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
      <div style="display:flex; align-items:center; flex-wrap:wrap; gap:8px;">
        <strong style="font-size:1.05rem;">${bs.stageName}</strong>
        <span class="socket-pill">WAVE ${bs.waveNumber} / ${bs.totalWaves === Infinity ? "∞" : bs.totalWaves}</span>
        <span class="socket-pill" style="${
          isOneTurnMode
            ? "background:rgba(244,63,94,0.28); color:#fda4af; border-color:#f43f5e;"
            : "background:rgba(245,158,11,0.22); color:#fde047; border-color:#f59e0b;"
        }">
          ⏳ ターン：${bs.turn} / ${bs.maxTurns}
        </span>
        <span class="socket-pill">手札消費上限：1人 ${bs.consumeCardLimitPerAlly}枚/T</span>
      </div>
      <div style="display:flex; gap:8px;">
        <button type="button" class="btn btn-small btn-secondary" id="btn-battle-suspend">
          ⏸ 中断して拠点へ戻る
        </button>
      </div>
    </div>

    <!-- 敵フィールド（物防・特防を常時表示） -->
    <div class="panel">
      <div class="section-header">
        <h3>👾 敵ユニット（クリックでターゲット指定）</h3>
        <span class="sub-text">物防・特防を確認して物理技／特殊技を使い分けよう</span>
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

    <!-- 味方パーティーフィールド -->
    <div class="panel">
      <div class="section-header">
        <h3>🛡️ 味方パーティー（クリックで行動＆消費カード設定）</h3>
        <span class="sub-text">前衛（攻撃役・防御役）生存中は補助役が単体攻撃から守られます</span>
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
                      ? `<span class="socket-pill" style="background:rgba(245,158,11,0.3); color:#fde047; border-color:#f59e0b;">⚡ 負乗算反転中!</span>`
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

    <!-- 選択中キャラクターの技＆消費カード選択 -->
    ${
      selectedAlly && selectedAlly.currentHp > 0
        ? `
      <div class="panel">
        <div class="section-header">
          <div>
            <h3>⚡ ${selectedAlly.name} の行動スキル選択</h3>
            <p class="sub-text">使用する技を選択してください（選択中の消費カード：${(activePlan?.tempCardUids || []).length} / ${bs.consumeCardLimitPerAlly}枚）</p>
          </div>
          ${
            !document.getElementById("btn-execute-turn")
              ? `<button type="button" class="btn btn-accent" id="btn-fallback-execute-turn">⚔️ ターン実行</button>`
              : ""
          }
        </div>

        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:8px; margin-bottom:12px;">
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

        <h4>🃏 このターン消費して強化する手札カード（クリックで選択／解除）</h4>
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
      <div id="battle-logs-list" style="max-height:190px; overflow-y:auto;">
        ${(bs.logs || [])
          .slice(-25)
          .reverse()
          .map(l => `<div class="log-item ${l.type || ""}">${l.text}</div>`)
          .join("")}
      </div>
    </div>
  `;

  // 手札カードの描画
  const handGrid = dynamicRoot.querySelector("#battle-hand-cards-grid");
  if (handGrid && selectedAlly && activePlan) {
    if (handCards.length === 0) {
      handGrid.innerHTML = `<p class="sub-text">消費可能な未装備手札カードがありません。</p>`;
    } else {
      for (const cInst of handCards) {
        const cardEl = createCardElement(cInst);
        cardEl.style.cursor = "pointer";
        const isChecked = (activePlan.tempCardUids || []).includes(cInst.uid);
        if (isChecked) {
          cardEl.classList.add("consume-checked");
          const tag = document.createElement("div");
          tag.className = "consume-tag";
          tag.textContent = "✓ このターン消費";
          cardEl.appendChild(tag);
        }

        cardEl.addEventListener("click", () => {
          const list = activePlan.tempCardUids || [];
          const idx = list.indexOf(cInst.uid);
          if (idx !== -1) {
            list.splice(idx, 1);
          } else {
            if (list.length >= bs.consumeCardLimitPerAlly) {
              alert(`1ターンに消費できるカードは1人あたり ${bs.consumeCardLimitPerAlly} 枚までです。`);
              return;
            }
            list.push(cInst.uid);
          }
          activePlan.tempCardUids = list;
          renderBattleScreen();
        });

        handGrid.appendChild(cardEl);
      }
    }
  }

  // イベントバインド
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

  dynamicRoot.querySelectorAll(".btn-pick-skill").forEach(el => {
    el.addEventListener("click", () => {
      if (!activePlan) return;
      activePlan.skillId = el.dataset.skillId;
      renderBattleScreen();
    });
  });

  dynamicRoot.querySelector("#btn-fallback-execute-turn")?.addEventListener("click", () => {
    handleExecuteTurn(latestBattleCallbacks);
  });
}

export function renderBattleSidebar() {
  const { runState } = appState;
  const logPanel = document.getElementById("battle-log-panel");
  if (logPanel && runState) {
    logPanel.style.display = runState.isLogViewOpen === false ? "block" : "block";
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
      // { stat: "physAtk", mult: 1.3 } 形式または { physAtk: 1.3 } 形式に対応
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

  // 負乗算反転（マイナス効果が2つ以上重なるとマイナス×マイナス＝プラス反転で全攻撃・防御1.45倍ボーナス！）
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

  // 各味方の実効ステータス計算＆消費カード回収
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
        // クリア後の持ち帰りで選択できるよう使用済マークを記録
        markRunCardConsumed(cUid, cardObj);
        consumedThisTurn.push(cUid);
      }
    }
    plan.tempCardUids = [];
  }

  // 消費されたカードを手持ちから削除
  if (consumedThisTurn.length > 0) {
    const removeSet = new Set(consumedThisTurn);
    saveData.ownedCards = saveData.ownedCards.filter(c => !removeSet.has(c.uid));
  }

  // 行動タイムライン作成（速度順）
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

  // 行動解決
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
        // 攻撃スキル（物理 or 特殊）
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
      // 敵の攻撃（前衛生存中は補助役を単体攻撃から保護）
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

  // 先に画面を再描画し、その直後に攻撃・被弾エフェクトを連続再生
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

/**
 * 攻撃・被弾アニメーション（踏み込み・属性斬撃・シェイク・ダメージポップアップ）を順次再生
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
    }, idx * 210);
  });

  const totalWait = events.length * 210 + 380;
  setTimeout(() => {
    if (typeof onComplete === "function") onComplete();
  }, totalWait);
}
