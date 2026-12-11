// ==========================================
// system.js : ゲーム全体の進行管理・中間ショップ4大上限解放・パック開封・リザルト制御
// ==========================================

import {
  RARITY_ORDER,
  getRarityDropRatesPercent,
  createCardInstance,
  generatePackCards,
  createCardElement
} from "./card.js";

import {
  createEquipmentInstance,
  generateShopEquipment,
  formatWeaponStats
} from "./weapon.js";

import {
  appState,
  createDefaultUpgrades,
  createDefaultCardFilter,
  getMaxSocketsPerEquipment,
  getCurrentPackDrawCount,
  getCurrentTurnConsumeLimit,
  loadSaveData,
  persistSaveData,
  resumeSuspendedBattleRun,
  clearSuspendedBattleRun
} from "./state.js";

import {
  renderHomeScreen,
  renderPartySlotsEditor,
  updateTopResourceHeader,
  getAllyMasterById
} from "./ui_home.js";

import {
  renderBattleScreen,
  handleExecuteTurn
} from "./ui_battle.js";

/**
 * 1ターン1キャラあたりの消費枚数解放ステップ（3枚 → … → 無限∞）
 */
const CONSUME_LIMIT_STEPS = [3, 4, 5, 6, 8, 10, Infinity];

/**
 * 初期セーブデータの生成（初回起動・リセット時）
 */
function createInitialSaveData() {
  const initialEquipments = [
    createEquipmentInstance("eq_wp_iron_sword", "N"),
    createEquipmentInstance("eq_wp_aqua_staff", "N"),
    createEquipmentInstance("eq_wp_gale_dagger", "N"),
    createEquipmentInstance("eq_hm_knight_helm", "N"),
    createEquipmentInstance("eq_nk_sun_amulet", "N"),
    createEquipmentInstance("eq_rg_ruby_ring", "N")
  ];

  const initialCards = [
    createCardInstance("c_phys_brand_fire", "N"),
    createCardInstance("c_phys_brand_wind", "N"),
    createCardInstance("c_spec_brand_water", "N"),
    createCardInstance("c_spec_brand_light", "N"),
    createCardInstance("c_final_brand_dark", "N"),
    createCardInstance("c_final_brand_none", "N"),
    createCardInstance("c_berserk_fire", "N"),
    createCardInstance("c_aegis_water", "N"),
    createCardInstance("c_regen_light", "N")
  ];

  return {
    gold: 350,
    maxPartySize: 3,
    unlockedAllyIds: ["ally_ignis", "ally_aqua", "ally_ventus"],
    partyAllyIds: ["ally_ignis", "ally_aqua", "ally_ventus"],
    ownedEquipments: initialEquipments,
    ownedCards: initialCards,
    upgrades: createDefaultUpgrades(),
    allyLoadouts: {
      ally_ignis: {
        weapon: initialEquipments[0].uid,
        helmet: null,
        necklace: null,
        ring: initialEquipments[5].uid,
        charCardUids: [],
        selectedSkills: ["sk_slash", "sk_flame_burst", "sk_power_charge", "sk_all_cleave"]
      },
      ally_aqua: {
        weapon: initialEquipments[1].uid,
        helmet: null,
        necklace: initialEquipments[4].uid,
        ring: null,
        charCardUids: [],
        selectedSkills: ["sk_aqua_bolt", "sk_heal_single", "sk_heal_all", "sk_party_buff"]
      },
      ally_ventus: {
        weapon: initialEquipments[2].uid,
        helmet: initialEquipments[3].uid,
        necklace: null,
        ring: null,
        charCardUids: [],
        selectedSkills: ["sk_shield_bash", "sk_gale_pierce", "sk_iron_guard", "sk_party_buff"]
      }
    }
  };
}

/**
 * 画面切り替えヘルパー
 */
