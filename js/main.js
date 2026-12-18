// ==========================================
// js/main.js : アプリ起動エントリーポイント・全5画面遷移・WAVE進行フロー制御
// ==========================================

import {
  appState,
  loadSaveData,
  resetSaveData
} from "./core/state.js";

import {
  startStageRun,
  startEndlessRun,
  resumeSuspendedRun,
  advanceToNextWave
} from "./battle/battle_engine.js";

import {
  generateWavePackCards,
  generateMidShopInventory
} from "./battle/rewards.js";

import { syncGlobalHeaderStats } from "./ui/components.js";
import { renderHomeScreen } from "./ui/view_home.js";
import { renderBattleScreen } from "./ui/view_battle.js";
import {
  renderPackScreen,
  renderShopScreen,
  renderResultScreen
} from "./ui/view_screens.js";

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
    // 画面をバトルへ切り替え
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
    onWaveCleared: () => handleWaveClearedFlow(),
    onBattleDefeat: () => goToResult(false),
    onSuspended: () => goToHome()
  });
}

function handleWaveClearedFlow() {
  const { runState } = appState;
  const bs = runState?.battleState;
  if (!bs) return;

  const drawnCards = generateWavePackCards();
  const isStageFinalWave = bs.totalWaves !== Infinity && bs.waveNumber >= bs.totalWaves;
  const isMidShopWave = !isStageFinalWave && bs.waveNumber % 2 === 0;

  switchScreen("screen-pack", "WAVEクリア報酬・パック開封");
  renderPackScreen(drawnCards, {
    onProceed: () => {
      if (isStageFinalWave) {
        goToResult(true);
      } else if (isMidShopWave) {
        generateMidShopInventory(bs.waveNumber);
        switchScreen("screen-shop", "中間ショップ（2WAVE突破報酬）");
        renderShopScreen({
          onLeaveShop: () => {
            advanceToNextWave();
            goToBattle();
          }
        });
      } else {
        advanceToNextWave();
        goToBattle();
      }
    }
  });
}

function goToResult(isVictory) {
  switchScreen("screen-result", isVictory ? "ステージクリア" : "探索終了");
  renderResultScreen({
    isVictory,
    onReturnHome: () => goToHome()
  });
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
