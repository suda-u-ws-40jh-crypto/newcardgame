// ==========================================
// js/ui/debug_cheat.js : テストプレイ用チート（ゴールド・5種無料パック・アップグレード・エンドレスWAVE・カスタムカード）
// ==========================================

import { appState, persistSaveData, SHOP_UPGRADE_CONFIG, getCurrentPackDrawCount } from "../core/state.js";
import {
  RARITIES, CARD_TYPE_LABELS, ELEMENT_NAMES, STAT_LABELS, ALL_STAT_KEYS,
  SKILL_SPECIAL_EFFECTS, generateRandomCardInstance
} from "../core/masters.js";
import { CARD_PACKS, openCardPack } from "../core/card_packs.js";
import { syncGlobalHeaderStats, createCardElement, openModal } from "./components.js";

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
  btn.style.cssText = `
    position: fixed; right: 16px; bottom: 16px; z-index: 9999;
    padding: 8px 14px; border-radius: 999px; border: 2px solid #facc15;
    background: #0f172a; color: #fde047; font-weight: 800; cursor: pointer;
    box-shadow: 0 6px 18px rgba(0,0,0,0.65);
  `;
  btn.addEventListener("click", () => openDebugCheatModal());
  document.body.appendChild(btn);
}

export function openDebugCheatModal() {
  const { saveData } = appState;
  if (!saveData) return;

  let activeTab = "gold_pack";
  let lastOpened = [];
  const form = {
    cardType: "skill_attack", rarity: "UR", element: "fire", name: "",
    skillCategory: "physical", targetType: "single_enemy", power: 1.75, specialEffect: "burn",
    plusStat: "physAtk", plusValue: 1.26, minusStat: "specDef", minusKind: "small_mult", minusValue: -0.52,
    amount: 1
  };

  const buildCustomCard = () => {
    if (form.cardType === "skill_attack" || form.cardType === "skill_heal") {
      return generateRandomCardInstance({
        forceCardType: form.cardType, forceRarity: form.rarity, element: form.element,
        forceName: form.name.trim() || undefined, forceSkillCategory: form.skillCategory,
        forceTargetType: form.targetType, forcePower: Number(form.power), forceSpecialEffect: form.specialEffect
      });
    }
    const minusObj = form.cardType === "char_exclusive" ? null
      : form.minusKind === "percent" ? { stat: form.minusStat, type: "percent", value: Number(form.minusValue) }
      : { stat: form.minusStat, type: "mult", value: Number(form.minusValue) };
    return generateRandomCardInstance({
      forceCardType: form.cardType, forceRarity: form.rarity, element: form.element,
      forceName: form.name.trim() || undefined, forcePlusStat: form.plusStat,
      forcePlusValue: Number(form.plusValue), forceMinusObj: minusObj
    });
  };

  openModal("🛠️ テストプレイ用チートメニュー", bodyEl => {
    const render = () => {
      bodyEl.innerHTML = `
        <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:12px;">
          <button type="button" class="btn btn-small ${activeTab === "gold_pack" ? "btn-primary" : "btn-secondary"}" data-ct="gold_pack">💰 ゴールド＆5種無料パック</button>
          <button type="button" class="btn btn-small ${activeTab === "upgrades" ? "btn-primary" : "btn-secondary"}" data-ct="upgrades">⬆️ 強化＆到達WAVE</button>
          <button type="button" class="btn btn-small ${activeTab === "custom" ? "btn-primary" : "btn-secondary"}" data-ct="custom">🃏 カスタムカード作成</button>
        </div>
        <div id="ct-body"></div>
      `;
      bodyEl.querySelectorAll("[data-ct]").forEach(b => b.addEventListener("click", () => { activeTab = b.dataset.ct; render(); }));
      const ct = bodyEl.querySelector("#ct-body");

      if (activeTab === "gold_pack") {
        const cnt = getCurrentPackDrawCount();
        ct.innerHTML = `
          <div style="padding:10px; background:rgba(15,23,42,0.8); border:1px solid #475569; border-radius:8px; margin-bottom:12px;">
            <div>現在ゴールド: <strong style="color:#fde047;">${saveData.gold} G</strong></div>
            <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:8px;">
              <button type="button" class="btn btn-small btn-primary" data-gd="1000">+1,000G</button>
              <button type="button" class="btn btn-small btn-primary" data-gd="10000">+10,000G</button>
              <button type="button" class="btn btn-small btn-danger" data-gd="-1000">-1,000G</button>
              <input type="number" id="c-gold-in" value="${saveData.gold}" style="width:110px; padding:4px; background:#020617; color:#fff; border:1px solid #64748b;" />
              <button type="button" id="c-gold-set" class="btn btn-small btn-accent">設定</button>
            </div>
          </div>
          <div style="padding:10px; background:rgba(15,23,42,0.8); border:1px solid #475569; border-radius:8px;">
            <div style="margin-bottom:8px;"><strong>🎁 5種カードパック無料開封 (${cnt}枚)</strong></div>
            <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:8px;">
              ${CARD_PACKS.map(p => `<button type="button" class="btn btn-small btn-secondary" data-fp="${p.id}">${p.icon}${p.name}</button>`).join("")}
            </div>
            <div id="c-pack-res" class="card-grid" style="max-height:240px; overflow-y:auto;"></div>
          </div>
        `;
        ct.querySelectorAll("[data-gd]").forEach(b => b.addEventListener("click", () => { saveData.gold = Math.max(0, saveData.gold + Number(b.dataset.gd)); persistSaveData(); refreshActiveScreenView(); render(); }));
        ct.querySelector("#c-gold-set").addEventListener("click", () => { saveData.gold = Math.max(0, Math.floor(Number(ct.querySelector("#c-gold-in").value) || 0)); persistSaveData(); refreshActiveScreenView(); render(); });
        ct.querySelectorAll("[data-fp]").forEach(b => b.addEventListener("click", () => {
          const drawn = openCardPack(b.dataset.fp, cnt, { luckLevel: saveData.upgrades?.luckLevel || 0 });
          drawn.forEach(c => saveData.ownedCards.push(c));
          lastOpened = drawn; persistSaveData(); refreshActiveScreenView(); render();
        }));
        const resGrid = ct.querySelector("#c-pack-res");
        lastOpened.forEach(c => resGrid.appendChild(createCardElement(c, { statusLabel: "NEW" })));
      } else if (activeTab === "upgrades") {
        ct.innerHTML = Object.entries(SHOP_UPGRADE_CONFIG).map(([k, cfg]) => `
          <div style="display:flex; justify-content:space-between; padding:8px; border:1px solid #475569; border-radius:6px; margin-bottom:6px;">
            <span>${cfg.label} (Lv.${saveData.upgrades[k] || 0})</span>
            <div style="display:flex; gap:4px;">
              <button type="button" class="btn btn-small btn-danger" data-uk="${k}" data-ud="-1">-1</button>
              <button type="button" class="btn btn-small btn-primary" data-uk="${k}" data-ud="1">+1</button>
              <button type="button" class="btn btn-small btn-accent" data-uk="${k}" data-ud="5">+5</button>
            </div>
          </div>
        `).join("") + `
          <div style="padding:10px; border:1px solid #facc15; border-radius:6px; margin-top:10px;">
            <strong>♾️ エンドレス最高到達WAVE設定:</strong>
            現在 WAVE ${saveData.endlessMaxMajorWave || 1}-1
            <div style="display:flex; gap:6px; margin-top:6px;">
              <input type="number" id="c-ewave" min="1" value="${saveData.endlessMaxMajorWave || 1}" style="width:70px; background:#020617; color:#fde047; border:1px solid #64748b;" />
              <button type="button" id="c-ewave-set" class="btn btn-small btn-primary">大WAVE変更</button>
            </div>
          </div>
        `;
        ct.querySelectorAll("[data-uk]").forEach(b => b.addEventListener("click", () => {
          saveData.upgrades[b.dataset.uk] = Math.max(0, (saveData.upgrades[b.dataset.uk] || 0) + Number(b.dataset.ud));
          persistSaveData(); refreshActiveScreenView(); render();
        }));
        ct.querySelector("#c-ewave-set").addEventListener("click", () => {
          saveData.endlessMaxMajorWave = Math.max(1, Math.floor(Number(ct.querySelector("#c-ewave").value) || 1));
          persistSaveData(); refreshActiveScreenView(); render();
        });
      } else {
        const isSkill = form.cardType === "skill_attack" || form.cardType === "skill_heal";
        ct.innerHTML = `
          <div style="display:grid; grid-template-columns:1fr 195px; gap:12px;">
            <div style="display:flex; flex-direction:column; gap:6px;">
              <div style="display:flex; gap:6px; flex-wrap:wrap;">
                <select id="cc-type">${Object.entries(CARD_TYPE_LABELS).map(([k, v]) => `<option value="${k}" ${form.cardType === k ? "selected" : ""}>${v}</option>`).join("")}</select>
                <select id="cc-rar">${RARITIES.map(r => `<option value="${r}" ${form.rarity === r ? "selected" : ""}>${r}</option>`).join("")}</select>
                <select id="cc-el">${Object.entries(ELEMENT_NAMES).map(([k, v]) => `<option value="${k}" ${form.element === k ? "selected" : ""}>${v}</option>`).join("")}</select>
              </div>
              <input id="cc-name" placeholder="カード名（空欄で自動）" value="${form.name}" style="padding:4px; background:#020617; color:#fff; border:1px solid #64748b;" />
              ${isSkill ? `
                <select id="cc-tgt">
                  ${form.cardType === "skill_heal"
                    ? `<option value="ally" ${form.targetType === "ally" ? "selected" : ""}>味方単体</option><option value="all_allies" ${form.targetType === "all_allies" ? "selected" : ""}>味方全体</option>`
                    : `<option value="single_enemy" ${form.targetType === "single_enemy" ? "selected" : ""}>敵単体</option><option value="all_enemies" ${form.targetType === "all_enemies" ? "selected" : ""}>敵全体</option>`}
                </select>
                ${form.cardType === "skill_attack" ? `<select id="cc-scat"><option value="physical" ${form.skillCategory === "physical" ? "selected" : ""}>物理(物攻依存)</option><option value="special" ${form.skillCategory === "special" ? "selected" : ""}>特殊(特攻依存)</option></select>` : ""}
                <label>倍率: <input id="cc-pow" type="number" step="0.05" value="${form.power}" style="width:70px; background:#020617; color:#fff;" /></label>
                <select id="cc-sp">${Object.values(SKILL_SPECIAL_EFFECTS).map(s => `<option value="${s.id}" ${form.specialEffect === s.id ? "selected" : ""}>${s.icon}${s.name}(${s.desc})</option>`).join("")}</select>
              ` : `
                <div style="display:flex; gap:6px;"><select id="cc-ps">${ALL_STAT_KEYS.map(k => `<option value="${k}" ${form.plusStat === k ? "selected" : ""}>${STAT_LABELS[k]}</option>`).join("")}</select>
                <input id="cc-pv" type="number" step="0.01" value="${form.plusValue}" style="width:75px; background:#020617; color:#fff;" /></div>
                ${form.cardType !== "char_exclusive" ? `<div style="display:flex; gap:6px;"><select id="cc-ms">${ALL_STAT_KEYS.map(k => `<option value="${k}" ${form.minusStat === k ? "selected" : ""}>${STAT_LABELS[k]}</option>`).join("")}</select>
                <select id="cc-mk"><option value="percent" ${form.minusKind === "percent" ? "selected" : ""}>割合(%)</option><option value="small_mult" ${form.minusKind === "small_mult" ? "selected" : ""}>小数負乗算</option><option value="large_mult" ${form.minusKind === "large_mult" ? "selected" : ""}>1超負乗算</option></select>
                <input id="cc-mv" type="number" step="0.01" value="${form.minusValue}" style="width:75px; background:#020617; color:#fff;" /></div>` : ""}
              `}
              <button type="button" id="cc-go" class="btn btn-primary">✨ 作成して入手</button>
            </div>
            <div id="cc-prev"></div>
          </div>
        `;
        const updPrev = () => { const p = ct.querySelector("#cc-prev"); p.innerHTML = ""; p.appendChild(createCardElement(buildCustomCard())); };
        updPrev();
        ct.querySelector("#cc-type").addEventListener("change", e => { form.cardType = e.target.value; form.targetType = e.target.value === "skill_heal" ? "ally" : "single_enemy"; render(); });
        ct.querySelector("#cc-rar").addEventListener("change", e => { form.rarity = e.target.value; updPrev(); });
        ct.querySelector("#cc-el").addEventListener("change", e => { form.element = e.target.value; updPrev(); });
        ct.querySelector("#cc-name").addEventListener("input", e => { form.name = e.target.value; updPrev(); });
        ct.querySelector("#cc-tgt")?.addEventListener("change", e => { form.targetType = e.target.value; updPrev(); });
        ct.querySelector("#cc-scat")?.addEventListener("change", e => { form.skillCategory = e.target.value; updPrev(); });
        ct.querySelector("#cc-pow")?.addEventListener("input", e => { form.power = Number(e.target.value); updPrev(); });
        ct.querySelector("#cc-sp")?.addEventListener("change", e => { form.specialEffect = e.target.value; updPrev(); });
        ct.querySelector("#cc-ps")?.addEventListener("change", e => { form.plusStat = e.target.value; updPrev(); });
        ct.querySelector("#cc-pv")?.addEventListener("input", e => { form.plusValue = Number(e.target.value); updPrev(); });
        ct.querySelector("#cc-ms")?.addEventListener("change", e => { form.minusStat = e.target.value; updPrev(); });
        ct.querySelector("#cc-mk")?.addEventListener("change", e => { form.minusKind = e.target.value; updPrev(); });
        ct.querySelector("#cc-mv")?.addEventListener("input", e => { form.minusValue = Number(e.target.value); updPrev(); });
        ct.querySelector("#cc-go").addEventListener("click", () => {
          const c = buildCustomCard();
          saveData.ownedCards.push(c);
          persistSaveData(); refreshActiveScreenView();
          alert(`「${c.name}」を入手しました！`);
        });
      }
    };
    render();
  });
}

if (typeof window !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initDebugCheatTools);
  else initDebugCheatTools();
}