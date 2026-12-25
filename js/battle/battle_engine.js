// ==========================================
// js/battle/battle_engine.js : 固定3T・攻撃5枚に1枚・キャラ別配布種別指定・得意分野重み付き手札・敵全滅バグ修正・装備ドロップ・エンドレス対応
// ==========================================

import {
  appState, persistSaveData, getCurrentTurnConsumeLimit,
  getCurrentTurnHandDrawCount, getAllEquippedCardUids,
  ENDLESS_CARRYOVER_CARD_LIMIT, updateEndlessMaxWave
} from "../core/state.js";

import {
  STAGES, ENEMY_TEMPLATES, RARITIES, STAT_LABELS,
  findCharacterMaster, getRoleMaster, getElementMultiplier,
  resolveCard, formatCompactNumber, generateDropEquipment
} from "../core/masters.js";

import {
  computeAllyEffectiveStats, calculateSkillCardDamage, calculateHealCardAmount
} from "./calc_flip.js";

const FIXED_MAX_TURNS = 3;
const CORE_BUFF_STATS = ["physAtk", "specAtk", "physDef", "specDef", "speed"];

const ELEM_LABELS = {
  fire: "火",
  water: "水",
  wind: "風",
  light: "光",
  dark: "闇"
};

// キャラごとに選択できる「戦闘中に配られるカードの希望種別」
export const DEAL_PREFERENCE_OPTIONS = [
  { value: "auto", label: "おまかせ（得意優先）", shortLabel: "おまかせ" },
  { value: "battle", label: "バフカード重視", shortLabel: "バフ重視" },
  { value: "physical", label: "物理攻撃重視", shortLabel: "物理重視" },
  { value: "special", label: "特殊攻撃重視", shortLabel: "特殊重視" },
  { value: "heal", label: "回復カード重視", shortLabel: "回復重視" }
];

const VALID_DEAL_PREFS = new Set(DEAL_PREFERENCE_OPTIONS.map(o => o.value));

export function getAllyDealPreference(allyId) {
  if (!allyId) return "auto";
  const raw = appState.saveData?.allyDealPreferences?.[allyId];
  return VALID_DEAL_PREFS.has(raw) ? raw : "auto";
}

export function setAllyDealPreference(allyId, pref) {
  if (!allyId || !appState.saveData) return "auto";
  const next = VALID_DEAL_PREFS.has(pref) ? pref : "auto";
  if (!appState.saveData.allyDealPreferences || typeof appState.saveData.allyDealPreferences !== "object") {
    appState.saveData.allyDealPreferences = {};
  }
  appState.saveData.allyDealPreferences[allyId] = next;
  persistSaveData();
  return next;
}

export function getAllyDealPreferenceLabel(allyId) {
  const pref = getAllyDealPreference(allyId);
  return DEAL_PREFERENCE_OPTIONS.find(o => o.value === pref)?.shortLabel || "おまかせ";
}

function isUnitAlive(unit) {
  if (!unit) return false;
  const hp = Number(unit.currentHp);
  return Number.isFinite(hp) && hp > 0;
}

function normalizeUnitHp(unit) {
  if (!unit) return;
  const maxHpRaw = Number(unit.maxHp);
  const maxHp = Number.isFinite(maxHpRaw) && maxHpRaw > 0 ? Math.max(1, Math.round(maxHpRaw)) : 1;
  unit.maxHp = maxHp;

  const curRaw = Number(unit.currentHp);
  if (!Number.isFinite(curRaw)) {
    unit.currentHp = 0;
  } else {
    unit.currentHp = Math.max(0, Math.min(maxHp, Math.round(curRaw)));
  }
}

function applyDamageToUnit(unit, rawDamage) {
  normalizeUnitHp(unit);
  const d = Number(rawDamage);
  if (d === Infinity || (Number.isFinite(d) && d >= unit.currentHp)) {
    const dealt = unit.currentHp;
    unit.currentHp = 0;
    return { dealt, displayDamage: d === Infinity ? Infinity : Math.max(dealt, Math.round(d)) };
  }
  if (!Number.isFinite(d) || d <= 0) {
    const fallback = Math.min(unit.currentHp, 5);
    unit.currentHp = Math.max(0, unit.currentHp - fallback);
    return { dealt: fallback, displayDamage: 5 };
  }
  const safeDmg = Math.max(1, Math.round(d));
  const dealt = Math.min(unit.currentHp, safeDmg);
  unit.currentHp = Math.max(0, unit.currentHp - safeDmg);
  return { dealt, displayDamage: safeDmg };
}

