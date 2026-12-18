// ==========================================
// js/battle/battle_engine.js : 大/小WAVE進行・技カード＆特殊効果・同期アクション生成
// ==========================================

import {
  appState, persistSaveData, getCurrentTurnConsumeLimit,
  ENDLESS_CARRYOVER_CARD_LIMIT, updateEndlessMaxWave
} from "../core/state.js";

import {
  STAGES, ENEMY_TEMPLATES, RARITIES,
  findCharacterMaster, getRoleMaster, getElementMultiplier, resolveCard
} from "../core/masters.js";

import {
  computeAllyEffectiveStats, calculateSkillCardDamage, calculateHealCardAmount
} from "./calc_flip.js";

export function startStageRun(stageId) {
  const stage = STAGES.find(s => s.id === stageId) || STAGES[0];
  return initializeRunSession({
    stageId: stage.id,
    stageName: stage.name,
    majorWaves: stage.majorWaves || 2,
    minorWavesPerMajor: stage.minorWavesPerMajor || 2,
    maxTurns: stage.maxTurns || 5,
    isEndless: false,
    startMajorWave: 1,
    goldMultiplier: stage.goldMultiplier || 1.0,
    cardBonusDraw: stage.cardBonusDraw || 0,
    luckBonus: stage.luckBonus || 0,
    enemyScaleMult: stage.enemyScaleMult || 1.0,
    endlessDeckCardUids: null
  });
}

export function startEndlessRun(selectedCardUids = [], startMajorWave = 1) {
  const maxAllowed = Math.max(1, Number(appState.saveData?.endlessMaxMajorWave || 1));
  const clampedStart = Math.max(1, Math.min(maxAllowed, Math.floor(Number(startMajorWave) || 1)));
  return initializeRunSession({
    stageId: "endless_abyss",
    stageName: "エンドレス深淵モード",
    majorWaves: Infinity,
    minorWavesPerMajor: 3,
    maxTurns: 5,
    isEndless: true,
    startMajorWave: clampedStart,
    goldMultiplier: 1.0,
    cardBonusDraw: 0,
    luckBonus: 2,
    enemyScaleMult: 1.0,
    endlessDeckCardUids: Array.isArray(selectedCardUids) ? selectedCardUids.slice(0, 12) : []
  });
}

export function resumeSuspendedRun() {
  if (!appState.saveData?.suspendedRun?.runState) return false;
  appState.runState = JSON.parse(JSON.stringify(appState.saveData.suspendedRun.runState));
  return true;
}

export function getBuffUidsAssignedToAlly(allyId) {
  const { runState } = appState;
  if (!runState) return [];
  const map = runState.plannedBuffTargets || {};
  return Object.entries(map)
    .filter(([, targetId]) => targetId === allyId)
    .map(([uid]) => uid);
}

export function finalizeEndlessCarryoverCards(selectedUids = null) {
  const { saveData, runState } = appState;
  if (!saveData || !runState || !runState.isEndless) return [];

  const obtained = Array.isArray(runState.runObtainedCards) ? runState.runObtainedCards : [];
  if (obtained.length === 0) return [];

  const obtainedSet = new Set(obtained.map(c => c.uid));
  const keptUids = Array.isArray(selectedUids)
    ? selectedUids.filter(uid => obtainedSet.has(uid)).slice(0, ENDLESS_CARRYOVER_CARD_LIMIT)
    : [...obtained]
        .sort((a, b) => RARITIES.indexOf(b.rarity || "N") - RARITIES.indexOf(a.rarity || "N"))
        .slice(0, ENDLESS_CARRYOVER_CARD_LIMIT)
        .map(c => c.uid);

  const keptSet = new Set(keptUids);
  const discardedUids = new Set(obtained.filter(c => !keptSet.has(c.uid)).map(c => c.uid));
  if (discardedUids.size > 0) {
    saveData.ownedCards = (saveData.ownedCards || []).filter(c => !discardedUids.has(c.uid));
  }
  runState.runObtainedCards = obtained.filter(c => keptSet.has(c.uid));
  persistSaveData();
  return runState.runObtainedCards;
}

