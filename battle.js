// ==========================================
// battle.js : バトル進行・速度順行動・複数枚カード消費計算・マイナス乗算反転・勝敗判定
// ==========================================

import {
  resolveCard,
  evaluateMultiplySign
} from "./card.js";

import {
  getSkillMaster,
  getAllyMaster,
  createBattleEnemy,
  chooseEnemySkill
} from "./character.js";

import {
  resolveWeapon,
  collectCharacterAllCards,
  evaluateElementSynergy
} from "./weapon.js";

// ==========================================
// 1. 属性相性テーブル（有利 1.3倍 / 不利 0.75倍）
// ==========================================
const ELEMENT_ADVANTAGE = {
  fire: "wind",   // 火は風に強い
  wind: "water",  // 風は水に強い
  water: "fire",  // 水は火に強い
  light: "dark",  // 光と闇は互いに大ダメージ
  dark: "light"
};

export function getElementMatchupMultiplier(attackElement, defenseElement) {
  if (!attackElement || attackElement === "none" || !defenseElement || defenseElement === "none") {
    return 1.0;
  }
  if (ELEMENT_ADVANTAGE[attackElement] === defenseElement) {
    return 1.3;
  }
  if (ELEMENT_ADVANTAGE[defenseElement] === attackElement) {
    return 0.75;
  }
  return 1.0;
}

// ==========================================
// 2. 味方ステータス＆マイナス乗算プロファイル算出
// ==========================================
function buildProfileFromParts(allyMaster, weaponMaster, allCardMasters) {
  // 1. 属性一致ボーナスの評価
  const synergy = evaluateElementSynergy(allyMaster, weaponMaster, allCardMasters);

  // 2. マイナス乗算（(-) × (-) ＝ (+)）の評価
  const signState = evaluateMultiplySign(allCardMasters);

  // 3. 基礎ステータス ＋ 武器補正（属性一致なら武器補正1.2倍）
  const stats = { ...allyMaster.baseStats };
  if (weaponMaster && weaponMaster.statBonus) {
    for (const [stat, val] of Object.entries(weaponMaster.statBonus)) {
      if (stats[stat] !== undefined) {
        const scaledBonus = val > 0 ? Math.round(val * synergy.weaponStatScale) : val;
        stats[stat] += scaledBonus;
      }
    }
  }

  // 4. カードのプラス効果・割合弱体化を集計
  const percentPenalties = {
    hp: 0,
    physAtk: 0,
    physDef: 0,
    specAtk: 0,
    specDef: 0,
    speed: 0
  };

  let damageBonusMult = 1.0;
  let turnHealRatio = 0;
  let lifestealRatio = 0;

  for (const card of allCardMasters) {
    const isCardElemMatched =
      allyMaster.element !== "none" && card.element === allyMaster.element;
    const plusScale = isCardElemMatched ? synergy.matchingCardPlusScale : 1.0;

    // --- プラス効果（比率 1） ---
    if (card.plus) {
      switch (card.plus.type) {
        case "statMult": {
          const gain = (card.plus.value - 1.0) * plusScale;
          if (stats[card.plus.stat] !== undefined) {
            stats[card.plus.stat] = Math.round(stats[card.plus.stat] * (1.0 + gain));
          }
          break;
        }
        case "statFlat": {
          const flatGain = Math.round(card.plus.value * plusScale);
          if (stats[card.plus.stat] !== undefined) {
            stats[card.plus.stat] += flatGain;
          }
          break;
        }
        case "damageBonus": {
          const dmgGain = (card.plus.value - 1.0) * plusScale;
          damageBonusMult *= (1.0 + dmgGain);
          break;
        }
        case "healTurn": {
          turnHealRatio += card.plus.value * plusScale;
          break;
        }
        case "lifesteal": {
          lifestealRatio += card.plus.value * plusScale;
          break;
        }
      }
    }

    // --- マイナス効果（割合弱体化） ---
    if (card.minus && card.minus.type === "percent") {
      if (percentPenalties[card.minus.stat] !== undefined) {
        percentPenalties[card.minus.stat] += card.minus.value;
      }
    }
  }

  // 割合弱体化を最終ステータスに適用（最低10%は残るよう下限保証）
  for (const [stat, penaltyPercent] of Object.entries(percentPenalties)) {
    if (penaltyPercent !== 0 && stats[stat] !== undefined) {
      const factor = Math.max(0.1, 1.0 + penaltyPercent / 100);
      stats[stat] = Math.max(1, Math.round(stats[stat] * factor));
    }
  }

  stats.hp = Math.max(10, stats.hp);
  stats.speed = Math.max(1, stats.speed);

  return {
    allyId: allyMaster.id,
    name: allyMaster.name,
    element: allyMaster.element,
    stats,
    weaponMaster,
    equippedCards: allCardMasters,
    synergy,
    signState,
    damageBonusMult: Math.round(damageBonusMult * 100) / 100,
    turnHealRatio,
    lifestealRatio
  };
}

