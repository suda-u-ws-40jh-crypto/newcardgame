// ==========================================
// js/ui/view_home.js : 旧3カラム拠点UI × 倉庫破棄 × 編成カード効果反映ステータス × 拡充検索 × 合成揃い上位表示 × エンドレス持込検索
// ==========================================

import {
 appState, persistSaveData, getAllEquippedCardUids,
 getCurrentTurnConsumeLimit, getCurrentTurnHandDrawCount,
 getCurrentPackDrawCount, getMaxSocketsPerEquipment,
 ENDLESS_CARRYOVER_CARD_LIMIT, getShopUpgradeCost,
 discardCardByUid, discardCardsByUids
} from "../core/state.js";

import {
 STAGES, ALLIES, RARITIES, CARD_TYPE_LABELS, STAT_LABELS,
 findCharacterMaster, resolveCard, formatCompactNumber
} from "../core/masters.js";
import { getFusionCost, buildFusedCardInstance, executeCardFusion } from "../core/synthesis.js";
import { computeAllyEffectiveStats } from "../battle/calc_flip.js";
import {
 syncGlobalHeaderStats, getElementBadgeHtml, getRoleBadgeHtml, createCardElement,
 groupCardsIntoStacks, paginateItems, filterCardStacks, renderPartyGearEditor,
 openModal, openRarityRatesModal, openCardDetailModal
} from "./components.js";
import { renderShopPanel } from "./view_shop.js";

const warehouseState = {
 keyword: "",
 cardType: "all",
 rarity: "all",
 element: "all",
 plusStat: "all",
 minusStat: "all",
 minusType: "all",
 skillCategory: "all",
 targetType: "all",
 fusionFilter: "all",
 dupOnly: false,
 sortBy: "default",
 equipFilter: "ALL",
 page: 1
};

const ROSTER_STAT_KEYS = ["maxHp", "physAtk", "specAtk", "physDef", "specDef", "speed"];

let selectedFusionBaseUid = null;
let selectedFusionMatUid = null;
let latestHomeCallbacks = {};

function getCardDupKey(cardInst) {
 const rc = resolveCard(cardInst);
 if (!rc) return cardInst.uid;
 return `${rc.cardType}|${rc.name}|${rc.rarity}|${rc.element}`;
}

function buildDuplicateGroups(cards = []) {
 const map = new Map();
 for (const c of cards) {
 const rc = resolveCard(c);
 if (!rc) continue;
 const key = getCardDupKey(c);
 if (!map.has(key)) map.set(key, { key, rep: rc, items: [] });
 map.get(key).items.push(c);
 }
 const counts = new Map();
 const readyGroups = [];
 for (const [key, g] of map.entries()) {
 counts.set(key, g.items.length);
 if (g.items.length >= 2) {
 g.items.sort((a, b) => Number(resolveCard(b)?.fusionCount || 0) - Number(resolveCard(a)?.fusionCount || 0));
 g.rep = resolveCard(g.items[0]);
 readyGroups.push(g);
 }
 }
 readyGroups.sort((a, b) =>
 b.items.length - a.items.length ||
 RARITIES.indexOf(b.rep.rarity) - RARITIES.indexOf(a.rep.rarity) ||
 Number(b.rep.fusionCount || 0) - Number(a.rep.fusionCount || 0)
 );
 return { counts, readyGroups };
}

function renderAllyEffectiveStatsHtml(eff) {
 if (!eff) return "";

 const cellsHtml = ROSTER_STAT_KEYS.map(k => {
 const label = k === "maxHp" ? "HP" : (STAT_LABELS[k] || k);
 const finalVal = k === "maxHp" ? eff.rawMaxHp : eff[k];
 const baseVal = eff.baseStatsOnly?.[k] ?? 0;
 const cardDelta = eff.deltas?.[k] ?? 0;
 const totalDelta = eff.totalDeltas?.[k] ?? 0;

 const valCls = finalVal < 0 ? "stat-neg" : "";
 let deltaHtml = "";
 if (totalDelta !== 0) {
 const sign = totalDelta > 0 ? "+" : "";
 const color = totalDelta > 0 ? "#4ade80" : "#fb7185";
 deltaHtml = `<span style="color:${color}; font-size:0.63rem; font-weight:700;">(${sign}${formatCompactNumber(totalDelta)})</span>`;
 }

 const cardTag = cardDelta !== 0
 ? `<div style="font-size:0.59rem; color:${cardDelta > 0 ? "#7dd3fc" : "#fda4af"}; line-height:1.1;">カード${cardDelta > 0 ? "+" : ""}${formatCompactNumber(cardDelta)}</div>`
 : `<div style="font-size:0.59rem; color:#64748b; line-height:1.1;">素:${formatCompactNumber(baseVal)}</div>`;

 return `
 <div class="roster-eff-stat-cell">
 <div class="roster-eff-stat-label">${label}</div>
 <div class="roster-eff-stat-val"><strong class="${valCls}">${formatCompactNumber(finalVal)}</strong> ${deltaHtml}</div>
 ${cardTag}
 </div>
 `;
 }).join("");

 const cardsList = eff.appliedEquipCards || [];
 const flipBadge = eff.flipTriggered
 ? `<span class="socket-pill" style="font-size:0.62rem; padding:1px 5px; background:rgba(234,179,8,0.28); color:#fde047; border-color:#facc15;">⚡負乗算反転中</span>`
 : "";
 const negBadge = (eff.activeNegDetails || []).length > 0
 ? `<span class="socket-pill" style="font-size:0.62rem; padding:1px 5px; background:rgba(244,63,94,0.25); color:#fda4af; border-color:#fb7185;">⚠️負値あり</span>`
 : "";

 const appliedPillsHtml = cardsList.length > 0
 ? `<div class="roster-applied-cards">
 ${cardsList.map(c => {
 const plusName = `${c.name}${c.fusionCount > 0 ? `+${c.fusionCount}` : ""}`;
 const tip = `[${c.sourceLabel}] ▲${c.plusText}${c.minusText && c.minusText !== "なし" ? ` / ▼${c.minusText}` : ""}`;
 return `<span class="socket-pill" style="font-size:0.62rem; padding:1px 5px; border-color:rgba(56,189,248,0.5); color:#e0f2fe;" title="${tip}">[${c.sourceLabel}] ${plusName}</span>`;
 }).join("")}
 </div>`
 : `<div style="font-size:0.64rem; color:#64748b; margin-top:4px;">装着カード効果：なし（素＋装備のみ）</div>`;

 return `
 ${(flipBadge || negBadge) ? `<div style="display:flex; flex-wrap:wrap; gap:3px; margin-top:4px;">${flipBadge}${negBadge}</div>` : ""}
 <div class="roster-eff-stats-grid">${cellsHtml}</div>
 ${appliedPillsHtml}
 `;
}

