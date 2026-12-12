// ==========================================
// ui_home.js : 拠点画面（ステージ選択・エンドレス難易度・パーティー編成・6技選択・4部位装備・強化）
// ==========================================

import {
  appState,
  persistSaveData,
  getCurrentTurnConsumeLimit,
  getCurrentPackDrawCount,
  getMaxSocketsPerEquipment
} from "./state.js";

import {
  getSkillMaster,
  getElementBadgeHtml,
  getRoleBadgeHtml
} from "./character.js";

import {
  getAllCharacterMasters,
  findCharacterMaster
} from "./system.js";

import {
  openModal,
  renderPartyGearEditor,
  syncGlobalHeaderStats
} from "./ui_flow.js";

let latestHomeCallbacks = {};

/**
 * 拠点画面の描画エントリーポイント
 */
export function renderHomeScreen(callbacks = {}) {
  latestHomeCallbacks = { ...latestHomeCallbacks, ...callbacks };
  const { saveData } = appState;
  if (!saveData) return;

  syncGlobalHeaderStats();

  const screenHome = document.getElementById("screen-home");
  if (!screenHome) return;

  let root = document.getElementById("home-dynamic-root");
  if (!root) {
    root = document.createElement("div");
    root.id = "home-dynamic-root";
    screenHome.innerHTML = "";
    screenHome.appendChild(root);
  }

  const stages = latestHomeCallbacks.stages || [];
  const roster = getAllCharacterMasters();
  const hasSuspended = Boolean(saveData.suspendedRun && saveData.suspendedRun.runState);

  const partyAllies = (saveData.partyAllyIds || [])
    .map(id => findCharacterMaster(id))
    .filter(Boolean);

  const consumeLimit = getCurrentTurnConsumeLimit();
  const packCount = getCurrentPackDrawCount();
  const socketMax = getMaxSocketsPerEquipment();
  const luckLv = saveData.upgrades?.luckLevel || 0;

  root.innerHTML = `
    ${
      hasSuspended
        ? `
      <div class="panel" style="border-color:#f59e0b; background:linear-gradient(135deg, rgba(45, 32, 16, 0.94), rgba(20, 26, 48, 0.96));">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <strong style="color:#fde047;">⏸ 中断中の探索データがあります</strong>
            <div class="sub-text" style="margin:2px 0 0 0;">
              ${saveData.suspendedRun.runState.battleState?.stageName || "探索"}（WAVE ${saveData.suspendedRun.runState.battleState?.waveNumber || 1}）
            </div>
          </div>
          <div style="display:flex; gap:8px;">
            <button class="btn btn-accent" id="btn-home-resume">続きから再開する</button>
            <button class="btn btn-danger btn-small" id="btn-home-discard-suspend">破棄</button>
          </div>
        </div>
      </div>
    `
        : ""
    }

    <!-- ステージ選択＆エンドレス出撃 -->
    <div class="panel">
      <div class="section-header">
        <div>
          <h2>🗺️ ステージ出撃・エンドレス深淵</h2>
          <p class="sub-text">各ステージの行動可能ターン数に注意して出撃してください。</p>
        </div>
        <button class="btn btn-accent" id="btn-home-endless">
          ♾️ エンドレスモード出撃（ノーマル3T / ハード1T）
        </button>
      </div>

      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(265px, 1fr)); gap:10px;">
        ${stages
          .map(st => {
            const isCleared = (saveData.clearedStageIds || []).includes(st.id);
            const isOneTurn = st.maxTurns === 1;
            return `
              <div class="detail-chip" style="margin:0; display:flex; flex-direction:column; justify-content:space-between; ${
                isOneTurn ? "border-color: rgba(244, 63, 94, 0.65); background: linear-gradient(160deg, rgba(45, 19, 36, 0.92), rgba(16, 24, 44, 0.96));" : ""
              }">
                <div>
                  <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
                    <strong style="font-size:0.96rem;">${st.name}</strong>
                    ${isCleared ? `<span class="socket-pill" style="background:rgba(16,185,129,0.25); color:#6ee7b7; border-color:#10b981;">✓ CLEAR</span>` : ""}
                  </div>
                  <div style="margin:6px 0; display:flex; gap:6px; flex-wrap:wrap;">
                    <span class="socket-pill">全${st.totalWaves}WAVE</span>
                    <span class="socket-pill" style="${
                      isOneTurn
                        ? "background:rgba(244,63,94,0.28); color:#fda4af; border-color:#f43f5e;"
                        : "background:rgba(56,189,248,0.22); color:#7dd3fc;"
                    }">
                      ⏳ 行動可能：${st.maxTurns}ターン
                    </span>
                  </div>
                  <p class="sub-text" style="font-size:0.78rem;">${st.description}</p>
                </div>
                <button class="btn ${isOneTurn ? "btn-danger" : "btn-primary"} btn-small btn-launch-stage" data-stage-id="${st.id}" style="margin-top:8px; width:100%;">
                  ⚔️ このステージに出撃する
                </button>
              </div>
            `;
          })
          .join("")}
      </div>
    </div>

    <!-- 出撃パーティー編成＆仲間一覧 -->
    <div class="panel">
      <div class="section-header">
        <div>
          <h2>👥 出撃パーティー編成（最大3名）＆技カスタマイズ</h2>
          <p class="sub-text">各キャラクター6種の習得技から4つを選んで編成できます。</p>
        </div>
        <span class="socket-pill">編成中：${partyAllies.length} / 3 名</span>
      </div>

      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:10px;">
        ${roster
          .map(char => {
            const allyId = char.id || char.allyId;
            const isUnlocked = (saveData.unlockedAllyIds || []).includes(allyId);
            const inParty = (saveData.partyAllyIds || []).includes(allyId);
            const loadout = saveData.allyLoadouts?.[allyId] || {};
            const selectedSkills = loadout.selectedSkills || char.defaultSkills || [];
            const skillNames = selectedSkills
              .map(sId => getSkillMaster(sId)?.name || sId)
              .join(" / ");

            return `
              <div class="detail-chip" style="margin:0; ${inParty ? "border-color:#38bdf8;" : ""}">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                  <div>
                    ${getElementBadgeHtml(char.element)}
                    <strong>${char.name}</strong>
                    ${getRoleBadgeHtml(char.role)}
                  </div>
                  ${inParty ? `<span class="socket-pill" style="background:rgba(56,189,248,0.25); color:#7dd3fc;">出撃中</span>` : ""}
                </div>
                <div class="sub-text" style="font-size:0.74rem; margin-top:6px;">
                  HP:${char.baseStats?.maxHp} / 物攻:${char.baseStats?.physAtk} / 特攻:${char.baseStats?.specAtk} / 物防:${char.baseStats?.physDef} / 特防:${char.baseStats?.specDef} / 速度:${char.baseStats?.speed}
                </div>
                ${
                  isUnlocked
                    ? `
                  <div class="sub-text" style="font-size:0.74rem; color:#cbd5e1; margin-top:4px;">
                    <strong>セット技:</strong> ${skillNames}
                  </div>
                  <div style="display:flex; gap:6px; margin-top:8px; flex-wrap:wrap;">
                    <button class="btn btn-small ${inParty ? "btn-danger" : "btn-primary"} btn-toggle-party" data-ally="${allyId}">
                      ${inParty ? "パーティーから外す" : "パーティーに入れる"}
                    </button>
                    <button class="btn btn-small btn-secondary btn-edit-skills" data-ally="${allyId}">
                      技変更 (6種から4つ)
                    </button>
                  </div>
                `
                    : `
                  <div style="margin-top:8px;">
                    <button class="btn btn-small btn-accent btn-unlock-ally" data-ally="${allyId}" data-cost="${char.unlockCost || 200}">
                      🔓 仲間に加える（${char.unlockCost || 200} G）
                    </button>
                  </div>
                `
                }
              </div>
            `;
          })
          .join("")}
      </div>
    </div>

    <!-- 装備＆カード装着 -->
    <div class="panel">
      <div class="section-header">
        <div>
          <h2>🛡️ 出撃メンバーの4部位装備＆カード枠編集</h2>
          <p class="sub-text">所持カード総数：${(saveData.ownedCards || []).length} 枚 ／ 所持装備数：${(saveData.ownedEquipments || []).length} 個</p>
        </div>
      </div>
      <div id="home-party-gear-editor"></div>
    </div>

    <!-- 拠点アップグレード -->
    <div class="panel">
      <div class="section-header">
        <div>
          <h2>⚙️ 拠点研究アップグレード</h2>
          <p class="sub-text">ゴールドを消費して探索能力を恒久強化します。</p>
        </div>
      </div>
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(230px, 1fr)); gap:10px;">
        <div class="detail-chip" style="margin:0;">
          <strong>1ターン手札消費上限</strong>
          <div class="sub-text">現在：1人あたり <strong>${consumeLimit}枚</strong> まで</div>
          <button class="btn btn-small btn-primary btn-upgrade" data-upg="consumeLimitLevel">
            強化する（${150 * ((saveData.upgrades?.consumeLimitLevel || 0) + 1)} G）
          </button>
        </div>
        <div class="detail-chip" style="margin:0;">
          <strong>WAVE報酬パック枚数</strong>
          <div class="sub-text">現在：1回 <strong>${packCount}枚</strong> 開封</div>
          <button class="btn btn-small btn-primary btn-upgrade" data-upg="packCountLevel">
            強化する（${180 * ((saveData.upgrades?.packCountLevel || 0) + 1)} G）
          </button>
        </div>
        <div class="detail-chip" style="margin:0;">
          <strong>装備カードスロット上限</strong>
          <div class="sub-text">現在：1装備 <strong>${socketMax}枠</strong></div>
          <button class="btn btn-small btn-primary btn-upgrade" data-upg="socketLevel">
            強化する（${220 * ((saveData.upgrades?.socketLevel || 0) + 1)} G）
          </button>
        </div>
        <div class="detail-chip" style="margin:0;">
          <strong>レアカード排出幸運度</strong>
          <div class="sub-text">現在：Lv.<strong>${luckLv}</strong></div>
          <button class="btn btn-small btn-primary btn-upgrade" data-upg="luckLevel">
            強化する（${160 * (luckLv + 1)} G）
          </button>
        </div>
      </div>
    </div>
  `;

  // 4部位装備エディタ描画
  const gearContainer = root.querySelector("#home-party-gear-editor");
  if (gearContainer) {
    renderPartyGearEditor(gearContainer, partyAllies, () => renderHomeScreen());
  }

  // イベントバインド
  root.querySelector("#btn-home-resume")?.addEventListener("click", () => {
    latestHomeCallbacks.onResumeSuspended?.();
  });

  root.querySelector("#btn-home-discard-suspend")?.addEventListener("click", () => {
    if (!confirm("中断中の探索データを破棄しますか？")) return;
    saveData.suspendedRun = null;
    persistSaveData();
    renderHomeScreen();
  });

  root.querySelector("#btn-home-endless")?.addEventListener("click", () => {
    latestHomeCallbacks.onStartEndless?.();
  });

  root.querySelectorAll(".btn-launch-stage").forEach(btn => {
    btn.addEventListener("click", () => {
      latestHomeCallbacks.onStartStage?.(btn.dataset.stageId);
    });
  });

  root.querySelectorAll(".btn-toggle-party").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.ally;
      const idx = saveData.partyAllyIds.indexOf(id);
      if (idx !== -1) {
        if (saveData.partyAllyIds.length <= 1) {
          alert("出撃パーティーには最低1名必要です。");
          return;
        }
        saveData.partyAllyIds.splice(idx, 1);
      } else {
        if (saveData.partyAllyIds.length >= 3) {
          alert("出撃パーティーは最大3名までです。");
          return;
        }
        saveData.partyAllyIds.push(id);
      }
      persistSaveData();
      renderHomeScreen();
    });
  });

  root.querySelectorAll(".btn-unlock-ally").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.ally;
      const cost = Number(btn.dataset.cost || 200);
      if ((saveData.gold || 0) < cost) {
        alert("ゴールドが足りません。");
        return;
      }
      saveData.gold -= cost;
      if (!saveData.unlockedAllyIds.includes(id)) {
        saveData.unlockedAllyIds.push(id);
      }
      const m = findCharacterMaster(id);
      saveData.allyLoadouts[id] = {
        weapon: null,
        helmet: null,
        necklace: null,
        ring: null,
        charCardUids: [],
        selectedSkills: [...(m?.defaultSkills || ["sk_slash"])]
      };
      persistSaveData();
      renderHomeScreen();
    });
  });

  root.querySelectorAll(".btn-edit-skills").forEach(btn => {
    btn.addEventListener("click", () => {
      const charMaster = findCharacterMaster(btn.dataset.ally);
      if (charMaster) {
        openSkillSelectModal(charMaster, () => renderHomeScreen());
      }
    });
  });

  root.querySelectorAll(".btn-upgrade").forEach(btn => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.upg;
      const curLv = saveData.upgrades?.[key] || 0;
      const basePrices = {
        consumeLimitLevel: 150,
        packCountLevel: 180,
        socketLevel: 220,
        luckLevel: 160
      };
      const cost = (basePrices[key] || 150) * (curLv + 1);
      if ((saveData.gold || 0) < cost) {
        alert("ゴールドが足りません。");
        return;
      }
      saveData.gold -= cost;
      saveData.upgrades[key] = curLv + 1;
      persistSaveData();
      renderHomeScreen();
    });
  });
}

