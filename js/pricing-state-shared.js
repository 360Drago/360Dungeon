// js/pricing-state-shared.js
(() => {
  "use strict";
  // Ownership: shared pricing-state helpers (saved snapshot access + key price derivation).
  // Invariant: preserve existing fallback semantics for ask/bid/legacy fields.

  function t(key, fallback) {
    const fn = window.SiteI18n?.t;
    if (typeof fn === "function") return fn(key, fallback);
    return fallback;
  }

  function getSavedRecordFromMap(savedMap, dungeonKey) {
    return (savedMap && typeof savedMap === "object") ? savedMap[dungeonKey] : null;
  }

  function normalizeModelFromSource(source) {
    const normalized = String(source || "").trim().toLowerCase();
    return (normalized === "manual" || normalized === "other" || normalized === "keyplanner" || normalized === "api")
      ? normalized
      : "api";
  }

  function normalizeApiSource(source) {
    return source === "other" ? "other" : "official";
  }

  function getEffectiveApiSource(model, opts = {}) {
    const activeApiSource = normalizeApiSource(opts?.activeApiSource);
    if (model === "other") return "other";
    if (model === "manual" || model === "keyplanner" || model === "api") return activeApiSource;
    return "official";
  }

  function getSavedByApiSource(apiSource, maps = {}) {
    const officialSaved = maps?.officialSaved;
    const otherSaved = maps?.otherSaved;
    return apiSource === "other" ? otherSaved : officialSaved;
  }

  function getSavedRecordByModel(opts = {}) {
    const dungeonKey = opts?.dungeonKey;
    const model = opts?.model;
    const saved = getSavedByApiSource(getEffectiveApiSource(model, opts), opts);
    return getSavedRecordFromMap(saved, dungeonKey);
  }

  function pickFiniteOrFallback(obj, primaryKey, fallbackKey) {
    if (obj && Object.hasOwn(obj, primaryKey)) return obj[primaryKey] > 0 ? obj[primaryKey] : null;
    if (obj && Number.isFinite(obj[fallbackKey]) && obj[fallbackKey] > 0) return obj[fallbackKey];
    return null;
  }

  function getSavedKeyPricesAB(savedMap, dungeonKey) {
    const per = getSavedRecordFromMap(savedMap, dungeonKey);
    const entryAsk = pickFiniteOrFallback(per, "entryAsk", "entry");
    const entryBid = pickFiniteOrFallback(per, "entryBid", "entry");
    const chestAsk = pickFiniteOrFallback(per, "chestKeyAsk", "chestKey");
    const chestBid = pickFiniteOrFallback(per, "chestKeyBid", "chestKey");
    return { entryAsk, entryBid, chestKeyAsk: chestAsk, chestKeyBid: chestBid };
  }

  function applyManualKeyOverrides(basePrices, manualSaved) {
    const base = (basePrices && typeof basePrices === "object")
      ? basePrices
      : { entryAsk: null, entryBid: null, chestKeyAsk: null, chestKeyBid: null };
    const entry = (manualSaved && Number.isFinite(manualSaved.entry)) ? manualSaved.entry : null;
    const chest = (manualSaved && Number.isFinite(manualSaved.chest)) ? manualSaved.chest : null;
    return {
      entryAsk: Number.isFinite(entry) ? entry : base.entryAsk,
      entryBid: Number.isFinite(entry) ? entry : base.entryBid,
      chestKeyAsk: Number.isFinite(chest) ? chest : base.chestKeyAsk,
      chestKeyBid: Number.isFinite(chest) ? chest : base.chestKeyBid,
    };
  }

  function getPricesABForModel(opts = {}) {
    const {
      dungeonKey,
      model,
      officialSaved,
      otherSaved,
      manualSaved,
      keyImportPrices,
    } = opts || {};
    if (model === "keyplanner") {
      const imported = keyImportPrices && typeof keyImportPrices === "object"
        ? keyImportPrices
        : null;
      return {
        entryAsk: Number.isFinite(imported?.entryAsk) ? imported.entryAsk : -1,
        entryBid: Number.isFinite(imported?.entryBid) ? imported.entryBid : -1,
        chestKeyAsk: Number.isFinite(imported?.chestKeyAsk) ? imported.chestKeyAsk : -1,
        chestKeyBid: Number.isFinite(imported?.chestKeyBid) ? imported.chestKeyBid : -1,
      };
    }
    if (model === "api") {
      return getSavedKeyPricesAB(getSavedByApiSource(getEffectiveApiSource("api", opts), opts), dungeonKey);
    }
    if (model === "manual") {
      const base = getSavedKeyPricesAB(getSavedByApiSource(getEffectiveApiSource("manual", opts), opts), dungeonKey);
      return applyManualKeyOverrides(base, manualSaved);
    }
    if (model === "other") return getSavedKeyPricesAB(otherSaved, dungeonKey);
    return getSavedKeyPricesAB(officialSaved, dungeonKey);
  }

  // Use the planner only when neither side is priced. Manual zero is valid.
  async function withCraftCosts(dungeonKey, raw, apiSource) {
    const missing = ["entry", "chestKey"].filter(key =>
      !["Ask", "Bid"].some(side => Number.isFinite(raw?.[key + side]) && raw[key + side] >= 0));
    if (!missing.length || raw?.buyMode) return raw;
    const plan = await window.DungeonKeyPricingImportShared?.ensureImportedPricing(dungeonKey, { apiSource });
    if (!plan) return raw;
    const result = { ...raw, craftKeys: [] };
    for (const key of missing) {
      const price = plan[key + "Price"];
      if (Number.isFinite(price) && price >= 0) {
        result[key + "Ask"] = result[key + "Bid"] = price;
        result.craftKeys.push(key);
      } else result.missingIngredients = plan.missingIngredients;
    }
    return result;
  }

  // Keep missing quotes in the snapshot. Only the profit calculation may
  // substitute the opposite key quote or omit an unavailable cost.
  function estimateKeyPrices(dungeonKey, raw, includeAsk) {
    const ids = window.DungeonMetaShared.marketHridsForUiKey(dungeonKey);
    const prices = {};
    const omitted = [];
    const substituted = [];
    const valid = v => Number.isFinite(v) && v >= 0;
    for (const key of ["entry", "chestKey"]) {
      const name = window.InitCharacterData.itemDetailMap[ids[key]].name;
      const ask = raw?.[key + "Ask"];
      const bid = raw?.[key + "Bid"];
      prices[key + "Ask"] = valid(ask) ? ask : valid(bid) ? bid : 0;
      prices[key + "Bid"] = valid(bid) ? bid : prices[key + "Ask"];
      if (!valid(bid) && !valid(ask)) omitted.push(name);
      else if (!valid(bid) || (includeAsk && !valid(ask))) {
        const a = t("ui.ask", "Ask");
        const b = t("ui.bid", "Bid");
        substituted.push(name + " (" + (valid(bid) ? a + " → " + b : b + " → " + a) + ")");
      }
    }
    const notes = [];
    if (raw?.craftKeys?.length) {
      const names = raw.craftKeys.map(key => window.InitCharacterData.itemDetailMap[ids[key]].name);
      notes.push(t("ui.craftFallback", "Using crafting cost") + " — " + names.join(", "));
    }
    if (omitted.length) notes.push(t("ui.omittedKeys", "Key costs excluded") + " — " + omitted.join(", "));
    if (raw?.missingIngredients?.length) {
      const names = raw.missingIngredients.map(id => window.InitCharacterData.itemDetailMap[id]?.name || id);
      notes.push(t("ui.missingIngredients", "Missing ingredient prices") + " — " + names.join(", "));
    }
    if (substituted.length) notes.push(t("ui.keyQuoteFallback", "Missing key quote → price used") + " — " + substituted.join(", "));
    return { prices, notes };
  }

  function missingLootPrices(ev, { refined, rune }) {
    const names = new Set();
    for (const item of ev?.missingItems || []) {
      const name = item.replace(/^\(no price\) /, "");
      if (refined || name !== ev.refinedShardName) names.add(name);
    }
    if (rune && !Number.isFinite(ev?.runePrice)) names.add(t("ui.rune", "Purity Rune"));
    return names;
  }

  function profitNotes(keyEstimate, evBid, evAsk, loot) {
    const notes = [...keyEstimate.notes];
    const bid = missingLootPrices(evBid, loot);
    const ask = evAsk ? missingLootPrices(evAsk, loot) : bid;
    const missing = [...new Set([...bid, ...ask])].map(name => {
      if (bid.has(name) && ask.has(name)) return name;
      const side = bid.has(name) ? t("ui.bid", "Bid") : t("ui.ask", "Ask");
      return name + " (" + side + ")";
    });
    if (missing.length) notes.push(t("ui.omittedLoot", "Missing loot prices excluded") + " — " + missing.join(", "));
    return notes;
  }

  function pricingModelLabel(model, opts = {}) {
    if (model === "api") {
      return normalizeApiSource(opts?.activeApiSource) === "other"
        ? t("ui.mooket", "Mooket")
        : t("ui.official", "Official");
    }
    if (model === "official") return t("ui.official", "Official");
    if (model === "keyplanner") {
      return normalizeApiSource(opts?.activeApiSource) === "other"
        ? t("ui.keysPlannerPlusMooket", "Keys Planner + Mooket")
        : t("ui.keysPlannerPlusOfficial", "Keys Planner + Official");
    }
    if (model === "manual") {
      return normalizeApiSource(opts?.activeApiSource) === "other"
        ? t("ui.manualPlusMooket", "Manual + Mooket")
        : t("ui.manualPlusOfficial", "Manual + Official");
    }
    return t("ui.mooket", "Mooket");
  }

  window.DungeonPricingStateShared = {
    getSavedRecordFromMap,
    normalizeModelFromSource,
    normalizeApiSource,
    getEffectiveApiSource,
    getSavedByApiSource,
    getSavedRecordByModel,
    pickFiniteOrFallback,
    getSavedKeyPricesAB,
    applyManualKeyOverrides,
    getPricesABForModel,
    withCraftCosts,
    estimateKeyPrices,
    profitNotes,
    pricingModelLabel,
  };
})();

