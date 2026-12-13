// ==========================================
// js/battle/rewards.js : WAVEパック全獲得・2WAVE中間ショップ・クリアランク評価・持ち帰り精算
// ==========================================

import {
  appState,
  persistSaveData,
  getCurrentPackDrawCount
} from "../core/state.js";

import {
  ALLIES,
  generateRandomCardInstance,
  generateDropEquipment,
  formatWeaponStats
} from "../core/masters.js";

import { restoreConsumedRunCards } from "./battle_engine.js";

/**
 * WAVEクリア時のカードパックを生成し、出たカードをすべて倉庫＆今回獲得リストへ追加
 */
export function generateWavePackCards() {
  const { saveData, runState } = appState;
  if (!saveData || !runState) return [];

  const luckLv = Number(saveData.upgrades?.luckLevel || 0);
  const count = getCurrentPackDrawCount();
  const drawn = [];

  for (let i = 0; i < count; i++) {
    const card = generateRandomCardInstance({ luckLevel: luckLv });
    drawn.push(card);
  }

  saveData.ownedCards.push(...drawn);
  if (!Array.isArray(runState.runObtainedCards)) {
    runState.runObtainedCards = [];
  }
  runState.runObtainedCards.push(...drawn);

  persistSaveData();
  return drawn;
}

/**
 * 2WAVEごとの中間ショップ品揃えを生成
 */
export function generateMidShopInventory(waveNumber = 2) {
  const { saveData, runState } = appState;
  const luckLv = Number(saveData?.upgrades?.luckLevel || 0);
  const packCount = getCurrentPackDrawCount();

  const equipments = [
    generateDropEquipment({ waveNumber, luckLevel: luckLv, forceSlot: "weapon" }),
    generateDropEquipment({ waveNumber, luckLevel: luckLv, forceSlot: "helmet" }),
    generateDropEquipment({ waveNumber, luckLevel: luckLv, forceSlot: "necklace" }),
    generateDropEquipment({ waveNumber, luckLevel: luckLv, forceSlot: "ring" })
  ].map(eq => ({
    ...eq,
    price: 140 + waveNumber * 25
  }));

  const packs = [
    {
      id: "mid_pack_normal",
      name: `戦利品カードパック（${packCount}枚全獲得）`,
      tier: "normal",
      price: 110
    },
    {
      id: "mid_pack_high",
      name: `高レア確定カードパック（${packCount}枚全獲得・SR以上確定）`,
      tier: "high",
      price: 260
    }
  ];

  // 現在の戦闘パーティーに未参加の仲間を傭兵候補として提示（最大4人まで）
  const activeIds = new Set((runState?.battleState?.allies || []).map(a => a.allyId));
  const mercenaries = ALLIES.filter(a => !activeIds.has(a.id)).map(a => ({
    allyId: a.id,
    name: a.name,
    element: a.element,
    role: a.role,
    price: 220
  }));

  const shopState = {
    rerollCost: 50,
    equipments,
    packs,
    mercenaries
  };

  if (runState) {
    runState.midShopState = shopState;
  }
  return shopState;
}

/**
 * 中間ショップ：品揃え更新
 */
export function rerollMidShop() {
  const { saveData, runState } = appState;
  const shop = runState?.midShopState;
  if (!saveData || !shop) return { ok: false, reason: "ショップ情報が見つかりません。" };

  if ((saveData.gold || 0) < shop.rerollCost) {
    return { ok: false, reason: "ゴールドが足りません。" };
  }

  saveData.gold -= shop.rerollCost;
  const nextCost = shop.rerollCost + 25;
  const waveNum = runState.battleState?.waveNumber || 2;
  const newShop = generateMidShopInventory(waveNum);
  newShop.rerollCost = nextCost;
  persistSaveData();
  return { ok: true, shop: newShop };
}

/**
 * 中間ショップ：4部位装備購入
 */
export function purchaseShopEquipment(equipUid) {
  const { saveData, runState } = appState;
  const shop = runState?.midShopState;
  if (!saveData || !shop) return { ok: false, reason: "ショップ情報がありません。" };

  const idx = shop.equipments.findIndex(e => e.uid === equipUid);
  if (idx === -1) return { ok: false, reason: "売り切れです。" };

  const item = shop.equipments[idx];
  if ((saveData.gold || 0) < item.price) {
    return { ok: false, reason: "ゴールドが足りません。" };
  }

  saveData.gold -= item.price;
  const { price, ...equipInstance } = item;
  saveData.ownedEquipments.push(equipInstance);
  if (Array.isArray(runState.runDroppedEquipments)) {
    runState.runDroppedEquipments.push(equipInstance);
  }
  shop.equipments.splice(idx, 1);
  persistSaveData();
  return { ok: true, equipment: equipInstance };
}

/**
 * 中間ショップ：追加カードパック購入（全獲得）
 */
export function purchaseShopPack(packId) {
  const { saveData, runState } = appState;
  const shop = runState?.midShopState;
  if (!saveData || !shop) return { ok: false, reason: "ショップ情報がありません。" };

  const pack = shop.packs.find(p => p.id === packId);
  if (!pack) return { ok: false, reason: "パックが見つかりません。" };

  if ((saveData.gold || 0) < pack.price) {
    return { ok: false, reason: "ゴールドが足りません。" };
  }

  saveData.gold -= pack.price;
  const luckLv = Number(saveData.upgrades?.luckLevel || 0);
  const count = getCurrentPackDrawCount();
  const drawn = [];
  for (let i = 0; i < count; i++) {
    drawn.push(
      generateRandomCardInstance({
        forceMinRarity: pack.tier === "high" && i === 0 ? "SR" : null,
        luckLevel: luckLv
      })
    );
  }

  saveData.ownedCards.push(...drawn);
  if (Array.isArray(runState.runObtainedCards)) {
    runState.runObtainedCards.push(...drawn);
  }
  persistSaveData();
  return { ok: true, drawnCards: drawn };
}

