(function () {
  // ===== Storage keys =====
  const KEY_COUNTS = "dungeon.simCounts";
  const KEY_LOOT_COUNTS = "dungeon.lootCounts";
  const KEY_SELECTED_DUNGEON = "dungeon.selectedDungeon";
  const KEY_SELECTED_TIER = "dungeon.selectedTier";
  const KEY_PRICING_MODEL = "dungeon.pricingModel";
  const KEY_ACTIVE_API_SOURCE = "dungeon.activeApiSource.v1";
  const KEY_ADVANCED_MODE = "dungeon.advancedMode";
  const KEY_VIEW_MODE = "dungeon.viewMode.v1";
  const KEY_LOOT_OVERRIDE_ENABLED = "dungeon.lootOverrideEnabled";
  const KEY_LOOT_PRICE_OVERRIDES = "dungeon.lootPriceOverrides";
  const KEY_FOOD_PER_DAY = "dungeon.foodPerDay";
  const KEY_ZONE_COMPARE_MIRROR_BACKSLOT = "dungeon.zoneCompare.mirrorBackslot.v1";
  const KEY_ZONE_COMPARE_FOOD = "dungeon.zoneCompare.food.v3";
  const KEY_ZONE_COMPARE_MINUTES = "dungeon.zoneCompare.minutes.v3";
  const KEY_FOOD_PER_DAY_BY_CONTEXT = "dungeon.foodPerDayByContext.v1";
  const DEFAULT_FOOD_PER_DAY = "10m";
  const KEY_RANGE_ENABLED = "dungeon.rangeEnabled";
  const MIRROR_OF_PROTECTION_HRID = "/items/mirror_of_protection";
  const BACKSLOT_HRIDS = [
    "/items/enchanted_cloak",
    "/items/sinister_cape",
    "/items/chimerical_quiver",
  ];


  const KEY_OFFICIAL_REFRESH = "dungeon.officialLastRefresh";
  const KEY_OTHER_REFRESH = "dungeon.otherLastRefresh";
  const KEY_OFFICIAL_SOURCE_REFRESH = "dungeon.officialSourceRefresh.v1";
  const KEY_OTHER_SOURCE_REFRESH = "dungeon.otherSourceRefresh.v1";
  const KEY_OFFICIAL_PRICES = "dungeon.officialPrices"; // per-dungeon
  const KEY_OTHER_PRICES = "dungeon.otherPrices";       // per-dungeon (mooket)
  const KEY_FORCE_API_FAILURE_UNTIL = "dungeon.debug.forceApiFailureUntil.v1";

  // Pricing endpoints
  const PRICE_API = {
    official: "https://www.milkywayidle.com/game_data/marketplace.json",
    mooket: "https://mooket.qi-e.top/market/api.json",
  };
  const API_FETCH_CACHE_TTL_MS = 20 * 1000;
  const apiFetchCache = {
    official: { at: 0, result: null },
    mooket: { at: 0, result: null },
  };
  const apiFetchInFlight = {
    official: null,
    mooket: null,
  };

  // Auto-refresh each API source roughly one hour after its last successful refresh.
  const API_AUTO_REFRESH_INTERVAL_MS = 60 * 60 * 1000;
  const API_AUTO_REFRESH_IDLE_POLL_MS = 5 * 60 * 1000;


  const KEY_MANUAL = "dungeon.manualInputs";
  const KEY_RUN_INPUTS = "dungeon.runInputs";
  const KEY_RUN_INPUTS_BY_CONTEXT = "dungeon.runInputsByContext.v1";

  const KEY_PANEL_OPEN = "dungeon.panelOpen"; // remembers open/closed panel states

  // ===== Elements =====
  const brand = document.getElementById("brand");
  const advModeToggle = document.getElementById("advMode");
  const tokenShopToggle = document.getElementById("tokenShopToggle");
  const keysToggle = document.getElementById("keysToggle");
  const zoneCompareToggle = document.getElementById("zoneCompareToggle");

  const cards = Array.from(document.querySelectorAll(".card"));
  const selectionBar = document.getElementById("selectionBar");
  const barMarker = document.getElementById("barMarker");
  const personalLootBanner = document.getElementById("personalLootBanner");

  const tierButtons = Array.from(document.querySelectorAll(".tierBtn"));
  const tierHint = document.getElementById("tierHint");
  const ALLOWED_DUNGEON_KEYS = new Set(
    cards.map((card) => String(card?.dataset?.dungeon || "").trim().toLowerCase()).filter(Boolean)
  );
  const ALLOWED_TIER_KEYS = new Set(
    tierButtons.map((btn) => String(btn?.dataset?.tier || "").trim().toUpperCase()).filter(Boolean)
  );
  const ALLOWED_VIEW_MODES = new Set(["quick", "advanced", "tokenShop", "keys", "zoneCompare"]);

  function sanitizeSelectedDungeonKey(raw) {
    const key = String(raw == null ? "" : raw).trim().toLowerCase();
    if (!key) return "";
    return ALLOWED_DUNGEON_KEYS.has(key) ? key : "";
  }

  function sanitizeSelectedTierKey(raw) {
    const tier = String(raw == null ? "" : raw).trim().toUpperCase();
    if (!tier) return "";
    return ALLOWED_TIER_KEYS.has(tier) ? tier : "";
  }

  function sanitizePricingModel(raw) {
    const model = String(raw == null ? "" : raw).trim().toLowerCase();
    if (model === "manual" || model === "keyplanner" || model === "api") return model;
    if (model === "official" || model === "other") return "api";
    return "api";
  }

  function isKeyPlannerModel(model = pricingModel) {
    return sanitizePricingModel(model) === "keyplanner";
  }

  function sanitizeApiSource(raw) {
    const source = String(raw == null ? "" : raw).trim().toLowerCase();
    const shared = getPricingStateShared();
    if (shared && typeof shared.normalizeApiSource === "function") {
      return shared.normalizeApiSource(source);
    }
    return source === "other" ? "other" : "official";
  }

  function sanitizeViewMode(raw) {
    const normalized = String(raw == null ? "" : raw).trim().toLowerCase();
    if (!normalized) return "";
    if (normalized === "quick") return "quick";
    if (normalized === "advanced") return "advanced";
    if (normalized === "tokenshop" || normalized === "token") return "tokenShop";
    if (normalized === "keys") return "keys";
    if (normalized === "zonecompare" || normalized === "zone") return "zoneCompare";
    return "";
  }

  const selectionSummary = document.getElementById("selectionSummary");
  const quickStartHint = document.getElementById("quickStartHint");
  const resetBtn = document.getElementById("resetBtn");
  const optionsHeader = document.querySelector(".optionsHeader");

  // Status stack
  const statusDungeon = document.getElementById("statusDungeon");
  const statusTier = document.getElementById("statusTier");
  const statusPricing = document.getElementById("statusPricing");
  const statusPricingApiTip = document.getElementById("statusPricingApiTip");
  const statusClear = document.getElementById("statusClear");
  const statusBuff = document.getElementById("statusBuff");

  // Panels
  const panels = Array.from(document.querySelectorAll(".panel.accordion"));
  const pricingPanel = document.querySelector('.panel.accordion[data-panel="pricing"]');
  const runPanel = document.querySelector('.panel.accordion[data-panel="run"]');

  const pricingSummaryLine = document.getElementById("pricingSummaryLine");
  const pricingPill = document.getElementById("pricingPill");
  const runSummaryLine = document.getElementById("runSummaryLine");
  const runPill = document.getElementById("runPill");

  // Pricing
  const pricingCards = Array.from(document.querySelectorAll(".choiceCard"));
  const pricingRadios = Array.from(document.querySelectorAll('input[name="pricing"]'));

  const officialAge = document.getElementById("officialAge");
  const officialRefreshStamp = document.getElementById("officialRefreshStamp");
  const officialRefreshBtn = document.getElementById("officialRefreshBtn");
  const officialRefreshRow = officialRefreshBtn?.closest(".row") || null;
  const apiPricingChoiceTag = document.getElementById("apiPricingChoiceTag");

  const otherRefreshBtn = document.getElementById("otherRefreshBtn");
  const otherStatus = document.getElementById("otherStatus");
  const otherRefreshRow = otherRefreshBtn?.closest(".row") || null;
  const apiSourceTag = document.getElementById("apiSourceTag");
  const apiSourceCurrentBtn = document.getElementById("apiSourceCurrentBtn");
  const apiSourceActiveLabel = document.getElementById("apiSourceActiveLabel");
  const apiSourceActiveValue = document.getElementById("apiSourceActiveValue");
  const apiSourceMenu = document.getElementById("apiSourceMenu");
  const apiSourceOfficialOption = document.getElementById("apiSourceOfficialOption");
  const apiSourceOtherOption = document.getElementById("apiSourceOtherOption");
  const apiSourceLoadState = {
    official: { status: "idle", error: "" },
    other: { status: "idle", error: "" },
  };

  const manualEntry = document.getElementById("manualEntry");
  const manualChest = document.getElementById("manualChest");
  const manualEntryErr = document.getElementById("manualEntryErr");
  const manualChestErr = document.getElementById("manualChestErr");

  const manualEntrySlider = document.getElementById("manualEntrySlider");
  const manualChestSlider = document.getElementById("manualChestSlider");
  const keyPlannerPreview = document.getElementById("keyPlannerPreview");
  const keyPlannerDetails = document.getElementById("keyPlannerDetails");
  const keyPlannerOpenBtn = document.getElementById("keyPlannerOpenBtn");

  // Run inputs
  const clearTime = document.getElementById("clearTime");
  const clearTimeErr = document.getElementById("clearTimeErr");
  const playerBuff = document.getElementById("playerBuff");
  const playerBuffErr = document.getElementById("playerBuffErr");
  const playerBuffValue = document.getElementById("playerBuffValue");
  // Simple mode (non-advanced) quick inputs + results
  const simpleStage = document.getElementById("simpleStage");
  const simpleBuffCustom = document.getElementById("simpleBuffCustom");
  const simpleBuffErr = document.getElementById("simpleBuffErr");
  const simpleBuffValue = document.getElementById("simpleBuffValue");
  const simpleClearTime = document.getElementById("simpleClearTime");
  const simpleClearTimeErr = document.getElementById("simpleClearTimeErr");
  const simpleSimulateBtn = document.getElementById("simpleSimulateBtn");

  const simplePricingLine = document.getElementById("simplePricingLine");
  const simpleOfficialRefreshBtn = document.getElementById("simpleOfficialRefreshBtn");

  const simpleResultsCard = document.getElementById("simpleResultsCard");
  const simpleEntryKeys = document.getElementById("simpleEntryKeys");
  const simpleChestKeys = document.getElementById("simpleChestKeys");
  const simpleRunsPerDay = document.getElementById("simpleRunsPerDay");
  const simpleDungeonIcon = document.getElementById("simpleDungeonIcon");
  const simpleEntryKeyIcon = document.getElementById("simpleEntryKeyIcon");
  const simpleChestKeyIcon = document.getElementById("simpleChestKeyIcon");
  const simpleProfitBox = document.getElementById("simpleProfitBox");
  const simpleProfitDay = document.getElementById("simpleProfitDay");
  const simpleProfitHour = document.getElementById("simpleProfitHour");
  const simpleResultsSub = document.getElementById("simpleResultsSub");

  // Advanced results (advanced tab)
  const advResultsCard = document.getElementById("advResultsCard");
  const advEntryKeys = document.getElementById("advEntryKeys");
  const advChestKeys = document.getElementById("advChestKeys");
  const advRunsPerDay = document.getElementById("advRunsPerDay");
  const advDungeonIcon = document.getElementById("advDungeonIcon");
  const advEntryKeyIcon = document.getElementById("advEntryKeyIcon");
  const advChestKeyIcon = document.getElementById("advChestKeyIcon");
  const advProfitBox = document.getElementById("advProfitBox");
  const advProfitDay = document.getElementById("advProfitDay");
  const advProfitHour = document.getElementById("advProfitHour");
  const advResultsSub = document.getElementById("advResultsSub");
  const advToggleRange = document.getElementById("advToggleRange");
  const advFoodPerDay = document.getElementById("advFoodPerDay");
  const combatDropScrollBox = document.getElementById("combatDropScrollBox");
  const combatDropScrollCountInput = document.getElementById("combatDropScrollCount");
  const combatDropScrollPlan = document.getElementById("combatDropScrollPlan");


  // Manual loot price overrides (advanced-only)
  const lootOverrideSection = document.getElementById("lootOverrideSection");
  const lootOverrideToggle = document.getElementById("lootOverrideToggle");
  const lootOverrideToggleHost = document.getElementById("lootOverrideToggleHost");
  const lootOverrideFilter = document.getElementById("lootOverrideFilter");
  const lootOverrideResetBtn = document.getElementById("lootOverrideResetBtn");
  const lootOverrideList = document.getElementById("lootOverrideList");
  const lootOverrideHint = document.getElementById("lootOverrideHint");

  // Simulate
  const simulateBtn = document.getElementById("simulateBtn");
  // ===== Cow Peek Easter Egg =====
  const COW_PEEK_CHANCE = 0.12; // 12% chance per successful simulate click
  const cowPeekTimers = new WeakMap();

  function ensureBtnWrappedWithCow(btn) {
    if (!btn) return null;

    // If already wrapped, just return the wrapper
    const existingWrap = btn.closest(".simBtnWrap");
    if (existingWrap) return existingWrap;

    // Create wrapper and move the button into it
    const wrap = document.createElement("div");
    wrap.className = "simBtnWrap";

    const parent = btn.parentNode;
    parent.insertBefore(wrap, btn);
    wrap.appendChild(btn);

    // Create cow layer behind the button
    const layer = document.createElement("div");
    layer.className = "cowPeekLayer";
    layer.setAttribute("aria-hidden", "true");

    const burst = document.createElement("div");
    burst.className = "cowPeekBurst";

    const img = document.createElement("img");
    img.className = "cowPeekImg";
    img.alt = "";
    img.src = "./assets/Svg/Cow.svg";

    layer.appendChild(burst);
    layer.appendChild(img);

    // Put layer behind the button (lower z-index; wrapper handles stacking)
    wrap.insertBefore(layer, btn);

    return wrap;
  }

  function maybeCowPeek(btn) {
    if (!btn) return;
    if (Math.random() > COW_PEEK_CHANCE) return;

    const wrap = ensureBtnWrappedWithCow(btn);
    if (!wrap) return;

    // Restart animation cleanly
    wrap.classList.remove("cow-peek");
    // Force reflow so animation can retrigger
    void wrap.offsetWidth;
    wrap.classList.add("cow-peek");

    const prev = cowPeekTimers.get(wrap);
    if (prev) window.clearTimeout(prev);
    const t = window.setTimeout(() => {
      wrap.classList.remove("cow-peek");
    }, 950);
    cowPeekTimers.set(wrap, t);
  }

  const toast = document.getElementById("toast");

  // Easter egg walker elements
  const eggWalker = document.getElementById("eggWalker");
  const eggWalkerImg = document.getElementById("eggWalkerImg");

  // Simulation Overview loot UI
  const lootEntryIcon = document.getElementById("lootEntryIcon");
  const lootChestKeyIcon = document.getElementById("lootChestKeyIcon");
  const lootChestIcon = document.getElementById("lootChestIcon");
  const lootRefinedIcon = document.getElementById("lootRefinedIcon");

  const lootEntryQty = document.getElementById("lootEntryQty");
  const lootChestKeyQty = document.getElementById("lootChestKeyQty");
  const lootChestQty = document.getElementById("lootChestQty");
  const lootRefinedQty = document.getElementById("lootRefinedQty");

  const lootRefinedBox = document.getElementById("lootRefinedBox");
  const overviewKeySavingsInfoBtn = document.getElementById("overviewKeySavingsInfoBtn");

  const lootEntryEach = document.getElementById("lootEntryEach");
  const lootEntryTotal = document.getElementById("lootEntryTotal");
  const lootChestKeyEach = document.getElementById("lootChestKeyEach");
  const lootChestKeyTotal = document.getElementById("lootChestKeyTotal");
  const lootChestEv = document.getElementById("lootChestEv");
  const lootTokenValue = document.getElementById("lootTokenValue");
  const lootRefinedChestEv = document.getElementById("lootRefinedChestEv");


  // Dungeon-specific walker sprite pool
  const WALKER_SVGS = {
    constellation_temple: ["./assets/Svg/orions_star.svg"],
    sinister_circus: ["./assets/Svg/Deranged_jester.svg"],
    enchanted_fortress: [
      "./assets/Svg/Enchanted_king.svg",
      "./assets/Svg/Enchanted_queen.svg"
    ],
    chimerical_den: ["./assets/Svg/Griffin.svg"],
    pirate_cove: ["./assets/Svg/The_kraken.svg"],
  };

  // Marketplace HRIDs for the entry key + chest key (used by official & mooket APIs)
  const MARKET_HRIDS = Object.fromEntries(window.DungeonMetaShared.uiKeys.map(key =>
    [key, window.DungeonMetaShared.marketHridsForUiKey(key)]));

  function marketHridsForDungeon(dungeonKey) {
    const shared = getDungeonMetaShared();
    if (shared && typeof shared.marketHridsForUiKey === "function") {
      const hrids = shared.marketHridsForUiKey(dungeonKey);
      if (hrids) return hrids;
    }
    return MARKET_HRIDS[dungeonKey] || null;
  }


  // ===== Helpers =====
  function safeJSONParse(str, fallback) {
    try { return JSON.parse(str); } catch { return fallback; }
  }

  function getShared(name) {
    return window[name] || null;
  }

  function getStorageShared() {
    return getShared("DungeonStorageShared");
  }

  function storageCall(methodName, ...args) {
    const method = getStorageShared()?.[methodName];
    if (typeof method === "function") return method(...args);
    return localStorage[methodName](...args);
  }

  function getPricingStateShared() {
    return getShared("DungeonPricingStateShared");
  }

  function getKeyPricingImportShared() {
    return getShared("DungeonKeyPricingImportShared");
  }

  function getPricingRefreshShared() {
    return getShared("DungeonPricingRefreshShared");
  }

  function getSelectionUiShared() {
    return getShared("DungeonSelectionUiShared");
  }

  function getUiStateShared() {
    return getShared("DungeonUiStateShared");
  }

  function getNumberShared() {
    return getShared("DungeonNumberShared");
  }

  function getPlayerInputShared() {
    return getShared("DungeonPlayerInputShared");
  }

  function getDungeonMetaShared() {
    return getShared("DungeonMetaShared");
  }

  function getPersonalLootImportShared() {
    return getShared("DungeonPersonalLootImportShared");
  }

  function storageGetItem(key) {
    return storageCall("getItem", key);
  }

  function storageSetItem(key, value) {
    storageCall("setItem", key, value);
  }

  function storageRemoveItem(key) {
    storageCall("removeItem", key);
  }

  function storageGetJson(key, fallback) {
    const shared = getStorageShared();
    if (shared && typeof shared.getJson === "function") {
      return shared.getJson(key, fallback, safeJSONParse);
    }
    return safeJSONParse(storageGetItem(key), fallback);
  }

  function storageSetJson(key, value) {
    const shared = getStorageShared();
    if (shared && typeof shared.setJson === "function") {
      shared.setJson(key, value);
      return;
    }
    storageCall("setItem", key, JSON.stringify(value));
  }

  function loadLootPriceOverrides() {
    const obj = storageGetJson(KEY_LOOT_PRICE_OVERRIDES, {});
    if (!obj || typeof obj !== 'object') return {};
    const cleaned = {};
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) { cleaned[k] = Math.round(v); continue; }
      if (v && typeof v === 'object') {
        const mode = (typeof v.mode === 'string') ? v.mode : null;
        const price = (typeof v.price === 'number' && Number.isFinite(v.price)) ? Math.round(v.price) : undefined;
        if (mode === 'Bid' || mode === 'Ask') cleaned[k] = (typeof price === 'number' && price > 0) ? { mode, price } : { mode };
        else if (mode === 'Custom' && typeof price === 'number') cleaned[k] = { mode: 'Custom', price };
        continue;
      }
    }
    return cleaned;
  }

  function readOptionalNonNegativePrice(value) {
    if (typeof value === "number") return Number.isFinite(value) && value >= 0 ? value : null;
    if (value == null) return null;
    const text = String(value).trim();
    if (!text) return null;
    const n = Number(text);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }

  function readOptionalPositivePrice(value) {
    const n = readOptionalNonNegativePrice(value);
    return n != null && n > 0 ? n : null;
  }

  function saveLootPriceOverrides(map) {
    try {
      storageSetJson(KEY_LOOT_PRICE_OVERRIDES, map || {});
    } catch { /* ignore */ }
    try {
      document.dispatchEvent(new CustomEvent("dungeon:loot-overrides-changed", {
        detail: {
          enabled: !!lootOverrideEnabled,
          overrides: map || {},
          source: "advanced",
        },
      }));
    } catch { /* ignore */ }
  }

  function getLootOverrideMode(raw) {
    if (typeof raw === "number" && Number.isFinite(raw) && raw >= 0) return "Custom";
    if (!raw || typeof raw !== "object") return "";
    const mode = typeof raw.mode === "string" ? raw.mode : "";
    if (mode === "Ask" || mode === "Bid" || mode === "Custom") return mode;
    return "";
  }

  function syncLootOverrideStateFromStorage() {
    lootOverrideEnabled = storageGetItem(KEY_LOOT_OVERRIDE_ENABLED) === "1";
    lootPriceOverrides = loadLootPriceOverrides();
  }

  function setLootOverrideEnabled(on) {
    lootOverrideEnabled = !!on;
    try { storageSetItem(KEY_LOOT_OVERRIDE_ENABLED, lootOverrideEnabled ? "1" : "0"); } catch { /* ignore */ }
    if (lootOverrideToggle) lootOverrideToggle.checked = lootOverrideEnabled;
    if (lootOverrideSection) lootOverrideSection.classList.toggle("isOn", lootOverrideEnabled);
    if (lootOverrideToggleHost) {
      lootOverrideToggleHost.dataset.tip = lootOverrideEnabled
        ? i18nT("ui.toggleOff", "Toggle off")
        : i18nT("ui.toggleOn", "Toggle on");
    }
    try {
      document.dispatchEvent(new CustomEvent("dungeon:loot-overrides-changed", {
        detail: {
          enabled: !!lootOverrideEnabled,
          overrides: lootPriceOverrides || {},
          source: "advanced",
        },
      }));
    } catch { /* ignore */ }
  }

  function getActiveLootOverrides() {
    syncLootOverrideStateFromStorage();
    if (!lootOverrideEnabled) return null;
    return lootPriceOverrides || {};
  }

  function getBackslotPolicyOverrides(marketSlim) {
    const overrides = {};
    const mirrorEnabled = storageGetItem(KEY_ZONE_COMPARE_MIRROR_BACKSLOT) === "1";
    let defaultPrice = 0;

    if (mirrorEnabled) {
      const mirrorRow = marketSlim?.[MIRROR_OF_PROTECTION_HRID] || null;
      const bid = mirrorRow?.b;
      const ask = mirrorRow?.a;
      const mirrorPrice = (Number.isFinite(bid) && bid >= 0)
        ? bid
        : ((Number.isFinite(ask) && ask >= 0) ? ask : NaN);
      if (Number.isFinite(mirrorPrice) && mirrorPrice >= 0) defaultPrice = mirrorPrice;
    }

    BACKSLOT_HRIDS.forEach((hrid) => {
      overrides[hrid] = defaultPrice;
    });
    return overrides;
  }

  function getEffectiveLootOverrides(marketSlim) {
    const base = getActiveLootOverrides();
    const policy = getBackslotPolicyOverrides(marketSlim);
    if (!base && !policy) return null;
    return {
      ...(policy || {}),
      ...(base || {}),
    };
  }

  function buildMarketSlimFromJson(json, hridList) {
    const out = {};
    for (const hrid of (hridList || [])) {
      const ab = extractAskBidFromMarketJson(json, hrid);
      if (Number.isFinite(ab.ask) || Number.isFinite(ab.bid)) {
        out[hrid] = { a: ab.ask ?? null, b: ab.bid ?? null };
      }
    }
    return out;
  }

  function mergeDungeonSnapshot(store, dungeonKey, snapshot) {
    const base = (store && typeof store === "object") ? store : {};
    base[dungeonKey] = {
      ...(base[dungeonKey] || {}),
      ...(snapshot || {}),
    };
    return base;
  }

  async function computeDungeonEvSafe({ dungeonKey, marketData, sourceLabel }) {
    if (!marketData || !window.DungeonChestEV?.computeDungeonChestEV) return null;
    try {
      const ev = await window.DungeonChestEV.computeDungeonChestEV({
        dungeonKey,
        marketData,
        side: "bid",
      });
      if (ev?.missingItems?.length) console.warn("[EV missing items]", dungeonKey, ev.missingItems);
      return ev;
    } catch (e) {
      console.warn(`EV compute failed (${sourceLabel}):`, e);
      return null;
    }
  }

  async function buildMarketSlimSafe({ dungeonKey, sourceLabel, marketJson, marketData, hrids }) {
    if (!window.DungeonChestEV?.getEvRelevantHrids || !marketData) return null;
    try {
      const evHrids = await window.DungeonChestEV.getEvRelevantHrids(dungeonKey, marketData);
      const want = new Set([...(evHrids || []), hrids.entry, hrids.chestKey]);
      return buildMarketSlimFromJson(marketJson, Array.from(want));
    } catch (e) {
      console.warn(`Failed to build marketSlim (${sourceLabel}):`, e);
      return null;
    }
  }

  function resolveDungeonKeyPricesFromMarket(json, hrids) {
    const entryAB = extractAskBidFromMarketJson(json, hrids.entry);
    const chestAB = extractAskBidFromMarketJson(json, hrids.chestKey);

    // Use ASK (buy price). If ask is missing, fall back to BID.
    const entry = entryAB.ask ?? entryAB.bid;
    const chestKey = chestAB.ask ?? chestAB.bid;

    return { entryAB, chestAB, entry, chestKey };
  }


  function getEffectiveApiSource(model = pricingModel) {
    const shared = getPricingStateShared();
    if (shared && typeof shared.getEffectiveApiSource === "function") {
      return shared.getEffectiveApiSource(model, { activeApiSource });
    }
    if (model === "other") return "other";
    if (model === "manual" || model === "keyplanner" || model === "api") return activeApiSource;
    return "official";
  }

  function getSavedByApiSource(apiSource) {
    const shared = getPricingStateShared();
    if (shared && typeof shared.getSavedByApiSource === "function") {
      return shared.getSavedByApiSource(apiSource, { officialSaved, otherSaved });
    }
    return apiSource === "other" ? otherSaved : officialSaved;
  }

  function getCachedKeyPlannerImport(dungeonKey, opts = {}) {
    const shared = getKeyPricingImportShared();
    const apiSource = sanitizeApiSource(opts.apiSource || activeApiSource);
    if (shared && typeof shared.getCachedImportedPricing === "function") {
      return shared.getCachedImportedPricing(dungeonKey, { apiSource });
    }
    return {
      ok: false,
      ready: false,
      apiSource,
      entryAsk: -1,
      entryBid: -1,
      chestKeyAsk: -1,
      chestKeyBid: -1,
      tooltip: i18nT("ui.keysImportUnavailable", "Keys planner pricing is not ready yet."),
    };
  }

  async function ensureKeyPlannerImport(dungeonKey, opts = {}) {
    const shared = getKeyPricingImportShared();
    const apiSource = sanitizeApiSource(opts.apiSource || activeApiSource);
    if (shared && typeof shared.ensureImportedPricing === "function") {
      return await shared.ensureImportedPricing(dungeonKey, { apiSource, force: !!opts.force });
    }
    return getCachedKeyPlannerImport(dungeonKey, { apiSource });
  }

  function getSavedRecordByModel(dungeonKey, model = pricingModel) {
    const shared = getPricingStateShared();
    if (shared && typeof shared.getSavedRecordByModel === "function") {
      return shared.getSavedRecordByModel({ dungeonKey, model, activeApiSource, officialSaved, otherSaved });
    }
    const saved = getSavedByApiSource(getEffectiveApiSource(model));
    return getSavedRecordFromMap(saved, dungeonKey);
  }

  function apiSourceLabel(source = activeApiSource) {
    return sanitizeApiSource(source) === "other"
      ? i18nT("ui.mooket", "Mooket")
      : i18nT("ui.official", "Official");
  }

  function apiSourceRefreshStorageKey(source = activeApiSource) {
    return sanitizeApiSource(source) === "other" ? KEY_OTHER_REFRESH : KEY_OFFICIAL_REFRESH;
  }

  function apiSourcePayloadStorageKey(source = activeApiSource) {
    return sanitizeApiSource(source) === "other" ? KEY_OTHER_SOURCE_REFRESH : KEY_OFFICIAL_SOURCE_REFRESH;
  }

  function getMarketSlimForSelected() {
    return getSavedRecordByModel(selectedDungeon)?.marketSlim || null;
  }

  function getDefaultUnitPrice(hrid) {
    const slim = getMarketSlimForSelected();
    const e = slim?.[hrid];
    if (!e) return null;
    if (typeof e.b === "number" && e.b > 0) return e.b;

    return null;
  }

  function getMarketShared() {
    return getShared("DungeonMarketShared");
  }

  function getTimeShared() {
    return getShared("DungeonTimeShared");
  }

  function getTextShared() {
    return getShared("DungeonTextShared");
  }

  async function fetchOfficialMarketplaceJson() {
    return fetchApiSourceJsonCached("official", async () => {
      const fetchWithFallback = getMarketShared()?.fetchWithProxyFallback;
      if (typeof fetchWithFallback !== "function") return { json: null, usedProxy: false };
      return fetchWithFallback(PRICE_API.official, 12000);
    });
  }

  async function fetchMooketJson() {
    return fetchApiSourceJsonCached("mooket", async () => {
      const fetchWithFallback = getMarketShared()?.fetchWithProxyFallback;
      if (typeof fetchWithFallback !== "function") return { json: null, usedProxy: false };
      return fetchWithFallback(PRICE_API.mooket, 12000);
    });
  }

  function readApiFetchCache(apiSource) {
    const bucket = apiFetchCache[apiSource];
    if (!bucket || !bucket.result) return null;
    if ((Date.now() - bucket.at) > API_FETCH_CACHE_TTL_MS) return null;
    return bucket.result;
  }

  function fetchApiSourceJsonCached(apiSource, fetcher) {
    if (isApiFailureForced()) {
      return Promise.reject(new Error(i18nT("ui.apiTestFailure", "API disabled for testing.")));
    }
    const cached = readApiFetchCache(apiSource);
    if (cached) return Promise.resolve(cached);
    if (apiFetchInFlight[apiSource]) return apiFetchInFlight[apiSource];

    const run = (async () => {
      const result = await fetcher();
      apiFetchCache[apiSource] = {
        at: Date.now(),
        result,
      };
      return result;
    })().finally(() => {
      apiFetchInFlight[apiSource] = null;
    });

    apiFetchInFlight[apiSource] = run;
    return run;
  }

  function extractAskBidFromMarketJson(json, hrid) {
    const extractor = getMarketShared()?.extractAskBidFromMarketJson;
    if (typeof extractor === "function") return extractor(json, hrid);
    return { ask: null, bid: null };
  }

  function loadPerDungeonPrices(key) {
    const obj = storageGetJson(key, {});
    return (obj && typeof obj === "object") ? obj : {};
  }

  function savePerDungeonPrices(key, obj) {
    storageSetJson(key, obj || {});
  }

  function showToast(msg) {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add("show");
    scheduleApiSourceFooterVisibility();
    window.clearTimeout(showToast._t);
    showToast._t = window.setTimeout(() => {
      toast.classList.remove("show");
      scheduleApiSourceFooterVisibility();
    }, 1500);
  }

  function i18nT(key, fallback) {
    const translate = getTextShared()?.t;
    if (typeof translate === "function") return translate(key, fallback);
    return fallback;
  }

  function i18nF(key, fallback, vars = {}) {
    const translateFormat = getTextShared()?.tf;
    if (typeof translateFormat === "function") return translateFormat(key, fallback, vars);
    return String(fallback || "");
  }

  function formatCount(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) return "0";
    return Math.round(n).toLocaleString();
  }

  function escapeHtml(value) {
    const escape = getTextShared()?.escapeHtml;
    if (typeof escape === "function") return escape(value);
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalizeApiPayloadTimestamp(raw) {
    const text = String(raw == null ? "" : raw).trim();
    return text || "";
  }

  function parseApiPayloadTimestampMs(raw) {
    const text = normalizeApiPayloadTimestamp(raw);
    if (!text) return 0;
    if (/^\d+(\.\d+)?$/.test(text)) {
      const num = Number(text);
      if (Number.isFinite(num) && num > 0) {
        return num < 1000000000000 ? Math.round(num * 1000) : Math.round(num);
      }
    }
    const direct = Date.parse(text);
    if (Number.isFinite(direct) && direct > 0) return direct;
    const normalizedIso = text.replace(" UTC", "Z").replace(" ", "T");
    const fallback = Date.parse(normalizedIso);
    return Number.isFinite(fallback) && fallback > 0 ? fallback : 0;
  }

  function formatApiPayloadTimestamp(raw) {
    const text = normalizeApiPayloadTimestamp(raw);
    if (!text) return "—";
    const ts = parseApiPayloadTimestampMs(text);
    if (!ts) return text;
    const date = new Date(ts);
    const now = new Date();
    const opts = (date.getFullYear() === now.getFullYear())
      ? { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true }
      : { year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true };
    return date.toLocaleString([], opts);
  }

  function getStoredApiPayloadTimestamp(storageKey) {
    return normalizeApiPayloadTimestamp(storageGetItem(storageKey));
  }

  function getApiSourcePayloadTimestamp(source = activeApiSource) {
    return getStoredApiPayloadTimestamp(apiSourcePayloadStorageKey(source));
  }

  function getForcedApiFailureUntil() {
    const raw = Number(storageGetItem(KEY_FORCE_API_FAILURE_UNTIL) || 0);
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  }

  function isApiFailureForced() {
    const until = getForcedApiFailureUntil();
    if (!until) return false;
    if (Date.now() >= until) {
      storageRemoveItem(KEY_FORCE_API_FAILURE_UNTIL);
      return false;
    }
    return true;
  }

  function setForcedApiFailureForMs(durationMs) {
    const ms = Math.max(0, Number(durationMs) || 0);
    if (!ms) {
      storageRemoveItem(KEY_FORCE_API_FAILURE_UNTIL);
      updateApiSourceFooter();
      return 0;
    }
    const until = Date.now() + ms;
    storageSetItem(KEY_FORCE_API_FAILURE_UNTIL, String(until));
    updateApiSourceFooter();
    return until;
  }

  let apiSourceFooterVisibilityRaf = 0;
  let apiSourceFooterResizeObserver = null;
  let apiSourceMenuRefreshInFlight = null;

  function withOverlayMeasurement(el, options, reader) {
    if (!(el instanceof Element) || typeof reader !== "function") return null;
    if (el.hidden) return null;
    const opts = (options && typeof options === "object") ? options : {};
    const hiddenClassName = String(opts.hiddenClassName || "").trim();
    const includeTransparent = !!opts.includeTransparent;
    const hadHiddenClass = !!(hiddenClassName && el.classList.contains(hiddenClassName));
    const previousVisibility = el.style.visibility;
    if (hadHiddenClass) el.classList.remove(hiddenClassName);
    el.style.visibility = "hidden";
    try {
      const style = window.getComputedStyle(el);
      if (style.display === "none") return null;
      if (!includeTransparent) {
        if (style.visibility === "hidden") return null;
        if (Number(style.opacity || "1") <= 0.02) return null;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return null;
      return reader({ el, rect, style });
    } finally {
      el.style.visibility = previousVisibility;
      if (hadHiddenClass) el.classList.add(hiddenClassName);
    }
  }

  function isApiSourceFooterInlineMode() {
    return document.documentElement.classList.contains("mobile-compat");
  }

  function hasDirectVisibleTextNode(el) {
    if (!(el instanceof Element)) return false;
    return Array.from(el.childNodes || []).some((node) => {
      if (node?.nodeType !== Node.TEXT_NODE) return false;
      return !!String(node.textContent || "").replace(/\s+/g, " ").trim();
    });
  }

  function isMeaningfulApiFooterOverlapElement(el) {
    if (!(el instanceof Element)) return false;
    if (el.closest("#apiSourceTag")) return false;
    if (el.closest("#eggWalker")) return false;
    const tag = String(el.tagName || "").toUpperCase();
    if (tag === "HTML" || tag === "BODY" || el.id === "brand" || el.id === "heroHeader") return false;
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity || "1") <= 0.02) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return false;
    if (el.id === "creatorTag" || el.id === "toast" || el.id === "calcErrorBanner") return true;
    if (/^(BUTTON|INPUT|SELECT|TEXTAREA|LABEL|A|IMG|SVG|TABLE|TD|TH)$/.test(tag)) return true;
    if (hasDirectVisibleTextNode(el) && /^(DIV|P|SPAN|H1|H2|H3|H4|H5|H6|LI|STRONG|SMALL)$/.test(tag)) return true;
    return false;
  }

  function apiSourceFooterWouldOverlapContent() {
    if (!apiSourceTag || apiSourceTag.hidden) return false;
    if (isApiSourceFooterInlineMode()) return false;
    return !!withOverlayMeasurement(apiSourceTag, { hiddenClassName: "is-hidden", includeTransparent: true }, ({ rect }) => {
      // Small toggles can lie between the sampled points on wide panels.
      const controls = document.querySelectorAll(".lootOverrideSection, .zcPill, .optionsHeader, .panelToggle, .simpleResults, .keysGrid, .keysCalcPanel");
      for (const control of controls) {
        const box = control.getBoundingClientRect();
        if (box.width && box.height && box.left < rect.right && box.right > rect.left &&
            box.top < rect.bottom && box.bottom > rect.top) return true;
      }
      const inset = 4;
      const left = Math.max(0, rect.left + inset);
      const right = Math.min(window.innerWidth - 1, rect.right - inset);
      const top = Math.max(0, rect.top + inset);
      const bottom = Math.min(window.innerHeight - 1, rect.bottom - inset);
      const points = [
        [left, top],
        [right, top],
        [left, bottom],
        [right, bottom],
        [Math.max(0, Math.min(window.innerWidth - 1, rect.left + rect.width / 2)), Math.max(0, Math.min(window.innerHeight - 1, rect.top + rect.height / 2))],
      ];
      try {
        for (const [x, y] of points) {
          const stack = document.elementsFromPoint(x, y);
          for (const el of stack) {
            if (isMeaningfulApiFooterOverlapElement(el)) return true;
          }
        }
      } catch (_) {
        return false;
      }
      return false;
    });
  }

  function getBottomOverlayReserveForElement(el, minReserve = 0) {
    const hiddenClassName = (el === apiSourceTag) ? "is-hidden" : "";
    const measuredReserve = withOverlayMeasurement(el, {
      hiddenClassName,
      includeTransparent: el === apiSourceTag,
    }, ({ rect, style }) => {
      const bottom = Number.parseFloat(style.bottom || "0");
      const reserve = Math.ceil(rect.height + (Number.isFinite(bottom) ? bottom : 0) + 10);
      return reserve;
    });
    return Math.max(minReserve, measuredReserve || 0);
  }

  function getApiSourceFooterReserveBottom() {
    const footerReserve = isApiSourceFooterInlineMode()
      ? 0
      : getBottomOverlayReserveForElement(apiSourceTag, 56);
    const creatorReserve = getBottomOverlayReserveForElement(getCreatorTagElement(), 0);
    return Math.max(footerReserve, creatorReserve, 0);
  }

  function applyApiSourceFooterReserve() {
    const root = document.documentElement;
    const reserveBottom = getApiSourceFooterReserveBottom();
    if (reserveBottom > 0) {
      root.style.setProperty("--api-source-reserve-bottom", `${reserveBottom}px`);
    } else {
      root.style.removeProperty("--api-source-reserve-bottom");
    }
  }

  function applyApiSourceFooterVisibility() {
    if (!apiSourceTag) return;
    if (apiSourceTag.hidden) {
      apiSourceTag.classList.remove("is-hidden");
      return;
    }
    if (apiSourceTag.dataset.menuOpen === "1") {
      apiSourceTag.classList.remove("is-hidden");
      return;
    }
    if (isApiSourceFooterInlineMode()) {
      apiSourceTag.classList.remove("is-hidden");
      return;
    }
    apiSourceTag.classList.toggle("is-hidden", apiSourceFooterWouldOverlapContent());
  }

  function scheduleApiSourceFooterVisibility() {
    if (apiSourceFooterVisibilityRaf) window.cancelAnimationFrame(apiSourceFooterVisibilityRaf);
    apiSourceFooterVisibilityRaf = window.requestAnimationFrame(() => {
      apiSourceFooterVisibilityRaf = 0;
      applyApiSourceFooterReserve();
      applyApiSourceFooterVisibility();
    });
  }

  function bindApiSourceFooterVisibility() {
    if (!apiSourceTag || apiSourceTag.dataset.visibilityBound === "1") return;
    apiSourceTag.dataset.visibilityBound = "1";
    window.addEventListener("resize", scheduleApiSourceFooterVisibility, { passive: true });
    window.addEventListener("scroll", scheduleApiSourceFooterVisibility, { passive: true });
    document.addEventListener("dungeon:selection-changed", () => { window.setTimeout(scheduleApiSourceFooterVisibility, 80); });
    document.addEventListener("site:lang-changed", () => { window.setTimeout(scheduleApiSourceFooterVisibility, 20); });
    if (typeof ResizeObserver === "function") {
      apiSourceFooterResizeObserver = new ResizeObserver(() => scheduleApiSourceFooterVisibility());
      const wrap = document.querySelector("main.wrap");
      if (wrap) apiSourceFooterResizeObserver.observe(wrap);
      apiSourceFooterResizeObserver.observe(apiSourceTag);
    }
    if (document.fonts?.ready) document.fonts.ready.then(scheduleApiSourceFooterVisibility).catch(() => { });
    window.setTimeout(scheduleApiSourceFooterVisibility, 120);
    window.setTimeout(scheduleApiSourceFooterVisibility, 420);
    scheduleApiSourceFooterVisibility();
  }

  function setApiSourceMenuOpen(open) {
    const nextOpen = !!open;
    if (apiSourceTag) apiSourceTag.dataset.menuOpen = nextOpen ? "1" : "0";
    if (apiSourceCurrentBtn) apiSourceCurrentBtn.setAttribute("aria-expanded", nextOpen ? "true" : "false");
    if (apiSourceMenu) apiSourceMenu.hidden = !nextOpen;
    if (nextOpen) void refreshApiSourcesForPicker();
    scheduleApiSourceFooterVisibility();
  }

  function closeApiSourceMenu() {
    setApiSourceMenuOpen(false);
  }

  function toggleApiSourceMenu() {
    const isOpen = apiSourceTag?.dataset.menuOpen === "1";
    setApiSourceMenuOpen(!isOpen);
  }

  function getApiSourcePayloadUpdatedTs(source = activeApiSource) {
    return parseApiPayloadTimestampMs(getApiSourcePayloadTimestamp(source)) || 0;
  }

  function getApiSourceSavedMap(source = activeApiSource) {
    return sanitizeApiSource(source) === "other" ? otherSaved : officialSaved;
  }

  function hasAnySavedApiCore(savedMap) {
    if (!savedMap || typeof savedMap !== "object") return false;
    return Object.keys(savedMap).some((dungeonKey) => hasSavedApiCoreForDungeon(savedMap, dungeonKey));
  }

  function getApiSourceLoadMeta(source = activeApiSource) {
    const normalized = sanitizeApiSource(source);
    const state = apiSourceLoadState[normalized] || { status: "idle", error: "" };
    const payloadTs = getApiSourcePayloadUpdatedTs(normalized);
    const hasSavedData = hasAnySavedApiCore(getApiSourceSavedMap(normalized));
    const forcedFailure = isApiFailureForced();
    return {
      state,
      payloadTs,
      hasSavedData,
      forcedFailure,
      showError: state.status === "error" && (forcedFailure || (!payloadTs && !hasSavedData)),
    };
  }

  function setApiSourceLoadState(source, nextState = {}) {
    const normalized = sanitizeApiSource(source);
    const current = apiSourceLoadState[normalized] || { status: "idle", error: "" };
    apiSourceLoadState[normalized] = {
      ...current,
      ...nextState,
      error: String(nextState.error ?? current.error ?? "").trim(),
    };
    updateApiSourceFooter();
  }

  function getApiSourceFreshnessLabel(source = activeApiSource) {
    const loadMeta = getApiSourceLoadMeta(source);
    if (loadMeta.showError) return i18nT("ui.apiLoadErrorShort", "Load failed");
    const ts = getApiSourcePayloadUpdatedTs(source);
    return ts ? formatAge(Date.now() - ts) : "—";
  }

  function getApiSourceFreshnessTone(source = activeApiSource) {
    if (getApiSourceLoadMeta(source).showError) return "is-error";
    const ts = getApiSourcePayloadUpdatedTs(source);
    if (!ts) return "";
    const ageMs = Math.max(0, Date.now() - ts);
    if (ageMs >= (2 * 60 * 60 * 1000)) return "is-stale";
    if (ageMs >= (60 * 60 * 1000)) return "is-aging";
    return "";
  }

  function setApiSourceOptionContent(btn, source) {
    if (!btn) return;
    const label = apiSourceLabel(source);
    const age = getApiSourceFreshnessLabel(source);
    const ageTone = getApiSourceFreshnessTone(source);
    const loadMeta = getApiSourceLoadMeta(source);
    btn.innerHTML = `
      <span class="apiSourceOptionLabel">${escapeHtml(label)}</span>
      <span class="apiSourceOptionAge${ageTone ? ` ${ageTone}` : ""}">${escapeHtml(age)}</span>
    `;
    const title = loadMeta.showError
      ? i18nF("ui.apiLoadErrorTitle", "{source} API failed to load.", { source: label })
      : loadMeta.payloadTs
      ? i18nF("ui.apiDataUpdatedTitle", "{source} API • Data updated: {age}", { source: label, age })
      : i18nF("ui.apiDataUpdatedTitle", "{source} API • Data updated: {age}", { source: label, age: "—" });
    btn.setAttribute("title", title);
    btn.setAttribute("aria-label", title);
  }

  async function refreshApiSourcesForPicker() {
    if (apiSourceMenuRefreshInFlight) return apiSourceMenuRefreshInFlight;
    apiSourceMenuRefreshInFlight = (async () => {
      await Promise.allSettled([
        refreshApiSourceIfUpdated("official", { silent: true, reason: "api-picker" }),
        refreshApiSourceIfUpdated("other", { silent: true, reason: "api-picker" }),
      ]);
      updateApiSourceFooter();
    })().finally(() => {
      apiSourceMenuRefreshInFlight = null;
    });
    return apiSourceMenuRefreshInFlight;
  }

  function updateApiSourceFooter() {
    const loadMeta = getApiSourceLoadMeta(activeApiSource);
    const freshnessTone = getApiSourceFreshnessTone(activeApiSource);
    if (apiSourceTag) apiSourceTag.hidden = false;
    if (apiSourceTag) apiSourceTag.classList.toggle("is-error", loadMeta.showError);
    if (apiSourceCurrentBtn) {
      apiSourceCurrentBtn.classList.toggle("is-error", loadMeta.showError);
      apiSourceCurrentBtn.classList.toggle("is-aging", freshnessTone === "is-aging");
      apiSourceCurrentBtn.classList.toggle("is-stale", freshnessTone === "is-stale");
    }
    if (apiSourceCurrentBtn) {
      const label = apiSourceLabel(activeApiSource);
      apiSourceCurrentBtn.setAttribute(
        "aria-label",
        loadMeta.showError
          ? i18nF("ui.apiLoadErrorPicker", "Active API: {source}. Load failed. Click to change.", { source: label })
          : i18nF("ui.activeApiPicker", "Active API: {source}. Click to change.", { source: label })
      );
      apiSourceCurrentBtn.setAttribute(
        "title",
        loadMeta.showError
          ? i18nF("ui.apiLoadErrorTitle", "{source} API failed to load.", { source: label })
          : i18nT("ui.changeApiSource", "Change API source")
      );
    }
    if (apiSourceActiveLabel) apiSourceActiveLabel.textContent = apiSourceLabel(activeApiSource);
    if (apiSourceActiveValue) {
      const payloadRaw = getApiSourcePayloadTimestamp(activeApiSource);
      apiSourceActiveValue.textContent = loadMeta.showError
        ? i18nT("ui.apiLoadErrorShort", "Load failed")
        : formatApiPayloadTimestamp(payloadRaw);
      apiSourceActiveValue.setAttribute(
        "title",
        loadMeta.showError
          ? (loadMeta.state.error || i18nF("ui.apiLoadErrorTitle", "{source} API failed to load.", { source: apiSourceLabel(activeApiSource) }))
          : (loadMeta.payloadTs ? getApiSourceFreshnessLabel(activeApiSource) : "—")
      );
    }
    if (apiSourceOfficialOption) {
      setApiSourceOptionContent(apiSourceOfficialOption, "official");
      apiSourceOfficialOption.setAttribute("aria-checked", activeApiSource === "official" ? "true" : "false");
    }
    if (apiSourceOtherOption) {
      setApiSourceOptionContent(apiSourceOtherOption, "other");
      apiSourceOtherOption.setAttribute("aria-checked", activeApiSource === "other" ? "true" : "false");
    }
    scheduleApiSourceFooterVisibility();
  }

  function saveApiPayloadTimestamp(storageKey, raw) {
    const value = normalizeApiPayloadTimestamp(raw);
    if (value) storageSetItem(storageKey, value);
    else storageRemoveItem(storageKey);
    updateApiSourceFooter();
  }

  function normalizeApiSourceFromLabel(sourceLabel) {
    return sourceLabel === "mooket" ? "other" : "official";
  }

  function dispatchPriceRefreshEvent(detail) {
    try {
      document.dispatchEvent(new CustomEvent("dungeon:prices-refreshed", { detail }));
    } catch (_) { }
  }

  // ===== Loot icon mapping (update ITEMS_BASE if your folder name differs) =====
  const ITEMS_BASE = "./assets/Svg/";

  const DUNGEON_PREFIX = {
    chimerical_den: "Chimerical",
    sinister_circus: "Sinister",
    enchanted_fortress: "Enchanted",
    pirate_cove: "Pirate",
  };

  const ICONS_BASE = "./assets/Svg/";

  function dungeonIconPrefix(dungeonKey) {
    const shared = getDungeonMetaShared();
    if (shared && typeof shared.shortForUiKey === "function") {
      const short = shared.shortForUiKey(dungeonKey);
      if (short) return short[0].toUpperCase() + short.slice(1);
    }
    return DUNGEON_PREFIX[dungeonKey] || null;
  }

  function dungeonIconPath(dungeonKey) {
    return window.DungeonMetaShared.zones.find(z => z.key === dungeonKey)?.icon || "";
  }

  function setResultIcons(dungeonKey, dungeonIconEl, entryKeyIconEl, chestKeyIconEl) {
    const prefix = dungeonIconPrefix(dungeonKey);
    if (dungeonIconEl) {
      const src = dungeonIconPath(dungeonKey);
      if (src) dungeonIconEl.src = src;
    }
    if (prefix) {
      if (entryKeyIconEl) entryKeyIconEl.src = iconPath(prefix, "entry_key");
      if (chestKeyIconEl) chestKeyIconEl.src = iconPath(prefix, "chest_key");
    }
  }

  function iconPath(prefix, suffix) {
    return window.DungeonItemHridShared.iconPathFromHrid("/items/" + prefix.toLowerCase() + "_" + suffix);
  }

  function loadLootCounts() {
    const raw = storageGetItem(KEY_LOOT_COUNTS);
    const obj = safeJSONParse(raw, {});
    return (obj && typeof obj === "object") ? obj : {};
  }

  function saveLootCounts(v) {
    storageSetJson(KEY_LOOT_COUNTS, v);
  }

  function getLootForDungeon(dungeonKey) {
    const all = lootCounts || {};
    if (!all[dungeonKey]) {
      all[dungeonKey] = { entry: 0, chestKey: 0, chest: 0, refined: 0 };
    }
    if (dungeonKey !== selectedDungeon || !selectedTier) return all[dungeonKey];
    // Saved chest totals are rounded and may belong to a different tier.
    const player = getPlayerParsed();
    return Calc.computeLootCountsFor24h({
      dungeonKey, tierKey: selectedTier,
      clearMinutes: player.ctOk ? player.ctNum : 0,
      buffTier: player.buffNum,
      combatDropScrollCount: advancedMode ? getAdvancedCombatDropScrollCount() : 0,
    });
  }
  function fmtGold(n) {
    const formatter = getNumberShared()?.formatWholeNumber;
    if (typeof formatter === "function") return formatter(n, { invalidText: "-", mode: "round" });
    return "-";
  }

  function fmtCoins(n) {
    if (!Number.isFinite(n)) return "-";
    const abs = Math.abs(n);
    let compact = String(formatCoinsCompact(abs) || "").replace(/^-+/, "");
    if (!compact) compact = "0";
    return n < 0 ? `-${compact}` : compact;
  }

  function getFoodPerDayValue() {
    const raw = String(storageGetItem(KEY_ZONE_COMPARE_FOOD) || storageGetItem(KEY_FOOD_PER_DAY) || "");
    return parseFoodPerDay(raw.trim() || DEFAULT_FOOD_PER_DAY) || 0;
  }

  function computeProfitFromEvAndPrices({ chestCount, refinedCount, evBid, evAsk, prices, foodPerDay }) {
    const runeCount = getLootForDungeon(selectedDungeon).runeCount || 0;
    const taxRate = Calc.getDefaultTaxRate();
    const { profitLow, profitHigh } = Calc.computeChestCenteredProfitRangeAfterTaxAndFood({
      chestCount,
      refinedCount,
      runeCount, runeBid:evBid?.runePrice, runeAsk:evAsk?.runePrice,
      chestCoins: evBid?.chestCoins,
      chestEvBid: evBid?.chestEv,
      chestEvAsk: evAsk?.chestEv,
      refinedEvBid: evBid?.refinedChestEv,
      refinedEvAsk: evAsk?.refinedChestEv,
      entryAsk: prices.entryAsk,
      entryBid: prices.entryBid,
      chestKeyAsk: prices.chestKeyAsk,
      chestKeyBid: prices.chestKeyBid,
      taxRate,
      foodPerDay,
    });

    const bidBidPoint = Calc.computeChestCenteredProfitPointAfterTaxAndFood({
      chestCount,
      refinedCount,
      runeCount, runePrice:evBid?.runePrice,
      chestCoins: evBid?.chestCoins,
      chestEv: evBid?.chestEv,
      refinedEv: evBid?.refinedChestEv,
      entryPrice: prices.entryBid,
      chestKeyPrice: prices.chestKeyBid,
      taxRate,
      foodPerDay,
    });

    return { profitLow, profitHigh, bidBidProfit: bidBidPoint?.profit };
  }

  // Math helpers live in js/calculations.js
  const Calc = window.DungeonCalculations;
  if (!Calc) console.error("[landing.js] Missing window.DungeonCalculations. Add js/calculations.js before landing.js");
  let quickKeySavingsEnsureToken = 0;
  let quickKeySavingsEnsureKey = "";

  function normalizeModelFromSource(source) {
    const shared = getPricingStateShared();
    if (shared && typeof shared.normalizeModelFromSource === "function") {
      return shared.normalizeModelFromSource(source);
    }
    return (source === "manual" || source === "other" || source === "keyplanner" || source === "api") ? source : "api";
  }

  function resolveExplicitApiSource(source) {
    const raw = String(source == null ? "" : source).trim().toLowerCase();
    if (raw === "official" || raw === "other") return sanitizeApiSource(raw);
    return "";
  }

