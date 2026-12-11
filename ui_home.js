// ==========================================
// ui_home.js : 拠点画面（ステージ一覧・編成・ロール表示・仲間解放・倉庫）
// ==========================================

import {
  ELEMENT_LABELS,
  resolveCard,
  createCardElement
} from "./card.js";

import {
  ALLIES,
  getSkillMaster,
  getAllyMaster,
  createAllyState,
  changeCharacterSkill,
  formatStatsShort,
  getElementBadgeHtml,
  getRoleBadgeHtml,
  getRoleMaster
} from "./character.js";

import {
  resolveWeapon,
  canInsertCardToWeapon,
  canEquipCardToCharacter,
  insertCardToWeapon,
  removeCardFromWeapon,
  formatWeaponStats
} from "./weapon.js";

import { calculateAllyProfile } from "./battle.js";
import { STAGES } from "./stage.js";
import {
  MAX_HOME_PARTY_SIZE,
  appState,
  persistSaveData,
  showScreen,
  openModal,
  closeModal,
  getAllEquippedCardUids
} from "./state.js";

let homeCallbacks = {
  onStartNormalStage: () => {},
  onStartEndlessMode: () => {}
};

export function renderHomeScreen(callbacks) {
  if (callbacks) {
    homeCallbacks = { ...homeCallbacks, ...callbacks };
  }
  showScreen("screen-home", "拠点・出撃準備");
  renderStageList();
  renderPartyEditor("party-slots", false);
  renderAllyRoster();
  renderOwnedCardsWarehouse();
}

function renderStageList() {
  const { saveData } = appState;
  const container = document.getElementById("stage-list");
  container.innerHTML = "";

  STAGES.forEach((stage, index) => {
    const prevStage = index > 0 ? STAGES[index - 1] : null;
    const isUnlocked =
      index === 0 || Boolean(saveData.stageRecords[prevStage.id]?.cleared);
    const record = saveData.stageRecords[stage.id];

    const item = document.createElement("div");
    item.className = `stage-item ${isUnlocked ? "" : "stage-locked"}`;

    const rankHtml = record?.bestRank
      ? `<span class="stage-rank-badge">最高評価: ${record.bestRank}</span>`
      : "";

    item.innerHTML = `
      <div>
        <div>
          <strong>${stage.name}</strong>
          ${rankHtml}
        </div>
        <p class="sub-text" style="margin: 4px 0;">${stage.description}</p>
        <div class="sub-text" style="margin: 0;">
          全 ${stage.waves.length} ウェーブ ／ 持ち帰りカード枠: <strong>${stage.carryOverLimit}枚</strong> ／ 基本報酬: ${stage.baseGoldReward}G
        </div>
      </div>
      <div>
        <button class="btn ${isUnlocked ? "btn-primary" : ""}" ${isUnlocked ? "" : "disabled"}>
          ${isUnlocked ? "出撃する" : "未解放"}
        </button>
      </div>
    `;

    if (isUnlocked) {
      item
        .querySelector("button")
        .addEventListener("click", () => homeCallbacks.onStartNormalStage(stage));
    }
    container.appendChild(item);
  });

  const endlessBtn = document.getElementById("btn-start-endless");
  endlessBtn.textContent =
    saveData.endlessBestWave > 0
      ? `エンドレス出撃 (最高 ${saveData.endlessBestWave} WAVE)`
      : "エンドレス出撃";
}

