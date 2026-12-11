// ==========================================
// card.js : カードデータ定義・パック抽選・マイナス乗算判定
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
  universal: "汎用"
};

export const STAT_LABELS = {
  hp: "最大HP",
  physAtk: "物理攻撃",
  physDef: "物理防御",
  specAtk: "特殊攻撃",
  specDef: "特殊防御",
  speed: "速度",
  finalDamage: "最終ダメージ"
};

// ==========================================
// 1. カードマスターデータ
// ------------------------------------------
// 【カード追加方法】
// 以下の配列に新しいオブジェクトを追記するだけで自動実装されます。
// ・category: "weapon"(武器専用) | "character"(キャラ専用) | "universal"(汎用)
// ・element : "fire" | "water" | "wind" | "light" | "dark" | "none"
// ・rarity  : "N" | "R" | "SR" | "UR"
// ・plus    : プラス効果（比率 1）
// ・minus   : マイナス効果（比率 1.5）
//    - type: "percent"  -> 割合弱体化（重ねるほどマイナスが加算される）
//    - type: "multiply" -> マイナス乗算（偶数枚揃うと負×負＝正でプラス反転！）
// ==========================================
export const CARDS = [
  // --- 【N（ノーマル）】扱いやすい入門用 ---
  {
    id: "crd_001",
    name: "火打ちの砥石",
    category: "weapon",
    element: "fire",
    rarity: "N",
    plus: { type: "statMult", stat: "physAtk", value: 1.25 },
    minus: { type: "percent", stat: "physDef", value: -35 }
  },
  {
    id: "crd_002",
    name: "流水の護符",
    category: "character",
    element: "water",
    rarity: "N",
    plus: { type: "statMult", stat: "specDef", value: 1.3 },
    minus: { type: "percent", stat: "speed", value: -40 }
  },
  {
    id: "crd_003",
    name: "疾風の羽根",
    category: "universal",
    element: "wind",
    rarity: "N",
    plus: { type: "statFlat", stat: "speed", value: 14 },
    minus: { type: "percent", stat: "hp", value: -30 }
  },
  {
    id: "crd_004",
    name: "歪んだ鏡片",
    category: "universal",
    element: "none",
    rarity: "N",
    plus: { type: "statMult", stat: "physAtk", value: 1.15 },
    minus: { type: "multiply", stat: "finalDamage", value: -1.15 }
  },

  // --- 【R（レア）】マイナス乗算の起点となる中核パーツ ---
  {
    id: "crd_005",
    name: "業火の呪印",
    category: "weapon",
    element: "fire",
    rarity: "R",
    plus: { type: "statMult", stat: "physAtk", value: 1.35 },
    minus: { type: "multiply", stat: "finalDamage", value: -1.3 }
  },
  {
    id: "crd_006",
    name: "逆流する魔導書",
    category: "character",
    element: "water",
    rarity: "R",
    plus: { type: "statMult", stat: "specAtk", value: 1.35 },
    minus: { type: "multiply", stat: "finalDamage", value: -1.3 }
  },
  {
    id: "crd_007",
    name: "真空の刃",
    category: "weapon",
    element: "wind",
    rarity: "R",
    plus: { type: "statFlat", stat: "speed", value: 20 },
    minus: { type: "percent", stat: "physDef", value: -55 }
  },
  {
    id: "crd_008",
    name: "聖光の代償",
    category: "character",
    element: "light",
    rarity: "R",
    plus: { type: "healTurn", value: 0.3 },
    minus: { type: "percent", stat: "physAtk", value: -45 }
  },
  {
    id: "crd_009",
    name: "影縫いの契約",
    category: "universal",
    element: "dark",
    rarity: "R",
    plus: { type: "lifesteal", value: 0.25 },
    minus: { type: "multiply", stat: "finalDamage", value: -1.25 }
  },

  // --- 【SR（スーパーレア）】ハイリスク・ハイリターン ---
  {
    id: "crd_010",
    name: "紅蓮の狂戦士",
    category: "character",
    element: "fire",
    rarity: "SR",
    plus: { type: "statMult", stat: "physAtk", value: 1.55 },
    minus: { type: "multiply", stat: "finalDamage", value: -1.45 }
  },
  {
    id: "crd_011",
    name: "深淵の氷晶コア",
    category: "weapon",
    element: "water",
    rarity: "SR",
    plus: { type: "statMult", stat: "specAtk", value: 1.6 },
    minus: { type: "percent", stat: "hp", value: -65 }
  },
  {
    id: "crd_012",
    name: "暴風の逆転装置",
    category: "universal",
    element: "wind",
    rarity: "SR",
    plus: { type: "statFlat", stat: "speed", value: 30 },
    minus: { type: "multiply", stat: "finalDamage", value: -1.4 }
  },
  {
    id: "crd_013",
    name: "天罰のプリズム",
    category: "weapon",
    element: "light",
    rarity: "SR",
    plus: { type: "damageBonus", value: 1.5 },
    minus: { type: "percent", stat: "specDef", value: -75 }
  },
  {
    id: "crd_014",
    name: "奈落の共鳴石",
    category: "universal",
    element: "dark",
    rarity: "SR",
    plus: { type: "statMult", stat: "specAtk", value: 1.5 },
    minus: { type: "multiply", stat: "finalDamage", value: -1.5 }
  },

  // --- 【UR（ウルトラレア）】極限のリスク（1:1.5）を背負う切り札 ---
  {
    id: "crd_015",
    name: "太陽炉・オーバーロード",
    category: "weapon",
    element: "fire",
    rarity: "UR",
    plus: { type: "damageBonus", value: 1.8 },
    minus: { type: "multiply", stat: "finalDamage", value: -1.75 }
  },
  {
    id: "crd_016",
    name: "創世と終焉の天秤",
    category: "character",
    element: "light",
    rarity: "UR",
    plus: { type: "statMult", stat: "physAtk", value: 1.85 },
    minus: { type: "percent", stat: "hp", value: -85 }
  },
  {
    id: "crd_017",
    name: "虚無の特異点",
    category: "universal",
    element: "dark",
    rarity: "UR",
    plus: { type: "damageBonus", value: 1.75 },
    minus: { type: "multiply", stat: "finalDamage", value: -1.8 }
  }
];

