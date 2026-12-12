// ==========================================
// card.js : カード生成・負乗算（マイナスかけ算）解決・UI描画・スタック＆ページング
// ==========================================

const RARITY_WEIGHTS = [
  { rarity: "N", weight: 45 },
  { rarity: "R", weight: 30 },
  { rarity: "SR", weight: 15 },
  { rarity: "SSR", weight: 7 },
  { rarity: "UR", weight: 2.2 },
  { rarity: "LR", weight: 0.6 },
  { rarity: "MYTHIC", weight: 0.2 }
];

const RARITY_POWER_MULT = {
  N: 1.0,
  R: 1.15,
  SR: 1.32,
  SSR: 1.5,
  UR: 1.72,
  LR: 1.95,
  MYTHIC: 2.25
};

const STAT_LABELS = {
  physAtk: "物攻",
  specAtk: "特攻",
  physDef: "物防",
  specDef: "特防",
  speed: "速度"
};

const ELEMENTS = ["fire", "water", "wind", "light", "dark", "none"];

const ELEMENT_ICONS = {
  fire: "🔥",
  water: "💧",
  wind: "🍃",
  light: "✨",
  dark: "🌑",
  none: "⚪"
};

const CARD_NAME_PREFIXES = [
  "逆転の", "禁忌の", "双刃の", "深淵の", "狂気の",
  "背理の", "虚無の", "混沌の", "反転する", "歪曲の"
];

const CARD_NAME_CORES = [
  "契約書", "魔導書", "刻印", "天秤", "歯車",
  "結晶", "紋章", "聖杯", "呪印", "鏡像"
];

function rollRarity(forceMinRarity = null, luckLevel = 0) {
  const order = ["N", "R", "SR", "SSR", "UR", "LR", "MYTHIC"];
  const minIdx = forceMinRarity ? Math.max(0, order.indexOf(forceMinRarity)) : 0;

  const adjusted = RARITY_WEIGHTS.map((item, idx) => {
    if (idx < minIdx) return { ...item, weight: 0 };
    const bonus = idx >= 2 ? 1 + luckLevel * 0.18 : 1;
    return { ...item, weight: item.weight * bonus };
  });

  const total = adjusted.reduce((s, it) => s + it.weight, 0);
  let r = Math.random() * total;
  for (const it of adjusted) {
    if (r < it.weight) return it.rarity;
    r -= it.weight;
  }
  return forceMinRarity || "N";
}

