// ==========================================
// js/battle/calc_flip.js : ステータス計算・専用カード50%弱体化・負の乗算反転・NaN/Infinity防止・カード効果内訳＆差分返却・技ダメージ／回復計算
// ==========================================

import {
  appState, EQUIP_SLOT_KEYS, EQUIP_SLOT_LABELS, getAllyEquippedItem
} from "../core/state.js";
import { resolveCard, resolveEquipment, STAT_LABELS } from "../core/masters.js";

const STAT_KEYS = ["maxHp", "physAtk", "specAtk", "physDef", "specDef", "speed"];
const MAX_SAFE_VALUE = 1e150;

// キャラ専用・装備専用カードの強化効果倍率（0.5 = 強化量を今の50%に弱体化）
const EXCLUSIVE_CARD_TYPES = new Set(["equip", "char_exclusive"]);
const EXCLUSIVE_CARD_POWER_MULT = 1.0;

function toFiniteNumber(value, fallback = 0) {
  if (value === null || value === undefined || value === "") return fallback;
  const n = Number(value);
  if (Number.isNaN(n)) return fallback;
  if (n === Infinity) return MAX_SAFE_VALUE;
  if (n === -Infinity) return -MAX_SAFE_VALUE;
  if (Math.abs(n) > MAX_SAFE_VALUE) return Math.sign(n) * MAX_SAFE_VALUE;
  return n;
}

function safeAdd(a, b) {
  return toFiniteNumber(toFiniteNumber(a, 0) + toFiniteNumber(b, 0), 0);
}

function safeMultiply(a, b) {
  return toFiniteNumber(toFiniteNumber(a, 0) * toFiniteNumber(b, 0), 0);
}

function safeRound(value, fallback = 0) {
  return Math.round(toFiniteNumber(value, fallback));
}

function cleanDisplayNumber(value) {
  const n = toFiniteNumber(value, 0);
  if (Math.abs(n) < 1e12) return Number(n.toFixed(4));
  return n;
}

// 専用カードのプラス枠の強化量を50%に抑える
// - 正の乗算(>1): 1 + (v - 1) * 0.5 （例: ×2.0 → ×1.5, ×1.4 → ×1.2）
// - 1超負乗算(<=-1): -(1 + (|v| - 1) * 0.5) （例: ×-3.0 → ×-2.0）
function scaleExclusivePlusValue(value) {
  const v = toFiniteNumber(value, 0);
  if (v > 1) {
    return toFiniteNumber(1 + (v - 1) * EXCLUSIVE_CARD_POWER_MULT, 1);
  }
  if (v < -1) {
    return toFiniteNumber(-(1 + (Math.abs(v) - 1) * EXCLUSIVE_CARD_POWER_MULT), -1);
  }
  return v;
}

