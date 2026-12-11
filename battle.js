// ==========================================
// battle.js : バトル計算・行動順予測・4部位装備＆挿入カード反映・負乗算判定
// ==========================================

import {
  resolveCard,
  MULTIPLY_STAT_LABELS
} from "./card.js";

import {
  getSkillMaster,
  getRoleMaster
} from "./character.js";

import {
  resolveEquipment
} from "./weapon.js";

import {
  appState,
  EQUIP_SLOT_KEYS
} from "./state.js";

/**
 * 属性相性倍率を計算
 */
export function getElementAffinityMultiplier(attackerElem, defenderElem) {
  if (!attackerElem || !defenderElem || attackerElem === "none" || defenderElem === "none") {
    return 1.0;
  }
  if (attackerElem === "fire" && defenderElem === "wind") return 1.5;
  if (attackerElem === "wind" && defenderElem === "water") return 1.5;
  if (attackerElem === "water" && defenderElem === "fire") return 1.5;

  if (attackerElem === "wind" && defenderElem === "fire") return 0.75;
  if (attackerElem === "water" && defenderElem === "wind") return 0.75;
  if (attackerElem === "fire" && defenderElem === "water") return 0.75;

  if (
    (attackerElem === "light" && defenderElem === "dark") ||
    (attackerElem === "dark" && defenderElem === "light")
  ) {
    return 1.5;
  }
  return 1.0;
}

/**
 * 味方ユニットの現在の「4部位装備」と「全有効カード（装備挿入済＋キャラ枠＋消費手札）」を解決
 * ※ 戦闘中に装備へカードを挿入した場合も即座に反映される
 */
export function resolveAllyActiveGearAndCards(ally, tempCardInsts = []) {
  const { saveData } = appState;
  const resolvedEquipments = [];
  const permanentCardMasters = [];

  if (saveData && saveData.allyLoadouts?.[ally.allyId]) {
    const loadout = saveData.allyLoadouts[ally.allyId];

    // 4部位（武器・ヘルメット・ネックレス・指輪）
    for (const slotKey of EQUIP_SLOT_KEYS) {
      const eqUid = loadout[slotKey];
      if (!eqUid) continue;
      const eqInst = (saveData.ownedEquipments || []).find(e => e.uid === eqUid);
      if (!eqInst) continue;
      const resEq = resolveEquipment(eqInst);
      if (!resEq) continue;
      resolvedEquipments.push(resEq);

      for (const cUid of resEq.socketedCardUids || []) {
        const cInst = (saveData.ownedCards || []).find(c => c.uid === cUid);
        const resC = resolveCard(cInst);
        if (resC) permanentCardMasters.push(resC);
      }
    }

    // キャラクター専用スロットのカード
    for (const cUid of loadout.charCardUids || []) {
      const cInst = (saveData.ownedCards || []).find(c => c.uid === cUid);
      const resC = resolveCard(cInst);
      if (resC) permanentCardMasters.push(resC);
    }
  } else {
    // フォールバック（セーブデータ非参照時）
    if (ally.weaponMaster) {
      resolvedEquipments.push(ally.weaponMaster);
    }
    for (const cm of ally.equippedCardMasters || []) {
      permanentCardMasters.push(cm);
    }
  }

  const tempCardMasters = (tempCardInsts || [])
    .map(inst => resolveCard(inst))
    .filter(Boolean);

  return {
    resolvedEquipments,
    permanentCardMasters,
    tempCardMasters,
    allCardMasters: [...permanentCardMasters, ...tempCardMasters]
  };
}

/**
 * 同種負乗算のグループ集計（「負 × 負 ＝ 正」反転判定）
 */
function evaluateTypedNegativeMultipliers(allCards) {
  const statKeys = ["physAtk", "specAtk", "finalDamage", "speed"];
  const byStat = {};
  const activeGroups = [];

  for (const key of statKeys) {
    byStat[key] = {
      stat: key,
      label: MULTIPLY_STAT_LABELS[key] || key,
      count: 0,
      multiplier: 1.0,
      isFlippedPositive: false,
      isNegativeDanger: false
    };
  }

  for (const card of allCards) {
    if (card.minus?.type === "multiply") {
      const st = card.minus.stat || "finalDamage";
      if (!byStat[st]) {
        byStat[st] = {
          stat: st,
          label: MULTIPLY_STAT_LABELS[st] || st,
          count: 0,
          multiplier: 1.0,
          isFlippedPositive: false,
          isNegativeDanger: false
        };
      }
      byStat[st].count += 1;
      byStat[st].multiplier =
        Math.round(byStat[st].multiplier * card.minus.value * 1000) / 1000;
    }
  }

  for (const grp of Object.values(byStat)) {
    if (grp.count > 0) {
      grp.isFlippedPositive = grp.count % 2 === 0 && grp.multiplier > 0;
      grp.isNegativeDanger = grp.multiplier < 0;
      activeGroups.push(grp);
    }
  }

  return { byStat, activeGroups };
}

