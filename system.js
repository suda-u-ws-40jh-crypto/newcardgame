// ==========================================
// system.js : ゲーム全体の司令塔（進行管理・UI描画・ショップ・セーブ管理）
// ==========================================

import {
  CARDS,
  ELEMENT_LABELS,
  CATEGORY_LABELS,
  getCardMaster,
  createCardInstance,
  resolveCard,
  generateCardPack,
  evaluateMultiplySign,
  createCardElement
} from "./card.js";

import {
  SKILLS,
  ALLIES,
  ENEMIES,
  getSkillMaster,
  getAllyMaster,
  createAllyState,
  changeCharacterSkill,
  formatStatsShort,
  getElementBadgeHtml
} from "./character.js";

import {
  WEAPONS,
  getWeaponMaster,
  createWeaponInstance,
  resolveWeapon,
  canInsertCardToWeapon,
  canEquipCardToCharacter,
  insertCardToWeapon,
  removeCardFromWeapon,
  collectCharacterAllCards,
  generateShopWeapons,
  formatWeaponStats
} from "./weapon.js";

import {
  calculateAllyProfile,
  initBattleState,
  executeBattleTurn,
  evaluateStageRank
} from "./battle.js";

// ==========================================
// 1. ステージマスターデータ（通常モード）
// ------------------------------------------
// 【ステージの追加方法】
// STAGES 配列の末尾に新しいオブジェクトを追記するだけで、
// 前のステージをクリアした際に自動で解放されるようになります。
// ※ 2ウェーブ終了ごとに自動で中間ショップが挟まります。
// ==========================================
export const STAGES = [
  {
    id: "stg_001",
    name: "第1章：灼熱の試練門",
    description: "格上の敵（強さ2倍）とマイナス乗算の基本を体感する最初のステージ。",
    waves: [
      { enemies: ["enm_flame_ogre"] },
      { enemies: ["enm_flame_ogre", "enm_storm_griffin"] },
      // ↑ ここで2ウェーブ突破 ➔ 自動で中間ショップへ！
      { enemies: ["enm_flame_ogre", "enm_abyss_siren"] }
    ],
    baseGoldReward: 150,
    dropWeaponIds: ["wpn_002", "wpn_003", "wpn_004"],
    carryOverLimit: 2, // クリア後に永久保存できる「持ちカード」枚数
    rankCriteria: { S: 5, A: 7, B: 9 }
  },
  {
    id: "stg_002",
    name: "第2章：蒼氷と疾風の回廊",
    description: "高速のグリフォンと高火力魔導セイレーンが立ちはだかる中級ステージ。",
    waves: [
      { enemies: ["enm_storm_griffin", "enm_abyss_siren"] },
      { enemies: ["enm_radiant_golem"] },
      // ↑ 2ウェーブ突破で中間ショップ
      { enemies: ["enm_abyss_siren", "enm_abyss_siren"] },
      { enemies: ["enm_storm_griffin", "enm_radiant_golem"] }
    ],
    baseGoldReward: 260,
    dropWeaponIds: ["wpn_005", "wpn_006", "wpn_007", "wpn_008"],
    carryOverLimit: 2,
    rankCriteria: { S: 7, A: 9, B: 12 }
  },
  {
    id: "stg_003",
    name: "第3章：虚無の魔王城",
    description: "全5ウェーブ・途中2回のショップを経て魔王ヴァルガスに挑む総力戦。",
    waves: [
      { enemies: ["enm_flame_ogre", "enm_radiant_golem"] },
      { enemies: ["enm_storm_griffin", "enm_storm_griffin"] },
      // ↑ 2ウェーブ突破（ショップ1回目）
      { enemies: ["enm_abyss_siren", "enm_radiant_golem"] },
      { enemies: ["enm_flame_ogre", "enm_abyss_siren", "enm_storm_griffin"] },
      // ↑ 4ウェーブ突破（ショップ2回目）
      { enemies: ["enm_demon_overlord"] }
    ],
    baseGoldReward: 450,
    dropWeaponIds: ["wpn_008", "wpn_009", "wpn_010", "wpn_011", "wpn_012"],
    carryOverLimit: 3,
    rankCriteria: { S: 9, A: 12, B: 15 }
  }
];

// ==========================================
// 2. セーブデータ＆ランタイム状態管理
// ==========================================
const SAVE_KEY = "negative_x_negative_save_v1";
const MAX_HOME_PARTY_SIZE = 3; // 拠点からの出撃上限（ショップ雇用で最大4人まで拡張）

let saveData = null;
let runState = null; // 出撃中（ステージ攻略中 / エンドレス中）の一時データ

function createDefaultSaveData() {
  // 初期解放キャラ（unlockCost === 0）
  const initialAllies = ALLIES.filter(a => a.unlockCost === 0);
  const allyStates = {};
  for (const ally of initialAllies) {
    allyStates[ally.id] = createAllyState(ally.id);
  }

  // 初期武器
  const w1 = createWeaponInstance("wpn_002");
  const w2 = createWeaponInstance("wpn_003");
  const w3 = createWeaponInstance("wpn_001");

  // 最初からマイナス乗算の符号反転（(-)×(-)＝(+)）を試せるスターターカード6枚
  const starterCardIds = ["crd_001", "crd_004", "crd_005", "crd_002", "crd_006", "crd_003"];
  const ownedCards = starterCardIds.map(id => createCardInstance(id));

  return {
    gold: 200,
    unlockedAllyIds: initialAllies.map(a => a.id),
    partyAllyIds: initialAllies.slice(0, MAX_HOME_PARTY_SIZE).map(a => a.id),
    allyStates,
    ownedWeapons: [w1, w2, w3].filter(Boolean),
    ownedCards, // 所持上限無限
    stageRecords: {}, // { [stageId]: { cleared: true, bestRank: "S" } }
    endlessBestWave: 0
  };
}

function loadSaveData() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) {
      saveData = createDefaultSaveData();
      persistSaveData();
      return;
    }
    const parsed = JSON.parse(raw);
    saveData = {
      ...createDefaultSaveData(),
      ...parsed
    };
  } catch (e) {
    console.warn("セーブデータの読み込みに失敗したため初期化します:", e);
    saveData = createDefaultSaveData();
  }
}

function persistSaveData() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(saveData));
  } catch (e) {
    console.warn("セーブ保存エラー:", e);
  }
  updateHeaderUI();
}

// ==========================================
// 3. 起動時マスターデータ整合性チェック（拡張時のミス防止）
// ==========================================
function validateMasterData() {
  for (const stage of STAGES) {
    for (const wave of stage.waves) {
      for (const eId of wave.enemies) {
        if (!ENEMIES[eId]) {
          console.error(`[データ警告] ステージ ${stage.id} に未定義の敵ID "${eId}" があります`);
        }
      }
    }
    for (const wId of stage.dropWeaponIds || []) {
      if (!getWeaponMaster(wId)) {
        console.error(`[データ警告] ステージ ${stage.id} に未定義の武器ID "${wId}" があります`);
      }
    }
  }
  for (const ally of ALLIES) {
    for (const sId of ally.learnableSkills) {
      if (!SKILLS[sId]) {
        console.error(`[データ警告] キャラ ${ally.id} に未定義の技ID "${sId}" があります`);
      }
    }
  }
}

