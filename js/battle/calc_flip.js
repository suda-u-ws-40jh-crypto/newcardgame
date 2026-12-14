// ==========================================
// js/battle/calc_flip.js : {基礎＋装備}乗算・負乗算2系統判定・攻撃力マイナス時敵HP回復計算
// ==========================================

import {
  appState,
  EQUIP_SLOT_KEYS,
  getAllyEquippedItem
} from "../core/state.js";

import {
  resolveCard,
  resolveEquipment,
  STAT_LABELS
} from "../core/masters.js";

const STAT_KEYS = ["maxHp", "physAtk", "specAtk", "physDef", "specDef", "speed"];

export function computeAllyEffectiveStats(ally, tempCardUids = []) {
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
        if (c && c.cardType === "equip") uniqueCardUids.add(uid);
      }
    }
    for (const slotKey of EQUIP_SLOT_KEYS) {
      const eqInst = getAllyEquippedItem(ally.allyId, slotKey);
      const resEq = resolveEquipment(eqInst);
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

  for (const uid of tempCardUids) {
    const c = saveData?.ownedCards?.find(item => item.uid === uid);
    if (c && (c.cardType || "battle") === "battle") {
      uniqueCardUids.add(uid);
    }
  }

  const buckets = {};
  for (const k of STAT_KEYS) {
    buckets[k] = {
      posMult: Number(ally.tempModifiers?.[k] || 1),
      plusLargeNegs: [],
      minusLargeNegs: [],
      plusSmallNegs: [],
      minusSmallNegs: []
    };
  }

  for (const cUid of uniqueCardUids) {
    const cInst = saveData?.ownedCards?.find(c => c.uid === cUid);
    const rc = resolveCard(cInst);
    if (!rc) continue;

    for (const [k, v] of Object.entries(rc.plus || {})) {
      if (typeof v !== "number" || !buckets[k]) continue;
      if (v > 0) {
        buckets[k].posMult *= v;
      } else if (v <= -1) {
        buckets[k].plusLargeNegs.push(v);
      } else if (v < 0) {
        buckets[k].plusSmallNegs.push(v);
      }
    }

    const m = rc.minus;
    if (!m || !m.stat || typeof m.value !== "number" || !buckets[m.stat]) continue;

    if (m.type === "percent") {
      const ratio = Math.max(0.05, 1 + m.value / 100);
      buckets[m.stat].posMult *= ratio;
    } else if (m.type === "mult") {
      if (m.value <= -1) {
        buckets[m.stat].minusLargeNegs.push(m.value);
      } else if (m.value < 0) {
        buckets[m.stat].minusSmallNegs.push(m.value);
      }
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

    const largePairs = Math.min(b.plusLargeNegs.length, b.minusLargeNegs.length);
    for (let i = 0; i < largePairs; i++) {
      const comboMult = Number((b.plusLargeNegs[i] * b.minusLargeNegs[i]).toFixed(4));
      posMult *= comboMult;
      flippedDetails.push({
        stat: k,
        label,
        mult: Number(comboMult.toFixed(2))
      });
    }
    unpairedNegs.push(...b.plusLargeNegs.slice(largePairs));
    unpairedNegs.push(...b.minusLargeNegs.slice(largePairs));

    const smallPairCount = Math.floor(b.minusSmallNegs.length / 2);
    for (let i = 0; i < smallPairCount; i++) {
      const a = b.minusSmallNegs[i * 2];
      const c = b.minusSmallNegs[i * 2 + 1];
      const easedMult = Number((a * c).toFixed(4));
      posMult *= easedMult;
      mitigatedDetails.push({
        stat: k,
        label,
        mult: Number(easedMult.toFixed(2))
      });
    }
    if (b.minusSmallNegs.length % 2 === 1) {
      unpairedNegs.push(b.minusSmallNegs[b.minusSmallNegs.length - 1]);
    }
    unpairedNegs.push(...b.plusSmallNegs);

    const effectiveBase = baseAndEquip[k] * posMult;
    if (unpairedNegs.length === 0) {
      results[k] = Math.round(effectiveBase);
    } else {
      const negSum = unpairedNegs.reduce((acc, v) => acc + v, 0);
      results[k] = Math.round(effectiveBase * negSum);
      activeNegDetails.push({
        stat: k,
        label,
        negFactor: Number(negSum.toFixed(2)),
        finalVal: results[k]
      });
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

export function calculateSkillDamage(attackerEffStats, skill, targetDefStats, elemMult = 1.0) {
  const isPhys = skill.category === "physical";
  const atkVal = isPhys ? attackerEffStats.physAtk : attackerEffStats.specAtk;
  const defVal = isPhys ? targetDefStats.physDef : targetDefStats.specDef;
  const power = Number(skill.power || 1.2);

  if (atkVal < 0) {
    const healAmount = Math.max(1, Math.round(Math.abs(atkVal) * power));
    return {
      damage: 0,
      isEnemyHeal: true,
      healAmount
    };
  }

  const raw = (atkVal * power - defVal * 0.42) * elemMult;
  return {
    damage: Math.max(5, Math.round(raw)),
    isEnemyHeal: false,
    healAmount: 0
  };
}

export function calculateHealAmount(healerEffStats, skill) {
  const power = Number(skill.power || 1.1);
  if (healerEffStats.specAtk < 0) return 0;
  return Math.max(12, Math.round(healerEffStats.specAtk * power));
}
