// ==========================================
// card.js : カード定義・7段階レアリティ・運気連動排出・4軸検索・同種カード合成
// ==========================================

export const RARITY_ORDER = ["N", "R", "SR", "SSR", "UR", "LR", "MYTHIC"];

export const RARITY_LABELS = {
  N: "N",
  R: "R",
  SR: "SR",
  SSR: "SSR",
  UR: "UR（超希少）",
  LR: "LR（伝説）",
  MYTHIC: "MYTHIC（神話）"
};

/**
 * レアリティごとの効果倍率
 */
export const RARITY_STAT_SCALE = {
  N: 1.0,
  R: 1.25,
  SR: 1.55,
  SSR: 1.95,
  UR: 2.5,
  LR: 3.2,
  MYTHIC: 4.2
};

/**
 * 運気レベルごとの各レアリティ排出重み
 * ※ UR・LR・MYTHIC は運気Lv.0 では重み 0（絶対に排出されない）
 */
export function getRarityWeightsByLuck(luckLevel = 0) {
  const lv = Math.max(0, Math.min(10, luckLevel));
  return {
    N: Math.max(8, 55 - lv * 5),
    R: Math.max(12, 30 - lv * 1.5),
    SR: 11 + lv * 2.2,
    SSR: 4 + lv * 2.4,
    UR: lv >= 1 ? 1.5 + (lv - 1) * 1.8 : 0,      // Lv.1以上で解禁
    LR: lv >= 3 ? 0.6 + (lv - 3) * 1.1 : 0,      // Lv.3以上で解禁
    MYTHIC: lv >= 5 ? 0.25 + (lv - 5) * 0.65 : 0 // Lv.5以上で解禁
  };
}

/**
 * 現在の運気レベルでの各レアリティ排出率（%）をUI表示用に計算
 */
export function getRarityDropRatesPercent(luckLevel = 0) {
  const weights = getRarityWeightsByLuck(luckLevel);
  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  const rates = {};
  for (const r of RARITY_ORDER) {
    rates[r] = total > 0 ? Math.round((weights[r] / total) * 1000) / 10 : 0;
  }
  return rates;
}

export const ELEMENT_LABELS = {
  fire: "火",
  water: "水",
  wind: "風",
  light: "光",
  dark: "闇",
  none: "無"
};

export const CATEGORY_LABELS = {
  weapon: "装備専用",
  character: "キャラ専用",
  general: "汎用"
};

export const STAT_LABELS = {
  physAtk: "物攻",
  specAtk: "特攻",
  physDef: "物防",
  specDef: "特防",
  speed: "速度",
  hp: "HP"
};

export const MULTIPLY_STAT_LABELS = {
  physAtk: "物攻",
  specAtk: "特攻",
  finalDamage: "最終攻撃",
  speed: "速度"
};

/**
 * カードマスターデータ（ベース性能は N 基準。レアリティに応じて自動スケーリング）
 */
export const CARD_MASTERS = [
  {
    id: "c_phys_brand_fire",
    name: "物攻反転の烙印・火",
    element: "fire",
    category: "general",
    plus: { type: "statFlat", stat: "physAtk", value: 24 },
    minus: { type: "multiply", stat: "physAtk", value: -1.5 }
  },
  {
    id: "c_phys_brand_wind",
    name: "疾風反転の刻印・風",
    element: "wind",
    category: "general",
    plus: { type: "statFlat", stat: "speed", value: 18 },
    minus: { type: "multiply", stat: "physAtk", value: -1.45 }
  },
  {
    id: "c_spec_brand_water",
    name: "魔導反転の紋章・水",
    element: "water",
    category: "general",
    plus: { type: "statFlat", stat: "specAtk", value: 26 },
    minus: { type: "multiply", stat: "specAtk", value: -1.55 }
  },
  {
    id: "c_spec_brand_light",
    name: "聖光反転の祈り・光",
    element: "light",
    category: "character",
    plus: { type: "healTurn", value: 0.1 },
    minus: { type: "multiply", stat: "specAtk", value: -1.5 }
  },
  {
    id: "c_final_brand_dark",
    name: "深淵反転の契約・闇",
    element: "dark",
    category: "weapon",
    plus: { type: "damageBonus", value: 1.2 },
    minus: { type: "multiply", stat: "finalDamage", value: -1.6 }
  },
  {
    id: "c_final_brand_none",
    name: "虚無反転の歯車・無",
    element: "none",
    category: "general",
    plus: { type: "statMult", stat: "physAtk", value: 1.18 },
    minus: { type: "multiply", stat: "finalDamage", value: -1.55 }
  },
  {
    id: "c_speed_brand_wind",
    name: "神速反転の羽根・風",
    element: "wind",
    category: "general",
    plus: { type: "statFlat", stat: "speed", value: 24 },
    minus: { type: "multiply", stat: "speed", value: -1.5 }
  },
  {
    id: "c_speed_brand_light",
    name: "閃光反転の輪・光",
    element: "light",
    category: "weapon",
    plus: { type: "statMult", stat: "specAtk", value: 1.2 },
    minus: { type: "multiply", stat: "speed", value: -1.45 }
  },
  {
    id: "c_berserk_fire",
    name: "紅蓮の狂戦士",
    element: "fire",
    category: "weapon",
    plus: { type: "statMult", stat: "physAtk", value: 1.32 },
    minus: { type: "percent", stat: "physDef", value: -25 }
  },
  {
    id: "c_vampire_dark",
    name: "吸血の黒薔薇",
    element: "dark",
    category: "weapon",
    plus: { type: "lifesteal", value: 0.22 },
    minus: { type: "percent", stat: "hp", value: -12 }
  },
  {
    id: "c_aegis_water",
    name: "蒼海の守護結界",
    element: "water",
    category: "character",
    plus: { type: "statMult", stat: "physDef", value: 1.35 },
    minus: { type: "percent", stat: "speed", value: -15 }
  },
  {
    id: "c_regen_light",
    name: "福音のリジェネレーション",
    element: "light",
    category: "character",
    plus: { type: "healTurn", value: 0.14 },
    minus: { type: "percent", stat: "physAtk", value: -15 }
  }
];