function openDiscardCardModal(repCard, unequippedItems, equippedCount, onDiscarded) {
 if (!Array.isArray(unequippedItems) || unequippedItems.length === 0) {
 alert("装備中のカードは捨てられません。先に装備を解除してください。");
 return;
 }

 // 強化値の低い（未強化）カードから先に破棄対象にする
 const sortedItems = [...unequippedItems].sort((a, b) =>
 Number(resolveCard(a)?.fusionCount || 0) - Number(resolveCard(b)?.fusionCount || 0)
 );

 const labelName = `${repCard.name}${repCard.fusionCount > 0 ? `+${repCard.fusionCount}` : ""}`;

 // 未装備が1枚だけのときは確認ダイアログで手軽かつ安全に破棄
 if (sortedItems.length === 1) {
 const protectNote = equippedCount > 0 ? `\n（装備中の${equippedCount}枚は保護されます）` : "";
 if (!confirm(`「[${repCard.rarity}] ${labelName}」を1枚捨てますか？\n捨てたカードは元に戻せません。${protectNote}`)) {
 return;
 }
 const res = discardCardByUid(sortedItems[0].uid);
 if (!res.ok) {
 alert(res.reason || "カードを捨てられませんでした。");
 return;
 }
 onDiscarded([sortedItems[0].uid]);
 return;
 }

 // 未装備が2枚以上なら枚数指定モーダル
 let qty = 1;
 openModal("🗑️ カードを捨てる", (bodyEl, close) => {
 const render = () => {
 qty = Math.max(1, Math.min(sortedItems.length, Math.floor(Number(qty) || 1)));
 bodyEl.innerHTML = `
 <div class="card-detail-modal-layout">
 <div id="discard-card-preview" style="display:flex; justify-content:center;"></div>
 <div style="display:flex; flex-direction:column; gap:10px;">
 <div class="insp-spec-box" style="margin-top:0;">
 <div><strong>カード：</strong>[${repCard.rarity}] ${labelName}</div>
 <div><strong>破棄可能な未装備枚数：</strong><span style="color:#fde047;">${sortedItems.length} 枚</span></div>
 ${equippedCount > 0 ? `<div><strong>保護される装備中枚数：</strong><span style="color:#7dd3fc;">${equippedCount} 枚</span></div>` : ""}
 <div style="margin-top:4px; color:#fda4af; font-size:0.76rem;">※ 捨てたカードは元に戻せません。</div>
 </div>

 <div style="display:flex; flex-direction:column; gap:6px;">
 <label style="font-size:0.84rem; font-weight:700;">捨てる枚数：</label>
 <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
 <button type="button" class="btn btn-small btn-secondary" id="btn-disc-minus">−</button>
 <input type="number" id="input-disc-qty" min="1" max="${sortedItems.length}" value="${qty}"
 style="width:74px; padding:5px 8px; background:#020617; color:#fde047; border:1px solid #475569; border-radius:6px; font-weight:800; text-align:center;" />
 <button type="button" class="btn btn-small btn-secondary" id="btn-disc-plus">＋</button>
 <button type="button" class="btn btn-small btn-secondary" id="btn-disc-one">1枚</button>
 <button type="button" class="btn btn-small btn-secondary" id="btn-disc-all">全部(${sortedItems.length}枚)</button>
 </div>
 </div>

 <div style="display:flex; gap:8px; justify-content:flex-end; margin-top:6px;">
 <button type="button" class="btn btn-small btn-secondary" id="btn-disc-cancel">キャンセル</button>
 <button type="button" class="btn btn-small btn-danger" id="btn-disc-confirm">🗑️ ${qty}枚捨てる</button>
 </div>
 </div>
 </div>
 `;

 bodyEl.querySelector("#discard-card-preview")?.appendChild(
 createCardElement(repCard, { stackCount: sortedItems.length })
 );

 bodyEl.querySelector("#btn-disc-minus")?.addEventListener("click", () => {
 if (qty > 1) { qty -= 1; render(); }
 });
 bodyEl.querySelector("#btn-disc-plus")?.addEventListener("click", () => {
 if (qty < sortedItems.length) { qty += 1; render(); }
 });
 bodyEl.querySelector("#btn-disc-one")?.addEventListener("click", () => {
 qty = 1; render();
 });
 bodyEl.querySelector("#btn-disc-all")?.addEventListener("click", () => {
 qty = sortedItems.length; render();
 });
 bodyEl.querySelector("#input-disc-qty")?.addEventListener("change", e => {
 qty = Math.max(1, Math.min(sortedItems.length, Math.floor(Number(e.target.value) || 1)));
 render();
 });
 bodyEl.querySelector("#btn-disc-cancel")?.addEventListener("click", close);
 bodyEl.querySelector("#btn-disc-confirm")?.addEventListener("click", () => {
 const uidsToDrop = sortedItems.slice(0, qty).map(it => it.uid);
 const res = discardCardsByUids(uidsToDrop);
 if (!res.ok) {
 alert(res.reason || "カードを捨てられませんでした。");
 return;
 }
 close();
 onDiscarded(uidsToDrop);
 });
 };
 render();
 });
}