function initializeRunSession(cfg) {
  const { saveData } = appState;
  const partyIds = (saveData.partyAllyIds || []).slice(0, 3);

  const allies = partyIds.map(id => {
    const m = findCharacterMaster(id);
    if (!m) return null;
    const tempAlly = {
      allyId: m.id, name: m.name, element: m.element, role: m.role,
      baseStats: { ...m.baseStats },
      tempModifiers: { maxHp: 1, physAtk: 1, specAtk: 1, physDef: 1, specDef: 1, speed: 1 },
      statuses: {}
    };
    const eff = computeAllyEffectiveStats(tempAlly, []);
    return { ...tempAlly, maxHp: eff.maxHp, currentHp: eff.maxHp };
  }).filter(Boolean);

  const majorWave = cfg.startMajorWave;
  const minorWave = 1;
  const enemies = generateWaveEnemies(majorWave, minorWave, cfg.minorWavesPerMajor, cfg.isEndless, cfg);

  const plannedActions = {};
  for (const ally of allies) {
    plannedActions[ally.allyId] = {
      skillCardUid: null,
      fallbackAction: "basic", // "basic" | "guard"
      targetEnemyUid: enemies[0]?.uid || null,
      targetAllyId: allies[0]?.allyId || null
    };
  }

  appState.runState = {
    stageId: cfg.stageId,
    isEndless: cfg.isEndless,
    goldMultiplier: cfg.goldMultiplier,
    cardBonusDraw: cfg.cardBonusDraw,
    luckBonus: cfg.luckBonus,
    enemyScaleMult: cfg.enemyScaleMult,
    endlessDeckCardUids: cfg.endlessDeckCardUids,
    selectedBattleAllyId: allies[0]?.allyId || null,
    earnedGold: 0,
    totalTurnsUsed: 0,
    runObtainedCards: [],
    consumedCardsArchive: [],
    plannedActions,
    plannedBuffTargets: {},
    battleState: {
      stageName: cfg.stageName,
      majorWave,
      minorWave,
      majorWaves: cfg.majorWaves,
      minorWavesPerMajor: cfg.minorWavesPerMajor,
      turn: 1,
      maxTurns: cfg.maxTurns,
      status: "ongoing",
      consumeCardLimitTotal: getCurrentTurnConsumeLimit() * Math.max(1, allies.length),
      allies,
      enemies,
      lastTurnFeed: [`⚔️ ${cfg.stageName} WAVE ${majorWave}-${minorWave} 開始！手札の技カードやバフカードを選んでください。`],
      logs: [{ type: "flip", text: `⚔️ WAVE ${majorWave}-${minorWave} 開始！（制限${cfg.maxTurns}T / 敵${enemies.length}体）` }]
    }
  };

  if (cfg.isEndless) updateEndlessMaxWave(majorWave, minorWave);
  saveData.suspendedRun = null;
  persistSaveData();
  return appState.runState;
}

