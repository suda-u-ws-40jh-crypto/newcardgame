// ==========================================
// js/ui/battle_modals.js : WAVEクリア5種パック選択（装備ドロップ表示・排出率・詳細確認）＆エンドレス持ち帰り選択
// ==========================================

import {
  appState, persistSaveData, getCurrentPackDrawCount,
  ENDLESS_CARRYOVER_CARD_LIMIT, EQUIP_SLOT_LABELS
} from "../core/state.js";

import { formatWeaponStats } from "../core/masters.js";
import { CARD_PACKS, openCardPack } from "../core/card_packs.js";
import { finalizeEndlessCarryoverCards } from "../battle/battle_engine.js";
import {
  createCardElement, createRarityRatesHtml, openModal,
  getElementBadgeHtml, openCardDetailModal
} from "./components.js";

function createDroppedEquipmentsHtml(droppedList = [], compact = false) {
  if (!Array.isArray(droppedList) || droppedList.length === 0) {
    if (compact) return "";
    return `
      <div class="sub-text" style="margin:0 0 10px 0; padding:6px 10px; border-radius:6px; background:rgba(15,23,42,0.55); border:1px dashed rgba(148,163,184,0.3);">
        🎁 装備ドロップ：今回はドロップなし
      </div>
    `;
  }

  return `
    <div style="margin:0 0 12px 0; padding:${compact ? "8px 10px" : "10px 12px"}; border-radius:8px; background:rgba(14,116,144,0.22); border:1px solid rgba(56,189,248,0.65);">
      <div style="font-weight:800; color:#7dd3fc; font-size:${compact ? "0.82rem" : "0.9rem"}; margin-bottom:6px;">
        🎁 装備ドロップ獲得！（${droppedList.length}個・所持装備へ自動追加済み）
      </div>
      <div style="display:flex; flex-direction:column; gap:5px;">
        ${droppedList.map(eq => {
          const rarity = eq.rarity || "N";
          const slotLabel = EQUIP_SLOT_LABELS?.[eq.slot] || eq.slot || "装備";
          return `
            <div style="display:flex; flex-wrap:wrap; align-items:center; gap:6px; padding:5px 8px; border-radius:6px; background:rgba(15,23,42,0.85); border:1px solid rgba(148,163,184,0.28);">
              <span class="card-rarity-badge rarity-${rarity}">${rarity}</span>
              ${getElementBadgeHtml(eq.element)}
              <span class="socket-pill">${slotLabel}</span>
              <strong style="color:#f8fafc; font-size:0.84rem;">${eq.name}</strong>
              <span class="sub-text" style="margin:0; font-size:0.74rem; color:#fde047;">${formatWeaponStats(eq)}</span>
            </div>
          `;
        }).join("")}
      </div>
    </div>
  `;
}

