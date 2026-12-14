// ==========================================
// js/ui/components.js : 共通カード生成（効果別5色カラー・9段階レアリティ）・モーダル・装備編集
// ==========================================

import {
  appState,
  EQUIP_SLOT_KEYS,
  EQUIP_SLOT_LABELS,
  persistSaveData,
  getAllEquippedCardUids,
  getAllyEquippedItem,
  getMaxSocketsPerEquipment
} from "../core/state.js";

import {
  ELEMENT_NAMES,
  ELEMENT_ICONS,
  CARD_TYPE_LABELS,
  ROLES,
  SKILLS,
  findCharacterMaster,
  resolveCard,
  resolveEquipment,
  formatWeaponStats
} from "../core/masters.js";

// テストプレイ用チートUIを自動ロード
import "./debug_cheat.js";

function ensureCommonCardStyles() {
  if (document.getElementById("tcg-card-uniform-height-style")) return;
  const style = document.createElement("style");
  style.id = "tcg-card-uniform-height-style";
  style.textContent = `
    .tcg-card {
      min-height: 228px !important;
      height: 228px !important;
      display: flex !important;
      flex-direction: column !important;
      justify-content: space-between !important;
      box-sizing: border-box !important;
      overflow: hidden !important;
    }
    .tcg-card .tcg-card-effects {
      flex: 1 1 auto;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 4px;
    }
    .card-type-pill {
      display: inline-block;
      font-size: 0.66rem;
      font-weight: 800;
      padding: 2px 6px;
      border-radius: 4px;
      margin-bottom: 3px;
    }
    .card-type-pill.type-equip {
      background: rgba(16, 185, 129, 0.22);
      color: #6ee7b7;
      border: 1px solid rgba(16, 185, 129, 0.55);
    }
    .card-type-pill.type-battle {
      background: rgba(245, 158, 11, 0.22);
      color: #fcd34d;
      border: 1px solid rgba(245, 158, 11, 0.55);
    }
    /* 効果別5色文字カラー定義 */
    .fx-color-plus-normal { color: #4ade80 !important; font-weight: 700; }
    .fx-color-plus-neg    { color: #93b84c !important; font-weight: 700; }
    .fx-color-minus-pct   { color: #f9a8d4 !important; font-weight: 700; }
    .fx-color-minus-small { color: #e83e8c !important; font-weight: 700; }
    .fx-color-minus-large { color: #c85a32 !important; font-weight: 700; }

    /* 追加5レアリティバッジ＆枠装飾 */
    .card-rarity-badge.rarity-LR  { background: linear-gradient(135deg, #f59e0b, #ef4444); color: #fff; }
    .card-rarity-badge.rarity-MR  { background: linear-gradient(135deg, #ec4899, #8b5cf6); color: #fff; }
    .card-rarity-badge.rarity-XR  { background: linear-gradient(135deg, #06b6d4, #3b82f6); color: #fff; }
    .card-rarity-badge.rarity-GR  { background: linear-gradient(135deg, #fde047, #f97316); color: #111827; font-weight: 900; }
    .card-rarity-badge.rarity-GOD { background: linear-gradient(135deg, #ff4d4d, #facc15, #34d399, #60a5fa, #c084fc); color: #0f172a; font-weight: 900; }

    .tcg-card.rarity-LR  { border-color: #f97316 !important; box-shadow: 0 0 10px rgba(249, 115, 22, 0.35); }
    .tcg-card.rarity-MR  { border-color: #d946ef !important; box-shadow: 0 0 12px rgba(217, 70, 239, 0.4); }
    .tcg-card.rarity-XR  { border-color: #38bdf8 !important; box-shadow: 0 0 14px rgba(56, 189, 248, 0.45); }
    .tcg-card.rarity-GR  { border-color: #fde047 !important; box-shadow: 0 0 16px rgba(253, 224, 71, 0.55); }
    .tcg-card.rarity-GOD { border-color: #f472b6 !important; box-shadow: 0 0 18px rgba(244, 114, 182, 0.65); }
  `;
  document.head.appendChild(style);
}

export function syncGlobalHeaderStats() {
  const { saveData } = appState;
  if (!saveData) return;

  const goldEl = document.getElementById("player-gold");
  const cardsCountEl = document.getElementById("total-cards-count");

  if (goldEl) goldEl.textContent = String(Number(saveData.gold || 0));
  if (cardsCountEl) cardsCountEl.textContent = String((saveData.ownedCards || []).length);
}

