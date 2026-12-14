// ==========================================
// js/ui/debug_cheat.js : テストプレイ用チートツール
// ・ゴールド自由増減／直接設定
// ・カードパック無料開封（結果プレビュー付）
// ・ショップアップグレードレベル操作
// ・カスタムカード作成＆入手
// ==========================================

import {
  appState,
  persistSaveData,
  SHOP_UPGRADE_CONFIG,
  getCurrentPackDrawCount
} from "../core/state.js";

import {
  RARITIES,
  RARITY_EFFECT_TABLES,
  ELEMENT_NAMES,
  STAT_LABELS,
  ALL_STAT_KEYS,
  generateRandomCardInstance
} from "../core/masters.js";

import {
  syncGlobalHeaderStats,
  createCardElement,
  openModal
} from "./components.js";

function refreshActiveScreenView() {
  syncGlobalHeaderStats();
  if (document.getElementById("screen-home")?.classList.contains("active")) {
    document.querySelector(".tab-btn.active")?.click();
  }
}

export function initDebugCheatTools() {
  if (document.getElementById("btn-floating-debug-cheat")) return;

  const btn = document.createElement("button");
  btn.id = "btn-floating-debug-cheat";
  btn.type = "button";
  btn.textContent = "🛠️ チート";
  btn.title = "テストプレイ用デバッグ・チートメニューを開く";
  btn.style.cssText = `
    position: fixed;
    right: 16px;
    bottom: 16px;
    z-index: 9999;
    padding: 8px 14px;
    border-radius: 999px;
    border: 2px solid #facc15;
    background: linear-gradient(135deg, #1e293b, #0f172a);
    color: #fde047;
    font-weight: 800;
    font-size: 0.85rem;
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.65);
    cursor: pointer;
  `;
  btn.addEventListener("click", () => openDebugCheatModal());
  document.body.appendChild(btn);
}