export function generateWaveEnemies(majorWave = 1, minorWave = 1, minorPerMajor = 3, isEndless = false, cfg = {}) {
  const isBossWave = minorWave === minorPerMajor;
  const effectiveWave = (majorWave - 1) * minorPerMajor + minorWave;
  const stageScaleMult = Number(cfg.enemyScaleMult || appState.runState?.enemyScaleMult || 1.0);
  const goldMult = Number(cfg.goldMultiplier || appState.runState?.goldMultiplier || 1.0);

  const count = isBossWave
    ? (isEndless ? 3 : 2 + Math.min(1, majorWave - 1))
    : Math.min(4, 2 + Math.floor(effectiveWave / 3));

  const scale = (isEndless
    ? 1 + (effectiveWave - 1) * 0.28 + Math.pow(Math.max(0, majorWave - 1), 1.35) * 0.35
    : 1 + (effectiveWave - 1) * 0.20) * stageScaleMult;

  const list = [];
  for (let i = 0; i < count; i++) {
    const isBoss = isBossWave && i === 0;
    const tpl = ENEMY_TEMPLATES[(effectiveWave * 2 + i) % ENEMY_TEMPLATES.length];
    const bossMult = isBoss ? (isEndless ? 2.1 : 1.75) : 1.0;

    const maxHp = Math.round((isEndless ? 190 : 150) * scale * bossMult);
    list.push({
      uid: `enm_${majorWave}_${minorWave}_${i}_${Math.random().toString(36).slice(2, 6)}`,
      templateId: tpl.id,
      name: isBoss ? `【大ボス】${tpl.name}` : `${tpl.name} Lv.${effectiveWave}`,
      element: tpl.element,
      isBoss,
      maxHp,
      currentHp: maxHp,
      statuses: {},
      goldReward: Math.round((45 + effectiveWave * (isEndless ? 22 : 16)) * bossMult * goldMult),
      stats: {
        physAtk: Math.round((isEndless ? 38 : 30) * scale * (isBoss ? 1.25 : 1)),
        specAtk: Math.round((isEndless ? 36 : 28) * scale * (isBoss ? 1.25 : 1)),
        physDef: Math.round(18 * (1 + (scale - 1) * 0.72)),
        specDef: Math.round(18 * (1 + (scale - 1) * 0.72)),
        speed: 22 + i * 4 + majorWave * 3
      }
    });
  }
  return list;
}

export function buildTurnOrderTimeline() {
  const bs = appState.runState?.battleState;
  if (!bs) return [];
  const timeline = [];
  for (const ally of bs.allies) {
    if (ally.currentHp <= 0) continue;
    const eff = computeAllyEffectiveStats(ally, getBuffUidsAssignedToAlly(ally.allyId));
    timeline.push({ side: "ally", id: ally.allyId, name: ally.name, element: ally.element, speed: eff.speed });
  }
  for (const enemy of bs.enemies) {
    if (enemy.currentHp <= 0) continue;
    const spd = Math.round(enemy.stats.speed * (enemy.statuses?.delay > 0 ? 0.75 : 1));
    timeline.push({ side: "enemy", id: enemy.uid, name: enemy.name, element: enemy.element, speed: spd });
  }
  timeline.sort((a, b) => b.speed - a.speed);
  return timeline;
}

function getAllyPlannedActionInfo(ally, plan) {
  const { saveData } = appState;
  if (plan?.skillCardUid) {
    const raw = saveData.ownedCards.find(c => c.uid === plan.skillCardUid);
    const rc = resolveCard(raw);
    if (rc && (rc.cardType === "skill_attack" || rc.cardType === "skill_heal")) {
      return {
        isCard: true, cardUid: rc.uid, name: rc.name, cardType: rc.cardType,
        element: rc.element, skillCategory: rc.skillCategory,
        targetType: rc.targetType, power: rc.power, specialEffect: rc.specialEffect
      };
    }
  }
  if (plan?.fallbackAction === "guard") {
    return { isCard: false, name: "防御", cardType: "guard", element: ally.element, specialEffect: "none" };
  }
  const prefersSpec = (ally.baseStats?.specAtk || 0) > (ally.baseStats?.physAtk || 0);
  return {
    isCard: false, name: "基本攻撃", cardType: "skill_attack", element: ally.element,
    skillCategory: prefersSpec ? "special" : "physical",
    targetType: "single_enemy", power: 0.7, specialEffect: "none"
  };
}

export function markRunCardConsumed(cardObj) {
  if (!appState.runState || !cardObj) return;
  if (!Array.isArray(appState.runState.consumedCardsArchive)) appState.runState.consumedCardsArchive = [];
  appState.runState.consumedCardsArchive.push(JSON.parse(JSON.stringify(cardObj)));
}

export function restoreConsumedRunCards() {
  const { saveData, runState } = appState;
  if (!saveData || !runState || !Array.isArray(runState.consumedCardsArchive)) return 0;
  const existing = new Set((saveData.ownedCards || []).map(c => c.uid));
  let cnt = 0;
  for (const c of runState.consumedCardsArchive) {
    if (!existing.has(c.uid)) {
      saveData.ownedCards.push(c);
      existing.add(c.uid);
      cnt += 1;
    }
  }
  runState.consumedCardsArchive = [];
  return cnt;
}

