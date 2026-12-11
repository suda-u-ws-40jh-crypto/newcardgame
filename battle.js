// ==========================================
// battle.js : バトル進行・速度順行動・ダメージ計算・マイナス乗算反転・勝敗判定
// ==========================================

import {
  ELEMENT_LABELS,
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
    return 1.3; // 弱点（効果抜群）
  }
  if (ELEMENT_ADVANTAGE[defenseElement] === attackElement) {
    return 0.75; // 耐性（いまひとつ）
  }
  return 1.0;
}

// ==========================================
// 2. 味方ステータス＆マイナス乗算プロファイル算出
// ------------------------------------------
// バトル開始時だけでなく、拠点編成画面やパック開封画面での
// 「現在の符号状態・最終ステータスプレビュー」にも共通使用します。
// ==========================================
export function calculateAllyProfile(allyState, ownedWeapons, ownedCards, extraTempCards = []) {
  const allyMaster = getAllyMaster(allyState.allyId);
  if (!allyMaster) return null;

  const weaponInst = ownedWeapons.find(w => w.uid === allyState.equippedWeaponUid) || null;
  const weaponMaster = resolveWeapon(weaponInst);

  // 装備中カード（武器スロット＋キャラ装備）＋ターン中一時消費カードを収集
  const equippedEntries = collectCharacterAllCards(allyState, ownedWeapons, ownedCards);
  const allCardMasters = [
    ...equippedEntries.map(e => e.master),
    ...extraTempCards.map(c => resolveCard(c))
  ].filter(Boolean);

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
          // 例: 1.4倍（+40%）に属性一致なら伸び幅を1.25倍（+50% -> 1.5倍）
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

    // --- マイナス効果（割合弱体化のみここで集計、マイナス乗算は signState で統合済み） ---
    if (card.minus && card.minus.type === "percent") {
      if (percentPenalties[card.minus.stat] !== undefined) {
        percentPenalties[card.minus.stat] += card.minus.value; // 負の値が加算される（例: -35 + -40 = -75）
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

  // HPの下限保証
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

// ==========================================
// 3. バトル初期化（1ウェーブ分）
// ==========================================
/**
 * 新しいウェーブのバトル状態を生成する
 * @param {Object} params
 *  - stageName: string
 *  - waveNumber: number (1始まり)
 *  - totalWaves: number (エンドレスの場合は Infinity)
 *  - isEndless: boolean
 *  - consumeCardLimit: number (1バトルあたり消費できるカード上限)
 *  - partyStates: Array (編成中味方State配列)
 *  - ownedWeapons: Array
 *  - ownedCards: Array
 *  - enemyIds: Array<string>
 *  - enemyScale: number (敵の強さ倍率: 通常1.0、エンドレスで上昇)
 */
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
  // 味方バトルユニット構築
  const allies = partyStates
    .map(pState => {
      const profile = calculateAllyProfile(pState, ownedWeapons, ownedCards);
      if (!profile) return null;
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

  // 敵バトルユニット構築（基礎値自体が味方の約2倍）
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

  // バトル開始時にマイナス乗算がプラス反転している味方がいればログで祝福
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
    maxTurns: 3, // 1ウェーブは最大3ターン制限
    consumeCardLimit,
    consumedCardsCount: 0, // このバトル中に消費したカード枚数
    allies,
    enemies,
    status: "ongoing", // "ongoing" | "victory" | "defeat" | "timeout"
    logs: initialLogs
  };
}

// ==========================================
// 4. 1ターンの実行処理（速度順ソート＆ダメージ・符号計算）
// ==========================================
/**
 * プレイヤーの行動プロットを受け取り、1ターン分の戦闘を実行する
 *
 * @param {Object} battleState 現在のバトル状態
 * @param {Object} plannedActions { [allyId]: { skillId: string, targetEnemyUid?: string, tempCardObj?: Object } }
 * @returns {Object} 更新された battleState
 */
export function executeBattleTurn(battleState, plannedActions) {
  if (battleState.status !== "ongoing") return battleState;

  const turnLogs = [
    { text: `--- TURN ${battleState.turn} / ${battleState.maxTurns} ---`, type: "system" }
  ];

  // 1. 行動キューを作成（生存している味方と敵すべて）
  const actionQueue = [];

  for (const ally of battleState.allies) {
    if (ally.currentHp <= 0) continue;
    const plan = plannedActions[ally.allyId] || {};
    const skillId = plan.skillId || ally.selectedSkills[0];
    const skill = getSkillMaster(skillId);
    if (!skill) continue;

    // このターン一時消費するカードがあれば、そのターンの符号反転・速度補正を反映
    const tempCard = plan.tempCardObj ? resolveCard(plan.tempCardObj) : null;
    let turnSpeedBonus = (skill.prioritySpeed || 0) + (ally.tempModifiers.speed || 0);
    let turnSignMultiplier = ally.signState.multiplier;
    let turnDamageBonus = ally.damageBonusMult;

    if (tempCard) {
      turnLogs.push({
        text: `${ally.name} は手札から「${tempCard.name}」を消費して発動！`,
        type: "system"
      });
      if (tempCard.plus?.type === "statFlat" && tempCard.plus.stat === "speed") {
        turnSpeedBonus += tempCard.plus.value;
      }
      if (tempCard.plus?.type === "damageBonus") {
        turnDamageBonus *= tempCard.plus.value;
      }
      if (tempCard.minus?.type === "multiply") {
        const beforeSign = turnSignMultiplier;
        turnSignMultiplier = Math.round(turnSignMultiplier * tempCard.minus.value * 1000) / 1000;
        if (beforeSign < 0 && turnSignMultiplier > 0) {
          turnLogs.push({
            text: `【ターン内符号反転！】負の掛け算により倍率が ${beforeSign} → +${turnSignMultiplier}倍 に反転！`,
            type: "flip"
          });
        }
      }
    }

    actionQueue.push({
      actor: ally,
      skill,
      preferredTargetUid: plan.targetEnemyUid || null,
      effectiveSpeed: ally.stats.speed + turnSpeedBonus,
      turnSignMultiplier,
      turnDamageBonus
    });
  }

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
      turnSignMultiplier: 1.0,
      turnDamageBonus: 1.0
    });
  }

  // 2. 速度が高い順に行動をソート（同速はわずかなランダム揺らぎで決定）
  actionQueue.sort((a, b) => {
    if (b.effectiveSpeed !== a.effectiveSpeed) {
      return b.effectiveSpeed - a.effectiveSpeed;
    }
    return Math.random() - 0.5;
  });

  // 3. 速度順にアクションを実行
  for (const action of actionQueue) {
    const { actor, skill, preferredTargetUid, turnSignMultiplier, turnDamageBonus } = action;

    // 行動順が回ってくる前に倒されていた場合は行動できない
    if (actor.currentHp <= 0) continue;

    // すでにどちらかの陣営が全滅していたら即座に打ち切り
    if (isTeamWiped(battleState.enemies) || isTeamWiped(battleState.allies)) {
      break;
    }

    resolveSingleAction({
      battleState,
      actor,
      skill,
      preferredTargetUid,
      turnSignMultiplier,
      turnDamageBonus,
      logs: turnLogs
    });
  }

  // 4. ターン終了時の自動効果（ターン回復カード等）
  if (!isTeamWiped(battleState.enemies) && !isTeamWiped(battleState.allies)) {
    for (const ally of battleState.allies) {
      if (ally.currentHp > 0 && ally.turnHealRatio > 0) {
        const healAmount = Math.max(1, Math.round(ally.maxHp * ally.turnHealRatio));
        ally.currentHp = Math.min(ally.maxHp, ally.currentHp + healAmount);
        turnLogs.push({
          text: `${ally.name} のカード効果でHPが ${healAmount} 回復した！`,
          type: "heal"
        });
      }
    }
  }

  // 5. 勝敗・3ターン制限判定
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
    // 3ターン以内に倒しきれなかった場合
    battleState.status = "timeout";
    turnLogs.push({
      text: `× 3ターン制限オーバー！敵を倒しきれず撤退となった…`,
      type: "damage"
    });
  } else {
    battleState.turn += 1;
  }

  battleState.logs.push(...turnLogs);
  return battleState;
}

