// ==========================================
// battle.js : 戦闘エンジン（同種負乗算・ロール特性・行動順・詳細ダメージ実況）
// ==========================================

import {
  ELEMENT_LABELS,
  STAT_LABELS,
  MULTIPLY_STAT_LABELS,
  resolveCard,
  formatPlusText,
  formatMinusText
} from "./card.js";

import {
  getRoleMaster,
  getSkillMaster,
  getAllyMaster,
  getEnemyMaster
} from "./character.js";

import { resolveWeapon } from "./weapon.js";

// 属性相性（有利1.5倍 / 不利0.75倍）
const ELEMENT_ADVANTAGE = {
  fire: "wind",
  wind: "water",
  water: "fire",
  light: "dark",
  dark: "light"
};

function getElementMultiplier(atkElem, defElem) {
  if (!atkElem || atkElem === "none" || !defElem || defElem === "none") return 1.0;
  if (ELEMENT_ADVANTAGE[atkElem] === defElem) return 1.5;
  if (ELEMENT_ADVANTAGE[defElem] === atkElem) return 0.75;
  return 1.0;
}

// ==========================================
// 同種の負乗算（同じ弱体化種別同士でのみ掛け合わせ・符号反転）
// ==========================================
export function calculateTypedSignState(multiplyEntries) {
  const groups = {
    physAtk: { stat: "physAtk", label: "物攻", values: [] },
    specAtk: { stat: "specAtk", label: "特攻", values: [] },
    finalDamage: { stat: "finalDamage", label: "最終攻撃", values: [] },
    speed: { stat: "speed", label: "速度", values: [] }
  };

  for (const entry of multiplyEntries) {
    const key = groups[entry.stat] ? entry.stat : "finalDamage";
    groups[key].values.push(entry.value);
  }

  const byStat = {};
  const activeGroups = [];
  let hasAnyMultiply = false;
  let hasAnyFlipped = false;
  let hasAnyDanger = false;

  for (const [statKey, grp] of Object.entries(groups)) {
    const count = grp.values.length;
    if (count === 0) {
      byStat[statKey] = {
        stat: statKey,
        label: grp.label,
        count: 0,
        multiplier: 1,
        isFlippedPositive: false,
        isNegativeDanger: false
      };
      continue;
    }

    hasAnyMultiply = true;
    const rawProduct = grp.values.reduce((acc, v) => acc * v, 1);
    const rounded = Math.round(rawProduct * 100) / 100;
    const isFlippedPositive = count % 2 === 0;
    const isNegativeDanger = !isFlippedPositive;

    if (isFlippedPositive) hasAnyFlipped = true;
    if (isNegativeDanger) hasAnyDanger = true;

    const info = {
      stat: statKey,
      label: grp.label,
      count,
      multiplier: rounded,
      isFlippedPositive,
      isNegativeDanger
    };
    byStat[statKey] = info;
    activeGroups.push(info);
  }

  return {
    byStat,
    activeGroups,
    hasAnyMultiply,
    hasAnyFlipped,
    hasAnyDanger
  };
}