export function renderPartyEditor(containerId, isDuringRun = false) {
  const { saveData, runState } = appState;
  const container = document.getElementById(containerId);
  container.innerHTML = "";

  const activePartyIds = isDuringRun ? runState.partyAllyIds : saveData.partyAllyIds;

  if (activePartyIds.length === 0) {
    container.innerHTML = `<p class="sub-text">パーティーメンバーがいません。右の「仲間解放・控え」から編成してください。</p>`;
    return;
  }

  for (const allyId of activePartyIds) {
    const allyState = saveData.allyStates[allyId];
    const allyMaster = getAllyMaster(allyId);
    if (!allyState || !allyMaster) continue;

    const roleMaster = getRoleMaster(allyMaster.role);
    const profile = calculateAllyProfile(
      allyState,
      saveData.ownedWeapons,
      saveData.ownedCards
    );
    const weaponInst =
      saveData.ownedWeapons.find(w => w.uid === allyState.equippedWeaponUid) || null;
    const weaponMaster = resolveWeapon(weaponInst);

    const signBadges = profile.typedSign.activeGroups
      .map(grp =>
        grp.isFlippedPositive
          ? `<span class="sign-badge sign-positive-flipped">★[${grp.label}負乗算] +${grp.multiplier}倍反転!</span>`
          : `<span class="sign-badge sign-negative">⚠[${grp.label}負乗算] ${grp.multiplier}倍(奇数)</span>`
      )
      .join(" ");

    const synergyTags = [];
    if (profile.synergy.weaponMatched) synergyTags.push("武器属性一致");
    if (profile.synergy.matchedCardCount > 0) {
      synergyTags.push(`カード一致×${profile.synergy.matchedCardCount}`);
    }
    if (profile.synergy.isTripleResonance) synergyTags.push("★三重共鳴");

    const card = document.createElement("div");
    card.className = "unit-card";
    card.innerHTML = `
      <div class="unit-header">
        <div>
          ${getElementBadgeHtml(allyMaster.element)}
          <span class="unit-name">${allyMaster.name}</span>
          ${getRoleBadgeHtml(allyMaster.role)}
        </div>
        ${!isDuringRun ? `<button class="btn btn-small btn-danger btn-remove-party">外す</button>` : ""}
      </div>

      <div class="sub-text" style="margin:0 0 6px 0; font-size:0.76rem;">
        ${roleMaster.description}
      </div>

      <div style="margin-bottom: 6px; display: flex; gap: 6px; flex-wrap: wrap;">
        ${signBadges}
        ${synergyTags.length > 0 ? `<span class="synergy-match">${synergyTags.join(" / ")} (火力×${profile.synergy.synergyMultiplier})</span>` : ""}
      </div>

      <div class="stat-grid">
        <div>HP: <strong>${profile.stats.hp}</strong></div>
        <div>物攻: <strong>${profile.stats.physAtk}</strong></div>
        <div>物防: <strong>${profile.stats.physDef}</strong></div>
        <div>特攻: <strong>${profile.stats.specAtk}</strong></div>
        <div>特防: <strong>${profile.stats.specDef}</strong></div>
        <div>速度: <strong>${profile.stats.speed}</strong></div>
      </div>

      <div class="slot-section">
        <strong>装備武器:</strong>
        <div class="slot-box btn-equip-weapon">
          <span>${weaponMaster ? `${weaponMaster.name} (${ELEMENT_LABELS[weaponMaster.element]})` : "未装備（クリックして選択）"}</span>
          <span class="sub-text" style="margin:0;">変更</span>
        </div>
        <div class="weapon-card-slots"></div>
      </div>

      <div class="slot-section">
        <strong>キャラ持ちカード (${allyState.equippedCardUids.length}/${allyMaster.cardSlots}枠):</strong>
        <div class="char-card-slots"></div>
      </div>

      <div class="slot-section">
        <strong>セット中の技（クリックで変更）:</strong>
        <div class="skill-btn-grid">
          ${[0, 1, 2, 3]
            .map(idx => {
              const sId = allyState.selectedSkills[idx];
              const sk = getSkillMaster(sId);
              return `<button class="skill-choice-btn btn-change-skill" data-slot="${idx}">
                ${idx + 1}. ${sk ? sk.name : "未設定"}
              </button>`;
            })
            .join("")}
        </div>
      </div>
    `;

    if (!isDuringRun) {
      card.querySelector(".btn-remove-party")?.addEventListener("click", () => {
        saveData.partyAllyIds = saveData.partyAllyIds.filter(id => id !== allyId);
        persistSaveData();
        renderPartyEditor(containerId, isDuringRun);
        renderAllyRoster();
      });
    }

    card.querySelector(".btn-equip-weapon").addEventListener("click", () => {
      openWeaponSelectModal(allyId, () => renderPartyEditor(containerId, isDuringRun));
    });

    const wSlotContainer = card.querySelector(".weapon-card-slots");
    if (weaponInst && weaponMaster) {
      for (let sIdx = 0; sIdx < weaponMaster.slots; sIdx++) {
        const cUid = weaponInst.insertedCardUids[sIdx];
        const cInst = saveData.ownedCards.find(c => c.uid === cUid);
        const cMaster = resolveCard(cInst);

        const slotDiv = document.createElement("div");
        slotDiv.className = "slot-box";
        slotDiv.style.marginLeft = "10px";
        slotDiv.innerHTML = cMaster
          ? `<span>[武器枠${sIdx + 1}] ${cMaster.name} (${ELEMENT_LABELS[cMaster.element]})</span><span style="color:#f43f5e;">外す</span>`
          : `<span class="sub-text" style="margin:0;">[武器枠${sIdx + 1}] 空き（武器専用/汎用カードを挿入）</span><span>＋</span>`;

        slotDiv.addEventListener("click", () => {
          if (cMaster) {
            removeCardFromWeapon(weaponInst, sIdx);
            persistSaveData();
            renderPartyEditor(containerId, isDuringRun);
            if (!isDuringRun) renderOwnedCardsWarehouse();
          } else {
            openCardSelectModal({
              title: `${weaponMaster.name} に挿入するカードを選択`,
              filterFn: cardM => canInsertCardToWeapon(cardM, weaponInst),
              onSelect: pickedInst => {
                insertCardToWeapon(weaponInst, pickedInst.uid, resolveCard(pickedInst));
                persistSaveData();
                renderPartyEditor(containerId, isDuringRun);
                if (!isDuringRun) renderOwnedCardsWarehouse();
              }
            });
          }
        });
        wSlotContainer.appendChild(slotDiv);
      }
    }

    const cSlotContainer = card.querySelector(".char-card-slots");
    for (let cIdx = 0; cIdx < allyMaster.cardSlots; cIdx++) {
      const cUid = allyState.equippedCardUids[cIdx];
      const cInst = saveData.ownedCards.find(c => c.uid === cUid);
      const cMaster = resolveCard(cInst);

      const slotDiv = document.createElement("div");
      slotDiv.className = "slot-box";
      slotDiv.innerHTML = cMaster
        ? `<span>[キャラ枠${cIdx + 1}] ${cMaster.name} (${ELEMENT_LABELS[cMaster.element]})</span><span style="color:#f43f5e;">外す</span>`
        : `<span class="sub-text" style="margin:0;">[キャラ枠${cIdx + 1}] 空き（キャラ専用/汎用カードを装備）</span><span>＋</span>`;

      slotDiv.addEventListener("click", () => {
        if (cMaster) {
          allyState.equippedCardUids.splice(cIdx, 1);
          persistSaveData();
          renderPartyEditor(containerId, isDuringRun);
          if (!isDuringRun) renderOwnedCardsWarehouse();
        } else {
          openCardSelectModal({
            title: `${allyMaster.name} に持たせるカードを選択`,
            filterFn: cardM => canEquipCardToCharacter(cardM, allyState, allyMaster),
            onSelect: pickedInst => {
              allyState.equippedCardUids.push(pickedInst.uid);
              persistSaveData();
              renderPartyEditor(containerId, isDuringRun);
              if (!isDuringRun) renderOwnedCardsWarehouse();
            }
          });
        }
      });
      cSlotContainer.appendChild(slotDiv);
    }

    card.querySelectorAll(".btn-change-skill").forEach(btn => {
      btn.addEventListener("click", () => {
        const slotIdx = Number(btn.dataset.slot);
        openSkillSelectModal(allyId, slotIdx, () =>
          renderPartyEditor(containerId, isDuringRun)
        );
      });
    });

    container.appendChild(card);
  }
}

