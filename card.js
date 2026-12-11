// ==========================================
// card.js : カードマスターデータ・同種負乗算種別・パック抽選・カードDOM生成
// ==========================================

export const ELEMENT_LABELS = {
  fire: "火",
  water: "水",
  wind: "風",
  light: "光",
  dark: "闇",
  none: "無"
};

export const CATEGORY_LABELS = {
  weapon: "武器専用",
  character: "キャラ専用",
  general: "汎用"
};

export const STAT_LABELS = {
  hp: "HP",
  physAtk: "物攻",
  physDef: "物防",
  specAtk: "特攻",
  specDef: "特防",
  speed: "速度"
};

export const MULTIPLY_STAT_LABELS = {
  physAtk: "物攻",
  specAtk: "特攻",
  finalDamage: "最終攻撃",
  speed: "速度"
};

export const RARITY_CLASS_MAP = {
  n: "rarity-n",
  common: "rarity-n",
  r: "rarity-r",
  uncommon: "rarity-r",
  sr: "rarity-sr",
  rare: "rarity-sr",
  ssr: "rarity-ssr",
  epic: "rarity-ssr",
  ur: "rarity-ur",
  legendary: "rarity-ur"
};

export function getRarityCssClass(rarity) {
  const key = String(rarity || "n").toLowerCase();
  return RARITY_CLASS_MAP[key] || "rarity-n";
}