// ==========================================
// プロファイル＆バフ・デバフ集計
// ==========================================
function evaluateUnitCardSetup(allyMaster, weaponMaster, cardEntries) {
  const roleMaster = getRoleMaster(allyMaster.role);
  const stats = {
    hp: Math.round(allyMaster.baseStats.hp * (roleMaster.statMults.hp || 1)),
    physAtk: Math.round(allyMaster.baseStats.physAtk * (roleMaster.statMults.physAtk || 1)),
    physDef: Math.round(allyMaster.baseStats.physDef * (roleMaster.statMults.physDef || 1)),
    specAtk: Math.round(allyMaster.baseStats.specAtk * (roleMaster.statMults.specAtk || 1)),
    specDef: Math.round(allyMaster.baseStats.specDef * (roleMaster.statMults.specDef || 1)),
    speed: Math.round(allyMaster.baseStats.speed * (roleMaster.statMults.speed || 1))
  };

  const buffs = [];
  const debuffs = [];

  // ロールパッシブ表示
  buffs.push({
    source: `役割:${roleMaster.label}`,
    text: roleMaster.description
  });

  // 武器基礎ステータス加算
  if (weaponMaster && weaponMaster.stats) {
    for (const [k, v] of Object.entries(weaponMaster.stats)) {
      if (stats[k] !== undefined && v !== 0) {
        stats[k] += v;
      }
    }
  }

  // 属性一致シナジー計算
  const weaponMatched =
    weaponMaster &&
    allyMaster.element !== "none" &&
    weaponMaster.element === allyMaster.element;

  let matchedCardCount = 0;
  for (const { card } of cardEntries) {
    if (allyMaster.element !== "none" && card.element === allyMaster.element) {
      matchedCardCount += 1;
    }
  }

  const isTripleResonance = weaponMatched && matchedCardCount >= 2;
  let synergyMultiplier = 1.0;
  if (weaponMatched) synergyMultiplier += 0.1;
  synergyMultiplier += matchedCardCount * 0.08;
  if (isTripleResonance) synergyMultiplier += 0.12;
  synergyMultiplier = Math.round(synergyMultiplier * 100) / 100;

  if (synergyMultiplier > 1.0) {
    buffs.push({
      source: "属性一致",
      text: `属性共鳴 火力×${synergyMultiplier}${isTripleResonance ? " (★三重共鳴)" : ""}`
    });
  }

  const statMultAccum = {
    hp: 1,
    physAtk: 1,
    physDef: 1,
    specAtk: 1,
    specDef: 1,
    speed: 1
  };
  const statFlatAccum = {
    hp: 0,
    physAtk: 0,
    physDef: 0,
    specAtk: 0,
    specDef: 0,
    speed: 0
  };
  const percentPenaltyAccum = {
    physAtk: 0,
    physDef: 0,
    specAtk: 0,
    specDef: 0,
    speed: 0
  };

  let damageBonusMult = roleMaster.damageBonus || 1.0;
  let healTurnRatio = 0;
  let lifestealRatio = 0;
  let hpRecoilRatio = 0;
  const multiplyEntries = [];

  for (const { card, sourceLabel } of cardEntries) {
    const isMatch =
      allyMaster.element !== "none" && card.element === allyMaster.element;
    const matchScale = isMatch ? 1.25 : 1.0;

    // プラス効果
    const p = card.plus;
    if (p) {
      if (p.type === "statMult" && statMultAccum[p.stat] !== undefined) {
        const eff = 1 + (p.value - 1) * matchScale;
        statMultAccum[p.stat] *= eff;
        buffs.push({
          source: sourceLabel,
          text: `${card.name}: ${STAT_LABELS[p.stat]} ×${Math.round(eff * 100) / 100}`
        });
      } else if (p.type === "statFlat" && statFlatAccum[p.stat] !== undefined) {
        const eff = Math.round(p.value * matchScale);
        statFlatAccum[p.stat] += eff;
        buffs.push({
          source: sourceLabel,
          text: `${card.name}: ${STAT_LABELS[p.stat]} +${eff}`
        });
      } else if (p.type === "damageBonus") {
        const eff = 1 + (p.value - 1) * matchScale;
        damageBonusMult *= eff;
        buffs.push({
          source: sourceLabel,
          text: `${card.name}: 与ダメ ×${Math.round(eff * 100) / 100}`
        });
      } else if (p.type === "healTurn") {
        const eff = p.value * matchScale;
        healTurnRatio += eff;
        buffs.push({
          source: sourceLabel,
          text: `${card.name}: 毎ターン回復 ${Math.round(eff * 100)}%`
        });
      } else if (p.type === "lifesteal") {
        const eff = p.value * matchScale;
        lifestealRatio += eff;
        buffs.push({
          source: sourceLabel,
          text: `${card.name}: HP吸収 ${Math.round(eff * 100)}%`
        });
      }
    }

    // マイナス効果
    const m = card.minus;
    if (m) {
      if (m.type === "percent") {
        if (m.stat === "hp") {
          hpRecoilRatio += Math.abs(m.value) / 100;
          debuffs.push({
            source: sourceLabel,
            text: `${card.name}: 現在HP -${Math.abs(m.value)}%代償`
          });
        } else if (percentPenaltyAccum[m.stat] !== undefined) {
          percentPenaltyAccum[m.stat] += m.value; // 負の値
          debuffs.push({
            source: sourceLabel,
            text: `${card.name}: ${STAT_LABELS[m.stat]} ${m.value}%`
          });
        }
      } else if (m.type === "multiply") {
        const statKey = m.stat || "finalDamage";
        multiplyEntries.push({
          stat: statKey,
          value: m.value,
          cardName: card.name,
          sourceLabel
        });
        const kindLabel = MULTIPLY_STAT_LABELS[statKey] || "最終攻撃";
        debuffs.push({
          source: sourceLabel,
          text: `${card.name}: [${kindLabel}負乗算] ×(${m.value})`,
          isMultiply: true
        });
      }
    }
  }

  // 基礎ステータス＋バフ・割合デバフ適用
  for (const key of Object.keys(stats)) {
    const pen = percentPenaltyAccum[key] || 0;
    const penFactor = Math.max(0.2, 1 + pen / 100);
    stats[key] = Math.max(
      1,
      Math.round((stats[key] * statMultAccum[key] + statFlatAccum[key]) * penFactor)
    );
  }

  // 種別ごとの負乗算計算
  const typedSign = calculateTypedSignState(multiplyEntries);

  // 速度負乗算の反映（反転プラスなら高速化、負のままなら最低速度1）
  const speedSign = typedSign.byStat.speed;
  if (speedSign.count > 0) {
    if (speedSign.isFlippedPositive) {
      stats.speed = Math.round(stats.speed * speedSign.multiplier);
    } else {
      stats.speed = 1;
    }
  }

  // 物攻・特攻負乗算の反映（反転プラスなら倍率上昇、負のままなら負の攻撃力）
  const physAtkSign = typedSign.byStat.physAtk;
  if (physAtkSign.count > 0) {
    stats.physAtk = Math.round(stats.physAtk * physAtkSign.multiplier);
  }

  const specAtkSign = typedSign.byStat.specAtk;
  if (specAtkSign.count > 0) {
    stats.specAtk = Math.round(stats.specAtk * specAtkSign.multiplier);
  }

  // 最終攻撃負乗算の反映
  const finalDmgSign = typedSign.byStat.finalDamage;
  let finalDamageMult = Math.round(damageBonusMult * 100) / 100;
  if (finalDmgSign.count > 0) {
    finalDamageMult =
      Math.round(finalDamageMult * finalDmgSign.multiplier * 100) / 100;
  }

  return {
    stats,
    roleMaster,
    synergy: {
      weaponMatched,
      matchedCardCount,
      isTripleResonance,
      synergyMultiplier
    },
    typedSign,
    damageBonusMult: finalDamageMult,
    healBonusMult: roleMaster.healBonus || 1.0,
    damageTakenMult: roleMaster.damageTakenMult || 1.0,
    healTurnRatio,
    lifestealRatio,
    hpRecoilRatio,
    buffs,
    debuffs
  };
}