const CARD_MASTER_MAP = new Map(CARD_MASTERS.map(c => [c.id, c]));

/**
 * カードインスタンスからレアリティ補正済みの完全データを解決する
 */
export function resolveCard(cardInst) {
  if (!cardInst) return null;
  const master = CARD_MASTER_MAP.get(cardInst.masterId);
  if (!master) return null;

  const rarity = RARITY_ORDER.includes(cardInst.rarity) ? cardInst.rarity : "N";
  const scale = RARITY_STAT_SCALE[rarity] || 1.0;

  const plus = { ...master.plus };
  if (plus.type === "statFlat") {
    plus.value = Math.round(master.plus.value * scale);
  } else if (plus.type === "statMult" || plus.type === "damageBonus") {
    plus.value = Math.round((1 + (master.plus.value - 1) * scale) * 100) / 100;
  } else if (plus.type === "healTurn" || plus.type === "lifesteal") {
    plus.value = Math.min(0.85, Math.round(master.plus.value * scale * 1000) / 1000);
  }

  const minus = { ...master.minus };
  if (minus.type === "multiply") {
    // 上位レアリティほど負乗算の絶対値も強化される
    const bonusMul = 1 + (scale - 1) * 0.25;
    minus.value = -Math.round(Math.abs(master.minus.value) * bonusMul * 100) / 100;
  }

  return {
    ...master,
    uid: cardInst.uid,
    rarity,
    plus,
    minus
  };
}

/**
 * 運気レベルに応じたレアリティを1つ抽選
 */
export function rollCardRarity(luckLevel = 0) {
  const weights = getRarityWeightsByLuck(luckLevel);
  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (const rarity of RARITY_ORDER) {
    r -= weights[rarity];
    if (r <= 0) return rarity;
  }
  return "N";
}

/**
 * 新しいカードインスタンスを生成
 */