export function computeAllyEffectiveStats(ally, tempBuffCardUids = []) {
  const { saveData } = appState;
  const allyId = ally?.allyId || ally?.id;

  const baseStatsOnly = {
    maxHp: Math.max(1, toFiniteNumber(ally?.baseStats?.maxHp, 100)),
    physAtk: toFiniteNumber(ally?.baseStats?.physAtk, 0),
    specAtk: toFiniteNumber(ally?.baseStats?.specAtk, 0),
    physDef: toFiniteNumber(ally?.baseStats?.physDef, 0),
    specDef: toFiniteNumber(ally?.baseStats?.specDef, 0),
    speed: toFiniteNumber(ally?.baseStats?.speed, 0)
  };

  const baseAndEquip = { ...baseStatsOnly };

  // uid -> { sourceKind: "equip" | "buff", sourceLabel: string }
  const cardSourceMap = new Map();
  const addCardSource = (uid, sourceKind, sourceLabel) => {
    if (!uid || cardSourceMap.has(uid)) return;
    cardSourceMap.set(uid, { sourceKind, sourceLabel });
  };

  const loadout = allyId ? saveData?.allyLoadouts?.[allyId] : null;

  if (loadout) {
    if (Array.isArray(loadout.charCardUids)) {
      for (const uid of loadout.charCardUids) {
        const c = saveData?.ownedCards?.find(item => item.uid === uid);
        if (!c) continue;
        if (c.cardType === "equip") {
          addCardSource(uid, "equip", "キャラ枠");
        } else if (c.cardType === "char_exclusive" && c.element === ally.element) {
          addCardSource(uid, "equip", "専用枠");
        }
      }
    }
    for (const slotKey of EQUIP_SLOT_KEYS) {
      const resEq = resolveEquipment(getAllyEquippedItem(allyId, slotKey));
      if (!resEq) continue;
      baseAndEquip.maxHp = safeAdd(baseAndEquip.maxHp, resEq.maxHp);
      baseAndEquip.physAtk = safeAdd(baseAndEquip.physAtk, resEq.physAtk);
      baseAndEquip.specAtk = safeAdd(baseAndEquip.specAtk, resEq.specAtk);
      baseAndEquip.physDef = safeAdd(baseAndEquip.physDef, resEq.physDef);
      baseAndEquip.specDef = safeAdd(baseAndEquip.specDef, resEq.specDef);
      baseAndEquip.speed = safeAdd(baseAndEquip.speed, resEq.speed);
      const slotLabel = EQUIP_SLOT_LABELS?.[slotKey] || slotKey;
      for (const uid of resEq.socketedCardUids || []) {
        const c = saveData?.ownedCards?.find(item => item.uid === uid);
        if (c && c.cardType === "equip") {
          addCardSource(uid, "equip", slotLabel);
        }
      }
    }
  }

  for (const uid of Array.isArray(tempBuffCardUids) ? tempBuffCardUids : []) {
    const c = saveData?.ownedCards?.find(item => item.uid === uid);
    if (c && (c.cardType || "battle") === "battle") {
      addCardSource(uid, "buff", "今Tバフ");
    }
  }

  const buckets = {};
  const statBreakdown = {};
  for (const k of STAT_KEYS) {
    const initMod = toFiniteNumber(ally?.tempModifiers?.[k], 1);
    buckets[k] = {
      posMult: initMod !== 0 ? initMod : 1,
      plusLargeNegs: [],
      minusLargeNegs: [],
      minusSmallNegs: []
    };
    statBreakdown[k] = [];
  }

  const appliedEquipCards = [];
  const appliedBuffCards = [];

  for (const [cUid, srcInfo] of cardSourceMap.entries()) {
    const rc = resolveCard(saveData?.ownedCards?.find(c => c.uid === cUid));
    if (!rc) continue;

    const isExclusiveCard = EXCLUSIVE_CARD_TYPES.has(rc.cardType);
    const rawPlusText = rc.plusText || "";

    const summary = {
      uid: rc.uid,
      name: rc.name,
      cardType: rc.cardType,
      rarity: rc.rarity,
      element: rc.element,
      fusionCount: Number(rc.fusionCount || 0),
      plusText: rawPlusText,
      minusText: rc.minusText || "なし",
      sourceKind: srcInfo.sourceKind,
      sourceLabel: srcInfo.sourceLabel,
      isNerfedExclusive: isExclusiveCard
    };
    if (srcInfo.sourceKind === "buff") {
      appliedBuffCards.push(summary);
    } else {
      appliedEquipCards.push(summary);
    }

    // プラス効果枠：正の乗算と1超負乗算のみ（専用カードは強化量を50%に調整）
    for (const [k, rawV] of Object.entries(rc.plus || {})) {
      if (typeof rawV !== "number" || Number.isNaN(rawV) || !buckets[k]) continue;
      const baseV = toFiniteNumber(rawV, 0);
      const v = isExclusiveCard ? scaleExclusivePlusValue(baseV) : baseV;
      const wasScaled = isExclusiveCard && v !== baseV;
      const dispV = cleanDisplayNumber(v);
      const nerfTag = wasScaled ? "(-50%)" : "";

      if (v > 0) {
        buckets[k].posMult = safeMultiply(buckets[k].posMult, v);
        statBreakdown[k].push({
          uid: rc.uid,
          name: rc.name,
          sourceKind: srcInfo.sourceKind,
          sourceLabel: srcInfo.sourceLabel,
          kind: "plus",
          text: `×${dispV}${nerfTag}`
        });
      } else if (v <= -1) {
        buckets[k].plusLargeNegs.push(v);
        statBreakdown[k].push({
          uid: rc.uid,
          name: rc.name,
          sourceKind: srcInfo.sourceKind,
          sourceLabel: srcInfo.sourceLabel,
          kind: "plus_neg",
          text: `×${dispV}${nerfTag}`
        });
      }
    }

    // マイナス効果枠：割合(%)・1超負乗算・マイナス小数乗算（軽減せずそのまま適用）
    const m = rc.minus;
    if (!m || !m.stat || typeof m.value !== "number" || Number.isNaN(m.value) || !buckets[m.stat]) continue;
    const mv = toFiniteNumber(m.value, 0);
    const dispMv = Number.isFinite(m.value) ? m.value : mv;
    if (m.type === "percent") {
      const pctMult = Math.max(0.05, toFiniteNumber(1 + mv / 100, 0.05));
      buckets[m.stat].posMult = safeMultiply(buckets[m.stat].posMult, pctMult);
      statBreakdown[m.stat].push({
        uid: rc.uid,
        name: rc.name,
        sourceKind: srcInfo.sourceKind,
        sourceLabel: srcInfo.sourceLabel,
        kind: "minus",
        text: `${dispMv >= 0 ? "+" : ""}${dispMv}%`
      });
    } else if (m.type === "mult") {
      if (mv <= -1) {
        buckets[m.stat].minusLargeNegs.push(mv);
        statBreakdown[m.stat].push({
          uid: rc.uid,
          name: rc.name,
          sourceKind: srcInfo.sourceKind,
          sourceLabel: srcInfo.sourceLabel,
          kind: "minus_neg",
          text: `×${dispMv}`
        });
      } else if (mv < 0) {
        buckets[m.stat].minusSmallNegs.push(mv);
        statBreakdown[m.stat].push({
          uid: rc.uid,
          name: rc.name,
          sourceKind: srcInfo.sourceKind,
          sourceLabel: srcInfo.sourceLabel,
          kind: "minus_small_neg",
          text: `×${dispMv}`
        });
      }
    }
  }

  const results = {};
  const deltas = {};
  const totalDeltas = {};
  const flippedDetails = [];
  const mitigatedDetails = [];
  const activeNegDetails = [];

  for (const k of STAT_KEYS) {
    const b = buckets[k];
    const label = STAT_LABELS[k] || k;
    let posMult = toFiniteNumber(b.posMult, 1);
    const unpairedNegs = [];

    const plusLarge = [...b.plusLargeNegs].sort((a, c) => Math.abs(c) - Math.abs(a));
    const minusLarge = [...b.minusLargeNegs].sort((a, c) => Math.abs(c) - Math.abs(a));
    const minusSmall = [...b.minusSmallNegs].sort((a, c) => Math.abs(c) - Math.abs(a));

    // ステップ1：プラス枠の1超負乗算 × マイナス枠の1超負乗算
    const largePairs = Math.min(plusLarge.length, minusLarge.length);
    for (let i = 0; i < largePairs; i++) {
      const comboMult = safeMultiply(plusLarge[i], minusLarge[i]);
      posMult = safeMultiply(posMult, comboMult);
      flippedDetails.push({ stat: k, label, mult: comboMult });
    }
    const remPlusLarge = plusLarge.slice(largePairs);
    const remMinusLarge = minusLarge.slice(largePairs);

    // ステップ2：マイナス小数乗算はマイナス効果枠のマイナス乗算同士でのみ掛け合わせる
    // 2a：マイナス小数乗算 × マイナス枠に残った1超負乗算
    const smallWithLargePairs = Math.min(minusSmall.length, remMinusLarge.length);
    for (let i = 0; i < smallWithLargePairs; i++) {
      const comboMult = safeMultiply(minusSmall[i], remMinusLarge[i]);
      posMult = safeMultiply(posMult, comboMult);
      if (comboMult >= 1) flippedDetails.push({ stat: k, label, mult: comboMult });
      else mitigatedDetails.push({ stat: k, label, mult: comboMult });
    }
    const remMinusSmall = minusSmall.slice(smallWithLargePairs);
    const finalRemMinusLarge = remMinusLarge.slice(smallWithLargePairs);

    // 2b：残ったマイナス小数乗算同士
    const smallPairs = Math.floor(remMinusSmall.length / 2);
    for (let i = 0; i < smallPairs; i++) {
      const easedMult = safeMultiply(remMinusSmall[i * 2], remMinusSmall[i * 2 + 1]);
      posMult = safeMultiply(posMult, easedMult);
      mitigatedDetails.push({ stat: k, label, mult: easedMult });
    }
    if (remMinusSmall.length % 2 === 1) {
      unpairedNegs.push(remMinusSmall[remMinusSmall.length - 1]);
    }

    // 未ペアの負乗算はプラス枠・マイナス枠を掛け合わせず加算で適用
    unpairedNegs.push(...remPlusLarge);
    unpairedNegs.push(...finalRemMinusLarge);

    const effectiveBase = safeMultiply(baseAndEquip[k], posMult);
    if (unpairedNegs.length === 0) {
      results[k] = safeRound(effectiveBase, 0);
    } else {
      const negSum = unpairedNegs.reduce((acc, v) => safeAdd(acc, v), 0);
      results[k] = safeRound(safeMultiply(effectiveBase, negSum), 0);
      activeNegDetails.push({
        stat: k,
        label,
        negFactor: Number(toFiniteNumber(negSum, 0).toFixed(2)),
        finalVal: results[k]
      });
    }

    deltas[k] = safeRound(toFiniteNumber(results[k] - baseAndEquip[k], 0), 0);
    totalDeltas[k] = safeRound(toFiniteNumber(results[k] - baseStatsOnly[k], 0), 0);
  }

  return {
    rawMaxHp: results.maxHp,
    maxHp: Math.max(1, results.maxHp),
    physAtk: results.physAtk,
    specAtk: results.specAtk,
    physDef: results.physDef,
    specDef: results.specDef,
    speed: results.speed,
    baseStatsOnly,
    baseAndEquip,
    deltas,
    totalDeltas,
    appliedEquipCards,
    appliedBuffCards,
    appliedCards: [...appliedEquipCards, ...appliedBuffCards],
    statBreakdown,
    flippedDetails,
    mitigatedDetails,
    activeNegDetails,
    flipTriggered: flippedDetails.length > 0
  };
}

