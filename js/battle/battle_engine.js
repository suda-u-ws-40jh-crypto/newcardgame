// ==========================================
// js/battle/battle_engine.js : 探索開始・エンドレス持ち帰り4枚・1WAVEクリア時死亡キャラ復活
// ==========================================

import {
  appState,
  persistSaveData,
  getCurrentTurnConsumeLimit,
  ENDLESS_CARRYOVER_CARD_LIMIT
} from "../core/state.js";

import {
  STAGES,
  ENEMY_TEMPLATES,
  RARITIES,
  findCharacterMaster,
  getSkillMaster,
  getRoleMaster,
  getElementMultiplier
} from "../core/masters.js";

import {
  computeAllyEffectiveStats,
  calculateSkillDamage,
  calculateHealAmount
} from "./calc_flip.js";

export function startStageRun(stageId) {
  const stage = STAGES.find(s => s.id === stageId) || STAGES[0];
  return initializeRunSession({
    stageId: stage.id,
    stageName: stage.name,
    totalWaves: stage.totalWaves,
    maxTurns: stage.maxTurns,
    isEndless: false,
    endlessDeckCardUids: null
  });
}

export function startEndlessRun(selectedCardUids = []) {
  return initializeRunSession({
    stageId: "endless_abyss",
    stageName: "エンドレス深淵モード",
    totalWaves: Infinity,
    maxTurns: 5,
    isEndless: true,
    endlessDeckCardUids: Array.isArray(selectedCardUids) ? selectedCardUids.slice(0, 10) : []
  });
}

export function resumeSuspendedRun() {
  const { saveData } = appState;
  if (!saveData?.suspendedRun?.runState) return false;
  appState.runState = JSON.parse(JSON.stringify(saveData.suspendedRun.runState));
  return true;
}

export function finalizeEndlessCarryoverCards(selectedUids = null) {
  const { saveData, runState } = appState;
  if (!saveData || !runState || !runState.isEndless) return [];

  const obtained = Array.isArray(runState.runObtainedCards) ? runState.runObtainedCards : [];
  if (obtained.length === 0) return [];

  const obtainedUidSet = new Set(obtained.map(c => c.uid));

  let keptUids;
  if (Array.isArray(selectedUids) && selectedUids.length > 0) {
    keptUids = selectedUids
      .filter(uid => obtainedUidSet.has(uid))
      .slice(0, ENDLESS_CARRYOVER_CARD_LIMIT);
  } else {
    keptUids = [...obtained]
      .sort((a, b) => RARITIES.indexOf(b.rarity || "N") - RARITIES.indexOf(a.rarity || "N"))
      .slice(0, ENDLESS_CARRYOVER_CARD_LIMIT)
      .map(c => c.uid);
  }

  const keptSet = new Set(keptUids);
  const discardedUids = new Set(
    obtained.filter(c => !keptSet.has(c.uid)).map(c => c.uid)
  );

  if (discardedUids.size > 0) {
    saveData.ownedCards = (saveData.ownedCards || []).filter(c => !discardedUids.has(c.uid));
  }
  runState.runObtainedCards = obtained.filter(c => keptSet.has(c.uid));
  persistSaveData();
  return runState.runObtainedCards;
}

