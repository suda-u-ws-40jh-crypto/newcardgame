// ==========================================
// js/battle/calc_flip.js : 負乗算の弱体化軽減計算・割合弱体化・ダメージ＆回復計算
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
 * カードの負乗算値を減衰係数 r (0.75 〜 0.92) に正規化する
 * 例: -0.9 → 0.9 / 旧データの -2.0 → 0.85
 */
export function normalizeNegMultCoefficient(rawValue) {
  const absVal = Math.abs(Number(rawValue || 0.9));
  if (absVal > 0 && absVal < 1) {
    return Number(absVal.toFixed(2));
  }
  if (absVal >= 1) {
    const converted = Math.min(0.92, Math.max(0.75, 1 - 0.3 / absVal));
    return Number(converted.toFixed(2));
  }
  return 0.9;
}

/**
 * 味方1人の実効ステータスを算出する
 * 【負乗算ルール】
 * ・割合弱体化（percent: 例 -50%）は重なってもそのまま割合で弱体化する。
 * ・乗算弱体化（mult: 例 -0.9）は、1枚だけだと強い弱体化（×0.50）になるが、
 *   「同じ対象ステータス」の乗算弱体化が2枚揃うと (-0.9) × (-0.9) ＝ +0.81倍 のように
 *   マイナス同士が掛け合わされて弱体化幅が大幅に軽減される（1.0倍を超えるバフにはならない）。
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

  const mults = {
    physAtk: Number(ally.tempModifiers?.physAtk || 1),
    specAtk: Number(ally.tempModifiers?.specAtk || 1),
    physDef: Number(ally.tempModifiers?.physDef || 1),
    specDef: Number(ally.tempModifiers?.specDef || 1),
    speed: 1.0
  };
  let speedBonus = Number(ally.tempModifiers?.speed || 0);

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

    // 2. マイナス効果の適用
    const m = rc.minus;
    if (!m || !m.stat || typeof m.value !== "number") continue;

    if (m.type === "percent") {
      const ratio = Math.max(0.05, 1 + m.value / 100);
      if (mults[m.stat] !== undefined) {
        mults[m.stat] *= ratio;
      }
    } else if (m.type === "mult") {
      if (multWeakBuckets[m.stat]) {
        multWeakBuckets[m.stat].push(normalizeNegMultCoefficient(m.value));
      }
    }
  }

  // 3. 同種負乗算の「弱体化軽減」判定
  const flippedDetails = []; // 2枚以上重なって弱体化が軽減されているステータス一覧
  const pendingNegDetails = []; // 1枚のみで強い弱体化を受けているステータス一覧

  for (const [statKey, coeffs] of Object.entries(multWeakBuckets)) {
    if (coeffs.length === 0) continue;

    if (coeffs.length === 1) {
      // 1枚のみ：強い弱体化（例：r=0.9 → 0.50倍）
      const r = coeffs[0];
      const singleMult = Number(Math.max(0.2, 1 - r * 0.55).toFixed(2));
      mults[statKey] *= singleMult;

      pendingNegDetails.push({
        stat: statKey,
        label: STAT_LABELS[statKey] || statKey,
        factor: `-${r}`,
        singleMult
      });
    } else {
      // 2枚以上：(-r1) * (-r2) = +(r1 * r2) によりマイナス幅を大幅に軽減（1.0未満を維持）
      const pairMult = coeffs[0] * coeffs[1];
      let mitigatedMult = pairMult;
      if (coeffs.length > 2) {
        // 3枚以上は残りのマイナス幅をさらに半減ずつ軽減（最大0.95倍まで）
        const remainingPenalty = (1 - pairMult) * Math.pow(0.5, coeffs.length - 2);
        mitigatedMult = 1 - remainingPenalty;
      }
      mitigatedMult = Number(Math.min(0.95, Math.max(0.5, mitigatedMult)).toFixed(2));
      mults[statKey] *= mitigatedMult;

      flippedDetails.push({
        stat: statKey,
        label: STAT_LABELS[statKey] || statKey,
        mult: mitigatedMult,
        count: coeffs.length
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

export function calculateSkillDamage(attackerEffStats, skill, targetDefStats, elemMult = 1.0) {
  const isPhys = skill.category === "physical";
  const atkVal = isPhys ? attackerEffStats.physAtk : attackerEffStats.specAtk;
  const defVal = isPhys ? targetDefStats.physDef : targetDefStats.specDef;
  const power = Number(skill.power || 1.2);

  const raw = (atkVal * power - defVal * 0.42) * elemMult;
  return Math.max(5, Math.round(raw));
}

export function calculateHealAmount(healerEffStats, skill) {
  const power = Number(skill.power || 1.1);
  return Math.max(12, Math.round(healerEffStats.specAtk * power));
}