function renderAllyRoster() {
  const { saveData } = appState;
  const container = document.getElementById("ally-roster-list");
  container.innerHTML = "";

  for (const ally of ALLIES) {
    const isUnlocked = saveData.unlockedAllyIds.includes(ally.id);
    const inParty = saveData.partyAllyIds.includes(ally.id);
    const roleMaster = getRoleMaster(ally.role);

    const row = document.createElement("div");
    row.className = "stage-item";
    row.innerHTML = `
      <div>
        <div>
          ${getElementBadgeHtml(ally.element)}
          <strong>${ally.name}</strong>
          ${getRoleBadgeHtml(ally.role)}
        </div>
        <div class="sub-text" style="margin: 3px 0 0 0; font-size:0.75rem;">
          ${roleMaster.description}
        </div>
        <div class="sub-text" style="margin: 3px 0 0 0;">
          ${formatStatsShort(ally.baseStats)} ／ カード枠:${ally.cardSlots}
        </div>
      </div>
      <div>
        ${
          !isUnlocked
            ? `<button class="btn btn-accent btn-unlock" ${saveData.gold < ally.unlockCost ? "disabled" : ""}>解放 (${ally.unlockCost}G)</button>`
            : inParty
            ? `<span class="badge">編成中</span>`
            : `<button class="btn btn-primary btn-join" ${saveData.partyAllyIds.length >= MAX_HOME_PARTY_SIZE ? "disabled" : ""}>編成へ</button>`
        }
      </div>
    `;

    row.querySelector(".btn-unlock")?.addEventListener("click", () => {
      if (saveData.gold < ally.unlockCost) return;
      saveData.gold -= ally.unlockCost;
      saveData.unlockedAllyIds.push(ally.id);
      saveData.allyStates[ally.id] = createAllyState(ally.id);
      persistSaveData();
      renderAllyRoster();
    });

    row.querySelector(".btn-join")?.addEventListener("click", () => {
      if (saveData.partyAllyIds.length >= MAX_HOME_PARTY_SIZE) return;
      saveData.partyAllyIds.push(ally.id);
      persistSaveData();
      renderPartyEditor("party-slots", false);
      renderAllyRoster();
    });

    container.appendChild(row);
  }
}