// ==========================================
// 4. 画面切り替え＆共通ヘッダー更新
// ==========================================
function showScreen(screenId, badgeText) {
  document.querySelectorAll(".screen").forEach(el => el.classList.remove("active"));
  const target = document.getElementById(screenId);
  if (target) target.classList.add("active");

  if (badgeText) {
    document.getElementById("mode-badge").textContent = badgeText;
  }
  updateHeaderUI();
}

function updateHeaderUI() {
  document.getElementById("player-gold").textContent = saveData.gold.toLocaleString();
  document.getElementById("total-cards-count").textContent = saveData.ownedCards.length.toLocaleString();
}

// ==========================================
// 5. 画面1：拠点（ステージ選択・編成・仲間解放・無限倉庫）
// ==========================================
function renderHomeScreen() {
  showScreen("screen-home", "拠点・出撃準備");
  renderStageList();
  renderPartyEditor("party-slots", false);
  renderAllyRoster();
  renderOwnedCardsWarehouse();
}

function renderStageList() {
  const container = document.getElementById("stage-list");
  container.innerHTML = "";

  STAGES.forEach((stage, index) => {
    const prevStage = index > 0 ? STAGES[index - 1] : null;
    const isUnlocked = index === 0 || Boolean(saveData.stageRecords[prevStage.id]?.cleared);
    const record = saveData.stageRecords[stage.id];

    const item = document.createElement("div");
    item.className = `stage-item ${isUnlocked ? "" : "stage-locked"}`;

    const rankHtml = record?.bestRank
      ? `<span class="stage-rank-badge">最高評価: ${record.bestRank}</span>`
      : "";

    item.innerHTML = `
      <div>
        <div>
          <strong>${stage.name}</strong>
          ${rankHtml}
        </div>
        <p class="sub-text" style="margin: 4px 0;">${stage.description}</p>
        <div class="sub-text" style="margin: 0;">
          全 ${stage.waves.length} ウェーブ ／ 持ち帰りカード枠: <strong>${stage.carryOverLimit}枚</strong> ／ 基本報酬: ${stage.baseGoldReward}G
        </div>
      </div>
      <div>
        <button class="btn ${isUnlocked ? "btn-primary" : ""}" ${isUnlocked ? "" : "disabled"}>
          ${isUnlocked ? "出撃する" : "未解放"}
        </button>
      </div>
    `;

    if (isUnlocked) {
      item.querySelector("button").addEventListener("click", () => startNormalStage(stage));
    }
    container.appendChild(item);
  });

  // エンドレス自己ベスト表示の反映
  const endlessBtn = document.getElementById("btn-start-endless");
  endlessBtn.textContent =
    saveData.endlessBestWave > 0
      ? `エンドレス出撃 (最高 ${saveData.endlessBestWave} WAVE)`
      : "エンドレス出撃";
}

/**
 * パーティー編成＆装備カスタマイズUI（拠点画面とパック開封画面で共通利用）
 */
function renderPartyEditor(containerId, isDuringRun = false) {
  const container = document.getElementById(containerId);
  container.innerHTML = "";

  const activePartyIds = isDuringRun ? runState.partyAllyIds : saveData.partyAllyIds;

  if (activePartyIds.length === 0) {
    container.innerHTML = `<p class="sub-text">パーティーメンバーがいません。右の「仲間解放・控え」から編成してください。</p>`;
    return;
  }

  for (const allyId of activePartyIds) {
    const allyState = saveData.allyStates[allyId];
    const allyMaster = getAllyMaster(allyId);
    if (!allyState || !allyMaster) continue;

    const profile = calculateAllyProfile(allyState, saveData.ownedWeapons, saveData.ownedCards);
    const weaponInst = saveData.ownedWeapons.find(w => w.uid === allyState.equippedWeaponUid) || null;
    const weaponMaster = resolveWeapon(weaponInst);

    // マイナス乗算の現在状態バッジ
    let signHtml = "";
    if (profile.signState.multiplyCount > 0) {
      if (profile.signState.isFlippedPositive) {
        signHtml = `<span class="sign-badge sign-positive-flipped">負乗算反転: +${profile.signState.multiplier}倍!</span>`;
      } else {
        signHtml = `<span class="sign-badge sign-negative">負乗算(奇数): ${profile.signState.multiplier}倍 [注意]</span>`;
      }
    }

    // 属性一致ボーナス表示
    const synergyTags = [];
    if (profile.synergy.weaponMatched) synergyTags.push("武器属性一致");
    if (profile.synergy.matchedCardCount > 0) synergyTags.push(`カード一致×${profile.synergy.matchedCardCount}`);
    if (profile.synergy.isTripleResonance) synergyTags.push("★三重共鳴");

    const card = document.createElement("div");
    card.className = "unit-card";
    card.innerHTML = `
      <div class="unit-header">
        <div>
          ${getElementBadgeHtml(allyMaster.element)}
          <span class="unit-name">${allyMaster.name}</span>
        </div>
        ${!isDuringRun ? `<button class="btn btn-small btn-danger btn-remove-party">外す</button>` : ""}
      </div>

      <div style="margin-bottom: 6px; display: flex; gap: 6px; flex-wrap: wrap;">
        ${signHtml}
        ${synergyTags.length > 0 ? `<span class="synergy-match">${synergyTags.join(" / ")} (火力×${profile.synergy.synergyMultiplier})</span>` : ""}
      </div>

      <div class="stat-grid">
        <div>HP: <strong>${profile.stats.hp}</strong></div>
        <div>物攻: <strong>${profile.stats.physAtk}</strong></div>
        <div>物防: <strong>${profile.stats.physDef}</strong></div>
        <div>特攻: <strong>${profile.stats.specAtk}</strong></div>
        <div>特防: <strong>${profile.stats.specDef}</strong></div>
        <div>速度: <strong>${profile.stats.speed}</strong></div>
      </div>

      <!-- 武器スロット -->
      <div class="slot-section">
        <strong>装備武器:</strong>
        <div class="slot-box btn-equip-weapon">
          <span>${weaponMaster ? `${weaponMaster.name} (${ELEMENT_LABELS[weaponMaster.element]})` : "未装備（クリックして選択）"}</span>
          <span class="sub-text" style="margin:0;">変更</span>
        </div>
        <div class="weapon-card-slots"></div>
      </div>

      <!-- キャラ専用/汎用カードスロット -->
      <div class="slot-section">
        <strong>キャラ持ちカード (${allyState.equippedCardUids.length}/${allyMaster.cardSlots}枠):</strong>
        <div class="char-card-slots"></div>
      </div>

      <!-- 4つの技（スキル） -->
      <div class="slot-section">
        <strong>セット中の技（クリックで変更）:</strong>
        <div class="skill-btn-grid">
          ${[0, 1, 2, 3]
            .map(idx => {
              const sId = allyState.selectedSkills[idx];
              const sk = getSkillMaster(sId);
              return `<button class="skill-choice-btn btn-change-skill" data-slot="${idx}">
                ${idx + 1}. ${sk ? sk.name : "未設定"}
              </button>`;
            })
            .join("")}
        </div>
      </div>
    `;

    // パーティーから外すボタン（拠点のみ）
    if (!isDuringRun) {
      card.querySelector(".btn-remove-party")?.addEventListener("click", () => {
        saveData.partyAllyIds = saveData.partyAllyIds.filter(id => id !== allyId);
        persistSaveData();
        renderPartyEditor(containerId, isDuringRun);
        renderAllyRoster();
      });
    }

    // 武器変更モーダル
    card.querySelector(".btn-equip-weapon").addEventListener("click", () => {
      openWeaponSelectModal(allyId, () => renderPartyEditor(containerId, isDuringRun));
    });

    // 武器内カードスロット描画
    const wSlotContainer = card.querySelector(".weapon-card-slots");
    if (weaponInst && weaponMaster) {
      for (let sIdx = 0; sIdx < weaponMaster.slots; sIdx++) {
        const cUid = weaponInst.insertedCardUids[sIdx];
        const cInst = saveData.ownedCards.find(c => c.uid === cUid);
        const cMaster = resolveCard(cInst);

        const slotDiv = document.createElement("div");
        slotDiv.className = "slot-box";
        slotDiv.style.marginLeft = "10px";
        slotDiv.innerHTML = cMaster
          ? `<span>[武器枠${sIdx + 1}] ${cMaster.name} (${ELEMENT_LABELS[cMaster.element]})</span><span style="color:#f43f5e;">外す</span>`
          : `<span class="sub-text" style="margin:0;">[武器枠${sIdx + 1}] 空き（武器専用/汎用カードを挿入）</span><span>＋</span>`;

        slotDiv.addEventListener("click", () => {
          if (cMaster) {
            removeCardFromWeapon(weaponInst, sIdx);
            persistSaveData();
            renderPartyEditor(containerId, isDuringRun);
            renderOwnedCardsWarehouse();
          } else {
            openCardSelectModal({
              title: `${weaponMaster.name} に挿入するカードを選択`,
              filterFn: cardM => canInsertCardToWeapon(cardM, weaponInst),
              onSelect: pickedInst => {
                insertCardToWeapon(weaponInst, pickedInst.uid, resolveCard(pickedInst));
                persistSaveData();
                renderPartyEditor(containerId, isDuringRun);
                renderOwnedCardsWarehouse();
              }
            });
          }
        });
        wSlotContainer.appendChild(slotDiv);
      }
    }

    // キャラクター持ちカードスロット描画
    const cSlotContainer = card.querySelector(".char-card-slots");
    for (let cIdx = 0; cIdx < allyMaster.cardSlots; cIdx++) {
      const cUid = allyState.equippedCardUids[cIdx];
      const cInst = saveData.ownedCards.find(c => c.uid === cUid);
      const cMaster = resolveCard(cInst);

      const slotDiv = document.createElement("div");
      slotDiv.className = "slot-box";
      slotDiv.innerHTML = cMaster
        ? `<span>[キャラ枠${cIdx + 1}] ${cMaster.name} (${ELEMENT_LABELS[cMaster.element]})</span><span style="color:#f43f5e;">外す</span>`
        : `<span class="sub-text" style="margin:0;">[キャラ枠${cIdx + 1}] 空き（キャラ専用/汎用カードを装備）</span><span>＋</span>`;

      slotDiv.addEventListener("click", () => {
        if (cMaster) {
          allyState.equippedCardUids.splice(cIdx, 1);
          persistSaveData();
          renderPartyEditor(containerId, isDuringRun);
          renderOwnedCardsWarehouse();
        } else {
          openCardSelectModal({
            title: `${allyMaster.name} に持たせるカードを選択`,
            filterFn: cardM => canEquipCardToCharacter(cardM, allyState, allyMaster),
            onSelect: pickedInst => {
              allyState.equippedCardUids.push(pickedInst.uid);
              persistSaveData();
              renderPartyEditor(containerId, isDuringRun);
              renderOwnedCardsWarehouse();
            }
          });
        }
      });
      cSlotContainer.appendChild(slotDiv);
    }

    // 4つの技変更ボタン
    card.querySelectorAll(".btn-change-skill").forEach(btn => {
      btn.addEventListener("click", () => {
        const slotIdx = Number(btn.dataset.slot);
        openSkillSelectModal(allyId, slotIdx, () => renderPartyEditor(containerId, isDuringRun));
      });
    });

    container.appendChild(card);
  }
}