/**
 * 拠点画面用のプロフィール計算
 */
export function calculateAllyProfile(allyState, ownedWeapons, ownedCards) {
  const allyMaster = getAllyMaster(allyState.allyId);
  const weaponInst =
    ownedWeapons.find(w => w.uid === allyState.equippedWeaponUid) || null;
  const weaponMaster = resolveWeapon(weaponInst);

  const cardEntries = [];
  if (weaponInst) {
    for (const uid of weaponInst.insertedCardUids || []) {
      const c = resolveCard(ownedCards.find(item => item.uid === uid));
      if (c) cardEntries.push({ card: c, sourceLabel: "武器枠" });
    }
  }
  for (const uid of allyState.equippedCardUids || []) {
    const c = resolveCard(ownedCards.find(item => item.uid === uid));
    if (c) cardEntries.push({ card: c, sourceLabel: "キャラ枠" });
  }

  return evaluateUnitCardSetup(allyMaster, weaponMaster, cardEntries);
}

/**
 * バトル中のターンリアルタイムプロフィール計算（装備カード＋このターン消費予定の手札カード）
 */
export function computeBattleTurnProfile(battleAlly, tempCards = []) {
  const allyMaster = getAllyMaster(battleAlly.allyId);
  const cardEntries = [];

  for (const c of battleAlly.equippedCardMasters || []) {
    cardEntries.push({ card: c, sourceLabel: "装備" });
  }
  for (const inst of tempCards || []) {
    const c = resolveCard(inst);
    if (c) cardEntries.push({ card: c, sourceLabel: "消費札" });
  }

  const prof = evaluateUnitCardSetup(
    allyMaster,
    battleAlly.weaponMaster,
    cardEntries
  );

  // 戦闘中のスキルバフ（tempModifiers）を反映
  if (battleAlly.tempModifiers) {
    prof.stats.physAtk = Math.round(
      prof.stats.physAtk * (battleAlly.tempModifiers.physAtk || 1)
    );
    prof.stats.specAtk = Math.round(
      prof.stats.specAtk * (battleAlly.tempModifiers.specAtk || 1)
    );
    prof.stats.physDef = Math.round(
      prof.stats.physDef * (battleAlly.tempModifiers.physDef || 1)
    );
    prof.stats.specDef = Math.round(
      prof.stats.specDef * (battleAlly.tempModifiers.specDef || 1)
    );
    prof.stats.speed = Math.max(
      1,
      prof.stats.speed + (battleAlly.tempModifiers.speed || 0)
    );
  }

  const hpRecoilCost =
    prof.hpRecoilRatio > 0
      ? Math.min(
          Math.max(0, battleAlly.currentHp - 1),
          Math.round(battleAlly.currentHp * prof.hpRecoilRatio)
        )
      : 0;

  return {
    ...prof,
    hpRecoilCost
  };
}