function tickUnitStatus(unit, isEnemy, steps, logs) {
  if (!unit.statuses) unit.statuses = {};
  const selector = isEnemy ? `[data-unit-uid="${unit.uid}"]` : `[data-ally-id="${unit.allyId}"]`;

  for (const [key, pct, label, elem] of [
    ["burn", 0.06, "やけど", "fire"],
    ["poison", 0.05, "猛毒", "dark"]
  ]) {
    if (unit.statuses[key] > 0 && unit.currentHp > 0) {
      const dmg = Math.max(5, Math.round(unit.maxHp * pct));
      unit.currentHp = Math.max(0, unit.currentHp - dmg);
      unit.statuses[key] -= 1;
      const msg = `⚠️ ${unit.name} に「${label}」で ${dmg} ダメージ！`;
      logs.push({ type: "enemy", text: msg });
      steps.push({
        attackerSelector: null, targetSelector: selector, isEnemyAttack: true, element: elem,
        popupText: `-${dmg} (${label})`, popupType: "is-damage",
        hpAfter: unit.currentHp, maxHp: unit.maxHp, isDeadAfter: unit.currentHp <= 0, logText: msg
      });
    }
  }
  for (const k of ["armorBreak", "delay", "shield"]) {
    if (unit.statuses[k] > 0) unit.statuses[k] -= 1;
  }
}