export function renderOwnedCardsWarehouse() {
  const { saveData } = appState;
  const container = document.getElementById("owned-cards-list");
  container.innerHTML = "";

  const catFilter = document.getElementById("filter-card-category").value;
  const elemFilter = document.getElementById("filter-card-element").value;
  const equippedUids = getAllEquippedCardUids();

  const filtered = saveData.ownedCards.filter(inst => {
    const m = resolveCard(inst);
    if (!m) return false;
    if (catFilter !== "all" && m.category !== catFilter) return false;
    if (elemFilter !== "all" && m.element !== elemFilter) return false;
    return true;
  });

  if (filtered.length === 0) {
    container.innerHTML = `<p class="sub-text">該当する所持カードがありません。</p>`;
    return;
  }

  for (const inst of filtered) {
    const isEquipped = equippedUids.includes(inst.uid);
    const el = createCardElement(inst, {
      extraBadge: isEquipped ? "装備中" : ""
    });
    container.appendChild(el);
  }
}

function openWeaponSelectModal(allyId, onDone) {
  const { saveData } = appState;
  const allyState = saveData.allyStates[allyId];
  const allyMaster = getAllyMaster(allyId);

  openModal(`${allyMaster.name} の装備武器を選択`, body => {
    const unequipBtn = document.createElement("button");
    unequipBtn.className = "btn btn-secondary";
    unequipBtn.style.marginBottom = "12px";
    unequipBtn.textContent = "武器を外す";
    unequipBtn.addEventListener("click", () => {
      allyState.equippedWeaponUid = null;
      persistSaveData();
      closeModal();
      onDone();
    });
    body.appendChild(unequipBtn);

    const otherEquippedWeapons = Object.entries(saveData.allyStates)
      .filter(([id]) => id !== allyId)
      .map(([, st]) => st.equippedWeaponUid)
      .filter(Boolean);

    for (const wInst of saveData.ownedWeapons) {
      const wMaster = resolveWeapon(wInst);
      if (!wMaster) continue;
      const inUseByOther = otherEquippedWeapons.includes(wInst.uid);
      const isCurrent = allyState.equippedWeaponUid === wInst.uid;

      const row = document.createElement("div");
      row.className = "shop-item-card";
      row.style.marginBottom = "8px";
      row.innerHTML = `
        <div>
          <div>${getElementBadgeHtml(wMaster.element)} <strong>${wMaster.name}</strong> (${wMaster.rarity})</div>
          <div class="sub-text" style="margin:2px 0 0 0;">${formatWeaponStats(wMaster)} ／ 挿入済カード: ${wInst.insertedCardUids.length}枚</div>
        </div>
        <button class="btn btn-primary btn-small" ${inUseByOther ? "disabled" : ""}>
          ${isCurrent ? "装備中" : inUseByOther ? "他キャラ装備中" : "装備する"}
        </button>
      `;
      row.querySelector("button").addEventListener("click", () => {
        allyState.equippedWeaponUid = wInst.uid;
        persistSaveData();
        closeModal();
        onDone();
      });
      body.appendChild(row);
    }
  });
}