/**
 * 編成画面・パック画面・バトル初期化用のプロファイル算出
 */
export function calculateAllyProfile(allyState, ownedWeapons, ownedCards, extraTempCards = []) {
  const allyMaster = getAllyMaster(allyState.allyId);
  if (!allyMaster) return null;

  const weaponInst = ownedWeapons.find(w => w.uid === allyState.equippedWeaponUid) || null;
  const weaponMaster = resolveWeapon(weaponInst);

  const equippedEntries = collectCharacterAllCards(allyState, ownedWeapons, ownedCards);
  const allCardMasters = [
    ...equippedEntries.map(e => e.master),
    ...extraTempCards.map(c => resolveCard(c))
  ].filter(Boolean);

  return buildProfileFromParts(allyMaster, weaponMaster, allCardMasters);
}

/**
 * バトル中の選択キャラに「複数枚の消費カード」を適用したときのリアルタイム計算
 * （左サイドバーのステータスプレビュー・カード詳細の倍率変化・実際のターン実行すべてで共通利用）
 */
export function computeBattleTurnProfile(allyUnit, tempCardObjs = []) {
  const allyMaster = getAllyMaster(allyUnit.allyId);
  const tempMasters = tempCardObjs.map(c => resolveCard(c)).filter(Boolean);

  const combinedCards = [...(allyUnit.equippedCardMasters || []), ...tempMasters];
  const profile = buildProfileFromParts(allyMaster, allyUnit.weaponMaster, combinedCards);

  // 消費カード側に「HP割合弱体化」がある場合、現在HPに対する代償コストを算出
  let tempHpPenaltyPercent = 0;
  for (const card of tempMasters) {
    if (card.minus && card.minus.type === "percent" && card.minus.stat === "hp") {
      tempHpPenaltyPercent += Math.abs(card.minus.value);
    }
  }
  const hpRecoilCost =
    tempHpPenaltyPercent > 0
      ? Math.min(
          Math.max(0, allyUnit.currentHp - 1),
          Math.round(allyUnit.currentHp * Math.min(0.9, tempHpPenaltyPercent / 100))
        )
      : 0;

  return {
    ...profile,
    tempCardMasters: tempMasters,
    hpRecoilCost
  };
}

// ==========================================
// 3. バトル初期化（1ウェーブ分）
// ==========================================
export function initBattleState({
  stageName,
  waveNumber,
  totalWaves,
  isEndless = false,
  consumeCardLimit = 3,
  partyStates,
  ownedWeapons,
  ownedCards,
  enemyIds,
  enemyScale = 1.0
}) {
  const allies = partyStates
    .map(pState => {
      const profile = calculateAllyProfile(pState, ownedWeapons, ownedCards);
      if (!profile) return null;

      const equippedEntries = collectCharacterAllCards(pState, ownedWeapons, ownedCards);
      const weaponInsertedCards = equippedEntries
        .filter(e => e.source === "weapon")
        .map(e => e.master);
      const charEquippedCards = equippedEntries
        .filter(e => e.source === "character")
        .map(e => e.master);

      return {
        uid: `ally_${pState.allyId}`,
        side: "ally",
        allyId: pState.allyId,
        name: profile.name,
        element: profile.element,
        maxHp: profile.stats.hp,
        currentHp: profile.stats.hp,
        stats: { ...profile.stats },
        selectedSkills: [...pState.selectedSkills],
        weaponMaster: profile.weaponMaster,
        weaponInsertedCards,
        charEquippedCards,
        equippedCardMasters: profile.equippedCards,
        synergy: profile.synergy,
        signState: profile.signState,
        damageBonusMult: profile.damageBonusMult,
        turnHealRatio: profile.turnHealRatio,
        lifestealRatio: profile.lifestealRatio,
        tempModifiers: {
          physAtk: 1.0,
          physDef: 1.0,
          specAtk: 1.0,
          specDef: 1.0,
          speed: 0
        }
      };
    })
    .filter(Boolean);

  const enemies = enemyIds
    .map(eId => {
      const eUnit = createBattleEnemy(eId, enemyScale);
      if (eUnit) eUnit.side = "enemy";
      return eUnit;
    })
    .filter(Boolean);

  const initialLogs = [
    {
      text: `=== ${stageName} - WAVE ${waveNumber} 開始！（3ターン以内に敵を全滅させよ） ===`,
      type: "system"
    }
  ];

  for (const ally of allies) {
    if (ally.signState.isFlippedPositive) {
      initialLogs.push({
        text: `【符号反転成功】${ally.name} はマイナス乗算を偶数枚揃え、最終倍率が +${ally.signState.multiplier}倍 に反転した！`,
        type: "flip"
      });
    } else if (ally.signState.isNegativeDanger) {
      initialLogs.push({
        text: `【警告：負の符号】${ally.name} はマイナス乗算が奇数枚のため、倍率が ${ally.signState.multiplier}倍（逆効果）になっている！`,
        type: "damage"
      });
    }
  }

  return {
    stageName,
    waveNumber,
    totalWaves,
    isEndless,
    turn: 1,
    maxTurns: 3,
    consumeCardLimit,
    consumedCardsCount: 0,
    allies,
    enemies,
    status: "ongoing",
    logs: initialLogs,
    lastTurnLogs: [...initialLogs]
  };
}