// ==========================================
// 2. カードマスター検索＆インスタンス生成（無限所持対応）
// ==========================================
let instanceCounter = 1;

/**
 * カードIDからマスターデータを取得する
 */
export function getCardMaster(cardId) {
  return CARDS.find(c => c.id === cardId) || null;
}

/**
 * プレイヤーの無限倉庫で個別管理するためのカードインスタンスを生成する
 * 同じ種類のカードを何枚でも所持・同時装備できるようにするための一意IDを付与
 */
export function createCardInstance(cardId) {
  const master = getCardMaster(cardId);
  if (!master) return null;
  return {
    uid: `cinst_${Date.now()}_${instanceCounter++}`,
    cardId: master.id
  };
}

/**
 * インスタンスまたはIDからマスターデータを解決するヘルパー
 */
export function resolveCard(cardOrInstance) {
  if (!cardOrInstance) return null;
  if (typeof cardOrInstance === "string") return getCardMaster(cardOrInstance);
  if (cardOrInstance.cardId) return getCardMaster(cardOrInstance.cardId);
  return cardOrInstance;
}

// ==========================================
// 3. カードパック生成（通常10枚 / エンドレスでは枚数増加）
// ==========================================
const RARITY_WEIGHTS = [
  { rarity: "N", weight: 45 },
  { rarity: "R", weight: 32 },
  { rarity: "SR", weight: 17 },
  { rarity: "UR", weight: 6 }
];

/**
 * 指定枚数のカードパックを抽選してインスタンス配列で返す
 * @param {number} count 封入枚数（デフォルト10枚）
 * @param {number} waveBonus 高レア率へのボーナス（エンドレス深層用）
 */
export function generateCardPack(count = 10, waveBonus = 0) {
  const pack = [];

  for (let i = 0; i < count; i++) {
    const rolledRarity = rollRarity(waveBonus);
    const pool = CARDS.filter(c => c.rarity === rolledRarity);
    const targetPool = pool.length > 0 ? pool : CARDS;
    const chosen = targetPool[Math.floor(Math.random() * targetPool.length)];
    pack.push(createCardInstance(chosen.id));
  }

  return pack;
}

function rollRarity(waveBonus = 0) {
  // waveBonusに応じてNの重みを少し下げ、SR/URを少し出やすくする
  const adjusted = RARITY_WEIGHTS.map(item => {
    if (item.rarity === "N") return { ...item, weight: Math.max(15, item.weight - waveBonus * 2) };
    if (item.rarity === "SR") return { ...item, weight: item.weight + waveBonus };
    if (item.rarity === "UR") return { ...item, weight: item.weight + waveBonus * 0.5 };
    return item;
  });

  const totalWeight = adjusted.reduce((sum, item) => sum + item.weight, 0);
  let rand = Math.random() * totalWeight;

  for (const item of adjusted) {
    if (rand < item.weight) return item.rarity;
    rand -= item.weight;
  }
  return "N";
}