/**
 * 仲間解放・控えリスト描画
 */
function renderAllyRoster() {
  const container = document.getElementById("ally-roster-list");
  container.innerHTML = "";

  for (const ally of ALLIES) {
    const isUnlocked = saveData.unlockedAllyIds.includes(ally.id);
    const inParty = saveData.partyAllyIds.includes(ally.id);

    const row = document.createElement("div");
    row.className = "stage-item";
    row.innerHTML = `
      <div>
        <div>
          ${getElementBadgeHtml(ally.element)}
          <strong>${ally.name}</strong>
        </div>
        <div class="sub-text" style="margin: 4px 0 0 0;">
          ${formatStatsShort(ally.baseStats)} ／ カード枠:${ally.cardSlots}
        </div>
      </div>
      <div>
        ${
          !isUnlocked
            ? `<button class="btn btn-accent btn-unlock" ${saveData.gold < ally.unlockCost ? "disabled" : ""}>解放 (${ally.unlockCost}G)</button>`
            : inParty
            ? `<span class="badge">編成中</span>`
            : `<button class="btn btn-primary btn-join" ${saveData.partyAllyIds.length >= MAX_HOME_PARTY_SIZE ? "disabled" : ""}>編成へ</button>`
        }
      </div>
    `;

    // 仲間解放処理
    row.querySelector(".btn-unlock")?.addEventListener("click", () => {
      if (saveData.gold < ally.unlockCost) return;
      saveData.gold -= ally.unlockCost;
      saveData.unlockedAllyIds.push(ally.id);
      saveData.allyStates[ally.id] = createAllyState(ally.id);
      persistSaveData();
      renderAllyRoster();
    });

    // パーティー加入処理
    row.querySelector(".btn-join")?.addEventListener("click", () => {
      if (saveData.partyAllyIds.length >= MAX_HOME_PARTY_SIZE) return;
      saveData.partyAllyIds.push(ally.id);
      persistSaveData();
      renderPartyEditor("party-slots", false);
      renderAllyRoster();
    });

    container.appendChild(row);
  }
}

/**
 * 無限持ちカード倉庫描画
 */
function renderOwnedCardsWarehouse() {
  const container = document.getElementById("owned-cards-list");
  container.innerHTML = "";

  const catFilter = document.getElementById("filter-card-category").value;
  const elemFilter = document.getElementById("filter-card-element").value;
  const equippedUids = getAllEquippedCardUids();

  const filtered = saveData.ownedCards.filter(inst => {
    const m = resolveCard(inst);
    if (!m) return false;
    if (catFilter !== "all" && m.category !== catFilter) return false;
    if (elemFilter !== "all" && m.element !== elemFilter) return false;
    return true;
  });

  if (filtered.length === 0) {
    container.innerHTML = `<p class="sub-text">該当する所持カードがありません。</p>`;
    return;
  }

  for (const inst of filtered) {
    const isEquipped = equippedUids.includes(inst.uid);
    const el = createCardElement(inst, {
      extraBadge: isEquipped ? "装備中" : ""
    });
    container.appendChild(el);
  }
}

