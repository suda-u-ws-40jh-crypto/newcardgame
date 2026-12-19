// ==========================================
// js/ui/view_shop.js : 旧中央下ショップUI準拠（5種パック・4種強化・ランダム装備・排出率）
// ==========================================

import {
  appState, persistSaveData, SHOP_UPGRADE_CONFIG, getShopUpgradeCost,
  getCurrentPackDrawCount, getCurrentTurnConsumeLimit, getMaxSocketsPerEquipment
} from "../core/state.js";

import { CARD_PACKS, openCardPack } from "../core/card_packs.js";
import { generateDropEquipment, formatWeaponStats } from "../core/masters.js";
import {
  syncGlobalHeaderStats, createCardElement, createRarityRatesHtml,
  getElementBadgeHtml, openModal, openRarityRatesModal
} from "./components.js";

function getUpgradeCurrentValueLabel(key, lv) {
  switch (key) {
    case "consumeLimitLevel": return `現在：${getCurrentTurnConsumeLimit()}枚/人`;
    case "packCountLevel": return `現在：${getCurrentPackDrawCount()}枚/パック`;
    case "socketLevel": return `現在：${getMaxSocketsPerEquipment()}枠`;
    case "luckLevel": return `現在：Lv.${lv}`;
    default: return `Lv.${lv}`;
  }
}

