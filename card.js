// ==========================================
// card.js : カードマスター・白紙カード防止解決・同一カード重ね(スタック)・10枚ページング・検索フィルター
// ==========================================

import { getElementBadgeHtml } from "./character.js";

export const CARD_RARITIES = ["N", "R", "SR", "SSR", "UR"];

export const STAT_LABELS = {
  physAtk: "物攻",
  specAtk: "特攻",
  physDef: "物防",
  specDef: "特防",
  speed: "速度"
};

export const CARD_MASTER_LIST = [
  {
    cardId: "c_fire_blade",
    name: "紅蓮の刃印",
    rarity: "N",
    element: "fire",
    plus: { physAtk: 1.18 },
    minus: { physDef: 0.92 }
  },
  {
    cardId: "c_aqua_mind",
    name: "蒼水の魔導符",
    rarity: "N",
    element: "water",
    plus: { specAtk: 1.18 },
    minus: { specDef: 0.92 }
  },
  {
    cardId: "c_wind_step",
    name: "疾風の脚印",
    rarity: "N",
    element: "wind",
    plus: { speed: 10 },
    minus: { physAtk: 0.94 }
  },
  {
    cardId: "c_iron_shell",
    name: "鋼鉄の守護符",
    rarity: "N",
    element: "none",
    plus: { physDef: 1.2 },
    minus: { speed: -5 }
  },
  {
    cardId: "c_mystic_barrier",
    name: "結界の護符",
    rarity: "N",
    element: "light",
    plus: { specDef: 1.2 },
    minus: { physAtk: 0.93 }
  },
  {
    cardId: "c_blaze_roar",
    name: "業火の咆哮",
    rarity: "R",
    element: "fire",
    plus: { physAtk: 1.28 },
    minus: { specDef: 0.88 }
  },
  {
    cardId: "c_tidal_wave",
    name: "深淵の潮流",
    rarity: "R",
    element: "water",
    plus: { specAtk: 1.28 },
    minus: { physDef: 0.88 }
  },
  {
    cardId: "c_gale_wings",
    name: "烈風の翼印",
    rarity: "R",
    element: "wind",
    plus: { speed: 16 },
    minus: { physDef: 0.9 }
  },
  {
    cardId: "c_holy_aegis",
    name: "聖光のイージス",
    rarity: "R",
    element: "light",
    plus: { physDef: 1.3 },
    minus: { speed: -7 }
  },
  {
    cardId: "c_shadow_pact",
    name: "影の代償契約",
    rarity: "SR",
    element: "dark",
    plus: { physAtk: 1.38 },
    minus: { physDef: 0.82 }
  },
  {
    cardId: "c_astral_prism",
    name: "星屑の魔導陣",
    rarity: "SR",
    element: "light",
    plus: { specAtk: 1.38 },
    minus: { specDef: 0.82 }
  },
  {
    cardId: "c_tempest_core",
    name: "暴風核の加速",
    rarity: "SR",
    element: "wind",
    plus: { speed: 24 },
    minus: { specDef: 0.85 }
  },
  {
    cardId: "c_dragon_heart",
    name: "竜王の覇気",
    rarity: "SSR",
    element: "fire",
    plus: { physAtk: 1.48 },
    minus: { speed: -10 }
  },
  {
    cardId: "c_abyssal_crown",
    name: "深海神の王冠",
    rarity: "SSR",
    element: "water",
    plus: { specAtk: 1.48 },
    minus: { physAtk: 0.8 }
  },
  {
    cardId: "c_omega_rainbow",
    name: "創世の虹印・極",
    rarity: "UR",
    element: "light",
    plus: { physAtk: 1.58, specAtk: 1.58 },
    minus: { physDef: 0.78 }
  },
  {
    cardId: "c_void_sovereign",
    name: "虚無の覇王印・極",
    rarity: "UR",
    element: "dark",
    plus: { specAtk: 1.6, speed: 28 },
    minus: { specDef: 0.75 }
  }
];

const CARD_MASTER_MAP = new Map(CARD_MASTER_LIST.map(c => [c.cardId, c]));

