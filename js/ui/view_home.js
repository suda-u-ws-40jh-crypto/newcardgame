// ==========================================
// js/ui/view_home.js : 拠点画面（ショップ常時保証・エンドレス起動保証・倉庫・合成）
// ==========================================

import {
  appState, persistSaveData, getAllEquippedCardUids,
  getCurrentTurnConsumeLimit, getCurrentPackDrawCount,
  getMaxSocketsPerEquipment, ENDLESS_CARRYOVER_CARD_LIMIT, getShopUpgradeCost
} from "../core/state.js";

import { STAGES, ALLIES, RARITIES, CARD_TYPE_LABELS, findCharacterMaster } from "../core/masters.js";
import { getFusionCost, buildFusedCardInstance, executeCardFusion } from "../core/synthesis.js";
import {
  syncGlobalHeaderStats, getElementBadgeHtml, getRoleBadgeHtml, createCardElement,
  groupCardsIntoStacks, paginateItems, filterCardStacks, renderPartyGearEditor,
  openModal, openRarityRatesModal
} from "./components.js";
import { renderShopPanel } from "./view_shop.js";

const warehouseState = { keyword: "", cardType: "all", rarity: "all", element: "all", plusStat: "all", minusStat: "all", page: 1 };
let selectedFusionBaseUid = null;
let selectedFusionMatUid = null;
let latestHomeCallbacks = {};

function buildRarityOptionsHtml(val = "all", prefix = "レア度: 全て") {
  return [`<option value="all" ${val === "all" ? "selected" : ""}>${prefix}</option>`, ...RARITIES.map(r => `<option value="${r}" ${val === r ? "selected" : ""}>${r}</option>`)].join("");
}

/**
 * index.html にショップタブが無い場合でも自動で追加し、絶対に消えないように保証する
 */
function ensureShopTabExists() {
  let shopBtn = document.querySelector('.tab-btn[data-tab="tab-shop"]');
  let shopPanel = document.getElementById("tab-shop");

  if (!shopBtn) {
    const anyTabBtn = document.querySelector(".tab-btn");
    if (anyTabBtn && anyTabBtn.parentElement) {
      shopBtn = document.createElement("button");
      shopBtn.type = "button";
      shopBtn.className = "tab-btn";
      shopBtn.dataset.tab = "tab-shop";
      shopBtn.textContent = "🛒 ショップ";
      anyTabBtn.parentElement.appendChild(shopBtn);
    }
  }

  if (!shopPanel) {
    const anyTabPanel = document.querySelector(".tab-content");
    if (anyTabPanel && anyTabPanel.parentElement) {
      shopPanel = document.createElement("div");
      shopPanel.id = "tab-shop";
      shopPanel.className = "tab-content";
      anyTabPanel.parentElement.appendChild(shopPanel);
    }
  }
  return shopPanel;
}

/**
 * index.html にエンドレス開始ボタンが無い場合でもステージ一覧に自動追加する
 */
function ensureEndlessButtonExists() {
  let btn = document.getElementById("btn-start-endless");
  if (!btn) {
    const stageListEl = document.getElementById("stage-list");
    if (stageListEl && stageListEl.parentElement) {
      const box = document.createElement("div");
      box.id = "endless-auto-card";
      box.className = "stage-card";
      box.innerHTML = `
        <div class="stage-card-header">
          <strong style="color:#e9d5ff;">♾️ エンドレス深淵モード</strong>
          <span class="badge">制限3T / 最高記録から開始可</span>
        </div>
        <p class="sub-text">消費カードを最大12枚持ち込んで挑戦。1WAVEごとに敵が超急上昇！途中撤退・敗北時に最大4枚を持ち帰れます。</p>
        <button type="button" id="btn-start-endless" class="btn btn-accent">♾️ エンドレス深淵に出撃</button>
      `;
      stageListEl.parentElement.insertBefore(box, stageListEl.nextSibling);
      btn = box.querySelector("#btn-start-endless");
    }
  }
  return btn;
}

