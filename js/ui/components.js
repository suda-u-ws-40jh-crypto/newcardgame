// ==========================================
// js/ui/components.js : 共通カード生成（5種バッジ・+合成数・効果別5色・キャラ専用属性チェック）
// ==========================================

import {
  appState, EQUIP_SLOT_KEYS, EQUIP_SLOT_LABELS, persistSaveData,
  getAllEquippedCardUids, getAllyEquippedItem, getMaxSocketsPerEquipment
} from "../core/state.js";

import {
  ELEMENT_NAMES, ELEMENT_ICONS, CARD_TYPE_LABELS, ROLES,
  findCharacterMaster, resolveCard, resolveEquipment, formatWeaponStats
} from "../core/masters.js";

import "./debug_cheat.js";

function ensureCommonCardStyles() {
  if (document.getElementById("tcg-card-uniform-height-style")) return;
  const style = document.createElement("style");
  style.id = "tcg-card-uniform-height-style";
  style.textContent = `
    .tcg-card {
      min-height: 238px !important; height: 238px !important;
      display: flex !important; flex-direction: column !important;
      justify-content: space-between !important; box-sizing: border-box !important; overflow: hidden !important;
    }
    .tcg-card .tcg-card-effects { flex: 1 1 auto; display: flex; flex-direction: column; justify-content: space-between; gap: 4px; }
    .card-type-pill { display: inline-block; font-size: 0.65rem; font-weight: 800; padding: 2px 6px; border-radius: 4px; margin-bottom: 3px; }
    .card-type-pill.type-equip { background: rgba(16,185,129,0.22); color: #6ee7b7; border: 1px solid rgba(16,185,129,0.55); }
    .card-type-pill.type-char_exclusive { background: rgba(56,189,248,0.22); color: #7dd3fc; border: 1px solid #38bdf8; }
    .card-type-pill.type-battle { background: rgba(245,158,11,0.22); color: #fcd34d; border: 1px solid rgba(245,158,11,0.55); }
    .card-type-pill.type-skill_attack { background: rgba(244,63,94,0.24); color: #fda4af; border: 1px solid rgba(244,63,94,0.6); }
    .card-type-pill.type-skill_heal { background: rgba(52,211,153,0.22); color: #86efac; border: 1px solid rgba(52,211,153,0.6); }
    .card-fusion-badge { color: #fde047; font-weight: 900; margin-left: 4px; font-size: 0.88em; }
    .fx-color-plus-normal { color: #4ade80 !important; font-weight: 700; }
    .fx-color-plus-neg    { color: #93b84c !important; font-weight: 700; }
    .fx-color-minus-pct   { color: #f9a8d4 !important; font-weight: 700; }
    .fx-color-minus-small { color: #e83e8c !important; font-weight: 700; }
    .fx-color-minus-large { color: #c85a32 !important; font-weight: 700; }
    .fx-color-skill-info  { color: #fca5a5 !important; font-weight: 700; }
    .fx-color-heal-info   { color: #6ee7b7 !important; font-weight: 700; }
    .fx-color-char-ex     { color: #7dd3fc !important; font-weight: 700; }
    .card-rarity-badge.rarity-LR  { background: linear-gradient(135deg,#f59e0b,#ef4444); color:#fff; }
    .card-rarity-badge.rarity-MR  { background: linear-gradient(135deg,#ec4899,#8b5cf6); color:#fff; }
    .card-rarity-badge.rarity-XR  { background: linear-gradient(135deg,#06b6d4,#3b82f6); color:#fff; }
    .card-rarity-badge.rarity-GR  { background: linear-gradient(135deg,#fde047,#f97316); color:#111827; font-weight:900; }
    .card-rarity-badge.rarity-GOD { background: linear-gradient(135deg,#ff4d4d,#facc15,#34d399,#60a5fa,#c084fc); color:#0f172a; font-weight:900; }
    .tcg-card.rarity-LR  { border-color:#f97316 !important; box-shadow:0 0 10px rgba(249,115,22,0.35); }
    .tcg-card.rarity-MR  { border-color:#d946ef !important; box-shadow:0 0 12px rgba(217,70,239,0.4); }
    .tcg-card.rarity-XR  { border-color:#38bdf8 !important; box-shadow:0 0 14px rgba(56,189,248,0.45); }
    .tcg-card.rarity-GR  { border-color:#fde047 !important; box-shadow:0 0 16px rgba(253,224,71,0.55); }
    .tcg-card.rarity-GOD { border-color:#f472b6 !important; box-shadow:0 0 18px rgba(244,114,182,0.65); }
  `;
  document.head.appendChild(style);
}