/**
 * カードインスタンスまたはIDを解決し、絶対に空欄（白紙）にならない完全なカードオブジェクトを返す
 */
export function resolveCard(cardOrId) {
  if (!cardOrId) return null;

  if (typeof cardOrId === "string") {
    const m = CARD_MASTER_MAP.get(cardOrId);
    if (!m) return null;
    return {
      ...m,
      plusText: formatCardEffectText(m.plus, true),
      minusText: formatCardEffectText(m.minus, false)
    };
  }

  const master = CARD_MASTER_MAP.get(cardOrId.cardId || cardOrId.id) || null;
  const rarity = CARD_RARITIES.includes(cardOrId.rarity)
    ? cardOrId.rarity
    : master?.rarity || "N";
  const element = cardOrId.element || master?.element || "none";
  const name = (cardOrId.name && String(cardOrId.name).trim()) || master?.name || `${rarity}戦術カード`;

  let plus = cardOrId.plus && Object.keys(cardOrId.plus).length > 0 ? cardOrId.plus : master?.plus;
  let minus =
    cardOrId.minus && Object.keys(cardOrId.minus).length > 0 ? cardOrId.minus : master?.minus;

  // 万が一どちらの効果も空オブジェクトだった場合の安全フォールバック
  if (!plus || Object.keys(plus).length === 0) {
    plus = { physAtk: 1.15 };
  }
  if (!minus || Object.keys(minus).length === 0) {
    minus = { speed: -3 };
  }

  return {
    ...master,
    ...cardOrId,
    name,
    rarity,
    element,
    plus,
    minus,
    plusText: formatCardEffectText(plus, true),
    minusText: formatCardEffectText(minus, false)
  };
}

/**
 * 効果オブジェクトを日本語テキストへ整形
 */
export function formatCardEffectText(modObj, isPlus = true) {
  if (!modObj || typeof modObj !== "object") {
    return isPlus ? "全能力微増" : "反動なし";
  }

  // { stat, value, isMultiplier } 形式への対応
  if (modObj.stat && typeof modObj.value === "number") {
    const label = STAT_LABELS[modObj.stat] || modObj.stat;
    if (modObj.stat === "speed") {
      return `${label} ${modObj.value >= 0 ? `+${modObj.value}` : modObj.value}`;
    }
    const pct = Math.round((modObj.value - 1) * 100);
    return `${label} ${pct >= 0 ? `+${pct}%` : `${pct}%`} (×${modObj.value})`;
  }

  const parts = [];
  for (const [stat, val] of Object.entries(modObj)) {
    if (typeof val !== "number") continue;
    const label = STAT_LABELS[stat] || stat;
    if (stat === "speed") {
      parts.push(`${label}${val >= 0 ? `+${val}` : val}`);
    } else {
      const pct = Math.round((val - 1) * 100);
      parts.push(`${label}${pct >= 0 ? `+${pct}%` : `${pct}%`}`);
    }
  }
  return parts.length > 0 ? parts.join(" / ") : isPlus ? "攻撃強化" : "防御低下";
}

/**
 * 同一種類のカード判定用キーを生成
 */
export function getCardGroupKey(cardInst) {
  const rc = resolveCard(cardInst);
  if (!rc) return "unknown";
  return `${rc.name}|${rc.rarity}|${rc.element}|${JSON.stringify(rc.plus)}|${JSON.stringify(rc.minus)}`;
}

/**
 * カード配列を「同一種類のカード束（スタック）」へまとめる
 */
export function groupCardsIntoStacks(cardList = []) {
  const map = new Map();
  for (const cInst of cardList) {
    const rc = resolveCard(cInst);
    if (!rc) continue;
    const key = getCardGroupKey(cInst);
    if (!map.has(key)) {
      map.set(key, {
        groupKey: key,
        representative: cInst,
        resolved: rc,
        items: []
      });
    }
    map.get(key).items.push(cInst);
  }
  return Array.from(map.values());
}

/**
 * 10枚ごとのページネーションヘルパー
 */
