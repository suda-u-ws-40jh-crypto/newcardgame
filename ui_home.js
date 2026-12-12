// ==========================================
// ui_home.js : 拠点出撃準備画面
// 左端：ステージ一覧 ／ 中央上：パーティー編成 ／ 中央下：ショップ ／ 右側：キャラ解放・カード倉庫・カード合成
// ==========================================

import {
  appState,
  EQUIP_SLOT_KEYS,
  persistSaveData,
  getAllEquippedCardUids,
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
  resolveCard,
  createCardElement
} from "./card.js";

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

// 拠点画面内のUIローカル状態（倉庫フィルター・合成選択UID）
const homeLocalState = {
  warehouseRarityFilter: "ALL",
  warehouseEquipFilter: "ALL",
  fusionBaseUid: null,
  fusionMaterialUid: null
};

const RARITY_ORDER = ["N", "R", "SR", "SSR", "UR"];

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

  const unlockedAllies = roster.filter(c =>
    (saveData.unlockedAllyIds || []).includes(c.id || c.allyId)
  );
  const lockedAllies = roster.filter(
    c => !(saveData.unlockedAllyIds || []).includes(c.id || c.allyId)
  );

  const consumeLimit = getCurrentTurnConsumeLimit();
  const packCount = getCurrentPackDrawCount();
  const socketMax = getMaxSocketsPerEquipment();
  const luckLv = saveData.upgrades?.luckLevel || 0;

  const equippedSet = new Set(getAllEquippedCardUids());
  const ownedCards = saveData.ownedCards || [];

  // 合成選択UIDの整合性チェック（売却・消費・装備された場合はクリア）
  if (
    homeLocalState.fusionBaseUid &&
    (!ownedCards.some(c => c.uid === homeLocalState.fusionBaseUid) ||
      equippedSet.has(homeLocalState.fusionBaseUid))
  ) {
    homeLocalState.fusionBaseUid = null;
  }
  if (
    homeLocalState.fusionMaterialUid &&
    (!ownedCards.some(c => c.uid === homeLocalState.fusionMaterialUid) ||
      equippedSet.has(homeLocalState.fusionMaterialUid) ||
      homeLocalState.fusionMaterialUid === homeLocalState.fusionBaseUid)
  ) {
    homeLocalState.fusionMaterialUid = null;
  }

  const fusionCandidates = ownedCards.filter(c => !equippedSet.has(c.uid));
  const baseCardInst = ownedCards.find(c => c.uid === homeLocalState.fusionBaseUid) || null;
  const matCardInst = ownedCards.find(c => c.uid === homeLocalState.fusionMaterialUid) || null;
  const previewFusedInst =
    baseCardInst && matCardInst ? buildFusedCardInstance(baseCardInst, matCardInst) : null;

  const baseResolved = resolveCard(baseCardInst);
  const fusionCost = baseResolved
    ? (RARITY_ORDER.indexOf(baseResolved.rarity) + 1) * 90
    : 100;

  root.innerHTML = `
    <div class="home-workspace">
      <!-- ==========================================
           1. 左端：ステージ一覧
           ========================================== -->
      <aside class="home-left-col">
        ${
          hasSuspended
            ? `
          <div class="panel" style="border-color:#f59e0b; background:linear-gradient(135deg, rgba(45, 32, 16, 0.95), rgba(20, 26, 48, 0.97));">
            <strong style="color:#fde047;">⏸ 中断中の探索あり</strong>
            <div class="sub-text" style="margin:3px 0 8px 0;">
              ${saveData.suspendedRun.runState.battleState?.stageName || "探索"}（WAVE ${saveData.suspendedRun.runState.battleState?.waveNumber || 1}）
            </div>
            <div style="display:flex; gap:6px;">
              <button class="btn btn-accent btn-small" id="btn-home-resume" style="flex:1;">再開</button>
              <button class="btn btn-danger btn-small" id="btn-home-discard-suspend">破棄</button>
            </div>
          </div>
        `
            : ""
        }

        <div class="panel">
          <div class="section-header">
            <div>
              <h3>🗺️ ステージ一覧</h3>
              <p class="sub-text" style="margin:0;">出撃先を選択してください</p>
            </div>
          </div>

          <button class="btn btn-accent" id="btn-home-endless" style="width:100%; margin-bottom:10px;">
            ♾️ エンドレス深淵出撃<br>
            <span style="font-size:0.72rem; font-weight:600;">（ノーマル3T / ハード1T 選択）</span>
          </button>

          <div class="home-stage-list">
            ${stages
              .map(st => {
                const isCleared = (saveData.clearedStageIds || []).includes(st.id);
                const isOneTurn = st.maxTurns === 1;
                return `
                  <div class="detail-chip" style="margin:0; ${
                    isOneTurn
                      ? "border-color: rgba(244, 63, 94, 0.65); background: linear-gradient(160deg, rgba(45, 19, 36, 0.92), rgba(16, 24, 44, 0.96));"
                      : ""
                  }">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:4px; flex-wrap:wrap;">
                      <strong style="font-size:0.9rem;">${st.name}</strong>
                      ${
                        isCleared
                          ? `<span class="socket-pill" style="background:rgba(16,185,129,0.25); color:#6ee7b7; border-color:#10b981;">✓ CLEAR</span>`
                          : ""
                      }
                    </div>
                    <div style="margin:5px 0; display:flex; gap:4px; flex-wrap:wrap;">
                      <span class="socket-pill">全${st.totalWaves}WAVE</span>
                      <span class="socket-pill" style="${
                        isOneTurn
                          ? "background:rgba(244,63,94,0.28); color:#fda4af; border-color:#f43f5e;"
                          : "background:rgba(56,189,248,0.22); color:#7dd3fc;"
                      }">
                        ⏳ ${st.maxTurns}ターン
                      </span>
                    </div>
                    <p class="sub-text" style="font-size:0.74rem; margin-bottom:7px;">${st.description}</p>
                    <button class="btn ${isOneTurn ? "btn-danger" : "btn-primary"} btn-small btn-launch-stage"
                            data-stage-id="${st.id}"
                            style="width:100%;">
                      ⚔️ このステージに出撃
                    </button>
                  </div>
                `;
              })
              .join("")}
          </div>
        </div>
      </aside>

      <!-- ==========================================
           2. 中央エリア：上（パーティー編成）＋ 下（ショップ）
           ========================================== -->
      <section class="home-center-col">
        <!-- 中央上：パーティー編成＆装備・技カスタマイズ -->
        <div class="panel home-center-top">
          <div class="section-header">
            <div>
              <h3>👥 パーティー編成（最大3名）・技＆装備セット</h3>
              <p class="sub-text" style="margin:0;">解放済みメンバーから出撃パーティー（最大3名）を編成し、技・4部位装備・カード枠を設定します。</p>
            </div>
            <span class="socket-pill">出撃編成中：${partyAllies.length} / 3 名</span>
          </div>

          <!-- 解放済みキャラのパーティー入れ替え＆技変更グリッド -->
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(225px, 1fr)); gap:8px; margin-bottom:10px;">
            ${unlockedAllies
              .map(char => {
                const allyId = char.id || char.allyId;
                const inParty = (saveData.partyAllyIds || []).includes(allyId);
                const loadout = saveData.allyLoadouts?.[allyId] || {};
                const selectedSkills = loadout.selectedSkills || char.defaultSkills || [];
                const skillNames = selectedSkills
                  .map(sId => getSkillMaster(sId)?.name || sId)
                  .join(" / ");

                return `
                  <div class="detail-chip" style="margin:0; ${inParty ? "border-color:#38bdf8; background:linear-gradient(165deg, rgba(24,42,82,0.95), rgba(14,22,42,0.98));" : ""}">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:4px;">
                      <div>
                        ${getElementBadgeHtml(char.element)}
                        <strong>${char.name}</strong>
                        ${getRoleBadgeHtml(char.role)}
                      </div>
                      ${
                        inParty
                          ? `<span class="socket-pill" style="background:rgba(56,189,248,0.28); color:#7dd3fc;">出撃中</span>`
                          : `<span class="socket-pill" style="opacity:0.65;">待機中</span>`
                      }
                    </div>
                    <div class="sub-text" style="font-size:0.72rem; margin-top:4px;">
                      HP:${char.baseStats?.maxHp} ｜ 物攻:${char.baseStats?.physAtk} / 特攻:${char.baseStats?.specAtk} ｜ 速度:${char.baseStats?.speed}
                    </div>
                    <div class="sub-text" style="font-size:0.72rem; color:#cbd5e1; margin-top:3px;">
                      <strong>技:</strong> ${skillNames}
                    </div>
                    <div style="display:flex; gap:6px; margin-top:7px; flex-wrap:wrap;">
                      <button class="btn btn-small ${inParty ? "btn-danger" : "btn-primary"} btn-toggle-party" data-ally="${allyId}">
                        ${inParty ? "編成から外す" : "パーティーに入れる"}
                      </button>
                      <button class="btn btn-small btn-secondary btn-edit-skills" data-ally="${allyId}">
                        技変更 (4枠)
                      </button>
                    </div>
                  </div>
                `;
              })
              .join("")}
          </div>

          <!-- 出撃メンバーの4部位装備＆カード枠選択 -->
          <div style="border-top:1px solid rgba(148, 163, 184, 0.18); padding-top:8px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
              <strong style="font-size:0.86rem; color:#a5b4fc;">🛡️ 出撃メンバーの4部位装備＆カード枠設定</strong>
              <span class="sub-text" style="margin:0;">所持装備：${(saveData.ownedEquipments || []).length}個</span>
            </div>
            <div id="home-party-gear-editor"></div>
          </div>
        </div>

        <!-- 中央下：ショップ（カードパック購入・装備ボックス・拠点研究強化） -->
        <div class="panel home-center-bottom">
          <div class="section-header">
            <div>
              <h3>🏪 拠点ショップ＆研究工房</h3>
              <p class="sub-text" style="margin:0;">ゴールドを消費してカードパックや装備を購入、または探索能力を強化します。</p>
            </div>
            <span class="socket-pill" style="background:rgba(245,158,11,0.22); color:#fde047; border-color:#f59e0b;">
              💰 所持ゴールド：<strong>${saveData.gold || 0} G</strong>
            </span>
          </div>

          <div class="home-shop-grid">
            <!-- 商品1：スタンダードカードパック -->
            <div class="detail-chip" style="margin:0; border-color:rgba(56,189,248,0.45);">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <strong>🃏 スタンダードパック (${packCount}枚)</strong>
                <span class="card-rarity">PACK</span>
              </div>
              <p class="sub-text" style="font-size:0.75rem;">ランダムな効果カードを${packCount}枚獲得します。</p>
              <button class="btn btn-small btn-primary btn-shop-buy-pack" data-tier="normal" data-cost="120" style="width:100%; margin-top:4px;">
                購入して開封する（120 G）
              </button>
            </div>

            <!-- 商品2：ハイレア確定パック -->
            <div class="detail-chip" style="margin:0; border-color:rgba(250,204,21,0.55);">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <strong>✨ ハイレア確定パック (${packCount}枚)</strong>
                <span class="card-rarity" style="color:#fde047;">SR+</span>
              </div>
              <p class="sub-text" style="font-size:0.75rem;">SR以上の高レアリティカードが必ず1枚以上封入されます。</p>
              <button class="btn btn-small btn-accent btn-shop-buy-pack" data-tier="high" data-cost="320" style="width:100%; margin-top:4px;">
                購入して開封する（320 G）
              </button>
            </div>

            <!-- 商品3：ランダム装備ボックス -->
            <div class="detail-chip" style="margin:0; border-color:rgba(192,132,252,0.45);">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <strong>🗡️ 武具・装飾品ボックス</strong>
                <span class="card-rarity">GEAR</span>
              </div>
              <p class="sub-text" style="font-size:0.75rem;">武器・兜・首飾り・指輪のいずれか1つをランダム獲得します。</p>
              <button class="btn btn-small btn-primary btn-shop-buy-gear" data-cost="200" style="width:100%; margin-top:4px;">
                装備を購入する（200 G）
              </button>
            </div>

            <!-- 強化1：1ターン手札消費上限 -->
            <div class="detail-chip" style="margin:0;">
              <strong>⚡ 1T手札消費上限 UP</strong>
              <div class="sub-text" style="font-size:0.75rem;">現在：1人あたり <strong>${consumeLimit}枚</strong></div>
              <button class="btn btn-small btn-secondary btn-upgrade" data-upg="consumeLimitLevel" style="width:100%; margin-top:4px;">
                強化する（${150 * ((saveData.upgrades?.consumeLimitLevel || 0) + 1)} G）
              </button>
            </div>

            <!-- 強化2：WAVE報酬パック枚数 -->
            <div class="detail-chip" style="margin:0;">
              <strong>📦 パック開封枚数 UP</strong>
              <div class="sub-text" style="font-size:0.75rem;">現在：1回 <strong>${packCount}枚</strong> 開封</div>
              <button class="btn btn-small btn-secondary btn-upgrade" data-upg="packCountLevel" style="width:100%; margin-top:4px;">
                強化する（${180 * ((saveData.upgrades?.packCountLevel || 0) + 1)} G）
              </button>
            </div>

            <!-- 強化3：装備カードスロット上限 -->
            <div class="detail-chip" style="margin:0;">
              <strong>💎 装備カード枠上限 UP</strong>
              <div class="sub-text" style="font-size:0.75rem;">現在：1装備 <strong>${socketMax}枠</strong></div>
              <button class="btn btn-small btn-secondary btn-upgrade" data-upg="socketLevel" style="width:100%; margin-top:4px;">
                強化する（${220 * ((saveData.upgrades?.socketLevel || 0) + 1)} G）
              </button>
            </div>

            <!-- 強化4：レア排出幸運度 -->
            <div class="detail-chip" style="margin:0;">
              <strong>🍀 レア排出幸運度 UP</strong>
              <div class="sub-text" style="font-size:0.75rem;">現在：Lv.<strong>${luckLv}</strong></div>
              <button class="btn btn-small btn-secondary btn-upgrade" data-upg="luckLevel" style="width:100%; margin-top:4px;">
                強化する（${160 * (luckLv + 1)} G）
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- ==========================================
           3. 右側：キャラクター解放 ・ カード倉庫 ・ カード合成
           ========================================== -->
      <aside class="home-right-col">
        <!-- 3-A. キャラクター解放 -->
        <div class="panel">
          <div class="section-header">
            <div>
              <h3>🔓 キャラクター解放</h3>
              <p class="sub-text" style="margin:0;">新たな仲間をスカウトして編成可能にします</p>
            </div>
            <span class="socket-pill">${unlockedAllies.length} / ${roster.length} 解放済</span>
          </div>

          ${
            lockedAllies.length === 0
              ? `<p class="sub-text" style="color:#6ee7b7; margin:4px 0;">✓ すべてのキャラクターが解放済みです！</p>`
              : lockedAllies
                  .map(char => {
                    const allyId = char.id || char.allyId;
                    const cost = char.unlockCost || 200;
                    return `
                      <div class="detail-chip" style="margin-bottom:6px; border-color:rgba(245,158,11,0.4);">
                        <div style="display:flex; justify-content:space-between; align-items:center;">
                          <div>
                            ${getElementBadgeHtml(char.element)}
                            <strong>${char.name}</strong>
                            ${getRoleBadgeHtml(char.role)}
                          </div>
                        </div>
                        <div class="sub-text" style="font-size:0.72rem; margin:4px 0;">
                          HP:${char.baseStats?.maxHp} / 物攻:${char.baseStats?.physAtk} / 特攻:${char.baseStats?.specAtk} / 物防:${char.baseStats?.physDef} / 特防:${char.baseStats?.specDef} / 速度:${char.baseStats?.speed}
                        </div>
                        <button class="btn btn-small btn-accent btn-unlock-ally"
                                data-ally="${allyId}"
                                data-cost="${cost}"
                                style="width:100%;">
                          🔓 仲間に加える（${cost} G）
                        </button>
                      </div>
                    `;
                  })
                  .join("")
          }
        </div>

        <!-- 3-B. カード合成 -->
        <div class="panel">
          <div class="section-header">
            <div>
              <h3>⚗️ カード合成</h3>
              <p class="sub-text" style="margin:0;">2枚の未装備カードを合成してベースカードを強化します</p>
            </div>
          </div>

          <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; margin-bottom:6px;">
            <div>
              <label class="sub-text" style="display:block; font-size:0.72rem;">ベースカード（強化対象）</label>
              <select id="select-fusion-base" style="width:100%; padding:6px; border-radius:6px; background:#0f172a; color:#f8fafc; border:1px solid #475569; font-size:0.78rem;">
                <option value="">-- 選択してください --</option>
                ${fusionCandidates
                  .filter(c => c.uid !== homeLocalState.fusionMaterialUid)
                  .map(c => {
                    const rc = resolveCard(c);
                    return `<option value="${c.uid}" ${c.uid === homeLocalState.fusionBaseUid ? "selected" : ""}>[${rc?.rarity || "N"}] ${rc?.name || c.uid}</option>`;
                  })
                  .join("")}
              </select>
            </div>

            <div>
              <label class="sub-text" style="display:block; font-size:0.72rem;">素材カード（消費）</label>
              <select id="select-fusion-material" style="width:100%; padding:6px; border-radius:6px; background:#0f172a; color:#f8fafc; border:1px solid #475569; font-size:0.78rem;">
                <option value="">-- 選択してください --</option>
                ${fusionCandidates
                  .filter(c => c.uid !== homeLocalState.fusionBaseUid)
                  .map(c => {
                    const rc = resolveCard(c);
                    return `<option value="${c.uid}" ${c.uid === homeLocalState.fusionMaterialUid ? "selected" : ""}>[${rc?.rarity || "N"}] ${rc?.name || c.uid}</option>`;
                  })
                  .join("")}
              </select>
            </div>
          </div>

          <!-- 合成前 vs 合成後 プレビュー -->
          <div id="home-fusion-preview-area"></div>

          <div style="display:flex; gap:6px; margin-top:6px;">
            <button type="button" class="btn btn-small btn-secondary" id="btn-fusion-clear">
              クリア
            </button>
            <button type="button"
                    class="btn btn-small btn-accent"
                    id="btn-fusion-execute"
                    data-cost="${fusionCost}"
                    style="flex:1;"
                    ${!previewFusedInst ? "disabled" : ""}>
              ⚗️ カード合成を実行（${fusionCost} G）
            </button>
          </div>
        </div>

        <!-- 3-C. カード倉庫 -->
        <div class="panel">
          <div class="section-header">
            <div>
              <h3>📦 カード倉庫</h3>
              <p class="sub-text" style="margin:0;">所持カードの確認・合成セット・売却</p>
            </div>
            <span class="socket-pill">総所持：${ownedCards.length} 枚</span>
          </div>

          <!-- 倉庫フィルター -->
          <div style="display:flex; flex-wrap:wrap; gap:4px; margin-bottom:8px;">
            ${["ALL", "N", "R", "SR", "SSR", "UR"]
              .map(rar => {
                const active = homeLocalState.warehouseRarityFilter === rar;
                return `<button type="button" class="btn btn-small ${active ? "btn-primary" : "btn-secondary"} btn-wh-rarity" data-rarity="${rar}">${rar}</button>`;
              })
              .join("")}
            <select id="select-wh-equip-filter" style="margin-left:auto; padding:3px 6px; border-radius:6px; background:#0f172a; color:#f8fafc; border:1px solid #475569; font-size:0.74rem;">
              <option value="ALL" ${homeLocalState.warehouseEquipFilter === "ALL" ? "selected" : ""}>すべて表示</option>
              <option value="UNEQUIPPED" ${homeLocalState.warehouseEquipFilter === "UNEQUIPPED" ? "selected" : ""}>未装備のみ</option>
              <option value="EQUIPPED" ${homeLocalState.warehouseEquipFilter === "EQUIPPED" ? "selected" : ""}>装備中のみ</option>
            </select>
          </div>

          <div class="warehouse-scroll-box">
            <div class="warehouse-cards-grid" id="home-warehouse-cards-grid"></div>
          </div>
        </div>
      </aside>
    </div>
  `;

  // ==========================================
  // 中央上：4部位装備＆カード枠エディタの描画
  // ==========================================
  const gearContainer = root.querySelector("#home-party-gear-editor");
  if (gearContainer) {
    renderPartyGearEditor(gearContainer, partyAllies, () => renderHomeScreen());
  }

  // ==========================================
  // 右側：カード合成プレビューの描画
  // ==========================================
  const fusionPreviewArea = root.querySelector("#home-fusion-preview-area");
  if (fusionPreviewArea) {
    if (!baseCardInst) {
      fusionPreviewArea.innerHTML = `<p class="sub-text" style="text-align:center; padding:8px 0;">倉庫または上のプルダウンからベースと素材を選択してください。</p>`;
    } else {
      fusionPreviewArea.innerHTML = `
        <div class="fusion-mini-grid">
          <div class="fusion-slot-card" id="fusion-before-slot">
            <div class="fusion-compare-label before" style="margin-bottom:4px;">合成前</div>
          </div>
          <div class="fusion-arrow-box">▶▶</div>
          <div class="fusion-slot-card" id="fusion-after-slot">
            <div class="fusion-compare-label after" style="margin-bottom:4px;">
              ${previewFusedInst ? "合成後プレビュー" : "素材未選択"}
            </div>
          </div>
        </div>
      `;
      const beforeSlot = fusionPreviewArea.querySelector("#fusion-before-slot");
      const afterSlot = fusionPreviewArea.querySelector("#fusion-after-slot");
      if (beforeSlot) {
        beforeSlot.appendChild(createCardElement(baseCardInst));
      }
      if (afterSlot) {
        if (previewFusedInst) {
          afterSlot.appendChild(createCardElement(previewFusedInst));
        } else {
          const emptyMsg = document.createElement("div");
          emptyMsg.className = "sub-text";
          emptyMsg.style.cssText = "text-align:center; padding:30px 6px;";
          emptyMsg.textContent = "素材カードを選ぶと強化後のカードが表示されます";
          afterSlot.appendChild(emptyMsg);
        }
      }
    }
  }

  // ==========================================
  // 右側：カード倉庫グリッドの描画
  // ==========================================
  const whGrid = root.querySelector("#home-warehouse-cards-grid");
  if (whGrid) {
    const filteredCards = ownedCards.filter(cInst => {
      const rc = resolveCard(cInst);
      if (!rc) return false;
      if (
        homeLocalState.warehouseRarityFilter !== "ALL" &&
        rc.rarity !== homeLocalState.warehouseRarityFilter
      ) {
        return false;
      }
      const isEq = equippedSet.has(cInst.uid);
      if (homeLocalState.warehouseEquipFilter === "UNEQUIPPED" && isEq) return false;
      if (homeLocalState.warehouseEquipFilter === "EQUIPPED" && !isEq) return false;
      return true;
    });

    if (filteredCards.length === 0) {
      whGrid.innerHTML = `<p class="sub-text" style="grid-column:1/-1; text-align:center; padding:12px 0;">該当するカードがありません。</p>`;
    } else {
      for (const cInst of filteredCards) {
        const rc = resolveCard(cInst);
        const isEq = equippedSet.has(cInst.uid);
        const isBase = homeLocalState.fusionBaseUid === cInst.uid;
        const isMat = homeLocalState.fusionMaterialUid === cInst.uid;

        const wrap = document.createElement("div");
        wrap.style.cssText = "display:flex; flex-direction:column; gap:4px;";

        const cardEl = createCardElement(cInst);
        if (isBase) {
          cardEl.classList.add("consume-checked");
          const tag = document.createElement("div");
          tag.className = "consume-tag";
          tag.textContent = "⚗️ 合成ベース中";
          cardEl.appendChild(tag);
        } else if (isMat) {
          cardEl.classList.add("card-assigned-other");
          const tag = document.createElement("div");
          tag.className = "other-ally-tag";
          tag.textContent = "⚗️ 合成素材中";
          cardEl.appendChild(tag);
        } else if (isEq) {
          const tag = document.createElement("div");
          tag.className = "other-ally-tag";
          tag.textContent = "🛡️ 装備装着中";
          cardEl.appendChild(tag);
        }

        wrap.appendChild(cardEl);

        // 操作ボタン行（未装備なら合成セット・売却が可能）
        const btnRow = document.createElement("div");
        btnRow.style.cssText = "display:flex; gap:3px;";

        if (!isEq) {
          const sellPrice = (RARITY_ORDER.indexOf(rc?.rarity || "N") + 1) * 25;
          btnRow.innerHTML = `
            <button type="button" class="btn btn-small btn-secondary btn-wh-set-base" style="flex:1; padding:3px 4px; font-size:0.68rem;">ベース</button>
            <button type="button" class="btn btn-small btn-secondary btn-wh-set-mat" style="flex:1; padding:3px 4px; font-size:0.68rem;">素材</button>
            <button type="button" class="btn btn-small btn-danger btn-wh-sell" style="padding:3px 6px; font-size:0.68rem;" title="売却して${sellPrice}G獲得">売${sellPrice}G</button>
          `;

          btnRow.querySelector(".btn-wh-set-base")?.addEventListener("click", () => {
            homeLocalState.fusionBaseUid =
              homeLocalState.fusionBaseUid === cInst.uid ? null : cInst.uid;
            if (homeLocalState.fusionMaterialUid === cInst.uid) {
              homeLocalState.fusionMaterialUid = null;
            }
            renderHomeScreen();
          });

          btnRow.querySelector(".btn-wh-set-mat")?.addEventListener("click", () => {
            homeLocalState.fusionMaterialUid =
              homeLocalState.fusionMaterialUid === cInst.uid ? null : cInst.uid;
            if (homeLocalState.fusionBaseUid === cInst.uid) {
              homeLocalState.fusionBaseUid = null;
            }
            renderHomeScreen();
          });

          btnRow.querySelector(".btn-wh-sell")?.addEventListener("click", () => {
            if (saveData.ownedCards.length <= 1) {
              alert("最後の1枚は売却できません。");
              return;
            }
            saveData.ownedCards = saveData.ownedCards.filter(c => c.uid !== cInst.uid);
            saveData.gold = (saveData.gold || 0) + sellPrice;
            persistSaveData();
            renderHomeScreen();
          });
        } else {
          btnRow.innerHTML = `<span class="sub-text" style="font-size:0.68rem; text-align:center; width:100%; margin:0;">装備解除で合成・売却可</span>`;
        }

        wrap.appendChild(btnRow);
        whGrid.appendChild(wrap);
      }
    }
  }

  // ==========================================
  // イベントバインド
  // ==========================================

  // 左端：中断復帰・破棄・エンドレス・ステージ出撃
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

  // 中央上：パーティー編成入れ替え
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

  // 中央上：技変更モーダル
  root.querySelectorAll(".btn-edit-skills").forEach(btn => {
    btn.addEventListener("click", () => {
      const charMaster = findCharacterMaster(btn.dataset.ally);
      if (charMaster) {
        openSkillSelectModal(charMaster, () => renderHomeScreen());
      }
    });
  });

  // 中央下：ショップ（カードパック購入＋連続めくり開封モーダル）
  root.querySelectorAll(".btn-shop-buy-pack").forEach(btn => {
    btn.addEventListener("click", () => {
      const cost = Number(btn.dataset.cost || 120);
      const tier = btn.dataset.tier || "normal";
      if ((saveData.gold || 0) < cost) {
        alert("ゴールドが足りません。");
        return;
      }
      saveData.gold -= cost;
      const drawnCards = generateShopPackCards(packCount, tier, luckLv);
      saveData.ownedCards.push(...drawnCards);
      persistSaveData();
      syncGlobalHeaderStats();

      openModal(
        tier === "high"
          ? `✨ ハイレア確定パック開封！（${drawnCards.length}枚獲得）`
          : `🃏 スタンダードパック開封！（${drawnCards.length}枚獲得）`,
        bodyEl => {
          const grid = document.createElement("div");
          grid.className = "cards-grid";
          drawnCards.forEach((cInst, idx) => {
            const flipWrap = document.createElement("div");
            flipWrap.className = "pack-card-flip-wrapper is-dealing";
            flipWrap.style.setProperty("--deal-idx", String(idx));
            flipWrap.appendChild(createCardElement(cInst));
            grid.appendChild(flipWrap);
          });
          bodyEl.appendChild(grid);
        },
        () => renderHomeScreen()
      );
    });
  });

  // 中央下：ショップ（ランダム装備ボックス購入）
  root.querySelectorAll(".btn-shop-buy-gear").forEach(btn => {
    btn.addEventListener("click", () => {
      const cost = Number(btn.dataset.cost || 200);
      if ((saveData.gold || 0) < cost) {
        alert("ゴールドが足りません。");
        return;
      }
      saveData.gold -= cost;
      const newEquip = generateShopEquipmentInstance(luckLv);
      if (!Array.isArray(saveData.ownedEquipments)) {
        saveData.ownedEquipments = [];
      }
      saveData.ownedEquipments.push(newEquip);
      persistSaveData();
      syncGlobalHeaderStats();
      alert(`「${newEquip.name}（${newEquip.rarity}）」を獲得しました！`);
      renderHomeScreen();
    });
  });

  // 中央下：拠点研究アップグレード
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

  // 右側：キャラクター解放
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

  // 右側：カード合成プルダウン・クリア・実行
  root.querySelector("#select-fusion-base")?.addEventListener("change", e => {
    homeLocalState.fusionBaseUid = e.target.value || null;
    renderHomeScreen();
  });

  root.querySelector("#select-fusion-material")?.addEventListener("change", e => {
    homeLocalState.fusionMaterialUid = e.target.value || null;
    renderHomeScreen();
  });

  root.querySelector("#btn-fusion-clear")?.addEventListener("click", () => {
    homeLocalState.fusionBaseUid = null;
    homeLocalState.fusionMaterialUid = null;
    renderHomeScreen();
  });

  root.querySelector("#btn-fusion-execute")?.addEventListener("click", btn => {
    const cost = Number(btn.currentTarget?.dataset?.cost || 100);
    if (!baseCardInst || !matCardInst || !previewFusedInst) return;
    if ((saveData.gold || 0) < cost) {
      alert("合成に必要なゴールドが足りません。");
      return;
    }

    saveData.gold -= cost;
    // 素材カードを消費し、ベースカードを合成後データへ置き換える
    saveData.ownedCards = saveData.ownedCards
      .filter(c => c.uid !== matCardInst.uid)
      .map(c => (c.uid === baseCardInst.uid ? previewFusedInst : c));

    homeLocalState.fusionMaterialUid = null;
    persistSaveData();
    renderHomeScreen();
  });

  // 右側：倉庫フィルター
  root.querySelectorAll(".btn-wh-rarity").forEach(btn => {
    btn.addEventListener("click", () => {
      homeLocalState.warehouseRarityFilter = btn.dataset.rarity || "ALL";
      renderHomeScreen();
    });
  });

  root.querySelector("#select-wh-equip-filter")?.addEventListener("change", e => {
    homeLocalState.warehouseEquipFilter = e.target.value || "ALL";
    renderHomeScreen();
  });
}