// ==========================================
// 4. 1ターンの実行処理（複数枚消費カード対応・速度順ソート）
// ==========================================
/**
 * @param {Object} battleState
 * @param {Object} plannedActions
 *   { [allyId]: { skillId: string, targetEnemyUid?: string, tempCardObjs?: Array } }
 */
export function executeBattleTurn(battleState, plannedActions) {
  if (battleState.status !== "ongoing") return battleState;

  const turnLogs = [
    { text: `--- TURN ${battleState.turn} / ${battleState.maxTurns} ---`, type: "system" }
  ];

  const actionQueue = [];
  const allyTurnProfiles = new Map();

  // 1. 味方の行動キュー作成＆消費カードの合成適用
  for (const ally of battleState.allies) {
    if (ally.currentHp <= 0) continue;

    const plan = plannedActions[ally.allyId] || {};
    const skillId = plan.skillId || ally.selectedSkills[0];
    const skill = getSkillMaster(skillId);
    if (!skill) continue;

    const tempCardObjs = Array.isArray(plan.tempCardObjs) ? plan.tempCardObjs : [];
    const turnProfile = computeBattleTurnProfile(ally, tempCardObjs);
    allyTurnProfiles.set(ally.allyId, turnProfile);

    if (turnProfile.tempCardMasters.length > 0) {
      const cardNames = turnProfile.tempCardMasters.map(c => `「${c.name}」`).join("・");
      turnLogs.push({
        text: `${ally.name} は手札から ${cardNames}（計${turnProfile.tempCardMasters.length}枚）を消費発動！`,
        type: "system"
      });

      // 消費カードによる符号反転ログ
      if (
        ally.signState.multiplier !== turnProfile.signState.multiplier ||
        turnProfile.signState.multiplyCount > ally.signState.multiplyCount
      ) {
        if (turnProfile.signState.isFlippedPositive) {
          turnLogs.push({
            text: `【ターン内符号反転！】負の掛け算が偶数枚揃い、倍率が +${turnProfile.signState.multiplier}倍 に跳ね上がった！`,
            type: "flip"
          });
        } else if (turnProfile.signState.isNegativeDanger) {
          turnLogs.push({
            text: `【注意：負符号状態】このターンの最終倍率は ${turnProfile.signState.multiplier}倍 のまま発動！`,
            type: "damage"
          });
        }
      }

      // 消費カードによるHP割合弱体化の代償コスト
      if (turnProfile.hpRecoilCost > 0) {
        ally.currentHp = Math.max(1, ally.currentHp - turnProfile.hpRecoilCost);
        turnLogs.push({
          text: `  └ マイナス効果の代償で ${ally.name} はHPを ${turnProfile.hpRecoilCost} 消費した（残HP: ${ally.currentHp}/${ally.maxHp}）`,
          type: "damage"
        });
      }
    }

    const effectiveSpeed =
      turnProfile.stats.speed + (skill.prioritySpeed || 0) + (ally.tempModifiers.speed || 0);

    actionQueue.push({
      actor: ally,
      skill,
      preferredTargetUid: plan.targetEnemyUid || null,
      effectiveSpeed,
      turnProfile
    });
  }

  // 2. 敵の行動キュー作成
  for (const enemy of battleState.enemies) {
    if (enemy.currentHp <= 0) continue;
    const skill = chooseEnemySkill(enemy);
    if (!skill) continue;

    const effectiveSpeed =
      enemy.stats.speed + (skill.prioritySpeed || 0) + (enemy.tempModifiers.speed || 0);

    actionQueue.push({
      actor: enemy,
      skill,
      preferredTargetUid: null,
      effectiveSpeed,
      turnProfile: null
    });
  }

  // 3. 速度が高い順にソート
  actionQueue.sort((a, b) => {
    if (b.effectiveSpeed !== a.effectiveSpeed) {
      return b.effectiveSpeed - a.effectiveSpeed;
    }
    return Math.random() - 0.5;
  });

  // 4. 速度順にアクション実行
  for (const action of actionQueue) {
    const { actor, skill, preferredTargetUid, turnProfile } = action;
    if (actor.currentHp <= 0) continue;
    if (isTeamWiped(battleState.enemies) || isTeamWiped(battleState.allies)) break;

    resolveSingleAction({
      battleState,
      actor,
      skill,
      preferredTargetUid,
      turnProfile,
      allyTurnProfiles,
      logs: turnLogs
    });
  }

  // 5. ターン終了時の自動効果（ターン回復カード等）
  if (!isTeamWiped(battleState.enemies) && !isTeamWiped(battleState.allies)) {
    for (const ally of battleState.allies) {
      if (ally.currentHp <= 0) continue;
      const tProf = allyTurnProfiles.get(ally.allyId);
      const healRatio = tProf ? tProf.turnHealRatio : ally.turnHealRatio;
      if (healRatio > 0) {
        const healAmount = Math.max(1, Math.round(ally.maxHp * healRatio));
        ally.currentHp = Math.min(ally.maxHp, ally.currentHp + healAmount);
        turnLogs.push({
          text: `${ally.name} のカード効果でHPが ${healAmount} 回復した！`,
          type: "heal"
        });
      }
    }
  }

  // 6. 勝敗・3ターン制限判定
  if (isTeamWiped(battleState.enemies)) {
    battleState.status = "victory";
    turnLogs.push({
      text: `★ WAVE ${battleState.waveNumber} 勝利！（クリアターン: ${battleState.turn}ターン）`,
      type: "flip"
    });
  } else if (isTeamWiped(battleState.allies)) {
    battleState.status = "defeat";
    turnLogs.push({
      text: `× パーティーが全滅してしまった…`,
      type: "damage"
    });
  } else if (battleState.turn >= battleState.maxTurns) {
    battleState.status = "timeout";
    turnLogs.push({
      text: `× 3ターン制限オーバー！敵を倒しきれず撤退となった…`,
      type: "damage"
    });
  } else {
    battleState.turn += 1;
  }

  battleState.logs.push(...turnLogs);
  battleState.lastTurnLogs = turnLogs;
  return battleState;
}