export function openDebugCheatModal() {
  const { saveData } = appState;
  if (!saveData) return;

  let activeTab = "gold_pack";
  let lastOpenedPackCards = [];

  // カスタムカード作成フォーム状態
  const customForm = {
    cardType: "battle",
    rarity: "UR",
    element: "fire",
    name: "",
    plusStat: "physAtk",
    plusKind: "pos_mult",
    plusValue: RARITY_EFFECT_TABLES.battle.posMult.UR,
    minusStat: "specDef",
    minusKind: "small_mult",
    minusValue: RARITY_EFFECT_TABLES.battle.smallNeg.UR,
    amount: 1
  };

  const applyTableDefaultsToCustomForm = () => {
    const tbl = RARITY_EFFECT_TABLES[customForm.cardType];
    const r = customForm.rarity;
    if (customForm.plusKind === "pos_mult") customForm.plusValue = tbl.posMult[r];
    else if (customForm.plusKind === "neg_large") customForm.plusValue = tbl.largeNeg[r];
    else customForm.plusValue = tbl.smallNeg[r];

    if (customForm.minusKind === "percent") customForm.minusValue = tbl.percentWeak[r];
    else if (customForm.minusKind === "large_mult") customForm.minusValue = tbl.largeNeg[r];
    else customForm.minusValue = tbl.smallNeg[r];
  };

  const buildPreviewCardFromForm = () => {
    const minusObj =
      customForm.minusKind === "percent"
        ? { stat: customForm.minusStat, type: "percent", value: Number(customForm.minusValue) }
        : { stat: customForm.minusStat, type: "mult", value: Number(customForm.minusValue) };

    return generateRandomCardInstance({
      forceCardType: customForm.cardType,
      forceRarity: customForm.rarity,
      element: customForm.element,
      forceName: customForm.name.trim() || undefined,
      forcePlusStat: customForm.plusStat,
      forcePlusValue: Number(customForm.plusValue),
      forceMinusObj: minusObj
    });
  };

  openModal("🛠️ テストプレイ用チートメニュー", bodyEl => {
    const renderCheatBody = () => {
      bodyEl.innerHTML = `
        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:12px; border-bottom:1px solid #334155; padding-bottom:8px;">
          <button type="button" class="btn btn-small ${activeTab === "gold_pack" ? "btn-primary" : "btn-secondary"}" data-cheat-tab="gold_pack">
            💰 ゴールド＆無料パック
          </button>
          <button type="button" class="btn btn-small ${activeTab === "upgrades" ? "btn-primary" : "btn-secondary"}" data-cheat-tab="upgrades">
            ⬆️ ショップアップグレード操作
          </button>
          <button type="button" class="btn btn-small ${activeTab === "custom_card" ? "btn-primary" : "btn-secondary"}" data-cheat-tab="custom_card">
            🃏 カスタムカード作成・入手
          </button>
        </div>
        <div id="cheat-tab-content"></div>
      `;

      bodyEl.querySelectorAll("[data-cheat-tab]").forEach(b => {
        b.addEventListener("click", () => {
          activeTab = b.dataset.cheatTab;
          renderCheatBody();
        });
      });

      const contentEl = bodyEl.querySelector("#cheat-tab-content");

      if (activeTab === "gold_pack") {
        const packCount = getCurrentPackDrawCount();
        contentEl.innerHTML = `
          <div style="padding:12px; background:rgba(15,23,42,0.8); border:1px solid #475569; border-radius:8px; margin-bottom:14px;">
            <h4 style="margin:0 0 8px 0;">💰 所持ゴールドの自由増減</h4>
            <div style="font-size:1.1rem; margin-bottom:10px;">
              現在の所持ゴールド: <strong style="color:#facc15; font-size:1.3rem;">${saveData.gold} G</strong>
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:10px;">
              <button type="button" class="btn btn-small btn-primary" data-gold-delta="500">+500 G</button>
              <button type="button" class="btn btn-small btn-primary" data-gold-delta="5000">+5,000 G</button>
              <button type="button" class="btn btn-small btn-primary" data-gold-delta="50000">+50,000 G</button>
              <button type="button" class="btn btn-small btn-danger" data-gold-delta="-500">-500 G</button>
              <button type="button" class="btn btn-small btn-danger" data-gold-delta="-5000">-5,000 G</button>
              <button type="button" class="btn btn-small btn-secondary" id="btn-cheat-gold-zero">0 Gにする</button>
            </div>
            <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
              <input type="number" id="input-cheat-gold-val" value="${saveData.gold}"
                style="width:140px; padding:6px 8px; border-radius:6px; border:1px solid #64748b; background:#020617; color:#f8fafc;" />
              <button type="button" id="btn-cheat-gold-set" class="btn btn-small btn-accent">この金額に変更</button>
              <button type="button" id="btn-cheat-gold-add" class="btn btn-small btn-primary">入力分を加算</button>
              <button type="button" id="btn-cheat-gold-sub" class="btn btn-small btn-danger">入力分を減算</button>
            </div>
          </div>

          <div style="padding:12px; background:rgba(15,23,42,0.8); border:1px solid #475569; border-radius:8px;">
            <h4 style="margin:0 0 8px 0;">🎁 無料カードパック開封（0 G）</h4>
            <p class="sub-text" style="margin:0 0 10px 0;">
              現在の運気Lv.${saveData.upgrades?.luckLevel || 0}・排出枚数 ${packCount} 枚設定で無料開封し、倉庫へ直接追加します。
            </p>
            <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-bottom:10px;">
              <button type="button" class="btn btn-primary" data-free-pack="${packCount}">
                ✨ 1パック無料開封（${packCount}枚）
              </button>
              <button type="button" class="btn btn-accent" data-free-pack="10">
                ✨ 10枚まとめて無料開封
              </button>
            </div>
            <div id="cheat-pack-result-grid" class="card-grid" style="max-height:280px; overflow-y:auto;"></div>
          </div>
        `;

        contentEl.querySelectorAll("[data-gold-delta]").forEach(b => {
          b.addEventListener("click", () => {
            const delta = Number(b.dataset.goldDelta || 0);
            saveData.gold = Math.max(0, Number(saveData.gold || 0) + delta);
            persistSaveData();
            refreshActiveScreenView();
            renderCheatBody();
          });
        });

        contentEl.querySelector("#btn-cheat-gold-zero")?.addEventListener("click", () => {
          saveData.gold = 0;
          persistSaveData();
          refreshActiveScreenView();
          renderCheatBody();
        });

        contentEl.querySelector("#btn-cheat-gold-set")?.addEventListener("click", () => {
          const val = Math.max(0, Math.floor(Number(contentEl.querySelector("#input-cheat-gold-val")?.value || 0)));
          saveData.gold = val;
          persistSaveData();
          refreshActiveScreenView();
          renderCheatBody();
        });

        contentEl.querySelector("#btn-cheat-gold-add")?.addEventListener("click", () => {
          const val = Math.floor(Number(contentEl.querySelector("#input-cheat-gold-val")?.value || 0));
          saveData.gold = Math.max(0, Number(saveData.gold || 0) + val);
          persistSaveData();
          refreshActiveScreenView();
          renderCheatBody();
        });

        contentEl.querySelector("#btn-cheat-gold-sub")?.addEventListener("click", () => {
          const val = Math.floor(Number(contentEl.querySelector("#input-cheat-gold-val")?.value || 0));
          saveData.gold = Math.max(0, Number(saveData.gold || 0) - val);
          persistSaveData();
          refreshActiveScreenView();
          renderCheatBody();
        });

        contentEl.querySelectorAll("[data-free-pack]").forEach(b => {
          b.addEventListener("click", () => {
            const drawCnt = Math.max(1, Number(b.dataset.freePack || 3));
            const luckLevel = Number(saveData.upgrades?.luckLevel || 0);
            const drawn = [];
            for (let i = 0; i < drawCnt; i++) {
              const card = generateRandomCardInstance({ luckLevel });
              saveData.ownedCards.push(card);
              drawn.push(card);
            }
            lastOpenedPackCards = drawn;
            persistSaveData();
            refreshActiveScreenView();
            renderCheatBody();
          });
        });

        const resGrid = contentEl.querySelector("#cheat-pack-result-grid");
        if (resGrid && lastOpenedPackCards.length > 0) {
          for (const c of lastOpenedPackCards) {
            resGrid.appendChild(createCardElement(c, { statusLabel: "NEW!" }));
          }
        }
      } else if (activeTab === "upgrades") {
        const rowsHtml = Object.entries(SHOP_UPGRADE_CONFIG)
          .map(([key, cfg]) => {
            const lv = Number(saveData.upgrades?.[key] || 0);
            return `
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; padding:10px; background:rgba(15,23,42,0.8); border:1px solid #475569; border-radius:8px; margin-bottom:8px;">
                <div>
                  <strong>${cfg.label}</strong>
                  <div class="sub-text" style="margin:2px 0 0 0;">現在レベル: <strong style="color:#38bdf8;">Lv.${lv}</strong></div>
                </div>
                <div style="display:flex; gap:6px;">
                  <button type="button" class="btn btn-small btn-danger" data-upg-key="${key}" data-upg-delta="-1" ${lv <= 0 ? "disabled" : ""}>−1</button>
                  <button type="button" class="btn btn-small btn-primary" data-upg-key="${key}" data-upg-delta="1">＋1</button>
                  <button type="button" class="btn btn-small btn-accent" data-upg-key="${key}" data-upg-delta="5">＋5</button>
                  <button type="button" class="btn btn-small btn-secondary" data-upg-key="${key}" data-upg-reset="1">0に戻す</button>
                </div>
              </div>
            `;
          })
          .join("");

        contentEl.innerHTML = `
          <p class="sub-text">ショップの各種アップグレードレベルを無料で増減できます。</p>
          ${rowsHtml}
        `;

        contentEl.querySelectorAll("[data-upg-key]").forEach(b => {
          b.addEventListener("click", () => {
            const k = b.dataset.upgKey;
            if (b.dataset.upgReset) {
              saveData.upgrades[k] = 0;
            } else {
              const delta = Number(b.dataset.upgDelta || 0);
              saveData.upgrades[k] = Math.max(0, Number(saveData.upgrades[k] || 0) + delta);
            }
            persistSaveData();
            refreshActiveScreenView();
            renderCheatBody();
          });
        });
      } else if (activeTab === "custom_card") {
        const statOpts = ALL_STAT_KEYS.map(
          k => `<option value="${k}">${STAT_LABELS[k]}</option>`
        ).join("");
        const rarityOpts = RARITIES.map(
          r => `<option value="${r}" ${customForm.rarity === r ? "selected" : ""}>${r}</option>`
        ).join("");
        const elemOpts = Object.entries(ELEMENT_NAMES)
          .map(
            ([k, label]) =>
              `<option value="${k}" ${customForm.element === k ? "selected" : ""}>${label}</option>`
          )
          .join("");

        contentEl.innerHTML = `
          <div style="display:grid; grid-template-columns: 1fr 210px; gap:14px; align-items:start;">
            <div style="display:flex; flex-direction:column; gap:8px; padding:10px; background:rgba(15,23,42,0.8); border:1px solid #475569; border-radius:8px;">
              <div style="display:flex; gap:8px; flex-wrap:wrap;">
                <label>種別:
                  <select id="cc-type">
                    <option value="battle" ${customForm.cardType === "battle" ? "selected" : ""}>⚔️ 戦闘消費</option>
                    <option value="equip" ${customForm.cardType === "equip" ? "selected" : ""}>🛡️ 装備専用</option>
                  </select>
                </label>
                <label>レア度:
                  <select id="cc-rarity">${rarityOpts}</select>
                </label>
                <label>属性:
                  <select id="cc-element">${elemOpts}</select>
                </label>
              </div>

              <label>カード名（空欄なら自動生成）:
                <input type="text" id="cc-name" value="${customForm.name}" placeholder="例: テスト用神話の戦術札"
                  style="width:100%; padding:5px 8px; border-radius:6px; border:1px solid #64748b; background:#020617; color:#f8fafc;" />
              </label>

              <div style="padding:8px; border:1px solid rgba(74,222,128,0.4); border-radius:6px;">
                <strong style="color:#4ade80;">▲ プラス効果枠設定</strong>
                <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:4px; align-items:center;">
                  <select id="cc-plus-stat">${statOpts}</select>
                  <select id="cc-plus-kind">
                    <option value="pos_mult" ${customForm.plusKind === "pos_mult" ? "selected" : ""}>正の乗算（緑）</option>
                    <option value="neg_large" ${customForm.plusKind === "neg_large" ? "selected" : ""}>1超負の乗算（赤緑）</option>
                    <option value="neg_small" ${customForm.plusKind === "neg_small" ? "selected" : ""}>小数負の乗算（赤緑）</option>
                  </select>
                  <input type="number" step="0.01" id="cc-plus-val" value="${customForm.plusValue}"
                    style="width:82px; padding:4px; border-radius:4px; border:1px solid #64748b; background:#020617; color:#f8fafc;" />
                </div>
              </div>

              <div style="padding:8px; border:1px solid rgba(244,114,182,0.4); border-radius:6px;">
                <strong style="color:#f9a8d4;">▼ マイナス効果枠設定</strong>
                <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:4px; align-items:center;">
                  <select id="cc-minus-stat">${statOpts}</select>
                  <select id="cc-minus-kind">
                    <option value="percent" ${customForm.minusKind === "percent" ? "selected" : ""}>割合弱体化 %（薄ピンク）</option>
                    <option value="small_mult" ${customForm.minusKind === "small_mult" ? "selected" : ""}>小数負の乗算 ✕-%（赤紫）</option>
                    <option value="large_mult" ${customForm.minusKind === "large_mult" ? "selected" : ""}>1超負の乗算 ×（赤褐色）</option>
                  </select>
                  <input type="number" step="0.01" id="cc-minus-val" value="${customForm.minusValue}"
                    style="width:82px; padding:4px; border-radius:4px; border:1px solid #64748b; background:#020617; color:#f8fafc;" />
                </div>
                <div class="sub-text" style="margin:3px 0 0 0;">
                  ※割合弱体化は「-25」等、小数負乗算は「-0.45」（表示は✕-45%）、1超負乗算は「-1.35」等を指定
                </div>
              </div>

              <div style="display:flex; gap:8px; align-items:center; justify-content:space-between; margin-top:4px;">
                <label>入手枚数:
                  <input type="number" id="cc-amount" min="1" max="20" value="${customForm.amount}"
                    style="width:60px; padding:4px; border-radius:4px; border:1px solid #64748b; background:#020617; color:#f8fafc;" /> 枚
                </label>
                <button type="button" id="btn-cc-create" class="btn btn-primary">✨ カスタムカードを入手</button>
              </div>
            </div>

            <div style="display:flex; flex-direction:column; align-items:center;">
              <div class="sub-text" style="margin-bottom:6px;">リアルタイムプレビュー</div>
              <div id="cc-live-preview" style="width:190px;"></div>
            </div>
          </div>
        `;

        contentEl.querySelector("#cc-plus-stat").value = customForm.plusStat;
        contentEl.querySelector("#cc-minus-stat").value = customForm.minusStat;

        const updatePreviewOnly = () => {
          const prevBox = contentEl.querySelector("#cc-live-preview");
          if (!prevBox) return;
          prevBox.innerHTML = "";
          prevBox.appendChild(createCardElement(buildPreviewCardFromForm()));
        };
        updatePreviewOnly();

        contentEl.querySelector("#cc-type")?.addEventListener("change", e => {
          customForm.cardType = e.target.value;
          applyTableDefaultsToCustomForm();
          renderCheatBody();
        });
        contentEl.querySelector("#cc-rarity")?.addEventListener("change", e => {
          customForm.rarity = e.target.value;
          applyTableDefaultsToCustomForm();
          renderCheatBody();
        });
        contentEl.querySelector("#cc-element")?.addEventListener("change", e => {
          customForm.element = e.target.value;
          updatePreviewOnly();
        });
        contentEl.querySelector("#cc-name")?.addEventListener("input", e => {
          customForm.name = e.target.value;
          updatePreviewOnly();
        });
        contentEl.querySelector("#cc-plus-stat")?.addEventListener("change", e => {
          customForm.plusStat = e.target.value;
          updatePreviewOnly();
        });
        contentEl.querySelector("#cc-plus-kind")?.addEventListener("change", e => {
          customForm.plusKind = e.target.value;
          applyTableDefaultsToCustomForm();
          renderCheatBody();
        });
        contentEl.querySelector("#cc-plus-val")?.addEventListener("input", e => {
          customForm.plusValue = Number(e.target.value);
          updatePreviewOnly();
        });
        contentEl.querySelector("#cc-minus-stat")?.addEventListener("change", e => {
          customForm.minusStat = e.target.value;
          updatePreviewOnly();
        });
        contentEl.querySelector("#cc-minus-kind")?.addEventListener("change", e => {
          customForm.minusKind = e.target.value;
          applyTableDefaultsToCustomForm();
          renderCheatBody();
        });
        contentEl.querySelector("#cc-minus-val")?.addEventListener("input", e => {
          customForm.minusValue = Number(e.target.value);
          updatePreviewOnly();
        });
        contentEl.querySelector("#cc-amount")?.addEventListener("input", e => {
          customForm.amount = Math.max(1, Math.min(20, Number(e.target.value) || 1));
        });

        contentEl.querySelector("#btn-cc-create")?.addEventListener("click", () => {
          const count = Math.max(1, Math.min(20, Number(customForm.amount) || 1));
          let createdSample = null;
          for (let i = 0; i < count; i++) {
            const c = buildPreviewCardFromForm();
            saveData.ownedCards.push(c);
            createdSample = c;
          }
          persistSaveData();
          refreshActiveScreenView();
          alert(`「${createdSample.name}」（${createdSample.rarity}）を ${count} 枚入手しました！`);
        });
      }
    };

    renderCheatBody();
  });
}

if (typeof window !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initDebugCheatTools);
  } else {
    initDebugCheatTools();
  }
}
