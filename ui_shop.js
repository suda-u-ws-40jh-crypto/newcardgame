// ==========================================
// ui_shop.js : 中間ショップ＆カード合成ラボ（合成前・合成後の2枚横並び比較対応）
// ==========================================

import * as CardMod from "./card.js";
import * as WeaponMod from "./weapon.js";

import {
  appState,
  persistSaveData,
  getAllEquippedCardUids
} from "./state.js";

import {
  generatePackCards,
  createCardElement,
  resolveCard,
  formatPlusText,
  formatMinusText
} from "./card.js";

import {
  createEquipmentInstance,
  resolveEquipment,
  formatWeaponStats
} from "./weapon.js";

import {
  getElementBadgeHtml
} from "./character.js";

import {
  syncGlobalHeaderStats
} from "./ui_flow.js";

import {
  recordRunAcquiredCard
} from "./system.js";

const RARITY_ORDER = ["N", "R", "SR", "SSR", "UR"];
const EQUIP_POOL = [
  "eq_wp_iron_sword",
  "eq_wp_flame_blade",
  "eq_wp_aqua_staff",
  "eq_hl_knight_helm",
  "eq_nk_wind_amulet",
  "eq_rg_ruby_ring"
];

let latestShopCallbacks = {};

/**
 * 中間ショップの品揃え初期化
 */
export function initShopStock(isMidRun = true) {
  const { saveData, runState } = appState;
  if (!runState) return;

  const luckLv = saveData?.upgrades?.luckLevel || 0;
  const shopCards = generatePackCards(4, luckLv + 1).map((cInst, idx) => ({
    uid: `shop_card_${Date.now()}_${idx}`,
    cardInst: cInst,
    price: 85 + idx * 25,
    sold: false
  }));

  const shopEquips = [0, 1].map(idx => {
    const masterId = EQUIP_POOL[Math.floor(Math.random() * EQUIP_POOL.length)];
    const rarity = Math.random() < 0.35 ? "R" : "N";
    const eqInst =
      typeof createEquipmentInstance === "function"
        ? createEquipmentInstance(masterId, rarity)
        : { uid: `eq_${Date.now()}_${idx}`, masterId, rarity, socketedCardUids: [] };
    return {
      uid: `shop_eq_${Date.now()}_${idx}`,
      eqInst,
      price: rarity === "R" ? 180 : 120,
      sold: false
    };
  });

  runState.shopState = {
    isMidRun,
    shopCards,
    shopEquips,
    fusionBaseUid: null,
    fusionMaterialUid: null,
    lastFusionComparison: null
  };
}

/**
 * ショップ＆カード合成画面の描画
 */