export function syncGlobalHeaderStats() {
  const { saveData } = appState;
  if (!saveData) return;
  const goldEl = document.getElementById("player-gold");
  const cardsEl = document.getElementById("total-cards-count");
  if (goldEl) goldEl.textContent = String(Number(saveData.gold || 0));
  if (cardsEl) cardsEl.textContent = String((saveData.ownedCards || []).length);
}

export function getElementBadgeHtml(element) {
  const e = element || "none";
  return `<span class="elem-badge elem-${e}">${ELEMENT_ICONS[e] || "⚪"}${ELEMENT_NAMES[e] || "無"}</span>`;
}

export function getRoleBadgeHtml(roleId) {
  const r = ROLES[roleId] || ROLES.attack;
  return `<span class="role-badge role-${r.id}">${r.name}</span>`;
}

export function createCardElement(cardInst, options = {}) {
  ensureCommonCardStyles();
  const rc = resolveCard(cardInst);
  const el = document.createElement("div");
  if (!rc) return el;

  const rarity = rc.rarity || "N";
  el.className = `tcg-card rarity-${rarity} elem-border-${rc.element || "none"}`;
  el.dataset.cardUid = rc.uid;

  const typeIcons = { equip: "🛡️", char_exclusive: "👑", battle: "⚡", skill_attack: "⚔️", skill_heal: "💚" };
  const typeBadge = `<span class="card-type-pill type-${rc.cardType}">${typeIcons[rc.cardType] || "🃏"} ${CARD_TYPE_LABELS[rc.cardType] || rc.cardType}</span>`;
  const fusionHtml = rc.fusionCount > 0 ? `<span class="card-fusion-badge">+${rc.fusionCount}</span>` : "";
  const stackBadge = options.stackCount > 1 ? `<span class="card-stack-badge">×${options.stackCount}</span>` : "";
  const statusBadge = options.statusLabel ? `<div class="card-status-ribbon">${options.statusLabel}</div>` : "";

  let effectHtml = "";
  if (rc.cardType === "skill_attack" || rc.cardType === "skill_heal") {
    const cCls = rc.cardType === "skill_heal" ? "fx-color-heal-info" : "fx-color-skill-info";
    effectHtml = `
      <div class="effect-plus ${cCls}"><div>${rc.plusText}</div></div>
      <div class="effect-minus" style="color:#cbd5e1; font-size:0.72rem;"><div>${rc.minusText}</div></div>
    `;
  } else if (rc.cardType === "char_exclusive") {
    effectHtml = `
      <div class="effect-plus fx-color-plus-normal"><div>▲ ${rc.plusText}</div></div>
      <div class="effect-minus fx-color-char-ex" style="font-size:0.7rem;"><div>✨ ${rc.minusText}</div></div>
    `;
  } else {
    const plusVals = Object.values(rc.plus || {}).filter(v => typeof v === "number");
    const hasPlusNeg = plusVals.some(v => v < 0);
    const plusCls = hasPlusNeg ? "fx-color-plus-neg" : "fx-color-plus-normal";
    let minusCls = "fx-color-minus-pct";
    let minusTag = "割合弱体化";
    if (rc.minus?.type === "mult") {
      if (rc.minus.value <= -1) { minusCls = "fx-color-minus-large"; minusTag = "1超負乗算"; }
      else { minusCls = "fx-color-minus-small"; minusTag = "小数負乗算"; }
    }
    effectHtml = `
      <div class="effect-plus ${plusCls}"><div>▲ ${rc.plusText}</div></div>
      <div class="effect-minus ${minusCls}">
        <div>▼ ${rc.minusText}</div>
        <span class="minus-type-tag ${minusCls}">${minusTag}</span>
      </div>
    `;
  }

  el.innerHTML = `
    ${statusBadge}
    <div>
      <div class="tcg-card-top">
        <span class="card-rarity-badge rarity-${rarity}">${rarity}</span>
        ${getElementBadgeHtml(rc.element)}
        ${stackBadge}
      </div>
      <div style="margin-top:3px;">${typeBadge}</div>
      <div class="tcg-card-name">${rc.name}${fusionHtml}</div>
    </div>
    <div class="tcg-card-effects">${effectHtml}</div>
  `;
  return el;
}