function initializeRunSession({
  stageId,
  stageName,
  totalWaves,
  maxTurns,
  isEndless,
  endlessDeckCardUids
}) {
  const { saveData } = appState;
  const partyIds = (saveData.partyAllyIds || []).slice(0, 3);

  const allies = partyIds
    .map(id => {
      const m = findCharacterMaster(id);
      if (!m) return null;
      const ld = saveData.allyLoadouts?.[id] || {};
      const tempAlly = {
        allyId: m.id,
        name: m.name,
        element: m.element,
        role: m.role,
        baseStats: { ...m.baseStats },
        selectedSkills: [...(ld.selectedSkills || m.defaultSkills || ["sk_slash"])],
        tempModifiers: { maxHp: 1, physAtk: 1, specAtk: 1, physDef: 1, specDef: 1, speed: 1 }
      };
      const initEff = computeAllyEffectiveStats(tempAlly, []);
      return {
        ...tempAlly,
        maxHp: initEff.maxHp,
        currentHp: initEff.maxHp
      };
    })
    .filter(Boolean);

  const enemies = generateWaveEnemies(1, isEndless, maxTurns);
  const consumeLimit = getCurrentTurnConsumeLimit();

  const plannedActions = {};
  for (const ally of allies) {
    plannedActions[ally.allyId] = {
      skillId: ally.selectedSkills[0] || "sk_slash",
      targetEnemyUid: enemies[0]?.uid || null,
      targetAllyId: allies[0]?.allyId || null,
      tempCardUids: []
    };
  }

  appState.runState = {
    stageId,
    isEndless,
    endlessCarryoverLimit: ENDLESS_CARRYOVER_CARD_LIMIT,
    endlessDeckCardUids: isEndless ? [...(endlessDeckCardUids || [])] : null,
    selectedBattleAllyId: allies[0]?.allyId || null,
    earnedGold: 0,
    totalTurnsUsed: 0,
    runObtainedCards: [],
    runDroppedEquipments: [],
    consumedCardsArchive: [],
    plannedActions,
    battleState: {
      stageName,
      waveNumber: 1,
      totalWaves,
      turn: 1,
      maxTurns,
      status: "ongoing",
      consumeCardLimitPerAlly: consumeLimit,
      allies,
      enemies,
      lastTurnFeed: [
        isEndless
          ? `♾️ エンドレス深淵開始！（持ち込み ${endlessDeckCardUids?.length || 0} 枚 ／ 終了時持ち帰り上限 ${ENDLESS_CARRYOVER_CARD_LIMIT} 枚）`
          : "戦闘開始！手札下のチェックボタンや数値入力で使用する「戦闘消費カード」と枚数を指定してください。"
      ],
      logs: [
        {
          type: "flip",
          text: `⚔️ ${stageName} WAVE 1 開始！（制限ターン：${maxTurns}T ／ 敵${enemies.length}体出現）`
        }
      ]
    }
  };

  saveData.suspendedRun = null;
  persistSaveData();
  return appState.runState;
}

export function generateWaveEnemies(waveNumber = 1, isEndless = false, maxTurns = 4) {
  const count = isEndless
    ? Math.min(6, 3 + Math.floor(waveNumber / 2))
    : Math.min(4, 2 + Math.floor(waveNumber / 2));

  const scale = isEndless
    ? 1 + (waveNumber - 1) * 0.55 + Math.pow(Math.max(0, waveNumber - 1), 1.45) * 0.22
    : 1 + (waveNumber - 1) * 0.26;

  const baseHpUnit = isEndless ? 185 : 150;
  const baseAtkUnit = isEndless ? 42 : 34;
  const baseDefUnit = isEndless ? 24 : 18;
  const turnAdjust = maxTurns === 1 ? 0.85 : 1.0;

  const list = [];
  for (let i = 0; i < count; i++) {
    const tpl = ENEMY_TEMPLATES[(waveNumber * 2 + i - 1) % ENEMY_TEMPLATES.length];
    const isBoss = i === 0 && (isEndless ? waveNumber >= 2 : waveNumber >= 3);
    const bossMult = isBoss ? (isEndless ? 1.5 : 1.35) : 1.0;

    const maxHp = Math.round(baseHpUnit * scale * bossMult * turnAdjust);
    list.push({
      uid: `enm_${waveNumber}_${i}_${Math.random().toString(36).slice(2, 6)}`,
      templateId: tpl.id,
      name: isBoss ? `【BOSS】${tpl.name}` : `${tpl.name} Lv.${waveNumber}`,
      element: tpl.element,
      maxHp,
      currentHp: maxHp,
      goldReward: Math.round((45 + waveNumber * (isEndless ? 24 : 18)) * bossMult),
      stats: {
        physAtk: Math.round(baseAtkUnit * scale * bossMult),
        specAtk: Math.round((baseAtkUnit - 2) * scale * bossMult),
        physDef: Math.round(baseDefUnit * (1 + (scale - 1) * 0.82)),
        specDef: Math.round(baseDefUnit * (1 + (scale - 1) * 0.82)),
        speed: 24 + i * 4 + waveNumber * (isEndless ? 4 : 2)
      }
    });
  }
  return list;
}