function applyHealToUnit(unit, rawHeal) {
  normalizeUnitHp(unit);
  const h = Number(rawHeal);
  if (h === Infinity) {
    const gained = unit.maxHp - unit.currentHp;
    unit.currentHp = unit.maxHp;
    return gained;
  }
  const safeHeal = Number.isFinite(h) && h > 0 ? Math.round(h) : 0;
  const prev = unit.currentHp;
  unit.currentHp = Math.min(unit.maxHp, unit.currentHp + safeHeal);
  return unit.currentHp - prev;
}

export function areAllEnemiesDefeated(bs = appState.runState?.battleState) {
  if (!bs || !Array.isArray(bs.enemies)) return false;
  return bs.enemies.every(e => !isUnitAlive(e));
}

// キャラごとの得意分野（属性・物理/特殊・回復・伸ばしやすいステータス）を判定
function getAllySpecialtyProfile(ally) {
  const bs = ally?.baseStats || {};
  const roleStr = String(ally?.role || "").toLowerCase();
  const roleMaster = getRoleMaster(ally?.role);
  const isBackline = Boolean(roleMaster?.isBacklineProtected);

  const physAtk = Number(bs.physAtk || 0);
  const specAtk = Number(bs.specAtk || 0);
  const physDef = Number(bs.physDef || 0);
  const specDef = Number(bs.specDef || 0);
  const speed = Number(bs.speed || 0);

  const isTankRole = /tank|guard|shield|knight|defender|paladin|wall|vanguard|盾|守|衛|騎士|壁/.test(roleStr);
  const isHealerRole = /heal|cleric|priest|saint|medic|bishop|nurse|support|buff|癒|僧|聖|回復|支援|補/.test(roleStr);
  const isSpeedRole = /speed|thief|rogue|assassin|scout|ranger|ninja|archer|hunter|盗|疾|速|忍|弓|暗/.test(roleStr);
  const isPhysRole = /warrior|fighter|knight|berserk|sword|blade|hunter|ranger|attacker|戦|剣|斧|槍|物理/.test(roleStr);
  const isSpecRole = /mage|wizard|sorcerer|witch|sage|mystic|caster|scholar|魔|術|賢|特殊/.test(roleStr);

  const statValues = [
    { key: "physAtk", val: physAtk },
    { key: "specAtk", val: specAtk },
    { key: "physDef", val: physDef },
    { key: "specDef", val: specDef },
    { key: "speed", val: speed }
  ];
  const avgStat = statValues.reduce((s, it) => s + it.val, 0) / CORE_BUFF_STATS.length;
  const sortedStats = [...statValues].sort((a, b) => b.val - a.val);
  const topStat = sortedStats[0]?.key || "physAtk";

  const prefersPhysical = physAtk > specAtk * 1.05 || (isPhysRole && physAtk >= specAtk);
  const prefersSpecial = specAtk > physAtk * 1.05 || (isSpecRole && specAtk >= physAtk);
  const prefersHeal = isHealerRole || (isBackline && specAtk >= physAtk);

  const favoredBuffStats = new Set([topStat]);
  for (const it of statValues) {
    if (avgStat > 0 && it.val >= avgStat * 1.05) {
      favoredBuffStats.add(it.key);
    }
  }
  if (prefersPhysical) favoredBuffStats.add("physAtk");
  if (prefersSpecial) favoredBuffStats.add("specAtk");
  if (isTankRole) {
    favoredBuffStats.add("maxHp");
    favoredBuffStats.add("physDef");
    favoredBuffStats.add("specDef");
  }
  if (isSpeedRole) favoredBuffStats.add("speed");
  if (isHealerRole) {
    favoredBuffStats.add("specAtk");
    favoredBuffStats.add("maxHp");
  }

  return {
    element: ally?.element && ally.element !== "none" ? ally.element : null,
    isTankRole,
    isHealerRole,
    isSpeedRole,
    prefersPhysical,
    prefersSpecial,
    prefersHeal,
    topStat,
    favoredBuffStats
  };
}