/**
 * 2枚のカードから合成強化後のカードインスタンスを生成
 */
function buildFusedCardInstance(baseInst, matInst) {
  const baseRes = resolveCard(baseInst) || {};
  const matRes = resolveCard(matInst) || {};

  const baseRarIdx = Math.max(0, RARITY_ORDER.indexOf(baseRes.rarity || "N"));
  const matRarIdx = Math.max(0, RARITY_ORDER.indexOf(matRes.rarity || "N"));
  const nextRarIdx = Math.min(
    RARITY_ORDER.length - 1,
    matRarIdx >= baseRarIdx ? baseRarIdx + 1 : baseRarIdx
  );
  const nextRarity = RARITY_ORDER[nextRarIdx];

  const nextFusionLv = (baseInst.fusionLevel || 0) + 1;
  const rawBaseName = (baseRes.name || baseInst.name || "強化カード").replace(/\+\d+$/, "");

  const boostModifier = (modObj, mult) => {
    if (!modObj || typeof modObj !== "object") return modObj;
    const cloned = { ...modObj };
    if (typeof cloned.value === "number") {
      cloned.value = Number((cloned.value * mult).toFixed(2));
    }
    for (const [k, v] of Object.entries(cloned)) {
      if (typeof v === "number" && k !== "value") {
        cloned[k] = k === "speed" ? Math.round(v * mult) : Number((v * mult).toFixed(2));
      }
    }
    return cloned;
  };

  return {
    ...baseInst,
    uid: baseInst.uid,
    name: `${rawBaseName}+${nextFusionLv}`,
    rarity: nextRarity,
    fusionLevel: nextFusionLv,
    plus: boostModifier(baseRes.plus, 1.22),
    minus: baseRes.minus
  };
}