export function groupCardsIntoStacks(cards = []) {
  const map = new Map();
  for (const c of cards) {
    const rc = resolveCard(c);
    if (!rc) continue;
    const key = `${rc.cardType}|${rc.name}|${rc.fusionCount}|${rc.rarity}|${rc.element}|${rc.plusText}|${rc.minusText}`;
    if (!map.has(key)) map.set(key, { key, representative: rc, items: [] });
    map.get(key).items.push(c);
  }
  return Array.from(map.values());
}

export function paginateItems(items = [], page = 1, pageSize = 12) {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const start = (currentPage - 1) * pageSize;
  return { slice: items.slice(start, start + pageSize), currentPage, totalPages, totalItems: items.length };
}

export function filterCardStacks(stacks = [], filter = {}) {
  const kw = (filter.keyword || "").trim().toLowerCase();
  const cardType = filter.cardType || "all";
  const rarity = filter.rarity || "all";
  const element = filter.element || "all";
  const plusStat = filter.plusStat || "all";
  const minusStat = filter.minusStat || "all";

  return stacks.filter(st => {
    const rc = st.representative;
    if (!rc) return false;
    if (cardType !== "all" && rc.cardType !== cardType) return false;
    if (rarity !== "all" && rarity !== "ALL" && rc.rarity !== rarity) return false;
    if (element !== "all" && element !== "ALL" && rc.element !== element) return false;
    if (plusStat !== "all" && plusStat !== "ALL" && (!rc.plus || rc.plus[plusStat] === undefined)) return false;
    if (minusStat !== "all" && minusStat !== "ALL") {
      if (minusStat === "percent") { if (rc.minus?.type !== "percent") return false; }
      else if (minusStat === "mult") { if (rc.minus?.type !== "mult") return false; }
      else if (rc.minus?.stat !== minusStat) return false;
    }
    if (kw) {
      const hay = `${rc.name} +${rc.fusionCount} ${CARD_TYPE_LABELS[rc.cardType] || ""} ${rc.plusText} ${rc.minusText} ${rc.rarity}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });
}

export function openModal(title, renderBodyFn, onCloseCallback = null) {
  const overlay = document.getElementById("modal-overlay");
  const titleEl = document.getElementById("modal-title");
  const bodyEl = document.getElementById("modal-body");
  const closeBtn = document.getElementById("btn-close-modal");
  if (!overlay || !bodyEl) return;
  if (titleEl) titleEl.textContent = title;
  bodyEl.innerHTML = "";
  overlay.classList.remove("hidden");

  const close = () => {
    overlay.classList.add("hidden");
    bodyEl.innerHTML = "";
    if (typeof onCloseCallback === "function") onCloseCallback();
  };
  if (closeBtn) {
    const cloned = closeBtn.cloneNode(true);
    closeBtn.parentNode.replaceChild(cloned, closeBtn);
    cloned.addEventListener("click", close);
  }
  if (typeof renderBodyFn === "function") renderBodyFn(bodyEl, close);
}

export function renderPartyGearEditor(container, partyAllies = [], onChanged = null, options = {}) {
  const { saveData } = appState;
  if (!container || !saveData) return;
  const maxSockets = getMaxSocketsPerEquipment();

  if (partyAllies.length === 0) {
    container.innerHTML = `<p class="sub-text">出撃パーティーが選択されていません。</p>`;
    return;
  }

  container.innerHTML = partyAllies.map((char, idx) => {
    const allyId = char.id || char.allyId;
    const master = findCharacterMaster(allyId) || char;
    const loadout = saveData.allyLoadouts?.[allyId] || {};
    const charCards = loadout.charCardUids || [];

    const slotsHtml = EQUIP_SLOT_KEYS.map(slotKey => {
      const resEq = resolveEquipment(getAllyEquippedItem(allyId, slotKey));
      const socketCnt = resEq ? (resEq.socketedCardUids || []).length : 0;
      return `
        <div class="equip-slot-card">
          <div class="equip-slot-header">
            <span class="equip-slot-label">${EQUIP_SLOT_LABELS[slotKey]}</span>
            <button type="button" class="btn btn-small btn-secondary btn-pick-equip" data-ally-id="${allyId}" data-slot="${slotKey}">装備変更</button>
          </div>
          <div class="equip-slot-name">${resEq ? `${getElementBadgeHtml(resEq.element)} ${resEq.name}` : `<span class="sub-text">未装備</span>`}</div>
          ${resEq ? `<div class="equip-slot-sub">${formatWeaponStats(resEq)}</div>
            <div class="equip-slot-footer"><span>装備専用枠: ${socketCnt}/${maxSockets}</span>
            <button type="button" class="btn btn-small btn-primary btn-edit-eq-sockets" data-eq-uid="${resEq.uid}">枠編集</button></div>` : ""}
        </div>
      `;
    }).join("");

    return `
      <div class="party-member-card">
        <div class="party-member-header">
          <div><span class="slot-index-badge">SLOT ${idx + 1}</span> ${getElementBadgeHtml(master.element)} <strong>${master.name}</strong> ${getRoleBadgeHtml(master.role)}</div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button type="button" class="btn btn-small btn-secondary btn-edit-char-cards" data-ally-id="${allyId}">
              キャラ枠/専用 (${charCards.length}/${maxSockets})
            </button>
            ${options.allowRemoveFromParty ? `<button type="button" class="btn btn-small btn-danger btn-remove-party" data-ally-id="${allyId}">外す</button>` : ""}
          </div>
        </div>
        <div class="party-base-stats">HP:${master.baseStats.maxHp} ／ 物攻:${master.baseStats.physAtk} ／ 特攻:${master.baseStats.specAtk} ／ 物防:${master.baseStats.physDef} ／ 特防:${master.baseStats.specDef} ／ 速度:${master.baseStats.speed}</div>
        <div class="equip-slots-grid">${slotsHtml}</div>
      </div>
    `;
  }).join("");

  container.querySelectorAll(".btn-pick-equip").forEach(b => b.addEventListener("click", () => openEquipmentPickerModal(b.dataset.allyId, b.dataset.slot, onChanged)));
  container.querySelectorAll(".btn-edit-eq-sockets").forEach(b => b.addEventListener("click", () => openCardSocketModal({ title: "装備枠編集（装備専用カードのみ）", targetType: "equipment", targetId: b.dataset.eqUid, onChanged })));
  container.querySelectorAll(".btn-edit-char-cards").forEach(b => b.addEventListener("click", () => openCardSocketModal({ title: "キャラ枠編集（装備専用／同属性のキャラ専用）", targetType: "character", targetId: b.dataset.allyId, onChanged })));
  container.querySelectorAll(".btn-remove-party").forEach(b => b.addEventListener("click", () => {
    saveData.partyAllyIds = (saveData.partyAllyIds || []).filter(pid => pid !== b.dataset.allyId);
    persistSaveData();
    if (onChanged) onChanged();
  }));
}

export function openEquipmentPickerModal(allyId, slotKey, onChanged) {
  const { saveData } = appState;
  const currentUid = saveData.allyLoadouts?.[allyId]?.[slotKey] || null;
  const used = new Set(Object.entries(saveData.allyLoadouts || {}).filter(([id, ld]) => id !== allyId && ld?.[slotKey]).map(([, ld]) => ld[slotKey]));
  const cands = (saveData.ownedEquipments || []).filter(eq => eq.slot === slotKey && !used.has(eq.uid));

  openModal(`${EQUIP_SLOT_LABELS[slotKey]} の装備選択`, (bodyEl, close) => {
    const rm = document.createElement("button");
    rm.type = "button"; rm.className = "btn btn-small btn-danger"; rm.style.marginBottom = "10px"; rm.textContent = "装備を外す";
    rm.addEventListener("click", () => { saveData.allyLoadouts[allyId][slotKey] = null; persistSaveData(); close(); if (onChanged) onChanged(); });
    bodyEl.appendChild(rm);
    for (const eq of cands) {
      const r = resolveEquipment(eq);
      const row = document.createElement("div"); row.className = "modal-list-row";
      row.innerHTML = `<div>${getElementBadgeHtml(r.element)} <strong>${r.name}</strong><div class="sub-text">${formatWeaponStats(r)}</div></div>
        <button type="button" class="btn btn-small ${eq.uid === currentUid ? "btn-secondary" : "btn-primary"}">${eq.uid === currentUid ? "装備中" : "装備する"}</button>`;
      row.querySelector("button").addEventListener("click", () => { saveData.allyLoadouts[allyId][slotKey] = eq.uid; persistSaveData(); close(); if (onChanged) onChanged(); });
      bodyEl.appendChild(row);
    }
  });
}

export function openCardSocketModal({ title, targetType, targetId, onChanged }) {
  const { saveData } = appState;
  const maxSockets = getMaxSocketsPerEquipment();
  const allyMaster = targetType === "character" ? findCharacterMaster(targetId) : null;
  let targetArray = [];

  if (targetType === "equipment") {
    const eq = (saveData.ownedEquipments || []).find(e => e.uid === targetId);
    if (!eq) return;
    if (!Array.isArray(eq.socketedCardUids)) eq.socketedCardUids = [];
    targetArray = eq.socketedCardUids;
  } else {
    const ld = saveData.allyLoadouts?.[targetId];
    if (!ld) return;
    if (!Array.isArray(ld.charCardUids)) ld.charCardUids = [];
    targetArray = ld.charCardUids;
  }

  const allEquipped = new Set(getAllEquippedCardUids());

  openModal(`${title}（上限 ${maxSockets} 枚）`, bodyEl => {
    const h1 = document.createElement("h4");
    h1.textContent = `装着中のカード（${targetArray.length}/${maxSockets}）`;
    bodyEl.appendChild(h1);
    const instGrid = document.createElement("div"); instGrid.className = "card-grid"; instGrid.style.marginBottom = "14px";
    for (const uid of targetArray) {
      const c = saveData.ownedCards.find(item => item.uid === uid);
      if (!c) continue;
      const w = document.createElement("div");
      w.appendChild(createCardElement(c));
      const b = document.createElement("button");
      b.type = "button"; b.className = "btn btn-small btn-danger"; b.style.cssText = "width:100%; margin-top:4px;"; b.textContent = "外す";
      b.addEventListener("click", () => { targetArray.splice(targetArray.indexOf(uid), 1); persistSaveData(); if (onChanged) onChanged(); openCardSocketModal({ title, targetType, targetId, onChanged }); });
      w.appendChild(b); instGrid.appendChild(w);
    }
    bodyEl.appendChild(instGrid);

    const h2 = document.createElement("h4");
    h2.textContent = targetType === "character" && allyMaster
      ? `装着可能カード（装備専用 ／ ${ELEMENT_NAMES[allyMaster.element]}属性のキャラ専用）`
      : "未装備の「装備専用カード」から装着";
    bodyEl.appendChild(h2);

    const freeGrid = document.createElement("div"); freeGrid.className = "card-grid";
    const candidates = (saveData.ownedCards || []).filter(c => {
      if (allEquipped.has(c.uid)) return false;
      if (c.cardType === "equip") return true;
      if (targetType === "character" && c.cardType === "char_exclusive") return true;
      return false;
    });

    for (const c of candidates) {
      const mismatch = c.cardType === "char_exclusive" && allyMaster && c.element !== allyMaster.element;
      const w = document.createElement("div");
      w.appendChild(createCardElement(c, { statusLabel: mismatch ? "属性不一致" : "" }));
      const b = document.createElement("button");
      b.type = "button"; b.className = "btn btn-small btn-primary"; b.style.cssText = "width:100%; margin-top:4px;";
      b.textContent = mismatch ? `属性不一致(${ELEMENT_NAMES[c.element]}専用)` : "装着する";
      b.disabled = targetArray.length >= maxSockets || mismatch;
      b.addEventListener("click", () => {
        if (targetArray.length >= maxSockets || mismatch) return;
        targetArray.push(c.uid); persistSaveData(); if (onChanged) onChanged(); openCardSocketModal({ title, targetType, targetId, onChanged });
      });
      w.appendChild(b); freeGrid.appendChild(w);
    }
    bodyEl.appendChild(freeGrid);
  });
}