/**
 * 味方1人のこのターンの全ステータス・バフ・デバフ・負乗算・属性共鳴を計算
 */
export function computeBattleTurnProfile(ally, tempCardInsts = []) {
  const {
    resolvedEquipments,
    allCardMasters
  } = resolveAllyActiveGearAndCards(ally, tempCardInsts);

  const roleInfo = getRoleMaster(ally.role);
  const buffs = [];
  const debuffs = [];

  // 1. 基礎ステータス ＋ 4部位装備ボーナス
  let physAtk = ally.baseStats.physAtk || 10;
  let specAtk = ally.baseStats.specAtk || 10;
  let physDef = ally.baseStats.physDef || 10;
  let specDef = ally.baseStats.specDef || 10;
  let speed = ally.baseStats.speed || 10;

  for (const eq of resolvedEquipments) {
    if (eq.stats.physAtk) physAtk += eq.stats.physAtk;
    if (eq.stats.specAtk) specAtk += eq.stats.specAtk;
    if (eq.stats.physDef) physDef += eq.stats.physDef;
    if (eq.stats.specDef) specDef += eq.stats.specDef;
    if (eq.stats.speed) speed += eq.stats.speed;
  }

  // ロール補正
  if (ally.role === "attack") {
    physAtk = Math.round(physAtk * 1.15);
    specAtk = Math.round(specAtk * 1.15);
    buffs.push({ source: "攻撃役", text: "物攻・特攻 +15% / 与ダメ +10%" });
  } else if (ally.role === "defense") {
    physDef = Math.round(physDef * 1.2);
    specDef = Math.round(specDef * 1.2);
    buffs.push({ source: "防御役", text: "物防・特防 +20% / 被ダメ -15%" });
  } else if (ally.role === "support") {
    buffs.push({ source: "補助役", text: "回復・支援効果 +30% / 後衛保護" });
  }

  // 2. 属性一致共鳴（4部位装備＋全カード）
  let matchingEquipCount = 0;
  for (const eq of resolvedEquipments) {
    if (ally.element !== "none" && eq.element === ally.element) {
      matchingEquipCount += 1;
    }
  }

  let matchingCardCount = 0;
  for (const card of allCardMasters) {
    if (ally.element !== "none" && card.element === ally.element) {
      matchingCardCount += 1;
    }
  }

  let synergyBonus = matchingEquipCount * 0.08 + matchingCardCount * 0.08;
  const isTripleResonance = matchingEquipCount >= 1 && matchingCardCount >= 2;
  if (isTripleResonance) {
    synergyBonus += 0.12;
  }
  const synergyMultiplier = Math.round((1 + synergyBonus) * 100) / 100;

  if (synergyBonus > 0) {
    buffs.push({
      source: isTripleResonance ? "三重共鳴" : "属性一致",
      text: `全火力 ×${synergyMultiplier}（一致装備${matchingEquipCount}・一致カード${matchingCardCount}）`
    });
  }

  // 3. カードのプラス効果・マイナス効果の適用
  let damageBonusMult = ally.role === "attack" ? 1.1 : 1.0;
  let healTurnRatio = 0;
  let lifestealRatio = 0;
  let hpRecoilCost = 0;

  for (const card of allCardMasters) {
    const isMatch = ally.element !== "none" && card.element === ally.element;
    const matchScale = isMatch ? 1.25 : 1.0;

    // プラス効果
    const p = card.plus;
    if (p.type === "statFlat") {
      const addVal = Math.round(p.value * matchScale);
      if (p.stat === "physAtk") physAtk += addVal;
      if (p.stat === "specAtk") specAtk += addVal;
      if (p.stat === "physDef") physDef += addVal;
      if (p.stat === "specDef") specDef += addVal;
      if (p.stat === "speed") speed += addVal;
      buffs.push({ source: card.name, text: `${p.stat} +${addVal}` });
    } else if (p.type === "statMult") {
      const mult = 1 + (p.value - 1) * matchScale;
      if (p.stat === "physAtk") physAtk = Math.round(physAtk * mult);
      if (p.stat === "specAtk") specAtk = Math.round(specAtk * mult);
      if (p.stat === "physDef") physDef = Math.round(physDef * mult);
      if (p.stat === "specDef") specDef = Math.round(specDef * mult);
      if (p.stat === "speed") speed = Math.round(speed * mult);
      buffs.push({
        source: card.name,
        text: `${p.stat} ×${Math.round(mult * 100) / 100}`
      });
    } else if (p.type === "damageBonus") {
      const mult = 1 + (p.value - 1) * matchScale;
      damageBonusMult *= mult;
      buffs.push({
        source: card.name,
        text: `与ダメージ ×${Math.round(mult * 100) / 100}`
      });
    } else if (p.type === "healTurn") {
      const ratio = p.value * matchScale;
      healTurnRatio += ratio;
      buffs.push({
        source: card.name,
        text: `毎ターンHP回復 +${Math.round(ratio * 100)}%`
      });
    } else if (p.type === "lifesteal") {
      const ratio = p.value * matchScale;
      lifestealRatio += ratio;
      buffs.push({
        source: card.name,
        text: `与ダメ吸収 +${Math.round(ratio * 100)}%`
      });
    }

    // マイナス効果
    const m = card.minus;
    if (m.type === "percent") {
      const factor = Math.max(0.1, 1 + m.value / 100);
      if (m.stat === "hp") {
        const cost = Math.floor(ally.currentHp * (Math.abs(m.value) / 100));
        hpRecoilCost += cost;
        debuffs.push({
          source: card.name,
          text: `発動時HP代償 -${Math.abs(m.value)}% (-${cost})`,
          isMultiply: false
        });
      } else {
        if (m.stat === "physAtk") physAtk = Math.round(physAtk * factor);
        if (m.stat === "specAtk") specAtk = Math.round(specAtk * factor);
        if (m.stat === "physDef") physDef = Math.round(physDef * factor);
        if (m.stat === "specDef") specDef = Math.round(specDef * factor);
        if (m.stat === "speed") speed = Math.round(speed * factor);
        debuffs.push({
          source: card.name,
          text: `${m.stat} ${m.value}%`,
          isMultiply: false
        });
      }
    } else if (m.type === "multiply") {
      const label = MULTIPLY_STAT_LABELS[m.stat] || "最終攻撃";
      debuffs.push({
        source: card.name,
        text: `[${label}負乗算] ×(${m.value})`,
        isMultiply: true
      });
    }
  }

  // 4. 戦闘中の一時バフ（tempModifiers）適用
  physAtk = Math.round(physAtk * (ally.tempModifiers?.physAtk || 1));
  specAtk = Math.round(specAtk * (ally.tempModifiers?.specAtk || 1));
  physDef = Math.round(physDef * (ally.tempModifiers?.physDef || 1));
  specDef = Math.round(specDef * (ally.tempModifiers?.specDef || 1));
  speed = Math.max(1, speed + (ally.tempModifiers?.speed || 0));

  // 5. 同種負乗算の掛け合わせと反転反映
  const typedSign = evaluateTypedNegativeMultipliers(allCardMasters);

  physAtk = Math.round(physAtk * typedSign.byStat.physAtk.multiplier);
  specAtk = Math.round(specAtk * typedSign.byStat.specAtk.multiplier);
  speed = Math.round(speed * typedSign.byStat.speed.multiplier);
  const finalDamageMult = typedSign.byStat.finalDamage.multiplier;

  damageBonusMult = Math.round(damageBonusMult * 100) / 100;

  return {
    stats: {
      physAtk,
      specAtk,
      physDef: Math.max(1, physDef),
      specDef: Math.max(1, specDef),
      speed
    },
    roleInfo,
    synergy: {
      matchingEquipCount,
      matchingCardCount,
      isTripleResonance,
      synergyMultiplier
    },
    typedSign,
    finalDamageMult,
    damageBonusMult,
    healTurnRatio,
    lifestealRatio,
    hpRecoilCost,
    buffs,
    debuffs
  };
}