/**
 * ショップパック購入用の新規カード生成
 */
function generateShopPackCards(count, tier = "normal", luckLv = 0) {
  const existing = appState.saveData?.ownedCards || [];
  const samplePool = existing.map(c => resolveCard(c)).filter(Boolean);
  const elements = ["fire", "water", "wind", "light", "dark", "none"];
  const stats = ["physAtk", "specAtk", "physDef", "specDef", "speed"];

  const pickRarity = forceHigh => {
    const roll = Math.random() * 100 + luckLv * 3;
    if (forceHigh) {
      if (roll > 92) return "UR";
      if (roll > 72) return "SSR";
      return "SR";
    }
    if (roll > 96) return "UR";
    if (roll > 86) return "SSR";
    if (roll > 66) return "SR";
    if (roll > 36) return "R";
    return "N";
  };

  const results = [];
  for (let i = 0; i < count; i++) {
    const rarity = pickRarity(tier === "high" && i === 0);
    const uid = `card_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}`;

    if (samplePool.length > 0 && Math.random() < 0.65) {
      const tmpl = samplePool[Math.floor(Math.random() * samplePool.length)];
      results.push({
        uid,
        cardId: tmpl.cardId || tmpl.id,
        name: tmpl.name,
        rarity,
        element: tmpl.element || "none",
        plus: tmpl.plus,
        minus: tmpl.minus
      });
    } else {
      const elem = elements[Math.floor(Math.random() * elements.length)];
      const pStat = stats[Math.floor(Math.random() * stats.length)];
      const mStat = stats[(stats.indexOf(pStat) + 1) % stats.length];
      const rarBonus = 1 + RARITY_ORDER.indexOf(rarity) * 0.14;
      results.push({
        uid,
        name: `${rarity}戦術の刻印`,
        rarity,
        element: elem,
        plus: { [pStat]: pStat === "speed" ? Math.round(8 * rarBonus) : Number((1.2 * rarBonus).toFixed(2)) },
        minus: { [mStat]: mStat === "speed" ? -4 : 0.88 }
      });
    }
  }
  return results;
}