export function paginateItems(items = [], requestedPage = 1, pageSize = 10) {
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const currentPage = Math.min(Math.max(1, requestedPage), totalPages);
  const startIdx = (currentPage - 1) * pageSize;
  const slice = items.slice(startIdx, startIdx + pageSize);
  return {
    slice,
    currentPage,
    totalPages,
    totalItems
  };
}

/**
 * レア度・属性・プラス効果・マイナス効果・キーワードによるカード絞り込み
 */
export function filterCardStacks(
  stacks,
  { keyword = "", rarity = "ALL", element = "ALL", plusStat = "ALL", minusStat = "ALL" } = {}
) {
  const kw = keyword.trim().toLowerCase();
  return stacks.filter(st => {
    const rc = st.resolved;
    if (!rc) return false;
    if (rarity !== "ALL" && rc.rarity !== rarity) return false;
    if (element !== "ALL" && rc.element !== element) return false;

    if (plusStat !== "ALL") {
      const hasPlus =
        rc.plus && (rc.plus.stat === plusStat || typeof rc.plus[plusStat] === "number");
      if (!hasPlus) return false;
    }

    if (minusStat !== "ALL") {
      const hasMinus =
        rc.minus && (rc.minus.stat === minusStat || typeof rc.minus[minusStat] === "number");
      if (!hasMinus) return false;
    }

    if (kw) {
      const hay = `${rc.name} ${rc.plusText} ${rc.minusText}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }

    return true;
  });
}

/**
 * TCGカードDOM要素を生成（スタック枚数バッジ・レアリティ装飾付き）
 */
export function createCardElement(cardInst, { stackCount = 1 } = {}) {
  const rc = resolveCard(cardInst) || {
    name: "戦術の刻印",
    rarity: "N",
    element: "none",
    plusText: "物攻+15%",
    minusText: "速度-3"
  };

  const el = document.createElement("div");
  el.className = `tcg-card rarity-${rc.rarity}${stackCount > 1 ? " is-stacked" : ""}`;
  el.dataset.rarity = rc.rarity;
  if (cardInst?.uid) {
    el.dataset.cardUid = cardInst.uid;
  }

  el.innerHTML = `
    <div class="card-header">
      <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
        ${getElementBadgeHtml(rc.element)}${rc.name}
      </span>
      <span class="card-rarity">${rc.rarity}</span>
    </div>
    ${stackCount > 1 ? `<div class="card-stack-badge">×${stackCount}枚</div>` : ""}
    <div>
      <div class="card-plus">▲ ${rc.plusText}</div>
      <div class="card-minus">▼ ${rc.minusText}</div>
    </div>
    <div class="card-footer">
      <span>属性: ${rc.element.toUpperCase()}</span>
      <span>${stackCount > 1 ? `所持 ${stackCount}枚` : "SINGLE"}</span>
    </div>
  `;

  return el;
}

/**
 * パック・報酬用の新規カードインスタンス生成（絶対に白紙にならない完全データ保証）
 */
export function generateRandomCardInstance({ forceMinRarity = null, luckLevel = 0 } = {}) {
  const minIdx = forceMinRarity ? Math.max(0, CARD_RARITIES.indexOf(forceMinRarity)) : 0;
  const roll = Math.random() * 100 + luckLevel * 3.5;

  let rarity = "N";
  if (roll > 95) rarity = "UR";
  else if (roll > 84) rarity = "SSR";
  else if (roll > 62) rarity = "SR";
  else if (roll > 32) rarity = "R";

  if (CARD_RARITIES.indexOf(rarity) < minIdx) {
    rarity = CARD_RARITIES[minIdx];
  }

  const sameRarityPool = CARD_MASTER_LIST.filter(c => c.rarity === rarity);
  const pool = sameRarityPool.length > 0 ? sameRarityPool : CARD_MASTER_LIST;
  const template = pool[Math.floor(Math.random() * pool.length)];

  return {
    uid: `card_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    cardId: template.cardId,
    name: template.name,
    rarity: template.rarity,
    element: template.element,
    plus: { ...template.plus },
    minus: { ...template.minus }
  };
}
