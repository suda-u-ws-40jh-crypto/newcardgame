// ==========================================
// js/ui/battle_styles.js : 同期エフェクト再生（CSSは css/battle.css へ完全移行済み）
// ==========================================

import { formatCompactNumber } from "../core/masters.js";

const ELEMENT_FX_COLORS = {
  fire: "#ff5a36", water: "#38bdf8", wind: "#34d399", light: "#facc15", dark: "#c084fc", none: "#e2e8f0"
};

// 既存コード互換用（スタイルは css/battle.css に統合済み）
export function ensureBattleEnhancedStyles() {}

/**
 * 1ステップずつ「攻撃踏み込み → インパクト瞬間にエフェクト＆HPバー減少＆数値ポップアップ同時実行」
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

          if (typeof step.hpAfter === "number" && typeof step.maxHp === "number") {
            const pct = Math.max(0, Math.min(100, Math.round((step.hpAfter / Math.max(1, step.maxHp)) * 100)));
            const fill = targetEl.querySelector(".hp-bar-fill");
            if (fill) fill.style.width = `${pct}%`;
            const curNum = targetEl.querySelector(".hp-current-num");
            if (curNum) curNum.textContent = formatCompactNumber(Math.max(0, step.hpAfter));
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