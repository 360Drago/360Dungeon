/* js/calculations.js
   Pure math helpers for 360Dungeon.

   Goal:
   - One source of truth for all simulator math (runs/day, combat buff, loot counts, key costs, tax, profit range).
   - UI code (landing.js) should call these functions, not re-implement formulas.

   Global:
     window.DungeonCalculations
*/
(() => {
  "use strict";
  const DAY_MINUTES = 1440;
  const COMBAT_DROP_SCROLL_DURATION_MINUTES = window.InitCharacterData.combatBuffs.scroll.duration / 6e10;
  const COMBAT_DROP_SCROLL_EXTRA_RATE = window.InitCharacterData.combatBuffs.scroll.flatBoost;
  const COMBAT_DROP_SCROLL_MAX_COUNT = Math.floor(DAY_MINUTES / COMBAT_DROP_SCROLL_DURATION_MINUTES);
  const DEFAULT_MARKET_TAX_RATE = 0.04;

  function toNum(x, fallback = NaN) {
    const n = Number(x);
    return Number.isFinite(n) ? n : fallback;
  }

  function safe0(x) {
    const n = Number(x);
    return Number.isFinite(n) ? n : 0;
  }

  function orderedPair(a, b) {
    const first = safe0(a);
    const second = safe0(b);
    return { low: Math.min(first, second), high: Math.max(first, second) };
  }

  /** @param {number} clearMinutes */
  function computeRunsPerDay(clearMinutes) {
    const ct = toNum(clearMinutes, NaN);
    if (!Number.isFinite(ct) || ct <= 0) return 0;
    return Math.floor(1440 / ct);
  }

  /** Combat buff extra drop-rate for tier >= 1. */
  function combatBuffExtraRate(buffTier) {
    const t = toNum(buffTier, NaN);
    if (!Number.isFinite(t) || t <= 0) return 0;
    return window.InitCharacterData.combatBuffs.community.flatBoost + ((t - 1) * window.InitCharacterData.combatBuffs.community.flatBoostLevelBonus);
  }

  function clampCombatDropScrollCount(raw) {
    const count = Math.floor(toNum(raw, NaN));
    if (!Number.isFinite(count) || count < 1) return 1;
    return Math.max(1, Math.min(COMBAT_DROP_SCROLL_MAX_COUNT, count));
  }

  /**
   * Models the best continuous combat-drop-scroll window over a 24h day.
   * Chests are awarded at the end of each run, so the first activation is delayed
   * to maximize how many chest timestamps fit inside the chained 30-minute windows.
   */
  function computeCombatDropScrollPlan({
    clearMinutes,
    scrollCount = 0,
    buffDurationMinutes = COMBAT_DROP_SCROLL_DURATION_MINUTES,
    dayMinutes = DAY_MINUTES,
  }) {
    const ct = toNum(clearMinutes, NaN);
    const rawCount = Math.floor(toNum(scrollCount, NaN));
    const requestedScrollCount = Number.isFinite(rawCount) && rawCount > 0 ? rawCount : 0;
    const normalizedScrollCount = requestedScrollCount > 0
      ? Math.max(1, Math.min(Math.floor(dayMinutes / buffDurationMinutes), requestedScrollCount))
      : 0;
    const totalDurationMinutes = normalizedScrollCount > 0
      ? Math.min(dayMinutes, normalizedScrollCount * buffDurationMinutes)
      : 0;
    const runs = computeRunsPerDay(ct);

    if (!Number.isFinite(ct) || ct <= 0 || runs <= 0 || totalDurationMinutes <= 0) {
      return {
        enabled: normalizedScrollCount > 0,
        requestedScrollCount,
        scrollCount: normalizedScrollCount,
        buffDurationMinutes,
        totalDurationMinutes,
        dayMinutes,
        runs,
        coveredChestCount: 0,
        additionalExpectedChest: 0,
        extraRate: COMBAT_DROP_SCROLL_EXTRA_RATE,
        startOffsetMinutes: 0,
        windowStartMinutes: 0,
        windowEndMinutes: totalDurationMinutes,
        firstChestMinute: 0,
        lastChestMinute: 0,
        coveredChestMinutes: [],
      };
    }

    const coveredChestCount = Math.min(runs, Math.max(0, Math.ceil(totalDurationMinutes / ct)));
    const startOffsetMinutes = Math.max(0, (coveredChestCount * ct) - totalDurationMinutes);
    const windowStartMinutes = startOffsetMinutes;
    const windowEndMinutes = windowStartMinutes + totalDurationMinutes;
    const coveredChestMinutes = [];
    for (let index = 1; index <= coveredChestCount; index += 1) {
      coveredChestMinutes.push(index * ct);
    }

    return {
      enabled: true,
      requestedScrollCount,
      scrollCount: normalizedScrollCount,
      buffDurationMinutes,
      totalDurationMinutes,
      dayMinutes,
      runs,
      coveredChestCount,
      additionalExpectedChest: coveredChestCount * COMBAT_DROP_SCROLL_EXTRA_RATE,
      extraRate: COMBAT_DROP_SCROLL_EXTRA_RATE,
      startOffsetMinutes,
      windowStartMinutes,
      windowEndMinutes,
      firstChestMinute: coveredChestMinutes[0] || 0,
      lastChestMinute: coveredChestMinutes[coveredChestMinutes.length - 1] || 0,
      coveredChestMinutes,
    };
  }

  /** Applies combat buff EV and rounds to whole items. */
  function applyCombatBuffToLootCount(baseCount, buffTier) {
    const base = toNum(baseCount, NaN);
    if (!Number.isFinite(base) || base <= 0) return 0;
    const extra = combatBuffExtraRate(buffTier);
    return Math.round(base * (1 + extra));
  }

  function rewardRates(dungeonKey, tierKey) {
    const tier = Number(String(tierKey || "T0").replace(/^T/i,""));
    const id = dungeonKey || window.DungeonMetaShared.uiKeys[0];
    const zone = window.InitCharacterData?.actionDetailMap?.["/actions/combat/" + id];
    if (!zone || !Number.isInteger(tier) || tier < 0 || tier > zone.maxDifficulty)
      throw new Error("Invalid dungeon reward data: " + id);
    const rates = { chest:0, refined:0, rune:0 };
    for (const r of zone.combatZoneInfo.dungeonInfo.rewardDropTable) {
      const chance = Math.max(0, Math.min(1, r.dropRate + tier * (r.dropRatePerDifficultyTier || 0)));
      const key = r.itemHrid === "/items/purity_rune" ? "rune"
        : r.itemHrid.endsWith("_refinement_chest") ? "refined"
        : r.itemHrid.endsWith("_chest") ? "chest" : null;
      if (key) rates[key] += chance * (r.minCount + r.maxCount) / 2;
    }
    return rates;
  }

  function computeRefinedPerRunRatio(tierKey, dungeonKey) {
    return rewardRates(dungeonKey, tierKey).refined;
  }

  function computeBaseRefinedCount(runsPerDay, tierKey, dungeonKey) {
    return Math.round(Math.max(0, Math.floor(safe0(runsPerDay))) * computeRefinedPerRunRatio(tierKey, dungeonKey) + 1e-9);
  }

  /**
   * Compute the loot+key counts the UI stores in dungeon.lootCounts.
   * @returns {{runs:number, entry:number, chestKey:number, chest:number, refined:number, baseChest:number, baseRefined:number, extraRate:number}}
   */
  function computeLootCountsFor24h({ dungeonKey, clearMinutes, buffTier, tierKey, combatDropScrollCount = 0 }) {
    const runs = computeRunsPerDay(clearMinutes);
    const combatExtraRate = combatBuffExtraRate(buffTier);
    const scrollPlan = computeCombatDropScrollPlan({ clearMinutes, scrollCount: combatDropScrollCount });
    const scrollExtraExpectedChest = scrollPlan.additionalExpectedChest;
    const scrollExtraRate = runs > 0 ? (scrollExtraExpectedChest / runs) : 0;
    const extraRate = combatExtraRate + scrollExtraRate;

    // Regular dungeon-chest drops are boosted by combat-buff extra drop rate.
    // Combat drop scrolls add another +15% to the chest opportunities they cover.
    // Entry keys track *regular chests received* (not raw runs).
    const expectedChest = (runs * (1 + combatExtraRate)) + scrollExtraExpectedChest;
    const rates = rewardRates(dungeonKey, tierKey);
    const chest = Math.round(expectedChest * rates.chest);
    const refined = Math.round(expectedChest * rates.refined + 1e-9);
    const runeCount = Number((expectedChest * rates.rune).toFixed(10));
    const scrollExtraExpectedRefined = scrollExtraExpectedChest * rates.refined;
    const entry = chest;
    const chestKey = chest + refined;

    return {
      runs,
      entry,
      chestKey,
      chest,
      refined,
      baseChest: runs,
      baseRefined: runs * rates.refined,
      runeCount,
      extraRate,
      combatExtraRate,
      scrollExtraRate,
      scrollExtraExpectedChest,
      scrollExtraExpectedRefined,
      scrollPlan,
      expectedChest,
    };
  }

  /** Default marketplace tax rate as a decimal. Sellers receive 96% of market value. */
  function getDefaultTaxRate() {
    return DEFAULT_MARKET_TAX_RATE;
  }

  /**
   * Key costs: pessimistic uses ask prices, optimistic uses bid prices.
   * @returns {{keyCostLow:number, keyCostHigh:number}}
   */
  function computeKeyCostRange({ entryKeys, chestKeys, entryAsk, entryBid, chestKeyAsk, chestKeyBid }) {
    const eKeys = toNum(entryKeys, NaN);
    const cKeys = toNum(chestKeys, NaN);

    const askCost =
      (Number.isFinite(entryAsk) ? entryAsk : NaN) * eKeys +
      (Number.isFinite(chestKeyAsk) ? chestKeyAsk : NaN) * cKeys;

    const bidCost =
      (Number.isFinite(entryBid) ? entryBid : NaN) * eKeys +
      (Number.isFinite(chestKeyBid) ? chestKeyBid : NaN) * cKeys;

    // "Low" profit uses the higher acquisition cost. Normalize crossed quotes
    // rather than allowing a malformed market spread to reverse the range.
    return {
      keyCostLow: Math.max(askCost, bidCost),
      keyCostHigh: Math.min(askCost, bidCost),
    };
  }

  /**
   * Loot value: pessimistic uses bid EV, optimistic uses ask EV.
   * @returns {{lootLow:number, lootHigh:number}}
   */
  function computeLootValueRange({ chestCount, refinedCount, chestEvBid, chestEvAsk, refinedEvBid, refinedEvAsk }) {
    const c = toNum(chestCount, NaN);
    const r = toNum(refinedCount, NaN);

    const bidLoot =
      (Number.isFinite(chestEvBid) ? chestEvBid : NaN) * c +
      (Number.isFinite(refinedEvBid) ? refinedEvBid : NaN) * r;

    const askLoot =
      (Number.isFinite(chestEvAsk) ? chestEvAsk : NaN) * c +
      (Number.isFinite(refinedEvAsk) ? refinedEvAsk : NaN) * r;

    return {
      lootLow: Math.min(bidLoot, askLoot),
      lootHigh: Math.max(bidLoot, askLoot),
    };
  }

  /**
   * Profit: tax reduces loot only (keys are costs).
   * @returns {{profitLow:number, profitHigh:number}}
   */
  function computeProfitRangeAfterTax({ lootLow, lootHigh, keyCostLow, keyCostHigh, taxRate }) {
    const t = Number.isFinite(taxRate) ? taxRate : getDefaultTaxRate();
    const first = (lootLow * (1 - t)) - keyCostLow;
    const second = (lootHigh * (1 - t)) - keyCostHigh;
    return { profitLow: Math.min(first, second), profitHigh: Math.max(first, second) };
  }

  

  /**
   * Chest-centered profit model (per-chest EV after keys), then subtract food/day.
   *
   * Regular chest after-keys EV:
   *   (chestEV_afterTax - chestKeyPrice - entryKeyPrice)
   *
   * Refined chest after-keys EV:
   *   (refinedEV_afterTax - chestKeyPrice)
   *
   * Profit/day:
   *   regularAfterKeysEV * chestCount + refinedAfterKeysEV * refinedCount - foodPerDay
   *
   * Pessimistic (Low): loot @ bid, keys @ ask
   * Optimistic  (High): loot @ ask, keys @ bid
   */
  function computeChestCenteredProfitRangeAfterTaxAndFood({
    chestCount,
    refinedCount,
    chestCoins = 0,
    runeCount, runeBid, runeAsk,
    chestEvBid,
    chestEvAsk,
    refinedEvBid,
    refinedEvAsk,
    entryAsk,
    entryBid,
    chestKeyAsk,
    chestKeyBid,
    taxRate,
    foodPerDay = 0,
  }) {
    const t = Number.isFinite(taxRate) ? taxRate : getDefaultTaxRate();
    const tax = Math.max(0, Math.min(1, t));

    const cc = safe0(chestCount);
    const rc = safe0(refinedCount);
    const food = safe0(foodPerDay);

    const chestEv = orderedPair(chestEvBid, chestEvAsk);
    const refinedEv = orderedPair(refinedEvBid, refinedEvAsk);
    const chestNetLow = chestEv.low * (1 - tax) + chestCoins * tax;
    const refinedNetLow = refinedEv.low * (1 - tax);
    const chestNetHigh = chestEv.high * (1 - tax) + chestCoins * tax;
    const refinedNetHigh = refinedEv.high * (1 - tax);

    const entryCost = orderedPair(entryAsk, entryBid);
    const chestKeyCost = orderedPair(chestKeyAsk, chestKeyBid);

    const regAfterLow = chestNetLow - chestKeyCost.high - entryCost.high;
    const refAfterLow = refinedNetLow - chestKeyCost.high;

    const regAfterHigh = chestNetHigh - chestKeyCost.low - entryCost.low;
    const refAfterHigh = refinedNetHigh - chestKeyCost.low;

    const rune = orderedPair(runeBid, runeAsk);
    const netRunes = safe0(runeCount) * (1 - tax);
    const profitLow = netRunes * rune.low + (regAfterLow * cc) + (refAfterLow * rc) - food;
    const profitHigh = netRunes * rune.high + (regAfterHigh * cc) + (refAfterHigh * rc) - food;

    return {
      profitLow,
      profitHigh,
      regAfterLow,
      refAfterLow,
      regAfterHigh,
      refAfterHigh,
    };
  }

  /**
   * Chest-centered single-point profit model (per-chest EV after keys),
   * then subtract food/day.
   *
   * This is used for the non-range "standard" display.
   */
  function computeChestCenteredProfitPointAfterTaxAndFood({
    chestCount,
    refinedCount,
    chestCoins = 0,
    runeCount, runePrice,
    chestEv,
    refinedEv,
    entryPrice,
    chestKeyPrice,
    taxRate,
    foodPerDay = 0,
  }) {
    const t = Number.isFinite(taxRate) ? taxRate : getDefaultTaxRate();
    const tax = Math.max(0, Math.min(1, t));

    const cc = safe0(chestCount);
    const rc = safe0(refinedCount);
    const food = safe0(foodPerDay);

    const chestNet = safe0(chestEv) * (1 - tax) + chestCoins * tax;
    const refinedNet = safe0(refinedEv) * (1 - tax);
    const e = safe0(entryPrice);
    const k = safe0(chestKeyPrice);

    const regAfter = chestNet - k - e;
    const refAfter = refinedNet - k;
    const profit = safe0(runeCount) * safe0(runePrice) * (1 - tax) + (regAfter * cc) + (refAfter * rc) - food;

    return { profit, regAfter, refAfter };
  }

  /**
   * Helper for the profit tooltip (average of bid/ask),
   * using chest-centered "after keys" profit and subtracting food/day.
   */
  function computeAveragesForTooltip({
    chestCount,
    refinedCount,
    entryKeys,
    chestKeys,
    runeCount,
    evBid,
    evAsk,
    prices,
    taxRate,
    foodPerDay = 0,
  }) {
    const chestEvBid = safe0(evBid?.chestEv);
    const chestEvAsk = safe0(evAsk?.chestEv);
    const refinedEvBid = safe0(evBid?.refinedChestEv);
    const refinedEvAsk = safe0(evAsk?.refinedChestEv);

    const entryAsk = safe0(prices?.entryAsk);
    const entryBid = safe0(prices?.entryBid);
    const chestKeyAsk = safe0(prices?.chestKeyAsk);
    const chestKeyBid = safe0(prices?.chestKeyBid);

    const C_gross_avg = (chestEvBid + chestEvAsk) / 2;
    const R_gross_avg = (refinedEvBid + refinedEvAsk) / 2;
    const E_avg = (entryAsk + entryBid) / 2;
    const K_avg = (chestKeyAsk + chestKeyBid) / 2;

    const t = Number.isFinite(taxRate) ? taxRate : getDefaultTaxRate();
    const tax = Math.max(0, Math.min(1, t));

    const C_net_avg = C_gross_avg * (1 - tax) + tax * (safe0(evBid?.chestCoins) + safe0(evAsk?.chestCoins)) / 2;
    const R_net_avg = R_gross_avg * (1 - tax);

    const cc = safe0(chestCount);
    const rc = safe0(refinedCount);
    const ek = safe0(entryKeys);
    const ck = safe0(chestKeys);
    const food = safe0(foodPerDay);

    const lootChestNet = C_net_avg * cc;
    const lootRefNet = R_net_avg * rc;
    const runeNet = safe0(runeCount) * (safe0(evBid?.runePrice) + safe0(evAsk?.runePrice)) / 2 * (1 - t);
    const lootNetTot = runeNet + lootChestNet + lootRefNet;

    const keysEntry = E_avg * ek;
    const keysChest = K_avg * ck;
    const keysTot = keysEntry + keysChest;

    const regAfterKeys = C_net_avg - E_avg - K_avg;
    const refAfterKeys = R_net_avg - K_avg;

    const profitBeforeFood = runeNet + (regAfterKeys * cc) + (refAfterKeys * rc);
    const profitAvg = profitBeforeFood - food;

    return {
      C_gross_avg,
      R_gross_avg,
      C_net_avg,
      R_net_avg,
      E_avg,
      K_avg,
      lootChestNet,
      lootRefNet,
      lootNetTot,
      keysEntry,
      keysChest,
      keysTot,
      regAfterKeys,
      refAfterKeys,
      food,
      profitBeforeFood,
      profitAvg,
    };
  }

  window.DungeonCalculations = {
    computeRunsPerDay,
    combatBuffExtraRate,
    clampCombatDropScrollCount,
    computeCombatDropScrollPlan,
    COMBAT_DROP_SCROLL_DURATION_MINUTES,
    COMBAT_DROP_SCROLL_EXTRA_RATE,
    applyCombatBuffToLootCount,
    computeBaseRefinedCount,
    rewardRates,
    computeRefinedPerRunRatio,
    computeLootCountsFor24h,
    getDefaultTaxRate,
    computeKeyCostRange,
    computeLootValueRange,
    computeProfitRangeAfterTax,
    computeChestCenteredProfitRangeAfterTaxAndFood,
    computeChestCenteredProfitPointAfterTaxAndFood,
    computeAveragesForTooltip,
  };
})();

