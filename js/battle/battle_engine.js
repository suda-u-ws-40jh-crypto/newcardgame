// ==========================================
// js/battle/battle_engine.js : 固定3T・毎ターン各キャラ別手札配布・技各キャラ1枚・装備ドロップ・無限金策・エンドレス完全対応
// ==========================================

import {
  appState, persistSaveData, getCurrentTurnConsumeLimit,
  getCurrentTurnHandDrawCount, getAllEquippedCardUids,
  ENDLESS_CARRYOVER_CARD_LIMIT, updateEndlessMaxWave
} from "../core/state.js";

import {
  STAGES, ENEMY_TEMPLATES, RARITIES,
  findCharacterMaster, getRoleMaster, getElementMultiplier,
  resolveCard, formatCompactNumber, generateDropEquipment
} from "../core/masters.js";

import {
  computeAllyEffectiveStats, calculateSkillCardDamage, calculateHealCardAmount
} from "./calc_flip.js";

const FIXED_MAX_TURNS = 3;

function shuffleArray(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function getEligibleBattleHandCards(runStateOverride = null) {
  const saveData = appState.saveData;
  const runState = runStateOverride || appState.runState;
  if (!saveData) return [];

  const equippedSet = new Set(getAllEquippedCardUids());
  let list = (saveData.ownedCards || []).filter(c =>
    !equippedSet.has(c.uid) && ["battle", "skill_attack", "skill_heal"].includes(c.cardType)
  );
  if (runState?.isEndless && Array.isArray(runState.endlessDeckCardUids)) {
    const allow = new Set([
      ...runState.endlessDeckCardUids,
      ...(runState.runObtainedCards || []).map(c => c.uid)
    ]);
    list = list.filter(c => allow.has(c.uid));
  }
  return list;
}

export function dealTurnHandsForAllies(bs, runState, prevHandsMap = null) {
  if (!bs || !runState) return {};

  const drawLimit = getCurrentTurnHandDrawCount();
  bs.handDrawLimitPerAlly = drawLimit;

  const aliveAllies = (bs.allies || []).filter(a => a.currentHp > 0);
  const newHands = {};
  for (const ally of bs.allies || []) {
    newHands[ally.allyId] = [];
  }

  if (aliveAllies.length === 0) {
    bs.allyHandCardUids = newHands;
    return newHands;
  }

  const eligible = getEligibleBattleHandCards(runState);
  const prevUsedSet = new Set();
  if (prevHandsMap && typeof prevHandsMap === "object") {
    for (const arr of Object.values(prevHandsMap)) {
      if (Array.isArray(arr)) {
        for (const uid of arr) prevUsedSet.add(uid);
      }
    }
  }

  const freshPool = shuffleArray(eligible.filter(c => !prevUsedSet.has(c.uid)));
  const recycledPool = shuffleArray(eligible.filter(c => prevUsedSet.has(c.uid)));
  const orderedPool = [...freshPool, ...recycledPool];

  // 重複なしで生存キャラへラウンドロビン配布（最大 drawLimit 枚/人）
  let cursor = 0;
  for (let round = 0; round < drawLimit; round++) {
    for (const ally of aliveAllies) {
      if (cursor >= orderedPool.length) break;
      newHands[ally.allyId].push(orderedPool[cursor].uid);
      cursor += 1;
    }
    if (cursor >= orderedPool.length) break;
  }

  bs.allyHandCardUids = newHands;
  return newHands;
}

export function startStageRun(stageId) {
  const stage = STAGES.find(s => s.id === stageId) || STAGES[0];
  return initializeRunSession({
    stageId: stage.id,
    stageName: stage.name,
    majorWaves: stage.majorWaves || 2,
    minorWavesPerMajor: stage.minorWavesPerMajor || 2,
    maxTurns: FIXED_MAX_TURNS,
    isEndless: false,
    isEndlessLike: Boolean(stage.isEndlessLike),
    goldFloorScaling: Boolean(stage.goldFloorScaling),
    startMajorWave: 1,
    goldMultiplier: stage.goldMultiplier ?? 1.0,
    cardBonusDraw: stage.cardBonusDraw || 0,
    luckBonus: stage.luckBonus || 0,
    equipDropChance: stage.equipDropChance !== undefined ? Number(stage.equipDropChance) : 0.5,
    equipDropGuaranteed: Number(stage.equipDropGuaranteed || 0),
    equipDropExtraChance: Number(stage.equipDropExtraChance || 0),
    enemyScaleMult: stage.enemyScaleMult ?? 1.0,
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
    maxTurns: FIXED_MAX_TURNS,
    isEndless: true,
    isEndlessLike: true,
    goldFloorScaling: false,
    startMajorWave: clampedStart,
    goldMultiplier: 1.0,
    cardBonusDraw: 0,
    luckBonus: 2,
    equipDropChance: 0.5,
    equipDropGuaranteed: 0,
    equipDropExtraChance: 0,
    enemyScaleMult: 1.0,
    endlessDeckCardUids: Array.isArray(selectedCardUids) ? selectedCardUids.slice(0, 12) : []
  });
}

export function resumeSuspendedRun() {
  if (!appState.saveData?.suspendedRun?.runState) return false;
  appState.runState = JSON.parse(JSON.stringify(appState.saveData.suspendedRun.runState));
  const rs = appState.runState;
  if (rs.equipDropChance === undefined) rs.equipDropChance = 0.5;
  if (rs.equipDropGuaranteed === undefined) rs.equipDropGuaranteed = 0;
  if (rs.equipDropExtraChance === undefined) rs.equipDropExtraChance = 0;
  if (!Array.isArray(rs.runObtainedEquipments)) rs.runObtainedEquipments = [];
  if (!Array.isArray(rs.lastWaveDroppedEquipments)) rs.lastWaveDroppedEquipments = [];

  if (rs.battleState) {
    const bs = rs.battleState;
    bs.maxTurns = FIXED_MAX_TURNS;
    bs.handDrawLimitPerAlly = getCurrentTurnHandDrawCount();
    bs.consumeCardLimitTotal = getCurrentTurnConsumeLimit() * Math.max(1, (bs.allies || []).length);
    if (rs.isEndless || rs.isEndlessLike) {
      bs.majorWaves = Infinity;
    }

    if (bs.status === "ongoing") {
      const eligibleCards = getEligibleBattleHandCards(rs);
      const eligibleSet = new Set(eligibleCards.map(c => c.uid));
      let hasAnyCard = false;

      if (bs.allyHandCardUids && typeof bs.allyHandCardUids === "object") {
        for (const ally of bs.allies || []) {
          const cur = Array.isArray(bs.allyHandCardUids[ally.allyId])
            ? bs.allyHandCardUids[ally.allyId].filter(uid => eligibleSet.has(uid))
            : [];
          bs.allyHandCardUids[ally.allyId] = ally.currentHp > 0 ? cur : [];
          if (ally.currentHp > 0 && cur.length > 0) hasAnyCard = true;
        }
      }

      if (!hasAnyCard && eligibleCards.length > 0) {
        dealTurnHandsForAllies(bs, rs, null);
      } else if (!bs.allyHandCardUids) {
        dealTurnHandsForAllies(bs, rs, null);
      }
    }
  }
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
      tempModifiers: { maxHp: 1, physAtk: 1, specAtk: 1, physDef: 1, specDef: 1, speed: 1 }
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
      fallbackAction: "basic",
      targetEnemyUid: enemies[0]?.uid || null,
      targetAllyId: allies[0]?.allyId || null
    };
  }

  const handDrawLimitPerAlly = getCurrentTurnHandDrawCount();
  const startFloorNote = cfg.goldFloorScaling
    ? ` ／ 上層ゴールドボーナス ×${(1 + (majorWave - 1) * 0.35).toFixed(2)}`
    : "";

  appState.runState = {
    stageId: cfg.stageId,
    isEndless: cfg.isEndless,
    isEndlessLike: Boolean(cfg.isEndlessLike),
    goldFloorScaling: Boolean(cfg.goldFloorScaling),
    goldMultiplier: cfg.goldMultiplier,
    cardBonusDraw: cfg.cardBonusDraw,
    luckBonus: cfg.luckBonus,
    equipDropChance: cfg.equipDropChance,
    equipDropGuaranteed: cfg.equipDropGuaranteed,
    equipDropExtraChance: cfg.equipDropExtraChance,
    enemyScaleMult: cfg.enemyScaleMult,
    endlessDeckCardUids: cfg.endlessDeckCardUids,
    selectedBattleAllyId: allies[0]?.allyId || null,
    earnedGold: 0,
    totalTurnsUsed: 0,
    runObtainedCards: [],
    runObtainedEquipments: [],
    lastWaveDroppedEquipments: [],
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
      maxTurns: FIXED_MAX_TURNS,
      status: "ongoing",
      consumeCardLimitTotal: getCurrentTurnConsumeLimit() * Math.max(1, allies.length),
      handDrawLimitPerAlly,
      allyHandCardUids: {},
      allies,
      enemies,
      lastTurnFeed: [`⚔️ ${cfg.stageName} WAVE ${majorWave}-${minorWave} 開始！（制限${FIXED_MAX_TURNS}T / 各キャラ手札上限${handDrawLimitPerAlly}枚${startFloorNote}）`],
      logs: [{ type: "flip", text: `⚔️ WAVE ${majorWave}-${minorWave} 開始！（制限${FIXED_MAX_TURNS}T / 敵${enemies.length}体 / 各キャラ手札上限${handDrawLimitPerAlly}枚${startFloorNote}）` }]
    }
  };

  dealTurnHandsForAllies(appState.runState.battleState, appState.runState, null);

  if (cfg.isEndless) updateEndlessMaxWave(majorWave, minorWave);
  saveData.suspendedRun = null;
  persistSaveData();
  return appState.runState;
}

