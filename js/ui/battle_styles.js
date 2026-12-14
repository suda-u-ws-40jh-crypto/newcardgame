// ==========================================
// js/ui/battle_styles.js : バトル画面スタイル定義＆バトルビジュアルエフェクト演出
// ==========================================

const ELEMENT_FX_COLORS = {
  fire: "#ff5a36",
  water: "#38bdf8",
  wind: "#34d399",
  light: "#facc15",
  dark: "#c084fc",
  none: "#e2e8f0"
};

export function ensureBattleEnhancedStyles() {
  if (document.getElementById("battle-enhanced-layout-style")) return;
  const style = document.createElement("style");
  style.id = "battle-enhanced-layout-style";
  style.textContent = `
    #screen-battle .battle-arena {
      display: flex;
      flex-direction: column;
      gap: 16px;
      padding: 12px;
      background: rgba(9, 13, 26, 0.72);
      border: 1px solid rgba(148, 163, 184, 0.25);
      border-radius: 12px;
    }
    #screen-battle .field-section {
      border-radius: 10px;
      padding: 12px 14px;
      position: relative;
    }
    #screen-battle .field-section:first-child {
      background: linear-gradient(180deg, rgba(69, 18, 32, 0.55), rgba(26, 14, 28, 0.78));
      border: 2px solid rgba(244, 63, 94, 0.55);
      box-shadow: inset 0 0 24px rgba(244, 63, 94, 0.14);
    }
    #screen-battle .field-section:last-child {
      background: linear-gradient(180deg, rgba(16, 38, 68, 0.55), rgba(14, 22, 42, 0.82));
      border: 2px solid rgba(56, 189, 248, 0.55);
      box-shadow: inset 0 0 24px rgba(56, 189, 248, 0.14);
    }
    #screen-battle .field-label {
      font-size: 0.8rem;
      font-weight: 800;
      letter-spacing: 0.06em;
      padding: 4px 10px;
      border-radius: 6px;
      display: inline-block;
      margin-bottom: 10px;
    }
    #screen-battle .field-section:first-child .field-label {
      background: rgba(244, 63, 94, 0.24);
      color: #fda4af;
      border: 1px solid rgba(244, 63, 94, 0.5);
    }
    #screen-battle .field-section:last-child .field-label {
      background: rgba(56, 189, 248, 0.22);
      color: #7dd3fc;
      border: 1px solid rgba(56, 189, 248, 0.5);
    }
    #screen-battle .combatant-row {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(195px, 1fr));
      gap: 14px;
      align-items: stretch;
    }
    #screen-battle .combatant-card {
      position: relative;
      border-radius: 10px;
      padding: 10px 12px;
      cursor: pointer;
      transition: transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease;
    }
    #screen-battle .combatant-card.enemy-card {
      background: linear-gradient(160deg, rgba(44, 18, 34, 0.96), rgba(20, 14, 28, 0.98));
      border: 2px solid rgba(251, 113, 133, 0.52);
    }
    #screen-battle .combatant-card.enemy-card.is-targeted {
      border-color: #f43f5e;
      box-shadow: 0 0 0 2px rgba(244, 63, 94, 0.45), 0 6px 18px rgba(244, 63, 94, 0.3);
      transform: translateY(-2px);
    }
    #screen-battle .combatant-card.ally-card {
      background: linear-gradient(160deg, rgba(18, 36, 66, 0.96), rgba(12, 20, 38, 0.98));
      border: 2px solid rgba(96, 165, 250, 0.45);
    }
    #screen-battle .combatant-card.ally-card.is-selected {
      border-color: #38bdf8;
      box-shadow: 0 0 0 2px rgba(56, 189, 248, 0.5), 0 6px 18px rgba(56, 189, 248, 0.28);
      transform: translateY(-2px);
    }
    #screen-battle .combatant-card.is-dead {
      opacity: 0.42;
      filter: grayscale(0.85);
      cursor: default;
    }
    #screen-battle .combatant-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 6px;
      margin-bottom: 6px;
      padding-bottom: 5px;
      border-bottom: 1px solid rgba(148, 163, 184, 0.2);
    }
    #screen-battle .hp-bar-bg {
      width: 100%;
      height: 9px;
      background: rgba(15, 23, 42, 0.9);
      border-radius: 999px;
      overflow: hidden;
      border: 1px solid rgba(148, 163, 184, 0.28);
      margin-bottom: 5px;
    }
    #screen-battle .hp-bar-fill { height: 100%; transition: width 0.25s ease; }
    #screen-battle .hp-bar-fill.enemy-hp { background: linear-gradient(90deg, #e11d48, #fb7185); }
    #screen-battle .hp-bar-fill.ally-hp  { background: linear-gradient(90deg, #0284c7, #34d399); }
    #screen-battle .combatant-hp-text {
      display: flex;
      justify-content: space-between;
      font-size: 0.78rem;
      margin-bottom: 6px;
      color: #e2e8f0;
    }
    #screen-battle .combatant-stats-row {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 4px;
      font-size: 0.7rem;
      text-align: center;
      background: rgba(15, 23, 42, 0.68);
      padding: 4px;
      border-radius: 6px;
      border: 1px solid rgba(148, 163, 184, 0.16);
    }
    #screen-battle .stat-neg { color: #fb7185; font-weight: 800; }
    #screen-battle .hand-arc-stage {
      position: relative;
      width: 100%;
      height: 335px;
      margin-top: 8px;
      display: flex;
      justify-content: center;
      align-items: flex-end;
      overflow: visible;
      background: radial-gradient(ellipse at 50% 105%, rgba(56, 189, 248, 0.14), transparent 70%);
      border-radius: 12px;
      border-bottom: 2px solid rgba(56, 189, 248, 0.28);
    }
    #screen-battle .hand-arc-fan { position: relative; width: 100%; height: 100%; }
    #screen-battle .hand-arc-slot {
      position: absolute;
      left: 50%;
      bottom: 12px;
      width: 178px;
      transform-origin: center 150%;
      transform: translateX(calc(-50% + var(--arc-x, 0px)))
                 translateY(var(--arc-y, 0px))
                 rotate(var(--arc-rot, 0deg));
      transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), filter 0.18s ease;
      user-select: none;
    }
    #screen-battle .hand-arc-fan.mode-mouse .hand-arc-slot:hover {
      transform: translateX(calc(-50% + var(--arc-x, 0px)))
                 translateY(-32px)
                 rotate(0deg)
                 scale(1.07);
      z-index: 95 !important;
      filter: drop-shadow(0 12px 20px rgba(0, 0, 0, 0.72));
    }
    #screen-battle .hand-arc-fan.mode-keyboard .hand-arc-slot.is-key-focused {
      transform: translateX(calc(-50% + var(--arc-x, 0px)))
                 translateY(-32px)
                 rotate(0deg)
                 scale(1.07);
      z-index: 95 !important;
      filter: drop-shadow(0 12px 20px rgba(56, 189, 248, 0.55));
    }
    #screen-battle .hand-arc-slot.is-selected-card .tcg-card {
      border-color: #facc15 !important;
      box-shadow: 0 0 0 2px rgba(250, 204, 21, 0.75), 0 8px 20px rgba(250, 204, 21, 0.3);
    }
    .hand-card-qty-bar {
      margin-top: 5px;
      padding: 5px 6px;
      background: rgba(15, 23, 42, 0.95);
      border: 1px solid rgba(148, 163, 184, 0.4);
      border-radius: 8px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
      box-shadow: 0 4px 10px rgba(0, 0, 0, 0.5);
    }
    .hand-card-check-label {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      font-size: 0.72rem;
      font-weight: 700;
      color: #f8fafc;
      cursor: pointer;
    }
    .hand-card-check-label input[type="checkbox"] {
      width: 15px;
      height: 15px;
      accent-color: #facc15;
      cursor: pointer;
      margin: 0;
    }
    .hand-qty-stepper { display: inline-flex; align-items: center; gap: 2px; }
    .hand-qty-btn {
      width: 22px;
      height: 22px;
      padding: 0;
      border-radius: 4px;
      border: 1px solid #475569;
      background: #1e293b;
      color: #f8fafc;
      font-weight: 800;
      font-size: 0.85rem;
      line-height: 1;
      cursor: pointer;
    }
    .hand-qty-btn:hover:not(:disabled) { background: #38bdf8; color: #0f172a; }
    .hand-qty-btn:disabled { opacity: 0.35; cursor: not-allowed; }
    .hand-qty-input {
      width: 34px;
      height: 22px;
      padding: 0 2px;
      text-align: center;
      border-radius: 4px;
      border: 1px solid #64748b;
      background: #020617;
      color: #facc15;
      font-weight: 800;
      font-size: 0.8rem;
    }
  `;
  document.head.appendChild(style);
}