export function calculateSkillCardDamage(attackerEffStats, actionInfo, targetDefStats, elemMult = 1.0) {
  const isSpecial = actionInfo?.skillCategory === "special";
  const atkVal = toFiniteNumber(isSpecial ? attackerEffStats?.specAtk : attackerEffStats?.physAtk, 0);
  const defVal = toFiniteNumber(isSpecial ? targetDefStats?.specDef : targetDefStats?.physDef, 0);
  const power = actionInfo?.power ? Math.max(0, toFiniteNumber(actionInfo.power, 0.7)) : 0.7;
  const safeElemMult = Math.max(0, toFiniteNumber(elemMult, 1.0));

  if (atkVal < 0) {
    const healRaw = safeMultiply(Math.abs(atkVal), power);
    return {
      damage: 0,
      isEnemyHeal: true,
      healAmount: Math.max(1, safeRound(healRaw, 1)),
      isCrit: false
    };
  }

  const atkPart = safeMultiply(atkVal, power);
  const defPart = safeMultiply(defVal, 0.42);
  const raw = safeMultiply(toFiniteNumber(atkPart - defPart, 0), safeElemMult);
  return {
    damage: Math.max(5, safeRound(raw, 5)),
    isEnemyHeal: false,
    healAmount: 0,
    isCrit: safeElemMult > 1.0
  };
}

export function calculateHealCardAmount(healerEffStats, actionInfo) {
  const specAtk = toFiniteNumber(healerEffStats?.specAtk, 0);
  const power = actionInfo?.power ? Math.max(0, toFiniteNumber(actionInfo.power, 1.5)) : 1.5;
  if (specAtk < 0) return 0;
  const healRaw = safeMultiply(specAtk, power);
  return Math.max(18, safeRound(healRaw, 18));
}