/**
 * ショップ装備ボックス購入用の新規装備生成
 */
function generateShopEquipmentInstance(luckLv = 0) {
  const slots = EQUIP_SLOT_KEYS;
  const slot = slots[Math.floor(Math.random() * slots.length)];
  const elements = ["fire", "water", "wind", "light", "dark", "none"];
  const element = elements[Math.floor(Math.random() * elements.length)];

  const roll = Math.random() * 100 + luckLv * 3;
  const rarity = roll > 94 ? "UR" : roll > 80 ? "SSR" : roll > 55 ? "SR" : roll > 25 ? "R" : "N";
  const mult = 1 + RARITY_ORDER.indexOf(rarity) * 0.35;

  const slotNames = {
    weapon: "聖戦の魔剣",
    helmet: "守護のサークレット",
    necklace: "星詠みの首飾り",
    ring: "覇道の指輪"
  };

  return {
    uid: `eq_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    slot,
    name: `${slotNames[slot] || "精霊の武具"}`,
    rarity,
    element,
    physAtk: slot === "weapon" || slot === "ring" ? Math.round(18 * mult) : Math.round(5 * mult),
    specAtk: slot === "weapon" || slot === "necklace" ? Math.round(18 * mult) : Math.round(5 * mult),
    physDef: slot === "helmet" ? Math.round(16 * mult) : Math.round(6 * mult),
    specDef: slot === "helmet" || slot === "necklace" ? Math.round(16 * mult) : Math.round(6 * mult),
    speed: slot === "ring" ? Math.round(9 * mult) : Math.round(3 * mult),
    socketedCardUids: []
  };
}

/**
 * 技セット編集モーダル（6種から最大4つ選択）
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