export function renderHomeScreen(callbacks = {}) {
 latestHomeCallbacks = { ...latestHomeCallbacks, ...callbacks };
 if (typeof window !== "undefined") {
 window.__refreshGameViews = () => renderHomeScreen(latestHomeCallbacks);
 }

 const { saveData } = appState;
 if (!saveData) return;

 const screenHome = document.getElementById("screen-home");
 if (!screenHome) return;

 const activeEl = document.activeElement;
 const restoreWhFocus = activeEl?.id === "wh-search-keyword"
 ? { start: activeEl.selectionStart, end: activeEl.selectionEnd }
 : null;

 syncGlobalHeaderStats();

 let root = document.getElementById("home-dynamic-root");
 if (!root) {
 root = document.createElement("div");
 root.id = "home-dynamic-root";
 screenHome.innerHTML = "";
 screenHome.appendChild(root);
 }

 const hasSuspended = Boolean(saveData.suspendedRun?.runState);
 const partyAllyIds = saveData.partyAllyIds || [];
 const unlockedIds = saveData.unlockedAllyIds || [];
 const unlockedAllies = ALLIES.filter(c => unlockedIds.includes(c.id));
 const lockedAllies = ALLIES.filter(c => !unlockedIds.includes(c.id));
 const partyAllies = partyAllyIds.slice(0, 3).map(id => findCharacterMaster(id)).filter(Boolean);

 const equippedSet = new Set(getAllEquippedCardUids());
 const ownedCards = saveData.ownedCards || [];

 if (selectedFusionBaseUid && (!ownedCards.some(c => c.uid === selectedFusionBaseUid) || equippedSet.has(selectedFusionBaseUid))) {
 selectedFusionBaseUid = null;
 }
 if (
 selectedFusionMatUid &&
 (!ownedCards.some(c => c.uid === selectedFusionMatUid) ||
 equippedSet.has(selectedFusionMatUid) ||
 selectedFusionMatUid === selectedFusionBaseUid)
 ) {
 selectedFusionMatUid = null;
 }

 const fusionCandidates = ownedCards.filter(c => !equippedSet.has(c.uid));
 const { counts: dupCounts, readyGroups } = buildDuplicateGroups(fusionCandidates);

 const baseCardInst = fusionCandidates.find(c => c.uid === selectedFusionBaseUid) || null;
 const matCardInst = fusionCandidates.find(c => c.uid === selectedFusionMatUid) || null;
 if (baseCardInst && matCardInst && baseCardInst.cardType !== matCardInst.cardType) {
 selectedFusionMatUid = null;
 }
 const activeMatInst = fusionCandidates.find(c => c.uid === selectedFusionMatUid) || null;
 const previewFusedInst = baseCardInst && activeMatInst && baseCardInst.cardType === activeMatInst.cardType
 ? buildFusedCardInstance(baseCardInst, activeMatInst)
 : null;
 const fusionCost = baseCardInst ? getFusionCost(baseCardInst) : 0;

 const formatOptLabel = (c, prefix = "") => {
 const rc = resolveCard(c);
 if (!rc) return c.uid;
 const plus = rc.fusionCount > 0 ? `+${rc.fusionCount}` : "";
 const typeName = CARD_TYPE_LABELS[rc.cardType] || rc.cardType;
 return `${prefix}[${rc.rarity}/${typeName}] ${rc.name}${plus}`;
 };

 // ベース候補：揃っているカード（2枚以上）を最上部にまとめる
 const basePool = fusionCandidates.filter(c => c.uid !== selectedFusionMatUid);
 const baseReady = basePool.filter(c => (dupCounts.get(getCardDupKey(c)) || 0) >= 2)
 .sort((a, b) =>
 (dupCounts.get(getCardDupKey(b)) || 0) - (dupCounts.get(getCardDupKey(a)) || 0) ||
 RARITIES.indexOf(resolveCard(b)?.rarity) - RARITIES.indexOf(resolveCard(a)?.rarity)
 );
 const baseSingle = basePool.filter(c => (dupCounts.get(getCardDupKey(c)) || 0) < 2);

 // 素材候補：ベースと同一カードを最上部、次にその他の同種別カード
 const validMatPool = baseCardInst
 ? fusionCandidates.filter(c => c.uid !== selectedFusionBaseUid && c.cardType === baseCardInst.cardType)
 : fusionCandidates.filter(c => c.uid !== selectedFusionBaseUid);
 const baseDupKey = baseCardInst ? getCardDupKey(baseCardInst) : null;
 const matExact = baseDupKey ? validMatPool.filter(c => getCardDupKey(c) === baseDupKey) : [];
 const matOthers = validMatPool.filter(c => !baseDupKey || getCardDupKey(c) !== baseDupKey);

 const readyShelfHtml = readyGroups.length > 0
 ? `
 <div class="fusion-ready-shelf">
 <div style="font-size:0.74rem; font-weight:800; color:#fde047; margin-bottom:4px;">
 ★ すでに揃っているカード（${readyGroups.length}種・クリックで自動セット）
 </div>
 <div class="fusion-ready-list">
 ${readyGroups.map(g => {
 const rc = g.rep;
 const hiUid = g.items[0].uid;
 const loUid = g.items[g.items.length - 1].uid;
 const isPicked = selectedFusionBaseUid === hiUid && selectedFusionMatUid === loUid;
 return `
 <button type="button" class="fusion-ready-item ${isPicked ? "is-picked" : ""}" data-hi="${hiUid}" data-lo="${loUid}">
 <span class="card-rarity-badge rarity-${rc.rarity}" style="font-size:0.65rem;">${rc.rarity}</span>
 <span class="fusion-ready-name">${getElementBadgeHtml(rc.element)} ${rc.name}${rc.fusionCount > 0 ? `+${rc.fusionCount}` : ""}</span>
 <span class="card-stack-badge">×${g.items.length}</span>
 </button>
 `;
 }).join("")}
 </div>
 </div>
 `
 : `<p class="sub-text" style="margin:2px 0 6px 0;">現在、同じ名前・レア度で2枚以上揃っている未装備カードはありません（異種同タイプ同士での合成は可能です）。</p>`;

 root.innerHTML = `
 <div class="home-workspace">
 <aside class="home-left-col">
 ${hasSuspended ? `
 <div class="panel suspended-panel">
 <strong style="color:#fde047;">⏸ 中断中の探索あり</strong>
 <div class="sub-text" style="margin:3px 0 8px 0;">
 ${saveData.suspendedRun.runState.battleState?.stageName || "探索"}（WAVE ${saveData.suspendedRun.runState.battleState?.majorWave || 1}-${saveData.suspendedRun.runState.battleState?.minorWave || 1}）
 </div>
 <div style="display:flex; gap:6px;">
 <button type="button" class="btn btn-accent btn-small" id="btn-home-resume" style="flex:1;">▶ 再開</button>
 <button type="button" class="btn btn-danger btn-small" id="btn-home-discard-suspend">破棄</button>
 </div>
 </div>
 ` : ""}

 <div class="panel">
 <div class="section-header">
 <div>
 <h3>🗺️ ステージ一覧</h3>
 <p class="sub-text" style="margin:0;">出撃先を選択してください</p>
 </div>
 </div>

 <button type="button" class="btn btn-accent" id="btn-home-endless" style="width:100%; margin-bottom:10px;">
 ♾️ エンドレス深淵に出撃<br>
 <span style="font-size:0.72rem; font-weight:600;">最高 WAVE ${saveData.endlessMaxMajorWave || 1}-${saveData.endlessMaxMinorWave || 1} ｜ 持込12枚 / 持帰最大${ENDLESS_CARRYOVER_CARD_LIMIT}枚</span>
 </button>

 <div class="home-stage-list">
 ${STAGES.map(st => {
 const isCleared = (saveData.clearedStageIds || []).includes(st.id);
 const isFarm = st.category !== "normal";
 const farmStyle = st.category === "farm_gold"
 ? "background:rgba(202,138,4,0.28); color:#fde047; border-color:#ca8a04;"
 : st.category === "farm_equip"
 ? "background:rgba(14,165,233,0.28); color:#7dd3fc; border-color:#38bdf8;"
 : "background:rgba(124,58,237,0.28); color:#ddd6fe; border-color:#7c3aed;";
 return `
 <div class="detail-chip" style="margin:0; ${isFarm ? "border-color:rgba(250,204,21,0.45);" : ""}">
 <div style="display:flex; justify-content:space-between; align-items:center; gap:4px; flex-wrap:wrap;">
 <strong style="font-size:0.9rem;">${st.name}</strong>
 <div style="display:flex; gap:4px;">
 ${isFarm ? `<span class="socket-pill" style="${farmStyle}">周回用</span>` : ""}
 ${isCleared ? `<span class="socket-pill" style="background:rgba(16,185,129,0.25); color:#6ee7b7; border-color:#10b981;">✓ CLEAR</span>` : ""}
 </div>
 </div>
 <div style="margin:5px 0; display:flex; gap:4px; flex-wrap:wrap;">
 <span class="socket-pill">WAVE ${st.majorWaves === Infinity ? "∞" : `${st.majorWaves}-${st.minorWavesPerMajor}`}</span>
 <span class="socket-pill" style="background:rgba(56,189,248,0.2); color:#7dd3fc;">⏳ 制限${st.maxTurns}T</span>
 </div>
 <p class="sub-text" style="font-size:0.74rem; margin-bottom:7px;">${st.description}</p>
 <button type="button" class="btn btn-primary btn-small btn-launch-stage" data-stage-id="${st.id}" style="width:100%;">
 ⚔️ このステージに出撃
 </button>
 </div>
 `;
 }).join("")}
 </div>
 </div>

 <div class="panel">
 <div class="section-header" style="margin-bottom:6px;">
 <strong style="font-size:0.88rem; color:#fde047;">📊 強化上限 ＆ 記録</strong>
 <button type="button" id="btn-home-show-rates" class="btn btn-small btn-secondary">排出率表</button>
 </div>
 <div class="upgrades-grid-mini">
 <div>バフ消費上限: <strong>${getCurrentTurnConsumeLimit()}枚/人</strong>（次 ${getShopUpgradeCost("consumeLimitLevel").toLocaleString("ja-JP")}G）</div>
 <div>毎T手札配布: <strong>${getCurrentTurnHandDrawCount()}枚/人</strong>（次 ${getShopUpgradeCost("handDrawLevel").toLocaleString("ja-JP")}G）</div>
 <div>パック排出: <strong>${getCurrentPackDrawCount()}枚</strong>（次 ${getShopUpgradeCost("packCountLevel").toLocaleString("ja-JP")}G）</div>
 <div>装備/キャラ枠: <strong>${getMaxSocketsPerEquipment()}枠</strong>（次 ${getShopUpgradeCost("socketLevel").toLocaleString("ja-JP")}G）</div>
 <div>運気Lv: <strong>Lv.${saveData.upgrades?.luckLevel || 0}</strong>（次 ${getShopUpgradeCost("luckLevel").toLocaleString("ja-JP")}G）</div>
 </div>
 </div>
 </aside>

 <section class="home-center-col">
 <div class="panel home-center-top">
 <div class="section-header">
 <div>
 <h3>👥 パーティー編成（最大3名）・4部位装備＆カード枠</h3>
 <p class="sub-text" style="margin:0;">装備と装着カードの効果を反映したステータスを表示しています（カッコ内は素からの合計増減／青字・桃字はカード効果分）。</p>
 </div>
 <span class="socket-pill">出撃編成中：${partyAllies.length} / 3 名</span>
 </div>

 <div class="home-roster-grid">
 ${unlockedAllies.map(char => {
 const inParty = partyAllyIds.includes(char.id);
 const eff = computeAllyEffectiveStats(char, []);
 return `
 <div class="detail-chip" style="margin:0; ${inParty ? "border-color:#38bdf8; background:linear-gradient(165deg, rgba(24,42,82,0.95), rgba(14,22,42,0.98));" : ""}">
 <div style="display:flex; justify-content:space-between; align-items:center; gap:4px;">
 <div>${getElementBadgeHtml(char.element)} <strong>${char.name}</strong> ${getRoleBadgeHtml(char.role)}</div>
 ${inParty
 ? `<span class="socket-pill" style="background:rgba(56,189,248,0.28); color:#7dd3fc;">出撃中</span>`
 : `<span class="socket-pill" style="opacity:0.65;">待機中</span>`}
 </div>
 ${renderAllyEffectiveStatsHtml(eff)}
 <div style="display:flex; gap:6px; margin-top:7px;">
 <button type="button" class="btn btn-small ${inParty ? "btn-danger" : "btn-primary"} btn-toggle-party" data-ally="${char.id}" style="width:100%;">
 ${inParty ? "編成から外す" : "パーティーに入れる"}
 </button>
 </div>
 </div>
 `;
 }).join("")}
 </div>

 <div style="border-top:1px solid rgba(148,163,184,0.18); padding-top:8px;">
 <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
 <strong style="font-size:0.86rem; color:#a5b4fc;">🛡️ 出撃メンバーの4部位装備＆カード枠設定</strong>
 <span class="sub-text" style="margin:0;">所持装備：${(saveData.ownedEquipments || []).length}個</span>
 </div>
 <div id="home-party-gear-editor"></div>
 </div>
 </div>

 <div class="panel home-center-bottom" id="home-shop-panel"></div>
 </section>

 <aside class="home-right-col">
 <div class="panel">
 <div class="section-header">
 <div>
 <h3>🔓 キャラクター解放</h3>
 <p class="sub-text" style="margin:0;">新たな仲間をスカウトして編成可能にします</p>
 </div>
 <span class="socket-pill">${unlockedAllies.length} / ${ALLIES.length} 解放済</span>
 </div>
 ${lockedAllies.length === 0
 ? `<p class="sub-text" style="color:#6ee7b7; margin:4px 0;">✓ すべてのキャラクターが解放済みです！</p>`
 : lockedAllies.map(char => `
 <div class="detail-chip" style="margin-bottom:6px; border-color:rgba(245,158,11,0.4);">
 <div style="display:flex; justify-content:space-between; align-items:center;">
 <div>${getElementBadgeHtml(char.element)} <strong>${char.name}</strong> ${getRoleBadgeHtml(char.role)}</div>
 </div>
 <div class="sub-text" style="font-size:0.72rem; margin:4px 0;">
 HP:${char.baseStats.maxHp} / 物攻:${char.baseStats.physAtk} / 特攻:${char.baseStats.specAtk} / 物防:${char.baseStats.physDef} / 特防:${char.baseStats.specDef} / 速度:${char.baseStats.speed}
 </div>
 <button type="button" class="btn btn-small btn-accent btn-unlock-ally" data-ally="${char.id}" data-cost="${char.unlockCost}" style="width:100%;">
 🔓 仲間に加える（${Number(char.unlockCost).toLocaleString("ja-JP")} G）
 </button>
 </div>
 `).join("")}
 </div>

 <div class="panel">
 <div class="section-header">
 <div>
 <h3>⚗️ カード合成（レア度据え置き・+強化）</h3>
 <p class="sub-text" style="margin:0;">揃っているカード（2枚以上）を最上部に表示しています</p>
 </div>
 </div>

 ${readyShelfHtml}

 <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; margin-bottom:6px;">
 <div>
 <label class="sub-text" style="display:block; font-size:0.72rem;">ベースカード（強化対象）</label>
 <select id="select-fusion-base" class="home-select">
 <option value="">-- 選択してください --</option>
 ${baseReady.length > 0 ? `<optgroup label="★ すでに揃っているカード（2枚以上）">${baseReady.map(c =>
 `<option value="${c.uid}" ${c.uid === selectedFusionBaseUid ? "selected" : ""}>${formatOptLabel(c, `★×${dupCounts.get(getCardDupKey(c))} `)}</option>`
 ).join("")}</optgroup>` : ""}
 ${baseSingle.length > 0 ? `<optgroup label="その他（1枚のみ）">${baseSingle.map(c =>
 `<option value="${c.uid}" ${c.uid === selectedFusionBaseUid ? "selected" : ""}>${formatOptLabel(c)}</option>`
 ).join("")}</optgroup>` : ""}
 </select>
 </div>
 <div>
 <label class="sub-text" style="display:block; font-size:0.72rem;">素材カード（同種別・消費）</label>
 <select id="select-fusion-material" class="home-select">
 <option value="">-- 選択してください --</option>
 ${matExact.length > 0 ? `<optgroup label="★ ベースと同一カード">${matExact.map(c =>
 `<option value="${c.uid}" ${c.uid === selectedFusionMatUid ? "selected" : ""}>${formatOptLabel(c, "★同一 ")}</option>`
 ).join("")}</optgroup>` : ""}
 ${matOthers.length > 0 ? `<optgroup label="${baseCardInst ? "その他の同種別カード" : "カード一覧"}">${matOthers.map(c =>
 `<option value="${c.uid}" ${c.uid === selectedFusionMatUid ? "selected" : ""}>${formatOptLabel(c)}</option>`
 ).join("")}</optgroup>` : ""}
 </select>
 </div>
 </div>

 <div id="home-fusion-preview-area"></div>

 <div style="display:flex; gap:6px; margin-top:6px;">
 <button type="button" class="btn btn-small btn-secondary" id="btn-fusion-clear">クリア</button>
 <button type="button" class="btn btn-small btn-accent" id="btn-fusion-execute" style="flex:1;" ${!previewFusedInst ? "disabled" : ""}>
 ⚗️ カード合成を実行（${baseCardInst ? `${fusionCost.toLocaleString("ja-JP")} G` : "-"}）
 </button>
 </div>
 </div>

 <div class="panel">
 <div class="section-header">
 <div>
 <h3>📦 カード倉庫（10枚ページング＆詳細確認・破棄）</h3>
 <p class="sub-text" style="margin:0;">カードクリックで詳細 ／ 「捨てる」で未装備カードを破棄できます</p>
 </div>
 <span class="socket-pill">総所持：${ownedCards.length} 枚</span>
 </div>

 <div class="wh-rarity-pills">
 ${["all", ...RARITIES].map(rar => {
 const label = rar === "all" ? "ALL" : rar;
 const active = warehouseState.rarity === rar;
 return `<button type="button" class="btn btn-small ${active ? "btn-primary" : "btn-secondary"} btn-wh-rarity" data-rarity="${rar}">${label}</button>`;
 }).join("")}
 </div>

 <div class="card-filter-toolbar" style="margin-bottom:8px;">
 <input type="text" id="wh-search-keyword" placeholder="🔍 名前・物理/特殊・全体・効果検索..." value="${warehouseState.keyword}" style="flex:1; min-width:120px;" />
 <select id="wh-search-type">
 <option value="all">種別:全て</option>
 ${Object.entries(CARD_TYPE_LABELS).map(([k, v]) =>
 `<option value="${k}" ${warehouseState.cardType === k ? "selected" : ""}>${v}</option>`
 ).join("")}
 </select>
 <select id="wh-search-element">
 <option value="all">属性:全て</option>
 <option value="fire" ${warehouseState.element === "fire" ? "selected" : ""}>火</option>
 <option value="water" ${warehouseState.element === "water" ? "selected" : ""}>水</option>
 <option value="wind" ${warehouseState.element === "wind" ? "selected" : ""}>風</option>
 <option value="light" ${warehouseState.element === "light" ? "selected" : ""}>光</option>
 <option value="dark" ${warehouseState.element === "dark" ? "selected" : ""}>闇</option>
 <option value="none" ${warehouseState.element === "none" ? "selected" : ""}>無</option>
 </select>
 <select id="wh-search-cat">
 <option value="all" ${warehouseState.skillCategory === "all" ? "selected" : ""}>区分:全て</option>
 <option value="physical" ${warehouseState.skillCategory === "physical" ? "selected" : ""}>⚔️ 物理</option>
 <option value="special" ${warehouseState.skillCategory === "special" ? "selected" : ""}>✨ 特殊</option>
 <option value="heal" ${warehouseState.skillCategory === "heal" ? "selected" : ""}>💚 回復</option>
 </select>
 <select id="wh-search-tgt">
 <option value="all" ${warehouseState.targetType === "all" ? "selected" : ""}>対象:全て</option>
 <option value="single_enemy" ${warehouseState.targetType === "single_enemy" ? "selected" : ""}>🎯 敵単体</option>
 <option value="all_enemies" ${warehouseState.targetType === "all_enemies" ? "selected" : ""}>💥 敵全体</option>
 <option value="ally" ${warehouseState.targetType === "ally" ? "selected" : ""}>💚 味方単体</option>
 <option value="all_allies" ${warehouseState.targetType === "all_allies" ? "selected" : ""}>💖 味方全体</option>
 </select>
 <select id="wh-search-plus">
 <option value="all">▲＋効果:全て</option>
 <option value="maxHp" ${warehouseState.plusStat === "maxHp" ? "selected" : ""}>HP</option>
 <option value="physAtk" ${warehouseState.plusStat === "physAtk" ? "selected" : ""}>物攻</option>
 <option value="specAtk" ${warehouseState.plusStat === "specAtk" ? "selected" : ""}>特攻</option>
 <option value="physDef" ${warehouseState.plusStat === "physDef" ? "selected" : ""}>物防</option>
 <option value="specDef" ${warehouseState.plusStat === "specDef" ? "selected" : ""}>特防</option>
 <option value="speed" ${warehouseState.plusStat === "speed" ? "selected" : ""}>速度</option>
 </select>
 <select id="wh-search-minus">
 <option value="all">▼－効果:全て</option>
 <option value="maxHp" ${warehouseState.minusStat === "maxHp" ? "selected" : ""}>HP</option>
 <option value="physAtk" ${warehouseState.minusStat === "physAtk" ? "selected" : ""}>物攻</option>
 <option value="specAtk" ${warehouseState.minusStat === "specAtk" ? "selected" : ""}>特攻</option>
 <option value="physDef" ${warehouseState.minusStat === "physDef" ? "selected" : ""}>物防</option>
 <option value="specDef" ${warehouseState.minusStat === "specDef" ? "selected" : ""}>特防</option>
 <option value="speed" ${warehouseState.minusStat === "speed" ? "selected" : ""}>速度</option>
 </select>
 <select id="wh-search-mtype">
 <option value="all" ${warehouseState.minusType === "all" ? "selected" : ""}>▼種別:全て</option>
 <option value="percent" ${warehouseState.minusType === "percent" ? "selected" : ""}>割合(%)</option>
 <option value="small_mult" ${warehouseState.minusType === "small_mult" ? "selected" : ""}>小数負乗算</option>
 <option value="large_mult" ${warehouseState.minusType === "large_mult" ? "selected" : ""}>1超負乗算</option>
 <option value="none" ${warehouseState.minusType === "none" ? "selected" : ""}>なし</option>
 </select>
 <select id="wh-search-fusion">
 <option value="all" ${warehouseState.fusionFilter === "all" ? "selected" : ""}>強化:全て</option>
 <option value="fused" ${warehouseState.fusionFilter === "fused" ? "selected" : ""}>+強化済</option>
 <option value="unfused" ${warehouseState.fusionFilter === "unfused" ? "selected" : ""}>未強化(+0)</option>
 </select>
 <select id="wh-search-sort">
 <option value="default" ${warehouseState.sortBy === "default" ? "selected" : ""}>並替:標準</option>
 <option value="rarity_desc" ${warehouseState.sortBy === "rarity_desc" ? "selected" : ""}>レア度高→低</option>
 <option value="rarity_asc" ${warehouseState.sortBy === "rarity_asc" ? "selected" : ""}>レア度低→高</option>
 <option value="fusion_desc" ${warehouseState.sortBy === "fusion_desc" ? "selected" : ""}>+強化値順</option>
 <option value="count_desc" ${warehouseState.sortBy === "count_desc" ? "selected" : ""}>所持枚数順</option>
 <option value="name_asc" ${warehouseState.sortBy === "name_asc" ? "selected" : ""}>名前順</option>
 </select>
 <select id="select-wh-equip-filter">
 <option value="ALL" ${warehouseState.equipFilter === "ALL" ? "selected" : ""}>すべて表示</option>
 <option value="UNEQUIPPED" ${warehouseState.equipFilter === "UNEQUIPPED" ? "selected" : ""}>未装備のみ</option>
 <option value="EQUIPPED" ${warehouseState.equipFilter === "EQUIPPED" ? "selected" : ""}>装備中のみ</option>
 </select>
 <label style="display:inline-flex; align-items:center; gap:3px; font-size:0.72rem; color:#fde047;">
 <input type="checkbox" id="wh-search-dup" ${warehouseState.dupOnly ? "checked" : ""} />揃い(2枚+)
 </label>
 <button type="button" id="wh-search-reset" class="btn btn-small btn-secondary">解除</button>
 </div>

 <div class="warehouse-scroll-box">
 <div class="warehouse-cards-grid" id="home-warehouse-cards-grid"></div>
 </div>

 <div class="card-pagination-bar" id="home-wh-pagination"></div>
 </div>
 </aside>
 </div>
 `;

 renderPartyGearEditor(root.querySelector("#home-party-gear-editor"), partyAllies, () => renderHomeScreen(), {
 allowRemoveFromParty: true
 });

 renderShopPanel(root.querySelector("#home-shop-panel"), {
 onChanged: () => renderHomeScreen()
 });

 const fusionPreviewArea = root.querySelector("#home-fusion-preview-area");
 if (fusionPreviewArea) {
 if (!baseCardInst) {
 fusionPreviewArea.innerHTML = `<p class="sub-text" style="text-align:center; padding:6px 0;">上の揃いリスト／プルダウン／倉庫ボタンから選択してください。</p>`;
 } else {
 fusionPreviewArea.innerHTML = `
 <div class="fusion-mini-grid">
 <div class="fusion-slot-card" id="fusion-before-slot">
 <div class="fusion-compare-label before">合成前</div>
 </div>
 <div class="fusion-arrow-box">▶▶</div>
 <div class="fusion-slot-card" id="fusion-after-slot">
 <div class="fusion-compare-label after">${previewFusedInst ? "合成後プレビュー" : "素材未選択"}</div>
 </div>
 </div>
 `;
 const beforeEl = createCardElement(baseCardInst);
 beforeEl.style.cursor = "pointer";
 beforeEl.addEventListener("click", () => openCardDetailModal(baseCardInst));
 fusionPreviewArea.querySelector("#fusion-before-slot").appendChild(beforeEl);

 const afterSlot = fusionPreviewArea.querySelector("#fusion-after-slot");
 if (previewFusedInst) {
 const afterEl = createCardElement(previewFusedInst);
 afterEl.style.cursor = "pointer";
 afterEl.addEventListener("click", () => openCardDetailModal(previewFusedInst));
 afterSlot.appendChild(afterEl);
 } else {
 const msg = document.createElement("div");
 msg.className = "sub-text";
 msg.style.cssText = "text-align:center; padding:26px 6px;";
 msg.textContent = "同じ種別の素材カードを選ぶと強化結果が表示されます";
 afterSlot.appendChild(msg);
 }
 }
 }

 renderWarehouseGrid(root, equippedSet);

 if (restoreWhFocus) {
 const input = root.querySelector("#wh-search-keyword");
 if (input) {
 input.focus();
 input.setSelectionRange(restoreWhFocus.start ?? input.value.length, restoreWhFocus.end ?? input.value.length);
 }
 }

 // --- イベント ---
 root.querySelector("#btn-home-resume")?.addEventListener("click", () => latestHomeCallbacks.onResumeSuspended?.());
 root.querySelector("#btn-home-discard-suspend")?.addEventListener("click", () => {
 if (!confirm("中断中の探索データを破棄しますか？")) return;
 saveData.suspendedRun = null;
 persistSaveData();
 renderHomeScreen();
 });

 root.querySelector("#btn-home-endless")?.addEventListener("click", () => {
 if ((saveData.partyAllyIds || []).length === 0) { alert("パーティーを編成してください。"); return; }
 openEndlessDeckSelectionModal();
 });

 root.querySelectorAll(".btn-launch-stage").forEach(btn => {
 btn.addEventListener("click", () => {
 if ((saveData.partyAllyIds || []).length === 0) { alert("パーティーを編成してください。"); return; }
 latestHomeCallbacks.onStartStage?.(btn.dataset.stageId);
 });
 });

 root.querySelector("#btn-home-show-rates")?.addEventListener("click", () => {
 openRarityRatesModal(saveData.upgrades?.luckLevel || 0);
 });

 root.querySelectorAll(".btn-toggle-party").forEach(btn => {
 btn.addEventListener("click", () => {
 const id = btn.dataset.ally;
 const idx = saveData.partyAllyIds.indexOf(id);
 if (idx !== -1) {
 if (saveData.partyAllyIds.length <= 1) { alert("出撃パーティーには最低1名必要です。"); return; }
 saveData.partyAllyIds.splice(idx, 1);
 } else {
 if (saveData.partyAllyIds.length >= 3) { alert("出撃パーティーは最大3名までです。"); return; }
 saveData.partyAllyIds.push(id);
 }
 persistSaveData();
 renderHomeScreen();
 });
 });

 root.querySelectorAll(".btn-unlock-ally").forEach(btn => {
 btn.addEventListener("click", () => {
 const id = btn.dataset.ally;
 const cost = Number(btn.dataset.cost || 0);
 if (Number(saveData.gold || 0) < cost) { alert("ゴールドが足りません。"); return; }
 saveData.gold -= cost;
 if (!saveData.unlockedAllyIds.includes(id)) saveData.unlockedAllyIds.push(id);
 if (!saveData.allyLoadouts[id]) {
 saveData.allyLoadouts[id] = { weapon: null, helmet: null, necklace: null, ring: null, charCardUids: [] };
 }
 if (saveData.partyAllyIds.length < 3 && !saveData.partyAllyIds.includes(id)) {
 saveData.partyAllyIds.push(id);
 }
 persistSaveData();
 renderHomeScreen();
 });
 });

 root.querySelectorAll(".fusion-ready-item").forEach(btn => {
 btn.addEventListener("click", () => {
 selectedFusionBaseUid = btn.dataset.hi || null;
 selectedFusionMatUid = btn.dataset.lo || null;
 renderHomeScreen();
 });
 });

 root.querySelector("#select-fusion-base")?.addEventListener("change", e => {
 selectedFusionBaseUid = e.target.value || null;
 renderHomeScreen();
 });
 root.querySelector("#select-fusion-material")?.addEventListener("change", e => {
 selectedFusionMatUid = e.target.value || null;
 renderHomeScreen();
 });
 root.querySelector("#btn-fusion-clear")?.addEventListener("click", () => {
 selectedFusionBaseUid = null;
 selectedFusionMatUid = null;
 renderHomeScreen();
 });
 root.querySelector("#btn-fusion-execute")?.addEventListener("click", () => {
 if (!selectedFusionBaseUid || !selectedFusionMatUid) return;
 const res = executeCardFusion(selectedFusionBaseUid, selectedFusionMatUid);
 if (!res.ok) { alert(res.reason || "合成できませんでした。"); return; }
 selectedFusionMatUid = null;
 alert(`「${res.fusedCard.name} +${res.fusedCard.fusionCount}」に強化しました！`);
 renderHomeScreen();
 });

 root.querySelectorAll(".btn-wh-rarity").forEach(btn => {
 btn.addEventListener("click", () => {
 warehouseState.rarity = btn.dataset.rarity || "all";
 warehouseState.page = 1;
 renderHomeScreen();
 });
 });

 root.querySelector("#wh-search-keyword")?.addEventListener("input", e => {
 warehouseState.keyword = e.target.value;
 warehouseState.page = 1;
 renderWarehouseGrid(root, equippedSet);
 });

 const bindWh = (id, key) => root.querySelector(id)?.addEventListener("change", e => {
 warehouseState[key] = e.target.value;
 warehouseState.page = 1;
 renderWarehouseGrid(root, equippedSet);
 });
 bindWh("#wh-search-type", "cardType");
 bindWh("#wh-search-element", "element");
 bindWh("#wh-search-cat", "skillCategory");
 bindWh("#wh-search-tgt", "targetType");
 bindWh("#wh-search-plus", "plusStat");
 bindWh("#wh-search-minus", "minusStat");
 bindWh("#wh-search-mtype", "minusType");
 bindWh("#wh-search-fusion", "fusionFilter");
 bindWh("#wh-search-sort", "sortBy");
 bindWh("#select-wh-equip-filter", "equipFilter");

 root.querySelector("#wh-search-dup")?.addEventListener("change", e => {
 warehouseState.dupOnly = e.target.checked;
 warehouseState.page = 1;
 renderWarehouseGrid(root, equippedSet);
 });

 root.querySelector("#wh-search-reset")?.addEventListener("click", () => {
 Object.assign(warehouseState, {
 keyword: "", cardType: "all", rarity: "all", element: "all",
 plusStat: "all", minusStat: "all", minusType: "all",
 skillCategory: "all", targetType: "all", fusionFilter: "all",
 dupOnly: false, sortBy: "default", equipFilter: "ALL", page: 1
 });
 renderHomeScreen();
 });
}