/**
 * 現在の手札・バフを反映した行動順タイムラインを取得
 */
export function getPredictedTurnOrder(bs, plannedActions, ownedCards) {
  const queue = [];

  for (const ally of bs.allies) {
    if (ally.currentHp <= 0) continue;
    const plan = plannedActions?.[ally.allyId] || {};
    const tempCards = (plan.tempCardUids || [])
      .map(uid => ownedCards.find(c => c.uid === uid))
      .filter(Boolean);
    const prof = computeBattleTurnProfile(ally, tempCards);
    const skill = getSkillMaster(plan.skillId);

    queue.push({
      side: "ally",
      uid: ally.allyId,
      name: ally.name,
      element: ally.element,
      role: ally.role,
      speed: prof.stats.speed,
      skillName: skill ? skill.name : "通常攻撃"
    });
  }

  for (const enemy of bs.enemies) {
    if (enemy.currentHp <= 0) continue;
    queue.push({
      side: "enemy",
      uid: enemy.uid,
      name: enemy.name,
      element: enemy.element,
      role: null,
      speed: enemy.stats.speed,
      skillName: "敵の攻撃"
    });
  }

  queue.sort((a, b) => b.speed - a.speed);
  return queue;
}

/**
 * 1ターン分のバトル処理を実行
 */