function openCardSelectModal({ title, filterFn, onSelect }) {
  const { saveData } = appState;

  openModal(title, body => {
    const equippedUids = getAllEquippedCardUids();
    const candidates = saveData.ownedCards.filter(inst => {
      if (equippedUids.includes(inst.uid)) return false;
      const m = resolveCard(inst);
      return m && filterFn(m);
    });

    if (candidates.length === 0) {
      body.innerHTML = `<p class="sub-text">装着可能な空きカードがありません。</p>`;
      return;
    }

    const grid = document.createElement("div");
    grid.className = "card-grid";
    for (const inst of candidates) {
      const el = createCardElement(inst, {
        onClick: () => {
          onSelect(inst);
          closeModal();
        }
      });
      grid.appendChild(el);
    }
    body.appendChild(grid);
  });
}

function openSkillSelectModal(allyId, slotIndex, onDone) {
  const { saveData } = appState;
  const allyState = saveData.allyStates[allyId];
  const allyMaster = getAllyMaster(allyId);

  openModal(`${allyMaster.name} の技スロット ${slotIndex + 1} を変更`, body => {
    for (const sId of allyMaster.learnableSkills) {
      const sk = getSkillMaster(sId);
      if (!sk) continue;
      const isEquipped = allyState.selectedSkills.includes(sId);

      const row = document.createElement("div");
      row.className = "shop-item-card";
      row.style.marginBottom = "8px";
      row.innerHTML = `
        <div>
          <div>${getElementBadgeHtml(sk.element)} <strong>${sk.name}</strong></div>
          <div class="sub-text" style="margin:2px 0 0 0;">${sk.description}</div>
        </div>
        <button class="btn btn-primary btn-small">
          ${isEquipped ? "入れ替え" : "セット"}
        </button>
      `;
      row.querySelector("button").addEventListener("click", () => {
        changeCharacterSkill(allyState, slotIndex, sId);
        persistSaveData();
        closeModal();
        onDone();
      });
      body.appendChild(row);
    }
  });
}