export function executeBattleTurn() {
  const { saveData, runState } = appState;
  const bs = runState?.battleState;
  if (!saveData || !bs || bs.status !== "ongoing") return { outcome: "none", actionSteps: [] };

  const actionSteps = [];
  const turnFeed = [];
  const consumedUids = new Set();
  const allyEffMap = {};
  const guardingAllies = new Set();

  for (const ally of bs.allies) {
    if (ally.currentHp <= 0) continue;
    const buffUids = getBuffUidsAssignedToAlly(ally.allyId);
    const eff = computeAllyEffectiveStats(ally, buffUids);
    allyEffMap[ally.allyId] = eff;

    if (eff.flipTriggered && buffUids.length > 0) {
      const desc = eff.flippedDetails.map(d => `${d.label}×${d.mult}`).join("/");
      turnFeed.push(`⚡【負乗算強化】${ally.name}: ${desc}`);
      bs.logs.push({ type: "flip", text: `⚡【負乗算強化】${ally.name}: ${desc}` });
    }
    buffUids.forEach(uid => consumedUids.add(uid));

    const plan = runState.plannedActions[ally.allyId] || {};
    if (plan.fallbackAction === "guard" && !plan.skillCardUid) guardingAllies.add(ally.allyId);
    if (plan.skillCardUid) consumedUids.add(plan.skillCardUid);
  }

  // 消費前にカード情報を記録してから実行情報を確定
  const allyActionInfos = {};
  for (const ally of bs.allies) {
    allyActionInfos[ally.allyId] = getAllyPlannedActionInfo(ally, runState.plannedActions[ally.allyId]);
  }

  if (consumedUids.size > 0) {
    for (const uid of consumedUids) {
      const obj = saveData.ownedCards.find(c => c.uid === uid);
      if (obj) markRunCardConsumed(obj);
    }
    saveData.ownedCards = saveData.ownedCards.filter(c => !consumedUids.has(c.uid));
  }
  runState.plannedBuffTargets = {};
  for (const ally of bs.allies) {
    if (runState.plannedActions[ally.allyId]) {
      runState.plannedActions[ally.allyId].skillCardUid = null;
      runState.plannedActions[ally.allyId].fallbackAction = "basic";
    }
  }

  const timeline = [];
  for (const a of bs.allies) if (a.currentHp > 0) timeline.push({ side: "ally", actor: a, speed: allyEffMap[a.allyId].speed });
  for (const e of bs.enemies) if (e.currentHp > 0) timeline.push({ side: "enemy", actor: e, speed: Math.round(e.stats.speed * (e.statuses?.delay > 0 ? 0.75 : 1)) });
  timeline.sort((a, b) => b.speed - a.speed);

  for (const entry of timeline) {
    if (entry.actor.currentHp <= 0) continue;

    if (entry.actor.statuses?.stun > 0) {
      entry.actor.statuses.stun -= 1;
      const sel = entry.side === "enemy" ? `[data-unit-uid="${entry.actor.uid}"]` : `[data-ally-id="${entry.actor.allyId}"]`;
      const msg = `💫 ${entry.actor.name} は気絶していて動けない！`;
      bs.logs.push({ type: "enemy", text: msg });
      turnFeed.push(msg);
      actionSteps.push({
        attackerSelector: null, targetSelector: sel, isEnemyAttack: false, element: "light",
        popupText: "💫 気絶中", popupType: "is-buff", hpAfter: entry.actor.currentHp, maxHp: entry.actor.maxHp, logText: msg
      });
      continue;
    }

    if (entry.side === "ally") {
      const ally = entry.actor;
      const plan = runState.plannedActions[ally.allyId] || {};
      const act = allyActionInfos[ally.allyId];
      const eff = allyEffMap[ally.allyId];

      if (act.cardType === "guard") {
        const msg = `🛡️ ${ally.name} は身を守っている！（被ダメージ35%軽減）`;
        bs.logs.push({ type: "", text: msg });
        turnFeed.push(msg);
        actionSteps.push({
          attackerSelector: null, targetSelector: `[data-ally-id="${ally.allyId}"]`, isEnemyAttack: false,
          element: "water", popupText: "🛡️ 防御構え", popupType: "is-buff",
          hpAfter: ally.currentHp, maxHp: ally.maxHp, logText: msg
        });
      } else if (act.cardType === "skill_heal") {
        const aliveAllies = bs.allies.filter(a => a.currentHp > 0);
        const targets = act.targetType === "all_allies"
          ? aliveAllies
          : [aliveAllies.find(a => a.allyId === plan.targetAllyId) || aliveAllies[0]].filter(Boolean);

        for (const t of targets) {
          const healAmt = calculateHealCardAmount(eff, act);
          t.currentHp = Math.min(t.maxHp, t.currentHp + healAmt);
          let extra = "";
          if (act.specialEffect === "heal_cleanse") {
            t.statuses = { shield: t.statuses?.shield || 0 };
            extra = " + 浄化";
          } else if (act.specialEffect === "heal_shield") {
            t.statuses = { ...(t.statuses || {}), shield: 2 };
            extra = " + 護壁";
          }
          const msg = `💚 ${ally.name} の「${act.name}」▶ ${t.name} を ${healAmt} 回復${extra}！`;
          bs.logs.push({ type: "heal", text: msg });
          turnFeed.push(msg);
          actionSteps.push({
            attackerSelector: `[data-ally-id="${ally.allyId}"]`, targetSelector: `[data-ally-id="${t.allyId}"]`,
            isEnemyAttack: false, element: act.element, popupText: `+${healAmt}HP${extra}`, popupType: "is-heal",
            hpAfter: t.currentHp, maxHp: t.maxHp, isDeadAfter: false, logText: msg
          });
        }
      } else {
        const aliveEnemies = bs.enemies.filter(e => e.currentHp > 0);
        if (aliveEnemies.length === 0) break;
        const targets = act.targetType === "all_enemies"
          ? aliveEnemies
          : [aliveEnemies.find(e => e.uid === plan.targetEnemyUid) || aliveEnemies[0]];
        const atkElem = act.element && act.element !== "none" ? act.element : ally.element;

        for (const enemy of targets) {
          const elemMult = getElementMultiplier(atkElem, enemy.element);
          const dmgRes = calculateSkillCardDamage(eff, act, enemy.stats, enemy.statuses, elemMult);

          if (dmgRes.isEnemyHeal) {
            enemy.currentHp = Math.min(enemy.maxHp, enemy.currentHp + dmgRes.healAmount);
            const msg = `💚【攻撃力マイナス反転】${ally.name} の「${act.name}」▶ ${enemy.name} が ${dmgRes.healAmount} 回復！`;
            bs.logs.push({ type: "heal", text: msg });
            turnFeed.push(msg);
            actionSteps.push({
              attackerSelector: `[data-ally-id="${ally.allyId}"]`, targetSelector: `[data-unit-uid="${enemy.uid}"]`,
              isEnemyAttack: false, element: atkElem, popupText: `+${dmgRes.healAmount} (敵回復!)`, popupType: "is-heal",
              hpAfter: enemy.currentHp, maxHp: enemy.maxHp, isDeadAfter: false, logText: msg
            });
          } else {
            enemy.currentHp = Math.max(0, enemy.currentHp - dmgRes.damage);
            if (!enemy.statuses) enemy.statuses = {};
            let spTag = "";
            if (enemy.currentHp > 0) {
              if (act.specialEffect === "burn") { enemy.statuses.burn = 2; spTag = " 🔥やけど"; }
              else if (act.specialEffect === "poison") { enemy.statuses.poison = 3; spTag = " ☠️猛毒"; }
              else if (act.specialEffect === "armor_break") { enemy.statuses.armorBreak = 2; spTag = " 🛡️防砕"; }
              else if (act.specialEffect === "delay") { enemy.statuses.delay = 2; spTag = " ❄️遅延"; }
              else if (act.specialEffect === "stun" && Math.random() < (enemy.isBoss ? 0.2 : 0.4)) {
                enemy.statuses.stun = 1; spTag = " 💫気絶";
              }
            }
            const msg = `⚔️ ${ally.name} の「${act.name}」▶ ${enemy.name} に ${dmgRes.damage} ダメージ！${dmgRes.isCrit ? "（弱点/急所！）" : ""}${spTag}`;
            bs.logs.push({ type: "", text: msg });
            turnFeed.push(msg);
            actionSteps.push({
              attackerSelector: `[data-ally-id="${ally.allyId}"]`, targetSelector: `[data-unit-uid="${enemy.uid}"]`,
              isEnemyAttack: false, element: atkElem,
              popupText: `${dmgRes.isCrit ? "💥" : "-"}${dmgRes.damage}${spTag}`,
              popupType: dmgRes.isCrit ? "is-crit" : "is-damage",
              hpAfter: enemy.currentHp, maxHp: enemy.maxHp, isDeadAfter: enemy.currentHp <= 0, logText: msg
            });

            if (act.specialEffect === "drain" && dmgRes.damage > 0) {
              const drainAmt = Math.max(5, Math.round(dmgRes.damage * 0.3));
              ally.currentHp = Math.min(ally.maxHp, ally.currentHp + drainAmt);
              actionSteps.push({
                attackerSelector: null, targetSelector: `[data-ally-id="${ally.allyId}"]`,
                isEnemyAttack: false, element: "dark", popupText: `🩸+${drainAmt}HP`, popupType: "is-heal",
                hpAfter: ally.currentHp, maxHp: ally.maxHp, isDeadAfter: false,
                logText: `🩸 ${ally.name} が吸血で ${drainAmt} 回復！`
              });
            }
          }
        }
      }
      tickUnitStatus(ally, false, actionSteps, bs.logs);
    } else {
      const enemy = entry.actor;
      const aliveAllies = bs.allies.filter(a => a.currentHp > 0);
      if (aliveAllies.length === 0) break;

      const front = aliveAllies.filter(a => !getRoleMaster(a.role).isBacklineProtected);
      const pool = front.length > 0 ? front : aliveAllies;
      const target = pool[Math.floor(Math.random() * pool.length)];
      const tEff = allyEffMap[target.allyId] || computeAllyEffectiveStats(target, []);

      const useSpec = enemy.stats.specAtk > enemy.stats.physAtk;
      const eAtk = useSpec ? enemy.stats.specAtk : enemy.stats.physAtk;
      const aDef = useSpec ? tEff.specDef : tEff.physDef;
      const elemMult = getElementMultiplier(enemy.element, target.element);
      const guardMult = guardingAllies.has(target.allyId) ? 0.65 : 1.0;
      const dmg = Math.max(4, Math.round((eAtk * (enemy.isBoss ? 1.15 : 1.0) - aDef * 0.42) * elemMult * guardMult));

      target.currentHp = Math.max(0, target.currentHp - dmg);
      const msg = `🔥 ${enemy.name} の攻撃 ▶ ${target.name} に ${dmg} ダメージ！${guardMult < 1 ? "（防御軽減）" : ""}`;
      bs.logs.push({ type: "enemy", text: msg });
      turnFeed.push(msg);
      actionSteps.push({
        attackerSelector: `[data-unit-uid="${enemy.uid}"]`, targetSelector: `[data-ally-id="${target.allyId}"]`,
        isEnemyAttack: true, element: enemy.element, popupText: `-${dmg}`, popupType: "is-damage",
        hpAfter: target.currentHp, maxHp: target.maxHp, isDeadAfter: target.currentHp <= 0, logText: msg
      });
      tickUnitStatus(enemy, true, actionSteps, bs.logs);
    }
  }

  bs.lastTurnFeed = turnFeed.length > 0 ? turnFeed : ["行動なし"];
  bs.turn += 1;
  runState.totalTurnsUsed = (runState.totalTurnsUsed || 0) + 1;

  const allEnemiesDead = bs.enemies.every(e => e.currentHp <= 0);
  const allAlliesDead = bs.allies.every(a => a.currentHp <= 0);

  let outcome = "ongoing";
  if (allEnemiesDead) {
    bs.status = "victory";
    const waveGold = bs.enemies.reduce((s, e) => s + (e.goldReward || 45), 0);
    saveData.gold = Number(saveData.gold || 0) + waveGold;
    runState.earnedGold = Number(runState.earnedGold || 0) + waveGold;
    outcome = "wave_victory";
  } else if (allAlliesDead || bs.turn > bs.maxTurns) {
    bs.status = "defeat";
    outcome = bs.turn > bs.maxTurns && !allAlliesDead ? "turn_limit_over" : "defeat";
  }

  persistSaveData();
  return { outcome, actionSteps };
}