export function buildTurnOrderTimeline() {
  const { runState } = appState;
  const bs = runState?.battleState;
  if (!bs) return [];

  const timeline = [];
  for (const ally of bs.allies) {
    if (ally.currentHp <= 0) continue;
    const plan = runState.plannedActions[ally.allyId] || {};
    const eff = computeAllyEffectiveStats(ally, plan.tempCardUids || []);
    timeline.push({
      side: "ally",
      id: ally.allyId,
      name: ally.name,
      element: ally.element,
      speed: eff.speed,
      skillName: getSkillMaster(plan.skillId)?.name || "攻撃"
    });
  }

  for (const enemy of bs.enemies) {
    if (enemy.currentHp <= 0) continue;
    timeline.push({
      side: "enemy",
      id: enemy.uid,
      name: enemy.name,
      element: enemy.element,
      speed: enemy.stats.speed,
      skillName: "通常攻撃"
    });
  }

  timeline.sort((a, b) => b.speed - a.speed);
  return timeline;
}

export function markRunCardConsumed(cardUid, cardObj) {
  const { runState } = appState;
  if (!runState || !cardObj) return;
  if (!Array.isArray(runState.consumedCardsArchive)) {
    runState.consumedCardsArchive = [];
  }
  runState.consumedCardsArchive.push(JSON.parse(JSON.stringify(cardObj)));
}

export function restoreConsumedRunCards() {
  const { saveData, runState } = appState;
  if (!saveData || !runState || !Array.isArray(runState.consumedCardsArchive)) return 0;

  const existingUids = new Set((saveData.ownedCards || []).map(c => c.uid));
  let restored = 0;
  for (const c of runState.consumedCardsArchive) {
    if (!existingUids.has(c.uid)) {
      saveData.ownedCards.push(c);
      existingUids.add(c.uid);
      restored += 1;
    }
  }
  runState.consumedCardsArchive = [];
  return restored;
}

