// ==========================================
// js/battle/calc_flip.js : 負乗算の同種判定・反転計算・割合弱体化・ダメージ＆回復計算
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

/**
 * 味方1人の実効ステータスを算出する
 * 【重要ルール】
 * 1. 割合弱体化（percent: 例 -50%）は、いくつ重なってもそのまま割合で弱体化する。
 * 2. 乗算弱体化（mult: 例 × -2.0）は、1つだけだと弱体化（1 / |倍率|）だが、
 *    「同じ対象ステータス（例: 物攻の乗算弱体化同士）」が2つ（ペア）合わさると
 *    負 × 負 ＝ 正 となり、プラスの乗算バフへ反転する！
 *    ※異なる対象ステータス同士（例: 物攻×-2.0 と 特攻×-1.5）では発動しない。
 */
export function computeAllyEffectiveStats(ally, tempCardUids = []) {
  const { saveData } = appState;

  const base = {
    physAtk: Number(ally.baseStats?.physAtk || 0),
    specAtk: Number(ally.baseStats?.specAtk || 0),
    physDef: Number(ally.baseStats?.physDef || 0),
    specDef: Number(ally.baseStats?.specDef || 0),
    speed: Number(ally.baseStats?.speed || 0)
  };

  // プラス乗算・割合弱体化の累積倍率
  const mults = {
    physAtk: Number(ally.tempModifiers?.physAtk || 1),
    specAtk: Number(ally.tempModifiers?.specAtk || 1),
    physDef: Number(ally.tempModifiers?.physDef || 1),
    specDef: Number(ally.tempModifiers?.specDef || 1),
    speed: 1.0
  };
  let speedBonus = Number(ally.tempModifiers?.speed || 0);

  // 装備カード + キャラ枠カード + 今ターン一時使用カードを重複なく集める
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
      base.physAtk += resEq.physAtk;
      base.specAtk += resEq.specAtk;
      base.physDef += resEq.physDef;
      base.specDef += resEq.specDef;
      base.speed += resEq.speed;
      for (const uid of resEq.socketedCardUids) {
        uniqueCardUids.add(uid);
      }
    }
  }

  // 対象ステータスごとの「乗算弱体化」バケット（同じ弱体化効果のみをグループ化）
  const multWeakBuckets = {
    physAtk: [],
    specAtk: [],
    physDef: [],
    specDef: [],
    speed: []
  };

  for (const cUid of uniqueCardUids) {
    const cInst = saveData?.ownedCards?.find(c => c.uid === cUid);
    const rc = resolveCard(cInst);
    if (!rc) continue;

    // 1. プラス効果の適用
    for (const [k, v] of Object.entries(rc.plus || {})) {
      if (typeof v !== "number") continue;
      if (k === "speed") speedBonus += v;
      else if (mults[k] !== undefined) mults[k] *= v;
    }

    // 2. マイナス効果の分類適用
    const m = rc.minus;
    if (!m || !m.stat || typeof m.value !== "number") continue;

    if (m.type === "percent") {
      // 割合弱体化（例: -50% → ×0.50）。重なっても反転せず弱体化する
      const ratio = Math.max(0.05, 1 + m.value / 100);
      if (mults[m.stat] !== undefined) {
        mults[m.stat] *= ratio;
      }
    } else if (m.type === "mult") {
      // 乗算弱体化（例: × -2.0）。同じ対象ステータスごとに蓄積する
      if (multWeakBuckets[m.stat]) {
        multWeakBuckets[m.stat].push(m.value);
      }
    }
  }

  // 3. 同じ弱体化効果ごとの「負乗算反転」判定
  const flippedDetails = []; // 反転してバフ化した効果一覧
  const pendingNegDetails = []; // 1枚のみで弱体化中の効果一覧

  for (const [statKey, factors] of Object.entries(multWeakBuckets)) {
    if (factors.length === 0) continue;

    // ペア（2つずつ）になった分は 負 × 負 ＝ 正 のプラス倍率になる
    const pairCount = Math.floor(factors.length / 2);
    const hasRemainder = factors.length % 2 === 1;

    if (pairCount > 0) {
      let positiveMult = 1;
      for (let i = 0; i < pairCount * 2; i++) {
        positiveMult *= factors[i]; // (-a) * (-b) = +ab
      }
      positiveMult = Number(Math.abs(positiveMult).toFixed(2));
      mults[statKey] *= positiveMult;

      flippedDetails.push({
        stat: statKey,
        label: STAT_LABELS[statKey] || statKey,
        mult: positiveMult,
        pairCount
      });
    }

    if (hasRemainder) {
      // ペアになっていない単独の負乗算は弱体化として作用する
      const lastNeg = Math.abs(factors[factors.length - 1]);
      const debuffMult = lastNeg > 0 ? 1 / lastNeg : 0.5;
      mults[statKey] *= debuffMult;

      pendingNegDetails.push({
        stat: statKey,
        label: STAT_LABELS[statKey] || statKey,
        factor: factors[factors.length - 1]
      });
    }
  }

  return {
    physAtk: Math.max(1, Math.round(base.physAtk * mults.physAtk)),
    specAtk: Math.max(1, Math.round(base.specAtk * mults.specAtk)),
    physDef: Math.max(1, Math.round(base.physDef * mults.physDef)),
    specDef: Math.max(1, Math.round(base.specDef * mults.specDef)),
    speed: Math.max(1, Math.round((base.speed + speedBonus) * mults.speed)),
    flippedDetails,
    pendingNegDetails,
    flipTriggered: flippedDetails.length > 0
  };
}

/**
 * スキルダメージ計算
 */
export function calculateSkillDamage(attackerEffStats, skill, targetDefStats, elemMult = 1.0) {
  const isPhys = skill.category === "physical";
  const atkVal = isPhys ? attackerEffStats.physAtk : attackerEffStats.specAtk;
  const defVal = isPhys ? targetDefStats.physDef : targetDefStats.specDef;
  const power = Number(skill.power || 1.2);

  const raw = (atkVal * power - defVal * 0.42) * elemMult;
  return Math.max(5, Math.round(raw));
}

/**
 * 回復スキル量計算
 */
export function calculateHealAmount(healerEffStats, skill) {
  const power = Number(skill.power || 1.1);
  return Math.max(12, Math.round(healerEffStats.specAtk * power));
}