export function getElementBadgeHtml(element) {
  const elem = element || "none";
  const icon = ELEMENT_ICONS[elem] || "⚪";
  const name = ELEMENT_NAMES[elem] || "無";
  return `<span class="elem-badge elem-${elem}">${icon}${name}</span>`;
}

export function getRoleBadgeHtml(roleId) {
  const role = ROLES[roleId] || ROLES.attack;
  return `<span class="role-badge role-${role.id}">${role.name}</span>`;
}

export function createCardElement(cardInst, options = {}) {
  ensureCommonCardStyles();
  const rc = resolveCard(cardInst);
  const el = document.createElement("div");
  if (!rc) return el;

  const rarity = rc.rarity || "N";
  const isEquipCard = rc.cardType === "equip";
  el.className = `tcg-card rarity-${rarity} elem-border-${rc.element || "none"}`;
  el.dataset.cardUid = rc.uid;

  const plusVals = Object.values(rc.plus || {}).filter(v => typeof v === "number");
  const hasPlusNeg = plusVals.some(v => v < 0);
  const hasPlusLargeNeg = plusVals.some(v => v <= -1);

  // プラス効果枠の文字色（マイナス乗算は赤がかった緑、それ以外は緑色）
  const plusColorClass = hasPlusNeg ? "fx-color-plus-neg" : "fx-color-plus-normal";

  let plusTagHtml = "";
  if (hasPlusLargeNeg) {
    plusTagHtml = `<div class="${plusColorClass}" style="font-size:0.63rem; margin-top:2px;">★プラス枠1超負乗算</div>`;
  } else if (hasPlusNeg) {
    plusTagHtml = `<div class="${plusColorClass}" style="font-size:0.63rem; margin-top:2px;">※プラス枠小数負乗算</div>`;
  }

  // マイナス効果枠の文字色・タグ判定（割合弱体化:薄ピンク / 小数負乗算:鮮やかな赤紫色 / 1超負乗算:赤褐色）
  let minusColorClass = "fx-color-minus-pct";
  let minusBadgeType = `<span class="minus-type-tag tag-percent ${minusColorClass}">割合弱体化</span>`;

  if (rc.minus?.type === "mult") {
    if (rc.minus.value <= -1) {
      minusColorClass = "fx-color-minus-large";
      minusBadgeType = `<span class="minus-type-tag tag-mult ${minusColorClass}">1超マイナス枠負乗算</span>`;
    } else {
      minusColorClass = "fx-color-minus-small";
      minusBadgeType = `<span class="minus-type-tag tag-mult ${minusColorClass}">小数負の乗算</span>`;
    }
  }

  const typeBadgeHtml = isEquipCard
    ? `<span class="card-type-pill type-equip">🛡️ ${CARD_TYPE_LABELS.equip}</span>`
    : `<span class="card-type-pill type-battle">⚔️ ${CARD_TYPE_LABELS.battle}</span>`;

  const stackBadge =
    options.stackCount && options.stackCount > 1
      ? `<span class="card-stack-badge">×${options.stackCount}</span>`
      : "";

  const statusBadge = options.statusLabel
    ? `<div class="card-status-ribbon">${options.statusLabel}</div>`
    : "";

  el.innerHTML = `
    ${statusBadge}
    <div>
      <div class="tcg-card-top">
        <span class="card-rarity-badge rarity-${rarity}">${rarity}</span>
        ${getElementBadgeHtml(rc.element)}${stackBadge}
      </div>
      <div style="margin-top:3px;">${typeBadgeHtml}</div>
      <div class="tcg-card-name">${rc.name}</div>
    </div>
    <div class="tcg-card-effects">
      <div class="effect-plus ${plusColorClass}">
        <div class="${plusColorClass}">▲ ${rc.plusText}</div>${plusTagHtml}
      </div>
      <div class="effect-minus ${minusColorClass}">
        <div class="${minusColorClass}">▼ ${rc.minusText}</div>${minusBadgeType}
      </div>
    </div>
  `;

  return el;
}

export function groupCardsIntoStacks(cards = []) {
  const map = new Map();
  for (const c of cards) {
    const rc = resolveCard(c);
    if (!rc) continue;
    const key = `${rc.cardType}|${rc.name}|${rc.rarity}|${rc.element}|${rc.plusText}|${rc.minusText}`;
    if (!map.has(key)) {
      map.set(key, { key, representative: rc, items: [] });
    }
    map.get(key).items.push(c);
  }
  return Array.from(map.values());
}