export function renderHomeScreen(callbacks = {}) {
  latestHomeCallbacks = { ...latestHomeCallbacks, ...callbacks };
  if (typeof window !== "undefined") {
    window.__refreshGameViews = () => renderHomeScreen(latestHomeCallbacks);
  }

  const { saveData } = appState;
  if (!saveData) return;

  const shopPanel = ensureShopTabExists();
  ensureEndlessButtonExists();
  ensureWarehouseFilterToolbar();
  syncGlobalHeaderStats();
  bindHomeStaticEvents();

  const bannerEl = document.getElementById("suspended-run-banner");
  if (bannerEl) {
    if (saveData.suspendedRun?.runState) {
      const bs = saveData.suspendedRun.runState.battleState;
      bannerEl.classList.remove("hidden");
      bannerEl.innerHTML = `
        <div><strong>⏸ 中断中のバトル</strong> <span class="sub-text">${bs?.stageName || ""} (WAVE ${bs?.majorWave || 1}-${bs?.minorWave || 1})</span></div>
        <div style="display:flex; gap:8px;">
          <button type="button" id="btn-resume-suspended" class="btn btn-primary">▶ 再開</button>
          <button type="button" id="btn-discard-suspended" class="btn btn-small btn-danger">破棄</button>
        </div>
      `;
      bannerEl.querySelector("#btn-resume-suspended")?.addEventListener("click", () => latestHomeCallbacks.onResumeSuspended?.());
      bannerEl.querySelector("#btn-discard-suspended")?.addEventListener("click", () => {
        if (!confirm("中断データを破棄しますか？")) return;
        saveData.suspendedRun = null; persistSaveData(); renderHomeScreen();
      });
    } else {
      bannerEl.classList.add("hidden");
      bannerEl.innerHTML = "";
    }
  }

  const stageListEl = document.getElementById("stage-list");
  if (stageListEl) {
    stageListEl.innerHTML = STAGES.map(st => {
      const isCleared = (saveData.clearedStageIds || []).includes(st.id);
      const badgeColor = st.category === "farm_gold" ? "background:#ca8a04;color:#0f172a;" : st.category === "farm_card" ? "background:#7c3aed;color:#fff;" : "";
      return `
        <div class="stage-card">
          <div class="stage-card-header">
            <strong>${st.name}</strong>
            <div>
              ${st.category !== "normal" ? `<span class="badge" style="${badgeColor}">周回用</span>` : ""}
              ${isCleared ? `<span class="badge badge-clear">CLEAR</span>` : ""}
              <span class="badge">WAVE ${st.majorWaves}-${st.minorWavesPerMajor} / 制限${st.maxTurns}T</span>
            </div>
          </div>
          <p class="sub-text">${st.description}</p>
          <button type="button" class="btn btn-primary btn-start-stage" data-stage-id="${st.id}">出撃する</button>
        </div>
      `;
    }).join("");
    stageListEl.querySelectorAll(".btn-start-stage").forEach(btn => btn.addEventListener("click", () => {
      if ((saveData.partyAllyIds || []).length === 0) { alert("パーティーを編成してください。"); return; }
      latestHomeCallbacks.onStartStage?.(btn.dataset.stageId);
    }));
  }

  const upgEl = document.getElementById("home-upgrades-summary");
  if (upgEl) {
    upgEl.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
        <h4 style="margin:0;">強化ステータス ＆ エンドレス記録</h4>
        <button type="button" id="btn-home-show-rates" class="btn btn-small btn-secondary">📊 排出率を見る</button>
      </div>
      <div class="upgrades-grid-mini" style="margin-top:8px;">
        <div>エンドレス最高到達: <strong style="color:#fde047;">WAVE ${saveData.endlessMaxMajorWave || 1}-${saveData.endlessMaxMinorWave || 1}</strong></div>
        <div>持ち帰り上限: <strong>${ENDLESS_CARRYOVER_CARD_LIMIT} 枚</strong></div>
        <div>消費上限: <strong>${getCurrentTurnConsumeLimit()} 枚/人</strong>（次:${getShopUpgradeCost("consumeLimitLevel").toLocaleString("ja-JP")}G）</div>
        <div>パック排出: <strong>${getCurrentPackDrawCount()} 枚</strong>（次:${getShopUpgradeCost("packCountLevel").toLocaleString("ja-JP")}G）</div>
        <div>装備/キャラ枠: <strong>${getMaxSocketsPerEquipment()} 枠</strong>（次:${getShopUpgradeCost("socketLevel").toLocaleString("ja-JP")}G）</div>
        <div>運気レベル: <strong>Lv.${saveData.upgrades?.luckLevel || 0}</strong>（次:${getShopUpgradeCost("luckLevel").toLocaleString("ja-JP")}G）</div>
      </div>
    `;
    upgEl.querySelector("#btn-home-show-rates")?.addEventListener("click", () => {
      openRarityRatesModal(saveData.upgrades?.luckLevel || 0);
    });
  }

  const partyAllies = (saveData.partyAllyIds || []).slice(0, 3).map(id => findCharacterMaster(id)).filter(Boolean);
  renderPartyGearEditor(document.getElementById("party-slots"), partyAllies, () => renderHomeScreen(), { allowRemoveFromParty: true });
  renderAllyRosterTab();
  renderWarehouseTab();
  renderSynthesisTab();

  if (shopPanel) {
    renderShopPanel(shopPanel, { onChanged: () => renderHomeScreen() });
  }
}

function ensureWarehouseFilterToolbar() {
  const gridEl = document.getElementById("owned-cards-list");
  if (!gridEl || document.getElementById("warehouse-custom-search-bar")) return;
  const bar = document.createElement("div");
  bar.id = "warehouse-custom-search-bar";
  bar.className = "warehouse-search-toolbar";
  bar.innerHTML = `
    <input type="text" id="wh-search-keyword" placeholder="キーワード検索..." value="${warehouseState.keyword}" />
    <select id="wh-search-type">
      <option value="all">種別: 全て</option>
      ${Object.entries(CARD_TYPE_LABELS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}
    </select>
    <select id="wh-search-rarity">${buildRarityOptionsHtml(warehouseState.rarity)}</select>
    <select id="wh-search-element">
      <option value="all">属性: 全て</option>
      <option value="fire">🔥火</option><option value="water">💧水</option><option value="wind">🍃風</option>
      <option value="light">✨光</option><option value="dark">🌙闇</option><option value="none">⚪無</option>
    </select>
    <select id="wh-search-plus">
      <option value="all">プラス: 全て</option>
      <option value="maxHp">HP</option><option value="physAtk">物攻</option><option value="specAtk">特攻</option>
      <option value="physDef">物防</option><option value="specDef">特防</option><option value="speed">速度</option>
    </select>
    <select id="wh-search-minus">
      <option value="all">マイナス: 全て</option>
      <option value="maxHp">HP</option><option value="physAtk">物攻</option><option value="specAtk">特攻</option>
      <option value="physDef">物防</option><option value="specDef">特防</option><option value="speed">速度</option>
      <option value="percent">割合(%)</option><option value="mult">負の乗算</option>
    </select>
    <button type="button" id="wh-search-reset" class="btn btn-small btn-secondary">リセット</button>
  `;
  gridEl.parentElement.insertBefore(bar, gridEl);

  bar.querySelector("#wh-search-keyword").addEventListener("input", e => { warehouseState.keyword = e.target.value; warehouseState.page = 1; renderWarehouseTab(); });
  ["type", "rarity", "element", "plus", "minus"].forEach(k => {
    bar.querySelector(`#wh-search-${k}`).addEventListener("change", e => {
      warehouseState[k === "type" ? "cardType" : k === "plus" ? "plusStat" : k === "minus" ? "minusStat" : k] = e.target.value;
      warehouseState.page = 1; renderWarehouseTab();
    });
  });
  bar.querySelector("#wh-search-reset").addEventListener("click", () => {
    Object.assign(warehouseState, { keyword: "", cardType: "all", rarity: "all", element: "all", plusStat: "all", minusStat: "all", page: 1 });
    ["keyword", "type", "rarity", "element", "plus", "minus"].forEach(k => { bar.querySelector(`#wh-search-${k}`).value = k === "keyword" ? "" : "all"; });
    renderWarehouseTab();
  });
}

