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

/**
 * 味方1人の実効ステータスを算出する
 * 【計算ルール】
 * 1. まず {基礎ステータス + 装備で強化されたステータス} を合算する（例: 100 + 200 = 300）。
 * 2. プラス効果枠の1より大きい負乗算（例: -1.5）とマイナス効果枠の1より大きい負乗算（例: -2.0）が
 *    同ステータスで揃った場合のみ、掛け合わされてプラスバフ（(-1.5)*(-2.0) = +3.0）になる。
 *    ※マイナス枠同士ではプラス化は起こらない。
 * 3. マイナス効果枠のマイナス小数乗算（例: -0.9）とマイナス効果枠のマイナス小数乗算（例: -0.9）が
 *    同ステータスで揃った場合のみ、掛け合わされて弱体化が和らぐ（(-0.9)*(-0.9) = +0.81）。
 * 4. 条件を満たさない負乗算が単独または複数残った場合は、そのまま負の乗算として合算・乗算される
 *    （例: 100 * (-0.9) = -90 / 100 * (-1.5) + 100 * (-0.9) = -240 / 300 * (-1.5) = -450）。
 */
export function computeAllyEffectiveStats(ally, tempCardUids = []) {
  const { saveData } = appState;

  // 1. 基礎ステータス ＋ 装備強化分の合算
  const baseAndEquip = {
    maxHp: Number(ally.baseStats?.maxHp || 100),
    physAtk: Number(ally.baseStats?.physAtk || 0),
    specAtk: Number(ally.baseStats?.specAtk || 0),
    physDef: Number(ally.baseStats?.physDef || 0),
    specDef: Number(ally.baseStats?.specDef || 0),
    speed: Number(ally.baseStats?.speed || 0)
  };

  const uniqueCardUids = new Set(tempCardUids);
  const loadout = saveData?.allyLoadouts?.[ally.allyId];

  if (loadout) {
    if (Array.isArray(loadout.charCardUids)) {
      for (const uid of loadout.charCardUids) uniqueCardUids.add(uid);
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
        uniqueCardUids.add(uid);
      }
    }
  }

  // バケット初期化
  const buckets = {};
  for (const k of STAT_KEYS) {
    buckets[k] = {
      posMult: Number(ally.tempModifiers?.[k] || 1),
      plusLargeNegs: [],  // プラス枠の1超負乗算 (val <= -1)
      minusLargeNegs: [], // マイナス枠の1超負乗算 (val <= -1)
      plusSmallNegs: [],  // プラス枠の小数負乗算 (-1 < val < 0)
      minusSmallNegs: []  // マイナス枠の小数負乗算 (-1 < val < 0)
    };
  }

  for (const cUid of uniqueCardUids) {
    const cInst = saveData?.ownedCards?.find(c => c.uid === cUid);
    const rc = resolveCard(cInst);
    if (!rc) continue;

    // プラス効果枠の分類（すべて乗算）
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

    // マイナス効果枠の分類（割合弱体化 と マイナス乗算）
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
  const flippedDetails = [];   // プラス枠1超×マイナス枠1超 で大幅強化成立した一覧
  const mitigatedDetails = []; // マイナス枠小数×マイナス枠小数 で弱体化緩和成立した一覧
  const activeNegDetails = []; // 未ペアのまま負の乗算が適用されている一覧

  for (const k of STAT_KEYS) {
    const b = buckets[k];
    const label = STAT_LABELS[k] || k;
    let posMult = b.posMult;
    const unpairedNegs = [];

    // ① プラス枠(1超負乗算) × マイナス枠(1超負乗算) のみ大幅強化成立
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

    // ② マイナス枠(小数負乗算) × マイナス枠(小数負乗算) のみ弱体化緩和成立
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
    // プラス枠の小数負乗算はマイナス枠とはペアにならないため未ペア扱い
    unpairedNegs.push(...b.plusSmallNegs);

    // ③ 最終値計算：{基礎 + 装備} * posMult * (未ペア負乗算の合計)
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

/**
 * スキルダメージ算出
 * ・攻撃力（物攻または特攻）の最終結果がマイナスのときは、
 *   敵にダメージを与えず、マイナスになった分だけ敵のHPを回復する
 */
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