export function paginateItems(items = [], page = 1, pageSize = 12) {
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const start = (currentPage - 1) * pageSize;
  return {
    slice: items.slice(start, start + pageSize),
    currentPage,
    totalPages,
    totalItems
  };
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
    if (plusStat !== "all" && plusStat !== "ALL") {
      if (!rc.plus || rc.plus[plusStat] === undefined) return false;
    }
    if (minusStat !== "all" && minusStat !== "ALL") {
      if (minusStat === "percent_stat" || minusStat === "percent_hp" || minusStat === "percent") {
        if (rc.minus?.type !== "percent") return false;
      } else if (minusStat === "mult") {
        if (rc.minus?.type !== "mult") return false;
      } else if (minusStat.startsWith("mul_")) {
        const targetStat = minusStat.replace(/^mul_/, "");
        if (rc.minus?.type !== "mult") return false;
        if (targetStat !== "finalDamage" && rc.minus?.stat !== targetStat) return false;
      } else {
        if (rc.minus?.stat !== minusStat) return false;
      }
    }
    if (kw) {
      const typeLabel = CARD_TYPE_LABELS[rc.cardType] || "";
      const hay = `${rc.name} ${typeLabel}${rc.plusText} ${rc.minusText}${rc.rarity}`.toLowerCase();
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

  if (typeof renderBodyFn === "function") {
    renderBodyFn(bodyEl, close);
  }
}

export function renderPartyGearEditor(container, partyAllies = [], onChanged = null, options = {}) {
  const { saveData } = appState;
  if (!container || !saveData) return;

  const maxSockets = getMaxSocketsPerEquipment();

  if (partyAllies.length === 0) {
    container.innerHTML = `<p class="sub-text">出撃パーティーが選択されていません。右の「仲間解放・控え」から編成してください。</p>`;
    return;
  }

  container.innerHTML = partyAllies
    .map((char, idx) => {
      const allyId = char.id || char.allyId;
      const master = findCharacterMaster(allyId) || char;
      const loadout = saveData.allyLoadouts?.[allyId] || {};
      const charCards = loadout.charCardUids || [];
      const selectedSkills = loadout.selectedSkills || master.defaultSkills || [];

      const slotsHtml = EQUIP_SLOT_KEYS.map(slotKey => {
        const eqInst = getAllyEquippedItem(allyId, slotKey);
        const resEq = resolveEquipment(eqInst);
        const socketCount = resEq ? (resEq.socketedCardUids || []).length : 0;

        return `
          <div class="equip-slot-card">
            <div class="equip-slot-header">
              <span class="equip-slot-label">${EQUIP_SLOT_LABELS[slotKey]}</span>
              <button type="button" class="btn btn-small btn-secondary btn-pick-equip"
                data-ally-id="${allyId}" data-slot="${slotKey}">
                装備変更
              </button>
            </div>
            <div class="equip-slot-name">
              ${resEq ? `${getElementBadgeHtml(resEq.element)} ${resEq.name}` : `<span class="sub-text">未装備</span>`}
            </div>
            ${
              resEq
                ? `<div class="equip-slot-sub">${formatWeaponStats(resEq)}</div>
                   <div class="equip-slot-footer">
                     <span>装備専用枠: ${socketCount}/${maxSockets}</span>
                     <button type="button" class="btn btn-small btn-primary btn-edit-eq-sockets" data-eq-uid="${resEq.uid}">
                       枠編集
                     </button>
                   </div>`
                : ""
            }
          </div>
        `;
      }).join("");

      const skillsHtml = selectedSkills
        .map(skId => {
          const sk = SKILLS[skId];
          return sk ? `<span class="skill-chip">${getElementBadgeHtml(sk.element)}${sk.name}</span>` : "";
        })
        .join("");

      return `
        <div class="party-member-card">
          <div class="party-member-header">
            <div>
              <span class="slot-index-badge">SLOT ${idx + 1}</span>${getElementBadgeHtml(master.element)}
              <strong>${master.name}</strong>${getRoleBadgeHtml(master.role)}
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button type="button" class="btn btn-small btn-secondary btn-edit-char-cards" data-ally-id="${allyId}">
                キャラ専用枠 (${charCards.length}/${maxSockets})
              </button>
              <button type="button" class="btn btn-small btn-secondary btn-edit-skills" data-ally-id="${allyId}">
                技変更 (4枠)
              </button>
              ${
                options.allowRemoveFromParty
                  ? `<button type="button" class="btn btn-small btn-danger btn-remove-party" data-ally-id="${allyId}">外す</button>`
                  : ""
              }
            </div>
          </div>
          <div class="party-base-stats">
            HP:${master.baseStats.maxHp} ／ 物攻:${master.baseStats.physAtk} ／ 特攻:${master.baseStats.specAtk} ／ 物防:${master.baseStats.physDef} ／ 特防:${master.baseStats.specDef} ／ 速度:${master.baseStats.speed}
          </div>
          <div class="equip-slots-grid">${slotsHtml}</div>
          <div class="party-skills-row">
            <span class="sub-text" style="margin:0;">セット中の技:</span>
            ${skillsHtml}
          </div>
        </div>
      `;
    })
    .join("");

  container.querySelectorAll(".btn-pick-equip").forEach(btn => {
    btn.addEventListener("click", () => {
      openEquipmentPickerModal(btn.dataset.allyId, btn.dataset.slot, onChanged);
    });
  });

  container.querySelectorAll(".btn-edit-eq-sockets").forEach(btn => {
    btn.addEventListener("click", () => {
      openCardSocketModal({
        title: "装備カードスロット編集（装備専用カードのみ）",
        targetType: "equipment",
        targetId: btn.dataset.eqUid,
        onChanged
      });
    });
  });

  container.querySelectorAll(".btn-edit-char-cards").forEach(btn => {
    btn.addEventListener("click", () => {
      openCardSocketModal({
        title: "キャラクター専用カード枠編集（装備専用カードのみ）",
        targetType: "character",
        targetId: btn.dataset.allyId,
        onChanged
      });
    });
  });

  container.querySelectorAll(".btn-edit-skills").forEach(btn => {
    btn.addEventListener("click", () => {
      openSkillPickerModal(btn.dataset.allyId, onChanged);
    });
  });

  container.querySelectorAll(".btn-remove-party").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.allyId;
      saveData.partyAllyIds = (saveData.partyAllyIds || []).filter(pid => pid !== id);
      persistSaveData();
      if (onChanged) onChanged();
    });
  });
}