/**
 * 行動順（速度順）のリアルタイム予測リストを返す
 */
export function getPredictedTurnOrder(battleState, plannedActions, ownedCards) {
  if (!battleState) return [];
  const entries = [];

  for (const ally of battleState.allies) {
    if (ally.currentHp <= 0) continue;
    const plan = plannedActions?.[ally.allyId];
    const tempCards = (plan?.tempCardUids || [])
      .map(uid => ownedCards.find(c => c.uid === uid))
      .filter(Boolean);
    const prof = computeBattleTurnProfile(ally, tempCards);
    const skill = getSkillMaster(plan?.skillId);

    entries.push({
      uid: ally.allyId,
      side: "ally",
      name: ally.name,
      element: ally.element,
      role: ally.role,
      speed: prof.stats.speed,
      skillName: skill ? skill.name : "-"
    });
  }

  for (const enemy of battleState.enemies) {
    if (enemy.currentHp <= 0) continue;
    const spd = Math.max(
      1,
      enemy.stats.speed + (enemy.tempModifiers?.speed || 0)
    );
    entries.push({
      uid: enemy.uid,
      side: "enemy",
      name: enemy.name,
      element: enemy.element,
      role: null,
      speed: spd,
      skillName: "敵行動"
    });
  }

  // 速度降順（同速なら味方優先）
  entries.sort((a, b) => {
    if (b.speed !== a.speed) return b.speed - a.speed;
    return a.side === "ally" ? -1 : 1;
  });

  return entries;
}