export function generateWaveEnemies(majorWave = 1, minorWave = 1, minorPerMajor = 3, isEndless = false, cfg = {}) {
  const isBossWave = minorWave === minorPerMajor;
  const effectiveWave = (majorWave - 1) * minorPerMajor + minorWave;
  const isGoldEndless = Boolean(cfg.goldFloorScaling ?? appState.runState?.goldFloorScaling);
  const stageScaleMult = Number(cfg.enemyScaleMult ?? appState.runState?.enemyScaleMult ?? 1.0);
  const goldMult = Number(cfg.goldMultiplier ?? appState.runState?.goldMultiplier ?? 1.0);

  const count = isBossWave
    ? (isEndless ? 3 : 2 + Math.min(1, majorWave - 1))
    : Math.min(4, 2 + Math.floor(effectiveWave / 3));

  // エンドレスは超急上昇／ゴールド周回はエンドレスより易しめだが着実に強敵化
  let hpMult, atkMult, spdMult, defMult;
  if (isEndless) {
    hpMult = Math.pow(3.6, effectiveWave - 1) * Math.pow(2.2, majorWave - 1);
    atkMult = Math.pow(2.8, effectiveWave - 1) * Math.pow(1.8, majorWave - 1);
    spdMult = Math.pow(1.65, effectiveWave - 1);
    defMult = Math.pow(1.55, effectiveWave - 1) * Math.pow(1.2, majorWave - 1);
  } else if (isGoldEndless) {
    hpMult = Math.pow(2.15, effectiveWave - 1) * Math.pow(1.22, majorWave - 1) * stageScaleMult;
    atkMult = Math.pow(1.75, effectiveWave - 1) * Math.pow(1.16, majorWave - 1) * stageScaleMult;
    spdMult = (1 + (effectiveWave - 1) * 0.42 + Math.pow(effectiveWave - 1, 1.25) * 0.14) * Math.pow(1.06, majorWave - 1);
    defMult = Math.pow(1.32, effectiveWave - 1) * Math.pow(1.10, majorWave - 1) * stageScaleMult;
  } else {
    hpMult = Math.pow(2.05, effectiveWave - 1) * stageScaleMult;
    atkMult = Math.pow(1.78, effectiveWave - 1) * stageScaleMult;
    spdMult = 1 + (effectiveWave - 1) * 0.45 + Math.pow(effectiveWave - 1, 1.35) * 0.18;
    defMult = Math.pow(1.38, effectiveWave - 1) * stageScaleMult;
  }

  const floorGoldBonus = isGoldEndless ? 1 + (majorWave - 1) * 0.35 : 1.0;

  const list = [];
  for (let i = 0; i < count; i++) {
    const isBoss = isBossWave && i === 0;
    const tpl = ENEMY_TEMPLATES[(effectiveWave * 2 + i) % ENEMY_TEMPLATES.length];
    const bossHpMult = isBoss ? (isEndless ? 2.8 : isGoldEndless ? 2.2 : 2.1) : 1.0;
    const bossAtkMult = isBoss ? (isEndless ? 1.65 : isGoldEndless ? 1.35 : 1.35) : 1.0;
    const bossSpdMult = isBoss ? 1.25 : 1.0;

    const maxHp = Math.max(10, Math.round((isEndless ? 210 : 160) * (tpl.hpRatio || 1) * hpMult * bossHpMult));
    const physDef = Math.max(4, Math.round(18 * defMult * (tpl.physDefRatio || 1)));
    let specDef = Math.max(4, Math.round(18 * defMult * (tpl.specDefRatio || 1)));
    if (specDef === physDef) {
      specDef += Math.max(4, Math.round(physDef * 0.3));
    }

    const goldReward = isGoldEndless
      ? Math.round(85 * Math.pow(1.62, effectiveWave - 1) * floorGoldBonus * (isBoss ? 2.4 : 1.0) * goldMult)
      : Math.round(
          (isEndless ? 90 : 75) * Math.pow(isEndless ? 1.95 : 1.45, effectiveWave - 1) * (isBoss ? 2.3 : 1.0) * goldMult
        );

    list.push({
      uid: `enm_${majorWave}_${minorWave}_${i}_${Math.random().toString(36).slice(2, 6)}`,
      templateId: tpl.id,
      name: isBoss ? `【大ボス】${tpl.name}` : `${tpl.name} Lv.${effectiveWave}`,
      element: tpl.element,
      isBoss,
      maxHp,
      currentHp: maxHp,
      goldReward,
      stats: {
        physAtk: Math.max(5, Math.round((isEndless ? 40 : 32) * (tpl.physAtkRatio || 1) * atkMult * bossAtkMult)),
        specAtk: Math.max(5, Math.round((isEndless ? 38 : 30) * (tpl.specAtkRatio || 1) * atkMult * bossAtkMult)),
        physDef,
        specDef,
        speed: Math.max(5, Math.round((24 + (tpl.speedBonus || 0) + i * 3) * spdMult * bossSpdMult))
      }
    });
  }
  return list;
}