export function openEquipmentPickerModal(allyId, slotKey, onChanged) {
  const { saveData } = appState;
  const currentUid = saveData.allyLoadouts?.[allyId]?.[slotKey] || null;

  const equippedByOthers = new Set();
  for (const [otherId, ld] of Object.entries(saveData.allyLoadouts || {})) {
    if (otherId !== allyId && ld?.[slotKey]) equippedByOthers.add(ld[slotKey]);
  }

  const candidates = (saveData.ownedEquipments || []).filter(
    eq => eq.slot === slotKey && !equippedByOthers.has(eq.uid)
  );

  openModal(`${EQUIP_SLOT_LABELS[slotKey]} の装備選択`, (bodyEl, close) => {
    const unequipBtn = document.createElement("button");
    unequipBtn.type = "button";
    unequipBtn.className = "btn btn-small btn-danger";
    unequipBtn.style.marginBottom = "10px";
    unequipBtn.textContent = "装備を外す";
    unequipBtn.addEventListener("click", () => {
      saveData.allyLoadouts[allyId][slotKey] = null;
      persistSaveData();
      close();
      if (onChanged) onChanged();
    });
    bodyEl.appendChild(unequipBtn);

    if (candidates.length === 0) {
      const p = document.createElement("p");
      p.className = "sub-text";
      p.textContent = "装備可能なアイテムがありません。";
      bodyEl.appendChild(p);
      return;
    }

    for (const eq of candidates) {
      const resEq = resolveEquipment(eq);
      const isCurrent = eq.uid === currentUid;
      const row = document.createElement("div");
      row.className = "modal-list-row";
      row.innerHTML = `
        <div>
          ${getElementBadgeHtml(resEq.element)} <strong>${resEq.name}</strong>
          <div class="sub-text" style="margin:2px 0 0 0;">${formatWeaponStats(resEq)}</div>
        </div>
        <button type="button" class="btn btn-small ${isCurrent ? "btn-secondary" : "btn-primary"}">
          ${isCurrent ? "装備中" : "装備する"}
        </button>
      `;
      row.querySelector("button")?.addEventListener("click", () => {
        saveData.allyLoadouts[allyId][slotKey] = eq.uid;
        persistSaveData();
        close();
        if (onChanged) onChanged();
      });
      bodyEl.appendChild(row);
    }
  });
}