export function createCardInstance(masterId, rarity = "N") {
  return {
    uid: `card_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    masterId,
    rarity
  };
}

/**
 * パック用のランダムカードを指定枚数生成（運気レベル反映）
 */
export function generatePackCards(count = 6, luckLevel = 0) {
  const result = [];
  for (let i = 0; i < count; i++) {
    const master = CARD_MASTERS[Math.floor(Math.random() * CARD_MASTERS.length)];
    const rarity = rollCardRarity(luckLevel);
    result.push(createCardInstance(master.id, rarity));
  }
  return result;
}

/**
 * 4軸検索フィルター（レアリティ・属性・プラス効果・マイナス効果・キーワード）
 */
export function filterCardInstances(cardInstances, filter) {
  if (!filter) return cardInstances;
  const kw = (filter.keyword || "").trim().toLowerCase();

  return cardInstances.filter(inst => {
    const card = resolveCard(inst);
    if (!card) return false;

    if (filter.rarity && filter.rarity !== "all" && card.rarity !== filter.rarity) {
      return false;
    }
    if (filter.element && filter.element !== "all" && card.element !== filter.element) {
      return false;
    }
    if (filter.category && filter.category !== "all" && card.category !== filter.category) {
      return false;
    }

    // プラス効果別フィルター
    if (filter.plusType && filter.plusType !== "all") {
      const pKey =
        card.plus.type === "statFlat" || card.plus.type === "statMult"
          ? card.plus.stat
          : card.plus.type;
      if (pKey !== filter.plusType) return false;
    }

    // マイナス効果別フィルター
    if (filter.minusType && filter.minusType !== "all") {
      if (filter.minusType.startsWith("mul_")) {
        const targetStat = filter.minusType.replace("mul_", "");
        if (card.minus.type !== "multiply" || card.minus.stat !== targetStat) {
          return false;
        }
      } else if (filter.minusType === "percent_hp") {
        if (card.minus.type !== "percent" || card.minus.stat !== "hp") return false;
      } else if (filter.minusType === "percent_stat") {
        if (card.minus.type !== "percent" || card.minus.stat === "hp") return false;
      }
    }

    // フリーワード検索
    if (kw) {
      const haystack = `${card.name} ${formatPlusText(card.plus)} ${formatMinusText(card.minus)}`.toLowerCase();
      if (!haystack.includes(kw)) return false;
    }

    return true;
  });
}

/**
 * 同種・同レアリティのカードを3枚まとめて上位レアリティ1枚へ合成進化させる
 * @param {Array} ownedCards - saveData.ownedCards 配列（直接更新）
 * @param {Array} lockedUids - 装備中または消費予定でロックされているUID一覧
 * @param {string} masterId
 * @param {string} currentRarity
 */
export function synthesizeCards(ownedCards, lockedUids, masterId, currentRarity) {
  const curIdx = RARITY_ORDER.indexOf(currentRarity);
  if (curIdx === -1 || curIdx >= RARITY_ORDER.length - 1) {
    return { ok: false, reason: "最高レアリティ（MYTHIC）のためこれ以上進化できません" };
  }

  const lockedSet = new Set(lockedUids || []);
  const candidates = ownedCards.filter(
    c => c.masterId === masterId && c.rarity === currentRarity && !lockedSet.has(c.uid)
  );

  if (candidates.length < 3) {
    return {
      ok: false,
      reason: `未装備の同名・同レアリティカードが3枚必要です（現在 ${candidates.length} 枚）`
    };
  }

  const toConsumeUids = new Set(candidates.slice(0, 3).map(c => c.uid));
  for (let i = ownedCards.length - 1; i >= 0; i--) {
    if (toConsumeUids.has(ownedCards[i].uid)) {
      ownedCards.splice(i, 1);
    }
  }

  const nextRarity = RARITY_ORDER[curIdx + 1];
  const evolvedCard = createCardInstance(masterId, nextRarity);
  ownedCards.push(evolvedCard);

  return {
    ok: true,
    evolvedCard,
    resolved: resolveCard(evolvedCard)
  };
}

/**
 * 合成可能なグループ一覧を抽出（UIの「合成可能リスト」表示用）
 */
export function getSynthesizableGroups(ownedCards, lockedUids) {
  const lockedSet = new Set(lockedUids || []);
  const map = new Map();

  for (const c of ownedCards) {
    if (lockedSet.has(c.uid)) continue;
    const curIdx = RARITY_ORDER.indexOf(c.rarity);
    if (curIdx === -1 || curIdx >= RARITY_ORDER.length - 1) continue;

    const key = `${c.masterId}__${c.rarity}`;
    if (!map.has(key)) {
      map.set(key, {
        masterId: c.masterId,
        rarity: c.rarity,
        nextRarity: RARITY_ORDER[curIdx + 1],
        count: 0,
        sampleResolved: resolveCard(c)
      });
    }
    map.get(key).count += 1;
  }

  return Array.from(map.values()).filter(g => g.count >= 3);
}

export function formatPlusText(plus) {
  if (!plus) return "";
  const st = STAT_LABELS[plus.stat] || "";
  switch (plus.type) {
    case "statFlat":
      return `＋ ${st} +${plus.value}`;
    case "statMult":
      return `＋ ${st} ×${plus.value}`;
    case "damageBonus":
      return `＋ 与ダメ ×${plus.value}`;
    case "healTurn":
      return `＋ 毎ターンHP回復 ${Math.round(plus.value * 100)}%`;
    case "lifesteal":
      return `＋ 与ダメHP吸収 ${Math.round(plus.value * 100)}%`;
    default:
      return "＋ 強化効果";
  }
}

export function formatMinusText(minus) {
  if (!minus) return "";
  if (minus.type === "multiply") {
    const label = MULTIPLY_STAT_LABELS[minus.stat] || "最終攻撃";
    return `×(${minus.value}) [${label}負乗算]`;
  }
  if (minus.stat === "hp") {
    return `－ 現在HP ${Math.abs(minus.value)}%消費`;
  }
  const st = STAT_LABELS[minus.stat] || "";
  return `－ ${st} ${minus.value}%`;
}

export function createCardElement(cardInst) {
  const card = resolveCard(cardInst);
  const el = document.createElement("div");
  if (!card) return el;

  const rarityCls = `rarity-${card.rarity.toLowerCase()}`;
  el.className = `game-card ${rarityCls}`;
  el.innerHTML = `
    <div class="card-top">
      <span class="elem-badge elem-${card.element}">${ELEMENT_LABELS[card.element]}</span>
      <span class="card-category">${CATEGORY_LABELS[card.category]} / <strong>${card.rarity}</strong></span>
    </div>
    <div class="card-name">${card.name}</div>
    <div class="card-effects">
      <div class="card-plus">${formatPlusText(card.plus)}</div>
      <div class="card-minus ${card.minus.type === "multiply" ? "is-multiply" : ""}">${formatMinusText(card.minus)}</div>
    </div>
  `;
  return el;
}