export function openWavePackSelectionModal({ isFinalWave = false, onProceed }) {
  const { saveData, runState } = appState;
  const bs = runState?.battleState;
  if (!saveData || !runState || !bs) return;

  const drawCount = getCurrentPackDrawCount() + Number(runState.cardBonusDraw || 0);
  const luckLevel = Number(saveData.upgrades?.luckLevel || 0) + Number(runState.luckBonus || 0);
  const waveTitle = `WAVE ${bs.majorWave}-${bs.minorWave}`;
  const droppedEquipments = Array.isArray(runState.lastWaveDroppedEquipments)
    ? runState.lastWaveDroppedEquipments
    : [];
  const floorBonusHtml = runState.goldFloorScaling
    ? `<span class="socket-pill" style="background:rgba(202,138,4,0.28); color:#fde047; border-color:#ca8a04;">💰 上層ゴールドボーナス ×${(1 + (bs.majorWave - 1) * 0.35).toFixed(2)}</span>`
    : "";

  let showRates = false;

  openModal(`🎉 ${waveTitle} クリア！引くカードパックを1つ選択`, (bodyEl, close) => {
    let opened = false;

    const renderPackChoices = () => {
      bodyEl.innerHTML = `
        ${createDroppedEquipmentsHtml(droppedEquipments, false)}
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
          <div style="display:flex; flex-direction:column; gap:4px;">
            <p class="sub-text" style="margin:0;">
              ${isFinalWave ? "ステージクリア報酬！" : "次のWAVEへ進む前に、"}開封するパックを1つ選んでください（<strong>${drawCount}枚排出</strong>）。
            </p>
            ${floorBonusHtml ? `<div>${floorBonusHtml}</div>` : ""}
          </div>
          <button type="button" id="btn-toggle-pack-rates" class="btn btn-small btn-secondary">
            ${showRates ? "排出率を閉じる" : "📊 現在の排出率を見る"}
          </button>
        </div>
        ${showRates ? `<div style="margin-bottom:12px;">${createRarityRatesHtml(luckLevel)}</div>` : ""}
        <div class="shop-packs-grid">
          ${CARD_PACKS.map(p => `
            <button type="button" class="btn-pick-wave-pack" data-pack-id="${p.id}"
              style="text-align:left; padding:12px; border-radius:10px; border:2px solid ${p.color}; background:rgba(15,23,42,0.92); color:#f8fafc; cursor:pointer;">
              <div style="font-size:1.05rem; font-weight:800; color:${p.color};">${p.icon}${p.name}</div>
              <div style="font-size:0.78rem; color:#cbd5e1; margin-top:4px;">${p.description}</div>
              <div style="font-size:0.75rem; color:#fde047; margin-top:6px; font-weight:700;">▶ このパックを開く (${drawCount}枚)</div>
            </button>
          `).join("")}
        </div>
      `;

      bodyEl.querySelector("#btn-toggle-pack-rates")?.addEventListener("click", () => {
        showRates = !showRates;
        renderPackChoices();
      });

      bodyEl.querySelectorAll(".btn-pick-wave-pack").forEach(btn => {
        btn.addEventListener("click", () => {
          if (opened) return;
          opened = true;
          const packId = btn.dataset.packId;
          const packInfo = CARD_PACKS.find(p => p.id === packId);
          const drawn = openCardPack(packId, drawCount, { luckLevel });

          for (const c of drawn) {
            saveData.ownedCards.push(c);
            if (!Array.isArray(runState.runObtainedCards)) runState.runObtainedCards = [];
            runState.runObtainedCards.push(c);
            // エンドレス中も新しく引いた消費系カードをそのまま手札で使用可能にする
            if (runState.isEndless && Array.isArray(runState.endlessDeckCardUids)) {
              runState.endlessDeckCardUids.push(c.uid);
            }
          }
          persistSaveData();

          bodyEl.innerHTML = `
            ${createDroppedEquipmentsHtml(droppedEquipments, true)}
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:8px;">
              <h4 style="margin:0; color:${packInfo?.color || "#fff"};">${packInfo?.icon || "🎁"} ${packInfo?.name || "パック"} 開封結果！（${drawn.length}枚）</h4>
              <span class="sub-text" style="margin:0; font-size:0.74rem;">カードクリックで詳細表示</span>
            </div>
            <div id="wave-pack-drawn-grid" class="card-grid" style="max-height:400px; overflow-y:auto; margin-bottom:14px;"></div>
            <div style="text-align:right;">
              <button type="button" id="btn-wave-pack-continue" class="btn btn-primary">
                ${isFinalWave ? "✨ 報酬を受け取ってリザルトへ" : "▶ 次のWAVEへ進む（死亡キャラ復活）"}
              </button>
            </div>
          `;
          const grid = bodyEl.querySelector("#wave-pack-drawn-grid");
          for (const c of drawn) {
            const cardEl = createCardElement(c, { statusLabel: "GET!" });
            cardEl.style.cursor = "pointer";
            cardEl.title = "クリックで詳細（物理/特殊・単体/全体など）を表示";
            cardEl.addEventListener("click", () => openCardDetailModal(c));
            grid.appendChild(cardEl);
          }

          bodyEl.querySelector("#btn-wave-pack-continue")?.addEventListener("click", () => {
            close();
            if (typeof onProceed === "function") onProceed();
          });
        });
      });
    };

    renderPackChoices();
  });
}