function openEndlessDeckSelectionModal() {
  const { saveData } = appState;
  const maxMaj = Math.max(1, Number(saveData.endlessMaxMajorWave || 1));
  const equippedSet = new Set(getAllEquippedCardUids());
  const freeCards = (saveData.ownedCards || []).filter(c =>
    ["battle", "skill_attack", "skill_heal"].includes(c.cardType) && !equippedSet.has(c.uid)
  );
  const selectedUids = new Set();
  let startMajorWave = 1;

  openModal("♾️ エンドレス深淵：開始WAVE ＆ 持ち込みカード選択", (bodyEl, close) => {
    const waveOpts = [];
    for (let w = 1; w <= maxMaj; w++) {
      waveOpts.push(`<option value="${w}" ${w === startMajorWave ? "selected" : ""}>WAVE ${w}-1 から開始</option>`);
    }

    const render = () => {
      bodyEl.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px; padding:10px; background:rgba(15,23,42,0.85); border-radius:8px; border:1px solid #a855f7;">
          <div>
            <label><strong>開始WAVE:</strong>
              <select id="endless-start-wave" style="padding:4px 8px; background:#020617; color:#fde047; border:1px solid #facc15; border-radius:6px; font-weight:800;">
                ${waveOpts.join("")}
              </select>
            </label>
            <div class="sub-text" style="margin:3px 0 0 0;">最高到達: WAVE ${maxMaj}-${saveData.endlessMaxMinorWave || 1} ／ 持ち込み: ${selectedUids.size}/12枚（道中のパック取得札も使用可）</div>
          </div>
          <div style="display:flex; gap:8px;">
            <button type="button" id="btn-endless-auto" class="btn btn-small btn-secondary">上位12枚自動</button>
            <button type="button" id="btn-endless-go" class="btn btn-primary">♾️ 出撃！</button>
          </div>
        </div>
        <div id="endless-deck-grid" class="card-grid" style="max-height:400px; overflow-y:auto;"></div>
      `;
      bodyEl.querySelector("#endless-start-wave").value = String(startMajorWave);
      bodyEl.querySelector("#endless-start-wave").addEventListener("change", e => { startMajorWave = Number(e.target.value); });

      const grid = bodyEl.querySelector("#endless-deck-grid");
      if (freeCards.length === 0) {
        grid.innerHTML = `<p class="sub-text">持ち込める消費系カードがありませんが、そのまま出撃できます（基本攻撃・防御＋WAVE報酬で戦えます）。</p>`;
      } else {
        for (const c of freeCards) {
          const picked = selectedUids.has(c.uid);
          const el = createCardElement(c, { statusLabel: picked ? "持ち込み ✓" : "" });
          el.style.cursor = "pointer";
          if (picked) el.style.outline = "2px solid #38bdf8";
          el.addEventListener("click", () => {
            if (selectedUids.has(c.uid)) selectedUids.delete(c.uid);
            else if (selectedUids.size < 12) selectedUids.add(c.uid);
            render();
          });
          grid.appendChild(el);
        }
      }

      bodyEl.querySelector("#btn-endless-auto")?.addEventListener("click", () => {
        selectedUids.clear();
        [...freeCards]
          .sort((a, b) => RARITIES.indexOf(b.rarity) - RARITIES.indexOf(a.rarity))
          .slice(0, 12)
          .forEach(x => selectedUids.add(x.uid));
        render();
      });
      bodyEl.querySelector("#btn-endless-go")?.addEventListener("click", () => {
        const chosen = Array.from(selectedUids);
        close();
        if (typeof latestHomeCallbacks.onStartEndless === "function") {
          latestHomeCallbacks.onStartEndless(chosen, startMajorWave);
        } else {
          alert("main.js に onStartEndless の接続が見つかりません。確認してください。");
        }
      });
    };
    render();
  });
}

function bindHomeStaticEvents() {
  document.querySelectorAll(".tab-btn").forEach(btn => {
    if (btn.dataset.homeTabBound === "1") return;
    btn.dataset.homeTabBound = "1";
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
      document.querySelectorAll(".tab-content").forEach(c => c.classList.remove("active"));
      btn.classList.add("active");
      const target = document.getElementById(btn.dataset.tab);
      if (target) target.classList.add("active");
      if (btn.dataset.tab === "tab-shop" && target) {
        renderShopPanel(target, { onChanged: () => renderHomeScreen() });
      }
    });
  });

  const endlessBtn = document.getElementById("btn-start-endless");
  if (endlessBtn && endlessBtn.dataset.endlessBound !== "1") {
    endlessBtn.dataset.endlessBound = "1";
    endlessBtn.addEventListener("click", () => {
      if ((appState.saveData?.partyAllyIds || []).length === 0) { alert("パーティーを編成してください。"); return; }
      openEndlessDeckSelectionModal();
    });
  }

  const prevBtn = document.getElementById("btn-warehouse-prev-page");
  if (prevBtn && prevBtn.dataset.whBound !== "1") {
    prevBtn.dataset.whBound = "1";
    prevBtn.addEventListener("click", () => { if (warehouseState.page > 1) { warehouseState.page -= 1; renderWarehouseTab(); } });
  }
  const nextBtn = document.getElementById("btn-warehouse-next-page");
  if (nextBtn && nextBtn.dataset.whBound !== "1") {
    nextBtn.dataset.whBound = "1";
    nextBtn.addEventListener("click", () => { warehouseState.page += 1; renderWarehouseTab(); });
  }
}

function renderAllyRosterTab() {
  const { saveData } = appState;
  const el = document.getElementById("ally-roster-list");
  if (!el) return;
  el.innerHTML = ALLIES.map(ally => {
    const unlocked = (saveData.unlockedAllyIds || []).includes(ally.id);
    const inParty = (saveData.partyAllyIds || []).includes(ally.id);
    const btn = !unlocked
      ? `<button type="button" class="btn btn-small btn-accent btn-unlock-ally" data-id="${ally.id}" data-cost="${ally.unlockCost}">🔓 解放 (${ally.unlockCost.toLocaleString("ja-JP")}G)</button>`
      : inParty ? `<span class="badge badge-clear">編成中</span>`
      : `<button type="button" class="btn btn-small btn-primary btn-join-party" data-id="${ally.id}">＋ 編成</button>`;
    return `<div class="roster-card"><div class="roster-card-top"><div>${getElementBadgeHtml(ally.element)} <strong>${ally.name}</strong> ${getRoleBadgeHtml(ally.role)}</div>${btn}</div></div>`;
  }).join("");
  el.querySelectorAll(".btn-unlock-ally").forEach(b => b.addEventListener("click", () => {
    const cost = Number(b.dataset.cost);
    if (saveData.gold < cost) { alert("ゴールド不足"); return; }
    saveData.gold -= cost; saveData.unlockedAllyIds.push(b.dataset.id);
    if (saveData.partyAllyIds.length < 3) saveData.partyAllyIds.push(b.dataset.id);
    persistSaveData(); renderHomeScreen();
  }));
  el.querySelectorAll(".btn-join-party").forEach(b => b.addEventListener("click", () => {
    if (saveData.partyAllyIds.length >= 3) { alert("最大3人までです。"); return; }
    saveData.partyAllyIds.push(b.dataset.id); persistSaveData(); renderHomeScreen();
  }));
}

function renderWarehouseTab() {
  const { saveData } = appState;
  const grid = document.getElementById("owned-cards-list");
  if (!grid) return;
  const equippedSet = new Set(getAllEquippedCardUids());
  const filtered = filterCardStacks(groupCardsIntoStacks(saveData.ownedCards || []), warehouseState);
  const paged = paginateItems(filtered, warehouseState.page, 12);
  warehouseState.page = paged.currentPage;

  const ind = document.getElementById("warehouse-page-indicator");
  if (ind) ind.textContent = `${paged.currentPage} / ${paged.totalPages} ページ（2列×6行・全${saveData.ownedCards.length}枚）`;
  grid.innerHTML = "";
  for (const st of paged.slice) {
    const eqCnt = st.items.filter(it => equippedSet.has(it.uid)).length;
    grid.appendChild(createCardElement(st.representative, { stackCount: st.items.length, statusLabel: eqCnt > 0 ? `装着:${eqCnt}` : "" }));
  }
}

function renderSynthesisTab() {
  const { saveData } = appState;
  const container = document.getElementById("synthesis-candidates-list");
  if (!container) return;
  const equippedSet = new Set(getAllEquippedCardUids());
  const free = (saveData.ownedCards || []).filter(c => !equippedSet.has(c.uid));

  const base = free.find(c => c.uid === selectedFusionBaseUid) || null;
  const mat = free.find(c => c.uid === selectedFusionMatUid) || null;
  if (!base) selectedFusionBaseUid = null;
  if (!mat) selectedFusionMatUid = null;
  const preview = base && mat && base.cardType === mat.cardType ? buildFusedCardInstance(base, mat) : null;

  container.innerHTML = `
    <div class="fusion-workbench">
      <div class="fusion-slots-row">
        <div class="fusion-slot-box"><div class="sub-text">① ベース</div><div id="f-base"></div></div>
        <div class="fusion-plus-sign">＋</div>
        <div class="fusion-slot-box"><div class="sub-text">② 素材（同種）</div><div id="f-mat"></div></div>
        <div class="fusion-plus-sign">＝</div>
        <div class="fusion-slot-box"><div class="sub-text">③ 強化結果（レア度維持/+上昇）</div><div id="f-prev"></div></div>
      </div>
      <div style="display:flex; justify-content:space-between; margin-top:10px; align-items:center;">
        <span>費用: <strong>${base ? `${getFusionCost(base).toLocaleString("ja-JP")} G` : "-"}</strong></span>
        <div style="display:flex; gap:8px;">
          <button type="button" id="btn-f-clr" class="btn btn-small btn-secondary">解除</button>
          <button type="button" id="btn-f-go" class="btn btn-primary" ${!preview ? "disabled" : ""}>✨ 合成実行</button>
        </div>
      </div>
    </div>
    <div id="f-pool" class="card-grid" style="margin-top:10px;"></div>
  `;
  if (base) container.querySelector("#f-base").appendChild(createCardElement(base));
  if (mat) container.querySelector("#f-mat").appendChild(createCardElement(mat));
  if (preview) container.querySelector("#f-prev").appendChild(createCardElement(preview));

  const pool = container.querySelector("#f-pool");
  for (const c of free) {
    const el = createCardElement(c, { statusLabel: c.uid === selectedFusionBaseUid ? "ベース" : c.uid === selectedFusionMatUid ? "素材" : "" });
    el.style.cursor = "pointer";
    el.addEventListener("click", () => {
      if (c.uid === selectedFusionBaseUid) selectedFusionBaseUid = null;
      else if (c.uid === selectedFusionMatUid) selectedFusionMatUid = null;
      else if (!selectedFusionBaseUid) selectedFusionBaseUid = c.uid;
      else selectedFusionMatUid = c.uid;
      renderSynthesisTab();
    });
    pool.appendChild(el);
  }
  container.querySelector("#btn-f-clr")?.addEventListener("click", () => { selectedFusionBaseUid = null; selectedFusionMatUid = null; renderSynthesisTab(); });
  container.querySelector("#btn-f-go")?.addEventListener("click", () => {
    const res = executeCardFusion(selectedFusionBaseUid, selectedFusionMatUid);
    if (!res.ok) { alert(res.reason); return; }
    selectedFusionMatUid = null;
    alert(`「${res.fusedCard.name} +${res.fusedCard.fusionCount}」に強化しました！`);
    renderHomeScreen();
  });
}