/**
   * Returns { entry, chestKey } numeric prices or nulls
   * IMPORTANT: this expects these objects to exist:
   * - pricingModel (string: "api" | "manual" | "keyplanner" | legacy "official"/"other")
   * - manualSaved.entry / manualSaved.chest (numbers)
   * - officialSaved.entry / officialSaved.chest (numbers)  (or adjust below)
   * - otherSaved.entry / otherSaved.chest (numbers)        (or adjust below)
   */

  function getActiveKeyPrices(dungeonKey) {
    // Always return something; never throw.
    let model =
      (typeof pricingModel !== "undefined" && pricingModel) ||
      (typeof KEY_PRICING_MODEL !== "undefined" ? storageGetItem(KEY_PRICING_MODEL) : null) ||
      "official";

    const dk = dungeonKey || (typeof selectedDungeon !== "undefined" ? selectedDungeon : "") || "";

    // helper: safely pull numbers from an object with common field names
    const pick = (obj, keys) => {
      if (!obj || typeof obj !== "object") return null;
      for (const k of keys) {
        const v = obj[k];
        if (Number.isFinite(v)) return v;
      }
      return null;
    };

    if (model === "keyplanner") {
      const imported = getCachedKeyPlannerImport(dk, { apiSource: activeApiSource });
      return {
        entry: Number.isFinite(imported?.entryPrice) ? imported.entryPrice : null,
        chestKey: Number.isFinite(imported?.chestKeyPrice) ? imported.chestKeyPrice : null,
      };
    }

    if (model === "manual") {
      const baseSaved = getSavedByApiSource(getEffectiveApiSource("manual"));
      const perDungeon = (baseSaved && typeof baseSaved === "object") ? baseSaved[dk] : null;
      const baseEntry = pick(perDungeon, ["entry", "entryKey", "entryPrice"]);
      const baseChest = pick(perDungeon, ["chestKey", "chest", "chestKeyPrice"]);
      const manualEntry = pick(typeof manualSaved !== "undefined" ? manualSaved : null, ["entry", "entryKey", "entryPrice"]);
      const manualChest = pick(typeof manualSaved !== "undefined" ? manualSaved : null, ["chest", "chestKey", "chestKeyPrice"]);
      return {
        entry: Number.isFinite(manualEntry) ? manualEntry : baseEntry,
        chestKey: Number.isFinite(manualChest) ? manualChest : baseChest,
      };
    }

    if (model === "other") {
      const perDungeon = (typeof otherSaved !== "undefined" && otherSaved) ? otherSaved[dk] : null;
      return {
        entry: pick(perDungeon, ["entry", "entryKey", "entryPrice"]),
        chestKey: pick(perDungeon, ["chestKey", "chest", "chestKeyPrice"]),
      };
    }

    const apiSource = getEffectiveApiSource(model);
    const perDungeon = (apiSource === "other"
      ? ((typeof otherSaved !== "undefined" && otherSaved) ? otherSaved[dk] : null)
      : ((typeof officialSaved !== "undefined" && officialSaved) ? officialSaved[dk] : null));
    return {
      entry: pick(perDungeon, ["entry", "entryKey", "entryPrice"]),
      chestKey: pick(perDungeon, ["chestKey", "chest", "chestKeyPrice"]),
    };
  }


  function updateEachAndTotalsForDungeon(dungeonKey) {
    if (!dungeonKey) return;

    const data = getLootForDungeon(dungeonKey);
    const prices = getActiveKeyPrices(dungeonKey); // returns { entry, chestKey }

    const plan = prices?.entry == null || prices?.chestKey == null
      ? getCachedKeyPlannerImport(dungeonKey, { apiSource: activeApiSource }) : null;
    const entryEach = prices?.entry ?? plan?.entryPrice ?? null;
    const chestEach = prices?.chestKey ?? plan?.chestKeyPrice ?? null;

    if (typeof lootEntryEach !== "undefined" && lootEntryEach) {
      lootEntryEach.textContent = entryEach == null ? i18nT("ui.missingQuote","Missing") : fmtCoins(entryEach);
    }
    if (typeof lootEntryTotal !== "undefined" && lootEntryTotal) {
      lootEntryTotal.textContent = (entryEach == null) ? "-" : fmtCoins(entryEach * (data.entry || 0));
    }

    if (typeof lootChestKeyEach !== "undefined" && lootChestKeyEach) {
      lootChestKeyEach.textContent = chestEach == null ? i18nT("ui.missingQuote","Missing") : fmtCoins(chestEach);
    }
    if (typeof lootChestKeyTotal !== "undefined" && lootChestKeyTotal) {
      lootChestKeyTotal.textContent = (chestEach == null) ? "-" : fmtCoins(chestEach * (data.chestKey || 0));
    }

  }

  function formatCoinsCompact(v) {
    const formatter = getNumberShared()?.formatCoinsCompact;
    if (typeof formatter === "function") return formatter(v);
    return "-";
  }

  function getCurrentApiBuyPrice(dungeonKey, priceKey, apiSource = activeApiSource) {
    const pricesAB = getSavedKeyPricesAB(getSavedByApiSource(apiSource), dungeonKey);
    if (!pricesAB) return null;
    if (priceKey === "entry") {
      return Number.isFinite(pricesAB.entryAsk) ? pricesAB.entryAsk : pricesAB.entryBid;
    }
    if (priceKey === "chest") {
      return Number.isFinite(pricesAB.chestKeyAsk) ? pricesAB.chestKeyAsk : pricesAB.chestKeyBid;
    }
    return null;
  }

  function buildKeyPlannerPreviewValue(price, buyPrice) {
    if (!Number.isFinite(price)) return "—";
    const priceText = escapeHtml(formatCoinsCompact(price));
    if (!Number.isFinite(buyPrice)) return priceText;
    const savings = buyPrice - price;
    if (!Number.isFinite(savings) || Math.abs(savings) < 1) return priceText;
    const deltaClass = savings > 0 ? "is-positive" : "is-negative";
    const deltaText = savings > 0
      ? i18nF("ui.keysImportDeltaSaving", "Saving {value}", { value: formatCoinsCompact(Math.abs(savings)) })
      : i18nF("ui.keysImportDeltaWasting", "Wasting {value}", { value: formatCoinsCompact(Math.abs(savings)) });
    return `${priceText} <span class="keyPlannerDelta ${deltaClass}">[${escapeHtml(deltaText)}]</span>`;
  }

  function formatSignedCompactText(value) {
    if (!Number.isFinite(value)) return "—";
    if (Math.abs(value) < 1) return "0";
    const prefix = value > 0 ? "+" : "-";
    return `${prefix}${formatCoinsCompact(Math.abs(value))}`;
  }

  function formatSignedCompactHtml(value) {
    const className = value > 0 ? "is-positive" : value < 0 ? "is-negative" : "";
    const safeClass = className ? ` summaryInfoTipValue ${className}` : "";
    return `<span class="${safeClass.trim()}">${escapeHtml(formatSignedCompactText(value))}</span>`;
  }

  function buildQuickKeySavingsTooltipHtml(dungeonKey, apiSource = activeApiSource) {
    const sourceLabel = escapeHtml(apiSourceLabel(apiSource));
    const ensureKey = `${sanitizeApiSource(apiSource)}:${String(dungeonKey || "").trim()}`;
    const title = i18nF("ui.keysDailySavingsTitle", "Daily key savings vs {source} API buy price", {
      source: sourceLabel,
    });
    if (!dungeonKey) {
      return `<div class="summaryInfoTipLine">${title}</div><div class="summaryInfoTipLine">${escapeHtml(i18nT("ui.pickDungeonFirst", "Pick a dungeon first."))}</div>`;
    }

    const imported = getCachedKeyPlannerImport(dungeonKey, { apiSource });
    if (!imported?.ok || !Number.isFinite(imported?.entryPrice) || !Number.isFinite(imported?.chestKeyPrice)) {
      const loadingMessage = i18nF("ui.keysDailySavingsLoading", "{source} API key prices are still loading for this dungeon.", {
        source: apiSourceLabel(apiSource),
      });
      const fallbackMessage = quickKeySavingsEnsureKey === ensureKey
        ? loadingMessage
        : (imported?.errorMessage || i18nT("ui.keysDailySavingsUnavailable", "Load Keys tab import data to compare daily key savings."));
      return `<div class="summaryInfoTipLine">${title}</div><div class="summaryInfoTipLine">${escapeHtml(fallbackMessage)}</div>`;
    }

    const entryBuyPrice = getCurrentApiBuyPrice(dungeonKey, "entry", apiSource);
    const chestBuyPrice = getCurrentApiBuyPrice(dungeonKey, "chest", apiSource);
    if (!Number.isFinite(entryBuyPrice) || !Number.isFinite(chestBuyPrice)) {
      return `<div class="summaryInfoTipLine">${title}</div><div class="summaryInfoTipLine">${escapeHtml(i18nF("ui.keysDailySavingsLoading", "{source} API key prices are still loading for this dungeon.", { source: apiSourceLabel(apiSource) }))}</div>`;
    }

    const stats = readResultLootAndRuns(dungeonKey);
    const entryEachSavings = entryBuyPrice - imported.entryPrice;
    const chestEachSavings = chestBuyPrice - imported.chestKeyPrice;
    const entryTotalSavings = entryEachSavings * stats.entryKeys;
    const chestTotalSavings = chestEachSavings * stats.chestKeys;
    const totalSavings = entryTotalSavings + chestTotalSavings;

    return [
      `<div class="summaryInfoTipLine">${title}</div>`,
      `<div class="summaryInfoTipLine">${i18nF("ui.keysDailySavingsEntryLine", "Entry key: {each} each x {count} = {total}", {
        each: formatSignedCompactHtml(entryEachSavings),
        count: escapeHtml(formatCount(stats.entryKeys)),
        total: formatSignedCompactHtml(entryTotalSavings),
      })}</div>`,
      `<div class="summaryInfoTipLine">${i18nF("ui.keysDailySavingsChestLine", "Chest key: {each} each x {count} = {total}", {
        each: formatSignedCompactHtml(chestEachSavings),
        count: escapeHtml(formatCount(stats.chestKeys)),
        total: formatSignedCompactHtml(chestTotalSavings),
      })}</div>`,
      `<div class="summaryInfoTipLine">${i18nF("ui.keysDailySavingsTotal", "Total/day: {total}", {
        total: formatSignedCompactHtml(totalSavings),
      })}</div>`,
    ].join("");
  }

  function setQuickKeySavingsTooltip(button, html) {
    if (!button) return;
    const tip = button.querySelector(".summaryInfoTip");
    if (tip) tip.innerHTML = html;
    button.setAttribute("aria-label", i18nT("ui.keysDailySavingsAria", "Daily key savings details"));
  }

  function syncQuickKeySavingsVisibility() {
    if (!overviewKeySavingsInfoBtn) return false;
    const active = isKeyPlannerModel(pricingModel);
    if (active) {
      const positionHost = optionsHeader.querySelector("h3");
      if (positionHost && overviewKeySavingsInfoBtn.parentElement !== positionHost) {
        positionHost.appendChild(overviewKeySavingsInfoBtn);
      }
      overviewKeySavingsInfoBtn.hidden = false;
      overviewKeySavingsInfoBtn.style.display = "inline-flex";
      overviewKeySavingsInfoBtn.style.visibility = "visible";
    } else {
      if (overviewKeySavingsInfoBtn.parentElement) {
        overviewKeySavingsInfoBtn.parentElement.removeChild(overviewKeySavingsInfoBtn);
      }
      overviewKeySavingsInfoBtn.hidden = true;
      overviewKeySavingsInfoBtn.style.display = "none";
      overviewKeySavingsInfoBtn.style.visibility = "hidden";
    }
    overviewKeySavingsInfoBtn.classList.toggle("is-active", active);
    overviewKeySavingsInfoBtn.setAttribute("aria-hidden", active ? "false" : "true");
    if (!active) {
      overviewKeySavingsInfoBtn.classList.remove("is-open");
      overviewKeySavingsInfoBtn.setAttribute("aria-expanded", "false");
      overviewKeySavingsInfoBtn.style.removeProperty("left");
      overviewKeySavingsInfoBtn.style.removeProperty("top");
      overviewKeySavingsInfoBtn.style.visibility = "hidden";
    }
    return active;
  }

  function maybeEnsureQuickKeySavingsData(dungeonKey = selectedDungeon, apiSource = activeApiSource) {
    const normalizedDungeonKey = String(dungeonKey || "").trim();
    const normalizedApiSource = sanitizeApiSource(apiSource);
    if (!normalizedDungeonKey) return;

    const imported = getCachedKeyPlannerImport(normalizedDungeonKey, { apiSource: normalizedApiSource });
    const entryBuyPrice = getCurrentApiBuyPrice(normalizedDungeonKey, "entry", normalizedApiSource);
    const chestBuyPrice = getCurrentApiBuyPrice(normalizedDungeonKey, "chest", normalizedApiSource);
    const needsApiPrices = !Number.isFinite(entryBuyPrice) || !Number.isFinite(chestBuyPrice);
    const needsImport = !imported?.ok || !Number.isFinite(imported?.entryPrice) || !Number.isFinite(imported?.chestKeyPrice);
    if (!needsApiPrices && !needsImport) return;

    const ensureKey = `${normalizedApiSource}:${normalizedDungeonKey}`;
    if (quickKeySavingsEnsureKey === ensureKey) return;

    quickKeySavingsEnsureKey = ensureKey;
    const token = ++quickKeySavingsEnsureToken;

    void (async () => {
      if (needsApiPrices) {
        try {
          await refreshApiSourceForDungeon(normalizedDungeonKey, normalizedApiSource, { silent: true, reason: "overview" });
        } catch (_) { }
      }
      try {
        await ensureKeyPlannerImport(normalizedDungeonKey, { apiSource: normalizedApiSource });
      } catch (_) { }
    })().finally(() => {
      if (token === quickKeySavingsEnsureToken) quickKeySavingsEnsureKey = "";
      if (selectedDungeon === normalizedDungeonKey && activeApiSource === normalizedApiSource) {
        updateKeyPlannerImportUi();
        setQuickKeySavingsTooltip(
          overviewKeySavingsInfoBtn,
          buildQuickKeySavingsTooltipHtml(normalizedDungeonKey, normalizedApiSource)
        );
      }
    });
  }

  function updateQuickKeySavingsTooltips(dungeonKey = selectedDungeon) {
    if (!syncQuickKeySavingsVisibility()) return;
    maybeEnsureQuickKeySavingsData(dungeonKey, activeApiSource);
    const html = buildQuickKeySavingsTooltipHtml(dungeonKey, activeApiSource);
    setQuickKeySavingsTooltip(overviewKeySavingsInfoBtn, html);
  }

  function clamp01(x) {
    if (!Number.isFinite(x)) return 0;
    return Math.max(0, Math.min(1, x));
  }

  function clearProfitTint(boxEl) {
    if (!boxEl) return;
    boxEl.classList.remove("profitTinted", "is-profit-pos", "is-profit-neg");
    [
      "--profitBoxBg",
      "--profitBoxBorder",
      "--profitBoxGlow",
      "--profitValueColor",
      "--profitMetaColor",
    ].forEach((name) => boxEl.style.removeProperty(name));
  }

  function setProfitTintFromLow(lowProfitPerDay, boxEl = simpleProfitBox) {
    if (!boxEl) return;
    clearProfitTint(boxEl);
    if (!Number.isFinite(lowProfitPerDay)) return;

    const abs = Math.abs(lowProfitPerDay);
    if (abs < 1_000_000) return;
    const isLightTheme = document.documentElement?.dataset?.theme === "light";

    if (lowProfitPerDay > 0) {
      const start = 5_000_000;
      const full = 220_000_000;
      const rawT = clamp01((lowProfitPerDay - start) / (full - start));
      const t = Math.pow(rawT, 1.9);
      boxEl.classList.add("profitTinted", "is-profit-pos");
      boxEl.style.setProperty("--profitBoxBorder", `rgba(34, 197, 94, ${0.14 + (0.60 * t)})`);
      boxEl.style.setProperty("--profitBoxBg", `rgba(34, 197, 94, ${0.05 + (0.23 * t)})`);
      boxEl.style.setProperty("--profitBoxGlow", `0 0 0 1px rgba(34, 197, 94, ${0.08 + (0.18 * t)}) inset, 0 0 28px rgba(34, 197, 94, ${0.04 + (0.22 * t)})`);
      boxEl.style.setProperty("--profitValueColor", isLightTheme
        ? `color-mix(in srgb, #16a34a ${Math.round(42 + (58 * t))}%, var(--title-color))`
        : `color-mix(in srgb, #22c55e ${Math.round(18 + (82 * t))}%, var(--title-color))`);
      boxEl.style.setProperty("--profitMetaColor", isLightTheme
        ? `color-mix(in srgb, #166534 ${Math.round(18 + (54 * t))}%, var(--title-color))`
        : `color-mix(in srgb, #bbf7d0 ${Math.round(10 + (56 * t))}%, var(--muted-color))`);
      return;
    }

    const start = 3_000_000;
    const full = 140_000_000;
    const rawT = clamp01((abs - start) / (full - start));
    const t = Math.pow(rawT, 1.7);
    boxEl.classList.add("profitTinted", "is-profit-neg");
    boxEl.style.setProperty("--profitBoxBorder", `rgba(251, 113, 133, ${0.18 + (0.62 * t)})`);
    boxEl.style.setProperty("--profitBoxBg", `rgba(239, 68, 68, ${0.06 + (0.22 * t)})`);
    boxEl.style.setProperty("--profitBoxGlow", `0 0 0 1px rgba(251, 113, 133, ${0.10 + (0.16 * t)}) inset, 0 0 28px rgba(239, 68, 68, ${0.05 + (0.22 * t)})`);
    boxEl.style.setProperty("--profitValueColor", isLightTheme
      ? `color-mix(in srgb, #e11d48 ${Math.round(38 + (62 * t))}%, var(--title-color))`
      : `color-mix(in srgb, #fb7185 ${Math.round(22 + (78 * t))}%, var(--title-color))`);
    boxEl.style.setProperty("--profitMetaColor", isLightTheme
      ? `color-mix(in srgb, #9f1239 ${Math.round(16 + (56 * t))}%, var(--title-color))`
      : `color-mix(in srgb, #fecdd3 ${Math.round(12 + (54 * t))}%, var(--muted-color))`);
  }







  function runeDaily(count) {
    const qty = count > 0 && count < 0.005 ? "<0.01" : Number(count.toFixed(2)).toString();
    return i18nF("ui.runeDaily", "Avg/day: {qty}", { qty });
  }

  function runePriceText(price) {
    return i18nF("ui.runePrice", "Price each: {price}", {
      price: Number.isFinite(price) ? fmtCoins(price) : i18nT("ui.missingQuote","Missing")
    });
  }

  function renderRuneOverview(data, rates, price) {
    const qty = document.getElementById("runeQty");
    qty.closest(".lootBox").classList.toggle("is-disabled", !rates.rune);
    qty.textContent = rates.rune ? runeDaily(data.runeCount || 0) : i18nT("ui.runeNone","No drops at T0");
    document.getElementById("runeChance").textContent = rates.rune
      ? i18nF("ui.runeChance","Base chance: {rate}%", { rate: Number((rates.rune * 100).toFixed(2)) }) : "";
    document.getElementById("runeValue").textContent = rates.rune ? runePriceText(price) : "";
  }

  function updateLootOverview() {
    if (!selectedDungeon) return;

    const prefix = dungeonIconPrefix(selectedDungeon);
    if (!prefix) return;

    // Set icons based on selected dungeon
    if (lootEntryIcon) lootEntryIcon.src = iconPath(prefix, "entry_key");
    if (lootChestKeyIcon) lootChestKeyIcon.src = iconPath(prefix, "chest_key");
    if (lootChestIcon) lootChestIcon.src = iconPath(prefix, "chest");
    if (lootRefinedIcon) lootRefinedIcon.src = iconPath(prefix, "refinement_chest");

    // Update quantities (stored totals)
    const data = selectedTier ? getLootForDungeon(selectedDungeon) : {};
    if (lootEntryQty) lootEntryQty.textContent = String(data.entry || 0);
    if (lootChestKeyQty) lootChestKeyQty.textContent = String(data.chestKey || 0);
    if (lootChestQty) lootChestQty.textContent = String(data.chest || 0);
    if (lootRefinedQty) lootRefinedQty.textContent = String(data.refined || 0);
    if (typeof updateEachAndTotalsForDungeon === "function") {
      updateEachAndTotalsForDungeon(selectedDungeon);
    }

    // Use the active dungeon’s base probabilities.
    const refinedDisabled = (selectedTier === "T0");
    const rates = Calc.rewardRates(selectedDungeon, selectedTier);
    const refinedDashed = rates.refined > 0 && rates.refined < 1;
    renderRuneOverview(data, rates, getMarketSlimForSelected()?.["/items/purity_rune"]?.b);

    if (lootRefinedBox) {
      lootRefinedBox.classList.toggle("is-disabled", refinedDisabled);
      lootRefinedBox.classList.toggle("is-dashed", refinedDashed);

      // Show the rate for any probabilistic tier.
      if (refinedDashed && !refinedDisabled) {
        lootRefinedBox.dataset.tip = Math.round(rates.refined * 100) + "%";
      } else {
        lootRefinedBox.dataset.tip = "";
      }

      // Avoid native browser tooltip
      lootRefinedBox.title = "";
    }

    updateQuickKeySavingsTooltips(selectedDungeon);

  }

  function playSimFeedback(card) {
    if (!card) return;

    // Restart bump animation
    card.classList.remove("bump");
    void card.offsetWidth; // force reflow to restart animation
    card.classList.add("bump");
    window.setTimeout(() => card.classList.remove("bump"), 320);

    // "+1" pop (place it right after the number)
    const wrap = card.querySelector(".simCountWrap") || card;

    const existing = wrap.querySelector(".plusOne");
    if (existing) existing.remove();

    const plus = document.createElement("span");
    plus.className = "plusOne";
    plus.textContent = "+1";
    wrap.appendChild(plus);

    plus.addEventListener("animationend", () => plus.remove(), { once: true });

  }

  function setBodyStage(stageDungeon, stageTier) {
    const shared = getUiStateShared();
    if (shared && typeof shared.setBodyStage === "function") {
      shared.setBodyStage(stageDungeon, stageTier);
      return;
    }
    document.body.classList.toggle("stage-dungeon", !!stageDungeon);
    document.body.classList.toggle("stage-tier", !!stageTier);
  }

  function isInlineTopPanelActive() {
    return !!(
      (tokenShopToggle && tokenShopToggle.checked) ||
      (keysToggle && keysToggle.checked) ||
      (zoneCompareToggle && zoneCompareToggle.checked)
    );
  }

  function setRootAccentFromCard(card) {
    if (!card) return;
    const accent = getComputedStyle(card).getPropertyValue("--card-accent").trim();
    if (accent) document.documentElement.style.setProperty("--accent", accent);
  }

  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }

  function updateMarkerPosition() {
    const selectedCard = document.querySelector(".card.is-selected");
    if (!selectedCard || !selectionBar || !barMarker) return;

    const barRect = selectionBar.getBoundingClientRect();
    const cardRect = selectedCard.getBoundingClientRect();

    const center = cardRect.left + cardRect.width / 2;
    const desiredW = clamp(cardRect.width * 0.58, 72, 150);
    const left = center - barRect.left - desiredW / 2;

    barMarker.style.width = `${desiredW}px`;
    barMarker.style.left = `${left}px`;
  }
  // ===== Easter egg walker =====
  let eggTimeout = null;
  let eggRunning = false;

  function rand(min, max) {
    return Math.random() * (max - min) + min;
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function cancelEasterEgg() {
    if (eggTimeout) clearTimeout(eggTimeout);
    eggTimeout = null;
    eggRunning = false;

    if (eggWalker) {
      eggWalker.classList.remove("show");
      eggWalker.style.transform = "translateX(-200px)";
    }
  }

  function canRunEasterEgg() {
    if (!eggWalker || !eggWalkerImg) return false;
    if (!selectedDungeon) return false;

    // Only run once the user is fully "in" (dungeon + tier)
    if (!document.body.classList.contains("stage-tier")) return false;

    // Respect reduced motion
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;

    return true;
  }

  function setWalkerForDungeon(dungeonKey) {
    const list = WALKER_SVGS[dungeonKey];
    if (!list || !list.length) return false;

    const src = list[Math.floor(Math.random() * list.length)];
    eggWalkerImg.src = src;
    return true;
  }


  async function walkBetween(fromX, toX, direction /* "left" | "right" */) {
    if (!eggWalker) return;

    eggWalker.classList.add("show");

    // Your SVGs face LEFT by default:
    // - moving LEFT => normal (scaleX(1))
    // - moving RIGHT => flipped (scaleX(-1))
    eggWalkerImg.style.transform = direction === "left" ? "scaleX(1)" : "scaleX(-1)";

    // Random speed
    const speed = rand(90, 140); // px/sec

    // Random pauses (1-3)
    const pauseCount = Math.floor(rand(1, 4));
    const pauseFracs = Array.from({ length: pauseCount }, () => rand(0.18, 0.82)).sort((a, b) => a - b);

    let currentX = fromX;

    // Ensure it starts exactly at fromX
    eggWalker.style.transform = `translateX(${fromX}px)`;

    for (let i = 0; i <= pauseFracs.length; i++) {
      const frac = i < pauseFracs.length ? pauseFracs[i] : 1;
      const targetX = fromX + (toX - fromX) * frac;

      const segDist = Math.abs(targetX - currentX);
      const segDur = (segDist / speed) * 1000;

      await eggWalker.animate(
        [{ transform: `translateX(${currentX}px)` }, { transform: `translateX(${targetX}px)` }],
        { duration: Math.max(80, segDur), easing: "linear", fill: "forwards" }
      ).finished;

      currentX = targetX;

      // Pause (except at the end)
      if (i < pauseFracs.length) {
        await sleep(rand(450, 1200));
      }
    }

    // Keep the final position "real" in case next move starts immediately
    eggWalker.style.transform = `translateX(${toX}px)`;
  }


  async function runEasterEggOnce() {
    if (!canRunEasterEgg()) return;
    if (eggRunning) return;

    const ok = setWalkerForDungeon(selectedDungeon);
    if (!ok) return;

    eggRunning = true;

    try {
      const w = eggWalker.getBoundingClientRect().width || 78;
      const padding = 40;

      // Start OFFSCREEN on the RIGHT
      const startX = window.innerWidth + w + padding;

      // Pick a random visible "turnaround" point (so the direction change is seen)
      const minX = 40;
      const maxX = Math.max(60, window.innerWidth - w - 40);
      let midX = rand(window.innerWidth * 0.18, window.innerWidth * 0.55);
      midX = Math.max(minX, Math.min(maxX, midX));

      // End OFFSCREEN on the RIGHT (walk back out)
      const endX = window.innerWidth + w + padding;

      // Walk RIGHT -> LEFT (they face left by default)
      await walkBetween(startX, midX, "left");

      // Pause + turn around (visible flip)
      await sleep(rand(600, 1400));
      eggWalkerImg.style.transform = "scaleX(-1)"; // now facing right
      await sleep(220);

      // Walk LEFT -> RIGHT back offscreen
      await walkBetween(midX, endX, "right");

      await sleep(150);
      if (eggWalker) eggWalker.classList.remove("show");
    } finally {
      eggRunning = false;
    }
  }


  function scheduleEasterEgg() {
    cancelEasterEgg();
    if (!canRunEasterEgg()) return;

    // Random delay before appearing
    const delay = rand(9000, 22000);
    eggTimeout = setTimeout(() => {
      runEasterEggOnce();
    }, delay);
  }

  function formatAge(ms) {
    const format = getTimeShared()?.formatAge;
    if (typeof format === "function") return format(ms, { style: "compact" });
    return "-";
  }

  function formatStamp(ts) {
    const format = getTimeShared()?.formatStamp;
    if (typeof format === "function") return format(ts);
    return "";
  }

  // Accept: 600,000 / 600000 / 600k / 6m (case-insensitive)
  function parseCompactNumber(input) {
    const parser = getNumberShared()?.parseCompactNumber;
    if (typeof parser === "function") return parser(input);
    return null;
  }

  function normalizeFoodPerDayInput(input) {
    const normalizer = getNumberShared()?.normalizeFoodPerDayInput;
    if (typeof normalizer === "function") return normalizer(input);
    return input == null ? "" : String(input).trim();
  }

  function parseFoodPerDay(input) {
    const parser = getNumberShared()?.parseFoodPerDay;
    if (typeof parser === "function") return parser(input);
    return null;
  }

  function isRecordObject(value) {
    return !!value && typeof value === "object" && !Array.isArray(value);
  }

  function normalizeManualSavedState(raw) {
    const obj = isRecordObject(raw) ? raw : {};
    const entryRaw = obj.entryRaw == null ? "" : String(obj.entryRaw);
    const chestRaw = obj.chestRaw == null ? "" : String(obj.chestRaw);
    const parsedEntry = parseCompactNumber(entryRaw);
    const parsedChest = parseCompactNumber(chestRaw);
    const fallbackEntry = obj.entry;
    const fallbackChest = obj.chest;
    return {
      entryRaw,
      chestRaw,
      entry: parsedEntry !== null ? parsedEntry : (Number.isFinite(fallbackEntry) ? fallbackEntry : null),
      chest: parsedChest !== null ? parsedChest : (Number.isFinite(fallbackChest) ? fallbackChest : null),
    };
  }

  function normalizeRunSavedByContextMap(raw) {
    if (!isRecordObject(raw)) return {};
    const out = {};
    for (const [key, value] of Object.entries(raw)) {
      const safeKey = String(key || "").trim();
      if (!safeKey) continue;
      out[safeKey] = normalizeRunSaved(value);
    }
    return out;
  }

  function normalizeFoodSavedByContextMap(raw) {
    if (!isRecordObject(raw)) return {};
    const out = {};
    for (const [key, value] of Object.entries(raw)) {
      const safeKey = String(key || "").trim();
      if (!safeKey) continue;
      const normalized = normalizeFoodPerDayInput(value);
      if (normalized) out[safeKey] = normalized;
    }
    return out;
  }

  function assertUsableMarketPayload(json, marketData) {
    if (isRecordObject(json) && isRecordObject(marketData) && Object.keys(marketData).some(id => {
      if (!id.startsWith("/items/")) return false;
      const { ask, bid } = extractAskBidFromMarketJson(json, id);
      return ask != null || bid != null;
    })) return;
    throw new Error(i18nT("ui.invalidApiPayload", "Invalid API payload."));
  }

  function niceDungeonName(key) {
    if (!key) return "-";
    const shared = getDungeonMetaShared();
    if (shared && typeof shared.displayNameForUiKey === "function") {
      const mapped = shared.displayNameForUiKey(key);
      if (mapped && mapped !== key) return mapped;
    }
    return key.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }

  // ===== Accordion panels =====
  function getPanelKey(panelName) {
    return `${KEY_PANEL_OPEN}.${panelName}`;
  }

  function isPanelOpen(panelEl) {
    const shared = getUiStateShared();
    if (shared && typeof shared.isPanelOpen === "function") {
      return shared.isPanelOpen(panelEl);
    }
    return panelEl.classList.contains("is-open");
  }

  function setPanelOpen(panelEl, open) {
    const shared = getUiStateShared();
    if (shared && typeof shared.setPanelOpen === "function") {
      shared.setPanelOpen(panelEl, open);
      return;
    }
    panelEl.classList.toggle("is-open", !!open);
    const toggle = panelEl.querySelector(".panelToggle");
    if (toggle) toggle.setAttribute("aria-expanded", open ? "true" : "false");
  }

  function persistPanelOpenState(panelName, open) {
    storageSetItem(getPanelKey(panelName), open ? "1" : "0");
  }

  function setPanelOpenAndPersist(panelEl, panelName, open) {
    if (!panelEl) return;
    const resolvedName = panelName || panelEl.getAttribute("data-panel") || "unknown";
    setPanelOpen(panelEl, open);
    persistPanelOpenState(resolvedName, open);
  }

  function ensureRunPanelOpen() {
    if (runPanel && !isPanelOpen(runPanel)) {
      setPanelOpenAndPersist(runPanel, "run", true);
    }
  }

  function togglePanel(panelEl) {
    const open = !isPanelOpen(panelEl);
    setPanelOpenAndPersist(panelEl, panelEl.getAttribute("data-panel"), open);
  }

  panels.forEach((panel) => {
    const btn = panel.querySelector(".panelToggle");
    if (btn) btn.addEventListener("click", () => togglePanel(panel));
  });

  // ===== Counts =====
  function loadCounts() {
    const raw = storageGetItem(KEY_COUNTS);
    const obj = safeJSONParse(raw, {});
    return typeof obj === "object" && obj ? obj : {};
  }

  function saveCounts(counts) {
    storageSetJson(KEY_COUNTS, counts);
  }

  function updateCountsUI(counts) {
    const nodes = document.querySelectorAll("[data-count-for]");
    nodes.forEach((el) => {
      const key = el.getAttribute("data-count-for");
      const v = Number(counts[key] || 0);
      el.textContent = String(v);
    });
  }

  // ===== State =====
  let counts = loadCounts();
  updateCountsUI(counts);

  let lootCounts = loadLootCounts();

  window.setTimeout(() => {
    if (typeof updateLootOverview === "function") updateLootOverview();
  }, 0);


  let selectedDungeon = sanitizeSelectedDungeonKey(storageGetItem(KEY_SELECTED_DUNGEON));
  let selectedTier = sanitizeSelectedTierKey(storageGetItem(KEY_SELECTED_TIER));
  const storedPricingModelRaw = String(storageGetItem(KEY_PRICING_MODEL) || "").trim().toLowerCase();
  let pricingModel = sanitizePricingModel(storedPricingModelRaw);
  let activeApiSource = sanitizeApiSource(storageGetItem(KEY_ACTIVE_API_SOURCE) || (storedPricingModelRaw === "other" ? "other" : "official"));
  if (!selectedDungeon) selectedTier = "";
  let runSavedByContext = normalizeRunSavedByContextMap(storageGetJson(KEY_RUN_INPUTS_BY_CONTEXT, {}));
  let foodSavedByContext = normalizeFoodSavedByContextMap(storageGetJson(KEY_FOOD_PER_DAY_BY_CONTEXT, {}));

  function runContextKey(dungeonKey = selectedDungeon, tierKey = selectedTier) {
    const d = String(dungeonKey || "").trim();
    const t = String(tierKey || "").trim();
    return (d && t) ? `${d}::${t}` : "";
  }

  function normalizeRunSaved(raw) {
    const obj = (raw && typeof raw === "object") ? raw : {};
    const clearRaw = obj.clearTime == null ? "" : String(obj.clearTime);
    const buffRaw = obj.buff == null ? "20" : String(obj.buff);
    return { clearTime: clearRaw, buff: buffRaw };
  }

  function normalizeCombatDropScrollSaved(raw) {
    const normalize = getPlayerInputShared()?.normalizeCombatDropScrollState;
    if (typeof normalize === "function") return normalize(raw);
    return { enabled: false, count: 1 };
  }

  function buildLegacyRunInputsPayload(runRaw = runSaved, scrollRaw = sharedCombatDropScroll) {
    const nextRun = normalizeRunSaved(runRaw);
    const nextScroll = normalizeCombatDropScrollSaved({
      combatDropScrollEnabled: scrollRaw?.enabled,
      combatDropScrollCount: scrollRaw?.count,
    });
    return {
      clearTime: nextRun.clearTime,
      buff: nextRun.buff,
      combatDropScrollEnabled: nextScroll.enabled ? "1" : "0",
      combatDropScrollCount: String(nextScroll.count),
    };
  }

  function loadSharedZoneMinutesMap() {
    const obj = storageGetJson(KEY_ZONE_COMPARE_MINUTES, {});
    return (obj && typeof obj === "object") ? obj : {};
  }

  function getSharedClearTimeForContext(dungeonKey = selectedDungeon, tierKey = selectedTier) {
    const dk = String(dungeonKey || "").trim();
    const tk = String(tierKey || "").trim();
    if (!dk || !tk) return "";
    const all = loadSharedZoneMinutesMap();
    return String(all?.[dk]?.[tk] ?? "");
  }

  function setSharedClearTimeForContext(raw, dungeonKey = selectedDungeon, tierKey = selectedTier) {
    const dk = String(dungeonKey || "").trim();
    const tk = String(tierKey || "").trim();
    if (!dk || !tk) return;
    const all = loadSharedZoneMinutesMap();
    if (!all[dk] || typeof all[dk] !== "object") all[dk] = { T0: "", T1: "", T2: "" };
    all[dk][tk] = String(raw == null ? "" : raw);
    storageSetJson(KEY_ZONE_COMPARE_MINUTES, all);
  }

  const LEGACY_RUN_INPUT_RAW = storageGetJson(KEY_RUN_INPUTS, { clearTime: "", buff: "20" });
  const LEGACY_RUN_INPUT_DEFAULT = normalizeRunSaved(LEGACY_RUN_INPUT_RAW);
  let sharedCombatDropScroll = normalizeCombatDropScrollSaved(LEGACY_RUN_INPUT_RAW);
  const LEGACY_FOOD_PER_DAY_DEFAULT = normalizeFoodPerDayInput(storageGetItem(KEY_FOOD_PER_DAY) || "") || DEFAULT_FOOD_PER_DAY;

  function getRunSavedForCurrentContext(fallback = LEGACY_RUN_INPUT_DEFAULT) {
    const key = runContextKey();
    if (key && runSavedByContext[key] && typeof runSavedByContext[key] === "object") {
      return normalizeRunSaved(runSavedByContext[key]);
    }
    return normalizeRunSaved(fallback);
  }

  function getFoodSavedForCurrentContext() {
    const key = runContextKey();
    if (key && typeof foodSavedByContext[key] === "string" && String(foodSavedByContext[key]).trim()) {
      return normalizeFoodPerDayInput(foodSavedByContext[key]);
    }
    return LEGACY_FOOD_PER_DAY_DEFAULT;
  }

  function applyContextInputsFromSelection() {
    const nextRun = getRunSavedForCurrentContext();
    nextRun.clearTime = getSharedClearTimeForContext(selectedDungeon, selectedTier);
    runSaved = nextRun;
    sharedCombatDropScroll = normalizeCombatDropScrollSaved(storageGetJson(KEY_RUN_INPUTS, LEGACY_RUN_INPUT_RAW));
    if (clearTime) clearTime.value = String(nextRun.clearTime || "");
    if (playerBuff) playerBuff.value = String(nextRun.buff || "20");
    if (simpleClearTime) simpleClearTime.value = String(nextRun.clearTime || "");
    updateRangeUI(playerBuff, playerBuffValue);
    if (simpleBuffCustom) {
      setRangeValueAndRefresh(simpleBuffCustom, simpleBuffValue, String(nextRun.buff || "20"));
    }
    updateCombatDropScrollUiState();

    const nextFood = normalizeFoodPerDayInput(
      storageGetItem(KEY_ZONE_COMPARE_FOOD) || storageGetItem(KEY_FOOD_PER_DAY) || ""
    ) || DEFAULT_FOOD_PER_DAY;
    const foodEls = [document.getElementById("foodPerDay"), advFoodPerDay].filter(Boolean);
    foodEls.forEach((el) => { el.value = nextFood; });
    storageSetItem(KEY_FOOD_PER_DAY, nextFood);
    storageSetItem(KEY_ZONE_COMPARE_FOOD, nextFood);
  }

  function ensureSelectedDungeon(opts = {}) {
    const silent = !!opts.silent;
    const message = opts.message || i18nT("ui.pickDungeonFirst", "Pick a dungeon first.");
    if (selectedDungeon) return true;
    if (!silent) showToast(message);
    return false;
  }

  function ensureSelectedTier(opts = {}) {
    const silent = !!opts.silent;
    const message = opts.message || i18nT("ui.pickTierFirst", "Pick a tier first.");
    if (selectedTier) return true;
    if (!silent) showToast(message);
    return false;
  }

  function getFirstAvailableDungeonKey() {
    const cardMatch = cards.find((card) => sanitizeSelectedDungeonKey(card?.dataset?.dungeon));
    if (cardMatch) return sanitizeSelectedDungeonKey(cardMatch.dataset.dungeon);
    const fallbackKey = Object.keys(MARKET_HRIDS || {}).find((key) => sanitizeSelectedDungeonKey(key));
    return sanitizeSelectedDungeonKey(fallbackKey);
  }

  function autoSelectFirstDungeonForTokenShop() {
    const tokenOn = !!(tokenShopToggle && tokenShopToggle.checked);
    if (!tokenOn || selectedDungeon) return false;
    const nextDungeon = getFirstAvailableDungeonKey();
    if (!nextDungeon) return false;
    setSelectedDungeon(nextDungeon, { fromUser: false });
    return true;
  }

  // Manual loot price overrides (global across all dungeons)
  let lootOverrideEnabled = storageGetItem(KEY_LOOT_OVERRIDE_ENABLED) === "1";
  let lootPriceOverrides = loadLootPriceOverrides();
  let lootOverrideItemsCache = []; // current dungeon items (for reset/filter)
  let pendingApiSwapRecalc = null;
  let landingResetSuppressedUntil = 0;



  // Advanced mode (UI toggle only for now)
  let advancedMode = storageGetItem(KEY_ADVANCED_MODE) === "1";
  let savedViewMode = sanitizeViewMode(storageGetItem(KEY_VIEW_MODE));
  if (!savedViewMode) savedViewMode = advancedMode ? "advanced" : "quick";
  if (savedViewMode === "advanced") advancedMode = true;
  else if (savedViewMode) advancedMode = false;
  if (advModeToggle) advModeToggle.checked = savedViewMode === "advanced";
  if (tokenShopToggle) tokenShopToggle.checked = savedViewMode === "tokenShop";
  if (keysToggle) keysToggle.checked = savedViewMode === "keys";
  if (zoneCompareToggle) zoneCompareToggle.checked = savedViewMode === "zoneCompare";

  function currentTopViewMode() {
    if (zoneCompareToggle?.checked) return "zoneCompare";
    if (keysToggle?.checked) return "keys";
    if (tokenShopToggle?.checked) return "tokenShop";
    if (advancedMode || advModeToggle?.checked) return "advanced";
    return "quick";
  }

  function persistCurrentViewMode() {
    const mode = sanitizeViewMode(currentTopViewMode()) || "quick";
    storageSetItem(KEY_VIEW_MODE, mode);
    return mode;
  }
  function resetResultsCardState(opts = {}) {
    const {
      resultsCardEl,
      profitDayEl,
      profitHourEl,
      entryKeysEl,
      chestKeysEl,
      runsEl,
      profitBoxEl,
      subEl,
      subText,
    } = opts;
    if (resultsCardEl) resultsCardEl.hidden = true;
    if (profitDayEl) profitDayEl.textContent = "-";
    if (profitHourEl) profitHourEl.textContent = "-";
    if (entryKeysEl) entryKeysEl.textContent = "-";
    if (chestKeysEl) chestKeysEl.textContent = "-";
    if (runsEl) runsEl.textContent = "-";
    if (subEl && typeof subText === "string") subEl.textContent = subText;
    if (profitBoxEl) profitBoxEl.dataset.tip = "";
    resultsCardEl?.querySelector(".runeSummary")?.remove();
    setProfitTintFromLow(NaN, profitBoxEl);
  }

  function setAdvancedMode(on, opts = {}) {
    const save = (opts.save !== false);
    advancedMode = !!on;

    // Prevent panel flash: normalize panel states before revealing advanced UI.
    if (advancedMode) {
      // First-time default: advanced mode starts with range view enabled.
      const savedRange = storageGetItem(KEY_RANGE_ENABLED);
      if (savedRange !== "1" && savedRange !== "0") {
        const rangeToggles = [document.getElementById("toggleRange"), advToggleRange].filter(Boolean);
        rangeToggles.forEach((el) => { el.checked = true; });
        storageSetItem(KEY_RANGE_ENABLED, "1");
      }
      if (pricingPanel) {
        setPanelOpenAndPersist(pricingPanel, "pricing", false);
      }
    } else {
      // When leaving advanced mode, clear advanced results so simple mode starts clean.
      resetResultsCardState({
        resultsCardEl: advResultsCard,
        profitDayEl: advProfitDay,
        profitHourEl: advProfitHour,
        entryKeysEl: advEntryKeys,
        chestKeysEl: advChestKeys,
        runsEl: advRunsPerDay,
        profitBoxEl: advProfitBox,
      });
    }

    document.body.classList.toggle("advanced-mode", advancedMode);
    window.DungeonAdvancedMode = advancedMode;

    // If no dungeon is selected, keep landing stage while toggling advanced.
    if (!selectedDungeon) {
      applyLandingStage();
    }


    if (advModeToggle) advModeToggle.checked = advancedMode;
    if (save) storageSetItem(KEY_ADVANCED_MODE, advancedMode ? "1" : "0");
    persistCurrentViewMode();
  }

  // Initialize checkbox state + listener
  if (advModeToggle) {
    advModeToggle.checked = advancedMode;
    advModeToggle.addEventListener("change", () => setAdvancedMode(advModeToggle.checked));
  }

  function renderInlinePanels(opts = {}) {
    try { window.TokenShopInline && window.TokenShopInline.render(opts); } catch (_) { }
    try { window.KeysInline && window.KeysInline.render(); } catch (_) { }
    try { window.ZoneCompareInline && window.ZoneCompareInline.render(); } catch (_) { }
  }

  function clearInlinePanels() {
    const tokenPanel = document.getElementById("tokenShopInline");
    const keysPanel = document.getElementById("keysInline");
    const zonePanel = document.getElementById("zoneCompareInline");
    hideAndClearElement(tokenPanel);
    hideAndClearElement(keysPanel);
    hideAndClearElement(zonePanel);
  }

  function hideAndClearElement(el) {
    const shared = getUiStateShared();
    if (shared && typeof shared.hideAndClear === "function") {
      shared.hideAndClear(el);
      return;
    }
    if (!el) return;
    el.hidden = true;
    el.innerHTML = "";
  }

  function syncInlineModeBodyClasses() {
    const tokenOn = !!(tokenShopToggle && tokenShopToggle.checked);
    const keysOn = !!(keysToggle && keysToggle.checked);
    const zoneOn = !!(zoneCompareToggle && zoneCompareToggle.checked);
    document.body.classList.toggle("token-shop-active", tokenOn);
    document.body.classList.toggle("keys-active", keysOn);
    document.body.classList.toggle("zone-compare-active", zoneOn);
  }

  function applyInlineModePostToggle() {
    syncInlineModeBodyClasses();
    const autoSelectedTokenDungeon = autoSelectFirstDungeonForTokenShop();
    persistCurrentViewMode();
    if (autoSelectedTokenDungeon) return;
    // Recompute stage classes so quick/advanced panels hide/show correctly when top inline tools change.
    if (selectedDungeon) applySelectedStage(selectedTier);
    else applyLandingStage();
    updateMarkerPosition();
    applyContextInputsFromSelection();
    validateAndSavePlayerInputs();
    updateAllSummaries();
    renderInlinePanels();
  }

  function restoreSavedViewModeOnInit() {
    const inlineOn = !!(tokenShopToggle?.checked || keysToggle?.checked || zoneCompareToggle?.checked);
    if (inlineOn) {
      applyInlineModePostToggle();
      return;
    }
    syncInlineModeBodyClasses();
    persistCurrentViewMode();
  }

  function disableAdvancedModeIfEnabled() {
    if (!advModeToggle || !advModeToggle.checked) return;
    advModeToggle.checked = false;
    setAdvancedMode(false);
  }

  function refreshEvAndInlinePanels() {
    updateChestEvUI();
    renderInlinePanels();
  }

  function refreshSummariesAndEvPanels() {
    updateAllSummaries();
    refreshEvAndInlinePanels();
  }

  function tierStageVisible(hasTierSelection) {
    return isInlineTopPanelActive() ? false : !!hasTierSelection;
  }

  function uncheckZoneCompareWithEvent() {
    if (!zoneCompareToggle || !zoneCompareToggle.checked) return;
    zoneCompareToggle.checked = false;
    zoneCompareToggle.dispatchEvent(new Event("change", { bubbles: true }));
  }

  // Mutually exclusive: Advanced, Token Shop, Keys, and Zone Compare
  if (advModeToggle && tokenShopToggle && keysToggle && zoneCompareToggle) {
    advModeToggle.addEventListener("change", () => {
      if (advModeToggle.checked) {
        document.body.classList.remove('token-shop-active', 'keys-active', 'zone-compare-active');
        // turn off token shop/keys if they were on
        if (tokenShopToggle.checked) {
          tokenShopToggle.checked = false;
        }
        if (keysToggle.checked) keysToggle.checked = false;
        uncheckZoneCompareWithEvent();
        clearInlinePanels();
      }
      applyInlineModePostToggle();
    });
    tokenShopToggle.addEventListener("change", () => {
      if (tokenShopToggle.checked) {
        if (keysToggle.checked) keysToggle.checked = false;
        uncheckZoneCompareWithEvent();
        disableAdvancedModeIfEnabled();
      }
      applyInlineModePostToggle();
    });
    keysToggle.addEventListener("change", () => {
      if (keysToggle.checked) {
        if (tokenShopToggle.checked) tokenShopToggle.checked = false;
        uncheckZoneCompareWithEvent();
        disableAdvancedModeIfEnabled();
      }
      applyInlineModePostToggle();
    });
    zoneCompareToggle.addEventListener("change", () => {
      if (zoneCompareToggle.checked) {
        if (tokenShopToggle.checked) tokenShopToggle.checked = false;
        if (keysToggle.checked) keysToggle.checked = false;
        disableAdvancedModeIfEnabled();
      }
      applyInlineModePostToggle();
    });
  }
  syncInlineModeBodyClasses();
  // Apply initial state without re-saving
  setAdvancedMode(advancedMode, { save: false });


  // Manual saved (store raw + parsed numeric)
  // API-saved prices (per dungeon)
  let officialSaved = loadPerDungeonPrices(KEY_OFFICIAL_PRICES);
  let otherSaved = loadPerDungeonPrices(KEY_OTHER_PRICES);
  let manualSaved = normalizeManualSavedState(storageGetJson(KEY_MANUAL, { entryRaw: "", chestRaw: "", entry: null, chest: null }));
  if (manualSaved && typeof manualSaved === "object") {
    if (manualEntry && manualSaved.entryRaw != null) manualEntry.value = manualSaved.entryRaw;
    if (manualChest && manualSaved.chestRaw != null) manualChest.value = manualSaved.chestRaw;
  }
  // Run inputs saved
  let runSaved = getRunSavedForCurrentContext();
  if (runSaved && typeof runSaved === "object") {
    if (clearTime && runSaved.clearTime !== undefined) clearTime.value = runSaved.clearTime;
    if (playerBuff && runSaved.buff !== undefined) playerBuff.value = runSaved.buff;
  }
    // Default combat buff to 20 for slider UX (migrates old empty values).
    const buffInitRaw = String(playerBuff?.value || "").trim();
    const buffInitNum = buffInitRaw === "" ? NaN : Number(buffInitRaw);
    const buffInitOk = Number.isFinite(buffInitNum) && buffInitNum >= 0 && buffInitNum <= 20;
    if (!buffInitOk) {
      if (playerBuff) playerBuff.value = "20";
      runSaved.buff = "20";
      storageSetJson(KEY_RUN_INPUTS, runSaved);
    }



  // Restore panel open states (collapsed by default)
  [pricingPanel, runPanel].forEach((p) => {
    if (!p) return;
    const name = p.getAttribute("data-panel");
    const raw = storageGetItem(getPanelKey(name));
    const open = raw === "1";
    setPanelOpen(p, open);
  });

  // ===== Pricing selection =====
  function ensureApiPricesForDungeon(dungeonKey, model = pricingModel) {
    if (!dungeonKey) return;
    const apiSource = getEffectiveApiSource(model);
    const savedMap = getSavedByApiSource(apiSource);
    if (hasSavedApiCoreForDungeon(savedMap, dungeonKey)) return;
    const handleSettled = () => {
      if (selectedDungeon !== dungeonKey) return;
      updateKeyPlannerImportUi();
      updateQuickKeySavingsTooltips(dungeonKey);
      void rerenderVisibleResults();
    };
    if (apiSource === "official") {
      Promise.resolve(refreshApiSourceForDungeon(dungeonKey, apiSource, { silent: true, reason: "auto" }))
        .then(handleSettled)
        .catch(() => { });
    }
    if (apiSource === "other") {
      Promise.resolve(refreshApiSourceForDungeon(dungeonKey, apiSource, { silent: true, reason: "auto" }))
        .then(handleSettled)
        .catch(() => { });
    }
  }

  function applyPricingSelectionUi(model) {
    pricingCards.forEach((c) => c.classList.remove("is-selected"));
    pricingRadios.forEach((r) => { r.checked = (r.value === model); });
    const selectedCard = pricingCards.find((c) => c.dataset.choice === model);
    if (selectedCard) selectedCard.classList.add("is-selected");
  }

  function syncOfficialAutoRefreshForModel(model = pricingModel) {
    if (getEffectiveApiSource(model)) startOfficialAutoRefresh();
    else stopOfficialAutoRefresh();
  }

  function persistActiveApiSource(source) {
    activeApiSource = sanitizeApiSource(source);
    storageSetItem(KEY_ACTIVE_API_SOURCE, activeApiSource);
  }

  async function refreshActiveApiForSelectedDungeon(opts = {}) {
    return refreshApiSourceIfUpdated(activeApiSource, opts);
  }

  async function openKeysTabFromPricingCard() {
    if (selectedDungeon) ensureApiPricesForDungeon(selectedDungeon, "api");
    try {
      await window.KeysInline?.ensurePlannerOpen?.();
    } catch (_) { }
    if (!keysToggle) return;
    if (!keysToggle.checked) {
      keysToggle.checked = true;
      keysToggle.dispatchEvent(new Event("change", { bubbles: true }));
    }
    window.setTimeout(() => {
      const planner = document.getElementById("keysPlannerPanel")
        || document.querySelector("#keysInline .keysPlannerShell")
        || document.getElementById("keysInline");
      try {
        planner?.scrollIntoView({ block: "start", behavior: "smooth" });
      } catch (_) {
        try { planner?.scrollIntoView(); } catch (_) { }
      }
    }, 120);
  }

  function closeQuickKeySavingsInfoTips(exceptButton = null) {
    [overviewKeySavingsInfoBtn].forEach((button) => {
      if (!button || button === exceptButton) return;
      button.classList.remove("is-open");
      button.setAttribute("aria-expanded", "false");
    });
  }

  function bindQuickKeySavingsInfoTips() {
    [overviewKeySavingsInfoBtn].forEach((button) => {
      if (!button) return;
      button.addEventListener("click", (event) => {
        event.preventDefault();
        const nextOpen = !button.classList.contains("is-open");
        closeQuickKeySavingsInfoTips(nextOpen ? button : null);
        button.classList.toggle("is-open", nextOpen);
        button.setAttribute("aria-expanded", nextOpen ? "true" : "false");
      });
    });

    document.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target.closest(".summaryInfoBtn") : null;
      if (target) return;
      closeQuickKeySavingsInfoTips();
    });

    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      closeQuickKeySavingsInfoTips();
    });
  }

  function syncPricingRefreshControls() {
    const refreshTip = i18nF("ui.refreshApiPricesTip", "Refresh {source} API prices", {
      source: apiSourceLabel(activeApiSource),
    });
    const currentRefreshTs = activeApiSource === "other"
      ? Number(storageGetItem(KEY_OTHER_REFRESH) || 0)
      : getOfficialRefreshTs();
    if (simpleOfficialRefreshBtn) {
      simpleOfficialRefreshBtn.dataset.tip = refreshTip;
      simpleOfficialRefreshBtn.setAttribute("aria-label", refreshTip);
      simpleOfficialRefreshBtn.setAttribute("title", refreshTip);
    }
    if (officialRefreshBtn) {
      officialRefreshBtn.setAttribute("aria-label", refreshTip);
      officialRefreshBtn.setAttribute("title", refreshTip);
    }
    if (apiPricingChoiceTag) apiPricingChoiceTag.textContent = apiSourceLabel(activeApiSource);
    if (officialAge) officialAge.textContent = currentRefreshTs ? formatAge(Date.now() - currentRefreshTs) : "-";
    if (officialRefreshStamp) {
      officialRefreshStamp.textContent = currentRefreshTs
        ? i18nF("ui.checkedStamp", "Last checked: {time}", { time: formatStamp(currentRefreshTs) })
        : "";
    }
    if (officialRefreshRow) officialRefreshRow.hidden = false;
    if (otherRefreshRow) otherRefreshRow.hidden = true;
  }

  function applyActiveApiSourceSelection(source, opts = {}) {
    const nextSource = sanitizeApiSource(source);
    const currentSource = sanitizeApiSource(activeApiSource);
    const keepKeyOverrides = pricingModel === "manual" || isKeyPlannerModel(pricingModel);
    if (nextSource === currentSource && (keepKeyOverrides || pricingModel === nextSource || pricingModel === "api")) {
      closeApiSourceMenu();
      updateApiSourceFooter();
      return;
    }
    persistActiveApiSource(nextSource);
    if (!keepKeyOverrides) {
      pricingModel = "api";
      storageSetItem(KEY_PRICING_MODEL, pricingModel);
      applyPricingSelectionUi(pricingModel);
    }
    syncOfficialAutoRefreshForModel(pricingModel);
    updatePricingAvailability();
    updateAllSummaries();
    refreshEvAndInlinePanels();
    pendingApiSwapRecalc = selectedDungeon
      ? { dungeonKey: selectedDungeon, apiSource: activeApiSource }
      : null;
    ensureApiPricesForDungeon(selectedDungeon, pricingModel);
    void rerenderVisibleResults();
    window.setTimeout(() => { triggerActiveCalculateFromEnter(); }, 20);
    document.dispatchEvent(new CustomEvent("dungeon:pricing-context-changed", {
      detail: { pricingModel, activeApiSource },
    }));
    closeApiSourceMenu();
    if (!opts.silent) {
      showToast(i18nF("ui.activeApiSelectedToast", "{source} API selected.", { source: apiSourceLabel(nextSource) }));
    }
  }

  function applyPricingSelection(model) {
    pricingModel = sanitizePricingModel(model);
    storageSetItem(KEY_PRICING_MODEL, pricingModel);
    storageSetItem(KEY_ACTIVE_API_SOURCE, activeApiSource);

    applyPricingSelectionUi(pricingModel);
    closeApiSourceMenu();

    updateAllSummaries();
    updatePricingAvailability();
    refreshEvAndInlinePanels();

    // Keep base API data available (manual mode uses this for non-key prices).
    syncOfficialAutoRefreshForModel(pricingModel);

    ensureApiPricesForDungeon(selectedDungeon, pricingModel);
    void rerenderVisibleResults();
    document.dispatchEvent(new CustomEvent("dungeon:pricing-context-changed", {
      detail: { pricingModel, activeApiSource },
    }));

    // Ask for next selection
    ensureRunPanelOpen();
    if (!String(clearTime.value || "").trim()) {
      openRunPanelAndFocusClearTime();
    }

    showToast(i18nT("ui.nextSetClearBuff", "Next: set clear time + combat buff."));
  }

  pricingCards.forEach((card) => {
    card.addEventListener("click", () => {
      applyPricingSelection(card.dataset.choice);
    });
  });



  // ===== Manual inputs validation + save =====
  function validateAndSaveManual(opts = {}) {
    const { persist = true } = opts || {};
    const entryRaw = manualEntry ? manualEntry.value : "";
    const chestRaw = manualChest ? manualChest.value : "";

    const entry = parseCompactNumber(entryRaw);
    const chest = parseCompactNumber(chestRaw);

    const entryOk = entryRaw.trim() === "" || entry !== null;
    const chestOk = chestRaw.trim() === "" || chest !== null;

    if (manualEntryErr) manualEntryErr.classList.toggle("show", !entryOk);
    if (manualChestErr) manualChestErr.classList.toggle("show", !chestOk);

    // Sync sliders from typed values (do NOT overwrite what the user typed)
    if (manualEntrySlider && entry !== null) {
      const clamped = Math.max(0, Math.min(1000000, entry));
      const snapped = Math.round(clamped / 20000) * 20000;
      manualEntrySlider.value = String(snapped);
    }
    if (manualChestSlider && chest !== null) {
      const clamped = Math.max(1000000, Math.min(8000000, chest));
      const snapped = Math.round(clamped / 100000) * 100000;
      manualChestSlider.value = String(snapped);
    }

    if (!persist) return;

    const nextEntryRaw = entryRaw.trim() !== "" && entry !== null ? fmtCoins(entry) : entryRaw;
    const nextChestRaw = chestRaw.trim() !== "" && chest !== null ? fmtCoins(chest) : chestRaw;
    if (manualEntry && manualEntry.value !== nextEntryRaw) manualEntry.value = nextEntryRaw;
    if (manualChest && manualChest.value !== nextChestRaw) manualChest.value = nextChestRaw;

    manualSaved = normalizeManualSavedState({ entryRaw: nextEntryRaw, chestRaw: nextChestRaw, entry, chest });
    storageSetJson(KEY_MANUAL, manualSaved);
    updateAllSummaries();
  }

  async function resetManualKeyInputsToCurrentApi() {
    if (!manualEntry || !manualChest) return;
    if (!selectedDungeon) {
      manualEntry.value = "";
      manualChest.value = "";
      validateAndSaveManual();
      return;
    }

    // Try to refresh first so reset mirrors the currently selected API values.
    try {
      await refreshApiSourceForDungeon(selectedDungeon, activeApiSource, { silent: true, reason: "reset-manual" });
    } catch (_) { }

    const basePrices = getApiSourceKeyPricesAB(selectedDungeon, activeApiSource);
    const entryAskValid = Number.isFinite(basePrices.entryAsk) && basePrices.entryAsk >= 0;
    const entryBidValid = Number.isFinite(basePrices.entryBid) && basePrices.entryBid >= 0;
    const chestAskValid = Number.isFinite(basePrices.chestKeyAsk) && basePrices.chestKeyAsk >= 0;
    const chestBidValid = Number.isFinite(basePrices.chestKeyBid) && basePrices.chestKeyBid >= 0;

    const entry = entryAskValid ? basePrices.entryAsk : (entryBidValid ? basePrices.entryBid : null);
    const chest = chestAskValid ? basePrices.chestKeyAsk : (chestBidValid ? basePrices.chestKeyBid : null);

    manualEntry.value = Number.isFinite(entry) ? fmtCoins(entry) : "";
    manualChest.value = Number.isFinite(chest) ? fmtCoins(chest) : "";
    validateAndSaveManual();
  }


  function bindManualKeyInput(input) {
    if (!input) return;
    input.addEventListener("input", () => { validateAndSaveManual({ persist: false }); });
    input.addEventListener("change", () => { validateAndSaveManual(); });
    input.addEventListener("blur", () => { validateAndSaveManual(); });
    input.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      validateAndSaveManual();
    });
  }

  bindManualKeyInput(manualEntry);
  bindManualKeyInput(manualChest);

  if (manualEntrySlider) {
    manualEntrySlider.addEventListener("input", () => {
      manualEntry.value = fmtCoins(Number(manualEntrySlider.value));
      validateAndSaveManual();
    });
  }

  if (manualChestSlider) {
    manualChestSlider.addEventListener("input", () => {
      manualChest.value = fmtCoins(Number(manualChestSlider.value));
      validateAndSaveManual();
    });
  }

  validateAndSaveManual();


  // ===== Run inputs save =====
  function parseClearAndBuffValues(clearRaw, buffRaw) {
    const parser = getPlayerInputShared()?.parseClearAndBuff;
    if (typeof parser === "function") return parser(clearRaw, buffRaw);
    return {
      ctRaw: String(clearRaw == null ? "" : clearRaw).trim(),
      buffRaw: String(buffRaw == null ? "" : buffRaw).trim(),
      ctNum: NaN,
      buffNum: NaN,
      ctOk: false,
      buffOk: false,
    };
  }

  function parsePositiveMinutesValue(raw) {
    const parser = getPlayerInputShared()?.parsePositiveMinutes;
    if (typeof parser === "function") return parser(raw);
    return { raw: String(raw == null ? "" : raw).trim(), num: NaN, ok: false };
  }

  function getPlayerParsed() {
    const ctRaw = (runSaved && runSaved.clearTime != null) ? String(runSaved.clearTime) : "";
    const buffRaw = (runSaved && runSaved.buff != null) ? String(runSaved.buff) : "";
    return parseClearAndBuffValues(ctRaw, buffRaw);
  }

  function validateAndSavePlayerInputs() {
    const parsed = parseClearAndBuffValues(clearTime?.value, playerBuff?.value);
    const { ctRaw, buffRaw, ctOk, buffOk } = parsed;
    // Minimal required highlight when clear time is empty
    if (clearTime) clearTime.classList.toggle("requiredInput", ctRaw === "");


    if (clearTimeErr) clearTimeErr.classList.toggle("show", ctRaw !== "" && !ctOk);
    if (playerBuffErr) playerBuffErr.classList.toggle("show", buffRaw !== "" && !buffOk);

    runSaved = { clearTime: ctRaw, buff: buffRaw };
    storageSetJson(KEY_RUN_INPUTS, buildLegacyRunInputsPayload(runSaved, sharedCombatDropScroll));
    setSharedClearTimeForContext(ctRaw);
    const key = runContextKey();
    if (key) {
      runSavedByContext[key] = { clearTime: ctRaw, buff: buffRaw };
      storageSetJson(KEY_RUN_INPUTS_BY_CONTEXT, runSavedByContext);
    }
  }

  function savePlayerInputsAndSummaries() {
    if (advResultsCard) advResultsCard.hidden = true;
    validateAndSavePlayerInputs();
    updateAllSummaries();
  }

  function clearRunInputValues(opts = {}) {
    const includeSimple = !!opts.includeSimple;
    const clearAllContexts = !!opts.clearAllContexts;
    if (clearTime) clearTime.value = "";
    if (includeSimple && simpleClearTime) simpleClearTime.value = "";
    if (clearAllContexts) {
      runSavedByContext = {};
      storageSetJson(KEY_RUN_INPUTS_BY_CONTEXT, runSavedByContext);
      storageSetJson(KEY_ZONE_COMPARE_MINUTES, {});
    } else {
      setSharedClearTimeForContext("");
    }
    validateAndSavePlayerInputs();
  }

  function clearClearTimeInput() {
    if (!clearTime) return;
    clearRunInputValues({ includeSimple: true });
    updateAllSummaries();
    resetSimpleResults();

    if (advancedMode) {
      openRunPanelAndFocusClearTime();
    } else {
      focusSimpleClearTime();
    }
  }

  function focusAndSelectInput(inputEl) {
    if (!inputEl) return;
    window.requestAnimationFrame(() => {
      inputEl.focus();
      if (typeof inputEl.select === "function") inputEl.select();
    });
  }

  function openRunPanelAndFocusClearTime() {
    // Ensure Player Information is open
    ensureRunPanelOpen();

    // Focus the clear-time box so user can type immediately
    // Small delay so the panel can finish opening/layout
    focusAndSelectInput(clearTime);
  }

  function resetSimpleResults() {
    resetResultsCardState({
      resultsCardEl: simpleResultsCard,
      profitDayEl: simpleProfitDay,
      profitHourEl: simpleProfitHour,
      entryKeysEl: simpleEntryKeys,
      chestKeysEl: simpleChestKeys,
      runsEl: simpleRunsPerDay,
      profitBoxEl: simpleProfitBox,
      subEl: simpleResultsSub,
      subText: i18nT("ui.keysProfitPrediction", "Keys + profit prediction."),
    });
  }

  function clampCombatBuff(raw) {
    const clamp = getPlayerInputShared()?.clampCombatBuff;
    if (typeof clamp === "function") return clamp(raw);
    return { ok: false, num: 20 };
  }

  function clampCombatDropScrollCount(raw) {
    const clamp = getPlayerInputShared()?.clampCombatDropScrollCount;
    if (typeof clamp === "function") return clamp(raw);
    return { ok: false, num: 1 };
  }

  function normalizeCombatDropScrollDraft(raw) {
    const digits = String(raw == null ? "" : raw).replace(/[^\d]/g, "");
    if (!digits) return { enabled: false, count: 1, raw: "" };
    const numeric = Number(digits);
    if (!Number.isFinite(numeric) || numeric <= 0) return { enabled: false, count: 1, raw: "" };
    const count = clampCombatDropScrollCount(digits).num;
    return { enabled: true, count, raw: digits };
  }

  function formatScrollMinutes(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return "-";
    const rounded = Math.round(n * 10) / 10;
    return Number.isInteger(rounded) ? String(Math.round(rounded)) : rounded.toFixed(1).replace(/\.0$/, "");
  }

  function getAdvancedCombatDropScrollNote() {
    if (!sharedCombatDropScroll?.enabled) {
      return "";
    }

    const scrollCount = Math.max(1, Number(sharedCombatDropScroll?.count) || 1);
    const clearParsed = parsePositiveMinutesValue(clearTime?.value || runSaved?.clearTime || "");
    if (!clearParsed.ok) {
      return "";
    }

    const plan = Calc?.computeCombatDropScrollPlan?.({
      clearMinutes: clearParsed.num,
      scrollCount,
    }) || null;
    if (!plan || !plan.coveredChestCount) {
      return "";
    }

    return i18nF(
      "ui.combatDropScrollHintReadyShort",
      "Start {minutes} min into run 1. Covers {count} chest drops.",
      {
        minutes: formatScrollMinutes(plan.startOffsetMinutes),
        count: String(plan.coveredChestCount),
      }
    );
  }

  function updateCombatDropScrollUiState() {
    const enabled = !!sharedCombatDropScroll?.enabled;
    const count = Math.max(1, Number(sharedCombatDropScroll?.count) || 1);

    if (combatDropScrollCountInput) {
      const nextValue = enabled ? String(count) : "";
      if (combatDropScrollCountInput.value !== nextValue) combatDropScrollCountInput.value = nextValue;
    }

    if (combatDropScrollBox) combatDropScrollBox.classList.toggle("is-empty", !enabled);

    if (combatDropScrollPlan) {
      const note = getAdvancedCombatDropScrollNote();
      combatDropScrollPlan.textContent = note;
      combatDropScrollPlan.hidden = !note;
    }
  }

  function dispatchCombatDropScrollChanged(source) {
    try {
      document.dispatchEvent(new CustomEvent("dungeon:combat-drop-scroll-changed", {
        detail: {
          enabled: !!sharedCombatDropScroll?.enabled,
          count: Math.max(1, Number(sharedCombatDropScroll?.count) || 1),
          source: String(source || "landing"),
        },
      }));
    } catch (_) { }
  }

  function setCombatDropScrollState(next = {}, opts = {}) {
    const merged = normalizeCombatDropScrollSaved({
      combatDropScrollEnabled: next.enabled ?? sharedCombatDropScroll?.enabled,
      combatDropScrollCount: next.count ?? sharedCombatDropScroll?.count,
    });
    sharedCombatDropScroll = merged;
    storageSetJson(KEY_RUN_INPUTS, buildLegacyRunInputsPayload(runSaved, merged));
    updateAllSummaries();
    if (opts.emit !== false) dispatchCombatDropScrollChanged(opts.source || "landing");
  }

  function getAdvancedCombatDropScrollCount() {
    return sharedCombatDropScroll?.enabled ? Math.max(1, Number(sharedCombatDropScroll?.count) || 1) : 0;
  }

  function updateRangeUI(rangeEl, valueEl) {
    if (!rangeEl) return;
    const parsed = clampCombatBuff(String(rangeEl.value || "").trim());
    const val = parsed.num;
    rangeEl.value = String(val);
    if (valueEl) valueEl.textContent = String(val);

    const min = Number(rangeEl.min || 0);
    const max = Number(rangeEl.max || 20);
    const pct = max > min ? ((val - min) / (max - min)) * 100 : 100;
    rangeEl.style.setProperty("--pct", `${pct}%`);
  }

  function setRangeValueAndRefresh(rangeEl, valueEl, value) {
    if (!rangeEl) return;
    rangeEl.value = String(value);
    updateRangeUI(rangeEl, valueEl);
  }

  function setSimpleBuffCustomEnabled(_on) {
    // Legacy shim: slider is always enabled; keep it synced with current run-input buff.
    if (!simpleBuffCustom) return;
    const current = String(playerBuff?.value || runSaved?.buff || "20");
    setRangeValueAndRefresh(simpleBuffCustom, simpleBuffValue, current);
  }

  function getSimpleBuffValue() {
    const raw = String(simpleBuffCustom?.value || "").trim();
    const parsed = clampCombatBuff(raw);

    if (simpleBuffErr) simpleBuffErr.classList.toggle("show", raw !== "" && !parsed.ok);
    return { ok: parsed.ok, value: parsed.num, raw: String(parsed.num) };
  }

  function getSimpleClearTimeValue() {
    const parsed = parsePositiveMinutesValue(simpleClearTime?.value || "");
    if (simpleClearTimeErr) simpleClearTimeErr.classList.toggle("show", parsed.raw !== "" && !parsed.ok);
    return { ok: parsed.ok, value: parsed.ok ? parsed.num : NaN, raw: parsed.raw };
  }

  function syncSimpleInputsToRunInputs() {
    if (!playerBuff || !clearTime) return;

    const buff = getSimpleBuffValue();
    const ct = getSimpleClearTimeValue();

    // Always mirror raw strings so validation behaves the same as advanced inputs.
    if (buff && buff.raw != null) playerBuff.value = String(buff.raw);
    updateRangeUI(playerBuff, playerBuffValue);
    if (ct && ct.raw != null) clearTime.value = String(ct.raw);

    savePlayerInputsAndSummaries();
  }

  function focusSimpleClearTime() {
    focusAndSelectInput(simpleClearTime);
  }

  function prepareSimpleInputsForTier() {
    // Keep quick + advanced inputs aligned with currently loaded context values.
    const buffNow = String(playerBuff?.value || runSaved?.buff || "20");
    setRangeValueAndRefresh(simpleBuffCustom, simpleBuffValue, buffNow);
    setRangeValueAndRefresh(playerBuff, playerBuffValue, buffNow);

    if (simpleClearTime && clearTime && String(clearTime.value || "").trim() !== "") {
      simpleClearTime.value = String(clearTime.value || "");
    }

    validateAndSavePlayerInputs();
    resetSimpleResults();
  }

  if (clearTime) {
    clearTime.addEventListener("input", () => { savePlayerInputsAndSummaries(); });
  }
  if (playerBuff) {
    playerBuff.addEventListener("input", () => {
      updateRangeUI(playerBuff, playerBuffValue);
      if (simpleBuffCustom) {
        setRangeValueAndRefresh(simpleBuffCustom, simpleBuffValue, String(playerBuff.value || "20"));
      }
      savePlayerInputsAndSummaries();
    });
  }

  if (combatDropScrollCountInput) {
    if (combatDropScrollBox) {
      combatDropScrollBox.addEventListener("click", () => {
        combatDropScrollCountInput.focus();
      });
    }
    combatDropScrollCountInput.addEventListener("focus", () => {
      combatDropScrollCountInput.select?.();
    });
    combatDropScrollCountInput.addEventListener("input", () => {
      if (advResultsCard) advResultsCard.hidden = true;
      const draft = normalizeCombatDropScrollDraft(combatDropScrollCountInput.value || "");
      sharedCombatDropScroll = normalizeCombatDropScrollSaved({
        combatDropScrollEnabled: draft.enabled,
        combatDropScrollCount: draft.count,
      });
      combatDropScrollCountInput.value = draft.enabled ? String(draft.count) : "";
      storageSetJson(KEY_RUN_INPUTS, buildLegacyRunInputsPayload(runSaved, sharedCombatDropScroll));
      updateAllSummaries();
    });
    const commitCombatDropScrollCount = () => {
      const draft = normalizeCombatDropScrollDraft(combatDropScrollCountInput.value || "");
      combatDropScrollCountInput.value = draft.enabled ? String(draft.count) : "";
      setCombatDropScrollState({ enabled: draft.enabled, count: draft.count }, { source: "landing" });
    };
    combatDropScrollCountInput.addEventListener("change", commitCombatDropScrollCount);
    combatDropScrollCountInput.addEventListener("blur", commitCombatDropScrollCount);
  }

  document.addEventListener("dungeon:combat-drop-scroll-changed", (event) => {
    const detail = event?.detail || {};
    if (String(detail.source || "") === "landing") return;
    sharedCombatDropScroll = normalizeCombatDropScrollSaved({
      combatDropScrollEnabled: detail.enabled,
      combatDropScrollCount: detail.count,
    });
    updateAllSummaries();
  });

  // Simple mode listeners (keep the underlying run inputs in sync)

  if (simpleBuffCustom) {
    simpleBuffCustom.addEventListener("input", () => {
      updateRangeUI(simpleBuffCustom, simpleBuffValue);
      syncSimpleInputsToRunInputs();
      resetSimpleResults();
    });
  }
  if (simpleClearTime) {
    simpleClearTime.addEventListener("input", () => { syncSimpleInputsToRunInputs(); resetSimpleResults(); });
  }

  updateRangeUI(playerBuff, playerBuffValue);
  updateRangeUI(simpleBuffCustom, simpleBuffValue);
  validateAndSavePlayerInputs();

  function suppressLandingResetForManualLootToggle() {
    // Guard against scroll-intent reset firing while interacting with override controls.
    landingResetSuppressedUntil = Date.now() + 1600;
    landingReturnArmed = false;
    noScrollReturnArmedUntil = 0;
  }

  async function handleManualLootOverrideToggleChange() {
    if (!lootOverrideToggle) return;
    const enabled = !!lootOverrideToggle.checked;
    suppressLandingResetForManualLootToggle();

    if (enabled) {
      setLootOverrideEnabled(true);
      await renderLootOverrideList();
      scheduleOverrideEvRecompute();
      return;
    }

    // Toggle-off behavior: restore API-backed pricing state and close Player Information panel.
    setLootOverrideEnabled(false);
    if (lootOverrideFilter) lootOverrideFilter.value = "";
    lootPriceOverrides = {};
    saveLootPriceOverrides(lootPriceOverrides);

    await resetManualKeyInputsToCurrentApi();
    await renderLootOverrideList();
    updateChestEvUI();
    updateAllSummaries();

    if (runPanel) setPanelOpenAndPersist(runPanel, "run", false);
  }

  // ===== Manual loot override UI wiring =====
  if (lootOverrideToggle) {
    lootOverrideToggle.addEventListener("change", () => {
      void handleManualLootOverrideToggleChange();
    });
  }

  if (lootOverrideFilter) {
    lootOverrideFilter.addEventListener("input", () => {
      if (lootOverrideFilter._debounceT) window.clearTimeout(lootOverrideFilter._debounceT);
      lootOverrideFilter._debounceT = window.setTimeout(() => {
        lootOverrideFilter._debounceT = null;
        void renderLootOverrideList();
      }, 120);
    });
  }

  if (lootOverrideResetBtn) {
    lootOverrideResetBtn.addEventListener("click", async () => {
      if (!selectedDungeon) return;
      // Ensure cache is current
      await renderLootOverrideList({ keepScroll: true, ensureCache: true });

      const toClear = lootOverrideItemsCache
        .map((x) => x.hrid)
        .filter((x) => typeof x === "string" && x.startsWith("/items/"));

      if (!toClear.length) return;

      for (const hrid of toClear) delete lootPriceOverrides[hrid];
      saveLootPriceOverrides(lootPriceOverrides);

      renderLootOverrideList({ keepScroll: true });
      scheduleOverrideEvRecompute();
      showToast(i18nT("ui.overridesClearedDungeon", "Overrides cleared for this dungeon."));
    });
  }

  // Initial render state
  renderLootOverrideList();

  document.addEventListener("dungeon:loot-overrides-changed", () => {
    syncLootOverrideStateFromStorage();
    if (lootOverrideToggle) lootOverrideToggle.checked = lootOverrideEnabled;
    if (lootOverrideSection) lootOverrideSection.classList.toggle("isOn", lootOverrideEnabled);
    void renderLootOverrideList({ keepScroll: true });
    updateChestEvUI();
    updateAllSummaries();
  });

  document.addEventListener("dungeon:pricing-context-changed", () => {
    updateQuickKeySavingsTooltips();
    void renderLootOverrideList({ keepScroll: true, ensureCache: true });
  });

  // ===== Official refresh timer =====
  function getOfficialRefreshTs() {
    const n = Number(storageGetItem(KEY_OFFICIAL_REFRESH));
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  function getApiSourceRefreshTs(source = activeApiSource) {
    const n = Number(storageGetItem(apiSourceRefreshStorageKey(source)));
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  function nextHourlyAutoRefreshDelayMs() {
    const now = Date.now();
    const dueTimes = ["official", "other"]
      .map((source) => {
        const payloadTs = getApiSourcePayloadUpdatedTs(source);
        const lastChecked = getApiSourceRefreshTs(source);
        if (!payloadTs) return 0;
        const firstDueAt = payloadTs + API_AUTO_REFRESH_INTERVAL_MS;
        const retryDueAt = lastChecked > 0 ? (lastChecked + API_AUTO_REFRESH_IDLE_POLL_MS) : firstDueAt;
        return Math.max(firstDueAt, retryDueAt);
      })
      .filter((dueAt) => dueAt > 0);
    if (!dueTimes.length) return API_AUTO_REFRESH_IDLE_POLL_MS;
    return Math.max(5 * 1000, Math.min(...dueTimes) - now);
  }

  let officialAutoTimer = null;
  function stopOfficialAutoRefresh() {
    if (officialAutoTimer) window.clearTimeout(officialAutoTimer);
    officialAutoTimer = null;
  }

  function refreshSelectedDungeonPanels(dungeonKey) {
    if (dungeonKey !== selectedDungeon) return;
    renderLootOverrideList({ keepScroll: true });
    refreshEvAndInlinePanels();
  }

  function applyPostPriceRefreshUpdates(dungeonKey) {
    updateEachAndTotalsForDungeon(dungeonKey);
    refreshSummariesAndEvPanels();
  }

  async function refreshApiPricesForDungeon(dungeonKey, opts, cfg) {
    const { silent = false } = opts || {};
    const refreshReason = String(opts?.reason || "").trim().toLowerCase();
    const isPickerRefresh = refreshReason === "api-picker";
    const stateSource = sanitizeApiSource(cfg.sourceKey || normalizeApiSourceFromLabel(cfg.sourceLabel));

    const refreshShared = getPricingRefreshShared();
    let hrids = null;
    if (refreshShared && typeof refreshShared.getDungeonHrids === "function") {
      hrids = refreshShared.getDungeonHrids(MARKET_HRIDS, dungeonKey);
    }
    if (!hrids) hrids = marketHridsForDungeon(dungeonKey);
    if (!hrids) {
      if (!ensureSelectedDungeon({ silent })) return { ok: false, error: i18nT("ui.noDungeonSelected", "No dungeon selected.") };
      if (!silent) showToast(i18nT("ui.pickDungeonFirst", "Pick a dungeon first."));
      return { ok: false, error: i18nT("ui.noHridMapping", "No HRID mapping for selected dungeon.") };
    }

    try {
      setApiSourceLoadState(stateSource, { status: "loading", error: "" });
      const now = Date.now();
      const { json, usedProxy } = await cfg.fetchJson();
      const sourceTimestamp = normalizeApiPayloadTimestamp(json?.timestamp);
      const marketData = cfg.selectMarketData(json);
      assertUsableMarketPayload(json, marketData);
      const ev = await computeDungeonEvSafe({ dungeonKey, marketData, sourceLabel: cfg.sourceLabel });

      const { entryAB, chestAB, entry, chestKey } = resolveDungeonKeyPricesFromMarket(json, hrids);
      const marketSlim = await buildMarketSlimSafe({
        dungeonKey,
        sourceLabel: cfg.sourceLabel,
        marketJson: json,
        marketData,
        hrids,
      });

      // A valid response can contain loot prices even when both keys are unlisted.
      const snapshot = (refreshShared && typeof refreshShared.buildRefreshSnapshot === "function")
        ? refreshShared.buildRefreshSnapshot({
          entry,
          chestKey,
          entryAB,
          chestAB,
          now,
          usedProxy,
          marketSlim,
          ev,
        })
        : {
          entry,
          chestKey,
          entryAsk: entryAB.ask,
          entryBid: entryAB.bid,
          chestKeyAsk: chestAB.ask,
          chestKeyBid: chestAB.bid,
          fetchedAt: now,
          usedProxy,
           marketSlim,
           ev,
           evBid: ev,
         };
      const nextSaved = mergeDungeonSnapshot(cfg.getSaved(), dungeonKey, snapshot);

      cfg.setSaved(nextSaved);
      savePerDungeonPrices(cfg.savedStorageKey, nextSaved);
      if (!isPickerRefresh) refreshSelectedDungeonPanels(dungeonKey);

      cfg.afterSourceTimestamp?.(sourceTimestamp);
      cfg.afterTimestamp?.(now, usedProxy);
      if (!isPickerRefresh) {
        dispatchPriceRefreshEvent({
          dungeonKey,
          apiSource: normalizeApiSourceFromLabel(cfg.sourceLabel),
          fetchedAt: now,
        });
      }
      if (!silent) showToast(cfg.successToast(usedProxy));
      if (!isPickerRefresh) applyPostPriceRefreshUpdates(dungeonKey);
      setApiSourceLoadState(stateSource, { status: "ready", error: "" });
      return { ok: true, fetchedAt: now, usedProxy };
    } catch (err) {
      if (!silent) console.error(cfg.errorPrefix, err);
      const savedMap = (typeof cfg.getSaved === "function") ? cfg.getSaved() : null;
      const hasSavedData = hasSavedApiCoreForDungeon(savedMap, dungeonKey);
      const errorToast = (typeof cfg.errorToast === "function")
        ? cfg.errorToast({ dungeonKey, hasSavedData, err })
        : cfg.errorToast;
      if (!silent && errorToast) showToast(errorToast);
      cfg.onError?.(err, { dungeonKey, hasSavedData });
      setApiSourceLoadState(stateSource, {
        status: "error",
        error: err?.message || i18nT("ui.apiRefreshFailed", "Couldn't refresh prices right now."),
      });
      return { ok: false, error: err?.message || i18nT("ui.apiRefreshFailed", "Couldn't refresh prices right now.") };
    }
  }

  async function maybeRefreshActiveApiForSelectedDungeon() {
    const now = Date.now();
    const dueSources = ["official", "other"].filter((source) => {
      const payloadTs = getApiSourcePayloadUpdatedTs(source);
      const lastChecked = getApiSourceRefreshTs(source);
      if (!payloadTs) return false;
      if ((now - payloadTs) < API_AUTO_REFRESH_INTERVAL_MS) return false;
      return !lastChecked || (now - lastChecked) >= API_AUTO_REFRESH_IDLE_POLL_MS;
    });
    if (!dueSources.length) return null;
    const results = [];
    for (const source of dueSources) {
      results.push(await refreshApiSourceIfUpdated(source, { silent: true, reason: "hourly-auto" }));
    }
    return results;
  }

  function startOfficialAutoRefresh() {
    stopOfficialAutoRefresh();
    officialAutoTimer = window.setTimeout(async () => {
      await maybeRefreshActiveApiForSelectedDungeon();
      startOfficialAutoRefresh(); // schedule the next tick
    }, nextHourlyAutoRefreshDelayMs());
  }

  function saveRefreshTimestamp(storageKey, now) {
    storageSetItem(storageKey, String(now));
  }

  function updateVisibleApiRefreshStamp(apiSource, now, usedProxy) {
    if (!officialRefreshStamp || activeApiSource !== apiSource) return;
    officialRefreshStamp.textContent = i18nF("ui.checkedStamp", "Last checked: {time}", {
      time: `${formatStamp(now)}${usedProxy ? i18nT("ui.proxySuffix", " (proxy)") : ""}`,
    });
  }

  function updateOfficialRefreshStatus(now, usedProxy) {
    saveRefreshTimestamp(KEY_OFFICIAL_REFRESH, now);
    updateVisibleApiRefreshStamp("official", now, usedProxy);
  }

  function updateOtherRefreshStatus(now, usedProxy) {
    saveRefreshTimestamp(KEY_OTHER_REFRESH, now);
    updateVisibleApiRefreshStamp("other", now, usedProxy);
    if (otherStatus) {
      otherStatus.textContent = i18nF("ui.mooketUpdated", "Mooket data updated: {time}{proxy}", {
        time: new Date(now).toLocaleString(),
        proxy: usedProxy ? i18nT("ui.proxySuffix", " (proxy)") : "",
      });
    }
  }

  function hasSavedApiCoreForDungeon(savedMap, dungeonKey) {
    const per = getSavedRecordFromMap(savedMap, dungeonKey);
    return !!(
      per &&
      (
        Number.isFinite(per.entryAsk) ||
        Number.isFinite(per.entryBid) ||
        Number.isFinite(per.entry) ||
        Number.isFinite(per.chestKeyAsk) ||
        Number.isFinite(per.chestKeyBid) ||
        Number.isFinite(per.chestKey) ||
        !!per.marketSlim
      )
    );
  }

  function buildPublicApiRefreshErrorToast(sourceLabel, hasSavedData) {
    if (sourceLabel === "mooket") {
      return hasSavedData
        ? i18nT("ui.mooketApiRefreshUsingSaved", "Couldn't refresh Mooket prices right now. Using your last saved prices.")
        : i18nT("ui.mooketApiRefreshRetry", "Couldn't refresh Mooket prices right now. Please try again in a moment.");
    }
    return hasSavedData
      ? i18nT("ui.officialApiRefreshUsingSaved", "Couldn't refresh Official prices right now. Using your last saved prices.")
      : i18nT("ui.officialApiRefreshRetry", "Couldn't refresh Official prices right now. Please try again in a moment.");
  }

  function buildOfficialRefreshConfig() {
    return {
      sourceKey: "official",
      sourceLabel: "official",
      fetchJson: () => fetchOfficialMarketplaceJson(),
      selectMarketData: (json) => json?.marketData || null,
      getSaved: () => officialSaved,
      setSaved: (next) => { officialSaved = next; },
      savedStorageKey: KEY_OFFICIAL_PRICES,
      afterSourceTimestamp: (raw) => saveApiPayloadTimestamp(KEY_OFFICIAL_SOURCE_REFRESH, raw),
      afterTimestamp: updateOfficialRefreshStatus,
      successToast: (usedProxy) => i18nF("ui.officialApiRefreshed", "Official API refreshed{proxy}.", {
        proxy: usedProxy ? i18nT("ui.proxyViaSuffix", " (via proxy)") : "",
      }),
      errorPrefix: i18nT("ui.officialApiRefreshFailedPrefix", "Official API refresh failed:"),
      errorToast: ({ hasSavedData }) => buildPublicApiRefreshErrorToast("official", hasSavedData),
    };
  }

  function buildOtherRefreshConfig() {
    return {
      sourceKey: "other",
      sourceLabel: "mooket",
      fetchJson: () => fetchMooketJson(),
      selectMarketData: (json) => json?.marketData ?? json,
      getSaved: () => otherSaved,
      setSaved: (next) => { otherSaved = next; },
      savedStorageKey: KEY_OTHER_PRICES,
      afterSourceTimestamp: (raw) => saveApiPayloadTimestamp(KEY_OTHER_SOURCE_REFRESH, raw),
      afterTimestamp: updateOtherRefreshStatus,
      successToast: () => i18nT("ui.mooketApiRefreshed", "Mooket API refreshed."),
      errorPrefix: i18nT("ui.mooketApiRefreshFailedPrefix", "Mooket API refresh failed:"),
      errorToast: ({ hasSavedData }) => buildPublicApiRefreshErrorToast("mooket", hasSavedData),
      onError: (_, ctx = {}) => {
        if (otherStatus) {
          otherStatus.textContent = buildPublicApiRefreshErrorToast("mooket", !!ctx.hasSavedData);
        }
      },
    };
  }

  async function refreshOfficialPricesForDungeon(dungeonKey, opts = {}) {
    return refreshApiPricesForDungeon(dungeonKey, opts, buildOfficialRefreshConfig());
  }

  async function refreshOtherPricesForDungeon(dungeonKey, opts = {}) {
    return refreshApiPricesForDungeon(dungeonKey, opts, buildOtherRefreshConfig());
  }

  function getRefreshConfigForSource(apiSource) {
    return apiSource === "other"
      ? buildOtherRefreshConfig()
      : buildOfficialRefreshConfig();
  }

  function refreshApiSourceForDungeon(dungeonKey, apiSource, opts = {}) {
    if (apiSource === "other") {
      return refreshOtherPricesForDungeon(dungeonKey, opts);
    }
    return refreshOfficialPricesForDungeon(dungeonKey, opts);
  }

  async function refreshApiSourceForAllDungeons(apiSource, opts = {}) {
    const dungeonKeys = Object.keys(MARKET_HRIDS || {});
    const results = await Promise.all(dungeonKeys.map(async (dungeonKey) => {
      const result = await refreshApiSourceForDungeon(dungeonKey, apiSource, opts);
      return [dungeonKey, result || { ok: false, error: i18nT("ui.unknownRefreshState", "Unknown refresh state.") }];
    }));
    const out = {};
    for (const [dungeonKey, result] of results) out[dungeonKey] = result;
    return out;
  }

  async function refreshApiSourceIfUpdated(apiSource, opts = {}) {
    const normalizedSource = sanitizeApiSource(apiSource);
    const cfg = getRefreshConfigForSource(normalizedSource);
    const stateSource = sanitizeApiSource(cfg.sourceKey || normalizeApiSourceFromLabel(cfg.sourceLabel));
    const previousPayloadTs = getApiSourcePayloadUpdatedTs(normalizedSource);
    const now = Date.now();
    try {
      setApiSourceLoadState(stateSource, { status: "loading", error: "" });
      const { json, usedProxy } = await cfg.fetchJson();
      const sourceTimestamp = normalizeApiPayloadTimestamp(json?.timestamp);
      const changed = window.DungeonMetaShared.uiKeys.some(key => cfg.getSaved()?.[key]?.gameVersion !== window.InitCharacterData.gameVersion) || !previousPayloadTs || !sourceTimestamp || sourceTimestamp !== previousPayloadTs;
      if (!changed) {
        saveRefreshTimestamp(apiSourceRefreshStorageKey(normalizedSource), now);
        updateVisibleApiRefreshStamp(normalizedSource, now, usedProxy);
        setApiSourceLoadState(stateSource, { status: "ready", error: "" });
        updatePricingHeaderLine();
        syncPricingRefreshControls();
        updateApiSourceFooter();
        if (!opts.silent) showToast(cfg.successToast(usedProxy));
        return { ok: true, fetchedAt: now, usedProxy, checkedOnly: true };
      }

      const results = await refreshApiSourceForAllDungeons(normalizedSource, {
        ...opts,
        silent: true,
        reason: opts.reason || "source-update",
      });
      setApiSourceLoadState(stateSource, { status: "ready", error: "" });
      updatePricingHeaderLine();
      syncPricingRefreshControls();
      updateApiSourceFooter();
      if (!opts.silent) showToast(cfg.successToast(usedProxy));
      return { ok: true, fetchedAt: now, usedProxy, changed: true, results };
    } catch (err) {
      saveRefreshTimestamp(apiSourceRefreshStorageKey(normalizedSource), now);
      updateVisibleApiRefreshStamp(normalizedSource, now, false);
      setApiSourceLoadState(stateSource, {
        status: "error",
        error: err?.message || i18nT("ui.apiRefreshFailed", "Couldn't refresh prices right now."),
      });
      updatePricingHeaderLine();
      syncPricingRefreshControls();
      updateApiSourceFooter();
      return { ok: false, error: err?.message || i18nT("ui.apiRefreshFailed", "Couldn't refresh prices right now.") };
    }
  }

  // Don't seed a fake refresh timestamp on first load; we only set it after a real fetch.

  function triggerManualApiRefresh(refreshFn) {
    return refreshFn({ silent: false, reason: "manual" });
  }

  async function rerenderVisibleResults(opts = {}) {
    const includeSimple = opts.includeSimple !== false;
    const includeAdvanced = opts.includeAdvanced !== false;
    if (includeSimple && simpleResultsCard && !simpleResultsCard.hidden) {
      await renderSimpleResults();
    }
    if (includeAdvanced && advResultsCard && !advResultsCard.hidden) {
      await renderAdvancedResults();
    }
  }

  function bindManualRefreshButton(btn, refreshFn, afterRefresh) {
    if (!btn) return;
    btn.addEventListener("click", async () => {
      await triggerManualApiRefresh(refreshFn);
      if (typeof afterRefresh === "function") {
        await afterRefresh();
      }
    });
  }

  bindManualRefreshButton(officialRefreshBtn, refreshActiveApiForSelectedDungeon);

  bindManualRefreshButton(simpleOfficialRefreshBtn, refreshActiveApiForSelectedDungeon);

  if (keyPlannerOpenBtn) {
    keyPlannerOpenBtn.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      await openKeysTabFromPricingCard();
    });
  }
  bindQuickKeySavingsInfoTips();
  syncQuickKeySavingsVisibility();
  updateQuickKeySavingsTooltips();

  function tickTimers() {
    const ts = activeApiSource === "other"
      ? Number(storageGetItem(KEY_OTHER_REFRESH) || 0)
      : getOfficialRefreshTs();
    const age = ts ? formatAge(Date.now() - ts) : "-";
    if (officialAge) officialAge.textContent = age;
    if (officialRefreshStamp) {
      officialRefreshStamp.textContent = ts
        ? i18nF("ui.checkedStamp", "Last checked: {time}", { time: formatStamp(ts) })
        : "";
    }
    if (simplePricingLine) {
      const sourceAge = getApiSourcePayloadUpdatedTs(activeApiSource);
      simplePricingLine.textContent = i18nF("ui.apiDataUpdatedLine", "{source} API • Data updated: {age}", {
        source: apiSourceLabel(activeApiSource),
        age: sourceAge ? formatAge(Date.now() - sourceAge) : "—",
      });
    }
    updatePricingHeaderLine();
    updateApiSourceFooter();
  }

  tickTimers();
  bindApiSourceFooterVisibility();
  updateApiSourceFooter();
  syncPricingRefreshControls();
  if (apiSourceCurrentBtn) {
    apiSourceCurrentBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      toggleApiSourceMenu();
    });
  }
  [apiSourceOfficialOption, apiSourceOtherOption].forEach((btn) => {
    if (!btn) return;
    btn.addEventListener("click", (event) => {
      event.stopPropagation();
      applyActiveApiSourceSelection(btn.getAttribute("data-api-source") || "official");
    });
  });
  document.addEventListener("click", (event) => {
    if (!apiSourceTag || !(event.target instanceof Node)) return;
    if (apiSourceTag.contains(event.target)) return;
    closeApiSourceMenu();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    closeApiSourceMenu();
  });
  window.setInterval(tickTimers, 5000);
  document.addEventListener("site:lang-changed", updateApiSourceFooter);
  document.addEventListener("site:lang-changed", syncPricingRefreshControls);
  document.addEventListener("site:lang-changed", () => updatePersonalLootBanner());
  document.addEventListener("site:lang-changed", () => {
    window.requestAnimationFrame(() => refreshVisibleUiForLanguage());
  });
  window.DungeonDebug = {
    ...(window.DungeonDebug || {}),
    forceApiFailureForMinutes(minutes = 5) {
      return setForcedApiFailureForMs(Math.max(0, Number(minutes) || 0) * 60 * 1000);
    },
    clearForcedApiFailure() {
      setForcedApiFailureForMs(0);
    },
    isApiFailureForced,
  };

  // ===== Dungeon selection =====
  function clearClearTimeOnSelectionChange(fromUser, prevValue, nextValue) {
    // Preserve per-context run inputs instead of clearing on dungeon/tier changes.
    applyContextInputsFromSelection();
    validateAndSavePlayerInputs();
  }

  function applyPressedSelectionState(items, selectedValue, valueOf, onEach) {
    const list = Array.isArray(items) ? items : [];
    const resolver = (typeof valueOf === "function") ? valueOf : (() => undefined);
    const shared = getSelectionUiShared();
    if (shared && typeof shared.applyPressedSelectionState === "function") {
      shared.applyPressedSelectionState(list, selectedValue, resolver);
    } else {
      for (const el of list) {
        if (!el) continue;
        const is = resolver(el) === selectedValue;
        el.classList.toggle("is-selected", is);
        el.setAttribute("aria-pressed", is ? "true" : "false");
      }
    }
    if (typeof onEach === "function") {
      for (const el of list) onEach(el);
    }
  }

  function applySelectedStage(hasTierSelection) {
    setBodyStage(true, tierStageVisible(hasTierSelection));
  }

  function applyLandingStage() {
    setBodyStage(false, false);
  }

  function applyDungeonOnlyStage() {
    setBodyStage(true, false);
  }

  function applyDungeonSelectionPostUi() {
    applySelectedStage(selectedTier);
    updateMarkerPosition();
    refreshSummariesAndEvPanels();
  }

  function applyTierSelectionPostUi() {
    applySelectedStage(true);
    updatePricingAvailability();
    if (!advancedMode) {
      // Keep panels collapsed by default; user can expand manually.
      prepareSimpleInputsForTier();
    }
    updateAllSummaries();
  }

  function persistSelectionAndClearTime(storageKey, fromUser, prevValue, nextValue) {
    storageSetItem(storageKey, nextValue);
    // Restore per-context run/food inputs when user switches dungeons/tiers.
    clearClearTimeOnSelectionChange(fromUser, prevValue, nextValue);
    document.dispatchEvent(new CustomEvent("dungeon:selection-changed", {
      detail: { dungeonKey: selectedDungeon, tierKey: selectedTier }
    }));
  }

  function setSelectedDungeon(dungeonKey, opts = {}) {
    const nextDungeon = sanitizeSelectedDungeonKey(dungeonKey);
    const prevDungeon = selectedDungeon;
    const fromUser = !!opts.fromUser;
    selectedDungeon = nextDungeon;
    if (!selectedDungeon) selectedTier = "";
    persistSelectionAndClearTime(KEY_SELECTED_DUNGEON, fromUser, prevDungeon, selectedDungeon);
    if (!selectedDungeon) storageRemoveItem(KEY_SELECTED_TIER);

    applyPressedSelectionState(
      cards,
      selectedDungeon,
      (c) => c?.dataset?.dungeon,
      () => { scheduleEasterEgg(); }
    );

    const selectedCard = cards.find((c) => c.dataset.dungeon === selectedDungeon);
    setRootAccentFromCard(selectedCard);

    applyDungeonSelectionPostUi();

    if (!advancedMode) {
      // Keep quick mode clean and deterministic for each selection
      if (simpleClearTime && clearTime) simpleClearTime.value = String(clearTime.value || "");
      setSimpleBuffCustomEnabled(false);
      resetSimpleResults();
    }

    // Ensure API prices are available for this dungeon (non-blocking)
    ensureApiPricesForDungeon(selectedDungeon, pricingModel);


    renderInlinePanels({ selectionOnly: true, suppressBump: true });
    window.setTimeout(updateMarkerPosition, 80);
  }

  cards.forEach((card) => {
    card.addEventListener("click", (e) => {
      e.preventDefault();
      setSelectedDungeon(card.dataset.dungeon, { fromUser: true });
    });

    card.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch") {
        card.classList.add("touch-hover");
        window.setTimeout(() => card.classList.remove("touch-hover"), 420);
      }
    });
  });

  function updatePricingAvailability() {
    // Grey out anything that is NOT the currently selected pricing model
    pricingCards.forEach((card) => {
      const choice = card.dataset.choice;
      const inactive = (choice !== pricingModel);

      card.classList.toggle("is-inactive", inactive);

      // Disable form controls inside inactive cards (but keep card clickable)
      card.querySelectorAll("input, select, textarea, button").forEach((el) => {
        // Don't disable the radio itself (so a11y / checked state stays normal)
        if (el.tagName === "INPUT" && el.type === "radio") return;
        el.disabled = inactive;
      });
    });
    syncPricingRefreshControls();
  }



  // ===== Tier selection =====
  function setSelectedTier(tier, opts = {}) {
    const nextTier = sanitizeSelectedTierKey(tier);
    const prevTier = selectedTier;
    const fromUser = !!opts.fromUser;
    const silent = !!opts.silent;

    selectedTier = nextTier;
    persistSelectionAndClearTime(KEY_SELECTED_TIER, fromUser, prevTier, selectedTier);

    scheduleEasterEgg();

    applyPressedSelectionState(tierButtons, selectedTier, (b) => b?.dataset?.tier);

    tierHint.textContent = i18nF("ui.tierSelected", "Tier selected: {tier}", { tier: selectedTier });
    applyTierSelectionPostUi();
    if (!silent && advancedMode) showToast(i18nT("ui.nowChoosePricing", "Now choose a pricing model."));
  }

  tierButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextTier = String(btn.dataset.tier || "");
      if (!nextTier) return;
      if (selectedDungeon && selectedTier && nextTier === selectedTier) {
        returnToLandingPreserveState();
        return;
      }
      if (!ensureSelectedDungeon()) return;
      setSelectedTier(nextTier, { fromUser: true });
    });
  });

  // ===== Summaries / status =====

  function pricingHeaderTexts(model = pricingModel, age = "—") {
    if (model === "api") {
      return {
        pill: i18nT("ui.currentApiPrices", "Current API prices"),
        line: i18nF("ui.apiDataUpdatedLine", "{source} API • Data updated: {age}", {
          source: apiSourceLabel(activeApiSource),
          age,
        }),
      };
    }
    if (model === "keyplanner") {
      return {
        pill: pricingModelLabel(model),
        line: i18nF("ui.keysPlannerLineWithSource", "Keys planner + {source} API • Craft cost imported from Keys tab", {
          source: apiSourceLabel(activeApiSource),
        }),
      };
    }
    if (model === "manual") {
      return {
        pill: i18nF("ui.manualKeysWithSource", "Manual + {source}", { source: apiSourceLabel(activeApiSource) }),
        line: i18nF("ui.manualKeysLineWithSource", "Manual keys + {source} API • Entry/Chest accepted (k,m)", {
          source: apiSourceLabel(activeApiSource),
        }),
      };
    }
    if (model === "other") {
      return {
        pill: i18nT("ui.otherApi", "Mooket API"),
        line: i18nF("ui.apiDataUpdatedLine", "{source} API • Data updated: {age}", {
          source: apiSourceLabel("other"),
          age,
        }),
      };
    }
    return {
      pill: i18nT("ui.officialApi", "Official API"),
      line: i18nF("ui.apiDataUpdatedLine", "{source} API • Data updated: {age}", {
        source: apiSourceLabel("official"),
        age,
      }),
    };
  }

  function updateKeyPlannerImportUi(imported = null) {
    if (!keyPlannerPreview && !keyPlannerDetails && !keyPlannerOpenBtn) return;
    const info = imported || getCachedKeyPlannerImport(selectedDungeon, { apiSource: activeApiSource });
    if (keyPlannerPreview) {
      if (!selectedDungeon) {
        keyPlannerPreview.textContent = i18nT("ui.keysImportPreviewEmpty", "Uses Keys tab settings.");
      } else {
        const source = apiSourceLabel(info?.apiSource || activeApiSource);
        const entryBuyPrice = getCurrentApiBuyPrice(selectedDungeon, "entry", info?.apiSource || activeApiSource);
        const chestBuyPrice = getCurrentApiBuyPrice(selectedDungeon, "chest", info?.apiSource || activeApiSource);
        keyPlannerPreview.innerHTML = i18nF(
          "ui.keysImportPreviewWithPrices",
          "(API: {source}) Entry {entry} | Chest {chest}",
          {
            source: escapeHtml(source),
            entry: buildKeyPlannerPreviewValue(info?.entryPrice, entryBuyPrice),
            chest: buildKeyPlannerPreviewValue(info?.chestKeyPrice, chestBuyPrice),
          }
        );
      }
    }
    if (keyPlannerDetails) {
      keyPlannerDetails.dataset.tip = String(info?.tooltip || i18nT("ui.keysImportUnavailable", "Keys planner pricing is not ready yet."));
      keyPlannerDetails.setAttribute("aria-label", i18nT("ui.keysImportTooltipTitle", "Keys planner import"));
    }
    if (keyPlannerOpenBtn) {
      const needsKeysSetup = !!selectedDungeon && isKeyPlannerModel(pricingModel) && info?.ok === false;
      keyPlannerOpenBtn.classList.toggle("is-warning", needsKeysSetup);
    }
  }

  function updatePricingHeaderLine() {
    const ts = getApiSourcePayloadUpdatedTs(getEffectiveApiSource(pricingModel));
    const age = ts ? formatAge(Date.now() - ts) : "—";

    const texts = pricingHeaderTexts(pricingModel, age);
    pricingPill.textContent = texts.pill;
    pricingSummaryLine.textContent = texts.line;
    updateKeyPlannerImportUi();
    updateApiSourceFooter();
  }

  function playerStatusTexts(parsed = getPlayerParsed()) {
    const ctRaw = parsed?.ctRaw;
    const buffRaw = parsed?.buffRaw;
    const ctOk = !!parsed?.ctOk;
    const buffOk = !!parsed?.buffOk;
    const scrollEnabled = !!sharedCombatDropScroll?.enabled;
    const scrollCount = Math.max(1, Number(sharedCombatDropScroll?.count) || 1);
    return {
      runClear: ctRaw ? i18nF("ui.runClearFmt", "{value} min", { value: ctRaw }) : "-",
      runBuff: buffRaw ? i18nF("ui.runBuffFmt", "{value}/20", { value: buffRaw }) : "-",
      runScroll: scrollEnabled ? i18nF("ui.runScrollFmt", "Scrolls: {count}", { count: String(scrollCount) }) : "",
      runPill: (ctOk && buffOk) ? i18nT("ui.set", "Set") : i18nT("ui.needed", "Needed"),
      statusClear: ctRaw ? i18nF("ui.statusClearFmt", "{value}m", { value: ctRaw }) : "-",
      statusBuff: buffRaw ? `${buffRaw}` : "-",
    };
  }

  function updateRunHeaderLine() {
    const texts = playerStatusTexts(getPlayerParsed());
    const summaryParts = [
      i18nF("ui.runSummaryClearOnly", "Clear time: {clear}", { clear: texts.runClear }),
      i18nF("ui.runSummaryBuffOnly", "Buff: {buff}", { buff: texts.runBuff }),
    ];
    if (texts.runScroll) summaryParts.push(texts.runScroll);
    runSummaryLine.textContent = summaryParts.join(" • ");
    runPill.textContent = texts.runPill;

  }


  let overrideEvTimer = 0;
  let overrideEvToken = 0;

  function applyEvToUI(ev) {
    if (!lootChestEv || !lootTokenValue) return;
    if (selectedDungeon && selectedTier && ev) {
      renderRuneOverview(getLootForDungeon(selectedDungeon), Calc.rewardRates(selectedDungeon, selectedTier), ev.runePrice);
    }
    if (!ev || typeof ev.chestEv !== "number") {
      lootChestEv.textContent = "-";
      lootTokenValue.textContent = "-";
      if (lootRefinedChestEv) lootRefinedChestEv.textContent = "-";
      return;
    }

    const missing = i18nT("ui.missingQuote","Missing");
    lootChestEv.textContent = !ev.chestEv && ev.missingItems?.length ? missing : fmtCoins(ev.chestEv);
    const best = ev.bestConversion?.item ? ` (best: ${ev.bestConversion.item})` : "";
    lootTokenValue.textContent = ev.tokenValue > 0 ? fmtCoins(ev.tokenValue) + best : missing;
    if (lootRefinedChestEv) {
      lootRefinedChestEv.textContent = ev.refinedValuedVia === "unpriced" ? missing : fmtCoins(ev.refinedChestEv);
    }
  }

  function scheduleOverrideEvRecompute() {
    window.clearTimeout(overrideEvTimer);
    overrideEvTimer = window.setTimeout(() => { void recomputeOverrideEv(); }, 180);
  }

  async function recomputeOverrideEv() {
    const usingApi = !!getEffectiveApiSource(pricingModel);
    if (!usingApi || !selectedDungeon) return;

    const record = getSavedRecordByModel(selectedDungeon, pricingModel);

    const marketSlim = record?.marketSlim || null;
    if (!marketSlim || !window.DungeonChestEV?.computeDungeonChestEV) return;

    const overrides = getEffectiveLootOverrides(marketSlim);
    if (!overrides) return;

    const token = ++overrideEvToken;
    try {
      const ev = await window.DungeonChestEV.computeDungeonChestEV({
        dungeonKey: selectedDungeon,
        marketData: marketSlim,
        side: "bid",
        priceOverrides: overrides,
      });
      if (token !== overrideEvToken) return;
      applyEvToUI(ev);
    } catch (e) {
      console.warn("Override EV recompute failed:", e);
    }
  }

  async function renderLootOverrideList(opts = {}) {
    const { keepScroll = false, ensureCache = false } = opts;

    if (!lootOverrideSection || !lootOverrideList) return;
    syncLootOverrideStateFromStorage();

    // Section is advanced-only via CSS; here we handle runtime enablement + content.
    lootOverrideSection.classList.toggle("isOn", lootOverrideEnabled);

    const usingApi = !!getEffectiveApiSource(pricingModel);
    if (!lootOverrideEnabled || !usingApi || !selectedDungeon) {
      lootOverrideList.innerHTML = "";
      lootOverrideItemsCache = [];
      if (lootOverrideHint) {
        lootOverrideHint.textContent = !usingApi
          ? i18nT("ui.selectApiForDefaults", "Select an API in the footer to view market defaults.")
          : i18nT("ui.enableManualLootEdit", "Enable Manual loot prices to edit item values.");
      }
      return;
    }

    const prevScroll = keepScroll ? lootOverrideList.scrollTop : 0;

    const marketSlim = getMarketSlimForSelected();
    if (!marketSlim && lootOverrideHint) {
      lootOverrideHint.textContent = i18nT("ui.refreshPricingDefaults", "Refresh pricing to load market defaults for these items.");
    } else if (lootOverrideHint) {
      lootOverrideHint.textContent = i18nT("ui.pricesShownMarket", "Prices shown are current market values (placeholder). Enter a value to override. Leave blank to use the market.");
    }

    // Load items list (cached per dungeon)
    let items = lootOverrideItemsCache;
    if (ensureCache || !items.length || items._dungeonKey !== selectedDungeon) {
      if (window.DungeonChestEV?.getDungeonChestItems) {
        try {
          items = await window.DungeonChestEV.getDungeonChestItems(selectedDungeon, marketSlim, "bid");
        } catch (e) {
          console.warn("Failed to load dungeon items:", e);
          items = [];
        }
      } else {
        items = [];
      }
      items._dungeonKey = selectedDungeon;
      lootOverrideItemsCache = items;
    }

    const q = String(lootOverrideFilter?.value || "").trim().toLowerCase();
    const filtered = q
      ? items.filter((x) => String(x.name || "").toLowerCase().includes(q))
      : items;

    // Build rows
    let normalizedAskLocks = false;
    lootOverrideList.innerHTML = "";
    for (const item of filtered) {
      const hrid = item.hrid;
      const row = document.createElement("div");
      row.className = "lootOverrideRow";

      const icon = document.createElement("div");
      icon.className = "lootOverrideIcon";
      if (item.iconPath) {
        const img = document.createElement("img");
        img.src = item.iconPath;
        img.alt = "";
        img.loading = "lazy";
        img.onerror = () => { img.style.display = "none"; };
        icon.appendChild(img);
      }
      row.appendChild(icon);

      const name = document.createElement("div");
      name.className = "lootOverrideName";
      name.textContent = item.name || "-";
      row.appendChild(name);

      const input = document.createElement("input");
      input.type = "text";
      input.inputMode = "decimal";
      input.placeholder = "-";

      const overrideVal = (typeof hrid === "string") ? lootPriceOverrides[hrid] : undefined;
      const currentMode = getLootOverrideMode(overrideVal);
      const isCustom = currentMode === "Custom";
      const isAskLocked = currentMode === "Ask";
      const storedAskPrice = (overrideVal && typeof overrideVal === "object" && currentMode === "Ask")
        ? readOptionalPositivePrice(overrideVal.price)
        : null;
      const askPrice = readOptionalPositivePrice(item?.askPrice) ?? storedAskPrice;
      if (isAskLocked && storedAskPrice == null && askPrice != null && typeof hrid === "string") {
        lootPriceOverrides[hrid] = { mode: "Ask", price: Math.round(askPrice) };
        normalizedAskLocks = true;
      }
      const askDisplay = askPrice != null ? askPrice : null;
      if (isAskLocked) {
        row.classList.add("isAskLocked");
        input.value = Number.isFinite(askDisplay) ? fmtCoins(askDisplay) : "";
        input.placeholder = Number.isFinite(askDisplay) ? fmtCoins(askDisplay) : i18nT("ui.ask", "Ask");
        input.disabled = true;
      } else if (isCustom) {
        row.classList.add("isCustom");
        const v = (typeof overrideVal === "number") ? overrideVal : (overrideVal.price || 0);
        input.value = Number.isFinite(v) ? String(v) : '';
        input.disabled = false;
      } else {
        row.classList.add("isDefault");
        input.value = "";
        const def = readOptionalNonNegativePrice(item?.defaultPrice)
          ?? ((typeof hrid === "string") ? getDefaultUnitPrice(hrid) : null);
        input.placeholder = Number.isFinite(def) ? fmtCoins(def) : i18nT("ui.missingQuote","Missing");
      }

      const inputWrap = document.createElement("div");
      inputWrap.className = "lootOverrideInputWrap";

      const askBtn = document.createElement("button");
      askBtn.type = "button";
      askBtn.className = "lootOverrideAskBtn tipHost";
      askBtn.dataset.tip = i18nT("ui.lockAskPriceTip", "Lock to\nAsk price");
      askBtn.disabled = !isAskLocked && askPrice == null;
      if (askBtn.disabled) askBtn.dataset.tip = i18nT("ui.missingQuote", "Missing");
      askBtn.title = "";
      askBtn.setAttribute("aria-label", i18nT("ui.lockAskPrice", "Lock to Ask price"));
      askBtn.setAttribute("aria-pressed", isAskLocked ? "true" : "false");
      const askGlyph = document.createElement("span");
      askGlyph.className = "lootOverrideAskGlyph";
      askGlyph.setAttribute("aria-hidden", "true");
      askBtn.appendChild(askGlyph);
      inputWrap.appendChild(askBtn);
      inputWrap.appendChild(input);

      const previewOverrideInput = () => {
        const raw = input.value;
        if (!raw.trim()) {
          row.classList.remove("isInvalid");
          row.classList.remove("isCustom");
          row.classList.add("isDefault");
          return;
        }

        const n = parseCompactNumber(raw);
        if (n == null) {
          row.classList.add("isInvalid");
          return;
        }

        row.classList.remove("isInvalid");
        row.classList.remove("isDefault");
        row.classList.add("isCustom");
      };

      const commitOverrideInput = () => {
        const raw = input.value;
        if (!raw.trim()) {
          if (typeof hrid === "string") delete lootPriceOverrides[hrid];
          row.classList.remove("isInvalid");
          row.classList.remove("isCustom");
          row.classList.add("isDefault");
          saveLootPriceOverrides(lootPriceOverrides);
          scheduleOverrideEvRecompute();
          return;
        }

        const n = parseCompactNumber(raw);
        if (n == null) {
          row.classList.add("isInvalid");
          return;
        }

        row.classList.remove("isInvalid");
        row.classList.remove("isDefault");
        row.classList.add("isCustom");

        if (typeof hrid === "string") {
          const ov = lootPriceOverrides[hrid];
          if (ov && typeof ov === 'object') lootPriceOverrides[hrid] = { mode: 'Custom', price: Math.round(n) };
          else lootPriceOverrides[hrid] = Math.round(n);
        }
        input.value = String(Math.round(n));
        saveLootPriceOverrides(lootPriceOverrides);
        scheduleOverrideEvRecompute();
      };

      input.addEventListener("input", previewOverrideInput);
      input.addEventListener("change", commitOverrideInput);
      input.addEventListener("blur", commitOverrideInput);

      askBtn.addEventListener("click", (e) => {
        e.preventDefault();
        if (typeof hrid !== "string") return;
        if (getLootOverrideMode(lootPriceOverrides[hrid]) === "Ask") delete lootPriceOverrides[hrid];
        else lootPriceOverrides[hrid] = Number.isFinite(askPrice) && askPrice >= 0
          ? { mode: "Ask", price: Math.round(askPrice) }
          : { mode: "Ask" };
        saveLootPriceOverrides(lootPriceOverrides);
        renderLootOverrideList({ keepScroll: true });
        scheduleOverrideEvRecompute();
      });

      input.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        commitOverrideInput();
      });

      // Reset-to-API button
      const resetBtn = document.createElement("button");
      resetBtn.className = "lootOverrideResetOne tipHost";
      resetBtn.dataset.tip = i18nT("ui.reset", "Reset");
      resetBtn.title = "";
      resetBtn.setAttribute("aria-label", i18nT("ui.reset", "Reset"));
      resetBtn.textContent = "R";
      resetBtn.addEventListener("click", (e) => {
        e.preventDefault();
        if (typeof hrid === "string") {
          delete lootPriceOverrides[hrid];
          saveLootPriceOverrides(lootPriceOverrides);
          renderLootOverrideList({ keepScroll: true });
          scheduleOverrideEvRecompute();
        }
      });
      row.appendChild(inputWrap);
      row.appendChild(resetBtn);
      lootOverrideList.appendChild(row);
    }

    if (normalizedAskLocks) {
      saveLootPriceOverrides(lootPriceOverrides);
    }
    if (keepScroll) lootOverrideList.scrollTop = prevScroll;
  }


  function updateChestEvUI() {
    if (!lootChestEv || !lootTokenValue) return;

    const usingApi = !!getEffectiveApiSource(pricingModel);
    if (!usingApi || !selectedDungeon) {
      applyEvToUI(null);
      return;
    }

    const record = getSavedRecordByModel(selectedDungeon, pricingModel);

    // Always show the latest base EV we computed on refresh (fast path)
    if (record?.ev) applyEvToUI(record.ev);
    else applyEvToUI(null);

    // Recompute from the current slim snapshot so back-slot policy and manual overrides stay in sync.
    if (record?.marketSlim) scheduleOverrideEvRecompute();
  }


  function pricingModelLabel(model = pricingModel) {
    const shared = getPricingStateShared();
    if (shared && typeof shared.pricingModelLabel === "function") {
      return shared.pricingModelLabel(model, { activeApiSource });
    }
    if (model === "api") {
      return activeApiSource === "other"
        ? i18nT("ui.mooket", "Mooket")
        : i18nT("ui.official", "Official");
    }
    if (model === "official") return i18nT("ui.official", "Official");
    if (model === "keyplanner") {
      return activeApiSource === "other"
        ? i18nT("ui.keysPlannerPlusMooket", "Keys Planner + Mooket")
        : i18nT("ui.keysPlannerPlusOfficial", "Keys Planner + Official");
    }
    if (model === "manual") {
      return activeApiSource === "other"
        ? i18nT("ui.manualPlusMooket", "Manual + Mooket")
        : i18nT("ui.manualPlusOfficial", "Manual + Official");
    }
    return i18nT("ui.mooket", "Mooket");
  }

  function selectedDungeonLabel(dungeonKey = selectedDungeon) {
    return dungeonKey ? niceDungeonName(dungeonKey) : "-";
  }

  function updateStatusStack() {
    statusDungeon.textContent = selectedDungeonLabel(selectedDungeon);
    statusTier.textContent = selectedTier || "-";
    const usingKeyPlanner = isKeyPlannerModel(pricingModel);
    statusPricing.textContent = usingKeyPlanner
      ? i18nT("ui.keyPlannerShort", "Key Planner")
      : pricingModelLabel(pricingModel);
    if (statusPricingApiTip) {
      if (usingKeyPlanner) {
        const pricingApiTip = i18nF("ui.pricingApiTypeTip", "API: {source}", {
          source: apiSourceLabel(activeApiSource),
        });
        statusPricingApiTip.hidden = false;
        statusPricingApiTip.dataset.tip = pricingApiTip;
        statusPricingApiTip.setAttribute("aria-label", pricingApiTip);
      } else {
        statusPricingApiTip.hidden = true;
        statusPricingApiTip.dataset.tip = "";
        statusPricingApiTip.setAttribute("aria-label", i18nT("ui.pricingApiDetailsAria", "Pricing API details"));
      }
    }

    const texts = playerStatusTexts(getPlayerParsed());
    statusClear.textContent = texts.statusClear;
    statusBuff.textContent = texts.statusBuff;

  }

  function updateSelectionSummary() {
    const d = selectedDungeonLabel(selectedDungeon);
    const t = selectedTier || "-";
    const p = pricingModelLabel(pricingModel);
    selectionSummary.textContent = i18nF("ui.selectionSummary", "Dungeon: {dungeon} - Tier: {tier} - Pricing: {pricing}", {
      dungeon: d,
      tier: t,
      pricing: p,
    });
  }

  function updatePersonalLootBanner(summary = null) {
    if (!personalLootBanner) return;
    const shared = getPersonalLootImportShared();
    const nextSummary = summary || shared?.getStatusSummary?.() || null;
    if (!nextSummary?.active) {
      personalLootBanner.textContent = "";
      personalLootBanner.classList.add("hidden");
      return;
    }

    const playerLabel = String(nextSummary.playerName || nextSummary.playerId || i18nT("ui.personalLootSelectedPlayer", "selected player")).trim();
    personalLootBanner.textContent = i18nF(
      "ui.personalLootBannerActive",
      "Warning: personal chest loot is active for {player}. Chest EV uses your observed averages where imported coverage exists. Imported chest records: {chests}. Tracked opens: {opens}.",
      {
        player: playerLabel || i18nT("ui.personalLootSelectedPlayer", "selected player"),
        chests: formatCount(nextSummary.chestCount),
        opens: formatCount(nextSummary.totalTrackedOpens),
      }
    );
    personalLootBanner.classList.remove("hidden");
  }

  function updateQuickStartHint() {
    if (!quickStartHint) return;
    if (selectedDungeon) {
      quickStartHint.hidden = true;
      return;
    }

    const keysOn = !!(keysToggle && keysToggle.checked);
    const zoneOn = !!(zoneCompareToggle && zoneCompareToggle.checked);
    if (keysOn || zoneOn) {
      quickStartHint.hidden = true;
      return;
    }

    const tokenOn = !!(tokenShopToggle && tokenShopToggle.checked);
    const advOn = !!advancedMode || !!(advModeToggle && advModeToggle.checked);
    if (tokenOn) {
      quickStartHint.textContent = i18nT("ui.quickStartHintTokenShop", "Pick a dungeon for Token Shop");
    } else if (advOn) {
      quickStartHint.textContent = i18nT("ui.quickStartHintAdvanced", "Pick a dungeon for Advanced");
    } else {
      quickStartHint.textContent = i18nT("ui.quickStartHintDefault", "Pick a dungeon for quick start");
    }

    quickStartHint.hidden = false;
  }

  function updateAllSummaries() {
    updatePricingHeaderLine();
    updateRunHeaderLine();
    updateCombatDropScrollUiState();
    updateStatusStack();
    updateSelectionSummary();
    updateQuickStartHint();
    updateLootOverview();
  }

  function clearLanguageSensitiveCachesForVisibleDungeon() {
    lootOverrideItemsCache = [];
    if (!selectedDungeon) return;

    const clearEvCache = (store, storageKey) => {
      if (!store || typeof store !== "object") return store;
      const record = store[selectedDungeon];
      if (!record || typeof record !== "object") return store;
      const nextRecord = { ...record };
      delete nextRecord.ev;
      delete nextRecord.evBid;
      delete nextRecord.evAsk;
      const nextStore = { ...store, [selectedDungeon]: nextRecord };
      savePerDungeonPrices(storageKey, nextStore);
      return nextStore;
    };

    officialSaved = clearEvCache(officialSaved, KEY_OFFICIAL_PRICES);
    otherSaved = clearEvCache(otherSaved, KEY_OTHER_PRICES);
  }

  function clearEvFieldsFromStore(store) {
    if (!store || typeof store !== "object") return {};
    const next = {};
    Object.entries(store).forEach(([dungeonKey, record]) => {
      if (!record || typeof record !== "object") {
        next[dungeonKey] = record;
        return;
      }
      const nextRecord = { ...record };
      delete nextRecord.ev;
      delete nextRecord.evBid;
      delete nextRecord.evAsk;
      next[dungeonKey] = nextRecord;
    });
    return next;
  }

  function invalidateAllSavedEvCaches() {
    officialSaved = clearEvFieldsFromStore(officialSaved);
    otherSaved = clearEvFieldsFromStore(otherSaved);
    savePerDungeonPrices(KEY_OFFICIAL_PRICES, officialSaved);
    savePerDungeonPrices(KEY_OTHER_PRICES, otherSaved);
  }

  function refreshVisibleUiForLanguage() {
    clearLanguageSensitiveCachesForVisibleDungeon();
    updateAllSummaries();
    updateChestEvUI();
    void rerenderVisibleResults();
    void renderLootOverrideList({ keepScroll: true, ensureCache: true });
    window.requestAnimationFrame(() => updateMarkerPosition());
  }

  // ===== Simulate increments counter =====
  async function ensureActiveApiSavedForSimple(dungeonKey) {
    const source = sanitizeApiSource(activeApiSource);
    const savedMap = getSavedByApiSource(source);
    const per = getSavedRecordFromMap(savedMap, dungeonKey);
    const hasCore = per?.marketSlim && per.gameVersion === window.InitCharacterData.gameVersion;

    if (!hasCore) {
      try {
        await refreshApiSourceForDungeon(dungeonKey, source, { silent: true, reason: "quick" });
      } catch (e) {
        console.warn("Quick mode API refresh failed:", e);
      }
    }
    return getSavedRecordFromMap(getSavedByApiSource(source), dungeonKey);
  }

  function getSavedRecordFromMap(savedMap, dungeonKey) {
    const shared = getPricingStateShared();
    if (shared && typeof shared.getSavedRecordFromMap === "function") {
      return shared.getSavedRecordFromMap(savedMap, dungeonKey);
    }
    return (savedMap && typeof savedMap === "object") ? savedMap[dungeonKey] : null;
  }

  function pickFiniteOrFallback(obj, primaryKey, fallbackKey) {
    const shared = getPricingStateShared();
    if (shared && typeof shared.pickFiniteOrFallback === "function") {
      return shared.pickFiniteOrFallback(obj, primaryKey, fallbackKey);
    }
    if (obj && Number.isFinite(obj[primaryKey])) return obj[primaryKey];
    if (obj && Number.isFinite(obj[fallbackKey])) return obj[fallbackKey];
    return null;
  }

  function getSavedKeyPricesAB(savedMap, dungeonKey) {
    const shared = getPricingStateShared();
    if (shared && typeof shared.getSavedKeyPricesAB === "function") {
      return shared.getSavedKeyPricesAB(savedMap, dungeonKey);
    }
    const per = getSavedRecordFromMap(savedMap, dungeonKey);
    const entryAsk = pickFiniteOrFallback(per, "entryAsk", "entry");
    const entryBid = pickFiniteOrFallback(per, "entryBid", "entry");
    const chestAsk = pickFiniteOrFallback(per, "chestKeyAsk", "chestKey");
    const chestBid = pickFiniteOrFallback(per, "chestKeyBid", "chestKey");

    return { entryAsk, entryBid, chestKeyAsk: chestAsk, chestKeyBid: chestBid };
  }

  function getOfficialKeyPricesAB(dungeonKey) {
    return getSavedKeyPricesAB(officialSaved, dungeonKey);
  }

  function getOtherKeyPricesAB(dungeonKey) {
    return getSavedKeyPricesAB(otherSaved, dungeonKey);
  }

  function getApiSourceKeyPricesAB(dungeonKey, apiSource = activeApiSource) {
    return getSavedKeyPricesAB(getSavedByApiSource(apiSource), dungeonKey);
  }

  function getManualKeyPricesAB(dungeonKey) {
    const shared = getPricingStateShared();
    if (shared && typeof shared.getPricesABForModel === "function") {
      return shared.getPricesABForModel({
        dungeonKey,
        model: "manual",
        activeApiSource,
        officialSaved,
        otherSaved,
        manualSaved,
      });
    }
    const base = getApiSourceKeyPricesAB(dungeonKey, activeApiSource);
    const entry = (manualSaved && Number.isFinite(manualSaved.entry)) ? manualSaved.entry : null;
    const chest = (manualSaved && Number.isFinite(manualSaved.chest)) ? manualSaved.chest : null;
    return {
      entryAsk: Number.isFinite(entry) ? entry : base.entryAsk,
      entryBid: Number.isFinite(entry) ? entry : base.entryBid,
      chestKeyAsk: Number.isFinite(chest) ? chest : base.chestKeyAsk,
      chestKeyBid: Number.isFinite(chest) ? chest : base.chestKeyBid,
    };
  }

  function getKeyPlannerPricesAB(dungeonKey) {
    const keyImportPrices = getCachedKeyPlannerImport(dungeonKey, { apiSource: activeApiSource });
    const shared = getPricingStateShared();
    if (shared && typeof shared.getPricesABForModel === "function") {
      return shared.getPricesABForModel({
        dungeonKey,
        model: "keyplanner",
        activeApiSource,
        keyImportPrices,
      });
    }
    return {
      entryAsk: Number.isFinite(keyImportPrices?.entryAsk) ? keyImportPrices.entryAsk : -1,
      entryBid: Number.isFinite(keyImportPrices?.entryBid) ? keyImportPrices.entryBid : -1,
      chestKeyAsk: Number.isFinite(keyImportPrices?.chestKeyAsk) ? keyImportPrices.chestKeyAsk : -1,
      chestKeyBid: Number.isFinite(keyImportPrices?.chestKeyBid) ? keyImportPrices.chestKeyBid : -1,
    };
  }

  function getPricesABForModel(dungeonKey, model) {
    if (model === "keyplanner") return getKeyPlannerPricesAB(dungeonKey);
    const shared = getPricingStateShared();
    if (shared && typeof shared.getPricesABForModel === "function") {
      return shared.getPricesABForModel({
        dungeonKey,
        model,
        activeApiSource,
        officialSaved,
        otherSaved,
        manualSaved,
      });
    }
    if (model === "manual") return getManualKeyPricesAB(dungeonKey);
    if (model === "other") return getOtherKeyPricesAB(dungeonKey);
    return getOfficialKeyPricesAB(dungeonKey);
  }

  async function getApiSourceEvCached(dungeonKey, side, apiSource = activeApiSource) {
    const source = sanitizeApiSource(apiSource);
    const perMap = getSavedByApiSource(source);
    const per = getSavedRecordFromMap(perMap, dungeonKey);
    const key = (side === "ask") ? "evAsk" : "evBid";
    const existing = per ? per[key] : null;
    if (Number.isFinite(existing?.chestCoins) && (Number.isFinite(existing.chestEv) || Number.isFinite(existing.refinedChestEv))) return existing;

    const marketData = per?.marketSlim || null;
    if (!marketData || !window.DungeonChestEV?.computeDungeonChestEV) return null;

    try {
      const ev = await window.DungeonChestEV.computeDungeonChestEV({ dungeonKey, marketData, side });
      if (!ev) return null;

      if (source === "other") {
        otherSaved = (otherSaved && typeof otherSaved === "object") ? otherSaved : {};
        otherSaved[dungeonKey] = { ...(otherSaved[dungeonKey] || {}), [key]: ev };
        savePerDungeonPrices(KEY_OTHER_PRICES, otherSaved);
      } else {
        officialSaved = (officialSaved && typeof officialSaved === "object") ? officialSaved : {};
        officialSaved[dungeonKey] = { ...(officialSaved[dungeonKey] || {}), [key]: ev };
        savePerDungeonPrices(KEY_OFFICIAL_PRICES, officialSaved);
      }
      return ev;
    } catch (e) {
      console.warn("EV compute failed (quick):", e);
      return null;
    }
  }

  function readResultLootAndRuns(dungeonKey) {
    const loot = getLootForDungeon(dungeonKey);
    const entryKeys = Number(loot.entry || 0);
    const chestKeys = Number(loot.chestKey || 0);
    const chestCount = Number(loot.chest || 0);
    const refinedCount = Number(loot.refined || 0);
    const player = getPlayerParsed();
    const runs = player.ctOk ? Calc.computeRunsPerDay(player.ctNum) : 0;
    return { entryKeys, chestKeys, chestCount, refinedCount, runs };
  }

  function applyResultHeaderStats(opts) {
    const {
      dungeonKey,
      dungeonIconEl,
      entryKeyIconEl,
      chestKeyIconEl,
      entryKeysEl,
      chestKeysEl,
      runsEl,
    } = opts || {};

    setResultIcons(dungeonKey, dungeonIconEl, entryKeyIconEl, chestKeyIconEl);
    const stats = readResultLootAndRuns(dungeonKey);
    if (entryKeysEl) entryKeysEl.textContent = stats.entryKeys.toLocaleString();
    if (chestKeysEl) chestKeysEl.textContent = stats.chestKeys.toLocaleString();
    if (runsEl) runsEl.textContent = String(stats.runs);
    return stats;
  }

  function isRangeEnabled(opts = {}) {
    const includeAdvancedToggle = !!opts.includeAdvancedToggle;
    return (
      (storageGetItem(KEY_RANGE_ENABLED) === "1") ||
      (includeAdvancedToggle && !!advToggleRange && advToggleRange.checked) ||
      (document.getElementById("toggleRange")?.checked)
    );
  }

  function resultsSubText(rangeOn, label = "") {
    if (label) {
      return rangeOn
        ? `${label}: ${i18nT("ui.rangeSubInline", "low uses loot @ bid + keys @ ask; high uses loot @ ask + keys @ bid.")}`
        : `${label}: ${i18nT("ui.standardSubInline", "standard uses loot @ bid - 4% tax; keys @ bid.")}`;
    }
    return rangeOn
      ? i18nT("ui.rangeSub", "Range: low uses loot @ bid + keys @ ask; high uses loot @ ask + keys @ bid.")
      : i18nT("ui.standardSub", "Standard: instant sell @ bid - 4% tax; keys @ bid.");
  }

  function applyResultsSubText(subEl, rangeOn, label = "") {
    if (subEl) subEl.textContent = resultsSubText(rangeOn, label);
  }

  function buildProfitMathTip({ rangeOn, profitLow, profitHigh, bidBidProfit, foodPerDay, label = "" }) {
    const fmtC = (n) => formatCoinsCompact(Number.isFinite(n) ? n : 0);

    if (rangeOn && Number.isFinite(profitLow) && Number.isFinite(profitHigh)) {
      const grossLow = profitLow + foodPerDay;
      const grossHigh = profitHigh + foodPerDay;
      const title = label
        ? i18nF("ui.rangeMathTitle", "{label} range math (after tax)", { label })
        : i18nT("ui.rangeMathTitleNoLabel", "Range math (after tax)");
      return `${title}
${i18nT("ui.lowDay", "Low/day")}: ${fmtC(grossLow)} - ${fmtC(foodPerDay)} = ${fmtC(profitLow)}
${i18nT("ui.highDay", "High/day")}: ${fmtC(grossHigh)} - ${fmtC(foodPerDay)} = ${fmtC(profitHigh)}
${i18nT("ui.lowHour", "Low/hour")}: ${fmtC(profitLow / 24)}
${i18nT("ui.highHour", "High/hour")}: ${fmtC(profitHigh / 24)}`;
    }

    if (!rangeOn && Number.isFinite(bidBidProfit)) {
      const gross = bidBidProfit + foodPerDay;
      const title = label
        ? i18nF("ui.standardMathTitle", "{label} standard math (after tax)", { label })
        : i18nT("ui.standardMathTitleNoLabel", "Standard math (after tax)");
      return `${title}
${i18nT("ui.netDay", "Net/day")}: ${fmtC(gross)} - ${fmtC(foodPerDay)} = ${fmtC(bidBidProfit)}
${i18nT("ui.netHour", "Net/hour")}: ${fmtC(bidBidProfit / 24)}`;
    }

    return "";
  }

  function setProfitTip(boxEl, tip) {
    if (boxEl) boxEl.dataset.tip = tip;
  }

  function updateProfitTipSafe(boxEl, tipArgs) {
    try {
      setProfitTip(boxEl, buildProfitMathTip(tipArgs));
    } catch (_) {
      setProfitTip(boxEl, "");
    }
  }

  function applyProfitValueState(opts = {}) {
    const mark = opts.partial ? "*" : "";
    const {
      rangeOn,
      profitLow,
      profitHigh,
      bidBidProfit,
      profitDayEl,
      profitHourEl,
      profitBoxEl,
    } = opts;

    if (rangeOn) {
      if (!Number.isFinite(profitLow) || !Number.isFinite(profitHigh)) {
        if (profitDayEl) profitDayEl.textContent = i18nT("ui.profitDash", "Profit: -");
        if (profitHourEl) profitHourEl.textContent = "-";
        setProfitTintFromLow(NaN, profitBoxEl);
      } else {
        if (profitDayEl) {
          profitDayEl.textContent = i18nF("ui.rangePerDay", "{low} - {high} / day", {
            low: formatCoinsCompact(profitLow),
            high: formatCoinsCompact(profitHigh) + mark,
          });
        }
        if (profitHourEl) {
          profitHourEl.textContent = i18nF("ui.rangePerHour", "{low} - {high} / hour", {
            low: formatCoinsCompact(profitLow / 24),
            high: formatCoinsCompact(profitHigh / 24) + mark,
          });
        }
        setProfitTintFromLow(profitLow, profitBoxEl);
      }
      return;
    }

    if (!Number.isFinite(bidBidProfit)) {
      if (profitDayEl) profitDayEl.textContent = i18nT("ui.profitDash", "Profit: -");
      if (profitHourEl) profitHourEl.textContent = "-";
      setProfitTintFromLow(NaN, profitBoxEl);
      return;
    }

    if (profitDayEl) {
      profitDayEl.textContent = i18nF("ui.valuePerDay", "{value} / day", {
        value: formatCoinsCompact(bidBidProfit) + mark,
      });
    }
    if (profitHourEl) {
      profitHourEl.textContent = i18nF("ui.valuePerHour", "{value} / hour", {
        value: formatCoinsCompact(bidBidProfit / 24) + mark,
      });
    }
    setProfitTintFromLow(bidBidProfit, profitBoxEl);
  }

  function applyProfitTipAndValueState(opts = {}) {
    const {
      rangeOn,
      profitLow,
      profitHigh,
      bidBidProfit,
      foodPerDay,
      label = "",
      profitBoxEl,
      profitDayEl,
      profitHourEl,
    } = opts;

    updateProfitTipSafe(profitBoxEl, {
      rangeOn,
      profitLow,
      profitHigh,
      bidBidProfit,
      foodPerDay,
      label,
    });

    applyProfitValueState({
      partial: opts.partial,
      rangeOn,
      profitLow,
      profitHigh,
      bidBidProfit,
      profitDayEl,
      profitHourEl,
      profitBoxEl,
    });
  }

  async function ensureAdvancedMarketSnapshot(opts = {}) {
    const {
      dungeonKey,
      evSource,
      savedMap,
    } = opts;

    const hasSlim = savedMap?.[dungeonKey]?.gameVersion === window.InitCharacterData.gameVersion;
    if (hasSlim) return;

    try {
      await refreshApiSourceForDungeon(dungeonKey, evSource, { silent: true, reason: "profit" });
    } catch (e) {
      console.warn("Price refresh failed (advanced results):", e);
    }
  }

  async function computeAdvancedEvValues(opts = {}) {
    const {
      dungeonKey,
      marketSlim,
      record,
    } = opts;

    let evBid = null;
    let evAsk = null;

    if (window.DungeonChestEV?.computeDungeonChestEV) {
      const overrides = getEffectiveLootOverrides(marketSlim);
      try {
        if (!overrides && Number.isFinite(record?.evBid?.chestCoins)) evBid = record.evBid;
        else evBid = await window.DungeonChestEV.computeDungeonChestEV({
          dungeonKey,
          marketData: marketSlim || {},
          side: "bid",
          priceOverrides: overrides
        });

        evAsk = await window.DungeonChestEV.computeDungeonChestEV({
          dungeonKey,
          marketData: marketSlim || {},
          side: "ask",
          priceOverrides: overrides
        });
      } catch (e) {
        console.warn("Failed to compute EV (advanced results):", e);
      }
    }

    return { evBid, evAsk };
  }

  function showRewards(card, evBid, notes) {
    const loot = getLootForDungeon(selectedDungeon);
    const qty = loot.runeCount || 0;
    const label = i18nT("ui.rune","Purity Rune");
    renderRuneOverview(loot, Calc.rewardRates(selectedDungeon, selectedTier), evBid?.runePrice);
    let summary = card.querySelector(".runeSummary");
    if (!summary) {
      summary = document.createElement("div");
      summary.className = "runeSummary";
      card.append(summary);
    }
    summary.hidden = false;
    const parts = [label, runeDaily(qty), runePriceText(evBid?.runePrice)];
    if (Number.isFinite(evBid?.runePrice)) {
      parts.push(i18nF("ui.runeNet","Net/day: {value}", {
        value: fmtCoins(qty * evBid.runePrice * (1 - Calc.getDefaultTaxRate()))
      }));
    }
    summary.textContent = qty ? parts.join(" · ") : "";
    if (notes.length) {
      const warning = document.createElement("div");
      warning.className = "partialWarning";
      warning.textContent = notes.join("\n");
      summary.append(warning);
    }
    summary.hidden = !summary.textContent;
  }

  function renderProfitEstimate({ card, profitBoxEl, profitDayEl, profitHourEl, rawPrices,
    evBid, evAsk, rangeOn, label, chestCount, refinedCount, foodPerDay }) {
    const pricing = getPricingStateShared();
    const keys = pricing.estimateKeyPrices(selectedDungeon, rawPrices, rangeOn);
    const available = Number.isFinite(evBid?.chestEv) && (!rangeOn || Number.isFinite(evAsk?.chestEv));
    const notes = pricing.profitNotes(keys, evBid, rangeOn ? evAsk : null, {
      refined: refinedCount > 0,
      rune: getLootForDungeon(selectedDungeon).runeCount > 0,
    });
    const values = available ? computeProfitFromEvAndPrices({
      chestCount, refinedCount, evBid, evAsk, prices: keys.prices, foodPerDay,
    }) : {};
    applyProfitTipAndValueState({
      partial: notes.length > 0,
      ...values, rangeOn, label, foodPerDay, profitBoxEl, profitDayEl, profitHourEl,
    });
    if (!available) {
      notes.unshift(i18nT("ui.missingMarketSnapshot", "Missing market snapshot."));
    } else if (notes.length) {
      notes.unshift("* " + i18nT("ui.partialProfit", "Partial estimate"));
    }
    showRewards(card, evBid, notes);
    card.hidden = false;
  }

  async function renderSimpleResults() {
    if (!selectedDungeon) return;
    if (!simpleResultsCard) return;

    const {
      chestCount,
      refinedCount,
    } = applyResultHeaderStats({
      dungeonKey: selectedDungeon,
      dungeonIconEl: simpleDungeonIcon,
      entryKeyIconEl: simpleEntryKeyIcon,
      chestKeyIconEl: simpleChestKeyIcon,
      entryKeysEl: simpleEntryKeys,
      chestKeysEl: simpleChestKeys,
      runsEl: simpleRunsPerDay,
    });
    updateQuickKeySavingsTooltips(selectedDungeon);

    if (simpleResultsSub) {
      simpleResultsSub.textContent = i18nT("ui.standardSub", "Standard: instant sell @ bid - 4% tax; keys @ bid.");
    }

    const zone = selectedDungeon;
    const source = activeApiSource;
    const tier = selectedTier;
    await ensureActiveApiSavedForSimple(zone);
    const evBid = await getApiSourceEvCached(zone, "bid", source);
    const evAsk = await getApiSourceEvCached(zone, "ask", source);
    const quotes = getApiSourceKeyPricesAB(zone, source);
    const rawPrices = evBid ? await getPricingStateShared().withCraftCosts(zone, quotes, source) : quotes;
    if (selectedDungeon !== zone || source !== activeApiSource || tier !== selectedTier) return;
    const rangeOn = isRangeEnabled();
    applyResultsSubText(simpleResultsSub, rangeOn);
    renderProfitEstimate({
      card: simpleResultsCard,
      rawPrices,
      chestCount, refinedCount, evBid, evAsk, rangeOn, foodPerDay: getFoodPerDayValue(),
      profitBoxEl: simpleProfitBox,
      profitDayEl: simpleProfitDay,
      profitHourEl: simpleProfitHour,
    });
  }