// ==========================================
// カードマスターデータ
// ------------------------------------------
// minus.type === "multiply" の場合、stat（"physAtk" | "specAtk" | "finalDamage" | "speed"）が
// 同じ種類の負乗算同士でのみ掛け合わせ（符号反転）が成立します。
// ==========================================
export const CARDS = [
  // --- 基本カード群 ---
  {
    id: "crd_001",
    name: "紅蓮の刃",
    element: "fire",
    category: "weapon",
    rarity: "N",
    plus: { type: "statMult", stat: "physAtk", value: 1.3 },
    minus: { type: "percent", stat: "physDef", value: -15 }
  },
  {
    id: "crd_002",
    name: "蒼氷の魔核",
    element: "water",
    category: "weapon",
    rarity: "N",
    plus: { type: "statMult", stat: "specAtk", value: 1.3 },
    minus: { type: "percent", stat: "specDef", value: -15 }
  },
  {
    id: "crd_003",
    name: "疾風の羽飾り",
    element: "wind",
    category: "character",
    rarity: "N",
    plus: { type: "statFlat", stat: "speed", value: 25 },
    minus: { type: "percent", stat: "physDef", value: -12 }
  },
  {
    id: "crd_004",
    name: "物攻反転の烙印・火",
    element: "fire",
    category: "general",
    rarity: "R",
    plus: { type: "statFlat", stat: "physAtk", value: 26 },
    minus: { type: "multiply", stat: "physAtk", value: -1.5 }
  },
  {
    id: "crd_005",
    name: "特攻反転の烙印・水",
    element: "water",
    category: "general",
    rarity: "R",
    plus: { type: "statFlat", stat: "specAtk", value: 26 },
    minus: { type: "multiply", stat: "specAtk", value: -1.5 }
  },
  {
    id: "crd_006",
    name: "聖光の祈り",
    element: "light",
    category: "character",
    rarity: "R",
    plus: { type: "healTurn", value: 0.16 },
    minus: { type: "percent", stat: "speed", value: -15 }
  },
  {
    id: "crd_007",
    name: "吸血の契約",
    element: "dark",
    category: "weapon",
    rarity: "R",
    plus: { type: "lifesteal", value: 0.25 },
    minus: { type: "percent", stat: "hp", value: -10 }
  },
  {
    id: "crd_008",
    name: "鉄壁の重甲",
    element: "none",
    category: "character",
    rarity: "N",
    plus: { type: "statMult", stat: "physDef", value: 1.4 },
    minus: { type: "percent", stat: "speed", value: -18 }
  },
  {
    id: "crd_009",
    name: "無色の楔",
    element: "none",
    category: "general",
    rarity: "N",
    plus: { type: "damageBonus", value: 1.25 },
    minus: { type: "percent", stat: "hp", value: -8 }
  },
  {
    id: "crd_025",
    name: "終撃反転の符",
    element: "none",
    category: "general",
    rarity: "R",
    plus: { type: "damageBonus", value: 1.2 },
    minus: { type: "multiply", stat: "finalDamage", value: -1.6 }
  },

  // --- SR（スーパーレア） ---
  {
    id: "crd_010",
    name: "烈火の物攻逆理",
    element: "fire",
    category: "weapon",
    rarity: "SR",
    plus: { type: "statMult", stat: "physAtk", value: 1.45 },
    minus: { type: "multiply", stat: "physAtk", value: -1.75 }
  },
  {
    id: "crd_011",
    name: "深淵の特攻渦流",
    element: "water",
    category: "character",
    rarity: "SR",
    plus: { type: "statMult", stat: "specAtk", value: 1.45 },
    minus: { type: "multiply", stat: "specAtk", value: -1.75 }
  },
  {
    id: "crd_012",
    name: "嵐翼の速度逆転陣",
    element: "wind",
    category: "general",
    rarity: "SR",
    plus: { type: "statFlat", stat: "speed", value: 45 },
    minus: { type: "multiply", stat: "speed", value: -1.6 }
  },
  {
    id: "crd_013",
    name: "白夜の聖印",
    element: "light",
    category: "weapon",
    rarity: "SR",
    plus: { type: "damageBonus", value: 1.4 },
    minus: { type: "percent", stat: "physDef", value: -20 }
  },
  {
    id: "crd_014",
    name: "常闇の終撃代償",
    element: "dark",
    category: "general",
    rarity: "SR",
    plus: { type: "lifesteal", value: 0.35 },
    minus: { type: "multiply", stat: "finalDamage", value: -1.7 }
  },
  {
    id: "crd_015",
    name: "狂戦士の血誓",
    element: "fire",
    category: "character",
    rarity: "SR",
    plus: { type: "damageBonus", value: 1.5 },
    minus: { type: "percent", stat: "hp", value: -16 }
  },

  // --- SSR（ダブルスーパーレア） ---
  {
    id: "crd_016",
    name: "業火の物攻天秤",
    element: "fire",
    category: "general",
    rarity: "SSR",
    plus: { type: "statMult", stat: "physAtk", value: 1.6 },
    minus: { type: "multiply", stat: "physAtk", value: -2.1 }
  },
  {
    id: "crd_017",
    name: "零度の特攻虚数鏡",
    element: "water",
    category: "weapon",
    rarity: "SSR",
    plus: { type: "statMult", stat: "specAtk", value: 1.6 },
    minus: { type: "multiply", stat: "specAtk", value: -2.1 }
  },
  {
    id: "crd_018",
    name: "天翔ける神風",
    element: "wind",
    category: "character",
    rarity: "SSR",
    plus: { type: "statFlat", stat: "speed", value: 70 },
    minus: { type: "multiply", stat: "speed", value: -2.0 }
  },
  {
    id: "crd_019",
    name: "星輝の再生律",
    element: "light",
    category: "character",
    rarity: "SSR",
    plus: { type: "healTurn", value: 0.3 },
    minus: { type: "multiply", stat: "finalDamage", value: -1.9 }
  },
  {
    id: "crd_020",
    name: "奈落の覇印",
    element: "dark",
    category: "weapon",
    rarity: "SSR",
    plus: { type: "damageBonus", value: 1.7 },
    minus: { type: "percent", stat: "hp", value: -20 }
  },

  // --- UR（ウルトラレア） ---
  {
    id: "crd_021",
    name: "虚無終撃・Ω",
    element: "dark",
    category: "general",
    rarity: "UR",
    plus: { type: "damageBonus", value: 1.8 },
    minus: { type: "multiply", stat: "finalDamage", value: -2.6 }
  },
  {
    id: "crd_022",
    name: "創世の特攻反転核",
    element: "light",
    category: "general",
    rarity: "UR",
    plus: { type: "statMult", stat: "specAtk", value: 1.85 },
    minus: { type: "multiply", stat: "specAtk", value: -2.5 }
  },
  {
    id: "crd_023",
    name: "終焉の紅蓮物攻星",
    element: "fire",
    category: "weapon",
    rarity: "UR",
    plus: { type: "statMult", stat: "physAtk", value: 1.9 },
    minus: { type: "multiply", stat: "physAtk", value: -2.5 }
  },
  {
    id: "crd_024",
    name: "無限回廊の鍵",
    element: "none",
    category: "character",
    rarity: "UR",
    plus: { type: "lifesteal", value: 0.5 },
    minus: { type: "multiply", stat: "finalDamage", value: -2.4 }
  }
];

const CARD_MAP = new Map(CARDS.map(c => [c.id, c]));

let cardInstanceSeq = 1;

export function getCardMaster(cardId) {
  return CARD_MAP.get(cardId) || null;
}

export function createCardInstance(cardId) {
  const master = getCardMaster(cardId);
  if (!master) {
    console.warn(`[card.js] 未定義のカードIDです: ${cardId}`);
    return null;
  }
  return {
    uid: `cinst_${Date.now().toString(36)}_${cardInstanceSeq++}_${Math.random().toString(36).slice(2, 6)}`,
    cardId: master.id
  };
}

export function resolveCard(cardInstanceOrId) {
  if (!cardInstanceOrId) return null;
  if (typeof cardInstanceOrId === "string") {
    return getCardMaster(cardInstanceOrId);
  }
  if (cardInstanceOrId.cardId) {
    return getCardMaster(cardInstanceOrId.cardId);
  }
  if (cardInstanceOrId.id) {
    return getCardMaster(cardInstanceOrId.id);
  }
  return null;
}