export function renderShopScreen(callbacks = {}) {
  latestShopCallbacks = { ...latestShopCallbacks, ...callbacks };
  const { saveData, runState } = appState;
  if (!saveData || !runState) return;

  if (!runState.shopState) {
    initShopStock(true);
  }

  syncGlobalHeaderStats();

  const screenShop = document.getElementById("screen-shop");
  if (!screenShop) return;

  let root = document.getElementById("shop-dynamic-root");
  if (!root) {
    root = document.createElement("div");
    root.id = "shop-dynamic-root";
    screenShop.innerHTML = "";
    screenShop.appendChild(root);
  }

  const shop = runState.shopState;
  const equippedCardSet = new Set(getAllEquippedCardUids());
  const availableOwnedCards = (saveData.ownedCards || []).filter(
    c => !equippedCardSet.has(c.uid)
  );

  // 選択中カードの整合性チェック
  if (shop.fusionBaseUid && !availableOwnedCards.some(c => c.uid === shop.fusionBaseUid)) {
    shop.fusionBaseUid = null;
  }
  if (
    shop.fusionMaterialUid &&
    (!availableOwnedCards.some(c => c.uid === shop.fusionMaterialUid) ||
      shop.fusionMaterialUid === shop.fusionBaseUid)
  ) {
    shop.fusionMaterialUid = null;
  }

  const baseCardInst = availableOwnedCards.find(c => c.uid === shop.fusionBaseUid) || null;
  const matCardInst = availableOwnedCards.find(c => c.uid === shop.fusionMaterialUid) || null;
  const previewResultInst =
    baseCardInst && matCardInst ? buildSynthesizedCardPreview(baseCardInst, matCardInst) : null;
  const fusionCost = 90;

  root.innerHTML = `
    <div class="panel" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
      <div>
        <h2>🏪 中間ショップ＆カード合成ラボ</h2>
        <p class="sub-text">所持ゴールド：<strong>${saveData.gold || 0} G</strong> ／ 購入したカードもクリア後の持ち帰り候補に入ります。</p>
      </div>
      <button type="button" class="btn btn-accent" id="btn-shop-next-wave">
        ⚔️ ショップを出て次のWAVEへ進む
      </button>
    </div>

    <!-- 直前に完了した合成のBefore / After 2枚横並び比較 -->
    <div id="shop-last-fusion-compare"></div>

    <!-- カード合成セクション（合成前 vs 合成後 リアルタイム2枚横並び比較） -->
    <div class="panel" style="border-color: rgba(245, 158, 11, 0.45);">
      <div class="section-header">
        <div>
          <h3>⚗️ カード進化合成（合成前・合成後の2枚横並び比較）</h3>
          <p class="sub-text">ベースカード（1枚目）と素材カード（2枚目）を選ぶと、合成前後のカードを横に並べて比較できます。</p>
        </div>
        <button type="button" class="btn btn-small btn-secondary" id="btn-clear-fusion-pick">
          選択リセット
        </button>
      </div>

      <div id="shop-live-fusion-compare"></div>

      <h4 style="margin-top:12px;">所持カード一覧（クリックでベース／素材を選択）</h4>
      <div class="cards-grid" id="shop-fusion-pool-grid"></div>
    </div>

    <!-- 販売カード -->
    <div class="panel">
      <div class="section-header">
        <h3>🃏 販売カード（探索獲得扱い・持ち帰り可）</h3>
      </div>
      <div class="cards-grid" id="shop-buy-cards-grid"></div>
    </div>

    <!-- 販売装備 -->
    <div class="panel">
      <div class="section-header">
        <h3>🛡️ 販売装備</h3>
      </div>
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(250px, 1fr)); gap:10px;" id="shop-buy-equips-grid"></div>
    </div>
  `;

  // 1. 直前に合成したカードの2枚横並び比較表示
  const lastCompareHost = root.querySelector("#shop-last-fusion-compare");
  if (lastCompareHost && shop.lastFusionComparison) {
    const { beforeInst, afterInst } = shop.lastFusionComparison;
    lastCompareHost.appendChild(
      renderTwoCardComparisonBox({
        heading: "✨ 合成完了！合成前・合成後の比較",
        beforeLabel: "【合成前】元のベースカード",
        afterLabel: "【合成後】誕生した強化カード",
        beforeInst,
        afterInst,
        actionHtml: `<span class="socket-pill" style="background:rgba(16,185,129,0.25); color:#6ee7b7; border-color:#10b981;">✓ 所持カードに追加済</span>`
      })
    );
  }

  // 2. 合成前のリアルタイム2枚横並び比較プレビュー
  const liveCompareHost = root.querySelector("#shop-live-fusion-compare");
  if (liveCompareHost) {
    if (baseCardInst && previewResultInst) {
      liveCompareHost.appendChild(
        renderTwoCardComparisonBox({
          heading: "🔍 合成プレビュー（2枚並べて性能比較）",
          beforeLabel: "【合成前】ベースカード",
          afterLabel: "【合成後】合成完成プレビュー",
          beforeInst: baseCardInst,
          afterInst: previewResultInst,
          actionHtml: `
            <button type="button" class="btn btn-accent" id="btn-confirm-fusion">
              ⚗️ 合成を実行する（${fusionCost} G）
            </button>
          `
        })
      );

      liveCompareHost.querySelector("#btn-confirm-fusion")?.addEventListener("click", () => {
        if ((saveData.gold || 0) < fusionCost) {
          alert("合成に必要なゴールド（90G）が足りません。");
          return;
        }
        saveData.gold -= fusionCost;

        const beforeSnapshot = JSON.parse(JSON.stringify(baseCardInst));
        const finalNewCard = {
          ...JSON.parse(JSON.stringify(previewResultInst)),
          uid: `card_synth_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
        };

        // 素材2枚を削除し、合成後の新カードを追加
        saveData.ownedCards = saveData.ownedCards.filter(
          c => c.uid !== baseCardInst.uid && c.uid !== matCardInst.uid
        );
        saveData.ownedCards.push(finalNewCard);
        recordRunAcquiredCard(finalNewCard);

        shop.lastFusionComparison = {
          beforeInst: beforeSnapshot,
          afterInst: finalNewCard
        };
        shop.fusionBaseUid = null;
        shop.fusionMaterialUid = null;

        persistSaveData();
        renderShopScreen();
      });
    } else {
      liveCompareHost.innerHTML = `
        <div class="detail-chip" style="text-align:center; padding:16px;">
          <p class="sub-text" style="margin:0;">
            下の所持カードから <strong>1枚目（ベース）</strong> と <strong>2枚目（素材）</strong> を選択すると、<br>
            ここに <strong>合成前カード</strong> と <strong>合成後カード</strong> が2枚横に並んで表示されます。
          </p>
        </div>
      `;
    }
  }

  // 3. 合成素材選択用カード一覧
  const poolGrid = root.querySelector("#shop-fusion-pool-grid");
  if (poolGrid) {
    if (availableOwnedCards.length === 0) {
      poolGrid.innerHTML = `<p class="sub-text">合成に使える未装備カードがありません。</p>`;
    } else {
      for (const cInst of availableOwnedCards) {
        const cardEl = createCardElement(cInst);
        cardEl.style.cursor = "pointer";
        const isBase = cInst.uid === shop.fusionBaseUid;
        const isMat = cInst.uid === shop.fusionMaterialUid;

        if (isBase || isMat) {
          cardEl.classList.add("consume-checked");
          const badge = document.createElement("div");
          badge.className = "consume-tag";
          badge.textContent = isBase ? "① ベース選択中" : "② 素材選択中";
          cardEl.appendChild(badge);
        }

        cardEl.addEventListener("click", () => {
          if (shop.fusionBaseUid === cInst.uid) {
            shop.fusionBaseUid = null;
          } else if (shop.fusionMaterialUid === cInst.uid) {
            shop.fusionMaterialUid = null;
          } else if (!shop.fusionBaseUid) {
            shop.fusionBaseUid = cInst.uid;
          } else if (!shop.fusionMaterialUid) {
            shop.fusionMaterialUid = cInst.uid;
          } else {
            shop.fusionMaterialUid = cInst.uid;
          }
          renderShopScreen();
        });

        poolGrid.appendChild(cardEl);
      }
    }
  }

  // 4. 販売カード一覧
  const buyCardsGrid = root.querySelector("#shop-buy-cards-grid");
  if (buyCardsGrid) {
    for (const item of shop.shopCards) {
      const wrap = document.createElement("div");
      wrap.style.cssText = "display:flex; flex-direction:column; gap:6px;";
      const cardEl = createCardElement(item.cardInst);
      if (item.sold) cardEl.style.opacity = "0.45";
      wrap.appendChild(cardEl);

      const btn = document.createElement("button");
      btn.className = `btn btn-small ${item.sold ? "btn-secondary" : "btn-primary"}`;
      btn.disabled = item.sold;
      btn.textContent = item.sold ? "SOLD OUT" : `購入する（${item.price} G）`;
      btn.addEventListener("click", () => {
        if (item.sold) return;
        if ((saveData.gold || 0) < item.price) {
          alert("ゴールドが足りません。");
          return;
        }
        saveData.gold -= item.price;
        item.sold = true;
        const bought = {
          ...JSON.parse(JSON.stringify(item.cardInst)),
          uid: `card_shop_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
        };
        saveData.ownedCards.push(bought);
        recordRunAcquiredCard(bought);
        persistSaveData();
        renderShopScreen();
      });
      wrap.appendChild(btn);
      buyCardsGrid.appendChild(wrap);
    }
  }

  // 5. 販売装備一覧
  const buyEquipsGrid = root.querySelector("#shop-buy-equips-grid");
  if (buyEquipsGrid) {
    for (const item of shop.shopEquips) {
      const res = resolveEquipment(item.eqInst);
      if (!res) continue;
      const box = document.createElement("div");
      box.className = "detail-chip";
      box.style.margin = "0";
      box.innerHTML = `
        <div>
          ${getElementBadgeHtml(res.element)}
          <strong>${res.name}</strong> (${res.rarity})
          <div class="sub-text" style="font-size:0.76rem; margin-top:4px;">${formatWeaponStats(res)}</div>
        </div>
        <button class="btn btn-small ${item.sold ? "btn-secondary" : "btn-primary"}" style="margin-top:8px; width:100%;" ${
          item.sold ? "disabled" : ""
        }>
          ${item.sold ? "SOLD OUT" : `装備を購入（${item.price} G）`}
        </button>
      `;
      box.querySelector("button")?.addEventListener("click", () => {
        if (item.sold) return;
        if ((saveData.gold || 0) < item.price) {
          alert("ゴールドが足りません。");
          return;
        }
        saveData.gold -= item.price;
        item.sold = true;
        saveData.ownedEquipments.push(JSON.parse(JSON.stringify(item.eqInst)));
        persistSaveData();
        renderShopScreen();
      });
      buyEquipsGrid.appendChild(box);
    }
  }

  root.querySelector("#btn-clear-fusion-pick")?.addEventListener("click", () => {
    shop.fusionBaseUid = null;
    shop.fusionMaterialUid = null;
    renderShopScreen();
  });

  root.querySelector("#btn-shop-next-wave")?.addEventListener("click", () => {
    if (typeof latestShopCallbacks.onLeaveShop === "function") {
      latestShopCallbacks.onLeaveShop();
    }
  });
}

