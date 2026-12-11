// ==========================================
// ui_shop.js : 中間ショップ画面UI
// ・4大上限解放（パック運気Lv / パック排出枚数 / 装備カード枠上限 / 1ターン消費上限∞）
// ・4部位装備（武器・ヘルメット・ネックレス・指輪）の販売
// ・追加カードパック（運気＆排出枚数反映・即時開封表示）
// ・傭兵雇用（最大4人パーティー拡張）
// ==========================================

import {
  RARITY_ORDER,
  ELEMENT_LABELS,
  getRarityDropRatesPercent,
  generatePackCards,
  createCardElement,
  resolveCard
} from "./card.js";

import {
  getElementBadgeHtml,
  getRoleBadgeHtml
} from "./character.js";

import {
  generateShopEquipment,
  formatWeaponStats
} from "./weapon.js";

import {
  appState,
  EQUIP_SLOT_LABELS,
  createDefaultUpgrades,
  getMaxSocketsPerEquipment,
  getCurrentPackDrawCount,
  getCurrentTurnConsumeLimit,
  persistSaveData
} from "./state.js";

let isShopStaticEventsBound = false;
let currentLeaveShopCallback = null;

// 1ターン消費上限の段階ステップ（最終的に Infinity まで解放）
const CONSUME_LIMIT_STEPS = [3, 4, 5, 6, 8, 10, Infinity];
const CONSUME_LIMIT_COSTS = [200, 320, 480, 700, 1000, 1600];

// 運気レベル（Lv.0 → Lv.10）の強化費用
const LUCK_UPGRADE_COSTS = [150, 250, 400, 600, 900, 1300, 1800, 2400, 3200, 4500];

// 雇える傭兵プール
const MERCENARY_POOL = [
  {
    id: "merc_ignis_knight",
    name: "傭兵ガルド・紅蓮",
    element: "fire",
    role: "attack",
    price: 260,
    baseStats: { maxHp: 310, physAtk: 56, specAtk: 22, physDef: 28, specDef: 22, speed: 34 },
    selectedSkills: ["sk_slash", "sk_flame_burst", "sk_power_charge", "sk_heavy_blow"]
  },
  {
    id: "merc_aqua_guard",
    name: "傭兵セリア・蒼盾",
    element: "water",
    role: "defense",
    price: 260,
    baseStats: { maxHp: 420, physAtk: 30, specAtk: 32, physDef: 52, specDef: 48, speed: 24 },
    selectedSkills: ["sk_shield_bash", "sk_aqua_guard", "sk_slash", "sk_heal_light"]
  },
  {
    id: "merc_wind_bard",
    name: "傭兵リーナ・翠風",
    element: "wind",
    role: "support",
    price: 280,
    baseStats: { maxHp: 280, physAtk: 24, specAtk: 48, physDef: 26, specDef: 36, speed: 44 },
    selectedSkills: ["sk_heal_all", "sk_wind_cheer", "sk_gale_shot", "sk_heal_light"]
  },
  {
    id: "merc_dark_reaper",
    name: "傭兵カイン・黒影",
    element: "dark",
    role: "attack",
    price: 320,
    baseStats: { maxHp: 295, physAtk: 48, specAtk: 48, physDef: 24, specDef: 26, speed: 40 },
    selectedSkills: ["sk_shadow_edge", "sk_abyss_nova", "sk_slash", "sk_power_charge"]
  }
];

/**
 * ショップの品揃えデータを初期化・再生成する
 */