/**
 * モーダル：キャラクターの技4枠カスタマイズ（6個の習得技から4つ選択）
 */
function openSkillSelectModal(charMaster, onUpdated) {
  const { saveData } = appState;
  const allyId = charMaster.id || charMaster.allyId;
  const loadout = saveData.allyLoadouts[allyId];
  if (!Array.isArray(loadout.selectedSkills)) {
    loadout.selectedSkills = [...(charMaster.defaultSkills || [])];
  }

  const baseLearnable = [...(charMaster.learnableSkills || charMaster.defaultSkills || [])];
  const fallbackSkills = [
    "sk_slash",
    "sk_heavy_blow",
    "sk_heal_light",
    "sk_power_charge",
    "sk_aqua_guard",
    "sk_wind_cheer"
  ];
  for (const sId of fallbackSkills) {
    if (baseLearnable.length >= 6) break;
    if (!baseLearnable.includes(sId)) {
      baseLearnable.push(sId);
    }
  }

  openModal(`${charMaster.name} の技セット編集（${baseLearnable.length}種から最大4つ選択）`, bodyEl => {
    for (const sId of baseLearnable) {
      const sk = getSkillMaster(sId);
      if (!sk) continue;
      const isSelected = loadout.selectedSkills.includes(sId);

      const row = document.createElement("div");
      row.className = "detail-chip";
      row.style.cssText =
        "display:flex; justify-content:space-between; align-items:center; gap:8px;";
      row.innerHTML = `
        <div>
          ${getElementBadgeHtml(sk.element)}
          <strong>${sk.name}</strong>
          <div class="sub-text" style="margin:2px 0 0 0; font-size:0.76rem;">${sk.description || ""}</div>
        </div>
        <button class="btn btn-small ${isSelected ? "btn-danger" : "btn-primary"}">
          ${isSelected ? "外す" : "セット"}
        </button>
      `;

      row.querySelector("button")?.addEventListener("click", () => {
        if (isSelected) {
          if (loadout.selectedSkills.length <= 1) {
            alert("最低1つの技が必要です。");
            return;
          }
          loadout.selectedSkills = loadout.selectedSkills.filter(id => id !== sId);
        } else {
          if (loadout.selectedSkills.length >= 4) {
            alert("セットできる技は最大4つまでです。");
            return;
          }
          loadout.selectedSkills.push(sId);
        }
        persistSaveData();
        if (onUpdated) onUpdated();
        openSkillSelectModal(charMaster, onUpdated);
      });

      bodyEl.appendChild(row);
    }
  });
}