function renderWarehouseGrid(root, equippedSet) {
 const { saveData } = appState;
 const whGrid = root.querySelector("#home-warehouse-cards-grid");
 const whPagination = root.querySelector("#home-wh-pagination");
 if (!whGrid) return;

 const filteredCards = (saveData.ownedCards || []).filter(cInst => {
 const isEq = equippedSet.has(cInst.uid);
 if (warehouseState.equipFilter === "UNEQUIPPED" && isEq) return false;
 if (warehouseState.equipFilter === "EQUIPPED" && !isEq) return false;
 return true;
 });

 const stacks = filterCardStacks(groupCardsIntoStacks(filteredCards), warehouseState);
 const paged = paginateItems(stacks, warehouseState.page, 10);
 warehouseState.page = paged.currentPage;

 whGrid.innerHTML = "";
 if (paged.slice.length === 0) {
 whGrid.innerHTML = `<p class="sub-text" style="grid-column:1/-1; text-align:center; padding:14px 0;">該当するカードがありません。</p>`;
 } else {
 for (const st of paged.slice) {
 const rep = st.representative;
 const unequippedItems = st.items.filter(it => !equippedSet.has(it.uid));
 const eqCnt = st.items.length - unequippedItems.length;
 const targetInst = unequippedItems[0] || rep;
 const isBase = st.items.some(it => it.uid === selectedFusionBaseUid);
 const isMat = st.items.some(it => it.uid === selectedFusionMatUid);

 const wrap = document.createElement("div");
 wrap.className = "wh-card-item";

 let statusLabel = "";
 if (isBase) statusLabel = "⚗️ 合成ベース中";
 else if (isMat) statusLabel = "⚗️ 合成素材中";
 else if (eqCnt > 0 && unequippedItems.length === 0) statusLabel = "🛡️ 全て装備中";
 else if (eqCnt > 0) statusLabel = `装着:${eqCnt}`;

 const cardEl = createCardElement(rep, { stackCount: st.items.length, statusLabel });
 cardEl.style.cursor = "pointer";
 cardEl.title = "クリックで詳細（物理/特殊・単体/全体など）を表示";
 cardEl.addEventListener("click", () => {
 openCardDetailModal(rep, { stackCount: st.items.length, totalCount: st.items.length, equippedCount: eqCnt });
 });
 if (isBase) cardEl.classList.add("consume-checked");
 else if (isMat) cardEl.classList.add("card-assigned-other");
 wrap.appendChild(cardEl);

 const btnRow = document.createElement("div");
 btnRow.style.cssText = "display:flex; gap:3px;";
 if (unequippedItems.length > 0) {
 btnRow.innerHTML = `
 <button type="button" class="btn btn-small btn-secondary btn-wh-set-base" style="flex:1; padding:3px 4px; font-size:0.66rem;">ベース</button>
 <button type="button" class="btn btn-small btn-secondary btn-wh-set-mat" style="flex:1; padding:3px 4px; font-size:0.66rem;">素材</button>
 <button type="button" class="btn btn-small btn-danger btn-wh-discard" style="flex:1; padding:3px 4px; font-size:0.66rem;">捨てる</button>
 `;
 btnRow.querySelector(".btn-wh-set-base")?.addEventListener("click", () => {
 selectedFusionBaseUid = selectedFusionBaseUid === targetInst.uid ? null : targetInst.uid;
 if (selectedFusionMatUid === targetInst.uid) selectedFusionMatUid = null;
 renderHomeScreen();
 });
 btnRow.querySelector(".btn-wh-set-mat")?.addEventListener("click", () => {
 const matCandidate = unequippedItems.find(it => it.uid !== selectedFusionBaseUid) || targetInst;
 const baseCard = selectedFusionBaseUid ? saveData.ownedCards.find(c => c.uid === selectedFusionBaseUid) : null;
 if (baseCard && baseCard.cardType !== matCandidate.cardType) {
 alert("同じ種別のカードのみ合成素材に設定できます。");
 return;
 }
 selectedFusionMatUid = selectedFusionMatUid === matCandidate.uid ? null : matCandidate.uid;
 if (selectedFusionBaseUid === matCandidate.uid) selectedFusionBaseUid = null;
 renderHomeScreen();
 });
 btnRow.querySelector(".btn-wh-discard")?.addEventListener("click", () => {
 openDiscardCardModal(rep, unequippedItems, eqCnt, removedUids => {
 const removedSet = new Set(removedUids);
 if (selectedFusionBaseUid && removedSet.has(selectedFusionBaseUid)) selectedFusionBaseUid = null;
 if (selectedFusionMatUid && removedSet.has(selectedFusionMatUid)) selectedFusionMatUid = null;
 renderHomeScreen();
 });
 });
 } else {
 btnRow.innerHTML = `<span class="sub-text" style="font-size:0.66rem; text-align:center; width:100%; margin:0;">装備解除で合成・破棄可</span>`;
 }

 wrap.appendChild(btnRow);
 whGrid.appendChild(wrap);
 }
 }

 if (whPagination) {
 whPagination.innerHTML = `
 <button type="button" class="btn btn-small btn-secondary" id="btn-wh-prev" ${paged.currentPage <= 1 ? "disabled" : ""}>◀ 前</button>
 <span class="card-page-indicator">${paged.currentPage} / ${paged.totalPages} ページ</span>
 <button type="button" class="btn btn-small btn-secondary" id="btn-wh-next" ${paged.currentPage >= paged.totalPages ? "disabled" : ""}>次 ▶</button>
 `;
 whPagination.querySelector("#btn-wh-prev")?.addEventListener("click", () => {
 if (warehouseState.page > 1) { warehouseState.page -= 1; renderWarehouseGrid(root, equippedSet); }
 });
 whPagination.querySelector("#btn-wh-next")?.addEventListener("click", () => {
 if (warehouseState.page < paged.totalPages) { warehouseState.page += 1; renderWarehouseGrid(root, equippedSet); }
 });
 }
}