// ==========================================
// バトル状態初期化（1ターンに1キャラあたり3枚まで消費可能）
// ==========================================
export function initBattleState({
  stageName,
  waveNumber,
  totalWaves,
  isEndless,
  consumeCardLimitPerAlly = 3,
  partyStates,
  ownedWeapons,
  ownedCards,
  enemyIds,
  enemyScale = 1.0
}) {
  const allies = partyStates
    .map(st => {
      const master = getAllyMaster(st.allyId);
      if (!master) return null;

      const weaponInst =
        ownedWeapons.find(w => w.uid === st.equippedWeaponUid) || null;
      const weaponMaster = resolveWeapon(weaponInst);

      const equippedCardMasters = [];
      if (weaponInst) {
        for (const uid of weaponInst.insertedCardUids || []) {
          const c = resolveCard(ownedCards.find(item => item.uid === uid));
          if (c) equippedCardMasters.push(c);
        }
      }
      for (const uid of st.equippedCardUids || []) {
        const c = resolveCard(ownedCards.find(item => item.uid === uid));
        if (c) equippedCardMasters.push(c);
      }

      const baseProfile = evaluateUnitCardSetup(
        master,
        weaponMaster,
        equippedCardMasters.map(c => ({ card: c, sourceLabel: "装備" }))
      );

      return {
        allyId: master.id,
        name: master.name,
        element: master.element,
        role: master.role || "attacker",
        maxHp: baseProfile.stats.hp,
        currentHp: baseProfile.stats.hp,
        weaponMaster,
        equippedCardMasters,
        selectedSkills: [...st.selectedSkills],
        tempModifiers: {
          physAtk: 1,
          specAtk: 1,
          physDef: 1,
          specDef: 1,
          speed: 0
        },
        latestHitInfo: null
      };
    })
    .filter(Boolean);
    for (const uid of st.equippedCardUids || []) {
      const c = resolveCard(ownedCards.find(item => item.uid === uid));
      if (c) equippedCardMasters.push(c);
    }

    const baseProfile = evaluateUnitCardSetup(
      master,
      weaponMaster,
      equippedCardMasters.map(c => ({ card: c, sourceLabel: "装備" }))
    );

    return {
      allyId: master.id,
      name: master.name,
      element: master.element,
      role: master.role || "attacker",
      maxHp: baseProfile.stats.hp,
      currentHp: baseProfile.stats.hp,
      weaponMaster,
      equippedCardMasters,
      selectedSkills: [...st.selectedSkills],
      tempModifiers: {
        physAtk: 1,
        specAtk: 1,
        physDef: 1,
        specDef: 1,
        speed: 0
      },
      latestHitInfo: null
    };
  });

  const enemies = enemyIds
    .map((eId, idx) => {
      const m = getEnemyMaster(eId);
      if (!m) return null;
      const scale = enemyScale;
      const maxHp = Math.round(m.baseStats.hp * scale);
      return {
        uid: `enm_${idx}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        enemyId: m.id,
        name: m.name,
        element: m.element,
        goldReward: Math.round(m.goldReward * scale),
        maxHp,
        currentHp: maxHp,
        stats: {
          physAtk: Math.round(m.baseStats.physAtk * scale),
          physDef: Math.round(m.baseStats.physDef * scale),
          specAtk: Math.round(m.baseStats.specAtk * scale),
          specDef: Math.round(m.baseStats.specDef * scale),
          speed: Math.round(m.baseStats.speed * (1 + (scale - 1) * 0.4))
        },
        skills: [...m.skills],
        tempModifiers: {
          physAtk: 1,
          specAtk: 1,
          physDef: 1,
          specDef: 1,
          speed: 0
        },
        latestHitInfo: null
      };
    })
    .filter(Boolean);

  const initialLog = {
    type: "info",
    text: `【${stageName} - WAVE ${waveNumber}】戦闘開始！各キャラ1ターンにつき最大${consumeCardLimitPerAlly}枚まで手札カードを消費できます。`
  };

  return {
    stageName,
    waveNumber,
    totalWaves,
    isEndless,
    turn: 1,
    maxTurns: isEndless ? 8 : 6,
    consumeCardLimitPerAlly,
    status: "ongoing", // "ongoing" | "victory" | "defeat" | "timeout"
    allies,
    enemies,
    logs: [initialLog],
    lastTurnLogs: [initialLog],
    lastTurnActions: []
  };
}

// ==========================================
// 敵単体攻撃のターゲット選定（補助役は前衛生存中は狙われない！）
// ==========================================
function pickEnemySingleTarget(livingAllies) {
  if (livingAllies.length === 0) return null;

  // 前衛（補助役以外＝攻撃役・防御役）が生存しているか確認
  const frontlineAllies = livingAllies.filter(
    a => !getRoleMaster(a.role).isBacklineProtected
  );

  const candidatePool =
    frontlineAllies.length > 0 ? frontlineAllies : livingAllies;

  // ロールごとの狙われやすさ（防御役は2.2倍、攻撃役は1.2倍）で重み付き抽選
  const totalWeight = candidatePool.reduce(
    (sum, a) => sum + Math.max(0.1, getRoleMaster(a.role).aggroWeight || 1),
    0
  );
  let roll = Math.random() * totalWeight;
  for (const ally of candidatePool) {
    roll -= Math.max(0.1, getRoleMaster(ally.role).aggroWeight || 1);
    if (roll <= 0) return ally;
  }
  return candidatePool[0];
}

// ==========================================
// 1ターン実行処理（速度順行動＆詳細ダメージ実況生成）
// ==========================================
export function executeBattleTurn(bs, resolvedPlans) {
  if (!bs || bs.status !== "ongoing") return;

  const turnLogs = [];
  const turnActions = [];
  let actionOrder = 1;

  // ユニットごとの直前ヒット表示をリセット
  for (const a of bs.allies) a.latestHitInfo = null;
  for (const e of bs.enemies) e.latestHitInfo = null;

  const pushLog = (type, text) => {
    const entry = { type, text };
    bs.logs.push(entry);
    turnLogs.push(entry);
  };

  pushLog("info", `━━━ TURN ${bs.turn} 開始 ━━━`);

  // 各味方のこのターンのプロフィール確定＆HP代償適用
  const allyTurnProfiles = new Map();
  for (const ally of bs.allies) {
    if (ally.currentHp <= 0) continue;
    const plan = resolvedPlans[ally.allyId] || { tempCardObjs: [] };
    const prof = computeBattleTurnProfile(ally, plan.tempCardObjs || []);
    allyTurnProfiles.set(ally.allyId, prof);

    if (prof.hpRecoilCost > 0) {
      ally.currentHp = Math.max(1, ally.currentHp - prof.hpRecoilCost);
      pushLog(
        "damage",
        `[代償] ${ally.name} はカード消費の反動で ${prof.hpRecoilCost} ダメージを受けた（残HP:${ally.currentHp}）`
      );
    }

    // 反転成功した負乗算があればログでお知らせ
    for (const grp of prof.typedSign.activeGroups) {
      if (grp.isFlippedPositive) {
        pushLog(
          "flip",
          `★【同種負乗算・符号反転】${ally.name} の「${grp.label}負乗算」(${grp.count}枚)が掛け合わさり +${grp.multiplier}倍 に反転！`
        );
      } else {
        pushLog(
          "info",
          `⚠【負乗算警戒】${ally.name} の「${grp.label}負乗算」は${grp.count}枚（奇数）のため ${grp.multiplier}倍 のまま発動！`
        );
      }
    }
  }

  // 行動キュー構築（速度順）
  const combatants = [];
  for (const ally of bs.allies) {
    if (ally.currentHp <= 0) continue;
    const prof = allyTurnProfiles.get(ally.allyId);
    combatants.push({
      side: "ally",
      unit: ally,
      speed: prof.stats.speed
    });
  }
  for (const enemy of bs.enemies) {
    if (enemy.currentHp <= 0) continue;
    combatants.push({
      side: "enemy",
      unit: enemy,
      speed: Math.max(1, enemy.stats.speed + (enemy.tempModifiers.speed || 0))
    });
  }

  combatants.sort((a, b) => {
    if (b.speed !== a.speed) return b.speed - a.speed;
    return a.side === "ally" ? -1 : 1;
  });

  // 速度順に1体ずつ行動
  for (const actor of combatants) {
    if (bs.enemies.every(e => e.currentHp <= 0)) break;
    if (bs.allies.every(a => a.currentHp <= 0)) break;

    if (actor.side === "ally") {
      const ally = actor.unit;
      if (ally.currentHp <= 0) continue;

      const plan = resolvedPlans[ally.allyId] || {};
      const skill =
        getSkillMaster(plan.skillId) || getSkillMaster(ally.selectedSkills[0]);
      const prof = allyTurnProfiles.get(ally.allyId);
      if (!skill || !prof) continue;

      if (skill.type === "heal") {
        const livingAllies = bs.allies.filter(a => a.currentHp > 0);
        const targets =
          skill.target === "all_allies"
            ? livingAllies
            : [
                livingAllies.reduce((lowest, cur) =>
                  cur.currentHp / cur.maxHp < lowest.currentHp / lowest.maxHp
                    ? cur
                    : lowest
                )
              ];

        const baseHeal =
          Math.max(40, Math.abs(prof.stats.specAtk)) *
          (skill.healRatio || 0.3) *
          prof.healBonusMult;

        for (const t of targets) {
          const healAmt = Math.max(12, Math.round(baseHeal));
          const beforeHp = t.currentHp;
          t.currentHp = Math.min(t.maxHp, t.currentHp + healAmt);
          const actualHeal = t.currentHp - beforeHp;
          t.latestHitInfo = { kind: "heal", text: `+${actualHeal} HP回復` };

          const roleNote =
            prof.healBonusMult > 1 ? `補助ロール×${prof.healBonusMult}` : "";
          pushLog(
            "heal",
            `[${actionOrder}番目] ${ally.name} ▶《${skill.name}》▶ ${t.name} のHPを 【${actualHeal}】 回復！（HP:${t.currentHp}/${t.maxHp}）`
          );
          turnActions.push({
            order: actionOrder,
            actorSide: "ally",
            actorName: ally.name,
            skillName: skill.name,
            targetName: t.name,
            actionKind: "heal",
            damageCategory: "HP回復",
            amount: actualHeal,
            note: roleNote
          });
        }
        actionOrder += 1;
      } else if (skill.type === "buff") {
        const livingAllies = bs.allies.filter(a => a.currentHp > 0);
        const roleBoost = prof.healBonusMult > 1 ? 1.1 : 1.0;

        for (const t of livingAllies) {
          if (skill.buffStat === "attack") {
            const mult = Math.round((skill.buffMult || 1.2) * roleBoost * 100) / 100;
            t.tempModifiers.physAtk = Math.round(t.tempModifiers.physAtk * mult * 100) / 100;
            t.tempModifiers.specAtk = Math.round(t.tempModifiers.specAtk * mult * 100) / 100;
          } else if (skill.buffStat === "defense") {
            const mult = Math.round((skill.buffMult || 1.25) * roleBoost * 100) / 100;
            t.tempModifiers.physDef = Math.round(t.tempModifiers.physDef * mult * 100) / 100;
            t.tempModifiers.specDef = Math.round(t.tempModifiers.specDef * mult * 100) / 100;
          } else if (skill.buffStat === "speed") {
            const addSpd = Math.round((skill.buffFlat || 25) * roleBoost);
            t.tempModifiers.speed += addSpd;
          }
        }

        const buffLabel =
          skill.buffStat === "attack"
            ? "味方全体の物攻・特攻UP"
            : skill.buffStat === "defense"
            ? "味方全体の物防・特防UP"
            : "味方全体の速度UP";

        pushLog(
          "heal",
          `[${actionOrder}番目] ${ally.name} ▶《${skill.name}》▶ ${buffLabel}！`
        );
        turnActions.push({
          order: actionOrder,
          actorSide: "ally",
          actorName: ally.name,
          skillName: skill.name,
          targetName: "味方全体",
          actionKind: "buff",
          damageCategory: buffLabel,
          amount: 0,
          note: prof.healBonusMult > 1 ? "補助ロール効果強化" : ""
        });
        actionOrder += 1;
      } else {
        // 攻撃スキル
        const livingEnemies = bs.enemies.filter(e => e.currentHp > 0);
        if (livingEnemies.length === 0) break;

        let targets = [];
        if (skill.target === "all_enemies") {
          targets = livingEnemies;
        } else {
          const chosen =
            livingEnemies.find(e => e.uid === plan.targetEnemyUid) ||
            livingEnemies[0];
          targets = [chosen];
        }

        const isPhys = skill.damageType === "phys";
        const typeLabel = isPhys ? "物理" : "特殊";
        const elemLabel = ELEMENT_LABELS[skill.element] || "無";
        const damageCategory = `${typeLabel}・${elemLabel}属性`;

        const atkVal = isPhys ? prof.stats.physAtk : prof.stats.specAtk;

        // 異なる種類の負乗算が未反転で残っている場合、別種同士の掛け算で勝手にプラス反転しないよう保護
        const hasUnflippedNegative = prof.typedSign.hasAnyDanger;

        for (const enemy of targets) {
          if (enemy.currentHp <= 0) continue;

          const defVal = Math.max(
            12,
            isPhys
              ? enemy.stats.physDef * enemy.tempModifiers.physDef
              : enemy.stats.specDef * enemy.tempModifiers.specDef
          );

          const elemMult = getElementMultiplier(skill.element, enemy.element);
          const baseMag = (Math.abs(atkVal) * 1.45 * (100 / (100 + defVal * 0.65))) *
            (skill.power || 1.0) *
            prof.synergy.synergyMultiplier *
            elemMult *
            Math.abs(prof.damageBonusMult);

          const rawSignedMag =
            Math.sign(atkVal || 1) * Math.sign(prof.damageBonusMult || 1) * baseMag;

          const finalSignedDamage = hasUnflippedNegative
            ? -Math.max(1, Math.round(Math.abs(rawSignedMag)))
            : Math.round(rawSignedMag);

          const notes = [];
          if (elemMult > 1) notes.push("弱点×1.5");
          if (elemMult < 1) notes.push("耐性×0.75");
          if (prof.typedSign.hasAnyFlipped && !hasUnflippedNegative) {
            notes.push("負乗算反転成功!");
          }

          if (finalSignedDamage < 0) {
            // 負乗算が奇数枚（未反転）のため敵を回復させてしまう！
            const healEnemy = Math.abs(finalSignedDamage);
            enemy.currentHp = Math.min(enemy.maxHp, enemy.currentHp + healEnemy);
            enemy.latestHitInfo = {
              kind: "enemyHeal",
              text: `+${healEnemy} 敵回復(負乗算)`
            };

            pushLog(
              "damage",
              `[${actionOrder}番目] ${ally.name} ▶《${skill.name}》▶ ${enemy.name} に【負乗算ミス】で ${healEnemy} HP回復させてしまった！（残HP:${enemy.currentHp}/${enemy.maxHp}）`
            );
            turnActions.push({
              order: actionOrder,
              actorSide: "ally",
              actorName: ally.name,
              skillName: skill.name,
              targetName: enemy.name,
              actionKind: "enemyHeal",
              damageCategory,
              amount: healEnemy,
              note: "負乗算未反転（同種ペア不足）"
            });
          } else {
            const dmg = Math.max(1, finalSignedDamage);
            enemy.currentHp = Math.max(0, enemy.currentHp - dmg);
            enemy.latestHitInfo = {
              kind: "damage",
              text: `-${dmg} (${damageCategory})`
            };

            const defeatStr = enemy.currentHp <= 0 ? "【撃破！】" : `(残HP:${enemy.currentHp}/${enemy.maxHp})`;
            pushLog(
              "damage",
              `[${actionOrder}番目] ${ally.name} ▶《${skill.name}》▶ ${enemy.name} に【${damageCategory}】で ${dmg} ダメージ！${defeatStr}`
            );
            turnActions.push({
              order: actionOrder,
              actorSide: "ally",
              actorName: ally.name,
              skillName: skill.name,
              targetName: enemy.name,
              actionKind: "damage",
              damageCategory,
              amount: dmg,
              note: notes.join(" / ")
            });

            // HP吸収効果
            if (prof.lifestealRatio > 0 && dmg > 0) {
              const drain = Math.max(1, Math.round(dmg * prof.lifestealRatio));
              ally.currentHp = Math.min(ally.maxHp, ally.currentHp + drain);
              pushLog(
                "heal",
                `  └ [HP吸収] ${ally.name} のHPが ${drain} 回復（残HP:${ally.currentHp}/${ally.maxHp}）`
              );
            }
          }
        }
        actionOrder += 1;
      }
    } else {
      // 敵の行動
      const enemy = actor.unit;
      if (enemy.currentHp <= 0) continue;

      const livingAllies = bs.allies.filter(a => a.currentHp > 0);
      if (livingAllies.length === 0) break;

      const skillId =
        enemy.skills[Math.floor(Math.random() * enemy.skills.length)];
      const skill = getSkillMaster(skillId) || {
        name: "猛攻",
        element: enemy.element,
        damageType: "phys",
        target: "enemy",
        power: 1.0
      };

      const isPhys = skill.damageType === "phys";
      const typeLabel = isPhys ? "物理" : "特殊";
      const elemLabel = ELEMENT_LABELS[skill.element] || "無";
      const damageCategory = `${typeLabel}・${elemLabel}属性`;

      let targets = [];
      if (skill.target === "all_enemies") {
        targets = livingAllies;
      } else {
        const picked = pickEnemySingleTarget(livingAllies);
        if (picked) targets = [picked];
      }

      const atkVal = isPhys
        ? enemy.stats.physAtk * enemy.tempModifiers.physAtk
        : enemy.stats.specAtk * enemy.tempModifiers.specAtk;

      for (const ally of targets) {
        if (ally.currentHp <= 0) continue;
        const prof = allyTurnProfiles.get(ally.allyId);
        const defVal = Math.max(
          10,
          isPhys ? prof.stats.physDef : prof.stats.specDef
        );
        const elemMult = getElementMultiplier(skill.element, ally.element);
        const rawDmg =
          atkVal *
          1.25 *
          (100 / (100 + defVal * 0.7)) *
          (skill.power || 1.0) *
          elemMult *
          prof.damageTakenMult;

        const dmg = Math.max(1, Math.round(rawDmg));
        ally.currentHp = Math.max(0, ally.currentHp - dmg);
        ally.latestHitInfo = {
          kind: "damage",
          text: `-${dmg} (${damageCategory})`
        };

        const roleGuardNote =
          prof.damageTakenMult < 1 ? "防御ロール軽減" : "";
        const downStr =
          ally.currentHp <= 0
            ? "【戦闘不能！】"
            : `(残HP:${ally.currentHp}/${ally.maxHp})`;

        pushLog(
          "damage",
          `[${actionOrder}番目] ${enemy.name} ▶《${skill.name}》▶ ${ally.name} に【${damageCategory}】で ${dmg} ダメージ！${downStr}`
        );
        turnActions.push({
          order: actionOrder,
          actorSide: "enemy",
          actorName: enemy.name,
          skillName: skill.name,
          targetName: ally.name,
          actionKind: "damage",
          damageCategory,
          amount: dmg,
          note: roleGuardNote
        });
      }
      actionOrder += 1;
    }
  }

  // ターン終了時の自動回復処理
  for (const ally of bs.allies) {
    if (ally.currentHp <= 0) continue;
    const prof = allyTurnProfiles.get(ally.allyId);
    if (prof && prof.healTurnRatio > 0) {
      const regen = Math.max(
        1,
        Math.round(ally.maxHp * prof.healTurnRatio * prof.healBonusMult)
      );
      ally.currentHp = Math.min(ally.maxHp, ally.currentHp + regen);
      pushLog(
        "heal",
        `[ターン終了再生] ${ally.name} のHPが ${regen} 回復（残HP:${ally.currentHp}/${ally.maxHp}）`
      );
    }
  }

  // 勝敗・ターン経過判定
  if (bs.enemies.every(e => e.currentHp <= 0)) {
    bs.status = "victory";
    pushLog("heal", `★ WAVE ${bs.waveNumber} 勝利！敵をすべて撃破しました！`);
  } else if (bs.allies.every(a => a.currentHp <= 0)) {
    bs.status = "defeat";
    pushLog("damage", `✖ パーティーが全滅しました……`);
  } else if (bs.turn >= bs.maxTurns) {
    bs.status = "timeout";
    pushLog("damage", `⌛ 制限ターン（${bs.maxTurns}ターン）に到達しました……`);
  } else {
    bs.turn += 1;
  }

  bs.lastTurnLogs = turnLogs;
  bs.lastTurnActions = turnActions;
}

export function evaluateStageRank(totalTurnsUsed, criteria) {
  if (!criteria) return "B";
  if (totalTurnsUsed <= criteria.S) return "S";
  if (totalTurnsUsed <= criteria.A) return "A";
  if (totalTurnsUsed <= criteria.B) return "B";
  return "C";
}
