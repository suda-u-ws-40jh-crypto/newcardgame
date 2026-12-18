// ==========================================
// js/ui/view_shop.js : ショップ画面（5種パック・アップグレード・装備購入・リアルタイム排出率）
// ==========================================

import {
  appState, persistSaveData, SHOP_UPGRADE_CONFIG, getShopUpgradeCost,
  getCurrentPackDrawCount, getCurrentTurnConsumeLimit, getMaxSocketsPerEquipment
} from "../core/state.js";

import { CARD_PACKS, openCardPack } from "../core/card_packs.js";
import { generateDropEquipment, formatWeaponStats } from "../core/masters.js";
import {
  syncGlobalHeaderStats, createCardElement, createRarityRatesHtml,
  getElementBadgeHtml, openModal
} from "./components.js";

function getUpgradeCurrentValueLabel(key, lv) {
  switch (key) {
    case "consumeLimitLevel":
      return `現在 ${getCurrentTurnConsumeLimit()} 枚/人`;
    case "packCountLevel":
      return `現在 ${getCurrentPackDrawCount()} 枚/パック`;
    case "socketLevel":
      return `現在 ${getMaxSocketsPerEquipment()} 枠`;
    case "luckLevel":
      return `現在 Lv.${lv}`;
    default:
      return `Lv.${lv}`;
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
      <div style="background:rgba(15,23,42,0.9); border:2px solid ${p.color}; border-radius:10px; padding:12px; display:flex; flex-direction:column; justify-content:space-between; gap:8px;">
        <div>
          <div style="font-size:1.02rem; font-weight:800; color:${p.color};">${p.icon} ${p.name}</div>
          <div class="sub-text" style="margin:4px 0;">${p.description}</div>
          <div style="font-size:0.8rem; color:#fde047;">排出枚数: <strong>${drawCount}枚</strong></div>
        </div>
        <button type="button" class="btn btn-primary btn-buy-shop-pack" data-pack-id="${p.id}" data-cost="${p.shopCost}" ${!canBuy ? "disabled" : ""}>
          購入して開封 (${p.shopCost.toLocaleString("ja-JP")} G)
        </button>
      </div>
    `;
  }).join("");

  const upgradesHtml = Object.entries(SHOP_UPGRADE_CONFIG).map(([key, cfg]) => {
    const lv = Math.max(0, Number(saveData.upgrades?.[key] || 0));
    const cost = getShopUpgradeCost(key);
    const canBuy = gold >= cost;
    return `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; background:rgba(15,23,42,0.88); border:1px solid rgba(148,163,184,0.3); border-radius:10px; padding:12px;">
        <div style="min-width:220px; flex:1;">
          <div style="font-weight:800; color:#f8fafc;">${cfg.label} <span class="badge">${getUpgradeCurrentValueLabel(key, lv)}</span></div>
          <div class="sub-text" style="margin:3px 0 0 0;">${cfg.desc || ""}</div>
        </div>
        <button type="button" class="btn btn-accent btn-buy-shop-upg" data-upg-key="${key}" data-cost="${cost}" ${!canBuy ? "disabled" : ""}>
          強化する (${cost.toLocaleString("ja-JP")} G)
        </button>
      </div>
    `;
  }).join("");

  container.innerHTML = `
    <div style="display:flex; flex-direction:column; gap:16px;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; padding:12px; background:rgba(15,23,42,0.85); border:1px solid #facc15; border-radius:10px;">
        <div>
          <h3 style="margin:0; color:#fde047;">🛒 ショップ</h3>
          <div class="sub-text" style="margin:2px 0 0 0;">所持ゴールド: <strong style="color:#fde047; font-size:1.1rem;">${gold.toLocaleString("ja-JP")} G</strong> ／ パック初期排出: <strong>5枚</strong>（現在 ${drawCount}枚）</div>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button type="button" id="btn-shop-buy-equip" class="btn btn-small btn-secondary" ${gold < equipCost ? "disabled" : ""}>
            🛡️ ランダム装備購入 (${equipCost.toLocaleString("ja-JP")} G)
          </button>
        </div>
      </div>

      <div>
        <h4 style="margin:0 0 8px 0;">🎁 カードパック（5種類・1パック ${drawCount}枚）</h4>
        <div class="shop-packs-grid">
          ${packsHtml}
        </div>
      </div>

      <div>
        <h4 style="margin:0 0 8px 0;">⬆️ 永続アップグレード強化</h4>
        <div class="shop-upgrades-list">
          ${upgradesHtml}
        </div>
      </div>

      <div>
        ${createRarityRatesHtml(luckLv)}
      </div>
    </div>
  `;

  const notify = () => {
    syncGlobalHeaderStats();
    renderShopPanel(container, callbacks);
    if (typeof callbacks.onChanged === "function") callbacks.onChanged();
  };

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
          <div style="font-size:1.1rem; font-weight:800;">${getElementBadgeHtml(eq.element)} ${eq.name} <span class="card-rarity-badge rarity-${eq.rarity}">${eq.rarity}</span></div>
          <div style="margin-top:6px; color:#7dd3fc;">${formatWeaponStats(eq)}</div>
        </div>
      `;
    });
  });
}

export function renderShopScreen(callbacks = {}) {
  const target =
    document.getElementById("shop-content") ||
    document.getElementById("tab-shop") ||
    document.getElementById("screen-shop");
  if (!target) return;
  syncGlobalHeaderStats();
  renderShopPanel(target, callbacks);
}