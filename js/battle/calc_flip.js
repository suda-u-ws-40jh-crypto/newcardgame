// ==========================================
// js/battle/calc_flip.js : ステータス計算・負の乗算反転（マイナス小数乗算はマイナス枠同士のみ）・技ダメージ／回復計算
// ==========================================

import { appState, EQUIP_SLOT_KEYS, getAllyEquippedItem } from "../core/state.js";
import { resolveCard, resolveEquipment, STAT_LABELS } from "../core/masters.js";

const STAT_KEYS = ["maxHp", "physAtk", "specAtk", "physDef", "specDef", "speed"];

export function computeAllyEffectiveStats(ally, tempBuffCardUids = []) {
  const { saveData } = appState;

  const baseAndEquip = {
    maxHp: Number(ally.baseStats?.maxHp || 100),
    physAtk: Number(ally.baseStats?.physAtk || 0),
    specAtk: Number(ally.baseStats?.specAtk || 0),
    physDef: Number(ally.baseStats?.physDef || 0),
    specDef: Number(ally.baseStats?.specDef || 0),
    speed: Number(ally.baseStats?.speed || 0)
  };

  const uniqueCardUids = new Set();
  const loadout = saveData?.allyLoadouts?.[ally.allyId];

  if (loadout) {
    if (Array.isArray(loadout.charCardUids)) {
      for (const uid of loadout.charCardUids) {
        const c = saveData?.ownedCards?.find(item => item.uid === uid);
        if (!c) continue;
        if (c.cardType === "equip") uniqueCardUids.add(uid);
        else if (c.cardType === "char_exclusive" && c.element === ally.element) uniqueCardUids.add(uid);
      }
    }
    for (const slotKey of EQUIP_SLOT_KEYS) {
      const resEq = resolveEquipment(getAllyEquippedItem(ally.allyId, slotKey));
      if (!resEq) continue;
      baseAndEquip.maxHp += Number(resEq.maxHp || 0);
      baseAndEquip.physAtk += Number(resEq.physAtk || 0);
      baseAndEquip.specAtk += Number(resEq.specAtk || 0);
      baseAndEquip.physDef += Number(resEq.physDef || 0);
      baseAndEquip.specDef += Number(resEq.specDef || 0);
      baseAndEquip.speed += Number(resEq.speed || 0);
      for (const uid of resEq.socketedCardUids) {
        const c = saveData?.ownedCards?.find(item => item.uid === uid);
        if (c && c.cardType === "equip") uniqueCardUids.add(uid);
      }
    }
  }

  for (const uid of tempBuffCardUids) {
    const c = saveData?.ownedCards?.find(item => item.uid === uid);
    if (c && (c.cardType || "battle") === "battle") uniqueCardUids.add(uid);
  }

  const buckets = {};
  for (const k of STAT_KEYS) {
    buckets[k] = {
      posMult: Number(ally.tempModifiers?.[k] || 1),
      plusLargeNegs: [],
      minusLargeNegs: [],
      minusSmallNegs: []
    };
  }

  for (const cUid of uniqueCardUids) {
    const rc = resolveCard(saveData?.ownedCards?.find(c => c.uid === cUid));
    if (!rc) continue;

    // プラス効果枠：正の乗算と1超負乗算のみ（マイナス小数乗算は廃止）
    for (const [k, v] of Object.entries(rc.plus || {})) {
      if (typeof v !== "number" || !buckets[k]) continue;
      if (v > 0) buckets[k].posMult *= v;
      else if (v <= -1) buckets[k].plusLargeNegs.push(v);
    }

    // マイナス効果枠：割合(%)・1超負乗算・マイナス小数乗算
    const m = rc.minus;
    if (!m || !m.stat || typeof m.value !== "number" || !buckets[m.stat]) continue;
    if (m.type === "percent") {
      buckets[m.stat].posMult *= Math.max(0.05, 1 + m.value / 100);
    } else if (m.type === "mult") {
      if (m.value <= -1) buckets[m.stat].minusLargeNegs.push(m.value);
      else if (m.value < 0) buckets[m.stat].minusSmallNegs.push(m.value);
    }
  }

  const results = {};
  const flippedDetails = [];
  const mitigatedDetails = [];
  const activeNegDetails = [];

  for (const k of STAT_KEYS) {
    const b = buckets[k];
    const label = STAT_LABELS[k] || k;
    let posMult = b.posMult;
    const unpairedNegs = [];

    const plusLarge = [...b.plusLargeNegs].sort((a, c) => Math.abs(c) - Math.abs(a));
    const minusLarge = [...b.minusLargeNegs].sort((a, c) => Math.abs(c) - Math.abs(a));
    const minusSmall = [...b.minusSmallNegs].sort((a, c) => Math.abs(c) - Math.abs(a));

    // ステップ1：プラス枠の1超負乗算 × マイナス枠の1超負乗算
    const largePairs = Math.min(plusLarge.length, minusLarge.length);
    for (let i = 0; i < largePairs; i++) {
      const comboMult = plusLarge[i] * minusLarge[i];
      posMult *= comboMult;
      flippedDetails.push({ stat: k, label, mult: comboMult });
    }
    const remPlusLarge = plusLarge.slice(largePairs);
    const remMinusLarge = minusLarge.slice(largePairs);

    // ステップ2：マイナス小数乗算はマイナス効果枠のマイナス乗算同士でのみ掛け合わせる
    // 2a：マイナス小数乗算 × マイナス枠に残った1超負乗算
    const smallWithLargePairs = Math.min(minusSmall.length, remMinusLarge.length);
    for (let i = 0; i < smallWithLargePairs; i++) {
      const comboMult = minusSmall[i] * remMinusLarge[i];
      posMult *= comboMult;
      if (comboMult >= 1) flippedDetails.push({ stat: k, label, mult: comboMult });
      else mitigatedDetails.push({ stat: k, label, mult: comboMult });
    }
    const remMinusSmall = minusSmall.slice(smallWithLargePairs);
    const finalRemMinusLarge = remMinusLarge.slice(smallWithLargePairs);

    // 2b：残ったマイナス小数乗算同士
    const smallPairs = Math.floor(remMinusSmall.length / 2);
    for (let i = 0; i < smallPairs; i++) {
      const easedMult = remMinusSmall[i * 2] * remMinusSmall[i * 2 + 1];
      posMult *= easedMult;
      mitigatedDetails.push({ stat: k, label, mult: easedMult });
    }
    if (remMinusSmall.length % 2 === 1) {
      unpairedNegs.push(remMinusSmall[remMinusSmall.length - 1]);
    }

    // 未ペアの負乗算はプラス枠・マイナス枠を掛け合わせず加算で適用
    unpairedNegs.push(...remPlusLarge);
    unpairedNegs.push(...finalRemMinusLarge);

    const effectiveBase = baseAndEquip[k] * posMult;
    if (unpairedNegs.length === 0) {
      results[k] = Math.round(effectiveBase);
    } else {
      const negSum = unpairedNegs.reduce((acc, v) => acc + v, 0);
      results[k] = Math.round(effectiveBase * negSum);
      activeNegDetails.push({ stat: k, label, negFactor: Number(negSum.toFixed(2)), finalVal: results[k] });
    }
  }

  return {
    rawMaxHp: results.maxHp,
    maxHp: Math.max(1, results.maxHp),
    physAtk: results.physAtk,
    specAtk: results.specAtk,
    physDef: results.physDef,
    specDef: results.specDef,
    speed: results.speed,
    flippedDetails,
    mitigatedDetails,
    activeNegDetails,
    flipTriggered: flippedDetails.length > 0
  };
}

export function calculateSkillCardDamage(attackerEffStats, actionInfo, targetDefStats, elemMult = 1.0) {
  const isSpecial = actionInfo.skillCategory === "special";
  const atkVal = isSpecial ? attackerEffStats.specAtk : attackerEffStats.physAtk;
  const defVal = isSpecial ? targetDefStats.specDef : targetDefStats.physDef;
  const power = Number(actionInfo.power || 0.7);

  if (atkVal < 0) {
    return {
      damage: 0,
      isEnemyHeal: true,
      healAmount: Math.max(1, Math.round(Math.abs(atkVal) * power)),
      isCrit: false
    };
  }

  const raw = (atkVal * power - defVal * 0.42) * elemMult;
  return {
    damage: Math.max(5, Math.round(raw)),
    isEnemyHeal: false,
    healAmount: 0,
    isCrit: elemMult > 1.0
  };
}

export function calculateHealCardAmount(healerEffStats, actionInfo) {
  const power = Number(actionInfo.power || 1.5);
  if (healerEffStats.specAtk < 0) return 0;
  return Math.max(18, Math.round(healerEffStats.specAtk * power));
}