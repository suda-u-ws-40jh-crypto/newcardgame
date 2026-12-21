// ==========================================
// js/ui/components.js : 共通カードUI・詳細確認・拡充検索・装備枠検索・排出率表
// ==========================================

import {
  appState, EQUIP_SLOT_KEYS, EQUIP_SLOT_LABELS, persistSaveData,
  getAllEquippedCardUids, getAllyEquippedItem, getMaxSocketsPerEquipment
} from "../core/state.js";

import {
  ELEMENT_NAMES, ELEMENT_ICONS, CARD_TYPE_LABELS, ROLES, RARITIES,
  findCharacterMaster, resolveCard, resolveEquipment, formatWeaponStats,
  getRarityDropRates, getMaxUnlockedRarityIndex
} from "../core/masters.js";

import "./debug_cheat.js";

export function syncGlobalHeaderStats() {
  const { saveData } = appState;
  if (!saveData) return;
  const goldEl = document.getElementById("player-gold");
  const cardsEl = document.getElementById("total-cards-count");
  if (goldEl) goldEl.textContent = Number(saveData.gold || 0).toLocaleString("ja-JP");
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

export function getMinusEffectKind(rc) {
  if (!rc || !rc.minus) return "none";
  if (rc.minus.type === "percent") return "percent";
  if (rc.minus.type === "mult") {
    return Number(rc.minus.value) <= -1 ? "large_mult" : "small_mult";
  }
  return "none";
}

export function getSkillCardMeta(rc) {
  if (!rc || (rc.cardType !== "skill_attack" && rc.cardType !== "skill_heal")) return null;
  const hay = `${rc.plusText || ""} ${rc.minusText || ""}`;

  let targetType = rc.targetType || "";
  if (!targetType) {
    if (hay.includes("敵全体")) targetType = "all_enemies";
    else if (hay.includes("敵単体")) targetType = "single_enemy";
    else if (hay.includes("味方全体")) targetType = "all_allies";
    else if (hay.includes("味方単体")) targetType = "ally";
  }

  let skillCategory = rc.skillCategory || "";
  if (!skillCategory && rc.cardType === "skill_attack") {
    if (hay.includes("物理") || hay.includes("物攻")) skillCategory = "physical";
    else if (hay.includes("特殊") || hay.includes("特攻")) skillCategory = "special";
  }

  const targetLabels = {
    single_enemy: "🎯 敵単体",
    all_enemies: "💥 敵全体",
    ally: "💚 味方単体",
    all_allies: "💖 味方全体"
  };
  const categoryLabels = {
    physical: "⚔️ 物理(物攻)",
    special: "✨ 特殊(特攻)"
  };

  return {
    targetType,
    targetLabel: targetLabels[targetType] || "対象不明",
    skillCategory,
    categoryLabel: rc.cardType === "skill_heal"
      ? "💚 回復"
      : (categoryLabels[skillCategory] || "区分不明")
  };
}

export function createRarityRatesHtml(luckLv = 0) {
  const lv = Math.max(0, Math.floor(Number(luckLv) || 0));
  const rates = getRarityDropRates(lv);
  const maxIdx = getMaxUnlockedRarityIndex(lv);
  const nextRarity = maxIdx < RARITIES.length - 1 ? RARITIES[maxIdx + 1] : null;
  const nextUnlockLv = nextRarity ? maxIdx * 10 : null;

  const rowsHtml = RARITIES.map((r, idx) => {
    const pct = Number(rates[r] || 0);
    const locked = idx > maxIdx;
    const pctText = locked ? `Lv.${(idx - 1) * 10}解放` : pct === 0 ? "0.0%" : `${pct.toFixed(1)}%`;
    return `
      <div class="rate-bar-row ${locked ? "is-locked" : ""}">
        <span class="card-rarity-badge rarity-${r}" style="text-align:center;">${r}</span>
        <div class="rate-bar-track"><div class="rate-bar-fill" style="width:${Math.min(100, pct)}%;"></div></div>
        <strong style="text-align:right; color:${pct > 0 ? "#fde047" : "#64748b"};">${pctText}</strong>
      </div>
    `;
  }).join("");

  return `
    <div class="rate-table-box">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:6px;">
        <strong>📊 レアリティ排出率（運気 Lv.${lv}）</strong>
        <span class="sub-text" style="margin:0; color:#7dd3fc;">
          ${nextRarity ? `次解放: ${nextRarity}（運気 Lv.${nextUnlockLv} で 5.0%〜）` : "全レアリティ解放済み！（Lv.100でGOD 100%）"}
        </span>
      </div>
      ${rowsHtml}
    </div>
  `;
}

export function openRarityRatesModal(luckLv = 0, subtitle = "") {
  openModal(`📊 レアリティ排出率${subtitle}`, bodyEl => {
    bodyEl.innerHTML = `
      ${createRarityRatesHtml(luckLv)}
      <p class="sub-text" style="margin-top:10px;">
        ※ 初期状態（運気Lv.0〜9）は <strong>N</strong> と <strong>R</strong> のみ排出されます。運気を10上げるごとに次のレアリティが <strong>5.0%</strong> から解放され、さらに上がると低レアリティの排出率が0%になっていきます。
      </p>
    `;
  });
}

function ensureCardDetailOverlay() {
  let overlay = document.getElementById("card-detail-overlay");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "card-detail-overlay";
    overlay.className = "modal-overlay hidden";
    overlay.style.zIndex = "260";
    overlay.innerHTML = `
      <div class="modal-box" style="max-width:600px;">
        <div class="modal-header">
          <h3 id="card-detail-title">カード詳細</h3>
          <button type="button" id="btn-close-card-detail" class="btn btn-small btn-secondary">閉じる</button>
        </div>
        <div class="modal-body" id="card-detail-body"></div>
      </div>
    `;
    document.body.appendChild(overlay);
    const close = () => overlay.classList.add("hidden");
    overlay.addEventListener("click", e => { if (e.target.id === "card-detail-overlay") close(); });
    overlay.querySelector("#btn-close-card-detail")?.addEventListener("click", close);
    document.addEventListener("keydown", e => {
      if (e.key === "Escape" && !overlay.classList.contains("hidden")) close();
    });
  }
  return overlay;
}