export function getAllySpecialtyLabel(ally) {
  if (!ally) return "";
  const p = getAllySpecialtyProfile(ally);
  const tags = [];
  if (p.element && ELEM_LABELS[p.element]) tags.push(ELEM_LABELS[p.element]);
  if (p.prefersHeal) tags.push("回復");
  if (p.prefersPhysical) tags.push("物理");
  else if (p.prefersSpecial) tags.push("特殊");
  if (p.isTankRole) tags.push("耐久");
  if (p.topStat && STAT_LABELS[p.topStat]) tags.push(STAT_LABELS[p.topStat]);
  return [...new Set(tags)].join("・");
}

function getCardSpecialtyWeight(cardInst, ally, dealPref = "auto") {
  const rc = resolveCard(cardInst);
  if (!rc || !ally) return 1.0;
  const profile = getAllySpecialtyProfile(ally);
  let weight = 1.0;

  // 属性一致を強く優遇
  if (profile.element && rc.element === profile.element) {
    weight += 3.5;
  }

  if (rc.cardType === "skill_attack") {
    if (dealPref === "physical") {
      weight += rc.skillCategory === "physical" ? 8.0 : 0.2;
    } else if (dealPref === "special") {
      weight += rc.skillCategory === "special" ? 8.0 : 0.2;
    } else if (rc.skillCategory === "physical") {
      if (profile.prefersPhysical) weight += 4.0;
      else if (profile.prefersSpecial) weight *= 0.85;
    } else if (rc.skillCategory === "special") {
      if (profile.prefersSpecial) weight += 4.0;
      else if (profile.prefersPhysical) weight *= 0.85;
    }
  } else if (rc.cardType === "skill_heal") {
    if (dealPref === "heal") {
      weight += 7.0;
    } else if (dealPref === "special") {
      weight += 1.5;
    } else if (profile.prefersHeal) {
      weight += 5.5;
    } else if (profile.prefersSpecial) {
      weight += 2.0;
    } else if (profile.isTankRole) {
      weight += 1.0;
    }
  } else if (rc.cardType === "battle") {
    const plus = rc.plus || {};
    for (const [statKey, val] of Object.entries(plus)) {
      if (typeof val !== "number") continue;
      if (profile.favoredBuffStats.has(statKey)) {
        weight += statKey === profile.topStat ? 3.5 : 2.2;
      }
      if (dealPref === "physical" && statKey === "physAtk") weight += 4.0;
      if (dealPref === "special" && statKey === "specAtk") weight += 4.0;
      if (dealPref === "heal" && (statKey === "specAtk" || statKey === "maxHp")) weight += 2.5;
      if (dealPref === "battle") weight += 1.5;
    }
  }

  return Math.max(0.25, weight);
}

function takeWeightedMatch(pool, ally, predicate, dealPref = "auto") {
  if (!Array.isArray(pool) || pool.length === 0) return null;
  const matchedIndices = [];
  for (let i = 0; i < pool.length; i++) {
    const rc = resolveCard(pool[i]);
    if (rc && predicate(rc)) matchedIndices.push(i);
  }
  if (matchedIndices.length === 0) return null;
  if (matchedIndices.length === 1) {
    return pool.splice(matchedIndices[0], 1)[0];
  }

  const weights = matchedIndices.map(idx => getCardSpecialtyWeight(pool[idx], ally, dealPref));
  const total = weights.reduce((sum, w) => sum + w, 0);
  let pickPos = matchedIndices.length - 1;
  if (Number.isFinite(total) && total > 0) {
    let r = Math.random() * total;
    for (let j = 0; j < matchedIndices.length; j++) {
      r -= weights[j];
      if (r <= 0) {
        pickPos = j;
        break;
      }
    }
  } else {
    pickPos = Math.floor(Math.random() * matchedIndices.length);
  }
  return pool.splice(matchedIndices[pickPos], 1)[0];
}