function switchScreen(screenId, badgeLabel) {
  document.querySelectorAll(".screen").forEach(el => el.classList.remove("active"));
  document.getElementById(screenId)?.classList.add("active");
  const badge = document.getElementById("mode-badge");
  if (badge && badgeLabel) badge.textContent = badgeLabel;
  updateTopResourceHeader();
}

/**
 * ウェーブ用の敵パーティ生成
 */
function generateWaveEnemies(stageConfig, waveNumber) {
  const lv = (stageConfig.enemyLevel || 1) + Math.floor((waveNumber - 1) * 0.7);
  const templates = [
    { name: "紅蓮の魔狼", element: "fire", hp: 160, phys: 34, spec: 14, pDef: 18, sDef: 14, spd: 28 },
    { name: "蒼氷の精霊", element: "water", hp: 150, phys: 14, spec: 38, pDef: 14, sDef: 24, spd: 32 },
    { name: "疾風のハーピー", element: "wind", hp: 145, phys: 30, spec: 22, pDef: 15, sDef: 16, spd: 42 },
    { name: "聖堂の石像兵", element: "light", hp: 230, phys: 36, spec: 28, pDef: 32, sDef: 28, spd: 18 },
    { name: "深淵の影騎士", element: "dark", hp: 210, phys: 44, spec: 36, pDef: 22, sDef: 22, spd: 35 }
  ];

  const count = Math.min(3, 1 + Math.floor((waveNumber + 1) / 2));
  const enemies = [];

  for (let i = 0; i < count; i++) {
    const tpl = templates[(waveNumber + i) % templates.length];
    const scale = 1 + (lv - 1) * 0.35;
    const maxHp = Math.round(tpl.hp * scale);
    enemies.push({
      uid: `enemy_${waveNumber}_${i}_${Date.now()}`,
      name: `${tpl.name} Lv.${lv}`,
      element: tpl.element,
      maxHp,
      currentHp: maxHp,
      stats: {
        physAtk: Math.round(tpl.phys * scale),
        specAtk: Math.round(tpl.spec * scale),
        physDef: Math.round(tpl.pDef * scale),
        specDef: Math.round(tpl.sDef * scale),
        speed: Math.round(tpl.spd + lv * 2)
      },
      tempModifiers: { physAtk: 1, specAtk: 1, physDef: 1, specDef: 1 },
      goldReward: Math.round(65 * scale),
      latestHitInfo: null
    });
  }

  return enemies;
}

/**
 * 出撃パーティーからバトル用の味方ユニット配列を構築
 */
function buildBattleAlliesFromParty() {
  const { saveData } = appState;
  const allies = [];

  for (const allyId of saveData.partyAllyIds || []) {
    const master = getAllyMasterById(allyId);
    if (!master) continue;
    const loadout = saveData.allyLoadouts?.[allyId] || {};
    const maxHp = master.baseStats.maxHp;

    allies.push({
      allyId: master.id,
      name: master.name,
      element: master.element,
      role: master.role,
      maxHp,
      currentHp: maxHp,
      baseStats: { ...master.baseStats },
      selectedSkills: loadout.selectedSkills || (master.skillPool || []).slice(0, 4),
      tempModifiers: { physAtk: 1, specAtk: 1, physDef: 1, specDef: 1, speed: 0 },
      latestHitInfo: null
    });
  }

  return allies;
}

/**
 * 新規ステージ出撃開始
 */