export function openEndlessCarryoverModal(titleLabel, onDone) {
  const { saveData, runState } = appState;
  const ownedSet = new Set((saveData?.ownedCards || []).map(c => c.uid));
  // 戦闘で消費されず手元に残っている獲得カードのみ表示
  const obtained = (Array.isArray(runState?.runObtainedCards) ? runState.runObtainedCards : [])
    .filter(c => ownedSet.has(c.uid));
  const droppedEquipCount = Array.isArray(runState?.runObtainedEquipments)
    ? runState.runObtainedEquipments.length
    : 0;

  if (obtained.length === 0) {
    if (typeof onDone === "function") onDone();
    return;
  }

  const selectedUids = new Set();

  openModal(`${titleLabel}（持ち帰り上限 ${ENDLESS_CARRYOVER_CARD_LIMIT} 枚）`, (bodyEl, close) => {
    const renderPicker = () => {
      bodyEl.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px; padding:10px; background:rgba(15,23,42,0.8); border-radius:8px; border:1px solid #38bdf8;">
          <div>
            <strong>持ち帰り選択中: <span style="color:#fde047; font-size:1.2rem;">${selectedUids.size}</span> / ${ENDLESS_CARRYOVER_CARD_LIMIT} 枚</strong>
            ${droppedEquipCount > 0 ? `<div class="sub-text" style="margin:2px 0 0 0; color:#7dd3fc;">※ ドロップ装備（${droppedEquipCount}個）は上限外でそのまま保持されます。</div>` : ""}
          </div>
          <div style="display:flex; gap:8px;">
            <button type="button" id="btn-co-clear" class="btn btn-small btn-secondary">クリア</button>
            <button type="button" id="btn-co-confirm" class="btn btn-primary">✓ この選択で終了する</button>
          </div>
        </div>
        <div id="co-card-grid" class="card-grid" style="max-height:420px; overflow-y:auto;"></div>
      `;

      const grid = bodyEl.querySelector("#co-card-grid");
      for (const c of obtained) {
        const picked = selectedUids.has(c.uid);
        const wrap = document.createElement("div");

        const cardEl = createCardElement(c, { statusLabel: picked ? "持ち帰り選択 ✓" : "" });
        cardEl.style.cursor = "pointer";
        if (picked) cardEl.style.outline = "3px solid #facc15";
        cardEl.addEventListener("click", () => {
          if (selectedUids.has(c.uid)) {
            selectedUids.delete(c.uid);
          } else {
            if (selectedUids.size >= ENDLESS_CARRYOVER_CARD_LIMIT) {
              alert(`持ち帰れるカードは最大 ${ENDLESS_CARRYOVER_CARD_LIMIT} 枚までです。`);
              return;
            }
            selectedUids.add(c.uid);
          }
          renderPicker();
        });
        wrap.appendChild(cardEl);

        const detailBtn = document.createElement("button");
        detailBtn.type = "button";
        detailBtn.className = "btn btn-small btn-secondary";
        detailBtn.style.cssText = "width:100%; margin-top:4px; padding:2px 6px; font-size:0.7rem;";
        detailBtn.textContent = "🔍 詳細";
        detailBtn.addEventListener("click", e => {
          e.stopPropagation();
          openCardDetailModal(c);
        });
        wrap.appendChild(detailBtn);

        grid.appendChild(wrap);
      }

      bodyEl.querySelector("#btn-co-clear")?.addEventListener("click", () => {
        selectedUids.clear();
        renderPicker();
      });
      bodyEl.querySelector("#btn-co-confirm")?.addEventListener("click", () => {
        finalizeEndlessCarryoverCards(Array.from(selectedUids));
        close();
        if (typeof onDone === "function") onDone();
      });
    };

    renderPicker();
  });
}