function pickByPredicates(freshPool, recycledPool, ally, predicates, dealPref) {
  for (const pred of predicates) {
    const fromFresh = takeWeightedMatch(freshPool, ally, pred, dealPref);
    if (fromFresh) return fromFresh;
    const fromRecycled = takeWeightedMatch(recycledPool, ally, pred, dealPref);
    if (fromRecycled) return fromRecycled;
  }
  return null;
}

const isAnyAttack = rc => rc.cardType === "skill_attack";
const isPhysicalAttack = rc => rc.cardType === "skill_attack" && rc.skillCategory === "physical";
const isSpecialAttack = rc => rc.cardType === "skill_attack" && rc.skillCategory === "special";
const isHealCard = rc => rc.cardType === "skill_heal";
const isBuffCard = rc => rc.cardType === "battle";
const isNonAttack = rc => rc.cardType !== "skill_attack";
const isAnyCard = () => true;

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

  const aliveAllies = (bs.allies || []).filter(isUnitAlive);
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

  const freshPool = eligible.filter(c => !prevUsedSet.has(c.uid));
  const recycledPool = eligible.filter(c => prevUsedSet.has(c.uid));

  // 攻撃カードは手札5枚につき1枚ずつ割り当てる（例：5〜9枚→1枚、10〜14枚→2枚）
  const attackQuotaPerAlly = Math.floor(drawLimit / 5);

  // ステップ1：各キャラの攻撃カード枠を確保（物理/特殊希望を最優先）
  for (let round = 0; round < attackQuotaPerAlly; round++) {
    for (let i = 0; i < aliveAllies.length; i++) {
      if (freshPool.length === 0 && recycledPool.length === 0) break;
      const ally = aliveAllies[(i + round) % aliveAllies.length];
      const pref = getAllyDealPreference(ally.allyId);
      const preds = pref === "physical"
        ? [isPhysicalAttack, isAnyAttack]
        : pref === "special"
          ? [isSpecialAttack, isAnyAttack]
          : [isAnyAttack];

      const picked = pickByPredicates(freshPool, recycledPool, ally, preds, pref);
      if (picked) newHands[ally.allyId].push(picked.uid);
    }
    if (freshPool.length === 0 && recycledPool.length === 0) break;
  }

  // ステップ2：残りの枠は非攻撃カード（バフ・回復）から希望種別＆得意分野に沿って配布
  // （非攻撃カードが枯渇した場合のみ手札総数維持のため攻撃カードで補充）
  for (let round = 0; round < drawLimit; round++) {
    let anyPicked = false;
    for (let i = 0; i < aliveAllies.length; i++) {
      if (freshPool.length === 0 && recycledPool.length === 0) break;
      const ally = aliveAllies[(i + round) % aliveAllies.length];
      if (newHands[ally.allyId].length >= drawLimit) continue;

      const pref = getAllyDealPreference(ally.allyId);
      let preds;
      if (pref === "heal") {
        preds = [isHealCard, isNonAttack, isAnyCard];
      } else if (pref === "battle") {
        preds = [isBuffCard, isNonAttack, isAnyCard];
      } else {
        preds = [isNonAttack, isAnyCard];
      }

      const picked = pickByPredicates(freshPool, recycledPool, ally, preds, pref);
      if (picked) {
        newHands[ally.allyId].push(picked.uid);
        anyPicked = true;
      }
    }
    if (!anyPicked || (freshPool.length === 0 && recycledPool.length === 0)) break;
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

    (bs.allies || []).forEach(normalizeUnitHp);
    (bs.enemies || []).forEach(normalizeUnitHp);

    if (bs.status === "ongoing" && areAllEnemiesDefeated(bs)) {
      finalizeWaveVictory(bs, rs, appState.saveData, bs.lastTurnFeed || []);
    } else if (bs.status === "ongoing") {
      const eligibleCards = getEligibleBattleHandCards(rs);
      const eligibleSet = new Set(eligibleCards.map(c => c.uid));
      let hasAnyCard = false;

      if (bs.allyHandCardUids && typeof bs.allyHandCardUids === "object") {
        for (const ally of bs.allies || []) {
          const cur = Array.isArray(bs.allyHandCardUids[ally.allyId])
            ? bs.allyHandCardUids[ally.allyId].filter(uid => eligibleSet.has(uid))
            : [];
          bs.allyHandCardUids[ally.allyId] = isUnitAlive(ally) ? cur : [];
          if (isUnitAlive(ally) && cur.length > 0) hasAnyCard = true;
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
    const safeMaxHp = Number.isFinite(Number(eff.maxHp)) && Number(eff.maxHp) > 0
      ? Math.max(1, Math.round(eff.maxHp))
      : Math.max(1, Math.round(Number(m.baseStats?.maxHp || 100)));
    return { ...tempAlly, maxHp: safeMaxHp, currentHp: safeMaxHp };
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
  const atkQuota = Math.floor(handDrawLimitPerAlly / 5);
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
      lastTurnFeed: [`⚔️ ${cfg.stageName} WAVE ${majorWave}-${minorWave} 開始！（制限${FIXED_MAX_TURNS}T / 各キャラ${handDrawLimitPerAlly}枚・攻撃枠${atkQuota}枚・希望種別優先${startFloorNote}）`],
      logs: [{ type: "flip", text: `⚔️ WAVE ${majorWave}-${minorWave} 開始！（制限${FIXED_MAX_TURNS}T / 敵${enemies.length}体 / 各キャラ${handDrawLimitPerAlly}枚・攻撃枠${atkQuota}枚・希望種別優先${startFloorNote}）` }]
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
      goldReward: Number.isFinite(goldReward) ? Math.max(0, goldReward) : 60,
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
    try {
      const eq = generateDropEquipment({
        waveNumber: effectiveWave,
        luckLevel,
        isStageClear: isFinal
      });
      if (!eq) continue;
      saveData.ownedEquipments.push(eq);
      runState.runObtainedEquipments.push(eq);
      dropped.push(eq);
    } catch (err) {
      console.warn("Equipment drop generation failed:", err);
    }
  }
  return dropped;
}

// 敵全滅時の勝利処理（2重報酬を防いで確実に勝利状態へ遷移させる）
function finalizeWaveVictory(bs, runState, saveData, turnFeed = []) {
  if (!bs || !runState || !saveData) return { alreadyFinalized: false };
  if (bs.status === "victory") return { alreadyFinalized: true };

  bs.status = "victory";
  bs.allyHandCardUids = {};
  runState.plannedBuffTargets = {};
  for (const ally of bs.allies || []) {
    if (runState.plannedActions?.[ally.allyId]) {
      runState.plannedActions[ally.allyId].skillCardUid = null;
      runState.plannedActions[ally.allyId].fallbackAction = "basic";
    }
  }

  const waveGold = (bs.enemies || []).reduce((s, e) => {
    const g = Number(e?.goldReward);
    return s + (Number.isFinite(g) && g > 0 ? Math.round(g) : 60);
  }, 0);
  saveData.gold = Number(saveData.gold || 0) + waveGold;
  runState.earnedGold = Number(runState.earnedGold || 0) + waveGold;

  if (!Array.isArray(bs.logs)) bs.logs = [];
  const goldMsg = `💰 報酬ゴールド +${formatCompactNumber(waveGold)}G 獲得！`;
  bs.logs.push({ type: "flip", text: goldMsg });
  turnFeed.push(goldMsg);

  let droppedEquipments = [];
  try {
    droppedEquipments = rollWaveEquipmentDrops();
  } catch (err) {
    console.warn("Wave drop roll failed:", err);
    droppedEquipments = [];
  }
  runState.lastWaveDroppedEquipments = droppedEquipments;
  for (const eq of droppedEquipments) {
    if (!eq) continue;
    const dropMsg = `🎁 装備ドロップ！【${eq.rarity}】${eq.name}`;
    bs.logs.push({ type: "flip", text: dropMsg });
    turnFeed.push(dropMsg);
  }

  bs.lastTurnFeed = turnFeed.length > 0 ? turnFeed : [goldMsg];
  persistSaveData();
  return { alreadyFinalized: false };
}

export function ensureBattleVictoryIfEnemiesCleared() {
  const { saveData, runState } = appState;
  const bs = runState?.battleState;
  if (!saveData || !runState || !bs) return false;
  (bs.allies || []).forEach(normalizeUnitHp);
  (bs.enemies || []).forEach(normalizeUnitHp);

  if (bs.status === "victory") return true;
  if (bs.status === "ongoing" && areAllEnemiesDefeated(bs)) {
    finalizeWaveVictory(bs, runState, saveData, ["🏆 敵を全員倒しました！"]);
    return true;
  }
  return false;
}

export function buildTurnOrderTimeline() {
  const bs = appState.runState?.battleState;
  if (!bs) return [];
  const timeline = [];
  for (const ally of bs.allies || []) {
    if (!isUnitAlive(ally)) continue;
    const eff = computeAllyEffectiveStats(ally, getBuffUidsAssignedToAlly(ally.allyId));
    const spd = Number(eff.speed);
    timeline.push({ side: "ally", id: ally.allyId, name: ally.name, element: ally.element, speed: Number.isFinite(spd) ? spd : 0 });
  }
  for (const enemy of bs.enemies || []) {
    if (!isUnitAlive(enemy)) continue;
    const spd = Number(enemy.stats?.speed);
    timeline.push({ side: "enemy", id: enemy.uid, name: enemy.name, element: enemy.element, speed: Number.isFinite(spd) ? spd : 0 });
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
  if (!saveData || !bs) return { outcome: "none", actionSteps: [] };

  (bs.allies || []).forEach(normalizeUnitHp);
  (bs.enemies || []).forEach(normalizeUnitHp);

  if (bs.status === "victory") {
    return { outcome: "wave_victory", actionSteps: [] };
  }
  if (bs.status !== "ongoing") {
    return { outcome: "none", actionSteps: [] };
  }
  // 既に全敵が倒されている場合は即座に勝利処理へ移行
  if (areAllEnemiesDefeated(bs)) {
    finalizeWaveVictory(bs, runState, saveData, ["🏆 敵を全員倒しました！"]);
    return { outcome: "wave_victory", actionSteps: [] };
  }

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
    if (!isUnitAlive(ally)) continue;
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
    if (!isUnitAlive(ally)) continue;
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
  for (const a of bs.allies) {
    if (isUnitAlive(a)) {
      const s = Number(allyEffMap[a.allyId]?.speed);
      timeline.push({ side: "ally", actor: a, speed: Number.isFinite(s) ? s : 0 });
    }
  }
  for (const e of bs.enemies) {
    if (isUnitAlive(e)) {
      const s = Number(e.stats?.speed);
      timeline.push({ side: "enemy", actor: e, speed: Number.isFinite(s) ? s : 0 });
    }
  }
  timeline.sort((a, b) => b.speed - a.speed);

  for (const entry of timeline) {
    if (areAllEnemiesDefeated(bs)) break;
    if (!isUnitAlive(entry.actor)) continue;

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
        const aliveAllies = bs.allies.filter(isUnitAlive);
        const targets = act.targetType === "all_allies"
          ? aliveAllies
          : [aliveAllies.find(a => a.allyId === plan.targetAllyId) || aliveAllies[0]].filter(Boolean);

        for (const t of targets) {
          const healAmt = calculateHealCardAmount(eff, act);
          const actualHeal = applyHealToUnit(t, healAmt);
          const msg = `💚 ${ally.name} の「${act.name}」▶ ${t.name} を ${formatCompactNumber(actualHeal)} 回復！`;
          bs.logs.push({ type: "heal", text: msg });
          turnFeed.push(msg);
          actionSteps.push({
            attackerSelector: `[data-ally-id="${ally.allyId}"]`, targetSelector: `[data-ally-id="${t.allyId}"]`,
            isEnemyAttack: false, element: act.element, popupText: `+${formatCompactNumber(actualHeal)}HP`, popupType: "is-heal",
            hpAfter: t.currentHp, maxHp: t.maxHp, isDeadAfter: false, logText: msg
          });
        }
      } else {
        const aliveEnemies = bs.enemies.filter(isUnitAlive);
        if (aliveEnemies.length === 0) break;
        const targets = act.targetType === "all_enemies"
          ? aliveEnemies
          : [aliveEnemies.find(e => e.uid === plan.targetEnemyUid) || aliveEnemies[0]];
        const atkElem = act.element && act.element !== "none" ? act.element : ally.element;

        for (const enemy of targets) {
          if (!isUnitAlive(enemy)) continue;
          const elemMult = getElementMultiplier(atkElem, enemy.element);
          const dmgRes = calculateSkillCardDamage(eff, act, enemy.stats, elemMult);

          if (dmgRes.isEnemyHeal) {
            const actualHeal = applyHealToUnit(enemy, dmgRes.healAmount);
            const msg = `💚【攻撃力マイナス反転】${ally.name} の「${act.name}」▶ ${enemy.name} が ${formatCompactNumber(actualHeal)} 回復！`;
            bs.logs.push({ type: "heal", text: msg });
            turnFeed.push(msg);
            actionSteps.push({
              attackerSelector: `[data-ally-id="${ally.allyId}"]`, targetSelector: `[data-unit-uid="${enemy.uid}"]`,
              isEnemyAttack: false, element: atkElem, popupText: `+${formatCompactNumber(actualHeal)} (敵回復!)`, popupType: "is-heal",
              hpAfter: enemy.currentHp, maxHp: enemy.maxHp, isDeadAfter: false, logText: msg
            });
          } else {
            const { displayDamage } = applyDamageToUnit(enemy, dmgRes.damage);
            const isDeadAfter = !isUnitAlive(enemy);
            const msg = `⚔️ ${ally.name} の「${act.name}」▶ ${enemy.name} に ${formatCompactNumber(displayDamage)} ダメージ！${dmgRes.isCrit ? "（弱点！）" : ""}${isDeadAfter ? "（撃破！）" : ""}`;
            bs.logs.push({ type: "", text: msg });
            turnFeed.push(msg);
            actionSteps.push({
              attackerSelector: `[data-ally-id="${ally.allyId}"]`, targetSelector: `[data-unit-uid="${enemy.uid}"]`,
              isEnemyAttack: false, element: atkElem,
              popupText: `${dmgRes.isCrit ? "💥" : "-"}${formatCompactNumber(displayDamage)}`,
              popupType: dmgRes.isCrit ? "is-crit" : "is-damage",
              hpAfter: enemy.currentHp, maxHp: enemy.maxHp, isDeadAfter, logText: msg
            });
          }
        }
      }
    } else {
      const enemy = entry.actor;
      const aliveAllies = bs.allies.filter(isUnitAlive);
      if (aliveAllies.length === 0) break;

      const front = aliveAllies.filter(a => !getRoleMaster(a.role).isBacklineProtected);
      const pool = front.length > 0 ? front : aliveAllies;
      const target = pool[Math.floor(Math.random() * pool.length)];
      const tEff = allyEffMap[target.allyId] || computeAllyEffectiveStats(target, []);

      const useSpec = Number(enemy.stats?.specAtk || 0) > Number(enemy.stats?.physAtk || 0);
      const eAtk = Number(useSpec ? enemy.stats?.specAtk : enemy.stats?.physAtk) || 0;
      const aDef = Number(useSpec ? tEff.specDef : tEff.physDef);
      const safeDef = Number.isFinite(aDef) ? aDef : 0;
      const elemMult = getElementMultiplier(enemy.element, target.element);
      const guardMult = guardingAllies.has(target.allyId) ? 0.65 : 1.0;
      const rawDmg = (eAtk * (enemy.isBoss ? 1.15 : 1.0) - safeDef * 0.42) * elemMult * guardMult;
      const safeEnemyDmg = Number.isFinite(rawDmg) ? Math.max(4, Math.round(rawDmg)) : 4;

      const { displayDamage } = applyDamageToUnit(target, safeEnemyDmg);
      const isDeadAfter = !isUnitAlive(target);
      const msg = `🔥 ${enemy.name} の攻撃 ▶ ${target.name} に ${formatCompactNumber(displayDamage)} ダメージ！${guardMult < 1 ? "（防御軽減）" : ""}`;
      bs.logs.push({ type: "enemy", text: msg });
      turnFeed.push(msg);
      actionSteps.push({
        attackerSelector: `[data-unit-uid="${enemy.uid}"]`, targetSelector: `[data-ally-id="${target.allyId}"]`,
        isEnemyAttack: true, element: enemy.element, popupText: `-${formatCompactNumber(displayDamage)}`, popupType: "is-damage",
        hpAfter: target.currentHp, maxHp: target.maxHp, isDeadAfter, logText: msg
      });
    }
  }

  bs.turn += 1;
  runState.totalTurnsUsed = (runState.totalTurnsUsed || 0) + 1;

  const allEnemiesDead = areAllEnemiesDefeated(bs);
  const allAlliesDead = (bs.allies || []).every(a => !isUnitAlive(a));

  let outcome = "ongoing";
  if (allEnemiesDead) {
    finalizeWaveVictory(bs, runState, saveData, turnFeed);
    outcome = "wave_victory";
  } else if (allAlliesDead || bs.turn > bs.maxTurns) {
    bs.status = "defeat";
    bs.allyHandCardUids = {};
    runState.lastWaveDroppedEquipments = [];
    outcome = bs.turn > bs.maxTurns && !allAlliesDead ? "turn_limit_over" : "defeat";
    bs.lastTurnFeed = turnFeed.length > 0 ? turnFeed : ["行動なし"];
    persistSaveData();
  } else {
    runState.lastWaveDroppedEquipments = [];
    dealTurnHandsForAllies(bs, runState, prevHands);
    const atkQuota = Math.floor(bs.handDrawLimitPerAlly / 5);
    const dealMsg = `🃏 ターン${bs.turn}開始：各キャラに${bs.handDrawLimitPerAlly}枚を配布（攻撃枠${atkQuota}枚・希望種別優先）`;
    bs.logs.push({ type: "flip", text: dealMsg });
    turnFeed.push(dealMsg);
    bs.lastTurnFeed = turnFeed.length > 0 ? turnFeed : ["行動なし"];
    persistSaveData();
  }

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
  bs.enemies = generateWaveEnemies(bs.majorWave, bs.minorWave, bs.minorWavesPerMajor, runState.isEndless, runState);

  for (const ally of bs.allies) {
    const eff = computeAllyEffectiveStats(ally, []);
    const nextMaxHp = Number.isFinite(Number(eff.maxHp)) && Number(eff.maxHp) > 0
      ? Math.max(1, Math.round(eff.maxHp))
      : Math.max(1, Math.round(Number(ally.maxHp || 100)));
    ally.maxHp = nextMaxHp;
    if (!isUnitAlive(ally)) {
      ally.currentHp = Math.max(1, Math.round(ally.maxHp * 0.5));
      bs.logs.push({ type: "heal", text: `✨ WAVEクリアの加護で ${ally.name} が復活！（HP: ${formatCompactNumber(ally.currentHp)}/${formatCompactNumber(ally.maxHp)}）` });
    } else {
      applyHealToUnit(ally, Math.round(ally.maxHp * 0.25));
    }
    if (runState.plannedActions[ally.allyId]) {
      runState.plannedActions[ally.allyId].targetEnemyUid = bs.enemies[0]?.uid || null;
      runState.plannedActions[ally.allyId].skillCardUid = null;
      runState.plannedActions[ally.allyId].fallbackAction = "basic";
    }
  }
  runState.plannedBuffTargets = {};

  dealTurnHandsForAllies(bs, runState, prevHands);

  const atkQuota = Math.floor(bs.handDrawLimitPerAlly / 5);
  const floorBonusNote = runState.goldFloorScaling
    ? ` ／ 上層ゴールドボーナス ×${(1 + (bs.majorWave - 1) * 0.35).toFixed(2)}`
    : "";
  bs.logs.push({ type: "flip", text: `⚔️ WAVE ${bs.majorWave}-${bs.minorWave} 開始！（制限${FIXED_MAX_TURNS}T / 敵${bs.enemies.length}体 / 各キャラ${bs.handDrawLimitPerAlly}枚・攻撃枠${atkQuota}枚・希望種別優先${floorBonusNote}）` });
  persistSaveData();
}