function getAllEquippedCardUids() {
  const uids = [];
  for (const w of saveData.ownedWeapons) {
    uids.push(...(w.insertedCardUids || []));
  }
  for (const aState of Object.values(saveData.allyStates)) {
    uids.push(...(aState.equippedCardUids || []));
  }
  return uids;
}

// ==========================================
// 6. 出撃開始処理（通常モード / エンドレスモード）
// ==========================================
function ensureCanSortie() {
  if (saveData.partyAllyIds.length === 0) {
    alert("出撃するには1人以上パーティーに編成してください！");
    return false;
  }
  return true;
}

function startNormalStage(stage) {
  if (!ensureCanSortie()) return;

  runState = {
    mode: "normal",
    stage,
    currentWaveIndex: 0, // 0始まり
    totalTurnsUsed: 0,
    earnedGold: 0,
    stageObtainedCards: [], // このステージ中に獲得したカードインスタンス（クリア後持ち帰り候補）
    partyAllyIds: [...saveData.partyAllyIds],
    battleState: null,
    plannedActions: {}
  };

  launchCurrentWaveBattle();
}

function startEndlessMode() {
  if (!ensureCanSortie()) return;

  runState = {
    mode: "endless",
    stage: {
      id: "endless",
      name: "エンドレス深淵",
      carryOverLimit: 0
    },
    currentWaveIndex: 0,
    totalTurnsUsed: 0,
    earnedGold: 0,
    stageObtainedCards: [],
    partyAllyIds: [...saveData.partyAllyIds],
    battleState: null,
    plannedActions: {}
  };

  launchCurrentWaveBattle();
}

/**
 * 現在のウェーブのバトルを開始する
 */
function launchCurrentWaveBattle() {
  const waveNumber = runState.currentWaveIndex + 1;
  const isEndless = runState.mode === "endless";

  // 敵編成とスケーリング決定
  let enemyIds = [];
  let enemyScale = 1.0;

  if (!isEndless) {
    const waveDef = runState.stage.waves[runState.currentWaveIndex];
    enemyIds = [...waveDef.enemies];
    enemyScale = 1.0;
  } else {
    // エンドレスモード：ウェーブが進むごとに敵の数と強さ倍率が上昇
    const allEnemyKeys = Object.keys(ENEMIES);
    const enemyCount = Math.min(3, 1 + Math.floor((waveNumber - 1) / 3));
    for (let i = 0; i < enemyCount; i++) {
      // 5ウェーブごとにボスが出現
      if (waveNumber % 5 === 0 && i === 0) {
        enemyIds.push("enm_demon_overlord");
      } else {
        const normalPool = allEnemyKeys.filter(k => k !== "enm_demon_overlord");
        enemyIds.push(normalPool[Math.floor(Math.random() * normalPool.length)]);
      }
    }
    enemyScale = 1.0 + (waveNumber - 1) * 0.18;
  }

  // エンドレスモードでは「1バトルで消費できるカード上限」がウェーブごとに増加！
  const consumeCardLimit = isEndless
    ? 2 + Math.floor((waveNumber - 1) / 2)
    : 3;

  const partyStates = runState.partyAllyIds
    .map(id => saveData.allyStates[id])
    .filter(Boolean);

  runState.battleState = initBattleState({
    stageName: runState.stage.name,
    waveNumber,
    totalWaves: isEndless ? Infinity : runState.stage.waves.length,
    isEndless,
    consumeCardLimit,
    partyStates,
    ownedWeapons: saveData.ownedWeapons,
    ownedCards: saveData.ownedCards,
    enemyIds,
    enemyScale
  });

  // 各味方のデフォルト行動プロットを初期化
  runState.plannedActions = {};
  for (const ally of runState.battleState.allies) {
    runState.plannedActions[ally.allyId] = {
      skillId: ally.selectedSkills[0],
      targetEnemyUid: runState.battleState.enemies[0]?.uid || null,
      tempCardUid: null
    };
  }

  showScreen(
    "screen-battle",
    isEndless ? `エンドレス WAVE ${waveNumber}` : `${runState.stage.name}`
  );
  renderBattleScreen();
}

// ==========================================
// 7. 画面2：バトル描画＆ターン実行
// ==========================================
function renderBattleScreen() {
  const bs = runState.battleState;
  if (!bs) return;

  document.getElementById("battle-stage-name").textContent = bs.stageName;
  document.getElementById("battle-wave-info").textContent =
    bs.totalWaves === Infinity
      ? `WAVE ${bs.waveNumber} (∞)`
      : `WAVE ${bs.waveNumber} / ${bs.totalWaves}`;
  document.getElementById("battle-turn-count").textContent = `${bs.turn} / ${bs.maxTurns}`;

  // 消費カード上限表示（エンドレスモード時は強調表示）
  const limitBox = document.getElementById("endless-limit-box");
  limitBox.classList.remove("hidden");
  const plannedTempCount = Object.values(runState.plannedActions).filter(p => p.tempCardUid).length;
  document.getElementById("battle-consume-used").textContent = bs.consumedCardsCount + plannedTempCount;
  document.getElementById("battle-consume-max").textContent = bs.consumeCardLimit;

  // --- 敵フィールド描画 ---
  const enemyField = document.getElementById("enemy-field");
  enemyField.innerHTML = "";
  for (const enemy of bs.enemies) {
    const hpPct = Math.max(0, Math.round((enemy.currentHp / enemy.maxHp) * 100));
    const el = document.createElement("div");
    el.className = `unit-card ${enemy.currentHp <= 0 ? "unit-dead" : ""}`;
    el.innerHTML = `
      <div class="unit-header">
        <div>
          ${getElementBadgeHtml(enemy.element)}
          <span class="unit-name">${enemy.name}</span>
        </div>
        <span class="sub-text" style="margin:0;">速度: ${enemy.stats.speed}</span>
      </div>
      <div class="hp-bar-bg">
        <div class="hp-bar-fill enemy-hp" style="width: ${hpPct}%;"></div>
      </div>
      <div style="font-size:0.82rem; display:flex; justify-content:space-between;">
        <span>HP: <strong>${enemy.currentHp}</strong> / ${enemy.maxHp}</span>
        <span>物攻:${Math.round(enemy.stats.physAtk * enemy.tempModifiers.physAtk)} / 特攻:${Math.round(enemy.stats.specAtk * enemy.tempModifiers.specAtk)}</span>
      </div>
    `;
    enemyField.appendChild(el);
  }

  // --- 味方フィールド描画 ---
  const allyField = document.getElementById("ally-field");
  allyField.innerHTML = "";
  for (const ally of bs.allies) {
    const hpPct = Math.max(0, Math.round((ally.currentHp / ally.maxHp) * 100));
    const plan = runState.plannedActions[ally.allyId] || {};
    const tempCard = plan.tempCardUid ? resolveCard(saveData.ownedCards.find(c => c.uid === plan.tempCardUid)) : null;

    // 一時消費カードを含めたリアルタイム符号プレビュー
    let previewMult = ally.signState.multiplier;
    let previewCount = ally.signState.multiplyCount;
    if (tempCard && tempCard.minus?.type === "multiply") {
      previewMult = Math.round(previewMult * tempCard.minus.value * 1000) / 1000;
      previewCount++;
    }

    let signBadge = "";
    if (previewCount > 0) {
      if (previewMult > 0) {
        signBadge = `<span class="sign-badge sign-positive-flipped">符号反転: +${previewMult}倍</span>`;
      } else {
        signBadge = `<span class="sign-badge sign-negative">負符号: ${previewMult}倍(危険)</span>`;
      }
    }

    const el = document.createElement("div");
    el.className = `unit-card ${ally.currentHp <= 0 ? "unit-dead" : ""}`;
    el.innerHTML = `
      <div class="unit-header">
        <div>
          ${getElementBadgeHtml(ally.element)}
          <span class="unit-name">${ally.name}</span>
        </div>
        ${signBadge}
      </div>
      <div class="hp-bar-bg">
        <div class="hp-bar-fill" style="width: ${hpPct}%;"></div>
      </div>
      <div style="font-size:0.82rem; display:flex; justify-content:space-between;">
        <span>HP: <strong>${ally.currentHp}</strong> / ${ally.maxHp}</span>
        <span>速度: <strong>${ally.stats.speed}</strong> ／ 一致倍率: ×${ally.synergy.synergyMultiplier}</span>
      </div>
    `;
    allyField.appendChild(el);
  }

  // --- 行動プロットUI描画 ---
  renderCommandSelectors();

  // --- バトルログ描画 ---
  const logBox = document.getElementById("battle-log");
  logBox.innerHTML = "";
  for (const entry of bs.logs) {
    const div = document.createElement("div");
    div.className = `log-entry ${entry.type === "flip" ? "log-flip" : entry.type === "damage" ? "log-damage" : entry.type === "heal" ? "log-heal" : ""}`;
    div.textContent = entry.text;
    logBox.appendChild(div);
  }
  logBox.scrollTop = logBox.scrollHeight;
}

