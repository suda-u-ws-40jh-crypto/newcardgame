// ==========================================
// weapon.js : 武器マスター・カード挿入スロット・属性一致ボーナス管理
// ==========================================

import { ELEMENT_LABELS, STAT_LABELS, resolveCard } from "./card.js";

// ==========================================
// 1. 武器マスターデータ
// ------------------------------------------
// 【武器の追加方法】
// WEAPONS 配列に新しいオブジェクトを追記するだけで自動実装されます。
// ・element  : "fire" | "water" | "wind" | "light" | "dark" | "none"
// ・rarity   : "N" | "R" | "SR" | "UR"
// ・slots    : 武器専用・汎用カードを挿入できるスロット数（1〜3）
// ・statBonus: 装備時に加算される基礎ステータス補正
// ・price    : 2ウェーブごとのショップでの購入価格
// ==========================================
export const WEAPONS = [
  // --- 【N（ノーマル）】初期装備・序盤ドロップ ---
  {
    id: "wpn_001",
    name: "鉄のロングソード",
    element: "none",
    rarity: "N",
    slots: 1,
    statBonus: { physAtk: 10, speed: 0 },
    price: 80,
    description: "癖のない無属性の剣。カードスロット1枠。"
  },
  {
    id: "wpn_002",
    name: "火打ちの短剣",
    element: "fire",
    rarity: "N",
    slots: 1,
    statBonus: { physAtk: 12, speed: 3 },
    price: 100,
    description: "炎を帯びた短剣。火属性キャラと相性が良い。"
  },
  {
    id: "wpn_003",
    name: "蒼水のワンド",
    element: "water",
    rarity: "N",
    slots: 1,
    statBonus: { specAtk: 13, specDef: 4 },
    price: 100,
    description: "水脈の魔力を宿す杖。水属性キャラと相性が良い。"
  },

  // --- 【R（レア）】2スロット搭載の主力装備 ---
  {
    id: "wpn_004",
    name: "紅蓮の大剣",
    element: "fire",
    rarity: "R",
    slots: 2,
    statBonus: { physAtk: 22, hp: 20, speed: -2 },
    price: 180,
    description: "2枚のカードを挿入できる炎の大剣。マイナス乗算コンボの起点に最適。"
  },
  {
    id: "wpn_005",
    name: "深海のトライデント",
    element: "water",
    rarity: "R",
    slots: 2,
    statBonus: { specAtk: 22, physDef: 8 },
    price: 180,
    description: "激流を操る三叉槍。特殊攻撃を大きく伸ばしカード2枚を格納。"
  },
  {
    id: "wpn_006",
    name: "疾風の双刃",
    element: "wind",
    rarity: "R",
    slots: 2,
    statBonus: { physAtk: 16, speed: 12 },
    price: 180,
    description: "圧倒的な速度補正を持つ風属性の双剣。先制行動を狙いやすい。"
  },
  {
    id: "wpn_007",
    name: "聖光の戦鎚",
    element: "light",
    rarity: "R",
    slots: 2,
    statBonus: { physAtk: 14, specAtk: 16, physDef: 10, specDef: 10 },
    price: 190,
    description: "攻守のバランスに優れた光属性の戦鎚。"
  },

  // --- 【SR（スーパーレア）】高補正＆2〜3スロット ---
  {
    id: "wpn_008",
    name: "獄炎の魔剣・イグニス",
    element: "fire",
    rarity: "SR",
    slots: 2,
    statBonus: { physAtk: 34, speed: 4 },
    price: 320,
    description: "灼熱の魔力を秘めた魔剣。火属性カードとの三重一致で真価を発揮。"
  },
  {
    id: "wpn_009",
    name: "嵐帝の弓・テンペスト",
    element: "wind",
    rarity: "SR",
    slots: 2,
    statBonus: { physAtk: 26, specAtk: 18, speed: 18 },
    price: 320,
    description: "神速の一撃を放つ風属性の名弓。"
  },
  {
    id: "wpn_010",
    name: "漆黒の魔導器・アビス",
    element: "dark",
    rarity: "SR",
    slots: 3, // 3スロットで武器単体でもマイナス乗算コンボが完結可能
    statBonus: { physAtk: 20, specAtk: 28, hp: -15 },
    price: 360,
    description: "3枚のカードを挿入可能な闇の禁忌武器。多重乗算コンボの核。"
  },

  // --- 【UR（ウルトラレア）】エンドレス深層・終盤の切り札 ---
  {
    id: "wpn_011",
    name: "太陽神の聖剣・ソル",
    element: "light",
    rarity: "UR",
    slots: 3,
    statBonus: { physAtk: 38, specAtk: 38, speed: 10 },
    price: 550,
    description: "3スロットを備えた伝説の聖剣。全能力を極限まで底上げする。"
  },
  {
    id: "wpn_012",
    name: "終焉の鎌・タナトス",
    element: "dark",
    rarity: "UR",
    slots: 3,
    statBonus: { physAtk: 48, specAtk: 32, speed: 8 },
    price: 580,
    description: "圧倒的攻撃力と3つのカード枠を誇る闇の大鎌。"
  }
];