async function renderAdvancedResults() {
  if (!selectedDungeon) return;
  if (!advResultsCard) return;

  const {
    chestCount,
    refinedCount,
  } = applyResultHeaderStats({
    dungeonKey: selectedDungeon,
    dungeonIconEl: advDungeonIcon,
    entryKeyIconEl: advEntryKeyIcon,
    chestKeyIconEl: advChestKeyIcon,
    entryKeysEl: advEntryKeys,
    chestKeysEl: advChestKeys,
    runsEl: advRunsPerDay,
  });
  updateQuickKeySavingsTooltips(selectedDungeon);

  const model = pricingModel || "api";
  const label = pricingModelLabel(model);
  const rangeOn = isRangeEnabled({ includeAdvancedToggle: true });
  applyResultsSubText(advResultsSub, rangeOn, label);

  const foodPerDay = getFoodPerDayValue();

  // EV source:
  // - Official: official market
  // - Mooket: mooket market
  // - Manual / Keys planner: current footer-selected market for EV, overridden key prices
  const evSource = getEffectiveApiSource(model);
  const zone = selectedDungeon;
  const tier = selectedTier;
  const saved = (evSource === "other") ? otherSaved : officialSaved;

  // Ensure we have market snapshot if possible
  await ensureAdvancedMarketSnapshot({
    dungeonKey: selectedDungeon,
    evSource,
    savedMap: saved,
  });

  const record = getSavedRecordFromMap(getSavedByApiSource(evSource), selectedDungeon);
  const marketSlim = record?.marketSlim || null;

  let keyImport = null;
  if (model === "keyplanner") {
    keyImport = await ensureKeyPlannerImport(selectedDungeon, { apiSource: activeApiSource });
    updateKeyPlannerImportUi(keyImport);
    updateEachAndTotalsForDungeon(selectedDungeon);
  }

  const { evBid, evAsk } = marketSlim || Object.keys(getActiveLootOverrides() || {}).length
    ? await computeAdvancedEvValues({ dungeonKey: selectedDungeon, marketSlim, record })
    : {};
  const quotes = getPricesABForModel(zone, model);
  const rawPrices = keyImport || (evBid ? await getPricingStateShared().withCraftCosts(zone, quotes, evSource) : quotes);
  if (selectedDungeon !== zone || tier !== selectedTier || evSource !== getEffectiveApiSource(model)) return;
  if (rawPrices?.craftKeys?.length) updateEachAndTotalsForDungeon(zone);
  renderProfitEstimate({
    card: advResultsCard,
    rawPrices,
    chestCount, refinedCount, evBid, evAsk, rangeOn, label, foodPerDay,
    profitBoxEl: advProfitBox,
    profitDayEl: advProfitDay,
    profitHourEl: advProfitHour,
  });
}

  function validateSimpleSimulationInputs() {
    syncSimpleInputsToRunInputs();
    const ct = getSimpleClearTimeValue();
    const buff = getSimpleBuffValue();

    // Force errors visible on click
    if (!ct.ok) {
      if (simpleClearTimeErr) simpleClearTimeErr.classList.add("show");
      focusSimpleClearTime();
      showToast(i18nT("ui.clearTimeRequired", "Clear time is required."));
      return false;
    }
    if (!buff.ok) {
      if (simpleBuffErr) simpleBuffErr.classList.add("show");
      if (simpleBuffCustom) simpleBuffCustom.focus();
      showToast(i18nT("ui.buffMustRange", "Combat buff must be 0-20."));
      return false;
    }
    return true;
  }

  function handleMissingPlayerInfoForSimulation(source, playerCheck) {
    if (source === "simple") {
      if (!playerCheck.ctOk) {
        if (simpleClearTimeErr) simpleClearTimeErr.classList.add("show");
        focusSimpleClearTime();
      }
      showToast(i18nT("ui.playerInfoRequired", "Player Information is required (buff 0-20, clear time)."));
      return;
    }

    // Advanced: nudge user to open the accordion
    if (playerCheck.ctRaw === "" && clearTime) {
      clearTime.classList.add("requiredInput");
      ensureRunPanelOpen();
      clearTime.focus();
    }
    showToast(i18nT("ui.playerInfoRequired", "Player Information is required (buff 0-20, clear time)."));
  }

  function incrementSimulationCount(dungeonKey) {
    counts[dungeonKey] = Number(counts[dungeonKey] || 0) + 1;
    saveCounts(counts);
    updateCountsUI(counts);
  }

  function getPlayerParsedForSimulation() {
    return (typeof getPlayerParsed === "function")
      ? getPlayerParsed()
      : { ctNum: NaN, ctOk: false, buffNum: 0 };
  }

  function applySimulationLootResult(dungeonKey, sim) {
    const loot = {};
    loot.runeCount = sim.runeCount;
    loot.rewardTier = selectedTier;
    loot.entry = sim.entry;        // entry keys track regular chest drops (buffed)
    loot.chest = sim.chest;        // buffed
    loot.refined = sim.refined;    // buffed
    loot.chestKey = sim.chestKey;  // chest + refined
    lootCounts[dungeonKey] = loot;
    saveLootCounts(lootCounts);
  }

  function shouldAutoScrollResults() {
    return !document.documentElement.classList.contains("mobile-compat");
  }

  async function renderResultsForSource(source) {
    if (source === "simple") {
      await renderSimpleResults();
      if (simpleResultsCard && shouldAutoScrollResults()) {
        simpleResultsCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
      return;
    }
    await renderAdvancedResults();
    if (advResultsCard && shouldAutoScrollResults()) {
      advResultsCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  async function handleSimulateClick(source) {
    try {
      if (!ensureSelectedDungeon()) return;
      if (!ensureSelectedTier()) return;

      if (source === "simple" && !validateSimpleSimulationInputs()) return;

      // Require run inputs (advanced or synced-from-simple)
      const playerCheck = getPlayerParsed();
      if (!playerCheck.ctOk || !playerCheck.buffOk) {
        handleMissingPlayerInfoForSimulation(source, playerCheck);
        return;
      }

      maybeCowPeek(source === "simple" ? simpleSimulateBtn : simulateBtn);

      incrementSimulationCount(selectedDungeon);

      const playerParsed = getPlayerParsedForSimulation();

      const buffTier = Number.isFinite(playerParsed.buffNum) ? playerParsed.buffNum : 0;
      const combatDropScrollCount = source === "advanced" ? getAdvancedCombatDropScrollCount() : 0;

      const sim = Calc.computeLootCountsFor24h({
        dungeonKey: selectedDungeon,
        clearMinutes: playerParsed.ctNum,
        buffTier,
        tierKey: selectedTier,
        combatDropScrollCount,
      });

      applySimulationLootResult(selectedDungeon, sim);

      updateLootOverview();
      playSimFeedback(document.querySelector(".card.is-selected"));

      await renderResultsForSource(source);
    } catch (err) {
      console.error("Calculation failed:", err);
      showToast(
        err && err.message
          ? i18nF("ui.calculationFailedPrefix", "Calculation failed: {error}", { error: err.message })
          : i18nT("ui.calculationFailedConsole", "Calculation failed (see console).")
      );
    }
  }

  simulateBtn.addEventListener("click", () => { void handleSimulateClick("advanced"); });
  if (simpleSimulateBtn) {
    simpleSimulateBtn.addEventListener("click", () => { void handleSimulateClick("simple"); });
  }

  function triggerActiveCalculateFromEnter() {
    if (zoneCompareToggle?.checked) {
      const zcCalc = document.getElementById("zcCalc");
      if (zcCalc && !zcCalc.disabled) {
        zcCalc.click();
        return;
      }
      return;
    }
    if (advancedMode) {
      if (simulateBtn && !simulateBtn.disabled) simulateBtn.click();
      return;
    }
    if (simpleSimulateBtn && !simpleSimulateBtn.disabled) {
      simpleSimulateBtn.click();
      return;
    }
    if (simulateBtn && !simulateBtn.disabled) {
      simulateBtn.click();
    }
  }

  document.addEventListener("dungeon:prices-refreshed", (event) => {
    const detail = event?.detail || {};
    const refreshedDungeon = sanitizeSelectedDungeonKey(detail.dungeonKey || "");
    const refreshedSource = sanitizeApiSource(detail.apiSource || "");
    if (!refreshedDungeon || !refreshedSource) return;
    const isVisibleActiveRefresh = selectedDungeon === refreshedDungeon && getEffectiveApiSource(pricingModel) === refreshedSource;
    if (isVisibleActiveRefresh) {
      window.setTimeout(() => { void rerenderVisibleResults(); }, 30);
    }
    if (!pendingApiSwapRecalc) return;
    if (pendingApiSwapRecalc.dungeonKey !== refreshedDungeon || pendingApiSwapRecalc.apiSource !== refreshedSource) return;
    pendingApiSwapRecalc = null;
    window.setTimeout(() => { void rerenderVisibleResults(); }, 30);
  });

  function bindEnterToActiveCalculate(el) {
    if (!el) return;
    el.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      triggerActiveCalculateFromEnter();
    });
  }

  bindEnterToActiveCalculate(clearTime);
  bindEnterToActiveCalculate(playerBuff);
  bindEnterToActiveCalculate(combatDropScrollCountInput);
  bindEnterToActiveCalculate(simpleClearTime);
  bindEnterToActiveCalculate(simpleBuffCustom);
  bindEnterToActiveCalculate(document.getElementById("foodPerDay"));
  bindEnterToActiveCalculate(advFoodPerDay);

  function resetToLanding() {
    // Clear only the currently selected dungeon+tier context.
    clearRunInputValues({ includeSimple: true });

    selectedDungeon = "";
    selectedTier = "";
    storageRemoveItem(KEY_SELECTED_DUNGEON);
    storageRemoveItem(KEY_SELECTED_TIER);

    resetSelectionUiToLanding();
    collapsePanelsForLanding();

    applyLandingStage();
    updateAllSummaries();
    openRunPanelAndFocusClearTime();
    cancelEasterEgg();
  }

  function returnToLandingPreserveState() {
    selectedDungeon = "";
    selectedTier = "";
    storageRemoveItem(KEY_SELECTED_DUNGEON);
    storageRemoveItem(KEY_SELECTED_TIER);

    resetSelectionUiToLanding();
    collapsePanelsForLanding();

    applyLandingStage();
    updateAllSummaries();
    cancelEasterEgg();
  }

  function resetSelectionUiToLanding() {
    applyPressedSelectionState(cards, "", (c) => c?.dataset?.dungeon);
    applyPressedSelectionState(tierButtons, "", (b) => b?.dataset?.tier);

    document.documentElement.style.setProperty("--accent", "#34d399");
    tierHint.textContent = i18nT("ui.tierHintDefault", "Choose a tier to unlock options.");
  }

  function collapsePanelsForLanding() {
    // collapse panels
    if (pricingPanel) setPanelOpenAndPersist(pricingPanel, "pricing", false);
    if (runPanel) setPanelOpen(runPanel, true);
    persistPanelOpenState("run", false);
  }

  function clearFoodPerDayState() {
    const baseFood = document.getElementById("foodPerDay");
    if (baseFood) baseFood.value = "";
    if (advFoodPerDay) advFoodPerDay.value = "";
    foodSavedByContext = {};
    storageSetJson(KEY_FOOD_PER_DAY_BY_CONTEXT, foodSavedByContext);
    storageRemoveItem(KEY_FOOD_PER_DAY);
    storageRemoveItem(KEY_ZONE_COMPARE_FOOD);
  }

  function resetLootOverrideState() {
    if (lootOverrideFilter) lootOverrideFilter.value = "";
    setLootOverrideEnabled(false);
    lootPriceOverrides = {};
    saveLootPriceOverrides(lootPriceOverrides);
    void renderLootOverrideList();
  }

  async function resetAdvancedModeState() {
    // Clear only the currently selected dungeon+tier context.
    clearRunInputValues({ includeSimple: true });
    resetLootOverrideState();
    await resetManualKeyInputsToCurrentApi();

    updateChestEvUI();
    updateAllSummaries();
    await rerenderVisibleResults({ includeSimple: false });
    showToast(i18nT("ui.clearedInputsResetManualOfficial", "Cleared inputs and reset manual key prices to the current API."));
  }

  // ===== Reset =====
  resetBtn.addEventListener("click", async () => {
    if (advancedMode) {
      // Advanced-mode reset: clear only player inputs/overrides, keep current dungeon+tier/context.
      await resetAdvancedModeState();
      return;
    }

    resetToLanding();
  });

  // ===== Restore previous selection =====
  function restoreSelectionStateOnInit() {
    if (selectedDungeon) setSelectedDungeon(selectedDungeon);
    if (selectedTier) {
      setSelectedTier(selectedTier, { silent: true });
    } else if (selectedDungeon) {
      applyDungeonOnlyStage();
    } else {
      applyLandingStage();
    }
  }

  function initializeUiOnInit() {
    restoreSelectionStateOnInit();
    restoreSavedViewModeOnInit();
    applyPricingSelectionUi(pricingModel);
    updatePricingAvailability();

    // Start/stop the hourly active API auto-refresh based on saved pricing mode.
    syncOfficialAutoRefreshForModel(pricingModel);

    updateAllSummaries();
    window.addEventListener("resize", updateMarkerPosition);
    window.setTimeout(updateMarkerPosition, 120);
  }

  initializeUiOnInit();

  // Creator tag: show only when scrolled to the bottom
  const creatorTag = document.getElementById("creatorTag");

  function getCreatorTagElement() {
    return creatorTag || document.getElementById("creatorTag");
  }

  function isDocumentScrollable(threshold = 20) {
    return document.documentElement.scrollHeight > window.innerHeight + threshold;
  }

  function updateCreatorTagVisibility() {
    const el = getCreatorTagElement();
    if (!el) return;

    const scrollPos = window.scrollY + window.innerHeight;
    const pageHeight = document.documentElement.scrollHeight;

    // If there's nothing to scroll, never show it
    const scrollable = isDocumentScrollable(20);
    if (!scrollable) {
      el.classList.remove("show");
      scheduleApiSourceFooterVisibility();
      return;
    }

    const nearBottom = scrollPos >= pageHeight - 12; // small threshold
    const hasScrolled = window.scrollY > 0;

    el.classList.toggle("show", nearBottom && hasScrolled);
    scheduleApiSourceFooterVisibility();
  }


  function bindCreatorTagVisibilityHandlers() {
    window.addEventListener("scroll", updateCreatorTagVisibility, { passive: true });
    window.addEventListener("resize", updateCreatorTagVisibility);
    updateCreatorTagVisibility();
  }

  let creatorTagPulseT;
  function pulseCreatorTag() {
    const el = getCreatorTagElement();
    if (!el) return;
    el.classList.add("show");
    scheduleApiSourceFooterVisibility();
    clearTimeout(creatorTagPulseT);
    creatorTagPulseT = setTimeout(() => {
      el.classList.remove("show");
      scheduleApiSourceFooterVisibility();
    }, 2200);
  }


  // Scroll can return to landing, but must be deliberate and must not clear inputs.
  const ENABLE_SCROLL_RETURN_TO_LANDING = false;
  const SCROLL_RETURN_ARM_Y = 180;
  const SCROLL_RETURN_TOP_Y = 6;
  const SCROLL_RETURN_CONFIRM_MS = 2200;
  const SCROLL_INTENT_COOLDOWN_MS = 450;
  const WHEEL_INTENT_MIN = 28;
  const TOUCH_INTENT_MIN = 64;
  // Return to landing when user scrolls back to top (only after dungeon+tier selected)
  let landingReturnArmed = false;
  let scrollTopReturnConfirmUntil = 0;
  function canScrollResetToLanding() {
    if (!ENABLE_SCROLL_RETURN_TO_LANDING) return false;
    return document.body.classList.contains("stage-tier") || document.body.classList.contains("stage-dungeon");
  }

  function handleScrollReturnToLanding() {
    if (!ENABLE_SCROLL_RETURN_TO_LANDING) {
      landingReturnArmed = false;
      return;
    }
    const now = Date.now();
    if (now < landingResetSuppressedUntil) {
      landingReturnArmed = false;
      return;
    }

    // Allow return while choosing tier or after tier is selected
    if (!canScrollResetToLanding()) {
      landingReturnArmed = false;
      return;
    }

    // Arm only after the user scrolls down enough.
    if (window.scrollY > SCROLL_RETURN_ARM_Y) {
      landingReturnArmed = true;
      scrollTopReturnConfirmUntil = 0;
    }

    // First trip back to top only arms confirmation; second up-intent performs return.
    if (landingReturnArmed && window.scrollY < SCROLL_RETURN_TOP_Y) {
      landingReturnArmed = false;
      scrollTopReturnConfirmUntil = now + SCROLL_RETURN_CONFIRM_MS;
      if (typeof showToast === "function") showToast(i18nT("ui.scrollUpAgainReturn", "Scroll up again to return to landing."));
    }
  }

  function bindScrollReturnToLandingHandlers() {
    window.addEventListener("scroll", handleScrollReturnToLanding, { passive: true });
    handleScrollReturnToLanding();
  }

  // ----- Scroll-intent fallback (works even when page can't scroll) -----
  function isPageScrollable() {
    return isDocumentScrollable(20);
  }

  let touchStartY = null;
  let lastIntentAt = 0;
  let noScrollReturnArmedUntil = 0;

  function isLandingResetSuppressed(now = Date.now()) {
    return now < landingResetSuppressedUntil;
  }

  function handleNoScrollCreatorTagIntent(direction) {
    if (direction === "down" && typeof pulseCreatorTag === "function") {
      pulseCreatorTag(); // shows briefly if you used the pulse version
    }
  }

  function handleNoScrollLandingResetIntent(direction, now) {
    if (isLandingResetSuppressed(now)) {
      noScrollReturnArmedUntil = 0;
      return;
    }

    if (direction === "up") {
      if (now < noScrollReturnArmedUntil) {
        noScrollReturnArmedUntil = 0;
        returnToLandingPreserveState();
      } else {
        noScrollReturnArmedUntil = now + SCROLL_RETURN_CONFIRM_MS;
        if (typeof showToast === "function") showToast(i18nT("ui.scrollUpAgainReturn", "Scroll up again to return to landing."));
      }
      return;
    }
    if (direction === "down") {
      // Downward intent disarms accidental pending reset.
      noScrollReturnArmedUntil = 0;
      scrollTopReturnConfirmUntil = 0;
    }
  }

  function handleScrollIntent(direction) {
    // direction: "down" or "up"
    const now = Date.now();
    if (now - lastIntentAt < SCROLL_INTENT_COOLDOWN_MS) return; // cooldown to reduce accidental triggers
    lastIntentAt = now;
    const scrollable = isPageScrollable();

    // Deliberate confirm at top: second upward intent returns to landing without clearing inputs.
    if (direction === "up" && canScrollResetToLanding() && window.scrollY < SCROLL_RETURN_TOP_Y && now < scrollTopReturnConfirmUntil) {
      scrollTopReturnConfirmUntil = 0;
      returnToLandingPreserveState();
      return;
    }

    // 1) Creator tag: if page isn't scrollable, treat "down" as "hit bottom"
    if (!scrollable) handleNoScrollCreatorTagIntent(direction);

    // 2) Return to landing (non-scrollable): require deliberate double-up intent
    if (!scrollable && canScrollResetToLanding()) {
      handleNoScrollLandingResetIntent(direction, now);
    } else {
      noScrollReturnArmedUntil = 0;
    }
  }

  function handleWheelIntent(e) {
    // deltaY > 0 => scroll down, deltaY < 0 => scroll up
    if (e.deltaY > WHEEL_INTENT_MIN) handleScrollIntent("down");
    else if (e.deltaY < -WHEEL_INTENT_MIN) handleScrollIntent("up");
  }

  function handleTouchIntentStart(e) {
    touchStartY = e.touches && e.touches[0] ? e.touches[0].clientY : null;
  }

  function handleTouchIntentMove(e) {
    if (touchStartY == null) return;
    const y = e.touches && e.touches[0] ? e.touches[0].clientY : null;
    if (y == null) return;

    const dy = y - touchStartY;

    // Finger moves up (dy negative) => user intends to scroll down
    if (dy < -TOUCH_INTENT_MIN) handleScrollIntent("down");

    // Finger moves down (dy positive) => user intends to scroll up
    if (dy > TOUCH_INTENT_MIN) handleScrollIntent("up");
  }

  function handleTouchIntentEnd() {
    touchStartY = null;
  }

  function bindScrollIntentFallbackHandlers() {
    // Mouse wheel / trackpad intent
    window.addEventListener("wheel", handleWheelIntent, { passive: true });

    // Touch intent (mobile)
    window.addEventListener("touchstart", handleTouchIntentStart, { passive: true });
    window.addEventListener("touchmove", handleTouchIntentMove, { passive: true });
    window.addEventListener("touchend", handleTouchIntentEnd, { passive: true });
  }

  bindCreatorTagVisibilityHandlers();
  bindScrollReturnToLandingHandlers();
  bindScrollIntentFallbackHandlers();

  function getPlayerParsedForApi() {
    return (typeof getPlayerParsed === "function") ? getPlayerParsed() : null;
  }

  function getRunsPerDayFromParsed(parsed) {
    return Number.isFinite(parsed?.ctNum) ? Calc.computeRunsPerDay(parsed.ctNum) : 0;
  }

  // ======= Public bridge for Dev Tools & shared calculator =======
  window.DungeonAPI = {
    getSelectedDungeon: () => (typeof selectedDungeon !== "undefined" ? selectedDungeon : null),
    getSelectedTier: () => (typeof selectedTier !== "undefined" ? selectedTier : null),
    getPricingModel: () => (typeof pricingModel !== "undefined" ? pricingModel : "api"),
    getClearMinutes: () => {
      const p = getPlayerParsedForApi();
      return p?.ctNum ?? NaN;
    },
    getRunsPerDay: () => {
      const p = getPlayerParsedForApi();
      return getRunsPerDayFromParsed(p);
    },
    combatBuffExtraRate: Calc.combatBuffExtraRate,
    getBuffTier: () => {
      const p = getPlayerParsedForApi();
      return p?.buffNum ?? 0;
    },
    getDefaultTaxPct: () => Calc.getDefaultTaxRate() * 100,
    getFoodPerRun: () => {
      const day = getFoodPerDayValue();
      const runs = (window.DungeonAPI && window.DungeonAPI.getRunsPerDay) ? window.DungeonAPI.getRunsPerDay() : 0;
      if (!Number.isFinite(day) || !Number.isFinite(runs) || runs <= 0) return 0;
      return day / runs;
    },
    getActiveApiSource: () => (typeof activeApiSource !== "undefined" ? activeApiSource : "official"),

    getMarketSlim: (dungeonKey, source) => {
      const explicitApiSource = resolveExplicitApiSource(source);
      if (explicitApiSource) {
        return getSavedRecordFromMap(getSavedByApiSource(explicitApiSource), dungeonKey)?.marketSlim || null;
      }
      const model = normalizeModelFromSource(source);
      return getSavedRecordByModel(dungeonKey, model)?.marketSlim || null;
    },
    getKeyPricesAB: (dungeonKey, source) => {
      const explicitApiSource = resolveExplicitApiSource(source);
      if (explicitApiSource) {
        return getSavedKeyPricesAB(getSavedByApiSource(explicitApiSource), dungeonKey);
      }
      const model = normalizeModelFromSource(source);
      return getPricesABForModel(dungeonKey, model);
    },
    refreshPricesForDungeon: async (dungeonKey, source, opts = {}) => {
      const explicitApiSource = resolveExplicitApiSource(source || pricingModel);
      if (explicitApiSource) {
        return refreshApiSourceForDungeon(dungeonKey, explicitApiSource, {
          silent: opts.silent !== false,
          reason: opts.reason || "zone-compare",
        });
      }
      const model = normalizeModelFromSource(source || pricingModel);
      const apiSource = getEffectiveApiSource(model);
      return refreshApiSourceForDungeon(dungeonKey, apiSource, {
        silent: opts.silent !== false,
        reason: opts.reason || "zone-compare",
      });
    },
    refreshPricesForAllDungeons: async (source, opts = {}) => {
      const explicitApiSource = resolveExplicitApiSource(source || pricingModel);
      if (explicitApiSource) {
        return refreshApiSourceForAllDungeons(explicitApiSource, {
          silent: opts.silent !== false,
          reason: opts.reason || "zone-compare",
        });
      }
      const model = normalizeModelFromSource(source || pricingModel);
      const apiSource = getEffectiveApiSource(model);
      return refreshApiSourceForAllDungeons(apiSource, {
        silent: opts.silent !== false,
        reason: opts.reason || "zone-compare",
      });
    },
    ensureTokenShopDungeonSelection: () => autoSelectFirstDungeonForTokenShop(),
    getActiveLootOverrides: () => (typeof getActiveLootOverrides === "function" ? getActiveLootOverrides() : null),
    getOfficialEvCached: (dungeonKey, side) => (typeof getApiSourceEvCached === "function" ? getApiSourceEvCached(dungeonKey, side, activeApiSource) : null),
  };

  function bindRangeToggleRerender(rangeEls, onRerender) {
    const list = Array.isArray(rangeEls) ? rangeEls.filter(Boolean) : [];
    if (!list.length) return;
    const rerender = (typeof onRerender === "function") ? onRerender : (() => { });

    const init = storageGetItem(KEY_RANGE_ENABLED);
    if (init === "1") {
      list.forEach((el) => { el.checked = true; });
    }

    list.forEach((el) => {
      el.addEventListener("change", () => {
        const on = !!el.checked;
        list.forEach((e) => { e.checked = on; });
        storageSetItem(KEY_RANGE_ENABLED, on ? "1" : "0");
        rerender();
      });
    });
  }

  function bindFoodPerDayRerender(foodEls, onRerender) {
    const list = Array.isArray(foodEls) ? foodEls.filter(Boolean) : [];
    if (!list.length) return;
    const rerender = (typeof onRerender === "function") ? onRerender : (() => { });

    const syncFromContext = () => {
      const v = normalizeFoodPerDayInput(
        storageGetItem(KEY_ZONE_COMPARE_FOOD) || storageGetItem(KEY_FOOD_PER_DAY) || ""
      ) || DEFAULT_FOOD_PER_DAY;
      if (v) storageSetItem(KEY_FOOD_PER_DAY, v);
      else storageRemoveItem(KEY_FOOD_PER_DAY);
      if (v) storageSetItem(KEY_ZONE_COMPARE_FOOD, v);
      else storageRemoveItem(KEY_ZONE_COMPARE_FOOD);
      list.forEach((el) => { if (String(el.value || "").trim() !== v) el.value = v; });
    };
    syncFromContext();

    const persistFood = (val) => {
      const v = String(val == null ? "" : val).trim();
      if (v) storageSetItem(KEY_FOOD_PER_DAY, v);
      else storageRemoveItem(KEY_FOOD_PER_DAY);
      if (v) storageSetItem(KEY_ZONE_COMPARE_FOOD, v);
      else storageRemoveItem(KEY_ZONE_COMPARE_FOOD);
      return v;
    };

    const commitLive = (el) => {
      const raw = String(el?.value == null ? "" : el.value);
      const v = persistFood(raw);
      list.forEach((peer) => {
        if (peer === el) return;
        if (String(peer.value || "") !== v) peer.value = v;
      });
      rerender();
    };

    const commitNormalized = (el) => {
      const v = getNumberShared().committedFood(el?.value);
      const stored = persistFood(v);
      list.forEach((peer) => { if (String(peer.value || "").trim() !== stored) peer.value = stored; });
      if (el && String(el.value || "").trim() !== stored) el.value = stored;
      rerender();
    };

    list.forEach((el) => {
      el.addEventListener("input", () => commitLive(el));
      el.addEventListener("change", () => commitNormalized(el));
      el.addEventListener("blur", () => commitNormalized(el));
    });

    document.addEventListener("dungeon:selection-changed", () => {
      syncFromContext();
    });
  }

  // === Range toggle and Consumables/day binding ===
  (function () {
    const rerender = () => {
      void rerenderVisibleResults();
    };

    const rangeEls = [document.getElementById("toggleRange"), advToggleRange].filter(Boolean);
    bindRangeToggleRerender(rangeEls, rerender);

    const foodEls = [document.getElementById("foodPerDay"), advFoodPerDay].filter(Boolean);
    bindFoodPerDayRerender(foodEls, rerender);
  })();

  document.addEventListener("keys:import-pricing-changed", () => {
    updateKeyPlannerImportUi();
    updateQuickKeySavingsTooltips();
    updateEachAndTotalsForDungeon(selectedDungeon);
    if (isKeyPlannerModel(pricingModel)) {
      void rerenderVisibleResults();
    }
  });

  document.addEventListener("dungeon:personal-loot-import-changed", (event) => {
    const detail = event?.detail || {};
    updatePersonalLootBanner(detail.summary || null);
    invalidateAllSavedEvCaches();
    updateChestEvUI();
    updateAllSummaries();
    void rerenderVisibleResults();
    void renderLootOverrideList({ keepScroll: true, ensureCache: true });

    if (detail.reason === "imported") {
      const playerLabel = String(detail.summary?.playerName || detail.summary?.playerId || "selected player");
      showToast(i18nF("ui.personalLootImportedToast", "Using personal chest loot for {player}.", {
        player: playerLabel,
      }));
    } else if (detail.reason === "cleared") {
      showToast(i18nT("ui.personalLootClearedToast", "Personal chest loot import cleared."));
    }
  });

  if (window.DungeonPersonalLootImportShared?.hasActiveImport?.()) {
    invalidateAllSavedEvCaches();
  }
  updatePersonalLootBanner();



})();