function startStageRun(stageConfig) {
  const allies = buildBattleAlliesFromParty();
  if (allies.length === 0) {
    alert("出撃パーティーに1人以上編成してください。");
    return;
  }

  const plannedActions = {};
  for (const a of allies) {
    plannedActions[a.allyId] = {
      skillId: a.selectedSkills[0] || "",
      targetEnemyUid: null,
      tempCardUids: []
    };
  }

  appState.runState = {
    stageConfig,
    waveNumber: 1,
    totalTurnsUsed: 0,
    earnedGold: 0,
    acquiredRunCards: [],
    selectedBattleAllyId: allies[0].allyId,
    inspectedHandCardUid: null,
    focusedHandIndex: 0,
    handPage: 0,
    handFilter: createDefaultCardFilter(),
    isPartyDrawerOpen: true,
    isLogViewOpen: false,
    plannedActions,
    battleState: {
      stageName: stageConfig.name,
      waveNumber: 1,
      totalWaves: stageConfig.waves,
      turn: 1,
      maxTurns: stageConfig.maxTurns,
      consumeCardLimitPerAlly: getCurrentTurnConsumeLimit(),
      status: "ongoing",
      allies,
      enemies: generateWaveEnemies(stageConfig, 1),
      logs: [{ type: "flip", text: `=== ${stageConfig.name} WAVE 1 開始！ ===` }],
      lastTurnActions: []
    }
  };

  enterBattleScreen();
}

/**
 * 中断していた戦闘を再開
 */
function resumeSuspendedBattle() {
  const restored = resumeSuspendedBattleRun();
  if (!restored) {
    alert("中断データが見つかりませんでした。");
    return;
  }
  enterBattleScreen();
}

function enterBattleScreen() {
  switchScreen("screen-battle", "バトル進行中");
  renderBattleScreen({
    onBattleSuspended: () => {
      switchScreen("screen-home", "拠点・出撃準備");
      renderHomeScreen(getHomeCallbacks());
    }
  });
}

/**
 * ウェーブ勝利後の処理（カードパック開封 → 全獲得）
 */
function handleWaveVictory() {
  const { saveData, runState } = appState;
  if (!runState) return;

  const luckLv = saveData.upgrades?.luckLevel || 0;
  const drawCount = getCurrentPackDrawCount();
  const packCards = generatePackCards(drawCount, luckLv);

  // 出たカードをすべて所持カード＆今回のラン獲得リストへ追加
  for (const card of packCards) {
    saveData.ownedCards.push(card);
    runState.acquiredRunCards.push(card);
  }
  persistSaveData();

  switchScreen("screen-pack", "WAVE CLEAR - パック全獲得");
  document.getElementById("pack-total-count").textContent = packCards.length;

  const container = document.getElementById("pack-cards-container");
  container.innerHTML = "";
  for (const cInst of packCards) {
    container.appendChild(createCardElement(cInst));
  }

  // パック獲得直後にその場で4部位装備・カード挿入を入れ替え可能
  renderPartySlotsEditor(document.getElementById("pack-party-editor"), true);
}

/**
 * パック画面から次へ進む（2ウェーブごとに中間ショップ、最終ウェーブならリザルト）
 */
function proceedAfterPack() {
  const { runState } = appState;
  if (!runState) return;

  const { stageConfig, waveNumber } = runState;

  if (stageConfig.waves !== Infinity && waveNumber >= stageConfig.waves) {
    openStageClearResult();
    return;
  }

  if (waveNumber % 2 === 0) {
    openIntermediateShop();
  } else {
    startNextWave(waveNumber + 1);
  }
}

/**
 * 次のウェーブを開始
 */
function startNextWave(nextWaveNum) {
  const { runState } = appState;
  const bs = runState.battleState;

  runState.waveNumber = nextWaveNum;
  bs.waveNumber = nextWaveNum;
  bs.status = "ongoing";
  bs.consumeCardLimitPerAlly = getCurrentTurnConsumeLimit();
  bs.enemies = generateWaveEnemies(runState.stageConfig, nextWaveNum);
  bs.lastTurnActions = [];
  bs.logs.push({ type: "flip", text: `=== WAVE ${nextWaveNum} 開始！ ===` });

  // 生存味方のHPを少し回復し一時バフをリセット
  for (const ally of bs.allies) {
    if (ally.currentHp > 0) {
      ally.currentHp = Math.min(ally.maxHp, ally.currentHp + Math.round(ally.maxHp * 0.25));
    }
    ally.tempModifiers = { physAtk: 1, specAtk: 1, physDef: 1, specDef: 1, speed: 0 };
    ally.latestHitInfo = null;
  }

  enterBattleScreen();
}