// ==========================================
// 2. 武器マスター検索＆インスタンス生成
// ==========================================
let weaponUidCounter = 1;

export function getWeaponMaster(weaponId) {
  return WEAPONS.find(w => w.id === weaponId) || null;
}

/**
 * プレイヤーが所持・カスタマイズできる武器インスタンスを生成する
 */
export function createWeaponInstance(weaponId) {
  const master = getWeaponMaster(weaponId);
  if (!master) return null;

  return {
    uid: `wpninst_${Date.now()}_${weaponUidCounter++}`,
    weaponId: master.id,
    insertedCardUids: [] // 挿入されたカードインスタンスUIDの配列（最大 master.slots 枚）
  };
}

export function resolveWeapon(weaponOrInstance) {
  if (!weaponOrInstance) return null;
  if (typeof weaponOrInstance === "string") return getWeaponMaster(weaponOrInstance);
  if (weaponOrInstance.weaponId) return getWeaponMaster(weaponOrInstance.weaponId);
  return weaponOrInstance;
}

// ==========================================
// 3. カード装備・挿入ルール判定（3分類の厳密チェック）
// ==========================================

/**
 * 武器スロットにカードを挿入できるか判定する
 * 許可される分類: "weapon"（武器専用）または "universal"（汎用）
 */
export function canInsertCardToWeapon(cardOrInstance, weaponInstance) {
  const card = resolveCard(cardOrInstance);
  const weapon = resolveWeapon(weaponInstance);
  if (!card || !weapon) return false;

  const isCategoryValid = card.category === "weapon" || card.category === "universal";
  const hasEmptySlot = (weaponInstance.insertedCardUids?.length || 0) < weapon.slots;

  return isCategoryValid && hasEmptySlot;
}

/**
 * キャラクター自身にカードを持たせられるか判定する
 * 許可される分類: "character"（キャラ専用）または "universal"（汎用）
 */
export function canEquipCardToCharacter(cardOrInstance, allyState, allyMaster) {
  const card = resolveCard(cardOrInstance);
  if (!card || !allyState || !allyMaster) return false;

  const isCategoryValid = card.category === "character" || card.category === "universal";
  const hasEmptySlot = (allyState.equippedCardUids?.length || 0) < allyMaster.cardSlots;

  return isCategoryValid && hasEmptySlot;
}

/**
 * 武器にカードを挿入する（成功したら true）
 */
export function insertCardToWeapon(weaponInstance, cardUid, cardMaster) {
  if (!canInsertCardToWeapon(cardMaster, weaponInstance)) return false;
  if (weaponInstance.insertedCardUids.includes(cardUid)) return false;

  weaponInstance.insertedCardUids.push(cardUid);
  return true;
}

/**
 * 武器から指定位置のカードを取り外す（取り外した cardUid を返す）
 */
export function removeCardFromWeapon(weaponInstance, slotIndex) {
  if (!weaponInstance || !Array.isArray(weaponInstance.insertedCardUids)) return null;
  if (slotIndex < 0 || slotIndex >= weaponInstance.insertedCardUids.length) return null;

  const [removedUid] = weaponInstance.insertedCardUids.splice(slotIndex, 1);
  return removedUid || null;
}

// ==========================================
// 4. 三重の属性一致ボーナス判定＆ロードアウト集約
// ==========================================

/**
 * キャラクターに紐づく「武器の挿入カード」と「キャラ装備カード」をすべて集約する
 * （マイナス乗算の符号反転判定やステータス計算で使用）
 */