function renderCommandSelectors() {
  const bs = runState.battleState;
  const container = document.getElementById("command-selectors");
  container.innerHTML = "";

  const livingEnemies = bs.enemies.filter(e => e.currentHp > 0);
  const equippedUids = getAllEquippedCardUids();
  const plannedTempUids = Object.values(runState.plannedActions)
    .map(p => p.tempCardUid)
    .filter(Boolean);

  // 未装備の手持ちカード（消費カード候補）
  const availableConsumableCards = saveData.ownedCards.filter(
    c => !equippedUids.includes(c.uid)
  );

  for (const ally of bs.allies) {
    const card = document.createElement("div");
    card.className = `command-card ${ally.currentHp <= 0 ? "unit-dead" : ""}`;

    if (ally.currentHp <= 0) {
      card.innerHTML = `<strong>${ally.name}</strong><p class="sub-text">戦闘不能</p>`;
      container.appendChild(card);
      continue;
    }

    const plan = runState.plannedActions[ally.allyId];
    const selectedSkill = getSkillMaster(plan.skillId);
    const needsSingleTarget = selectedSkill && (selectedSkill.target === "enemy");

    // 4つの技ボタン
    const skillButtonsHtml = ally.selectedSkills
      .map(sId => {
        const sk = getSkillMaster(sId);
        if (!sk) return "";
        const activeCls = plan.skillId === sId ? "active" : "";
        return `<button class="skill-choice-btn ${activeCls}" data-skill="${sId}" title="${sk.description}">
          ${sk.name}
        </button>`;
      })
      .join("");

    // ターゲット選択（単体技の場合）
    const targetSelectHtml = needsSingleTarget
      ? `<div style="margin-top:6px; font-size:0.8rem;">
          対象:
          <select class="target-select" style="background:#141923; color:#fff; border:1px solid #323d54; border-radius:4px; padding:2px 6px;">
            ${livingEnemies
              .map(
                e =>
                  `<option value="${e.uid}" ${plan.targetEnemyUid === e.uid ? "selected" : ""}>${e.name} (HP:${e.currentHp})</option>`
              )
              .join("")}
          </select>
        </div>`
      : "";

    // 消費カード選択プルダウン
    const canPickMore =
      bs.consumedCardsCount + plannedTempUids.length < bs.consumeCardLimit;

    const cardOptionsHtml = availableConsumableCards
      .filter(c => c.uid === plan.tempCardUid || !plannedTempUids.includes(c.uid))
      .map(c => {
        const m = resolveCard(c);
        const signNote = m.minus.type === "multiply" ? ` [負乗算×${m.minus.value}]` : "";
        return `<option value="${c.uid}" ${plan.tempCardUid === c.uid ? "selected" : ""}>
          ${m.name} (${ELEMENT_LABELS[m.element]})${signNote}
        </option>`;
      })
      .join("");

    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <strong>${ally.name}</strong>
        <span class="sub-text" style="margin:0;">速度 ${ally.stats.speed}</span>
      </div>
      <div class="skill-btn-grid">${skillButtonsHtml}</div>
      ${targetSelectHtml}
      <div style="margin-top:8px; font-size:0.8rem;">
        消費カード(任意):
        <select class="consume-card-select" style="width:100%; margin-top:3px; background:#141923; color:#fff; border:1px solid #323d54; border-radius:4px; padding:4px;" ${!plan.tempCardUid && !canPickMore ? "disabled" : ""}>
          <option value="">-- 使用しない --</option>
          ${cardOptionsHtml}
        </select>
      </div>
    `;

    // 技選択イベント
    card.querySelectorAll(".skill-choice-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        plan.skillId = btn.dataset.skill;
        renderBattleScreen();
      });
    });

    // ターゲット変更イベント
    card.querySelector(".target-select")?.addEventListener("change", e => {
      plan.targetEnemyUid = e.target.value;
    });

    // 消費カード選択イベント
    card.querySelector(".consume-card-select")?.addEventListener("change", e => {
      plan.tempCardUid = e.target.value || null;
      renderBattleScreen();
    });

    container.appendChild(card);
  }
}

function handleExecuteTurn() {
  const bs = runState.battleState;
  if (!bs || bs.status !== "ongoing") return;

  // 消費カードの実体解決＆インベントリからの消費処理
  const resolvedPlans = {};
  for (const [allyId, plan] of Object.entries(runState.plannedActions)) {
    let tempCardObj = null;
    if (plan.tempCardUid) {
      const idx = saveData.ownedCards.findIndex(c => c.uid === plan.tempCardUid);
      if (idx !== -1) {
        tempCardObj = saveData.ownedCards[idx];
        saveData.ownedCards.splice(idx, 1); // 消費カードは使用すると無くなる
        bs.consumedCardsCount += 1;
      }
    }
    resolvedPlans[allyId] = {
      skillId: plan.skillId,
      targetEnemyUid: plan.targetEnemyUid,
      tempCardObj
    };
    // 次のターン用に一時選択をリセット
    plan.tempCardUid = null;
  }

  persistSaveData();

  // 1ターン実行
  executeBattleTurn(bs, resolvedPlans);
  renderBattleScreen();

  // 勝敗・タイムアウト後の遷移
  if (bs.status === "victory") {
    runState.totalTurnsUsed += bs.turn;
    const waveGold = bs.enemies.reduce((sum, e) => sum + (e.goldReward || 50), 0);
    runState.earnedGold += waveGold;
    saveData.gold += waveGold;
    persistSaveData();

    setTimeout(() => {
      openWaveClearPackScreen();
    }, 650);
  } else if (bs.status === "defeat" || bs.status === "timeout") {
    setTimeout(() => {
      openResultScreen(false);
    }, 750);
  }
}

// ==========================================
// 8. 画面3：ウェーブクリア・カードパック開封（10枚中7枚ピック）
// ==========================================
let currentPackState = null;

function openWaveClearPackScreen(customPackSize = null, customPickLimit = null, returnToShopAfter = false) {
  const waveNumber = runState.currentWaveIndex + 1;
  const isEndless = runState.mode === "endless";

  // 通常：10枚封入から7枚選択 ／ エンドレス：ウェーブごとに封入数・選択数が増加！
  const packSize =
    customPackSize ?? (isEndless ? 10 + Math.floor((waveNumber - 1) / 2) * 2 : 10);
  const pickLimit =
    customPickLimit ?? (isEndless ? 7 + Math.floor((waveNumber - 1) / 2) : 7);

  const packCards = generateCardPack(packSize, Math.floor(waveNumber / 2));

  currentPackState = {
    cards: packCards,
    selectedUids: new Set(),
    pickLimit,
    returnToShopAfter
  };

  showScreen("screen-pack", "カードパック開封");
  renderPackScreen();
}

function renderPackScreen() {
  const ps = currentPackState;
  document.getElementById("pack-pick-max").textContent = ps.pickLimit;
  document.getElementById("pack-pick-remaining").textContent =
    ps.pickLimit - ps.selectedUids.size;

  const grid = document.getElementById("pack-cards-container");
  grid.innerHTML = "";

  for (const cardInst of ps.cards) {
    const isSelected = ps.selectedUids.has(cardInst.uid);
    const el = createCardElement(cardInst, {
      selected: isSelected,
      extraBadge: isSelected ? "獲得予定" : "",
      onClick: () => {
        if (ps.selectedUids.has(cardInst.uid)) {
          ps.selectedUids.delete(cardInst.uid);
        } else {
          if (ps.selectedUids.size >= ps.pickLimit) {
            alert(`選択できるのは最大 ${ps.pickLimit} 枚までです！`);
            return;
          }
          ps.selectedUids.add(cardInst.uid);
        }
        renderPackScreen();
      }
    });
    grid.appendChild(el);
  }

  // ウェーブ間の装備・カード差し替えUIも同時描画
  renderPartyEditor("pack-party-editor", true);
}

function handleFinishPackSelection() {
  const ps = currentPackState;
  if (!ps) return;

  // 選んだカードを所持カードへ追加
  for (const cardInst of ps.cards) {
    if (ps.selectedUids.has(cardInst.uid)) {
      saveData.ownedCards.push(cardInst);
      runState.stageObtainedCards.push(cardInst);
    }
  }
  persistSaveData();

  // ショップ内パック購入からの開封だった場合はショップへ戻る
  if (ps.returnToShopAfter) {
    currentPackState = null;
    openIntermediateShopScreen();
    return;
  }

  currentPackState = null;
  const completedWaveNum = runState.currentWaveIndex + 1;
  runState.currentWaveIndex += 1;

  // 通常モードで全ウェーブクリアしたらリザルトへ
  if (
    runState.mode === "normal" &&
    runState.currentWaveIndex >= runState.stage.waves.length
  ) {
    openResultScreen(true);
    return;
  }

  // 2ウェーブごとに中間ショップを挟む！
  if (completedWaveNum % 2 === 0) {
    openIntermediateShopScreen();
  } else {
    launchCurrentWaveBattle();
  }
}

// ==========================================
// 9. 画面4：2ウェーブごとの中間ショップ
// ==========================================
let currentShopState = null;

function openIntermediateShopScreen() {
  const waveNum = runState.currentWaveIndex;
  currentShopState = {
    rerollCost: 50,
    weapons: generateShopWeapons(3, waveNum),
    packs: [
      { id: "pack_std", name: "標準カードパック (10枚開封/7枚選択)", size: 10, pick: 7, price: 120 },
      { id: "pack_hi", name: "増量カードパック (14枚開封/9枚選択)", size: 14, pick: 9, price: 220 }
    ],
    mercenaries: pickShopMercenaries(2)
  };

  showScreen("screen-shop", "中間ショップ");
  renderShopScreen();
}

function pickShopMercenaries(count = 2) {
  const candidates = ALLIES.filter(a => !runState.partyAllyIds.includes(a.id));
  const pool = candidates.length > 0 ? candidates : ALLIES;
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}

function renderShopScreen() {
  const ss = currentShopState;
  document.getElementById("reroll-cost").textContent = ss.rerollCost;
  const rerollBtn = document.getElementById("btn-shop-reroll");
  rerollBtn.disabled = saveData.gold < ss.rerollCost;

  // 1. 武器購入リスト
  const wList = document.getElementById("shop-weapons-list");
  wList.innerHTML = "";
  ss.weapons.forEach((wpn, idx) => {
    const row = document.createElement("div");
    row.className = "shop-item-card";
    row.innerHTML = `
      <div>
        <div>${getElementBadgeHtml(wpn.element)} <strong>${wpn.name}</strong> (${wpn.rarity})</div>
        <div class="sub-text" style="margin:3px 0 0 0;">${formatWeaponStats(wpn)}</div>
      </div>
      <button class="btn btn-accent btn-small" ${wpn.sold || saveData.gold < wpn.price ? "disabled" : ""}>
        ${wpn.sold ? "購入済" : `${wpn.price} G`}
      </button>
    `;
    row.querySelector("button").addEventListener("click", () => {
      if (wpn.sold || saveData.gold < wpn.price) return;
      saveData.gold -= wpn.price;
      saveData.ownedWeapons.push(createWeaponInstance(wpn.id));
      ss.weapons[idx] = { ...wpn, sold: true };
      persistSaveData();
      renderShopScreen();
    });
    wList.appendChild(row);
  });

  // 2. 追加パック購入リスト
  const pList = document.getElementById("shop-packs-list");
  pList.innerHTML = "";
  ss.packs.forEach(pk => {
    const row = document.createElement("div");
    row.className = "shop-item-card";
    row.innerHTML = `
      <div>
        <strong>${pk.name}</strong>
        <div class="sub-text" style="margin:3px 0 0 0;">購入すると即座に開封＆デッキ入れ替え可能</div>
      </div>
      <button class="btn btn-primary btn-small" ${saveData.gold < pk.price ? "disabled" : ""}>
        ${pk.price} G
      </button>
    `;
    row.querySelector("button").addEventListener("click", () => {
      if (saveData.gold < pk.price) return;
      saveData.gold -= pk.price;
      persistSaveData();
      openWaveClearPackScreen(pk.size, pk.pick, true);
    });
    pList.appendChild(row);
  });

  // 3. キャラクター雇用リスト
  const mList = document.getElementById("shop-mercenaries-list");
  mList.innerHTML = "";
  ss.mercenaries.forEach((ally, idx) => {
    const alreadyInParty = runState.partyAllyIds.includes(ally.id);
    const partyFull = runState.partyAllyIds.length >= 4;
    const row = document.createElement("div");
    row.className = "shop-item-card";
    row.innerHTML = `
      <div>
        <div>${getElementBadgeHtml(ally.element)} <strong>${ally.name}</strong></div>
        <div class="sub-text" style="margin:3px 0 0 0;">${formatStatsShort(ally.baseStats)}</div>
      </div>
      <button class="btn btn-accent btn-small" ${ally.hired || alreadyInParty || partyFull || saveData.gold < ally.hireCost ? "disabled" : ""}>
        ${ally.hired || alreadyInParty ? "雇用済" : partyFull ? "満員" : `${ally.hireCost} G`}
      </button>
    `;
    row.querySelector("button").addEventListener("click", () => {
      if (ally.hired || alreadyInParty || partyFull || saveData.gold < ally.hireCost) return;
      saveData.gold -= ally.hireCost;
      if (!saveData.unlockedAllyIds.includes(ally.id)) {
        saveData.unlockedAllyIds.push(ally.id);
        saveData.allyStates[ally.id] = createAllyState(ally.id);
      }
      runState.partyAllyIds.push(ally.id);
      ss.mercenaries[idx] = { ...ally, hired: true };
      persistSaveData();
      renderShopScreen();
    });
    mList.appendChild(row);
  });
}

// ==========================================
// 10. 画面5：リザルト＆持ち帰りカード選択
// ==========================================
let carryoverSelection = new Set();

function openResultScreen(isVictory) {
  const isEndless = runState.mode === "endless";
  showScreen("screen-result", "リザルト");

  const titleEl = document.getElementById("result-title");
  const rankEl = document.getElementById("result-rank");
  const detailEl = document.getElementById("result-turn-detail");
  const goldEl = document.getElementById("result-gold");
  const dropEl = document.getElementById("result-dropped-weapons");
  const carrySection = document.getElementById("carryover-section");

  if (isEndless) {
    const reachedWave = runState.currentWaveIndex;
    if (reachedWave > saveData.endlessBestWave) {
      saveData.endlessBestWave = reachedWave;
    }
    titleEl.textContent = `ENDLESS RESULT - ${reachedWave} WAVE 突破！`;
    rankEl.textContent = reachedWave >= 10 ? "S" : reachedWave >= 6 ? "A" : "B";
    detailEl.textContent = `突破ウェーブ数: ${reachedWave} ／ 合計ターン: ${runState.totalTurnsUsed}`;
    goldEl.textContent = runState.earnedGold;
    dropEl.innerHTML = `<p class="sub-text">エンドレスモードで獲得したカードはすべて倉庫に保存されました。</p>`;
    carrySection.classList.add("hidden");
    persistSaveData();
    return;
  }

  // --- 通常モードリザルト ---
  if (!isVictory) {
    titleEl.textContent = "STAGE FAILED...（敗北・ターン制限）";
    rankEl.textContent = "-";
    detailEl.textContent = `到達ウェーブ: ${runState.currentWaveIndex + 1} / ${runState.stage.waves.length}`;
    goldEl.textContent = runState.earnedGold;
    dropEl.innerHTML = "";
    carrySection.classList.add("hidden");

    // 敗北時はステージ中に拾った一時カードを回収
    cleanupNonCarriedCards([]);
    persistSaveData();
    return;
  }

  // 勝利時：クリア報酬ゴールド・装備ドロップ・ランク評価
  const stage = runState.stage;
  const totalRewardGold = stage.baseGoldReward;
  saveData.gold += totalRewardGold;
  runState.earnedGold += totalRewardGold;

  const rank = evaluateStageRank(runState.totalTurnsUsed, stage.rankCriteria);
  const prevRecord = saveData.stageRecords[stage.id];
  const rankOrder = { S: 4, A: 3, B: 2, C: 1 };
  const bestRank =
    prevRecord && rankOrder[prevRecord.bestRank] > rankOrder[rank]
      ? prevRecord.bestRank
      : rank;

  saveData.stageRecords[stage.id] = { cleared: true, bestRank };

  // 装備ドロップ抽選（1〜2個）
  const droppedMasters = [];
  if (stage.dropWeaponIds && stage.dropWeaponIds.length > 0) {
    const pickedId =
      stage.dropWeaponIds[Math.floor(Math.random() * stage.dropWeaponIds.length)];
    const wInst = createWeaponInstance(pickedId);
    if (wInst) {
      saveData.ownedWeapons.push(wInst);
      droppedMasters.push(getWeaponMaster(pickedId));
    }
  }

  titleEl.textContent = `STAGE CLEAR! - ${stage.name}`;
  rankEl.textContent = rank;
  detailEl.textContent = `合計経過ターン: ${runState.totalTurnsUsed}ターン（S基準: ${stage.rankCriteria.S}ターン以内）`;
  goldEl.textContent = runState.earnedGold;
  dropEl.innerHTML = droppedMasters
    .map(w => `<p>ドロップ装備: <strong>${w.name}</strong> (${ELEMENT_LABELS[w.element]} / スロット${w.slots})</p>`)
    .join("");

  // 持ち帰りカード選択UI
  carryoverSelection = new Set();
  carrySection.classList.remove("hidden");
  document.getElementById("carryover-max").textContent = stage.carryOverLimit;
  renderCarryoverCards();
  persistSaveData();
}

function renderCarryoverCards() {
  const limit = runState.stage.carryOverLimit;
  document.getElementById("carryover-selected-count").textContent = carryoverSelection.size;

  const list = document.getElementById("carryover-cards-list");
  list.innerHTML = "";

  if (runState.stageObtainedCards.length === 0) {
    list.innerHTML = `<p class="sub-text">このステージで新たに獲得したカードはありません。</p>`;
    return;
  }

  for (const cardInst of runState.stageObtainedCards) {
    const isSelected = carryoverSelection.has(cardInst.uid);
    const el = createCardElement(cardInst, {
      selected: isSelected,
      extraBadge: isSelected ? "持ち帰り決定" : "",
      onClick: () => {
        if (carryoverSelection.has(cardInst.uid)) {
          carryoverSelection.delete(cardInst.uid);
        } else {
          if (carryoverSelection.size >= limit) {
            alert(`持ち帰りできるカードは最大 ${limit} 枚までです！`);
            return;
          }
          carryoverSelection.add(cardInst.uid);
        }
        renderCarryoverCards();
      }
    });
    list.appendChild(el);
  }
}

/**
 * ステージ中に手に入れたカードのうち、持ち帰りに選ばれなかったものを整理する
 */
function cleanupNonCarriedCards(keptUids) {
  const obtainedUids = new Set(runState.stageObtainedCards.map(c => c.uid));
  const keptSet = new Set(keptUids);

  const removeSet = new Set(
    [...obtainedUids].filter(uid => !keptSet.has(uid))
  );

  if (removeSet.size === 0) return;

  // 所持カードから除外
  saveData.ownedCards = saveData.ownedCards.filter(c => !removeSet.has(c.uid));

  // 装備スロットからも外す
  for (const w of saveData.ownedWeapons) {
    w.insertedCardUids = (w.insertedCardUids || []).filter(uid => !removeSet.has(uid));
  }
  for (const aState of Object.values(saveData.allyStates)) {
    aState.equippedCardUids = (aState.equippedCardUids || []).filter(uid => !removeSet.has(uid));
  }
}

// ==========================================
// 11. 汎用モーダル（武器選択・カード装着・技4つ入れ替え）
// ==========================================
function openModal(title, renderBodyFn) {
  document.getElementById("modal-title").textContent = title;
  const body = document.getElementById("modal-body");
  body.innerHTML = "";
  renderBodyFn(body);
  document.getElementById("modal-overlay").classList.remove("hidden");
}

function closeModal() {
  document.getElementById("modal-overlay").classList.add("hidden");
}

function openWeaponSelectModal(allyId, onDone) {
  const allyState = saveData.allyStates[allyId];
  const allyMaster = getAllyMaster(allyId);

  openModal(`${allyMaster.name} の装備武器を選択`, body => {
    // 外すボタン
    const unequipBtn = document.createElement("button");
    unequipBtn.className = "btn btn-secondary";
    unequipBtn.style.marginBottom = "12px";
    unequipBtn.textContent = "武器を外す";
    unequipBtn.addEventListener("click", () => {
      allyState.equippedWeaponUid = null;
      persistSaveData();
      closeModal();
      onDone();
    });
    body.appendChild(unequipBtn);

    // 他キャラが装備中の武器UID一覧
    const otherEquippedWeapons = Object.entries(saveData.allyStates)
      .filter(([id]) => id !== allyId)
      .map(([, st]) => st.equippedWeaponUid)
      .filter(Boolean);

    for (const wInst of saveData.ownedWeapons) {
      const wMaster = resolveWeapon(wInst);
      if (!wMaster) continue;
      const inUseByOther = otherEquippedWeapons.includes(wInst.uid);
      const isCurrent = allyState.equippedWeaponUid === wInst.uid;

      const row = document.createElement("div");
      row.className = "shop-item-card";
      row.style.marginBottom = "8px";
      row.innerHTML = `
        <div>
          <div>${getElementBadgeHtml(wMaster.element)} <strong>${wMaster.name}</strong> (${wMaster.rarity})</div>
          <div class="sub-text" style="margin:2px 0 0 0;">${formatWeaponStats(wMaster)} ／ 挿入済カード: ${wInst.insertedCardUids.length}枚</div>
        </div>
        <button class="btn btn-primary btn-small" ${inUseByOther ? "disabled" : ""}>
          ${isCurrent ? "装備中" : inUseByOther ? "他キャラ装備中" : "装備する"}
        </button>
      `;
      row.querySelector("button").addEventListener("click", () => {
        allyState.equippedWeaponUid = wInst.uid;
        persistSaveData();
        closeModal();
        onDone();
      });
      body.appendChild(row);
    }
  });
}

function openCardSelectModal({ title, filterFn, onSelect }) {
  openModal(title, body => {
    const equippedUids = getAllEquippedCardUids();
    const candidates = saveData.ownedCards.filter(inst => {
      if (equippedUids.includes(inst.uid)) return false;
      const m = resolveCard(inst);
      return m && filterFn(m);
    });

    if (candidates.length === 0) {
      body.innerHTML = `<p class="sub-text">装着可能な空きカードがありません。（別の装備から外すか、パックで新しいカードを獲得してください）</p>`;
      return;
    }

    const grid = document.createElement("div");
    grid.className = "card-grid";
    for (const inst of candidates) {
      const el = createCardElement(inst, {
        onClick: () => {
          onSelect(inst);
          closeModal();
        }
      });
      grid.appendChild(el);
    }
    body.appendChild(grid);
  });
}

function openSkillSelectModal(allyId, slotIndex, onDone) {
  const allyState = saveData.allyStates[allyId];
  const allyMaster = getAllyMaster(allyId);

  openModal(`${allyMaster.name} の技スロット ${slotIndex + 1} を変更`, body => {
    for (const sId of allyMaster.learnableSkills) {
      const sk = getSkillMaster(sId);
      if (!sk) continue;
      const isEquipped = allyState.selectedSkills.includes(sId);

      const row = document.createElement("div");
      row.className = "shop-item-card";
      row.style.marginBottom = "8px";
      row.innerHTML = `
        <div>
          <div>${getElementBadgeHtml(sk.element)} <strong>${sk.name}</strong></div>
          <div class="sub-text" style="margin:2px 0 0 0;">${sk.description}</div>
        </div>
        <button class="btn btn-primary btn-small">
          ${isEquipped ? "入れ替え" : "セット"}
        </button>
      `;
      row.querySelector("button").addEventListener("click", () => {
        changeCharacterSkill(allyState, slotIndex, sId);
        persistSaveData();
        closeModal();
        onDone();
      });
      body.appendChild(row);
    }
  });
}

// ==========================================
// 12. イベントリスナー登録＆起動初期化
// ==========================================
function bindEvents() {
  // タブ切り替え（仲間解放 / 無限倉庫）
  document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
      document.querySelectorAll(".tab-content").forEach(c => c.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(btn.dataset.tab)?.classList.add("active");
    });
  });

  // 倉庫フィルター
  document.getElementById("filter-card-category").addEventListener("change", renderOwnedCardsWarehouse);
  document.getElementById("filter-card-element").addEventListener("change", renderOwnedCardsWarehouse);

  // エンドレスモード出撃
  document.getElementById("btn-start-endless").addEventListener("click", startEndlessMode);

  // ターン実行
  document.getElementById("btn-execute-turn").addEventListener("click", handleExecuteTurn);

  // パック選択確定
  document.getElementById("btn-finish-pack").addEventListener("click", handleFinishPackSelection);

  // ショップ：品揃え更新
  document.getElementById("btn-shop-reroll").addEventListener("click", () => {
    if (!currentShopState || saveData.gold < currentShopState.rerollCost) return;
    saveData.gold -= currentShopState.rerollCost;
    currentShopState.rerollCost += 25;
    currentShopState.weapons = generateShopWeapons(3, runState.currentWaveIndex);
    currentShopState.mercenaries = pickShopMercenaries(2);
    persistSaveData();
    renderShopScreen();
  });

  // ショップ退出 ➔ 次のウェーブへ
  document.getElementById("btn-leave-shop").addEventListener("click", () => {
    currentShopState = null;
    launchCurrentWaveBattle();
  });

  // リザルト ➔ 拠点へ戻る（持ち帰りカード確定）
  document.getElementById("btn-return-home").addEventListener("click", () => {
    if (runState && runState.mode === "normal") {
      cleanupNonCarriedCards([...carryoverSelection]);
      persistSaveData();
    }
    runState = null;
    renderHomeScreen();
  });

  // モーダル閉じる
  document.getElementById("btn-close-modal").addEventListener("click", closeModal);
  document.getElementById("modal-overlay").addEventListener("click", e => {
    if (e.target.id === "modal-overlay") closeModal();
  });

  // セーブデータ初期化
  document.getElementById("btn-reset-save").addEventListener("click", () => {
    if (!confirm("所持金・解放キャラ・持ちカードをすべて初期状態に戻しますか？")) return;
    localStorage.removeItem(SAVE_KEY);
    saveData = createDefaultSaveData();
    persistSaveData();
    runState = null;
    renderHomeScreen();
  });
}

// 起動処理
window.addEventListener("DOMContentLoaded", () => {
  validateMasterData();
  loadSaveData();
  bindEvents();
  renderHomeScreen();
});