/**
 * 中間ショップ画面を開く（4大上限解放 ＋ 4部位装備 ＋ パック ＋ パーティー枠拡張）
 */
let currentShopStock = null;

function rollShopStock() {
  const luckLv = appState.saveData?.upgrades?.luckLevel || 0;
  currentShopStock = {
    equipments: [
      generateShopEquipment(luckLv),
      generateShopEquipment(luckLv),
      generateShopEquipment(luckLv)
    ],
    packPurchased: false
  };
}

function openIntermediateShop() {
  rollShopStock();
  switchScreen("screen-shop", "中間ショップ（上限解放・装備強化）");
  renderIntermediateShop();
}

function renderIntermediateShop() {
  const { saveData } = appState;
  if (!saveData.upgrades) saveData.upgrades = createDefaultUpgrades();
  const upg = saveData.upgrades;

  updateTopResourceHeader();

  // --- 0. 4大上限解放・運気強化パネルをショップ上部に自動生成 ---
  const shopGrid = document.querySelector("#screen-shop .shop-grid");
  let upgradeSection = document.getElementById("shop-upgrades-section");
  if (shopGrid && !upgradeSection) {
    upgradeSection = document.createElement("section");
    upgradeSection.id = "shop-upgrades-section";
    upgradeSection.className = "panel";
    upgradeSection.style.cssText =
      "margin-bottom:14px; border:1px solid #f59e0b; background:linear-gradient(135deg, rgba(30,41,59,0.95), rgba(45,27,18,0.85));";
    shopGrid.parentNode.insertBefore(upgradeSection, shopGrid);
  }

  if (upgradeSection) {
    const rates = getRarityDropRatesPercent(upg.luckLevel);
    const rateSummary = RARITY_ORDER.map(
      r => `${r}: <strong>${rates[r]}%</strong>`
    ).join(" / ");

    // ① 運気Lvコスト
    const luckMax = 10;
    const luckCost = 120 + upg.luckLevel * 90;

    // ② パック排出枚数増加コスト
    const curPackCount = getCurrentPackDrawCount();
    const packMax = 15;
    const packCost = 140 + upg.packDrawBonus * 100;

    // ③ 装備カード挿入枠上限解放コスト
    const curSockets = getMaxSocketsPerEquipment();
    const socketMax = 6;
    const socketCost = 160 + upg.equipSocketBonus * 120;

    // ④ 1ターン1キャラ消費枚数上限解放コスト（3 → 4 → 5 → 6 → 8 → 10 → ∞）
    const curConsume = getCurrentTurnConsumeLimit();
    const stepIdx = CONSUME_LIMIT_STEPS.indexOf(curConsume);
    const nextConsume =
      stepIdx !== -1 && stepIdx < CONSUME_LIMIT_STEPS.length - 1
        ? CONSUME_LIMIT_STEPS[stepIdx + 1]
        : null;
    const consumeCost = 150 + Math.max(0, stepIdx) * 110;

    upgradeSection.innerHTML = `
      <h3>✨ ショップ特別強化・上限解放（ゴールドで永続解放）</h3>
      <p class="sub-text" style="margin-bottom:8px;">
        現在のパック排出率: ${rateSummary}
        <br>※ <strong>UR</strong>は運気Lv.1以上、<strong>LR</strong>はLv.3以上、<strong>MYTHIC</strong>はLv.5以上で解禁されます。
      </p>
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:10px;">
        <!-- ① 運気強化 -->
        <div class="panel" style="padding:10px; background:#141a29;">
          <strong style="color:#fde047;">🍀 パック運気強化</strong>
          <div style="font-size:0.85rem; margin:4px 0;">現在: <strong>Lv.${upg.luckLevel}</strong> / Lv.${luckMax}</div>
          <div class="sub-text" style="margin:0 0 8px 0; font-size:0.74rem;">高レアリティ排出率アップ＆UR/LR/MYTHIC解禁</div>
          <button id="btn-upg-luck" class="btn btn-small btn-accent" ${upg.luckLevel >= luckMax || saveData.gold < luckCost ? "disabled" : ""}>
            ${upg.luckLevel >= luckMax ? "MAX到達" : `強化する (${luckCost} G)`}
          </button>
        </div>

        <!-- ② パック排出枚数増加 -->
        <div class="panel" style="padding:10px; background:#141a29;">
          <strong style="color:#6ee7b7;">📦 パック排出枚数増加</strong>
          <div style="font-size:0.85rem; margin:4px 0;">現在: <strong>${curPackCount} 枚</strong> / 最大 ${packMax} 枚</div>
          <div class="sub-text" style="margin:0 0 8px 0; font-size:0.74rem;">パック開封時に獲得できる枚数を+1枚増やす</div>
          <button id="btn-upg-pack-count" class="btn btn-small btn-primary" ${curPackCount >= packMax || saveData.gold < packCost ? "disabled" : ""}>
            ${curPackCount >= packMax ? "MAX到達" : `+1枚増やす (${packCost} G)`}
          </button>
        </div>

        <!-- ③ 装備カード挿入枠の上限解放 -->
        <div class="panel" style="padding:10px; background:#141a29;">
          <strong style="color:#7dd3fc;">💎 装備カード挿入枠解放</strong>
          <div style="font-size:0.85rem; margin:4px 0;">現在: <strong>${curSockets} 枠</strong> / 最大 ${socketMax} 枠</div>
          <div class="sub-text" style="margin:0 0 8px 0; font-size:0.74rem;">武器・兜・首飾・指輪のカード挿入上限+1</div>
          <button id="btn-upg-sockets" class="btn btn-small btn-primary" ${curSockets >= socketMax || saveData.gold < socketCost ? "disabled" : ""}>
            ${curSockets >= socketMax ? "MAX到達" : `+1枠解放 (${socketCost} G)`}
          </button>
        </div>

        <!-- ④ 1ターン消費枚数の上限解放 -->
        <div class="panel" style="padding:10px; background:#141a29;">
          <strong style="color:#f472b6;">⚡ 1ターン消費上限解放</strong>
          <div style="font-size:0.85rem; margin:4px 0;">
            現在: <strong>${curConsume === Infinity ? "無限 (∞)" : `${curConsume} 枚`}</strong>
            ${nextConsume !== null ? ` ➔ <strong>${nextConsume === Infinity ? "無限 (∞)" : `${nextConsume} 枚`}</strong>` : ""}
          </div>
          <div class="sub-text" style="margin:0 0 8px 0; font-size:0.74rem;">1キャラが毎ターン消費できる手札枚数を拡張</div>
          <button id="btn-upg-consume" class="btn btn-small btn-accent" ${nextConsume === null || saveData.gold < consumeCost ? "disabled" : ""}>
            ${nextConsume === null ? "無限(∞)解放済み" : `上限解放 (${consumeCost} G)`}
          </button>
        </div>
      </div>
    `;

    upgradeSection.querySelector("#btn-upg-luck")?.addEventListener("click", () => {
      if (upg.luckLevel >= luckMax || saveData.gold < luckCost) return;
      saveData.gold -= luckCost;
      upg.luckLevel += 1;
      persistSaveData();
      renderIntermediateShop();
    });

    upgradeSection.querySelector("#btn-upg-pack-count")?.addEventListener("click", () => {
      if (curPackCount >= packMax || saveData.gold < packCost) return;
      saveData.gold -= packCost;
      upg.packDrawBonus += 1;
      persistSaveData();
      render