export function openCardDetailModal(cardInst, options = {}) {
  const rc = resolveCard(cardInst);
  if (!rc) return;
  const overlay = ensureCardDetailOverlay();
  const titleEl = overlay.querySelector("#card-detail-title");
  const bodyEl = overlay.querySelector("#card-detail-body");
  if (!bodyEl) return;

  const meta = getSkillCardMeta(rc);
  const minusKind = getMinusEffectKind(rc);
  const minusKindLabels = {
    none: "なし",
    percent: "割合弱体化 (%)",
    small_mult: "小数負乗算 (−1 < 倍率 < 0)",
    large_mult: "1超負乗算 (倍率 ≦ −1)"
  };

  if (titleEl) titleEl.textContent = `🃏 カード詳細：${rc.name}${rc.fusionCount > 0 ? ` +${rc.fusionCount}` : ""}`;
  bodyEl.innerHTML = "";

  const wrap = document.createElement("div");
  wrap.className = "card-detail-modal-layout";

  const previewCol = document.createElement("div");
  previewCol.style.cssText = "display:flex; justify-content:center; align-items:flex-start;";
  const cardEl = createCardElement(rc, { stackCount: options.stackCount });
  cardEl.style.width = "206px";
  previewCol.appendChild(cardEl);

  const infoCol = document.createElement("div");
  infoCol.style.cssText = "display:flex; flex-direction:column; gap:6px;";
  const rows = [
    ["カード名", `${rc.name}${rc.fusionCount > 0 ? ` +${rc.fusionCount}` : ""}`],
    ["種別", CARD_TYPE_LABELS[rc.cardType] || rc.cardType],
    ["レアリティ", `<span class="card-rarity-badge rarity-${rc.rarity}">${rc.rarity}</span>`],
    ["属性", getElementBadgeHtml(rc.element)],
    ["強化値", `+${rc.fusionCount || 0}`]
  ];
  if (meta) {
    rows.push(["攻撃/回復区分", `<strong>${meta.categoryLabel}</strong>`]);
    rows.push(["対象範囲", `<strong>${meta.targetLabel}</strong>`]);
  }
  rows.push(["プラス / 技効果", `<span style="color:#4ade80; font-weight:700;">${rc.plusText || "なし"}</span>`]);
  rows.push(["マイナス / 補足", `<span>${rc.minusText || "なし"}</span>`]);
  if (rc.cardType !== "skill_attack" && rc.cardType !== "skill_heal" && rc.cardType !== "char_exclusive") {
    rows.push(["マイナス種別", minusKindLabels[minusKind] || "なし"]);
  }
  if (typeof options.totalCount === "number") {
    rows.push([
      "所持枚数",
      `${options.totalCount} 枚${typeof options.equippedCount === "number" ? `（装着中 ${options.equippedCount} 枚）` : ""}`
    ]);
  }

  infoCol.innerHTML = rows.map(([k, v]) => `
    <div class="detail-kv-row">
      <span class="detail-kv-key">${k}</span>
      <span class="detail-kv-val">${v}</span>
    </div>
  `).join("");

  wrap.appendChild(previewCol);
  wrap.appendChild(infoCol);
  bodyEl.appendChild(wrap);
  overlay.classList.remove("hidden");
}