// ==========================================
// 効果テキスト整形
// ==========================================
export function formatPlusText(plus) {
  if (!plus) return "";
  const statName = STAT_LABELS[plus.stat] || "";
  switch (plus.type) {
    case "statMult":
      return `＋ ${statName} ×${plus.value}`;
    case "statFlat":
      return `＋ ${statName} +${plus.value}`;
    case "damageBonus":
      return `＋ 与ダメ ×${plus.value}`;
    case "healTurn":
      return `＋ 毎ターン回復 ${Math.round(plus.value * 100)}%`;
    case "lifesteal":
      return `＋ HP吸収 ${Math.round(plus.value * 100)}%`;
    default:
      return "＋ 特殊強化";
  }
}

export function formatMinusText(minus) {
  if (!minus) return "";
  if (minus.type === "multiply") {
    const kindLabel = MULTIPLY_STAT_LABELS[minus.stat] || "最終攻撃";
    return `×(${minus.value}) [${kindLabel}負乗算]`;
  }
  if (minus.type === "percent") {
    const statName = STAT_LABELS[minus.stat] || "";
    if (minus.stat === "hp") {
      return `－ 現在HP ${Math.abs(minus.value)}% 消費`;
    }
    return `－ ${statName} ${Math.abs(minus.value)}% 低下`;
  }
  return "－ デメリット効果";
}

// ==========================================
// パック抽選（出たカードをそのまま全て入手する仕様）
// ==========================================
export function generateCardPack(count = 6, rarityBoostLevel = 0) {
  const boost = Math.max(0, Number(rarityBoostLevel) || 0);
  const weights = {
    N: Math.max(12, 42 - boost * 6),
    R: Math.max(18, 32 - boost * 2),
    SR: 18 + boost * 3,
    SSR: 6 + boost * 3,
    UR: 2 + boost * 2
  };

  const byRarity = {
    N: CARDS.filter(c => c.rarity === "N"),
    R: CARDS.filter(c => c.rarity === "R"),
    SR: CARDS.filter(c => c.rarity === "SR"),
    SSR: CARDS.filter(c => c.rarity === "SSR"),
    UR: CARDS.filter(c => c.rarity === "UR")
  };

  const totalWeight = Object.values(weights).reduce((a, b) => a + b, 0);
  const result = [];

  for (let i = 0; i < count; i++) {
    let roll = Math.random() * totalWeight;
    let pickedRarity = "N";
    for (const [rar, w] of Object.entries(weights)) {
      roll -= w;
      if (roll <= 0) {
        pickedRarity = rar;
        break;
      }
    }
    const pool = byRarity[pickedRarity]?.length ? byRarity[pickedRarity] : CARDS;
    const pickedMaster = pool[Math.floor(Math.random() * pool.length)];
    result.push(createCardInstance(pickedMaster.id));
  }

  return result;
}

// ==========================================
// カードDOM要素の生成（レアリティ別デザイン対応）
// ==========================================
export function createCardElement(cardInst, options = {}) {
  const { selected = false, extraBadge = "", onClick = null } = options;
  const card = resolveCard(cardInst);

  const el = document.createElement("div");
  el.className = "game-card";

  if (!card) {
    el.textContent = "不明なカード";
    return el;
  }

  el.classList.add(getRarityCssClass(card.rarity));
  if (selected) el.classList.add("selected");

  const minusColor =
    card.minus.type === "multiply"
      ? "var(--minus-multiply-color)"
      : "var(--minus-percent-color)";

  el.innerHTML = `
    <div class="card-top-row" style="display:flex; justify-content:space-between; align-items:center; gap:4px; margin-bottom:4px;">
      <span class="elem-badge elem-${card.element}">${ELEMENT_LABELS[card.element] || "無"}</span>
      <span class="card-category">${CATEGORY_LABELS[card.category] || "汎用"} / ${card.rarity}</span>
    </div>
    <div class="card-name" style="font-weight:bold; font-size:0.88rem; margin-bottom:6px; line-height:1.25;">
      ${card.name}
    </div>
    <div class="card-effects" style="display:flex; flex-direction:column; gap:4px; font-size:0.76rem; margin-top:auto;">
      <div class="card-plus" style="color:var(--plus-color); font-weight:600;">
        ${formatPlusText(card.plus)}
      </div>
      <div class="card-minus" style="color:${minusColor}; font-weight:600;">
        ${formatMinusText(card.minus)}
      </div>
    </div>
    ${
      extraBadge
        ? `<div class="card-extra-badge" style="margin-top:6px; font-size:0.72rem; font-weight:bold; text-align:center; padding:2px 6px; border-radius:4px; background:rgba(59,130,246,0.28); color:#bfdbfe;">${extraBadge}</div>`
        : ""
    }
  `;

  if (typeof onClick === "function") {
    el.style.cursor = "pointer";
    el.addEventListener("click", () => onClick(cardInst, card));
  }

  return el;
}