// ==========================================
// 4. マイナス乗算の符号反転計算（(-) × (-) ＝ (+)）
// ==========================================
/**
 * 装備・使用されているカード群から「マイナス乗算」の合成倍率を計算する
 * 奇数枚ならマイナス（逆効果）、偶数枚ならプラス（超強化）に反転する
 *
 * @param {Array} cardList カードマスターまたはインスタンスの配列
 * @returns {{
 *   multiplier: number,
 *   multiplyCount: number,
 *   isFlippedPositive: boolean,
 *   isNegativeDanger: boolean
 * }}
 */
export function evaluateMultiplySign(cardList) {
  let multiplier = 1.0;
  let multiplyCount = 0;

  for (const item of cardList) {
    const card = resolveCard(item);
    if (!card || !card.minus) continue;

    if (card.minus.type === "multiply") {
      multiplier *= card.minus.value; // 負の数をそのまま掛け合わせる
      multiplyCount++;
    }
  }

  // 小数点誤差を丸める（例: 1.6900000000000002 -> 1.69）
  multiplier = Math.round(multiplier * 1000) / 1000;

  return {
    multiplier,
    multiplyCount,
    isFlippedPositive: multiplyCount >= 2 && multiplier > 0,
    isNegativeDanger: multiplyCount % 2 === 1 && multiplier < 0
  };
}

// ==========================================
// 5. 効果テキスト整形＆カードDOM要素生成（UI共通部品）
// ==========================================
export function formatPlusText(plus) {
  const statName = STAT_LABELS[plus.stat] || "";
  switch (plus.type) {
    case "statMult":
      return `【＋】${statName} ×${plus.value}`;
    case "statFlat":
      return `【＋】${statName} +${plus.value}`;
    case "damageBonus":
      return `【＋】与ダメージ ×${plus.value}`;
    case "healTurn":
      return `【＋】ターン終了時HP ${Math.round(plus.value * 100)}%回復`;
    case "lifesteal":
      return `【＋】与ダメの ${Math.round(plus.value * 100)}%HP吸収`;
    default:
      return "【＋】特殊強化";
  }
}

export function formatMinusText(minus) {
  const statName = STAT_LABELS[minus.stat] || "";
  if (minus.type === "percent") {
    return `【－割合】${statName} ${minus.value}%`;
  }
  if (minus.type === "multiply") {
    return `【×負乗算】${statName} ×(${minus.value})`;
  }
  return "【－】弱体化";
}

/**
 * カードのHTML要素を生成する
 * @param {Object} cardOrInstance カードマスターまたはインスタンス
 * @param {Object} options { selected: boolean, onClick: Function, extraBadge: string }
 */
export function createCardElement(cardOrInstance, options = {}) {
  const card = resolveCard(cardOrInstance);
  if (!card) return document.createElement("div");

  const el = document.createElement("div");
  el.className = `game-card rarity-${card.rarity}`;
  if (options.selected) el.classList.add("selected");

  const elemName = ELEMENT_LABELS[card.element] || "無";
  const catName = CATEGORY_LABELS[card.category] || "汎用";
  const minusClass =
    card.minus.type === "multiply"
      ? "card-effect-minus-multiply"
      : "card-effect-minus-percent";

  el.innerHTML = `
    <div class="card-top">
      <span class="card-category">${catName}</span>
      <span class="elem-badge elem-${card.element}">${elemName}</span>
      <strong>${card.rarity}</strong>
    </div>
    <div class="card-title">${card.name}</div>
    <div class="card-effect-plus">${formatPlusText(card.plus)}</div>
    <div class="${minusClass}">${formatMinusText(card.minus)}</div>
    ${options.extraBadge ? `<div class="sign-badge sign-positive-flipped">${options.extraBadge}</div>` : ""}
  `;

  if (typeof options.onClick === "function") {
    el.addEventListener("click", () => options.onClick(cardOrInstance, card));
  }
  // card.js の createCardElement 内に追加（変数名は el / cardEl など既存の要素変数に合わせてください）
const rarityKey = String(card.rarity || "N").toLowerCase();
el.classList.add(`rarity-${rarityKey}`);

  return el;
}
