// ==========================================
// js/ui/battle_styles.js : ボス専用装飾＆攻撃・エフェクト・HP減少の同時同期再生
// ==========================================

const ELEMENT_FX_COLORS = {
  fire: "#ff5a36", water: "#38bdf8", wind: "#34d399", light: "#facc15", dark: "#c084fc", none: "#e2e8f0"
};

export function ensureBattleEnhancedStyles() {
  if (document.getElementById("battle-enhanced-layout-style")) return;
  const style = document.createElement("style");
  style.id = "battle-enhanced-layout-style";
  style.textContent = `
    #screen-battle .battle-arena {
      display: flex; flex-direction: column; gap: 16px; padding: 12px;
      background: rgba(9,13,26,0.72); border: 1px solid rgba(148,163,184,0.25); border-radius: 12px;
    }
    #screen-battle .field-section { border-radius: 10px; padding: 12px 14px; position: relative; }
    #screen-battle .field-section:first-child {
      background: linear-gradient(180deg, rgba(69,18,32,0.55), rgba(26,14,28,0.78));
      border: 2px solid rgba(244,63,94,0.55);
    }
    #screen-battle .field-section:last-child {
      background: linear-gradient(180deg, rgba(16,38,68,0.55), rgba(14,22,42,0.82));
      border: 2px solid rgba(56,189,248,0.55);
    }
    #screen-battle .field-label { font-size: 0.8rem; font-weight: 800; padding: 4px 10px; border-radius: 6px; display: inline-block; margin-bottom: 10px; }
    #screen-battle .combatant-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(195px, 1fr)); gap: 14px; align-items: stretch; }
    #screen-battle .combatant-card {
      position: relative; border-radius: 10px; padding: 10px 12px; cursor: pointer;
      transition: transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease;
    }
    #screen-battle .combatant-card.enemy-card {
      background: linear-gradient(160deg, rgba(44,18,34,0.96), rgba(20,14,28,0.98));
      border: 2px solid rgba(251,113,133,0.48);
    }
    /* ボス専用：圧倒的な存在感とオーラ */
    @keyframes bossAuraPulse {
      0%, 100% { box-shadow: 0 0 18px rgba(244,63,94,0.65), 0 0 34px rgba(250,204,21,0.35), inset 0 0 22px rgba(244,63,94,0.28); }
      50% { box-shadow: 0 0 26px rgba(250,204,21,0.85), 0 0 46px rgba(244,63,94,0.55), inset 0 0 30px rgba(250,204,21,0.22); }
    }
    #screen-battle .combatant-card.enemy-card.is-boss {
      grid-column: 1 / -1;
      background: radial-gradient(circle at 50% 0%, rgba(185,28,28,0.65), rgba(30,6,22,0.98) 70%);
      border: 3px solid #facc15 !important;
      padding: 16px 20px;
      animation: bossAuraPulse 2.4s ease-in-out infinite;
    }
    .boss-crown-banner {
      display: inline-flex; align-items: center; gap: 5px;
      background: linear-gradient(90deg, #b91c1c, #facc15, #b91c1c);
      color: #0f172a; font-weight: 900; font-size: 0.78rem;
      padding: 2px 10px; border-radius: 999px; letter-spacing: 0.08em;
    }
    #screen-battle .combatant-card.enemy-card.is-boss .hp-bar-bg { height: 16px; border: 2px solid #facc15; }
    #screen-battle .combatant-card.enemy-card.is-boss .hp-bar-fill.enemy-hp {
      background: linear-gradient(90deg, #991b1b, #ef4444, #facc15);
    }
    #screen-battle .combatant-card.enemy-card.is-targeted {
      border-color: #f43f5e; box-shadow: 0 0 0 3px rgba(244,63,94,0.5); transform: translateY(-2px);
    }
    #screen-battle .combatant-card.ally-card {
      background: linear-gradient(160deg, rgba(18,36,66,0.96), rgba(12,20,38,0.98));
      border: 2px solid rgba(96,165,250,0.45);
    }
    #screen-battle .combatant-card.ally-card.is-selected {
      border-color: #38bdf8; box-shadow: 0 0 0 2px rgba(56,189,248,0.55); transform: translateY(-2px);
    }
    #screen-battle .combatant-card.is-dead { opacity: 0.4; filter: grayscale(0.9); cursor: default; animation: none !important; }
    #screen-battle .combatant-header { display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-bottom: 6px; padding-bottom: 5px; border-bottom: 1px solid rgba(148,163,184,0.2); }
    #screen-battle .hp-bar-bg { width: 100%; height: 9px; background: rgba(15,23,42,0.9); border-radius: 999px; overflow: hidden; border: 1px solid rgba(148,163,184,0.28); margin-bottom: 5px; }
    #screen-battle .hp-bar-fill { height: 100%; transition: width 0.22s ease; }
    #screen-battle .hp-bar-fill.enemy-hp { background: linear-gradient(90deg,#e11d48,#fb7185); }
    #screen-battle .hp-bar-fill.ally-hp  { background: linear-gradient(90deg,#0284c7,#34d399); }
    #screen-battle .combatant-hp-text { display: flex; justify-content: space-between; font-size: 0.78rem; margin-bottom: 6px; color: #e2e8f0; }
    #screen-battle .combatant-stats-row { display: grid; grid-template-columns: repeat(5,1fr); gap: 4px; font-size: 0.7rem; text-align: center; background: rgba(15,23,42,0.68); padding: 4px; border-radius: 6px; }
    #screen-battle .stat-neg { color: #fb7185; font-weight: 800; }
    .status-chips-row { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; font-size: 0.68rem; }
    .status-chip { padding: 1px 6px; border-radius: 4px; background: rgba(15,23,42,0.9); border: 1px solid #64748b; }
    #screen-battle .hand-arc-stage {
      position: relative; width: 100%; height: 375px; margin-top: 8px;
      display: flex; justify-content: center; align-items: flex-end; overflow: visible;
      background: radial-gradient(ellipse at 50% 105%, rgba(56,189,248,0.14), transparent 70%);
      border-radius: 12px; border-bottom: 2px solid rgba(56,189,248,0.28);
    }
    #screen-battle .hand-arc-fan { position: relative; width: 100%; height: 100%; }
    #screen-battle .hand-arc-slot {
      position: absolute; left: 50%; bottom: 12px; width: 180px; transform-origin: center 150%;
      transform: translateX(calc(-50% + var(--arc-x,0px))) translateY(var(--arc-y,0px)) rotate(var(--arc-rot,0deg));
      transition: transform 0.18s cubic-bezier(0.22,1,0.36,1), filter 0.18s ease; user-select: none;
    }
    #screen-battle .hand-arc-fan.mode-mouse .hand-arc-slot:hover {
      transform: translateX(calc(-50% + var(--arc-x,0px))) translateY(-30px) rotate(0deg) scale(1.06);
      z-index: 95 !important; filter: drop-shadow(0 12px 20px rgba(0,0,0,0.72));
    }
    #screen-battle .hand-arc-fan.mode-keyboard .hand-arc-slot.is-key-focused {
      transform: translateX(calc(-50% + var(--arc-x,0px))) translateY(-30px) rotate(0deg) scale(1.06);
      z-index: 95 !important; filter: drop-shadow(0 12px 20px rgba(56,189,248,0.55));
    }
    #screen-battle .hand-arc-slot.is-selected-card .tcg-card { border-color: #facc15 !important; box-shadow: 0 0 0 2px rgba(250,204,21,0.8); }
    .hand-card-qty-bar {
      margin-top: 5px; padding: 5px 6px; background: rgba(15,23,42,0.96);
      border: 1px solid rgba(148,163,184,0.4); border-radius: 8px;
      display: flex; flex-direction: column; gap: 4px;
    }
    .hand-card-bar-top { display: flex; align-items: center; justify-content: space-between; gap: 4px; }
    .hand-card-check-label { display: inline-flex; align-items: center; gap: 3px; font-size: 0.72rem; font-weight: 700; color: #f8fafc; cursor: pointer; }
    .hand-target-select {
      width: 100%; font-size: 0.7rem; padding: 2px 4px; border-radius: 4px;
      background: #020617; color: #7dd3fc; border: 1px solid #475569;
    }
    .hand-qty-stepper { display: inline-flex; align-items: center; gap: 2px; }
    .hand-qty-btn { width: 22px; height: 22px; padding: 0; border-radius: 4px; border: 1px solid #475569; background: #1e293b; color: #f8fafc; font-weight: 800; cursor: pointer; }
    .hand-qty-btn:disabled { opacity: 0.35; cursor: not-allowed; }
    .hand-qty-input { width: 32px; height: 22px; text-align: center; border-radius: 4px; border: 1px solid #64748b; background: #020617; color: #facc15; font-weight: 800; font-size: 0.78rem; }
  `;
  document.head.appendChild(style);
}