// ==========================================
// 5. 個別スキル効果の解決（ダメージ・バフ・デバフ・回復）
// ==========================================
function resolveSingleAction({
  battleState,
  actor,
  skill,
  preferredTargetUid,
  turnSignMultiplier,
  turnDamageBonus,
  logs
}) {
  const isAlly = actor.side === "ally";
  const friendlyTeam = isAlly ? battleState.allies : battleState.enemies;
  const opposingTeam = isAlly ? battleState.enemies : battleState.allies;

  const livingFriends = friendlyTeam.filter(u => u.currentHp > 0);
  const livingOpponents = opposingTeam.filter(u => u.currentHp > 0);

  // ターゲット決定
  let targets = [];
  if (skill.target === "self") {
    targets = [actor];
  } else if (skill.target === "allAllies") {
    targets = livingFriends;
  } else if (skill.target === "allEnemies") {
    targets = livingOpponents;
  } else {
    // 単体攻撃・単体デバフ
    const preferred = livingOpponents.find(u => u.uid === preferredTargetUid);
    targets = [preferred || livingOpponents[0]].filter(Boolean);
  }

  if (targets.length === 0) return;

  // --- A. 物理・特殊攻撃 ---
  if (skill.category === "phys" || skill.category === "spec") {
    const isPhys = skill.category === "phys";
    const atkBase = isPhys
      ? actor.stats.physAtk * actor.tempModifiers.physAtk
      : actor.stats.specAtk * actor.tempModifiers.specAtk;

    const synergyMult = isAlly ? actor.synergy.synergyMultiplier : 1.0;

    for (const target of targets) {
      if (target.currentHp <= 0) continue;

      const defBase = isPhys
        ? target.stats.physDef * target.tempModifiers.physDef
        : target.stats.specDef * target.tempModifiers.specDef;

      const elemMult = getElementMatchupMultiplier(skill.element, target.element);

      // 基本ダメージ計算式: (攻撃力 × 技倍率 - 防御力 × 0.45)
      const rawDamage = Math.max(5, atkBase * skill.power - defBase * 0.45);

      // 属性相性 × 属性一致シナジー × プラスダメージ倍率 × マイナス乗算の符号倍率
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

        // ライフスティール（HP吸収カード）処理
        if (isAlly && actor.lifestealRatio > 0) {
          const absorbed = Math.max(1, Math.round(finalDmg * actor.lifestealRatio));
          actor.currentHp = Math.min(actor.maxHp, actor.currentHp + absorbed);
          logs.push({
            text: `  └ 吸収効果により ${actor.name} のHPが ${absorbed} 回復！`,
            type: "heal"
          });
        }
      } else {
        // マイナス乗算が奇数枚のままで符号がマイナスになった場合：敵を回復させてしまう！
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

  // --- B. バフ（自己・味方強化） ---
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

  // --- C. デバフ（敵弱体化） ---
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
    const synergyMult = isAlly ? actor.synergy.synergyMultiplier : 1.0;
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

/**
 * ステージ全体の経過ターン数からクリアランク（S / A / B / C）を判定する
 */
export function evaluateStageRank(totalTurnsUsed, rankCriteria = { S: 5, A: 7, B: 9 }) {
  if (totalTurnsUsed <= rankCriteria.S) return "S";
  if (totalTurnsUsed <= rankCriteria.A) return "A";
  if (totalTurnsUsed <= rankCriteria.B) return "B";
  return "C";
}
