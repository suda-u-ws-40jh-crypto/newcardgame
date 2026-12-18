// ==========================================
// js/main.js : アプリ起動エントリーポイント・画面遷移・リザルト制御
// ==========================================

import {
  appState,
  loadSaveData,
  resetSaveData
} from "./core/state.js";

import {
  startStageRun,
  startEndlessRun,
  resumeSuspendedRun
} from "./battle/battle_engine.js";

import { syncGlobalHeaderStats } from "./ui/components.js";
import { renderHomeScreen } from "./ui/view_home.js";
import { renderBattleScreen } from "./ui/view_battle.js";

function switchScreen(screenId, badgeText) {
  document.querySelectorAll(".screen").forEach(el => el.classList.remove("active"));
  document.getElementById(screenId)?.classList.add("active");

  const badgeEl = document.getElementById("mode-badge");
  if (badgeEl && badgeText) {
    badgeEl.textContent = badgeText;
  }
  syncGlobalHeaderStats();
}

function goToHome() {
  switchScreen("screen-home", "拠点・出撃準備");
  renderHomeScreen({
    onStartStage: stageId => {
      startStageRun(stageId);
      goToBattle();
    },
    onStartEndless: (selectedCardUids, startMajorWave = 1) => {
      startEndlessRun(selectedCardUids, startMajorWave);
      goToBattle();
    },
    onResumeSuspended: () => {
      if (resumeSuspendedRun()) {
        goToBattle();
      } else {
        alert("再開できる中断データが見つかりませんでした。");
      }
    }
  });
}

function goToBattle() {
  const isEndless = Boolean(appState.runState?.isEndless);
  switchScreen("screen-battle", isEndless ? "エンドレス深淵探索中" : "ステージ攻略中");

  renderBattleScreen({
    onWaveCleared: () => goToResult(true),
    onBattleDefeat: () => goToResult(false),
    onSuspended: () => goToHome()
  });
}

function goToResult(isVictory) {
  let resultEl = document.getElementById("screen-result");
  if (!resultEl) {
    resultEl = document.createElement("section");
    resultEl.id = "screen-result";
    resultEl.className = "screen";
    document.body.appendChild(resultEl);
  }

  const { saveData, runState } = appState;
  const bs = runState?.battleState;
  const isEndless = Boolean(runState?.isEndless);

  const ownedSet = new Set((saveData?.ownedCards || []).map(c => c.uid));
  const obtainedCards = (Array.isArray(runState?.runObtainedCards) ? runState.runObtainedCards : [])
    .filter(c => ownedSet.has(c.uid));

  const titleText = isVictory
    ? "🎉 ステージクリア！"
    : isEndless
      ? "♾️ エンドレス深淵 探索終了"
      : "💀 探索終了";

  const waveText = bs ? `WAVE ${bs.majorWave}-${bs.minorWave}` : "-";
  const stageName = bs?.stageName || (isEndless ? "エンドレス深淵モード" : "探索");
  const goldText = Number(saveData?.gold || 0).toLocaleString("ja-JP");

  resultEl.innerHTML = `
    <div class="panel" style="max-width:640px; margin:24px auto; text-align:center;">
      <h2 style="margin:0 0 8px 0;">${titleText}</h2>
      <p class="sub-text" style="margin:0 0 16px 0;">
        ${stageName}
        ${isVictory ? `<span class="badge badge-clear">CLEAR</span>` : ""}
      </p>
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); gap:10px; text-align:left; margin-bottom:20px;">
        <div class="panel" style="margin:0;">
          <div class="sub-text">到達WAVE</div>
          <div style="font-size:1.15rem; font-weight:800; color:#38bdf8;">${waveText}</div>
        </div>
        <div class="panel" style="margin:0;">
          <div class="sub-text">残存・持ち帰り獲得カード</div>
          <div style="font-size:1.15rem; font-weight:800; color:#fde047;">${obtainedCards.length} 枚</div>
        </div>
        <div class="panel" style="margin:0;">
          <div class="sub-text">現在の所持ゴールド</div>
          <div style="font-size:1.15rem; font-weight:800; color:#facc15;">${goldText} G</div>
        </div>
        ${isEndless ? `
          <div class="panel" style="margin:0;">
            <div class="sub-text">エンドレス最高記録</div>
            <div style="font-size:1.15rem; font-weight:800; color:#c084fc;">WAVE ${saveData?.endlessMaxMajorWave || 1}-${saveData?.endlessMaxMinorWave || 1}</div>
          </div>
        ` : ""}
      </div>
      <button type="button" id="btn-return-home" class="btn btn-primary" style="min-width:200px;">
        🏠 拠点に戻る
      </button>
    </div>
  `;

  resultEl.querySelector("#btn-return-home")?.addEventListener("click", () => goToHome());
  switchScreen("screen-result", isVictory ? "ステージクリア" : "探索終了");
}

function initApp() {
  loadSaveData();

  document.getElementById("btn-reset-save")?.addEventListener("click", () => {
    if (!confirm("セーブデータを初期化して最初からやり直しますか？")) return;
    resetSaveData();
    goToHome();
  });

  goToHome();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initApp);
} else {
  initApp();
}