export function isFinalStageWave() {
  const bs = appState.runState?.battleState;
  if (!bs || appState.runState?.isEndless) return false;
  return bs.majorWave >= bs.majorWaves && bs.minorWave >= bs.minorWavesPerMajor;
}

export function advanceToNextWave() {
  const { saveData, runState } = appState;
  const bs = runState?.battleState;
  if (!bs) return;

  if (bs.minorWave < bs.minorWavesPerMajor) {
    bs.minorWave += 1;
  } else {
    bs.majorWave += 1;
    bs.minorWave = 1;
  }

  if (runState.isEndless) {
    updateEndlessMaxWave(bs.majorWave, bs.minorWave);
  }

  bs.turn = 1;
  bs.status = "ongoing";
  bs.enemies = generateWaveEnemies(bs.majorWave, bs.minorWave, bs.minorWavesPerMajor, runState.isEndless);

  for (const ally of bs.allies) {
    const eff = computeAllyEffectiveStats(ally, []);
    ally.maxHp = eff.maxHp;
    ally.statuses = {};
    if (ally.currentHp <= 0) {
      ally.currentHp = Math.max(1, Math.round(ally.maxHp * 0.5));
      bs.logs.push({ type: "heal", text: `✨ WAVEクリアの加護で ${ally.name} が復活！（HP: ${ally.currentHp}/${ally.maxHp}）` });
    } else {
      ally.currentHp = Math.min(ally.maxHp, ally.currentHp + Math.round(ally.maxHp * 0.25));
    }
    if (runState.plannedActions[ally.allyId]) {
      runState.plannedActions[ally.allyId].targetEnemyUid = bs.enemies[0]?.uid || null;
      runState.plannedActions[ally.allyId].skillCardUid = null;
      runState.plannedActions[ally.allyId].fallbackAction = "basic";
    }
  }
  runState.plannedBuffTargets = {};

  bs.logs.push({ type: "flip", text: `⚔️ WAVE ${bs.majorWave}-${bs.minorWave} 開始！（制限${bs.maxTurns}T / 敵${bs.enemies.length}体）` });
  persistSaveData();
}