export function collectCharacterAllCards(allyState, ownedWeapons, ownedCards) {
  const result = [];

  // 1. 装備中の武器に挿入されているカード
  const weaponInst = ownedWeapons.find(w => w.uid === allyState.equippedWeaponUid) || null;
  if (weaponInst && Array.isArray(weaponInst.insertedCardUids)) {
    for (const cUid of weaponInst.insertedCardUids) {
      const cardInst = ownedCards.find(c => c.uid === cUid);
      if (cardInst) {
        result.push({ source: "weapon", instance: cardInst, master: resolveCard(cardInst) });
      }
    }
  }

  // 2. キャラクター自身に装備しているカード
  if (Array.isArray(allyState.equippedCardUids)) {
    for (const cUid of allyState.equippedCardUids) {
      const cardInst = ownedCards.find(c => c.uid === cUid);
      if (cardInst) {
        result.push({ source: "character", instance: cardInst, master: resolveCard(cardInst) });
      }
    }
  }

  return result;
}

/**
 * キャラクターの属性に対して、武器・カードの属性が一致しているか判定しボーナスを算出する
 *
 * 【属性一致ボーナス仕様】
 * ・キャラ属性 ＝ 武器属性（無属性除く）: 武器補正1.2倍 ＋ 総合火力ボーナス +15%
 * ・キャラ属性 ＝ カード属性（無属性除く）: 一致1枚ごとに、そのカードのプラス効果1.25倍 ＋ 総合火力ボーナス +10%
 * ・キャラ・武器・カードの3つすべて一致（三重共鳴）: 追加で総合火力ボーナス +15%
 */
export function evaluateElementSynergy(allyMaster, weaponMaster, equippedCardMasters) {
  const charElem = allyMaster?.element || "none";
  let weaponMatched = false;
  let matchedCardCount = 0;

  if (charElem !== "none") {
    if (weaponMaster && weaponMaster.element === charElem) {
      weaponMatched = true;
    }
    for (const card of equippedCardMasters) {
      if (card && card.element === charElem) {
        matchedCardCount++;
      }
    }
  }

  const isTripleResonance = weaponMatched && matchedCardCount >= 1;

  // 総合ダメージ・回復などの最終シナジー倍率
  let synergyMultiplier = 1.0;
  if (weaponMatched) synergyMultiplier += 0.15;
  synergyMultiplier += matchedCardCount * 0.10;
  if (isTripleResonance) synergyMultiplier += 0.15;

  synergyMultiplier = Math.round(synergyMultiplier * 100) / 100;

  return {
    weaponMatched,
    matchedCardCount,
    isTripleResonance,
    weaponStatScale: weaponMatched ? 1.2 : 1.0,
    matchingCardPlusScale: 1.25, // 属性一致したカードのプラス効果倍率
    synergyMultiplier
  };
}

// ==========================================
// 5. ショップ用武器ラインナップ生成＆表示整形
// ==========================================

/**
 * 2ウェーブごとのショップに並べる武器をランダム抽出する
 */
export function generateShopWeapons(count = 3, waveNumber = 2) {
  const pool = WEAPONS.filter(w => {
    // 序盤（ウェーブ4未満）はURが出にくいように調整
    if (waveNumber < 4 && w.rarity === "UR") return false;
    return true;
  });

  const targetPool = pool.length > 0 ? pool : WEAPONS;
  const picked = [];

  for (let i = 0; i < count; i++) {
    const item = targetPool[Math.floor(Math.random() * targetPool.length)];
    picked.push(item);
  }
  return picked;
}

/**
 * 武器の補正ステータスを1行テキストに整形する
 */
export function formatWeaponStats(weaponMaster) {
  if (!weaponMaster || !weaponMaster.statBonus) return "";
  const parts = [];
  for (const [stat, val] of Object.entries(weaponMaster.statBonus)) {
    if (val === 0) continue;
    const label = STAT_LABELS[stat] || stat;
    parts.push(`${label}${val > 0 ? `+${val}` : val}`);
  }
  const elemLabel = ELEMENT_LABELS[weaponMaster.element] || "無";
  return `[${elemLabel}属性 / 枠:${weaponMaster.slots}] ${parts.join(" ")}`;
}