function openEndlessDeckSelectionModal() {
 const { saveData } = appState;
 const maxMaj = Math.max(1, Number(saveData.endlessMaxMajorWave || 1));
 const equippedSet = new Set(getAllEquippedCardUids());
 const freeCards = (saveData.ownedCards || []).filter(c =>
 ["battle", "skill_attack", "skill_heal"].includes(c.cardType) && !equippedSet.has(c.uid)
 );
 const cardByUid = new Map(freeCards.map(c => [c.uid, c]));
 const selectedUids = new Set();
 let startMajorWave = 1;

 const DECK_LIMIT = 12;
 const PAGE_SIZE = 12;

 const endlessFilterState = {
 keyword: "",
 cardType: "all",
 rarity: "all",
 element: "all",
 plusStat: "all",
 minusStat: "all",
 minusType: "all",
 skillCategory: "all",
 targetType: "all",
 fusionFilter: "all",
 dupOnly: false,
 sortBy: "default",
 selectedOnly: false,
 page: 1
 };

 openModal("♾️ エンドレス深淵：開始WAVE ＆ 持ち込みカード選択", (bodyEl, close) => {
 const waveOpts = [];
 for (let w = 1; w <= maxMaj; w++) {
 waveOpts.push(`<option value="${w}" ${w === startMajorWave ? "selected" : ""}>WAVE ${w}-1 から開始</option>`);
 }

 bodyEl.innerHTML = `
 <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px; padding:10px; background:rgba(15,23,42,0.85); border-radius:8px; border:1px solid #a855f7;">
 <div>
 <label><strong>開始WAVE:</strong>
 <select id="endless-start-wave" style="padding:4px 8px; background:#020617; color:#fde047; border:1px solid #facc15; border-radius:6px; font-weight:800;">
 ${waveOpts.join("")}
 </select>
 </label>
 <div class="sub-text" style="margin:3px 0 0 0;">
 最高到達: WAVE ${maxMaj}-${saveData.endlessMaxMinorWave || 1} ／ 持ち込み: <strong id="endless-selected-count" style="color:#fde047;">0</strong>/${DECK_LIMIT}枚（道中の取得札も使用可）
 </div>
 </div>
 <div style="display:flex; gap:6px; flex-wrap:wrap;">
 <button type="button" id="btn-endless-auto" class="btn btn-small btn-secondary" title="現在の絞込結果からレア度・+強化値が高い順に最大12枚を選択します">上位12枚自動</button>
 <button type="button" id="btn-endless-clear" class="btn btn-small btn-secondary">選択クリア</button>
 <button type="button" id="btn-endless-go" class="btn btn-primary">♾️ 出撃！</button>
 </div>
 </div>

 <div id="endless-selected-pills" style="display:flex; flex-wrap:wrap; gap:4px; align-items:center; margin-bottom:8px; min-height:24px; padding:6px 8px; background:rgba(15,23,42,0.55); border:1px solid rgba(56,189,248,0.28); border-radius:6px;"></div>

 <div class="wh-rarity-pills" style="margin-bottom:6px;">
 ${["all", ...RARITIES].map(rar => {
 const label = rar === "all" ? "ALL" : rar;
 const active = endlessFilterState.rarity === rar;
 return `<button type="button" class="btn btn-small ${active ? "btn-primary" : "btn-secondary"} btn-endless-rarity" data-rarity="${rar}">${label}</button>`;
 }).join("")}
 </div>

 <div class="card-filter-toolbar" style="margin-bottom:8px;">
 <input type="text" id="endless-filter-kw" placeholder="🔍 名前・物理/特殊・全体・効果検索..." value="" style="flex:1; min-width:140px;" />
 <select id="endless-filter-type">
 <option value="all">種別:全て</option>
 <option value="battle">バフ</option>
 <option value="skill_attack">攻撃技</option>
 <option value="skill_heal">回復技</option>
 </select>
 <select id="endless-filter-cat">
 <option value="all">区分:全て</option>
 <option value="physical">⚔️ 物理</option>
 <option value="special">✨ 特殊</option>
 <option value="heal">💚 回復</option>
 </select>
 <select id="endless-filter-tgt">
 <option value="all">対象:全て</option>
 <option value="single_enemy">🎯 敵単体</option>
 <option value="all_enemies">💥 敵全体</option>
 <option value="ally">💚 味方単体</option>
 <option value="all_allies">💖 味方全体</option>
 </select>
 <select id="endless-filter-elem">
 <option value="all">属性:全て</option>
 <option value="fire">火</option>
 <option value="water">水</option>
 <option value="wind">風</option>
 <option value="light">光</option>
 <option value="dark">闇</option>
 <option value="none">無</option>
 </select>
 <select id="endless-filter-plus">
 <option value="all">▲＋効果:全て</option>
 <option value="maxHp">HP</option>
 <option value="physAtk">物攻</option>
 <option value="specAtk">特攻</option>
 <option value="physDef">物防</option>
 <option value="specDef">特防</option>
 <option value="speed">速度</option>
 </select>
 <select id="endless-filter-minus">
 <option value="all">▼－効果:全て</option>
 <option value="maxHp">HP</option>
 <option value="physAtk">物攻</option>
 <option value="specAtk">特攻</option>
 <option value="physDef">物防</option>
 <option value="specDef">特防</option>
 <option value="speed">速度</option>
 </select>
 <select id="endless-filter-mtype">
 <option value="all">▼種別:全て</option>
 <option value="percent">割合(%)</option>
 <option value="small_mult">小数負乗算</option>
 <option value="large_mult">1超負乗算</option>
 <option value="none">なし</option>
 </select>
 <select id="endless-filter-fusion">
 <option value="all">強化:全て</option>
 <option value="fused">+強化済</option>
 <option value="unfused">未強化(+0)</option>
 </select>
 <select id="endless-filter-sort">
 <option value="default">並替:標準</option>
 <option value="rarity_desc">レア度高→低</option>
 <option value="rarity_asc">レア度低→高</option>
 <option value="fusion_desc">+強化値順</option>
 <option value="count_desc">所持枚数順</option>
 <option value="name_asc">名前順</option>
 </select>
 <label style="display:inline-flex; align-items:center; gap:3px; font-size:0.72rem; color:#fde047;">
 <input type="checkbox" id="endless-filter-selected-only" />選択中のみ
 </label>
 <button type="button" id="btn-endless-filter-reset" class="btn btn-small btn-secondary">リセット</button>
 </div>

 <div id="endless-deck-grid" class="card-grid" style="max-height:360px; overflow-y:auto;"></div>
 <div class="card-pagination-bar" id="endless-deck-pagination" style="margin-top:8px;"></div>
 `;

 const getFilteredStacks = (applySelectedOnly = true) => {
 let stacks = filterCardStacks(groupCardsIntoStacks(freeCards), endlessFilterState);
 if (applySelectedOnly && endlessFilterState.selectedOnly) {
 stacks = stacks.filter(st => st.items.some(it => selectedUids.has(it.uid)));
 }
 return stacks;
 };

 const updateRarityPills = () => {
 bodyEl.querySelectorAll(".btn-endless-rarity").forEach(btn => {
 const isActive = btn.dataset.rarity === endlessFilterState.rarity;
 btn.classList.toggle("btn-primary", isActive);
 btn.classList.toggle("btn-secondary", !isActive);
 });
 };

 const updateSelectionUi = () => {
 const cntEl = bodyEl.querySelector("#endless-selected-count");
 if (cntEl) cntEl.textContent = String(selectedUids.size);

 const pillsEl = bodyEl.querySelector("#endless-selected-pills");
 if (!pillsEl) return;
 if (selectedUids.size === 0) {
 pillsEl.innerHTML = `<span class="sub-text" style="margin:0; font-size:0.72rem;">まだ選択されていません（0枚のままでも出撃可）</span>`;
 return;
 }

 pillsEl.innerHTML = Array.from(selectedUids).map(uid => {
 const rc = resolveCard(cardByUid.get(uid));
 if (!rc) return "";
 const plus = rc.fusionCount > 0 ? `+${rc.fusionCount}` : "";
 return `
 <span class="socket-pill" style="display:inline-flex; align-items:center; gap:3px; border-color:#38bdf8; color:#e0f2fe; font-size:0.7rem;">
 ${getElementBadgeHtml(rc.element)}[${rc.rarity}]${rc.name}${plus}
 <button type="button" class="btn-chip-remove btn-endless-remove-pill" data-uid="${uid}" title="外す">×</button>
 </span>
 `;
 }).join("");

 pillsEl.querySelectorAll(".btn-endless-remove-pill").forEach(btn => {
 btn.addEventListener("click", () => {
 selectedUids.delete(btn.dataset.uid);
 updateSelectionUi();
 renderGrid();
 });
 });
 };

 const renderGrid = () => {
 const grid = bodyEl.querySelector("#endless-deck-grid");
 const pagination = bodyEl.querySelector("#endless-deck-pagination");
 if (!grid) return;

 const stacks = getFilteredStacks(true);
 const paged = paginateItems(stacks, endlessFilterState.page, PAGE_SIZE);
 endlessFilterState.page = paged.currentPage;

 grid.innerHTML = "";
 if (freeCards.length === 0) {
 grid.innerHTML = `<p class="sub-text" style="grid-column:1/-1;">持ち込める消費系カードがありませんが、そのまま出撃できます（基本攻撃・防御＋WAVE報酬で戦えます）。</p>`;
 } else if (paged.slice.length === 0) {
 grid.innerHTML = `<p class="sub-text" style="grid-column:1/-1; text-align:center; padding:18px 0;">条件に一致するカードがありません。</p>`;
 } else {
 for (const st of paged.slice) {
 const rep = st.representative;
 const pickedItems = st.items.filter(it => selectedUids.has(it.uid));
 const pickedCount = pickedItems.length;
 const totalCount = st.items.length;

 const wrap = document.createElement("div");
 wrap.style.cssText = "display:flex; flex-direction:column; gap:4px;";

 const statusLabel = pickedCount > 0
 ? (totalCount > 1 ? `持込 ${pickedCount}/${totalCount} ✓` : "持ち込み ✓")
 : "";
 const cardEl = createCardElement(rep, { stackCount: totalCount, statusLabel });
 cardEl.style.cursor = "pointer";
 cardEl.title = pickedCount > 0 ? "クリックでこのカードの持ち込みを解除" : "クリックで1枚持ち込みに追加";
 if (pickedCount > 0) cardEl.style.outline = "2px solid #38bdf8";

 cardEl.addEventListener("click", () => {
 if (pickedCount > 0) {
 for (const it of st.items) selectedUids.delete(it.uid);
 } else {
 if (selectedUids.size >= DECK_LIMIT) {
 alert(`持ち込み上限（${DECK_LIMIT}枚）に達しています。`);
 return;
 }
 selectedUids.add(st.items[0].uid);
 }
 updateSelectionUi();
 renderGrid();
 });
 wrap.appendChild(cardEl);

 const ctrlRow = document.createElement("div");
 ctrlRow.style.cssText = "display:flex; align-items:center; justify-content:space-between; gap:3px;";
 if (totalCount > 1) {
 const canAdd = pickedCount < totalCount && selectedUids.size < DECK_LIMIT;
 ctrlRow.innerHTML = `
 <button type="button" class="btn btn-small btn-secondary btn-ed-minus" style="padding:2px 7px; font-size:0.7rem;" ${pickedCount <= 0 ? "disabled" : ""}>−</button>
 <span style="font-size:0.7rem; color:${pickedCount > 0 ? "#fde047" : "#94a3b8"}; font-weight:700;">${pickedCount}/${totalCount}</span>
 <button type="button" class="btn btn-small btn-primary btn-ed-plus" style="padding:2px 7px; font-size:0.7rem;" ${!canAdd ? "disabled" : ""}>＋</button>
 `;
 ctrlRow.querySelector(".btn-ed-minus")?.addEventListener("click", () => {
 const rm = st.items.find(it => selectedUids.has(it.uid));
 if (rm) selectedUids.delete(rm.uid);
 updateSelectionUi();
 renderGrid();
 });
 ctrlRow.querySelector(".btn-ed-plus")?.addEventListener("click", () => {
 if (selectedUids.size >= DECK_LIMIT) {
 alert(`持ち込み上限（${DECK_LIMIT}枚）に達しています。`);
 return;
 }
 const add = st.items.find(it => !selectedUids.has(it.uid));
 if (add) selectedUids.add(add.uid);
 updateSelectionUi();
 renderGrid();
 });
 } else {
 ctrlRow.innerHTML = `
 <button type="button" class="btn btn-small ${pickedCount > 0 ? "btn-danger" : "btn-primary"} btn-ed-toggle" style="width:100%; padding:2px 6px; font-size:0.68rem;">
 ${pickedCount > 0 ? "外す" : "持ち込む"}
 </button>
 `;
 ctrlRow.querySelector(".btn-ed-toggle")?.addEventListener("click", () => {
 if (pickedCount > 0) {
 selectedUids.delete(st.items[0].uid);
 } else {
 if (selectedUids.size >= DECK_LIMIT) {
 alert(`持ち込み上限（${DECK_LIMIT}枚）に達しています。`);
 return;
 }
 selectedUids.add(st.items[0].uid);
 }
 updateSelectionUi();
 renderGrid();
 });
 }

 wrap.appendChild(ctrlRow);
 grid.appendChild(wrap);
 }
 }

 if (pagination) {
 const hitCards = stacks.reduce((sum, st) => sum + st.items.length, 0);
 pagination.innerHTML = `
 <button type="button" class="btn btn-small btn-secondary" id="btn-ed-prev" ${paged.currentPage <= 1 ? "disabled" : ""}>◀ 前</button>
 <span class="card-page-indicator">${paged.currentPage} / ${paged.totalPages} ページ（一致：${stacks.length}種 / ${hitCards}枚）</span>
 <button type="button" class="btn btn-small btn-secondary" id="btn-ed-next" ${paged.currentPage >= paged.totalPages ? "disabled" : ""}>次 ▶</button>
 `;
 pagination.querySelector("#btn-ed-prev")?.addEventListener("click", () => {
 if (endlessFilterState.page > 1) { endlessFilterState.page -= 1; renderGrid(); }
 });
 pagination.querySelector("#btn-ed-next")?.addEventListener("click", () => {
 if (endlessFilterState.page < paged.totalPages) { endlessFilterState.page += 1; renderGrid(); }
 });
 }
 };

 // イベント接続（1回だけバインドするため検索入力のフォーカスを保持）
 bodyEl.querySelector("#endless-start-wave")?.addEventListener("change", e => {
 startMajorWave = Number(e.target.value);
 });

 bodyEl.querySelectorAll(".btn-endless-rarity").forEach(btn => {
 btn.addEventListener("click", () => {
 endlessFilterState.rarity = btn.dataset.rarity || "all";
 endlessFilterState.page = 1;
 updateRarityPills();
 renderGrid();
 });
 });

 bodyEl.querySelector("#endless-filter-kw")?.addEventListener("input", e => {
 endlessFilterState.keyword = e.target.value;
 endlessFilterState.page = 1;
 renderGrid();
 });

 const bindEndlessFilter = (id, key) => {
 bodyEl.querySelector(id)?.addEventListener("change", e => {
 endlessFilterState[key] = e.target.value;
 endlessFilterState.page = 1;
 renderGrid();
 });
 };
 bindEndlessFilter("#endless-filter-type", "cardType");
 bindEndlessFilter("#endless-filter-cat", "skillCategory");
 bindEndlessFilter("#endless-filter-tgt", "targetType");
 bindEndlessFilter("#endless-filter-elem", "element");
 bindEndlessFilter("#endless-filter-plus", "plusStat");
 bindEndlessFilter("#endless-filter-minus", "minusStat");
 bindEndlessFilter("#endless-filter-mtype", "minusType");
 bindEndlessFilter("#endless-filter-fusion", "fusionFilter");
 bindEndlessFilter("#endless-filter-sort", "sortBy");

 bodyEl.querySelector("#endless-filter-selected-only")?.addEventListener("change", e => {
 endlessFilterState.selectedOnly = e.target.checked;
 endlessFilterState.page = 1;
 renderGrid();
 });

 bodyEl.querySelector("#btn-endless-filter-reset")?.addEventListener("click", () => {
 Object.assign(endlessFilterState, {
 keyword: "", cardType: "all", rarity: "all", element: "all",
 plusStat: "all", minusStat: "all", minusType: "all",
 skillCategory: "all", targetType: "all", fusionFilter: "all",
 dupOnly: false, sortBy: "default", selectedOnly: false, page: 1
 });
 bodyEl.querySelector("#endless-filter-kw").value = "";
 bodyEl.querySelector("#endless-filter-type").value = "all";
 bodyEl.querySelector("#endless-filter-cat").value = "all";
 bodyEl.querySelector("#endless-filter-tgt").value = "all";
 bodyEl.querySelector("#endless-filter-elem").value = "all";
 bodyEl.querySelector("#endless-filter-plus").value = "all";
 bodyEl.querySelector("#endless-filter-minus").value = "all";
 bodyEl.querySelector("#endless-filter-mtype").value = "all";
 bodyEl.querySelector("#endless-filter-fusion").value = "all";
 bodyEl.querySelector("#endless-filter-sort").value = "default";
 bodyEl.querySelector("#endless-filter-selected-only").checked = false;
 updateRarityPills();
 renderGrid();
 });

 bodyEl.querySelector("#btn-endless-auto")?.addEventListener("click", () => {
 selectedUids.clear();
 const targetStacks = getFilteredStacks(false);
 const pool = [];
 for (const st of targetStacks) {
 for (const it of st.items) pool.push(it);
 }
 pool
 .sort((a, b) => {
 const ra = resolveCard(a);
 const rb = resolveCard(b);
 const rDiff = RARITIES.indexOf(rb?.rarity || b.rarity || "N") - RARITIES.indexOf(ra?.rarity || a.rarity || "N");
 if (rDiff !== 0) return rDiff;
 return Number(rb?.fusionCount || 0) - Number(ra?.fusionCount || 0);
 })
 .slice(0, DECK_LIMIT)
 .forEach(x => selectedUids.add(x.uid));
 updateSelectionUi();
 renderGrid();
 });

 bodyEl.querySelector("#btn-endless-clear")?.addEventListener("click", () => {
 selectedUids.clear();
 updateSelectionUi();
 renderGrid();
 });

 bodyEl.querySelector("#btn-endless-go")?.addEventListener("click", () => {
 const chosen = Array.from(selectedUids);
 close();
 latestHomeCallbacks.onStartEndless?.(chosen, startMajorWave);
 });

 updateRarityPills();
 updateSelectionUi();
 renderGrid();
 });
}