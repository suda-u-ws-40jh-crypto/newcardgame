// ==========================================
// js/ui/battle_modals.js : WAVEクリア5種パック選択（排出率付き）＆エンドレス持ち帰り手動選択
// ==========================================

import {
  appState, persistSaveData, getCurrentPackDrawCount, ENDLESS_CARRYOVER_CARD_LIMIT
} from "../core/state.js";

import { CARD_PACKS, openCardPack } from "../core/card_packs.js";
import { finalizeEndlessCarryoverCards } from "../battle/battle_engine.js";
import { createCardElement, createRarityRatesHtml, openModal } from "./components.js";

export function openWavePackSelectionModal({ isFinalWave = false, onProceed }) {
  const { saveData, runState } = appState;
  const bs = runState?.battleState;
  if (!saveData || !runState || !bs) return;

  const drawCount = getCurrentPackDrawCount() + Number(runState.cardBonusDraw || 0);
  const luckLevel = Number(saveData.upgrades?.luckLevel || 0) + Number(runState.luckBonus || 0);
  const waveTitle = `WAVE ${bs.majorWave}-${bs.minorWave}`;
  let showRates = false;

  openModal(`🎉 ${waveTitle} クリア！引くカードパックを1つ選択`, (bodyEl, close) => {
    let opened = false;

    const renderPackChoices = () => {
      bodyEl.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
          <p class="sub-text" style="margin:0;">
            ${isFinalWave ? "ステージクリア報酬！" : "次のWAVEへ進む前に、"}開封するパックを1つ選んでください（<strong>${drawCount}枚排出</strong>）。
          </p>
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
            <h4 style="margin:0 0 8px 0; color:${packInfo?.color || "#fff"};">${packInfo?.icon || "🎁"} ${packInfo?.name || "パック"} 開封結果！（${drawn.length}枚）</h4>
            <div id="wave-pack-drawn-grid" class="card-grid" style="max-height:400px; overflow-y:auto; margin-bottom:14px;"></div>
            <div style="text-align:right;">
              <button type="button" id="btn-wave-pack-continue" class="btn btn-primary">
                ${isFinalWave ? "✨ 報酬を受け取ってリザルトへ" : "▶ 次のWAVEへ進む（死亡キャラ復活）"}
              </button>
            </div>
          `;
          const grid = bodyEl.querySelector("#wave-pack-drawn-grid");
          for (const c of drawn) grid.appendChild(createCardElement(c, { statusLabel: "GET!" }));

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

  if (obtained.length === 0) {
    if (typeof onDone === "function") onDone();
    return;
  }

  const selectedUids = new Set();

  openModal(`${titleLabel}（持ち帰り上限 ${ENDLESS_CARRYOVER_CARD_LIMIT} 枚）`, (bodyEl, close) => {
    const renderPicker = () => {
      bodyEl.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px; padding:10px; background:rgba(15,23,42,0.8); border-radius:8px; border:1px solid #38bdf8;">
          <strong>持ち帰り選択中: <span style="color:#fde047; font-size:1.2rem;">${selectedUids.size}</span> / ${ENDLESS_CARRYOVER_CARD_LIMIT} 枚</strong>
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
        grid.appendChild(cardEl);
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