function rollWaveEquipmentDrops() {
  const { saveData, runState } = appState;
  const bs = runState?.battleState;
  if (!saveData || !runState || !bs) return [];

  const effectiveWave = (bs.majorWave - 1) * bs.minorWavesPerMajor + bs.minorWave;
  const luckLevel = Number(saveData.upgrades?.luckLevel || 0) + Number(runState.luckBonus || 0);
  const guaranteed = Math.max(0, Math.floor(Number(runState.equipDropGuaranteed || 0)));
  const extraChance = Number(runState.equipDropExtraChance || 0);
  const baseChance = runState.equipDropChance !== undefined ? Number(runState.equipDropChance) : 0.5;
  const isFinal = isFinalStageWave();

  let dropCount = 0;
  if (guaranteed > 0) {
    dropCount = guaranteed;
    if (extraChance > 0 && Math.random() < extraChance) dropCount += 1;
  } else if (baseChance > 0 && Math.random() < baseChance) {
    dropCount = 1;
  }

  const dropped = [];
  if (!Array.isArray(saveData.ownedEquipments)) saveData.ownedEquipments = [];
  if (!Array.isArray(runState.runObtainedEquipments)) runState.runObtainedEquipments = [];

  for (let i = 0; i < dropCount; i++) {
    const eq = generateDropEquipment({
      waveNumber: effectiveWave,
      luckLevel,
      isStageClear: isFinal
    });
    saveData.ownedEquipments.push(eq);
    runState.runObtainedEquipments.push(eq);
    dropped.push(eq);
  }
  return dropped;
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
    timeline.push({ side: "enemy", id: enemy.uid, name: enemy.name, element: enemy.element, speed: enemy.stats.speed });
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
        targetType: rc.targetType, power: rc.power
      };
    }
  }
  if (plan?.fallbackAction === "guard") {
    return { isCard: false, name: "防御", cardType: "guard", element: ally.element };
  }
  const prefersSpec = (ally.baseStats?.specAtk || 0) > (ally.baseStats?.physAtk || 0);
  return {
    isCard: false, name: "基本攻撃", cardType: "skill_attack", element: ally.element,
    skillCategory: prefersSpec ? "special" : "physical",
    targetType: "single_enemy", power: 0.7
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

export function executeBattleTurn() {
  const { saveData, runState } = appState;
  const bs = runState?.battleState;
  if (!saveData || !bs || bs.status !== "ongoing") return { outcome: "none", actionSteps: [] };

  const prevHands = bs.allyHandCardUids
    ? JSON.parse(JSON.stringify(bs.allyHandCardUids))
    : null;

  const actionSteps = [];
  const turnFeed = [];
  const consumedUids = new Set();
  const allyEffMap = {};
  const guardingAllies = new Set();
  const savedPlans = {};

  for (const ally of bs.allies) {
    if (ally.currentHp <= 0) continue;
    const buffUids = getBuffUidsAssignedToAlly(ally.allyId);
    const eff = computeAllyEffectiveStats(ally, buffUids);
    allyEffMap[ally.allyId] = eff;

    if (buffUids.length > 0) {
      const buffSummaries = [];
      for (const uid of buffUids) {
        const raw = saveData.ownedCards.find(c => c.uid === uid);
        if (!raw) continue;
        consumedUids.add(uid);
        const rc = resolveCard(raw);
        if (!rc) continue;
        const minusPart = rc.minusText && rc.minusText !== "なし" ? ` / ${rc.minusText}` : "";
        buffSummaries.push(`「${rc.name}」(${rc.plusText || ""}${minusPart})`);
      }
      if (buffSummaries.length > 0) {
        const bMsg = `✨【バフ適用】${ally.name} ◀ ${buffSummaries.join("・")}`;
        turnFeed.push(bMsg);
        bs.logs.push({ type: "flip", text: bMsg });
      }
    }

    if (eff.flipTriggered && buffUids.length > 0) {
      const desc = eff.flippedDetails.map(d => `${d.label}×${formatCompactNumber(d.mult)}`).join("/");
      const msg = `⚡【負乗算強化】${ally.name}: ${desc}`;
      turnFeed.push(msg);
      bs.logs.push({ type: "flip", text: msg });
    }

    const plan = runState.plannedActions[ally.allyId] || {};
    savedPlans[ally.allyId] = { ...plan };
    if (plan.fallbackAction === "guard" && !plan.skillCardUid) guardingAllies.add(ally.allyId);
  }

  // 技カードは各キャラ独立で1枚ずつ発動・消費可能
  const allyActionInfos = {};
  for (const ally of bs.allies) {
    if (ally.currentHp <= 0) continue;
    const actInfo = getAllyPlannedActionInfo(ally, savedPlans[ally.allyId]);
    allyActionInfos[ally.allyId] = actInfo;
    if (actInfo.isCard && actInfo.cardUid) {
      consumedUids.add(actInfo.cardUid);
    }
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
  for (const e of bs.enemies) if (e.currentHp > 0) timeline.push({ side: "enemy", actor: e, speed: e.stats.speed });
  timeline.sort((a, b) => b.speed - a.speed);

  for (const entry of timeline) {
    if (entry.actor.currentHp <= 0) continue;

    if (entry.side === "ally") {
      const ally = entry.actor;
      const plan = savedPlans[ally.allyId] || {};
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
          const msg = `💚 ${ally.name} の「${act.name}」▶ ${t.name} を ${formatCompactNumber(healAmt)} 回復！`;
          bs.logs.push({ type: "heal", text: msg });
          turnFeed.push(msg);
          actionSteps.push({
            attackerSelector: `[data-ally-id="${ally.allyId}"]`, targetSelector: `[data-ally-id="${t.allyId}"]`,
            isEnemyAttack: false, element: act.element, popupText: `+${formatCompactNumber(healAmt)}HP`, popupType: "is-heal",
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
          const dmgRes = calculateSkillCardDamage(eff, act, enemy.stats, elemMult);

          if (dmgRes.isEnemyHeal) {
            enemy.currentHp = Math.min(enemy.maxHp, enemy.currentHp + dmgRes.healAmount);
            const msg = `💚【攻撃力マイナス反転】${ally.name} の「${act.name}」▶ ${enemy.name} が ${formatCompactNumber(dmgRes.healAmount)} 回復！`;
            bs.logs.push({ type: "heal", text: msg });
            turnFeed.push(msg);
            actionSteps.push({
              attackerSelector: `[data-ally-id="${ally.allyId}"]`, targetSelector: `[data-unit-uid="${enemy.uid}"]`,
              isEnemyAttack: false, element: atkElem, popupText: `+${formatCompactNumber(dmgRes.healAmount)} (敵回復!)`, popupType: "is-heal",
              hpAfter: enemy.currentHp, maxHp: enemy.maxHp, isDeadAfter: false, logText: msg
            });
          } else {
            enemy.currentHp = Math.max(0, enemy.currentHp - dmgRes.damage);
            const msg = `⚔️ ${ally.name} の「${act.name}」▶ ${enemy.name} に ${formatCompactNumber(dmgRes.damage)} ダメージ！${dmgRes.isCrit ? "（弱点！）" : ""}`;
            bs.logs.push({ type: "", text: msg });
            turnFeed.push(msg);
            actionSteps.push({
              attackerSelector: `[data-ally-id="${ally.allyId}"]`, targetSelector: `[data-unit-uid="${enemy.uid}"]`,
              isEnemyAttack: false, element: atkElem,
              popupText: `${dmgRes.isCrit ? "💥" : "-"}${formatCompactNumber(dmgRes.damage)}`,
              popupType: dmgRes.isCrit ? "is-crit" : "is-damage",
              hpAfter: enemy.currentHp, maxHp: enemy.maxHp, isDeadAfter: enemy.currentHp <= 0, logText: msg
            });
          }
        }
      }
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
      const msg = `🔥 ${enemy.name} の攻撃 ▶ ${target.name} に ${formatCompactNumber(dmg)} ダメージ！${guardMult < 1 ? "（防御軽減）" : ""}`;
      bs.logs.push({ type: "enemy", text: msg });
      turnFeed.push(msg);
      actionSteps.push({
        attackerSelector: `[data-unit-uid="${enemy.uid}"]`, targetSelector: `[data-ally-id="${target.allyId}"]`,
        isEnemyAttack: true, element: enemy.element, popupText: `-${formatCompactNumber(dmg)}`, popupType: "is-damage",
        hpAfter: target.currentHp, maxHp: target.maxHp, isDeadAfter: target.currentHp <= 0, logText: msg
      });
    }
  }

  bs.turn += 1;
  runState.totalTurnsUsed = (runState.totalTurnsUsed || 0) + 1;

  const allEnemiesDead = bs.enemies.every(e => e.currentHp <= 0);
  const allAlliesDead = bs.allies.every(a => a.currentHp <= 0);

  let outcome = "ongoing";
  if (allEnemiesDead) {
    bs.status = "victory";
    bs.allyHandCardUids = {};
    const waveGold = bs.enemies.reduce((s, e) => s + (e.goldReward || 60), 0);
    saveData.gold = Number(saveData.gold || 0) + waveGold;
    runState.earnedGold = Number(runState.earnedGold || 0) + waveGold;

    const goldMsg = `💰 報酬ゴールド +${formatCompactNumber(waveGold)}G 獲得！`;
    bs.logs.push({ type: "flip", text: goldMsg });
    turnFeed.push(goldMsg);

    const droppedEquipments = rollWaveEquipmentDrops();
    runState.lastWaveDroppedEquipments = droppedEquipments;
    for (const eq of droppedEquipments) {
      const dropMsg = `🎁 装備ドロップ！【${eq.rarity}】${eq.name}`;
      bs.logs.push({ type: "flip", text: dropMsg });
      turnFeed.push(dropMsg);
    }

    outcome = "wave_victory";
  } else if (allAlliesDead || bs.turn > bs.maxTurns) {
    bs.status = "defeat";
    bs.allyHandCardUids = {};
    runState.lastWaveDroppedEquipments = [];
    outcome = bs.turn > bs.maxTurns && !allAlliesDead ? "turn_limit_over" : "defeat";
  } else {
    runState.lastWaveDroppedEquipments = [];
    dealTurnHandsForAllies(bs, runState, prevHands);
    const dealMsg = `🃏 ターン${bs.turn}開始：各キャラに新しいカードを配布！（上限${bs.handDrawLimitPerAlly}枚/人）`;
    bs.logs.push({ type: "flip", text: dealMsg });
    turnFeed.push(dealMsg);
  }

  bs.lastTurnFeed = turnFeed.length > 0 ? turnFeed : ["行動なし"];
  persistSaveData();
  return { outcome, actionSteps };
}

export function isFinalStageWave() {
  const bs = appState.runState?.battleState;
  if (!bs || appState.runState?.isEndless || appState.runState?.isEndlessLike) return false;
  return bs.majorWave >= bs.majorWaves && bs.minorWave >= bs.minorWavesPerMajor;
}

export function advanceToNextWave() {
  const { runState } = appState;
  const bs = runState?.battleState;
  if (!bs) return;

  const prevHands = bs.allyHandCardUids
    ? JSON.parse(JSON.stringify(bs.allyHandCardUids))
    : null;

  if (bs.minorWave < bs.minorWavesPerMajor) {
    bs.minorWave += 1;
  } else {
    bs.majorWave += 1;
    bs.minorWave = 1;
  }

  if (runState.isEndless) {
    updateEndlessMaxWave(bs.majorWave, bs.minorWave);
  }

  runState.lastWaveDroppedEquipments = [];
  bs.turn = 1;
  bs.maxTurns = FIXED_MAX_TURNS;
  bs.status = "ongoing";
  bs.enemies = generateWaveEnemies(bs.majorWave, bs.minorWave, bs.minorWavesPerMajor, runState.isEndless);

  for (const ally of bs.allies) {
    const eff = computeAllyEffectiveStats(ally, []);
    ally.maxHp = eff.maxHp;
    if (ally.currentHp <= 0) {
      ally.currentHp = Math.max(1, Math.round(ally.maxHp * 0.5));
      bs.logs.push({ type: "heal", text: `✨ WAVEクリアの加護で ${ally.name} が復活！（HP: ${formatCompactNumber(ally.currentHp)}/${formatCompactNumber(ally.maxHp)}）` });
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

  dealTurnHandsForAllies(bs, runState, prevHands);

  const floorBonusNote = runState.goldFloorScaling
    ? ` ／ 上層ゴールドボーナス ×${(1 + (bs.majorWave - 1) * 0.35).toFixed(2)}`
    : "";
  bs.logs.push({ type: "flip", text: `⚔️ WAVE ${bs.majorWave}-${bs.minorWave} 開始！（制限${FIXED_MAX_TURNS}T / 敵${bs.enemies.length}体 / 各キャラ手札上限${bs.handDrawLimitPerAlly}枚${floorBonusNote}）` });
  persistSaveData();
}