export function generateRandomCardInstance({ forceMinRarity = null, luckLevel = 0 } = {}) {
  const rarity = rollRarity(forceMinRarity, luckLevel);
  const pMult = RARITY_POWER_MULT[rarity] || 1.0;
  const element = ELEMENTS[Math.floor(Math.random() * ELEMENTS.length)];

  const statKeys = ["physAtk", "specAtk", "physDef", "specDef", "speed"];
  const plusStat = statKeys[Math.floor(Math.random() * statKeys.length)];

  // マイナス効果は別のステータス（または同ステータス）の負乗算（かけ算）にする
  const minusCandidates = statKeys.filter(k => k !== plusStat);
  const minusStat = minusCandidates[Math.floor(Math.random() * minusCandidates.length)];

  // プラス効果（乗算倍率または速度加算）
  const plusVal =
    plusStat === "speed"
      ? Math.round(5 * pMult)
      : Number((1.15 + (pMult - 1) * 0.45).toFixed(2));

  // マイナス効果（必ず負のかけ算倍率：-0.65 〜 -0.88）
  // 1枚だと 0.65〜0.88倍に減少するが、2枚以上重なると (-0.75) × (-0.80) = +0.60 のように正へ反転！
  const rawNeg = -(0.68 + Math.random() * 0.18);
  const minusVal = Number(rawNeg.toFixed(2));

  const prefix = CARD_NAME_PREFIXES[Math.floor(Math.random() * CARD_NAME_PREFIXES.length)];
  const core = CARD_NAME_CORES[Math.floor(Math.random() * CARD_NAME_CORES.length)];

  return {
    uid: `card_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    name: `${prefix}${STAT_LABELS[plusStat]}${core}`,
    rarity,
    element,
    plus: { [plusStat]: plusVal },
    minus: { [minusStat]: minusVal }
  };
}

/**
 * カードインスタンスを正規化（古いデータのマイナス効果も負乗算へ自動変換）
 */
export function resolveCard(cardInst) {
  if (!cardInst) return null;

  const plus = {};
  if (cardInst.plus && typeof cardInst.plus === "object") {
    if (cardInst.plus.stat && typeof cardInst.plus.value === "number") {
      plus[cardInst.plus.stat] = cardInst.plus.value;
    } else {
      for (const [k, v] of Object.entries(cardInst.plus)) {
        if (typeof v === "number") plus[k] = v;
      }
    }
  }
  if (Object.keys(plus).length === 0) {
    plus.physAtk = 1.2;
  }

  const minus = {};
  if (cardInst.minus && typeof cardInst.minus === "object") {
    if (cardInst.minus.stat && typeof cardInst.minus.value === "number") {
      const k = cardInst.minus.stat.replace(/^mul_/, "");
      const v = cardInst.minus.value;
      minus[k] = v > -1 && v < 0 ? v : -0.75;
    } else {
      for (const [rawK, rawV] of Object.entries(cardInst.minus)) {
        if (typeof rawV !== "number") continue;
        const k = rawK.replace(/^mul_/, "");
        // 旧データで -3 のような固定値減算だった場合も、負乗算（-0.75倍）へ自動変換
        if (rawV <= -1 || rawV >= 0) {
          minus[k] = -0.75;
        } else {
          minus[k] = Number(rawV.toFixed(2));
        }
      }
    }
  }
  if (Object.keys(minus).length === 0) {
    minus.speed = -0.75;
  }

  const plusTexts = Object.entries(plus).map(([k, v]) => {
    const label = STAT_LABELS[k] || k;
    return k === "speed" ? `${label} +${v}` : `${label} ×${v}`;
  });

  const minusTexts = Object.entries(minus).map(([k, v]) => {
    const label = STAT_LABELS[k] || k;
    return `${label} × (${v})`;
  });

  return {
    ...cardInst,
    name: cardInst.name || "反転の魔導札",
    rarity: cardInst.rarity || "N",
    element: cardInst.element || "none",
    plus,
    minus,
    plusText: plusTexts.join(" / "),
    minusText: minusTexts.join(" / ")
  };
}

export function createCardElement(cardInst, { stackCount = 1 } = {}) {
  const rc = resolveCard(cardInst);
  const el = document.createElement("div");
  el.className = `tcg-card rarity-${(rc?.rarity || "N").toLowerCase()}`;

  if (!rc) {
    el.textContent = "カードデータなし";
    return el;
  }

  const elemIcon = ELEMENT_ICONS[rc.element] || "⚪";

  el.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:4px; margin-bottom:4px;">
      <span style="font-size:0.78rem; font-weight:700;">${elemIcon} ${rc.name}</span>
      <span class="card-rarity">${rc.rarity}</span>
    </div>
    <div style="font-size:0.73rem; color:#6ee7b7; background:rgba(16,185,129,0.14); padding:3px 6px; border-radius:5px; margin-bottom:4px;">
      ▲ <strong>${rc.plusText}</strong>
    </div>
    <div style="font-size:0.73rem; color:#fda4af; background:rgba(244,63,94,0.16); border:1px dashed rgba(251,113,133,0.45); padding:3px 6px; border-radius:5px;">
      ▼ 負乗算: <strong>${rc.minusText}</strong>
    </div>
    ${
      stackCount > 1
        ? `<div style="margin-top:4px; text-align:right; font-size:0.7rem; color:#fde047; font-weight:700;">所持束: ×${stackCount}枚</div>`
        : ""
    }
  `;

  return el;
}

export function groupCardsIntoStacks(cards = []) {
  const map = new Map();
  for (const c of cards) {
    const rc = resolveCard(c);
    if (!rc) continue;
    const key = `${rc.name}|${rc.rarity}|${rc.element}|${rc.plusText}|${rc.minusText}`;
    if (!map.has(key)) {
      map.set(key, {
        key,
        representative: c,
        resolved: rc,
        items: []
      });
    }
    map.get(key).items.push(c);
  }
  return Array.from(map.values());
}

export function paginateItems(items = [], page = 1, perPage = 10) {
  const totalPages = Math.max(1, Math.ceil(items.length / perPage));
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const start = (currentPage - 1) * perPage;
  return {
    slice: items.slice(start, start + perPage),
    currentPage,
    totalPages
  };
}

export function filterCardStacks(stacks = [], filter = {}) {
  const kw = (filter.keyword || "").trim().toLowerCase();
  const rar = filter.rarity || "ALL";
  const elem = filter.element || "ALL";
  const plusStat = filter.plusStat || "ALL";
  const minusStat = filter.minusStat || "ALL";

  return stacks.filter(st => {
    const rc = st.resolved;
    if (!rc) return false;
    if (rar !== "ALL" && rc.rarity !== rar) return false;
    if (elem !== "ALL" && rc.element !== elem) return false;
    if (plusStat !== "ALL" && !(plusStat in rc.plus)) return false;
    if (minusStat !== "ALL" && !(minusStat in rc.minus)) return false;
    if (kw) {
      const hay = `${rc.name} ${rc.plusText} ${rc.minusText}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });
}
