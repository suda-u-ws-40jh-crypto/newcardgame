// ==========================================
// system.js : エントリーポイント（起動処理＆各UIモジュールの接続）
// ==========================================

import { validateMasterData } from "./stage.js";
import { appState, loadSaveData, resetSaveData, closeModal } from "./state.js";
import { renderHomeScreen, renderOwnedCardsWarehouse } from "./ui_home.js";
import { renderBattleSidebar, handleExecuteTurn } from "./ui_battle.js";
import {
  startNormalStage,
  startEndlessMode,
  launchCurrentWaveBattle,
  openWaveClearPackScreen,
  handleFinishPackSelection,
  handleShopReroll,
  openResultScreen,
  handleReturnHome
} from "./ui_flow.js";

function openHome() {
  renderHomeScreen({
    onStartNormalStage: stage => startNormalStage(stage),
    onStartEndlessMode: () => startEndlessMode()
  });
}

function bindEvents() {
  // 拠点：タブ切り替え（仲間解放 / 無限倉庫）
  document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
      document.querySelectorAll(".tab-content").forEach(c => c.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(btn.dataset.tab)?.classList.add("active");
    });
  });

  // 拠点：倉庫フィルター
  document
    .getElementById("filter-card-category")
    .addEventListener("change", renderOwnedCardsWarehouse);
  document
    .getElementById("filter-card-element")
    .addEventListener("change", renderOwnedCardsWarehouse);

  // 拠点：エンドレスモード出撃
  document.getElementById("btn-start-endless").addEventListener("click", startEndlessMode);

  // バトル左サイドバー：キャラクター一覧ボタン開閉
  document.getElementById("btn-toggle-party-list").addEventListener("click", () => {
    if (!appState.runState) return;
    appState.runState.isLogViewOpen = false;
    appState.runState.isPartyDrawerOpen = !appState.runState.isPartyDrawerOpen;
    renderBattleSidebar();
  });

  // バトル左サイドバー：ログ表示切替
  document.getElementById("btn-toggle-battle-log").addEventListener("click", () => {
    if (!appState.runState) return;
    appState.runState.isLogViewOpen = !appState.runState.isLogViewOpen;
    renderBattleSidebar();
  });

  // バトル：ターン実行
  document.getElementById("btn-execute-turn").addEventListener("click", () => {
    handleExecuteTurn({
      onWaveVictory: () => openWaveClearPackScreen(),
      onBattleFailed: () => openResultScreen(false)
    });
  });

  // パック開封：確定
  document
    .getElementById("btn-finish-pack")
    .addEventListener("click", handleFinishPackSelection);

  // 中間ショップ：品揃え更新＆退出
  document.getElementById("btn-shop-reroll").addEventListener("click", handleShopReroll);
  document.getElementById("btn-leave-shop").addEventListener("click", () => {
    appState.currentShopState = null;
    launchCurrentWaveBattle();
  });

  // リザルト：拠点へ戻る
  document.getElementById("btn-return-home").addEventListener("click", () => {
    handleReturnHome(openHome);
  });

  // モーダル閉じる
  document.getElementById("btn-close-modal").addEventListener("click", closeModal);
  document.getElementById("modal-overlay").addEventListener("click", e => {
    if (e.target.id === "modal-overlay") closeModal();
  });

  // セーブデータ初期化
  document.getElementById("btn-reset-save").addEventListener("click", () => {
    if (!confirm("所持金・解放キャラ・持ちカードをすべて初期状態に戻しますか？")) return;
    resetSaveData();
    openHome();
  });
}

window.addEventListener("DOMContentLoaded", () => {
  validateMasterData();
  loadSaveData();
  bindEvents();
  openHome();
});