/**
 * 中間ショップ：傭兵・パーティー枠追加（最大4人まで）
 */
export function hireShopMercenary(allyId) {
  const { saveData, runState } = appState;
  const shop = runState?.midShopState;
  const bs = runState?.battleState;
  if (!saveData || !shop || !bs) return { ok: false, reason: "データがありません。" };

  if (bs.allies.length >= 4) {
    return { ok: false, reason: "戦闘パーティーは最大4人までです。" };
  }

  const idx = shop.mercenaries.findIndex(m => m.allyId === allyId);
  if (idx === -1) return { ok: false, reason: "雇用済みの傭兵です。" };

  const merc = shop.mercenaries[idx];
  if ((saveData.gold || 0) < merc.price) {
    return { ok: false, reason: "ゴールドが足りません。" };
  }

  const master = ALLIES.find(a => a.id === allyId);
  if (!master) return { ok: false, reason: "キャラクターが見つかりません。" };

  saveData.gold -= merc.price;
  const ld = saveData.allyLoadouts?.[allyId] || {};
  bs.allies.push({
    allyId: master.id,
    name: master.name,
    element: master.element,
    role: master.role,
    maxHp: master.baseStats.maxHp,
    currentHp: master.baseStats.maxHp,
    baseStats: { ...master.baseStats },
    selectedSkills: [...(ld.selectedSkills || master.defaultSkills || ["sk_slash"])],
    tempModifiers: { physAtk: 1, specAtk: 1, physDef: 1, specDef: 1, speed: 0 }
  });

  runState.plannedActions[master.id] = {
    skillId: master.defaultSkills[0] || "sk_slash",
    targetEnemyUid: bs.enemies[0]?.uid || null,
    targetAllyId: bs.allies[0]?.allyId || null,
    tempCardUids: []
  };

  shop.mercenaries.splice(idx, 1);
  persistSaveData();
  return { ok: true, allyName: master.name };
}

/**
 * ステージクリアランク評価（S / A / B / C）
 */
export function evaluateStageClearRank(totalTurnsUsed = 1, clearedWaves = 1) {
  const avgTurnsPerWave = totalTurnsUsed / Math.max(1, clearedWaves);
  if (avgTurnsPerWave <= 1.5) return "S";
  if (avgTurnsPerWave <= 2.3) return "A";
  if (avgTurnsPerWave <= 3.2) return "B";
  return "C";
}

/**
 * ステージクリア時の報酬・持ち帰りカード精算
 * ・エンドレスモード：獲得カードをすべて持ち帰り
 * ・通常ステージ：選択した持ち帰り上限枚数まで倉庫に残し、未選択の今回の獲得カードは整理される
 */
export function finalizeStageClearRewards(selectedCarryoverUids = []) {
  const { saveData, runState } = appState;
  if (!saveData || !runState) return null;

  const bs = runState.battleState;
  const luckLv = Number(saveData.upgrades?.luckLevel || 0);

  // 消費した手札を倉庫へ復元
  restoreConsumedRunCards();

  // クリアボーナスゴールド加算
  const clearBonusGold = 120 + Number(bs?.waveNumber || 1) * 35;
  saveData.gold = Number(saveData.gold || 0) + clearBonusGold;
  runState.earnedGold = Number(runState.earnedGold || 0) + clearBonusGold;

  if (runState.stageId && !saveData.clearedStageIds.includes(runState.stageId)) {
    saveData.clearedStageIds.push(runState.stageId);
  }

  // ステージクリア装備ドロップ
  const droppedEquip = generateDropEquipment({
    waveNumber: Number(bs?.waveNumber || 1),
    isStageClear: true,
    luckLevel: luckLv
  });
  saveData.ownedEquipments.push(droppedEquip);

  // 通常ステージで持ち帰り選択しなかった今回獲得カードのみ倉庫から除外
  if (!runState.isEndless && Array.isArray(runState.runObtainedCards)) {
    const keepSet = new Set(selectedCarryoverUids);
    const obtainedSet = new Set(runState.runObtainedCards.map(c => c.uid));
    saveData.ownedCards = saveData.ownedCards.filter(
      c => !obtainedSet.has(c.uid) || keepSet.has(c.uid)
    );
  }

  const summary = {
    rank: evaluateStageClearRank(runState.totalTurnsUsed || 1, bs?.waveNumber || 1),
    totalTurnsUsed: runState.totalTurnsUsed || 0,
    earnedGold: runState.earnedGold || 0,
    clearBonusGold,
    droppedEquipText: `${droppedEquip.name}（${formatWeaponStats(droppedEquip)}）`
  };

  saveData.suspendedRun = null;
  appState.runState = null;
  persistSaveData();
  return summary;
}

/**
 * 敗北・撤退時の精算（消費カード復元＆中断データクリア）
 */
export function finalizeDefeatOrRetire() {
  const { saveData, runState } = appState;
  if (!saveData) return;

  if (runState) {
    restoreConsumedRunCards();
    if (!runState.isEndless && Array.isArray(runState.runObtainedCards)) {
      const obtainedSet = new Set(runState.runObtainedCards.map(c => c.uid));
      saveData.ownedCards = saveData.ownedCards.filter(c => !obtainedSet.has(c.uid));
    }
  }

  saveData.suspendedRun = null;
  appState.runState = null;
  persistSaveData();
}