/**
 * 合成後のカードインスタンスを生成（レアリティ上昇＋強化ボーナス付与）
 */
function buildSynthesizedCardPreview(baseInst, matInst) {
  if (typeof CardMod.synthesizeCards === "function") {
    return CardMod.synthesizeCards(baseInst, matInst);
  }

  const next = JSON.parse(JSON.stringify(baseInst));
  const curIdx = RARITY_ORDER.indexOf(next.rarity || "N");
  const matIdx = RARITY_ORDER.indexOf(matInst.rarity || "N");
  const targetIdx = Math.min(
    RARITY_ORDER.length - 1,
    Math.max(curIdx + 1, matIdx + 1)
  );
  next.rarity = RARITY_ORDER[targetIdx];
  next.synthLevel = (next.synthLevel || 0) + 1;

  // カスタム補正値がある場合はプラス効果を強化
  if (next.plus && typeof next.plus === "object") {
    for (const k of Object.keys(next.plus)) {
      if (typeof next.plus[k] === "number") {
        next.plus[k] = Number((next.plus[k] * 1.15).toFixed(2));
      }
    }
  }

  return next;
}

/**
 * 合成前と合成後の2枚のカードを横に並べて比較するUIボックス生成
 */
function renderTwoCardComparisonBox({
  heading,
  beforeLabel,
  afterLabel,
  beforeInst,
  afterInst,
  actionHtml
}) {
  const beforeRes = resolveCard(beforeInst);
  const afterRes = resolveCard(afterInst);

  const wrapper = document.createElement("div");
  wrapper.innerHTML = `
    <div style="font-weight:800; color:#fde047; margin-bottom:6px; font-size:0.95rem;">${heading}</div>
    <div class="fusion-compare-grid">
      <div class="fusion-compare-col" id="col-before">
        <div class="fusion-compare-label before">${beforeLabel}</div>
      </div>

      <div class="fusion-arrow-box">
        <div>➡ 合成進化 ➡</div>
        <div class="sub-text" style="font-size:0.75rem; color:#6ee7b7; margin:4px 0;">
          レアリティ: ${beforeRes?.rarity || "N"} ➡ <strong>${afterRes?.rarity || "R"}</strong>
        </div>
        <div style="margin-top:8px;">${actionHtml || ""}</div>
      </div>

      <div class="fusion-compare-col" id="col-after">
        <div class="fusion-compare-label after">${afterLabel}</div>
      </div>
    </div>
  `;

  const colBefore = wrapper.querySelector("#col-before");
  const colAfter = wrapper.querySelector("#col-after");

  if (colBefore && beforeInst) {
    const elBefore = createCardElement(beforeInst);
    colBefore.appendChild(elBefore);
  }
  if (colAfter && afterInst) {
    const elAfter = createCardElement(afterInst);
    elAfter.classList.add("consume-checked");
    colAfter.appendChild(elAfter);
  }

  return wrapper;
}