export function createCardElement(cardInst, options = {}) {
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
  const foilTag = ["LR", "MR", "XR", "GR", "GOD"].includes(rarity) ? `<span style="font-size:0.6rem; color:#fef08a; margin-left:3px;">✦</span>` : "";

  let effectHtml = "";
  if (rc.cardType === "skill_attack" || rc.cardType === "skill_heal") {
    const cCls = rc.cardType === "skill_heal" ? "fx-color-heal-info" : "fx-color-skill-info";
    const meta = getSkillCardMeta(rc);
    const metaRowHtml = meta
      ? `<div class="skill-meta-row">
           <span class="skill-meta-pill meta-cat-${rc.cardType === "skill_heal" ? "heal" : (meta.skillCategory || "unknown")}">${meta.categoryLabel}</span>
           <span class="skill-meta-pill meta-tgt-${meta.targetType || "unknown"}">${meta.targetLabel}</span>
         </div>`
      : "";
    effectHtml = `
      ${metaRowHtml}
      <div class="effect-plus ${cCls}"><div>${rc.plusText || ""}</div></div>
      <div class="effect-minus" style="color:#cbd5e1; font-size:0.7rem;"><div>${rc.minusText || ""}</div></div>
    `;
  } else if (rc.cardType === "char_exclusive") {
    effectHtml = `
      <div class="effect-plus fx-color-plus-normal"><div>▲ ${rc.plusText || ""}</div></div>
      <div class="effect-minus fx-color-char-ex" style="font-size:0.7rem;"><div>✨ ${rc.minusText || ""}</div></div>
    `;
  } else {
    const plusVals = Object.values(rc.plus || {}).filter(v => typeof v === "number");
    const hasPlusNeg = plusVals.some(v => v < 0);
    const plusCls = hasPlusNeg ? "fx-color-plus-neg" : "fx-color-plus-normal";
    let minusCls = "fx-color-minus-pct";
    let minusTag = "割合弱体化";
    if (rc.minus?.type === "mult") {
      if (Number(rc.minus.value) <= -1) { minusCls = "fx-color-minus-large"; minusTag = "1超負乗算"; }
      else { minusCls = "fx-color-minus-small"; minusTag = "小数負乗算"; }
    }
    effectHtml = `
      <div class="effect-plus ${plusCls}"><div>▲ ${rc.plusText || ""}</div></div>
      <div class="effect-minus ${minusCls}">
        <div>▼ ${rc.minusText || ""}</div>
        <span class="minus-type-tag ${minusCls}">${minusTag}</span>
      </div>
    `;
  }

  el.innerHTML = `
    <div class="tcg-card-content">
      ${statusBadge}
      <div>
        <div class="tcg-card-top">
          <span class="card-rarity-badge rarity-${rarity}">${rarity}${foilTag}</span>
          ${getElementBadgeHtml(rc.element)}
          ${stackBadge}
        </div>
        <div style="margin-top:3px;">${typeBadge}</div>
        <div class="tcg-card-name">${rc.name}${fusionHtml}</div>
      </div>
      <div class="tcg-card-effects">${effectHtml}</div>
    </div>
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

export function sortCardStacks(stacks = [], sortBy = "default") {
  const list = [...stacks];
  switch (sortBy) {
    case "rarity_desc":
      return list.sort((a, b) =>
        RARITIES.indexOf(b.representative.rarity) - RARITIES.indexOf(a.representative.rarity) ||
        Number(b.representative.fusionCount || 0) - Number(a.representative.fusionCount || 0)
      );
    case "rarity_asc":
      return list.sort((a, b) =>
        RARITIES.indexOf(a.representative.rarity) - RARITIES.indexOf(b.representative.rarity) ||
        Number(a.representative.fusionCount || 0) - Number(b.representative.fusionCount || 0)
      );
    case "fusion_desc":
      return list.sort((a, b) =>
        Number(b.representative.fusionCount || 0) - Number(a.representative.fusionCount || 0) ||
        RARITIES.indexOf(b.representative.rarity) - RARITIES.indexOf(a.representative.rarity)
      );
    case "count_desc":
      return list.sort((a, b) =>
        (b.items?.length || 0) - (a.items?.length || 0) ||
        RARITIES.indexOf(b.representative.rarity) - RARITIES.indexOf(a.representative.rarity)
      );
    case "name_asc":
      return list.sort((a, b) => (a.representative.name || "").localeCompare(b.representative.name || "", "ja"));
    default:
      return list;
  }
}

export function filterCardStacks(stacks = [], filter = {}) {
  const kw = (filter.keyword || "").trim().toLowerCase();
  const cardType = filter.cardType || "all";
  const rarity = filter.rarity || "all";
  const element = filter.element || "all";
  const plusStat = filter.plusStat || "all";
  const minusStat = filter.minusStat || "all";
  const minusType = filter.minusType || "all";
  const skillCategory = filter.skillCategory || "all";
  const targetType = filter.targetType || "all";
  const fusionFilter = filter.fusionFilter || "all";
  const dupOnly = Boolean(filter.dupOnly);

  const filtered = stacks.filter(st => {
    const rc = st.representative;
    if (!rc) return false;
    const meta = getSkillCardMeta(rc);
    const mKind = getMinusEffectKind(rc);

    if (cardType !== "all" && rc.cardType !== cardType) return false;
    if (rarity !== "all" && rarity !== "ALL" && rc.rarity !== rarity) return false;
    if (element !== "all" && element !== "ALL" && rc.element !== element) return false;
    if (plusStat !== "all" && plusStat !== "ALL" && (!rc.plus || rc.plus[plusStat] === undefined)) return false;

    if (minusStat !== "all" && minusStat !== "ALL") {
      if (minusStat === "percent") { if (rc.minus?.type !== "percent") return false; }
      else if (minusStat === "mult") { if (rc.minus?.type !== "mult") return false; }
      else if (rc.minus?.stat !== minusStat) return false;
    }

    if (minusType !== "all" && mKind !== minusType) return false;

    if (skillCategory !== "all") {
      if (skillCategory === "heal") {
        if (rc.cardType !== "skill_heal") return false;
      } else if (rc.cardType !== "skill_attack" || meta?.skillCategory !== skillCategory) {
        return false;
      }
    }

    if (targetType !== "all") {
      if (!meta || meta.targetType !== targetType) return false;
    }

    if (fusionFilter === "fused" && !(Number(rc.fusionCount || 0) > 0)) return false;
    if (fusionFilter === "unfused" && Number(rc.fusionCount || 0) > 0) return false;
    if (dupOnly && (st.items?.length || 0) < 2) return false;

    if (kw) {
      const hay = [
        rc.name,
        `+${rc.fusionCount || 0}`,
        CARD_TYPE_LABELS[rc.cardType] || "",
        ELEMENT_NAMES[rc.element] || "",
        rc.plusText || "",
        rc.minusText || "",
        rc.rarity || "",
        meta?.categoryLabel || "",
        meta?.targetLabel || "",
        mKind === "small_mult" ? "小数負乗算" : mKind === "large_mult" ? "1超負乗算" : mKind === "percent" ? "割合" : ""
      ].join(" ").toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });

  return sortCardStacks(filtered, filter.sortBy || "default");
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
    if (cands.length === 0) {
      const msg = document.createElement("p");
      msg.className = "sub-text";
      msg.textContent = "変更できる所持装備がありません。";
      bodyEl.appendChild(msg);
      return;
    }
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

  const sockFilter = {
    keyword: "",
    cardType: "all",
    rarity: "all",
    element: "all",
    plusStat: "all",
    minusStat: "all",
    minusType: "all",
    fusionFilter: "all",
    matchOnly: false,
    sortBy: "rarity_desc"
  };

  openModal(`${title}（上限 ${maxSockets} 枚）`, bodyEl => {
    bodyEl.innerHTML = `
      <h4 id="sock-installed-heading" style="margin:0 0 6px 0;"></h4>
      <div id="sock-installed-grid" class="card-grid" style="margin-bottom:14px;"></div>

      <h4 id="sock-free-heading" style="margin:0 0 6px 0;"></h4>

      <div class="card-filter-toolbar" style="margin-bottom:8px;">
        <input type="text" id="sock-search-kw" placeholder="🔍 カード名・効果・+値検索..." style="flex:1; min-width:140px;" />
        ${targetType === "character" ? `
          <select id="sock-filter-type">
            <option value="all">種別:全て</option>
            <option value="equip">装備専用</option>
            <option value="char_exclusive">キャラ専用</option>
          </select>
        ` : ""}
        <select id="sock-filter-rarity">
          <option value="all">レア度:全て</option>
          ${RARITIES.map(r => `<option value="${r}">${r}</option>`).join("")}
        </select>
        <select id="sock-filter-elem">
          <option value="all">属性:全て</option>
          <option value="fire">火</option>
          <option value="water">水</option>
          <option value="wind">風</option>
          <option value="light">光</option>
          <option value="dark">闇</option>
          <option value="none">無</option>
        </select>
        <select id="sock-filter-plus">
          <option value="all">▲プラス:全て</option>
          <option value="maxHp">HP</option>
          <option value="physAtk">物攻</option>
          <option value="specAtk">特攻</option>
          <option value="physDef">物防</option>
          <option value="specDef">特防</option>
          <option value="speed">速度</option>
        </select>
        <select id="sock-filter-minus">
          <option value="all">▼マイナス:全て</option>
          <option value="maxHp">HP</option>
          <option value="physAtk">物攻</option>
          <option value="specAtk">特攻</option>
          <option value="physDef">物防</option>
          <option value="specDef">特防</option>
          <option value="speed">速度</option>
        </select>
        <select id="sock-filter-mtype">
          <option value="all">▼種別:全て</option>
          <option value="percent">割合(%)</option>
          <option value="small_mult">小数負乗算</option>
          <option value="large_mult">1超負乗算</option>
          <option value="none">なし</option>
        </select>
        <select id="sock-filter-fusion">
          <option value="all">強化:全て</option>
          <option value="fused">+強化済</option>
          <option value="unfused">未強化(+0)</option>
        </select>
        <select id="sock-filter-sort">
          <option value="rarity_desc" selected>並替:レア度高→低</option>
          <option value="rarity_asc">並替:レア度低→高</option>
          <option value="fusion_desc">並替:+強化値順</option>
          <option value="count_desc">並替:枚数順</option>
          <option value="name_asc">並替:名前順</option>
        </select>
        ${targetType === "character" && allyMaster ? `
          <label style="display:inline-flex; align-items:center; gap:3px; font-size:0.74rem; color:#7dd3fc;">
            <input type="checkbox" id="sock-match-only" />装着可のみ
          </label>
        ` : ""}
        <button type="button" id="sock-filter-reset" class="btn btn-small btn-secondary">リセット</button>
      </div>

      <div id="sock-free-grid" class="card-grid" style="max-height:400px; overflow-y:auto;"></div>
    `;

    const instHeading = bodyEl.querySelector("#sock-installed-heading");
    const instGrid = bodyEl.querySelector("#sock-installed-grid");
    const freeHeading = bodyEl.querySelector("#sock-free-heading");
    const freeGrid = bodyEl.querySelector("#sock-free-grid");

    const renderFreeList = () => {
      const allEquipped = new Set(getAllEquippedCardUids());
      const rawCandidates = (saveData.ownedCards || []).filter(c => {
        if (allEquipped.has(c.uid)) return false;
        if (c.cardType === "equip") return true;
        if (targetType === "character" && c.cardType === "char_exclusive") return true;
        return false;
      });

      let stacks = filterCardStacks(groupCardsIntoStacks(rawCandidates), sockFilter);
      if (sockFilter.matchOnly && allyMaster) {
        stacks = stacks.filter(st =>
          st.representative.cardType !== "char_exclusive" || st.representative.element === allyMaster.element
        );
      }

      const totalHit = stacks.reduce((s, x) => s + x.items.length, 0);
      const baseLabel = targetType === "character" && allyMaster
        ? `装着可能カード（装備専用 ／ ${ELEMENT_NAMES[allyMaster.element]}属性のキャラ専用）`
        : "未装備の「装備専用カード」から装着";
      freeHeading.innerHTML = `${baseLabel} <span class="sub-text" style="font-weight:400; margin-left:6px;">（ヒット ${totalHit} 枚 ／ ${stacks.length} 種）</span>`;

      freeGrid.innerHTML = "";
      if (stacks.length === 0) {
        freeGrid.innerHTML = `<p class="sub-text" style="grid-column:1/-1; text-align:center; padding:16px 0;">条件に一致する未装備カードがありません。</p>`;
        return;
      }

      for (const st of stacks) {
        const c = st.items[0];
        const rc = st.representative;
        const mismatch = rc.cardType === "char_exclusive" && allyMaster && rc.element !== allyMaster.element;
        const w = document.createElement("div");
        const cEl = createCardElement(rc, { stackCount: st.items.length, statusLabel: mismatch ? "属性不一致" : "" });
        cEl.style.cursor = "pointer";
        cEl.title = "クリックで詳細表示";
        cEl.addEventListener("click", () => openCardDetailModal(rc, { stackCount: st.items.length, totalCount: st.items.length }));
        w.appendChild(cEl);

        const b = document.createElement("button");
        b.type = "button"; b.className = "btn btn-small btn-primary"; b.style.cssText = "width:100%; margin-top:4px;";
        b.textContent = mismatch ? `属性不一致(${ELEMENT_NAMES[rc.element]}専用)` : "装着する";
        b.disabled = targetArray.length >= maxSockets || mismatch;
        b.addEventListener("click", () => {
          if (targetArray.length >= maxSockets || mismatch) return;
          targetArray.push(c.uid);
          persistSaveData();
          if (onChanged) onChanged();
          renderInstalledAndFree();
        });
        w.appendChild(b);
        freeGrid.appendChild(w);
      }
    };

    const renderInstalledAndFree = () => {
      instHeading.textContent = `装着中のカード（${targetArray.length}/${maxSockets}）`;
      instGrid.innerHTML = "";
      if (targetArray.length === 0) {
        instGrid.innerHTML = `<p class="sub-text" style="grid-column:1/-1; margin:0;">まだカードが装着されていません。</p>`;
      } else {
        for (const uid of targetArray) {
          const c = saveData.ownedCards.find(item => item.uid === uid);
          if (!c) continue;
          const w = document.createElement("div");
          const cEl = createCardElement(c);
          cEl.style.cursor = "pointer";
          cEl.title = "クリックで詳細表示";
          cEl.addEventListener("click", () => openCardDetailModal(c));
          w.appendChild(cEl);

          const b = document.createElement("button");
          b.type = "button"; b.className = "btn btn-small btn-danger"; b.style.cssText = "width:100%; margin-top:4px;"; b.textContent = "外す";
          b.addEventListener("click", () => {
            targetArray.splice(targetArray.indexOf(uid), 1);
            persistSaveData();
            if (onChanged) onChanged();
            renderInstalledAndFree();
          });
          w.appendChild(b);
          instGrid.appendChild(w);
        }
      }
      renderFreeList();
    };

    const kwInput = bodyEl.querySelector("#sock-search-kw");
    kwInput?.addEventListener("input", e => {
      sockFilter.keyword = e.target.value;
      renderFreeList();
    });

    const bind = (id, key) => bodyEl.querySelector(id)?.addEventListener("change", e => {
      sockFilter[key] = e.target.value;
      renderFreeList();
    });
    bind("#sock-filter-type", "cardType");
    bind("#sock-filter-rarity", "rarity");
    bind("#sock-filter-elem", "element");
    bind("#sock-filter-plus", "plusStat");
    bind("#sock-filter-minus", "minusStat");
    bind("#sock-filter-mtype", "minusType");
    bind("#sock-filter-fusion", "fusionFilter");
    bind("#sock-filter-sort", "sortBy");
    bodyEl.querySelector("#sock-match-only")?.addEventListener("change", e => {
      sockFilter.matchOnly = e.target.checked;
      renderFreeList();
    });
    bodyEl.querySelector("#sock-filter-reset")?.addEventListener("click", () => {
      Object.assign(sockFilter, {
        keyword: "", cardType: "all", rarity: "all", element: "all",
        plusStat: "all", minusStat: "all", minusType: "all", fusionFilter: "all",
        matchOnly: false, sortBy: "rarity_desc"
      });
      if (kwInput) kwInput.value = "";
      ["#sock-filter-type", "#sock-filter-rarity", "#sock-filter-elem", "#sock-filter-plus",
        "#sock-filter-minus", "#sock-filter-mtype", "#sock-filter-fusion"].forEach(sel => {
        const el = bodyEl.querySelector(sel);
        if (el) el.value = "all";
      });
      const sortEl = bodyEl.querySelector("#sock-filter-sort");
      if (sortEl) sortEl.value = "rarity_desc";
      const matchEl = bodyEl.querySelector("#sock-match-only");
      if (matchEl) matchEl.checked = false;
      renderFreeList();
    });

    renderInstalledAndFree();
  });
}