export function executeBattleTurn(bs, resolvedPlans) {
  if (bs.status !== "ongoing") return;

  // 直前ターンのヒット表示をクリア
  for (const a of bs.allies) a.latestHitInfo = null;
  for (const e of bs.enemies) e.latestHitInfo = null;
  bs.lastTurnActions = [];

  const allyProfiles = new Map();
  const actionQueue = [];

  // 1. 味方のプロファイル確定＆HP代償適用
  for (const ally of bs.allies) {
    if (ally.currentHp <= 0) continue;
    const plan = resolvedPlans[ally.allyId] || {};
    const prof = computeBattleTurnProfile(ally, plan.tempCardObjs || []);
    allyProfiles.set(ally.allyId, prof);

    if (prof.hpRecoilCost > 0) {
      ally.currentHp = Math.max(1, ally.currentHp - prof.hpRecoilCost);
      bs.logs.push({
        type: "damage",
        text: `${ally.name} はカードの代償で ${prof.hpRecoilCost} HP消費した（残HP: ${ally.currentHp}）。`
      });
    }

    for (const grp of prof.typedSign.activeGroups) {
      if (grp.isFlippedPositive) {
        bs.logs.push({
          type: "flip",
          text: `★【負乗算反転】${ally.name} の[${grp.label}負乗算]が ${grp.count}枚 揃い、+${grp.multiplier}倍 に反転した！`
        });
      }
    }

    actionQueue.push({
      side: "ally",
      unit: ally,
      speed: prof.stats.speed,
      plan
    });
  }

  // 2. 敵の行動キュー登録
  for (const enemy of bs.enemies) {
    if (enemy.currentHp <= 0) continue;
    actionQueue.push({
      side: "enemy",
      unit: enemy,
      speed: enemy.stats.speed
    });
  }

  // 速度降順ソート
  actionQueue.sort((a, b) => b.speed - a.speed);

  let orderCounter = 0;

  // 3. 行動順どおりに実行
  for (const act of actionQueue) {
    if (act.unit.currentHp <= 0) continue;

    if (act.side === "ally") {
      const ally = act.unit;
      const prof = allyProfiles.get(ally.allyId);
      const skill = getSkillMaster(act.plan.skillId) || {
        id: "sk_default",
        name: "攻撃",
        type: "phys",
        power: 1.0,
        target: "enemy"
      };

      const livingEnemies = bs.enemies.filter(e => e.currentHp > 0);
      if (livingEnemies.length === 0) break;

      orderCounter += 1;

      if (skill.type === "heal") {
        const supportBonus = ally.role === "support" ? 1.3 : 1.0;
        const baseHeal = Math.max(20, Math.abs(prof.stats.specAtk));
        const healAmt = Math.round(baseHeal * (skill.power || 1.2) * supportBonus);

        const targets =
          skill.target === "allAllies"
            ? bs.allies.filter(a => a.currentHp > 0)
            : [
                bs.allies
                  .filter(a => a.currentHp > 0)
                  .sort((a, b) => a.currentHp / a.maxHp - b.currentHp / b.maxHp)[0]
              ].filter(Boolean);

        for (const t of targets) {
          t.currentHp = Math.min(t.maxHp, t.currentHp + healAmt);
          t.latestHitInfo = { kind: "heal", text: `+${healAmt} HP回復` };
          bs.lastTurnActions.push({
            order: orderCounter,
            actorName: ally.name,
            skillName: skill.name,
            targetName: t.name,
            actionKind: "heal",
            damageCategory: "回復",
            amount: healAmt,
            note: ally.role === "support" ? "補助役+30%" : ""
          });
          bs.logs.push({
            type: "heal",
            text: `${ally.name} の《${skill.name}》！ ${t.name} のHPが ${healAmt} 回復した！`
          });
        }
      } else if (skill.type === "buff") {
        const supportBonus = ally.role === "support" ? 1.3 : 1.0;
        const boost = Math.round(0.25 * supportBonus * 100) / 100;
        const targets =
          skill.target === "allAllies"
            ? bs.allies.filter(a => a.currentHp > 0)
            : [ally];

        for (const t of targets) {
          t.tempModifiers.physAtk =
            Math.round((t.tempModifiers.physAtk + boost) * 100) / 100;
          t.tempModifiers.specAtk =
            Math.round((t.tempModifiers.specAtk + boost) * 100) / 100;
          t.tempModifiers.speed += Math.round(8 * supportBonus);
          t.latestHitInfo = { kind: "buff", text: `火力+${Math.round(boost * 100)}%` };

          bs.lastTurnActions.push({
            order: orderCounter,
            actorName: ally.name,
            skillName: skill.name,
            targetName: t.name,
            actionKind: "buff",
            damageCategory: `火力+${Math.round(boost * 100)}%`,
            amount: 0,
            note: ""
          });
          bs.logs.push({
            type: "heal",
            text: `${ally.name} の《${skill.name}》！ ${t.name} の攻撃力・速度が上昇した！`
          });
        }
      } else {
        // 物理または特殊攻撃
        const isSpec = skill.type === "spec";
        const atkStat = isSpec ? prof.stats.specAtk : prof.stats.physAtk;
        const catLabel = isSpec ? "特殊" : "物理";

        const targets =
          skill.target === "allEnemies"
            ? livingEnemies
            : [
                livingEnemies.find(e => e.uid === act.plan.targetEnemyUid) ||
                  livingEnemies[0]
              ];

        for (const enemy of targets) {
          if (enemy.currentHp <= 0) continue;
          const defStat = isSpec
            ? Math.max(1, Math.round(enemy.stats.specDef * enemy.tempModifiers.specDef))
            : Math.max(1, Math.round(enemy.stats.physDef * enemy.tempModifiers.physDef));

          const elemMult = getElementAffinityMultiplier(ally.element, enemy.element);
          const rawPower =
            atkStat *
            (skill.power || 1.2) *
            prof.synergy.synergyMultiplier *
            prof.damageBonusMult *
            prof.finalDamageMult *
            elemMult;

          // 防御減算（負の攻撃力の場合は負ダメージとして敵を回復させてしまう）
          const defMitigation = 100 / (100 + defStat * 0.65);
          const finalDmg = Math.round(rawPower * defMitigation);

          if (finalDmg < 0) {
            const enemyHealAmt = Math.abs(finalDmg);
            enemy.currentHp = Math.min(enemy.maxHp, enemy.currentHp + enemyHealAmt);
            enemy.latestHitInfo = {
              kind: "heal",
              text: `⚠負乗算で+${enemyHealAmt}回復`
            };
            bs.lastTurnActions.push({
              order: orderCounter,
              actorName: ally.name,
              skillName: skill.name,
              targetName: enemy.name,
              actionKind: "enemyHeal",
              damageCategory: catLabel,
              amount: enemyHealAmt,
              note: "負乗算未反転"
            });
            bs.logs.push({
              type: "damage",
              text: `⚠ ${ally.name} の《${skill.name}》は負乗算が未反転のためマイナス攻撃になり、${enemy.name} を ${enemyHealAmt} 回復させてしまった！`
            });
          } else {
            const actualDmg = Math.max(1, finalDmg);
            enemy.currentHp = Math.max(0, enemy.currentHp - actualDmg);
            enemy.latestHitInfo = {
              kind: "damage",
              text: `-${actualDmg} (${catLabel})`
            };

            const noteParts = [];
            if (elemMult > 1) noteParts.push("弱点1.5倍");
            if (elemMult < 1) noteParts.push("耐性0.75倍");
            if (prof.synergy.isTripleResonance) noteParts.push("三重共鳴");

            bs.lastTurnActions.push({
              order: orderCounter,
              actorName: ally.name,
              skillName: skill.name,
              targetName: enemy.name,
              actionKind: "damage",
              damageCategory: catLabel,
              amount: actualDmg,
              note: noteParts.join("・")
            });
            bs.logs.push({
              type: "damage",
              text: `${ally.name} の《${skill.name}》！ ${enemy.name} に ${actualDmg} の${catLabel}ダメージ！`
            });

            // HP吸収効果
            if (prof.lifestealRatio > 0 && ally.currentHp > 0) {
              const steal = Math.max(1, Math.round(actualDmg * prof.lifestealRatio));
              ally.currentHp = Math.min(ally.maxHp, ally.currentHp + steal);
            }
          }
        }
      }
    } else {
      // 敵の攻撃
      const enemy = act.unit;
      const livingAllies = bs.allies.filter(a => a.currentHp > 0);
      if (livingAllies.length === 0) break;

      orderCounter += 1;

      // 前衛（非補助役）が生存している間は補助役を狙わない
      const frontline = livingAllies.filter(
        a => !getRoleMaster(a.role).isBacklineProtected
      );
      const pool = frontline.length > 0 ? frontline : livingAllies;

      // 防御役（defense）がいる場合は70%で引き受ける
      const defenders = pool.filter(a => a.role === "defense");
      const targetAlly =
        defenders.length > 0 && Math.random() < 0.7
          ? defenders[Math.floor(Math.random() * defenders.length)]
          : pool[Math.floor(Math.random() * pool.length)];

      const targetProf =
        allyProfiles.get(targetAlly.allyId) || computeBattleTurnProfile(targetAlly, []);
      const isSpecEnemy = (enemy.stats.specAtk || 0) > (enemy.stats.physAtk || 0);
      const enemyAtk = isSpecEnemy
        ? Math.round(enemy.stats.specAtk * enemy.tempModifiers.specAtk)
        : Math.round(enemy.stats.physAtk * enemy.tempModifiers.physAtk);
      const allyDef = isSpecEnemy ? targetProf.stats.specDef : targetProf.stats.physDef;
      const catLabel = isSpecEnemy ? "特殊" : "物理";

      const elemMult = getElementAffinityMultiplier(enemy.element, targetAlly.element);
      const roleMitigation = targetAlly.role === "defense" ? 0.85 : 1.0;
      const defMitigation = 100 / (100 + allyDef * 0.65);
      const dmg = Math.max(
        1,
        Math.round(enemyAtk * elemMult * roleMitigation * defMitigation)
      );

      targetAlly.currentHp = Math.max(0, targetAlly.currentHp - dmg);
      targetAlly.latestHitInfo = {
        kind: "damage",
        text: `-${dmg} 被弾`
      };

      bs.lastTurnActions.push({
        order: orderCounter,
        actorName: enemy.name,
        skillName: isSpecEnemy ? "魔導撃" : "強襲",
        targetName: targetAlly.name,
        actionKind: "damage",
        damageCategory: catLabel,
        amount: dmg,
        note: elemMult > 1 ? "弱点被弾" : ""
      });
      bs.logs.push({
        type: "damage",
        text: `${enemy.name} の攻撃！ ${targetAlly.name} は ${dmg} の${catLabel}ダメージを受けた！`
      });
    }
  }

  // 4. ターン終了時の自動HP回復（リジェネ）
  for (const ally of bs.allies) {
    if (ally.currentHp <= 0) continue;
    const prof = allyProfiles.get(ally.allyId);
    if (prof && prof.healTurnRatio > 0) {
      const regen = Math.max(1, Math.round(ally.maxHp * prof.healTurnRatio));
      ally.currentHp = Math.min(ally.maxHp, ally.currentHp + regen);
      bs.logs.push({
        type: "heal",
        text: `${ally.name} は再生効果で HPを ${regen} 回復した。`
      });
    }
  }

  // 5. 勝敗・ターン経過判定
  const anyEnemyAlive = bs.enemies.some(e => e.currentHp > 0);
  const anyAllyAlive = bs.allies.some(a => a.currentHp > 0);

  if (!anyEnemyAlive) {
    bs.status = "victory";
    bs.logs.push({ type: "flip", text: `=== WAVE ${bs.waveNumber} 勝利！ ===` });
  } else if (!anyAllyAlive) {
    bs.status = "defeat";
    bs.logs.push({ type: "damage", text: "=== パーティーは全滅した… ===" });
  } else if (bs.turn >= bs.maxTurns) {
    bs.status = "timeout";
    bs.logs.push({ type: "damage", text: "=== 規定ターン数を超過した… ===" });
  } else {
    bs.turn += 1;
  }
}