export function initShopStock(resetRerollCount = false) {
  const { saveData, runState } = appState;
  if (!saveData) return;
  if (!saveData.upgrades) {
    saveData.upgrades = createDefaultUpgrades();
  }

  const luckLv = saveData.upgrades.luckLevel || 0;
  const prevReroll = resetRerollCount ? 0 : runState?.shopState?.rerollCount || 0;

  // 4部位装備（武器・ヘルメット・ネックレス・指輪）から4品抽選
  const equipments = [];
  for (let i = 0; i < 4; i++) {
    const offer = generateShopEquipment(luckLv);
    equipments.push({
      id: `shop_eq_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
      ...offer,
      sold: false
    });
  }

  // 追加カードパック2種類
  const packs = [
    {
      id: "pack_standard",
      title: "戦術カードパック（標準）",
      description: "現在の運気Lvと排出枚数でカードを即座に全獲得します。",
      bonusLuck: 0,
      extraCards: 0,
      price: 160
    },
    {
      id: "pack_blessed",
      title: "祝福の豪華カードパック（運気+2＆+2枚）",
      description: "一時的に運気Lv+2・排出枚数+2枚で抽選する上位狙いパック。",
      bonusLuck: 2,
      extraCards: 2,
      price: 340
    }
  ];

  // 傭兵2名をランダム選出
  const shuffledMercs = [...MERCENARY_POOL].sort(() => Math.random() - 0.5);
  const mercenaries = shuffledMercs.slice(0, 2).map(m => ({
    ...m,
    hired: false
  }));

  const shopState = {
    rerollCount: prevReroll,
    equipments,
    packs,
    mercenaries,
    lastOpenedPackCards: []
  };

  if (runState) {
    runState.shopState = shopState;
  } else {
    appState.fallbackShopState = shopState;
  }
  return shopState;
}

function getActiveShopState() {
  if (appState.runState?.shopState) return appState.runState.shopState;
  if (appState.fallbackShopState) return appState.fallbackShopState;
  return initShopStock(true);
}

/**
 * 上部ヘッダーの所持金・所持カード数を同期
 */
function syncTopResourceHeader() {
  const { saveData } = appState;
  if (!saveData) return;
  const goldEl = document.getElementById("player-gold");
  const cardEl = document.getElementById("total-cards-count");
  if (goldEl) goldEl.textContent = saveData.gold;
  if (cardEl) cardEl.textContent = saveData.ownedCards.length;
}

/**
 * 「上限解放・運気強化（永久アップグレード）」パネルを #screen-shop に確保
 */
function ensureShopUpgradesPanel() {
  const shopScreen = document.getElementById("screen-shop");
  const shopGrid = shopScreen?.querySelector(".shop-grid");
  if (!shopScreen || !shopGrid) return;

  if (!document.getElementById("shop-upgrades-panel")) {
    const panel = document.createElement("section");
    panel.id = "shop-upgrades-panel";
    panel.className = "panel";
    panel.style.marginBottom = "16px";
    shopScreen.insertBefore(panel, shopGrid);
  }
}

/**
 * 中間ショップ画面全体の描画エントリーポイント
 */
export function renderShopScreen(callbacks = {}) {
  const { saveData } = appState;
  if (!saveData) return;
  if (!saveData.upgrades) {
    saveData.upgrades = createDefaultUpgrades();
  }

  if (typeof callbacks.onLeaveShop === "function") {
    currentLeaveShopCallback = callbacks.onLeaveShop;
  }

  ensureShopUpgradesPanel();
  const shopState = getActiveShopState();

  if (!isShopStaticEventsBound) {
    document.getElementById("btn-shop-reroll")?.addEventListener("click", () => {
      const st = getActiveShopState();
      const cost = 50 + (st.rerollCount || 0) * 25;
      if (appState.saveData.gold < cost) {
        alert(`ゴールドが足りません（必要: ${cost}G）`);
        return;
      }
      appState.saveData.gold -= cost;
      st.rerollCount = (st.rerollCount || 0) + 1;
      initShopStock(false);
      persistSaveData();
      syncTopResourceHeader();
      renderShopScreen();
    });

    document.getElementById("btn-leave-shop")?.addEventListener("click", () => {
      if (typeof currentLeaveShopCallback === "function") {
        currentLeaveShopCallback();
      } else {
        window.dispatchEvent(new CustomEvent("shop-leave"));
      }
    });

    isShopStaticEventsBound = true;
  }

  const rerollCost = 50 + (shopState.rerollCount || 0) * 25;
  const rerollEl = document.getElementById("reroll-cost");
  if (rerollEl) rerollEl.textContent = rerollCost;

  syncTopResourceHeader();
  renderUpgradesSection();
  renderEquipmentsSection(shopState);
  renderPacksSection(shopState);
  renderMercenariesSection(shopState);
}

/**
 * ① 4大上限解放・運気強化セクションの描画
 */
function renderUpgradesSection() {
  const panel = document.getElementById("shop-upgrades-panel");
  if (!panel) return;

  const { saveData, runState } = appState;
  const upg = saveData.upgrades;

  // 1. 運気Lv
  const luckLv = upg.luckLevel || 0;
  const isLuckMax = luckLv >= 10;
  const luckCost = isLuckMax ? 0 : LUCK_UPGRADE_COSTS[luckLv];
  const rates = getRarityDropRatesPercent(luckLv);

  const ratesBadgeHtml = RARITY_ORDER.map(r => {
    const pct = rates[r] || 0;
    const locked = pct <= 0;
    return `<span class="badge" style="font-size:0.74rem; padding:2px 7px; opacity:${locked ? 0.45 : 1}; border:1px solid ${locked ? "#475569" : "#38bdf8"};">
      ${r}: ${locked ? "🔒0%" : `${pct}%`}
    </span>`;
  }).join(" ");

  // 2. パック排出枚数
  const drawBonus = upg.packDrawBonus || 0;
  const curDrawCount = getCurrentPackDrawCount();
  const isDrawMax = drawBonus >= 9; // 最大15枚
  const drawCost = 180 + drawBonus * 140;

  // 3. 装備カード挿入枠上限
  const socketBonus = upg.equipSocketBonus || 0;
  const curSockets = getMaxSocketsPerEquipment();
  const isSocketMax = socketBonus >= 4; // 最大6枠
  const socketCost = 220 + socketBonus * 200;

  // 4. 1ターン1キャラの消費カード上限（3枚 → … → 無限∞）
  const curConsumeLimit = getCurrentTurnConsumeLimit();
  const stepIdx = CONSUME_LIMIT_STEPS.findIndex(v => v === curConsumeLimit);
  const safeStepIdx = stepIdx === -1 ? 0 : stepIdx;
  const isConsumeMax = curConsumeLimit === Infinity || safeStepIdx >= CONSUME_LIMIT_STEPS.length - 1;
  const nextConsumeVal = isConsumeMax ? Infinity : CONSUME_LIMIT_STEPS[safeStepIdx + 1];
  const consumeCost = isConsumeMax ? 0 : CONSUME_LIMIT_COSTS[safeStepIdx];

  const curConsumeText = curConsumeLimit === Infinity ? "無限 (∞)" : `${curConsumeLimit} 枚`;
  const nextConsumeText = nextConsumeVal === Infinity ? "無限 (∞) 解放!" : `${nextConsumeVal} 枚`;

  panel.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
      <div>
        <h3 style="margin:0;">✨ 運気強化 ＆ 上限解放（永久アップグレード）</h3>
        <p class="sub-text" style="margin:2px 0 0 0;">
          初期状態（運気Lv.0）では <strong>UR・LR・MYTHIC</strong> は一切排出されません。運気を上げて上位レアリティを解禁しよう！
        </p>
      </div>
      <div style="display:flex; flex-wrap:wrap; gap:4px; align-items:center;">
        <span style="font-size:0.78rem; color:#93c5fd; font-weight:bold;">現在の排出率:</span>
        ${ratesBadgeHtml}
      </div>
    </div>

    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(225px, 1fr)); gap:12px;">
      <!-- 1. 運気Lv -->
      <div class="detail-chip" style="display:flex; flex-direction:column; justify-content:space-between; gap:8px; border-color:#f59e0b;">
        <div>
          <div style="font-weight:bold; color:#fbbf24;">🍀 パック運気レベル</div>
          <div style="font-size:1.05rem; margin:4px 0;">現在: <strong>Lv.${luckLv}</strong> / 10</div>
          <div class="sub-text" style="margin:0; font-size:0.75rem;">
            Lv.1で<strong>UR</strong>解禁 ／ Lv.3で<strong>LR</strong>解禁 ／ Lv.5で<strong>MYTHIC</strong>解禁
          </div>
        </div>
        <button id="btn-upg-luck" class="btn btn-accent btn-small" ${isLuckMax || saveData.gold < luckCost ? "disabled" : ""}>
          ${isLuckMax ? "MAX到達" : `運気Lv.${luckLv + 1}へ強化 (${luckCost}G)`}
        </button>
      </div>

      <!-- 2. パック排出枚数 -->
      <div class="detail-chip" style="display:flex; flex-direction:column; justify-content:space-between; gap:8px;">
        <div>
          <div style="font-weight:bold; color:#60a5fa;">📦 パック排出枚数</div>
          <div style="font-size:1.05rem; margin:4px 0;">現在: <strong>${curDrawCount} 枚</strong> / パック</div>
          <div class="sub-text" style="margin:0; font-size:0.75rem;">
            ウェーブ勝利パック＆ショップパックの全獲得枚数が+1枚増加します。
          </div>
        </div>
        <button id="btn-upg-draw" class="btn btn-primary btn-small" ${isDrawMax || saveData.gold < drawCost ? "disabled" : ""}>
          ${isDrawMax ? "MAX到達 (15枚)" : `${curDrawCount + 1}枚へ増加 (${drawCost}G)`}
        </button>
      </div>

      <!-- 3. 装備カード挿入枠上限 -->
      <div class="detail-chip" style="display:flex; flex-direction:column; justify-content:space-between; gap:8px;">
        <div>
          <div style="font-weight:bold; color:#34d399;">💎 装備カード挿入枠の上限</div>
          <div style="font-size:1.05rem; margin:4px 0;">現在: 1装備あたり <strong>${curSockets} 枠</strong></div>
          <div class="sub-text" style="margin:0; font-size:0.75rem;">
            武器・ヘルメット・ネックレス・指輪すべてに挿入できるカード上限が+1されます。
          </div>
        </div>
        <button id="btn-upg-socket" class="btn btn-primary btn-small" ${isSocketMax || saveData.gold < socketCost ? "disabled" : ""}>
          ${isSocketMax ? "MAX到達 (6枠)" : `${curSockets + 1}枠へ上限解放 (${socketCost}G)`}
        </button>
      </div>

      <!-- 4. 1ターン1キャラ消費枚数上限 -->
      <div class="detail-chip" style="display:flex; flex-direction:column; justify-content:space-between; gap:8px; border-color:#a855f7;">
        <div>
          <div style="font-weight:bold; color:#d8b4fe;">🔥 1ターン消費カード上限</div>
          <div style="font-size:1.05rem; margin:4px 0;">現在: 1キャラ <strong>${curConsumeText}</strong></div>
          <div class="sub-text" style="margin:0; font-size:0.75rem;">
            1ターンに1人のキャラが使用できる手札上限を 3枚 → … → <strong>無限(∞)</strong> まで解放！
          </div>
        </div>
        <button id="btn-upg-consume" class="btn btn-primary btn-small" ${isConsumeMax || saveData.gold < consumeCost ? "disabled" : ""}>
          ${isConsumeMax ? "★ 無限(∞)解放済み" : `${nextConsumeText} (${consumeCost}G)`}
        </button>
      </div>
    </div>
  `;

  // ボタンイベント紐付け
  panel.querySelector("#btn-upg-luck")?.addEventListener("click", () => {
    if (isLuckMax || saveData.gold < luckCost) return;
    saveData.gold -= luckCost;
    upg.luckLevel = luckLv + 1;
    persistSaveData();
    renderShopScreen();
  });

  panel.querySelector("#btn-upg-draw")?.addEventListener("click", () => {
    if (isDrawMax || saveData.gold < drawCost) return;
    saveData.gold -= drawCost;
    upg.packDrawBonus = drawBonus + 1;
    persistSaveData();
    renderShopScreen();
  });

  panel.querySelector("#btn-upg-socket")?.addEventListener("click", () => {
    if (isSocketMax || saveData.gold < socketCost) return;
    saveData.gold -= socketCost;
    upg.equipSocketBonus = socketBonus + 1;
    persistSaveData();
    renderShopScreen();
  });

  panel.querySelector("#btn-upg-consume")?.addEventListener("click", () => {
    if (isConsumeMax || saveData.gold < consumeCost) return;
    saveData.gold -= consumeCost;
    upg.turnConsumeLimit = nextConsumeVal;
    if (runState?.battleState) {
      runState.battleState.consumeCardLimitPerAlly = nextConsumeVal;
    }
    persistSaveData();
    renderShopScreen();
  });
}

/**
 * ② 4部位装備（武器・ヘルメット・ネックレス・指輪）の販売リスト描画
 */
function renderEquipmentsSection(shopState) {
  const container = document.getElementById("shop-weapons-list");
  if (!container) return;

  const { saveData } = appState;
  const maxSockets = getMaxSocketsPerEquipment();
  container.innerHTML = "";

  for (const item of shopState.equipments) {
    const eq = item.resolved;
    if (!eq) continue;

    const slotName = EQUIP_SLOT_LABELS[eq.slot] || "装備";
    const canBuy = !item.sold && saveData.gold >= item.price;

    const card = document.createElement("div");
    card.className = "detail-chip";
    card.style.cssText =
      "display:flex; flex-direction:column; gap:6px; justify-content:space-between;";

    card.innerHTML = `
      <div>
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <span>
            <span class="badge" style="font-size:0.72rem;">${slotName}</span>
            ${getElementBadgeHtml(eq.element)}
            <strong>${eq.name}</strong>
          </span>
          <strong style="color:#fde047;">${eq.rarity}</strong>
        </div>
        <div class="sub-text" style="margin:4px 0 2px 0; font-size:0.8rem;">
          ${formatWeaponStats(eq)}
        </div>
        <div style="font-size:0.75rem; color:#7dd3fc;">
          カード挿入スロット: 最大 ${maxSockets} 枠
        </div>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center; margin-top:4px;">
        <span style="font-weight:bold; color:#fbbf24;">価格: ${item.price} G</span>
        <button class="btn btn-small ${item.sold ? "btn-secondary" : "btn-primary"}" ${canBuy ? "" : "disabled"}>
          ${item.sold ? "購入済み" : "購入する"}
        </button>
      </div>
    `;

    card.querySelector("button")?.addEventListener("click", () => {
      if (item.sold || saveData.gold < item.price) return;
      saveData.gold -= item.price;
      if (!Array.isArray(saveData.ownedEquipments)) {
        saveData.ownedEquipments = [];
      }
      saveData.ownedEquipments.push(item.inst);
      item.sold = true;
      persistSaveData();
      renderShopScreen();
    });

    container.appendChild(card);
  }
}

/**
 * ③ 追加カードパック販売＆開封結果表示セクション
 */
function renderPacksSection(shopState) {
  const container = document.getElementById("shop-packs-list");
  if (!container) return;

  const { saveData, runState } = appState;
  const baseLuck = saveData.upgrades?.luckLevel || 0;
  const baseDrawCount = getCurrentPackDrawCount();
  container.innerHTML = "";

  for (const pack of shopState.packs) {
    const drawCount = baseDrawCount + pack.extraCards;
    const effectiveLuck = Math.min(10, baseLuck + pack.bonusLuck);
    const canBuy = saveData.gold >= pack.price;

    const box = document.createElement("div");
    box.className = "detail-chip";
    box.style.cssText = "display:flex; flex-direction:column; gap:6px;";
    box.innerHTML = `
      <div>
        <strong>${pack.title}</strong>
        <div class="sub-text" style="margin:3px 0; font-size:0.78rem;">${pack.description}</div>
        <div style="font-size:0.78rem; color:#6ee7b7;">
          排出枚数: <strong>${drawCount} 枚（すべて入手）</strong> ／ 実効運気: <strong>Lv.${effectiveLuck}</strong>
        </div>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center; margin-top:4px;">
        <span style="font-weight:bold; color:#fbbf24;">価格: ${pack.price} G</span>
        <button class="btn btn-small btn-accent" ${canBuy ? "" : "disabled"}>
          パック購入＆即開封
        </button>
      </div>
    `;

    box.querySelector("button")?.addEventListener("click", () => {
      if (saveData.gold < pack.price) return;
      saveData.gold -= pack.price;

      const drawnCards = generatePackCards(drawCount, effectiveLuck);
      saveData.ownedCards.push(...drawnCards);

      if (runState && Array.isArray(runState.acquiredCardsThisRun)) {
        runState.acquiredCardsThisRun.push(...drawnCards);
      }

      shopState.lastOpenedPackCards = drawnCards;
      persistSaveData();
      renderShopScreen();
    });

    container.appendChild(box);
  }

  // 直前にショップで開封したパックの中身を表示
  if (shopState.lastOpenedPackCards && shopState.lastOpenedPackCards.length > 0) {
    const resultWrap = document.createElement("div");
    resultWrap.className = "detail-chip";
    resultWrap.style.borderColor = "#34d399";
    resultWrap.innerHTML = `
      <div style="font-weight:bold; color:#6ee7b7; margin-bottom:6px;">
        ★ 開封結果（全 ${shopState.lastOpenedPackCards.length} 枚を手札・倉庫へ獲得！）
      </div>
      <div id="shop-opened-cards-grid" style="display:grid; grid-template-columns:repeat(auto-fill, minmax(145px, 1fr)); gap:8px;"></div>
    `;
    const grid = resultWrap.querySelector("#shop-opened-cards-grid");
    for (const cInst of shopState.lastOpenedPackCards) {
      const resolved = resolveCard(cInst);
      if (resolved) {
        grid.appendChild(createCardElement(cInst));
      }
    }
    container.appendChild(resultWrap);
  }
}

/**
 * ④ 傭兵雇用・パーティー枠拡張（最大4人まで）セクション
 */
function renderMercenariesSection(shopState) {
  const container = document.getElementById("shop-mercenaries-list");
  if (!container) return;

  const { saveData, runState } = appState;
  const bs = runState?.battleState;
  const currentPartyCount = bs?.allies?.length || 0;
  const isPartyFull = currentPartyCount >= 4;

  container.innerHTML = `
    <div class="sub-text" style="margin:0 0 6px 0; font-size:0.78rem;">
      現在の出撃パーティー人数: <strong>${currentPartyCount} / 4 人</strong>
    </div>
  `;

  for (const merc of shopState.mercenaries) {
    const alreadyInParty = Boolean(bs?.allies?.some(a => a.allyId === merc.id));
    const disabled = merc.hired || alreadyInParty || isPartyFull || saveData.gold < merc.price;

    let btnText = "雇用して参戦";
    if (merc.hired || alreadyInParty) btnText = "参戦済み";
    else if (isPartyFull) btnText = "パーティー満員(4人)";

    const card = document.createElement("div");
    card.className = "detail-chip";
    card.style.cssText = "display:flex; flex-direction:column; gap:6px;";
    card.innerHTML = `
      <div>
        <div style="display:flex; align-items:center; gap:6px;">
          ${getElementBadgeHtml(merc.element)}
          <strong>${merc.name}</strong>
          ${getRoleBadgeHtml(merc.role)}
        </div>
        <div class="sub-text" style="margin:4px 0 0 0; font-size:0.76rem;">
          HP:${merc.baseStats.maxHp} / 物攻:${merc.baseStats.physAtk} / 特攻:${merc.baseStats.specAtk} / 速度:${merc.baseStats.speed}
        </div>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center; margin-top:4px;">
        <span style="font-weight:bold; color:#fbbf24;">雇用費: ${merc.price} G</span>
        <button class="btn btn-small ${merc.hired || alreadyInParty ? "btn-secondary" : "btn-primary"}" ${disabled ? "disabled" : ""}>
          ${btnText}
        </button>
      </div>
    `;

    card.querySelector("button")?.addEventListener("click", () => {
      if (disabled) return;
      saveData.gold -= merc.price;
      merc.hired = true;

      if (!saveData.allyLoadouts) saveData.allyLoadouts = {};
      if (!saveData.allyLoadouts[merc.id]) {
        saveData.allyLoadouts[merc.id] = {
          weapon: null,
          helmet: null,
          necklace: null,
          ring: null,
          charCardUids: []
        };
      }

      if (bs && Array.isArray(bs.allies) && bs.allies.length < 4) {
        bs.allies.push({
          allyId: merc.id,
          name: merc.name,
          element: merc.element,
          role: merc.role,
          baseStats: { ...merc.baseStats },
          currentHp: merc.baseStats.maxHp,
          maxHp: merc.baseStats.maxHp,
          selectedSkills: [...merc.selectedSkills],
          tempModifiers: { physAtk: 1, specAtk: 1, physDef: 1, specDef: 1, speed: 0 },
          latestHitInfo: null
        });

        if (runState && runState.plannedActions) {
          const firstEnemy = bs.enemies?.find(e => e.currentHp > 0);
          runState.plannedActions[merc.id] = {
            skillId: merc.selectedSkills[0],
            targetEnemyUid: firstEnemy ? firstEnemy.uid : null,
            tempCardUids: []
          };
        }
      }

      persistSaveData();
      renderShopScreen();
    });

    container.appendChild(card);
  }
}