export function openCardSocketModal({ title, targetType, targetId, onChanged }) {
  const { saveData } = appState;
  const maxSockets = getMaxSocketsPerEquipment();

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
    const instTitle = document.createElement("h4");
    instTitle.textContent = `装着中の装備専用カード（${targetArray.length} /${maxSockets}）`;
    bodyEl.appendChild(instTitle);

    const instGrid = document.createElement("div");
    instGrid.className = "card-grid";
    instGrid.style.marginBottom = "14px";

    if (targetArray.length === 0) {
      instGrid.innerHTML = `<p class="sub-text">装着中のカードはありません。</p>`;
    } else {
      for (const cUid of targetArray) {
        const cInst = saveData.ownedCards.find(c => c.uid === cUid);
        if (!cInst) continue;
        const wrap = document.createElement("div");
        wrap.appendChild(createCardElement(cInst));
        const rmBtn = document.createElement("button");
        rmBtn.type = "button";
        rmBtn.className = "btn btn-small btn-danger";
        rmBtn.style.cssText = "width:100%; margin-top:4px;";
        rmBtn.textContent = "スロットから外す";
        rmBtn.addEventListener("click", () => {
          const idx = targetArray.indexOf(cUid);
          if (idx !== -1) targetArray.splice(idx, 1);
          persistSaveData();
          if (onChanged) onChanged();
          openCardSocketModal({ title, targetType, targetId, onChanged });
        });
        wrap.appendChild(rmBtn);
        instGrid.appendChild(wrap);
      }
    }
    bodyEl.appendChild(instGrid);

    const freeTitle = document.createElement("h4");
    freeTitle.textContent = "未装備の「装備専用カード」から装着する";
    bodyEl.appendChild(freeTitle);

    const freeGrid = document.createElement("div");
    freeGrid.className = "card-grid";
    const freeEquipCards = (saveData.ownedCards || []).filter(
      c => !allEquipped.has(c.uid) && c.cardType === "equip"
    );

    if (freeEquipCards.length === 0) {
      freeGrid.innerHTML = `<p class="sub-text">装着できる未装備の「装備専用カード」がありません。</p>`;
    } else {
      for (const cInst of freeEquipCards) {
        const wrap = document.createElement("div");
        wrap.appendChild(createCardElement(cInst));
        const addBtn = document.createElement("button");
        addBtn.type = "button";
        addBtn.className = "btn btn-small btn-primary";
        addBtn.style.cssText = "width:100%; margin-top:4px;";
        addBtn.textContent = "装着する";
        addBtn.disabled = targetArray.length >= maxSockets;
        addBtn.addEventListener("click", () => {
          if (targetArray.length >= maxSockets) return;
          targetArray.push(cInst.uid);
          persistSaveData();
          if (onChanged) onChanged();
          openCardSocketModal({ title, targetType, targetId, onChanged });
        });
        wrap.appendChild(addBtn);
        freeGrid.appendChild(wrap);
      }
    }
    bodyEl.appendChild(freeGrid);
  });
}

export function openSkillPickerModal(allyId, onChanged) {
  const { saveData } = appState;
  const master = findCharacterMaster(allyId);
  const loadout = saveData.allyLoadouts?.[allyId];
  if (!master || !loadout) return;

  if (!Array.isArray(loadout.selectedSkills)) {
    loadout.selectedSkills = [...master.defaultSkills];
  }

  openModal(`${master.name} の技編成（最大4つまで選択）`, bodyEl => {
    const info = document.createElement("p");
    info.className = "sub-text";
    info.textContent = `選択中: ${loadout.selectedSkills.length} / 4 個`;
    bodyEl.appendChild(info);

    for (const skId of master.learnableSkills || master.defaultSkills) {
      const sk = SKILLS[skId];
      if (!sk) continue;
      const isSelected = loadout.selectedSkills.includes(skId);

      const row = document.createElement("div");
      row.className = "modal-list-row";
      row.innerHTML = `
        <div>
          ${getElementBadgeHtml(sk.element)} <strong>${sk.name}</strong>
          <div class="sub-text" style="margin:2px 0 0 0;">${sk.description}</div>
        </div>
        <button type="button" class="btn btn-small ${isSelected ? "btn-primary" : "btn-secondary"}">
          ${isSelected ? "セット中 ✓" : "セットする"}
        </button>
      `;

      row.querySelector("button")?.addEventListener("click", () => {
        if (isSelected) {
          if (loadout.selectedSkills.length <= 1) {
            alert("最低1つの技をセットしておく必要があります。");
            return;
          }
          loadout.selectedSkills = loadout.selectedSkills.filter(id => id !== skId);
        } else {
          if (loadout.selectedSkills.length >= 4) {
            alert("技は最大4つまでセットできます。先にどれかを外してください。");
            return;
          }
          loadout.selectedSkills.push(skId);
        }
        persistSaveData();
        if (onChanged) onChanged();
        openSkillPickerModal(allyId, onChanged);
      });

      bodyEl.appendChild(row);
    }
  });
}