export function playBattleVisualEffects(events, onComplete) {
  if (!Array.isArray(events) || events.length === 0) {
    if (typeof onComplete === "function") onComplete();
    return;
  }

  events.forEach((ev, idx) => {
    setTimeout(() => {
      const attackerEl = document.querySelector(ev.attackerSelector);
      const targetEl = document.querySelector(ev.targetSelector);

      if (attackerEl) {
        const lungeClass = ev.isEnemyAttack ? "fx-attacker-lunge-down" : "fx-attacker-lunge-up";
        attackerEl.classList.remove("fx-attacker-lunge-up", "fx-attacker-lunge-down");
        void attackerEl.offsetWidth;
        attackerEl.classList.add(lungeClass);
      }

      if (targetEl) {
        targetEl.classList.remove("fx-hit-shake");
        void targetEl.offsetWidth;
        targetEl.classList.add("fx-hit-shake");

        const fxColor = ELEMENT_FX_COLORS[ev.element] || "#ff5a36";
        const slash = document.createElement("div");
        slash.className = "fx-impact-slash";
        slash.style.setProperty("--fx-color", fxColor);
        targetEl.appendChild(slash);
        setTimeout(() => slash.remove(), 480);

        const popup = document.createElement("div");
        popup.className = `fx-float-popup ${ev.popupType || "is-damage"}`;
        popup.textContent = ev.popupText || "";
        targetEl.appendChild(popup);
        setTimeout(() => popup.remove(), 880);
      }
    }, idx * 200);
  });

  setTimeout(() => {
    if (typeof onComplete === "function") onComplete();
  }, events.length * 200 + 360);
}