export function executeBattleTurn() {
  const { saveData, runState } = appState;
  const bs = runState?.battleState;
  if (!saveData || !bs || bs.status !== "ongoing") {
    return { outcome: "none", visualEvents: [] };
  }

  const visualEvents = [];
  const turnFeed = [];
  const consumedThisTurn = [];
  const allyEffMap = {};

  for (const ally of bs.allies) {
    if (ally.currentHp <= 0) continue;
    const plan = runState.plannedActions[ally.allyId] || { tempCardUids: [] };
    const tempUids = [...(plan.tempCardUids || [])];
    const eff = computeAllyEffectiveStats(ally, tempUids);
    allyEffMap[ally.allyId] = eff;

    if (eff.flipTriggered && tempUids.length > 0) {
      const desc = eff.flippedDetails.map(d => `${d.label} ×${d.mult}`).join(" / ");
      const msg = `⚡【負乗算大幅強化】${ally.name} のプラス枠×マイナス枠負乗算が噛み合い ${desc} に急上昇！`;
      bs.logs.push({ type: "flip", text: msg });
      turnFeed.push(msg);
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
      timeline.push({ side: "ally", actor: ally, speed: allyEffMap[ally.allyId].speed });
    }
  }
  for (const enemy of bs.enemies) {
    if (enemy.currentHp > 0) {
      timeline.push({ side: "enemy", actor: enemy, speed: enemy.stats.speed });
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
        const targets =
          skill.target === "all_allies"
            ? aliveAllies
            : [aliveAllies.find(a => a.allyId === plan.targetAllyId) || aliveAllies[0]].filter(Boolean);

        for (const t of targets) {
          const healAmt = calculateHealAmount(eff, skill);
          t.currentHp = Math.min(t.maxHp, t.currentHp + healAmt);
          const msg = `💚 ${ally.name} の「${skill.name}」▶ ${t.name} のHPが ${healAmt} 回復！`;
          bs.logs.push({ type: "heal", text: msg });
          turnFeed.push(msg);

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
        const targets = skill.target === "self" ? [ally] : bs.allies.filter(a => a.currentHp > 0);
        for (const t of targets) {
          if (!t.tempModifiers) {
            t.tempModifiers = { maxHp: 1, physAtk: 1, specAtk: 1, physDef: 1, specDef: 1, speed: 1 };
          }
          if (skill.buffStat === "atk") {
            t.tempModifiers.physAtk *= skill.buffValue || 1.25;
            t.tempModifiers.specAtk *= skill.buffValue || 1.25;
          } else if (skill.buffStat === "def") {
            t.tempModifiers.physDef *= skill.buffValue || 1.25;
            t.tempModifiers.specDef *= skill.buffValue || 1.25;
          } else if (skill.buffStat === "speed") {
            t.tempModifiers.speed = (t.tempModifiers.speed || 1) * (skill.buffValue || 1.25);
          }
          visualEvents.push({
            attackerSelector: `[data-ally-id="${ally.allyId}"]`,
            targetSelector: `[data-ally-id="${t.allyId}"]`,
            isEnemyAttack: false,
            element: skill.element || ally.element,
            popupText: "BUFF UP!",
            popupType: "is-buff"
          });
        }
        const msg = `✨ ${ally.name} の「${skill.name}」！味方の能力が乗算強化された！`;
        bs.logs.push({ type: "flip", text: msg });
        turnFeed.push(msg);
      } else {
        const aliveEnemies = bs.enemies.filter(e => e.currentHp > 0);
        if (aliveEnemies.length === 0) break;

        const targets =
          skill.target === "all_enemies"
            ? aliveEnemies
            : [aliveEnemies.find(e => e.uid === plan.targetEnemyUid) || aliveEnemies[0]];

        const atkElem = skill.element && skill.element !== "none" ? skill.element : ally.element;

        for (const enemy of targets) {
          const elemMult = getElementMultiplier(atkElem, enemy.element);
          const dmgResult = calculateSkillDamage(eff, skill, enemy.stats, elemMult);

          if (dmgResult.isEnemyHeal) {
            const healAmt = dmgResult.healAmount;
            enemy.currentHp = Math.min(enemy.maxHp, enemy.currentHp + healAmt);
            const msg = `💚【攻撃力マイナス反転】${ally.name} の「${skill.name}」▶ ${enemy.name} のHPが ${healAmt} 回復してしまった！`;
            bs.logs.push({ type: "heal", text: msg });
            turnFeed.push(msg);

            visualEvents.push({
              attackerSelector: `[data-ally-id="${ally.allyId}"]`,
              targetSelector: `[data-unit-uid="${enemy.uid}"]`,
              isEnemyAttack: false,
              element: atkElem,
              popupText: `+${healAmt} HP (敵回復!)`,
              popupType: "is-heal"
            });
          } else {
            const dmg = dmgResult.damage;
            enemy.currentHp = Math.max(0, enemy.currentHp - dmg);
            const isCrit = elemMult > 1.0;
            const msg = `⚔️ ${ally.name} の「${skill.name}」▶ ${enemy.name} に ${dmg} ダメージ！${
              elemMult > 1 ? "（弱点！）" : ""
            }`;
            bs.logs.push({ type: "", text: msg });
            turnFeed.push(msg);

            visualEvents.push({
              attackerSelector: `[data-ally-id="${ally.allyId}"]`,
              targetSelector: `[data-unit-uid="${enemy.uid}"]`,
              isEnemyAttack: false,
              element: atkElem,
              popupText: `${isCrit ? "💥 " : "-"}${dmg}`,
              popupType: isCrit ? "is-crit" : "is-damage"
            });
          }
        }
      }
    } else {
      const enemy = entry.actor;
      const aliveAllies = bs.allies.filter(a => a.currentHp > 0);
      if (aliveAllies.length === 0) break;

      const frontliners = aliveAllies.filter(a => !getRoleMaster(a.role).isBacklineProtected);
      const pool = frontliners.length > 0 ? frontliners : aliveAllies;
      const targetAlly = pool[Math.floor(Math.random() * pool.length)];
      const targetEff = allyEffMap[targetAlly.allyId] || computeAllyEffectiveStats(targetAlly, []);

      const useSpec = enemy.stats.specAtk > enemy.stats.physAtk;
      const eAtk = useSpec ? enemy.stats.specAtk : enemy.stats.physAtk;
      const aDef = useSpec ? targetEff.specDef : targetEff.physDef;
      const elemMult = getElementMultiplier(enemy.element, targetAlly.element);
      const dmg = Math.max(4, Math.round((eAtk * 1.05 - aDef * 0.42) * elemMult));

      targetAlly.currentHp = Math.max(0, targetAlly.currentHp - dmg);
      const msg = `🔥 ${enemy.name} の攻撃 ▶ ${targetAlly.name} に ${dmg} ダメージ！`;
      bs.logs.push({ type: "enemy", text: msg });
      turnFeed.push(msg);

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

  bs.lastTurnFeed = turnFeed.length > 0 ? turnFeed : ["行動なし"];
  bs.turn += 1;
  runState.totalTurnsUsed = (runState.totalTurnsUsed || 0) + 1;

  const allEnemiesDead = bs.enemies.every(e => e.currentHp <= 0);
  const allAlliesDead = bs.allies.every(a => a.currentHp <= 0);

  let outcome = "ongoing";
  if (allEnemiesDead) {
    bs.status = "victory";
    const waveGold = bs.enemies.reduce((sum, e) => sum + (e.goldReward || 45), 0);
    saveData.gold = Number(saveData.gold || 0) + waveGold;
    runState.earnedGold = Number(runState.earnedGold || 0) + waveGold;
    outcome = "wave_victory";
  } else if (allAlliesDead || bs.turn > bs.maxTurns) {
    bs.status = "defeat";
    outcome = bs.turn > bs.maxTurns && !allAlliesDead ? "turn_limit_over" : "defeat";
    if (runState.isEndless) {
      finalizeEndlessCarryoverCards();
    }
  }

  persistSaveData();
  return { outcome, visualEvents };
}

export function advanceToNextWave() {
  const { runState } = appState;
  const bs = runState?.battleState;
  if (!bs) return;

  bs.waveNumber += 1;
  bs.turn = 1;
  bs.status = "ongoing";
  bs.enemies = generateWaveEnemies(bs.waveNumber, runState.isEndless, bs.maxTurns);

  for (const ally of bs.allies) {
    const eff = computeAllyEffectiveStats(ally, []);
    ally.maxHp = eff.maxHp;

    if (ally.currentHp <= 0) {
      // 1WAVEクリア時に死亡キャラクターを復活（最大HPの50%で蘇生）
      ally.currentHp = Math.max(1, Math.round(ally.maxHp * 0.5));
      bs.logs.push({
        type: "heal",
        text: `✨ WAVEクリアの加護により ${ally.name} が復活した！（HP: ${ally.currentHp}/${ally.maxHp}）`
      });
    } else {
      ally.currentHp = Math.min(ally.maxHp, ally.currentHp + Math.round(ally.maxHp * 0.25));
    }

    const plan = runState.plannedActions[ally.allyId];
    if (plan) {
      plan.targetEnemyUid = bs.enemies[0]?.uid || null;
      plan.tempCardUids = [];
    }
  }

  bs.logs.push({
    type: "flip",
    text: `⚔️ WAVE ${bs.waveNumber} 開始！（制限ターン：${bs.maxTurns}T ／ 敵${bs.enemies.length}体出現）`
  });
  persistSaveData();
}