/**
 * 1ステップずつ「攻撃演出 → インパクト瞬間にエフェクト＆HPバー減少＆数値ポップアップ同時実行」を行う
 */
export function playSynchronizedBattleSequence(actionSteps, onComplete) {
  if (!Array.isArray(actionSteps) || actionSteps.length === 0) {
    if (typeof onComplete === "function") onComplete();
    return;
  }

  const STEP_MS = 520;
  const IMPACT_DELAY_MS = 110;
  const feedEl = document.getElementById("battle-action-feed");
  if (feedEl) feedEl.innerHTML = "";

  actionSteps.forEach((step, idx) => {
    setTimeout(() => {
      const attackerEl = step.attackerSelector ? document.querySelector(step.attackerSelector) : null;
      const targetEl = step.targetSelector ? document.querySelector(step.targetSelector) : null;

      if (attackerEl) {
        const lungeClass = step.isEnemyAttack ? "fx-attacker-lunge-down" : "fx-attacker-lunge-up";
        attackerEl.classList.remove("fx-attacker-lunge-up", "fx-attacker-lunge-down");
        void attackerEl.offsetWidth;
        attackerEl.classList.add(lungeClass);
      }

      // インパクト瞬間にエフェクトとHPバー減少を完全同期で反映
      setTimeout(() => {
        if (targetEl) {
          if (step.popupType === "is-damage" || step.popupType === "is-crit") {
            targetEl.classList.remove("fx-hit-shake");
            void targetEl.offsetWidth;
            targetEl.classList.add("fx-hit-shake");
          }

          const fxColor = ELEMENT_FX_COLORS[step.element] || "#ff5a36";
          const slash = document.createElement("div");
          slash.className = "fx-impact-slash";
          slash.style.setProperty("--fx-color", fxColor);
          targetEl.appendChild(slash);
          setTimeout(() => slash.remove(), 460);

          const popup = document.createElement("div");
          popup.className = `fx-float-popup ${step.popupType || "is-damage"}`;
          popup.textContent = step.popupText || "";
          targetEl.appendChild(popup);
          setTimeout(() => popup.remove(), 860);

          // HPバー＆数値を同時に更新
          if (typeof step.hpAfter === "number" && typeof step.maxHp === "number") {
            const pct = Math.max(0, Math.min(100, Math.round((step.hpAfter / Math.max(1, step.maxHp)) * 100)));
            const fill = targetEl.querySelector(".hp-bar-fill");
            if (fill) fill.style.width = `${pct}%`;
            const curNum = targetEl.querySelector(".hp-current-num");
            if (curNum) curNum.textContent = String(Math.max(0, step.hpAfter));
            if (step.isDeadAfter) targetEl.classList.add("is-dead");
          }
        }
        if (feedEl && step.logText) {
          const line = document.createElement("div");
          line.className = "feed-line";
          line.textContent = step.logText;
          feedEl.appendChild(line);
          feedEl.scrollTop = feedEl.scrollHeight;
        }
      }, IMPACT_DELAY_MS);
    }, idx * STEP_MS);
  });

  setTimeout(() => {
    if (typeof onComplete === "function") onComplete();
  }, actionSteps.length * STEP_MS + 260);
}