// ==========================================
// 5. 個別スキル効果の解決
// ==========================================
function resolveSingleAction({
  battleState,
  actor,
  skill,
  preferredTargetUid,
  turnProfile,
  allyTurnProfiles,
  logs
}) {
  const isAlly = actor.side === "ally";
  const friendlyTeam = isAlly ? battleState.allies : battleState.enemies;
  const opposingTeam = isAlly ? battleState.enemies : battleState.allies;

  const livingFriends = friendlyTeam.filter(u => u.currentHp > 0);
  const livingOpponents = opposingTeam.filter(u => u.currentHp > 0);

  let targets = [];
  if (skill.target === "self") {
    targets = [actor];
  } else if (skill.target === "allAllies") {
    targets = livingFriends;
  } else if (skill.target === "allEnemies") {
    targets = livingOpponents;
  } else {
    const preferred = livingOpponents.find(u => u.uid === preferredTargetUid);
    targets = [preferred || livingOpponents[0]].filter(Boolean);
  }

  if (targets.length === 0) return;

  // --- A. 物理・特殊攻撃 ---
  if (skill.category === "phys" || skill.category === "spec") {
    const isPhys = skill.category === "phys";
    const actorStats = isAlly && turnProfile ? turnProfile.stats : actor.stats;
    const atkBase = isPhys
      ? actorStats.physAtk * actor.tempModifiers.physAtk
      : actorStats.specAtk * actor.tempModifiers.specAtk;

    const synergyMult = isAlly && turnProfile ? turnProfile.synergy.synergyMultiplier : 1.0;
    const turnDamageBonus = isAlly && turnProfile ? turnProfile.damageBonusMult : 1.0;
    const turnSignMultiplier = isAlly && turnProfile ? turnProfile.signState.multiplier : 1.0;
    const lifestealRatio = isAlly && turnProfile ? turnProfile.lifestealRatio : 0;

    for (const target of targets) {
      if (target.currentHp <= 0) continue;

      const targetTurnProf =
        target.side === "ally" ? allyTurnProfiles.get(target.allyId) : null;
      const targetStats = targetTurnProf ? targetTurnProf.stats : target.stats;

      const defBase = isPhys
        ? targetStats.physDef * target.tempModifiers.physDef
        : targetStats.specDef * target.tempModifiers.specDef;

      const elemMult = getElementMatchupMultiplier(skill.element, target.element);
      const rawDamage = Math.max(5, atkBase * skill.power - defBase * 0.45);

      const signedDamage = Math.round(
        rawDamage * elemMult * synergyMult * turnDamageBonus * turnSignMultiplier
      );

      if (signedDamage >= 0) {
        const finalDmg = Math.max(1, signedDamage);
        target.currentHp = Math.max(0, target.currentHp - finalDmg);

        const elemNote = elemMult > 1 ? "【弱点!】" : elemMult < 1 ? "【耐性】" : "";
        logs.push({
          text: `${actor.name} の「${skill.name}」！${elemNote} ${target.name} に ${finalDmg} のダメージ！（残HP: ${target.currentHp}/${target.maxHp}）`,
          type: isAlly ? "normal" : "damage"
        });

        if (isAlly && lifestealRatio > 0) {
          const absorbed = Math.max(1, Math.round(finalDmg * lifestealRatio));
          actor.currentHp = Math.min(actor.maxHp, actor.currentHp + absorbed);
          logs.push({
            text: `  └ 吸収効果により ${actor.name} のHPが ${absorbed} 回復！`,
            type: "heal"
          });
        }
      } else {
        const healEnemy = Math.abs(signedDamage);
        target.currentHp = Math.min(target.maxHp, target.currentHp + healEnemy);
        logs.push({
          text: `【符号逆転の代償！】${actor.name} の「${skill.name}」は負の倍率(${turnSignMultiplier})のまま発動し、${target.name} を ${healEnemy} 回復させてしまった！`,
          type: "damage"
        });
      }
    }
    return;
  }

  // --- B. バフ ---
  if (skill.category === "buff") {
    for (const target of targets) {
      if (target.tempModifiers[skill.stat] !== undefined) {
        target.tempModifiers[skill.stat] =
          Math.round(target.tempModifiers[skill.stat] * skill.value * 100) / 100;
      }
    }
    logs.push({
      text: `${actor.name} は「${skill.name}」を使用！能力が上昇した！`,
      type: "heal"
    });
    return;
  }

  // --- C. デバフ ---
  if (skill.category === "debuff") {
    for (const target of targets) {
      if (target.tempModifiers[skill.stat] !== undefined) {
        target.tempModifiers[skill.stat] =
          Math.round(target.tempModifiers[skill.stat] * skill.value * 100) / 100;
      }
    }
    logs.push({
      text: `${actor.name} の「${skill.name}」！${targets.map(t => t.name).join("・")} の防御が低下した！`,
      type: "system"
    });
    return;
  }

  // --- D. 回復 ---
  if (skill.category === "heal") {
    const synergyMult = isAlly && turnProfile ? turnProfile.synergy.synergyMultiplier : 1.0;
    for (const target of targets) {
      const healVal = Math.max(1, Math.round(target.maxHp * skill.power * synergyMult));
      target.currentHp = Math.min(target.maxHp, target.currentHp + healVal);
    }
    logs.push({
      text: `${actor.name} は「${skill.name}」を唱え、味方のHPを回復した！`,
      type: "heal"
    });
  }
}

function isTeamWiped(units) {
  return units.every(u => u.currentHp <= 0);
}

export function evaluateStageRank(totalTurnsUsed, rankCriteria = { S: 5, A: 7, B: 9 }) {
  if (totalTurnsUsed <= rankCriteria.S) return "S";
  if (totalTurnsUsed <= rankCriteria.A) return "A";
  if (totalTurnsUsed <= rankCriteria.B) return "B";
  return "C";
}