export function renderShopPanel(container, callbacks = {}) {
  const { saveData } = appState;
  if (!container || !saveData) return;

  const gold = Number(saveData.gold || 0);
  const luckLv = Number(saveData.upgrades?.luckLevel || 0);
  const drawCount = getCurrentPackDrawCount();
  const equipCost = Math.round(550 * Math.pow(1.18, Math.min(40, luckLv)));

  const packsHtml = CARD_PACKS.map(p => {
    const canBuy = gold >= p.shopCost;
    return `
      <div class="detail-chip shop-item-chip" style="margin:0; border-color:${p.color};">
        <div>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:4px;">
            <strong style="color:${p.color}; font-size:0.86rem;">${p.icon} ${p.name}</strong>
            <span class="card-rarity">${drawCount}枚</span>
          </div>
          <p class="sub-text" style="font-size:0.72rem; margin:4px 0 6px 0;">${p.description}</p>
        </div>
        <button type="button" class="btn btn-small btn-primary btn-buy-shop-pack" data-pack-id="${p.id}" data-cost="${p.shopCost}" style="width:100%;" ${!canBuy ? "disabled" : ""}>
          購入して開封（${p.shopCost.toLocaleString("ja-JP")} G）
        </button>
      </div>
    `;
  }).join("");

  const gearCardHtml = `
    <div class="detail-chip shop-item-chip" style="margin:0; border-color:rgba(192,132,252,0.55);">
      <div>
        <div style="display:flex; justify-content:space-between; align-items:center; gap:4px;">
          <strong style="font-size:0.86rem; color:#d8b4fe;">🗡️ 武具・装飾品ボックス</strong>
          <span class="card-rarity">GEAR</span>
        </div>
        <p class="sub-text" style="font-size:0.72rem; margin:4px 0 6px 0;">武器・兜・首飾り・指輪のいずれか1つを獲得します。</p>
      </div>
      <button type="button" id="btn-shop-buy-equip" class="btn btn-small btn-primary" style="width:100%;" ${gold < equipCost ? "disabled" : ""}>
        装備を購入する（${equipCost.toLocaleString("ja-JP")} G）
      </button>
    </div>
  `;

  const upgradesHtml = Object.entries(SHOP_UPGRADE_CONFIG).map(([key, cfg]) => {
    const lv = Math.max(0, Number(saveData.upgrades?.[key] || 0));
    const cost = getShopUpgradeCost(key);
    const canBuy = gold >= cost;
    return `
      <div class="detail-chip shop-item-chip" style="margin:0;">
        <div>
          <strong style="font-size:0.84rem;">${cfg.label}</strong>
          <div class="sub-text" style="font-size:0.72rem; color:#7dd3fc; margin:2px 0;">${getUpgradeCurrentValueLabel(key, lv)}</div>
          <div class="sub-text" style="font-size:0.7rem; margin:0 0 6px 0;">${cfg.desc || ""}</div>
        </div>
        <button type="button" class="btn btn-small btn-secondary btn-buy-shop-upg" data-upg-key="${key}" style="width:100%;" ${!canBuy ? "disabled" : ""}>
          強化する（${cost.toLocaleString("ja-JP")} G）
        </button>
      </div>
    `;
  }).join("");

  container.innerHTML = `
    <div class="section-header">
      <div>
        <h3>🏪 拠点ショップ＆研究工房</h3>
        <p class="sub-text" style="margin:0;">5種のカードパック（現在${drawCount}枚/パック）・装備購入・永続強化</p>
      </div>
      <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
        <button type="button" id="btn-shop-show-rates" class="btn btn-small btn-secondary">📊 排出率を見る</button>
        <span class="socket-pill" style="background:rgba(245,158,11,0.22); color:#fde047; border-color:#f59e0b;">
          💰 所持ゴールド：<strong>${gold.toLocaleString("ja-JP")} G</strong>
        </span>
      </div>
    </div>

    <div class="home-shop-grid">
      ${packsHtml}
      ${gearCardHtml}
      ${upgradesHtml}
    </div>

    <details style="margin-top:10px;">
      <summary style="cursor:pointer; font-size:0.8rem; font-weight:700; color:#7dd3fc;">
        📊 レアリティ排出率テーブルを表示（運気 Lv.${luckLv}）
      </summary>
      <div style="margin-top:6px;">${createRarityRatesHtml(luckLv)}</div>
    </details>
  `;

  const notify = () => {
    syncGlobalHeaderStats();
    renderShopPanel(container, callbacks);
    if (typeof callbacks.onChanged === "function") callbacks.onChanged();
  };

  container.querySelector("#btn-shop-show-rates")?.addEventListener("click", () => {
    openRarityRatesModal(luckLv);
  });

  container.querySelectorAll(".btn-buy-shop-pack").forEach(btn => {
    btn.addEventListener("click", () => {
      const packId = btn.dataset.packId;
      const cost = Number(btn.dataset.cost);
      if (Number(saveData.gold || 0) < cost) { alert("ゴールドが足りません。"); return; }
      const packInfo = CARD_PACKS.find(p => p.id === packId);
      const drawn = openCardPack(packId, getCurrentPackDrawCount(), { luckLevel: saveData.upgrades?.luckLevel || 0 });
      saveData.gold -= cost;
      for (const c of drawn) saveData.ownedCards.push(c);
      persistSaveData();
      notify();

      openModal(`${packInfo?.icon || "🎁"} ${packInfo?.name || "パック"} 開封結果（${drawn.length}枚）`, bodyEl => {
        const grid = document.createElement("div");
        grid.className = "card-grid";
        grid.style.maxHeight = "440px";
        grid.style.overflowY = "auto";
        for (const c of drawn) grid.appendChild(createCardElement(c, { statusLabel: "NEW!" }));
        bodyEl.appendChild(grid);
      });
    });
  });

  container.querySelectorAll(".btn-buy-shop-upg").forEach(btn => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.upgKey;
      const cost = getShopUpgradeCost(key);
      if (Number(saveData.gold || 0) < cost) { alert("ゴールドが足りません。"); return; }
      saveData.gold -= cost;
      saveData.upgrades[key] = Number(saveData.upgrades[key] || 0) + 1;
      persistSaveData();
      notify();
    });
  });

  container.querySelector("#btn-shop-buy-equip")?.addEventListener("click", () => {
    if (Number(saveData.gold || 0) < equipCost) { alert("ゴールドが足りません。"); return; }
    const eq = generateDropEquipment({
      waveNumber: Math.max(1, Math.floor(luckLv / 4) + 1),
      luckLevel: luckLv
    });
    saveData.gold -= equipCost;
    saveData.ownedEquipments.push(eq);
    persistSaveData();
    notify();

    openModal("🛡️ 装備品を入手しました！", bodyEl => {
      bodyEl.innerHTML = `
        <div style="padding:12px; background:rgba(15,23,42,0.88); border:1px solid #38bdf8; border-radius:10px;">
          <div style="font-size:1.1rem; font-weight:800;">
            ${getElementBadgeHtml(eq.element)} ${eq.name}
            <span class="card-rarity-badge rarity-${eq.rarity}">${eq.rarity}</span>
          </div>
          <div style="margin-top:6px; color:#7dd3fc;">${formatWeaponStats(eq)}</div>
        </div>
      `;
    });
  });
}

export function renderShopScreen(callbacks = {}) {
  const target = document.getElementById("home-shop-panel") || document.getElementById("screen-shop");
  if (!target) return;
  syncGlobalHeaderStats();
  renderShopPanel(target, callbacks);
}