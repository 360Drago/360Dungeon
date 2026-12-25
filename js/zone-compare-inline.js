// js/zone-compare-inline.js
(() => {
  "use strict";

  const STYLE_ID = "zoneCompareInlineStyleV15";
  const TIERS = ["T0", "T1", "T2"];
  const STORAGE = {
    minutes: "dungeon.zoneCompare.minutes.v3",
    buff: "dungeon.zoneCompare.buff.v3",
    food: "dungeon.zoneCompare.food.v3",
    lowDrop: "dungeon.zoneCompare.removeLowDrops.v3",
    mirrorBackslot: "dungeon.zoneCompare.mirrorBackslot.v1",
    keyPlannerImport: "dungeon.zoneCompare.keyPlannerImport.v1",
  };
  const LEGACY_LOOT_STORAGE = {
    manualLoot: "dungeon.zoneCompare.manualLoot.v1",
    manualOverrides: "dungeon.zoneCompare.manualOverrides.v1",
  };
  const SHARED_LOOT_OVERRIDE_ENABLED_KEY = "dungeon.lootOverrideEnabled";
  const SHARED_LOOT_PRICE_OVERRIDES_KEY = "dungeon.lootPriceOverrides";
  const SHARED_RUN_INPUTS_KEY = "dungeon.runInputs";
  const SHARED_RUN_INPUTS_BY_CONTEXT_KEY = "dungeon.runInputsByContext.v1";
  const SHARED_FOOD_KEY = "dungeon.foodPerDay";
  const SELECTED_DUNGEON_KEY = "dungeon.selectedDungeon";
  const SELECTED_TIER_KEY = "dungeon.selectedTier";
  const MIRROR_HRID = "/items/mirror_of_protection";
  const COMBAT_DROP_SCROLL_ICON_PATH = "./assets/Svg/Combat_drop_scroll.svg";
  const BACKSLOT_HRIDS = [
    "/items/enchanted_cloak",
    "/items/sinister_cape",
    "/items/chimerical_quiver",
  ];
  const UI_TO_SHORT = window.DungeonMetaShared.shortNames;
  const CHESTS = window.DungeonMetaShared.chests;
  const LARGE_CHEST_HRID = "/items/large_treasure_chest";
  const FALLBACK_ZONES = window.DungeonMetaShared.zones;

  let state = loadState();
  let calcRunToken = 0;
  let apiWarnings = [];
  let apiWarningsOpen = false;
  let keyPlannerActionToken = 0;
  let minutesPlaceholderMeasureCanvas = null;

  function getShared(name) {
    return window[name] || null;
  }

  function getTextShared() {
    return getShared("DungeonTextShared");
  }

  function t(key, fallback) {
    const translate = getTextShared()?.t;
    if (typeof translate === "function") return translate(key, fallback);
    return fallback;
  }

  function tf(key, fallback, vars = {}) {
    const translateFormat = getTextShared()?.tf;
    if (typeof translateFormat === "function") return translateFormat(key, fallback, vars);
    return String(fallback || "");
  }

  function getMinutesPlaceholderText() {
    return t("ui.minutesWord", "Minutes");
  }

  function getMinutesPlaceholderShortText() {
    return t("ui.min", "Min");
  }

  function measureTextWidthPx(text, font) {
    const label = String(text || "");
    if (!label) return 0;
    const canvas = minutesPlaceholderMeasureCanvas || document.createElement("canvas");
    minutesPlaceholderMeasureCanvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) return label.length * 8;
    ctx.font = font;
    return ctx.measureText(label).width;
  }

  function resolveMinutesPlaceholderForInput(input) {
    const longLabel = getMinutesPlaceholderText();
    const shortLabel = getMinutesPlaceholderShortText();
    if (!input) return longLabel;
    const style = window.getComputedStyle(input);
    const font = style.font || `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const padLeft = Number.parseFloat(style.paddingLeft) || 0;
    const padRight = Number.parseFloat(style.paddingRight) || 0;
    const availableWidth = Math.max(0, input.clientWidth - padLeft - padRight - 2);
    return measureTextWidthPx(longLabel, font) <= availableWidth ? longLabel : shortLabel;
  }

  function syncZoneMinutePlaceholders(root = byId("zoneCompareInline")) {
    const host = root || byId("zoneCompareInline");
    if (!host) return;
    host.querySelectorAll(".zcTierInput").forEach((input) => {
      input.placeholder = resolveMinutesPlaceholderForInput(input);
    });
  }

  function getStorageShared() {
    return getShared("DungeonStorageShared");
  }

  function getNumberShared() {
    return getShared("DungeonNumberShared");
  }

  function getPlayerInputShared() {
    return getShared("DungeonPlayerInputShared");
  }

  function getItemHridShared() {
    return getShared("DungeonItemHridShared");
  }

  function getMarketShared() {
    return getShared("DungeonMarketShared");
  }

  function getKeyPricingImportShared() {
    return getShared("DungeonKeyPricingImportShared");
  }

  function storageCall(methodName, ...args) {
    const method = getStorageShared()?.[methodName];
    if (typeof method === "function") return method(...args);
    return localStorage[methodName](...args);
  }

  function storageGet(key) {
    return storageCall("getItem", key);
  }

  function storageSet(key, val) {
    storageCall("setItem", key, val);
  }

  function parseJSON(raw, fallback) {
    if (raw == null || raw === "") return fallback;
    try {
      return JSON.parse(raw);
    } catch (_) {
      return fallback;
    }
  }

  function asText(v) {
    return String(v == null ? "" : v).trim();
  }

  function readOptionalNonNegativeNumber(raw) {
    if (typeof raw === "number") return Number.isFinite(raw) && raw >= 0 ? raw : null;
    const text = asText(raw);
    if (!text) return null;
    const n = Number(text);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }

  function readOptionalPositiveNumber(raw) {
    const n = readOptionalNonNegativeNumber(raw);
    return n != null && n > 0 ? n : null;
  }

  function normalizeLootOverrideEntry(raw) {
    const numeric = readOptionalNonNegativeNumber(raw);
    if (numeric != null) return Math.round(numeric);
    if (!raw || typeof raw !== "object") return null;
    const mode = asText(raw.mode).toLowerCase();
    const price = readOptionalNonNegativeNumber(raw.price);
    if (mode === "bid") return price != null && price > 0 ? { mode: "Bid", price: Math.round(price) } : { mode: "Bid" };
    if (mode === "ask") return price != null && price > 0 ? { mode: "Ask", price: Math.round(price) } : { mode: "Ask" };
    if (mode === "custom") {
      if (price != null) return { mode: "Custom", price: Math.round(price) };
    }
    return null;
  }

  function normalizeLootOverrideMap(raw) {
    const out = {};
    if (!raw || typeof raw !== "object") return out;
    for (const [hrid, value] of Object.entries(raw)) {
      const key = asText(hrid);
      if (!key) continue;
      const normalized = normalizeLootOverrideEntry(value);
      if (normalized != null) out[key] = normalized;
    }
    return out;
  }

  function getCustomLootOverrideValue(raw) {
    const normalized = normalizeLootOverrideEntry(raw);
    if (typeof normalized === "number") return normalized;
    if (normalized && typeof normalized === "object" && asText(normalized.mode).toLowerCase() === "custom") {
      const price = readOptionalNonNegativeNumber(normalized.price);
      if (price != null) return Math.round(price);
    }
    return NaN;
  }

  function getLootOverrideMode(raw) {
    const normalized = normalizeLootOverrideEntry(raw);
    if (typeof normalized === "number") return "Custom";
    if (!normalized || typeof normalized !== "object") return "";
    const mode = asText(normalized.mode);
    if (mode === "Ask" || mode === "Bid" || mode === "Custom") return mode;
    return "";
  }

  function loadSharedLootOverrideState() {
    const sharedEnabledRaw = storageGet(SHARED_LOOT_OVERRIDE_ENABLED_KEY);
    const sharedOverridesRawText = storageGet(SHARED_LOOT_PRICE_OVERRIDES_KEY);
    const sharedOverrides = normalizeLootOverrideMap(parseJSON(sharedOverridesRawText, null));
    const hasSharedState = sharedEnabledRaw != null || (sharedOverridesRawText != null && asText(sharedOverridesRawText) !== "");
    if (hasSharedState) {
      return {
        manualLoot: sharedEnabledRaw === "1",
        manualOverrides: sharedOverrides,
      };
    }

    const legacyEnabled = storageGet(LEGACY_LOOT_STORAGE.manualLoot) === "1";
    const legacyOverrides = normalizeLootOverrideMap(parseJSON(storageGet(LEGACY_LOOT_STORAGE.manualOverrides), null));
    if (legacyEnabled || Object.keys(legacyOverrides).length) {
      try {
        storageSet(SHARED_LOOT_OVERRIDE_ENABLED_KEY, legacyEnabled ? "1" : "0");
        storageSet(SHARED_LOOT_PRICE_OVERRIDES_KEY, JSON.stringify(legacyOverrides));
      } catch (_) { }
    }
    return {
      manualLoot: legacyEnabled,
      manualOverrides: legacyOverrides,
    };
  }

  function persistSharedLootOverrideState() {
    const normalized = normalizeLootOverrideMap(state.manualOverrides || {});
    state.manualOverrides = normalized;
    storageSet(SHARED_LOOT_OVERRIDE_ENABLED_KEY, state.manualLoot ? "1" : "0");
    storageSet(SHARED_LOOT_PRICE_OVERRIDES_KEY, JSON.stringify(normalized));
  }

  function syncLocalLootOverrideState() {
    const sharedState = loadSharedLootOverrideState();
    state.manualLoot = !!sharedState.manualLoot;
    state.manualOverrides = sharedState.manualOverrides || {};
    return sharedState;
  }

  function dispatchLootOverrideStateChanged() {
    try {
      document.dispatchEvent(new CustomEvent("dungeon:loot-overrides-changed", {
        detail: {
          enabled: !!state.manualLoot,
          overrides: normalizeLootOverrideMap(state.manualOverrides || {}),
          source: "zone-compare",
        },
      }));
    } catch (_) { }
  }

  function normalizeCombatDropScrollState(raw) {
    const normalize = getPlayerInputShared()?.normalizeCombatDropScrollState;
    if (typeof normalize === "function") return normalize(raw);
    return { enabled: false, count: 1 };
  }

  function clampCombatDropScrollCount(raw) {
    const clamp = getPlayerInputShared()?.clampCombatDropScrollCount;
    if (typeof clamp === "function") return clamp(raw);
    return { ok: false, num: 1 };
  }

  function loadSharedCombatDropScrollState() {
    return normalizeCombatDropScrollState(parseJSON(storageGet(SHARED_RUN_INPUTS_KEY), {}));
  }

  function persistSharedCombatDropScrollState() {
    const scrollState = normalizeCombatDropScrollState({
      combatDropScrollEnabled: state.scrollEnabled,
      combatDropScrollCount: state.scrollCount,
    });
    state.scrollEnabled = scrollState.enabled;
    state.scrollCount = scrollState.count;
    const base = parseJSON(storageGet(SHARED_RUN_INPUTS_KEY), {});
    const next = (base && typeof base === "object") ? { ...base } : {};
    next.combatDropScrollEnabled = scrollState.enabled ? "1" : "0";
    next.combatDropScrollCount = String(scrollState.count);
    storageSet(SHARED_RUN_INPUTS_KEY, JSON.stringify(next));
  }

  function dispatchCombatDropScrollStateChanged() {
    try {
      document.dispatchEvent(new CustomEvent("dungeon:combat-drop-scroll-changed", {
        detail: {
          enabled: !!state.scrollEnabled,
          count: Math.max(1, Number(state.scrollCount) || 1),
          source: "zone-compare",
        },
      }));
    } catch (_) { }
  }

  function clampBuff(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 20;
    return Math.max(0, Math.min(20, Math.round(n)));
  }

  function buildDefaultMinutes() {
    const out = {};
    for (const z of FALLBACK_ZONES) out[z.key] = { T0: "", T1: "", T2: "" };
    return out;
  }

  function normalizeMinutes(raw) {
    const base = buildDefaultMinutes();
    if (!raw || typeof raw !== "object") return base;
    for (const zoneKey of Object.keys(raw)) {
      if (!base[zoneKey]) base[zoneKey] = { T0: "", T1: "", T2: "" };
      const per = raw[zoneKey];
      for (const t of TIERS) base[zoneKey][t] = asText(per?.[t] || "");
    }
    return base;
  }

  function loadState() {
    const sharedLootState = loadSharedLootOverrideState();
    const sharedScrollState = loadSharedCombatDropScrollState();
    const rawBuff = storageGet(STORAGE.buff);
    const buffDefaulted = (rawBuff == null || asText(rawBuff) === "") ? 20 : clampBuff(rawBuff);
    const rawFoodShared = storageGet(SHARED_FOOD_KEY);
    const rawFoodLocal = storageGet(STORAGE.food);
    const rawFood = (rawFoodShared != null && asText(rawFoodShared) !== "") ? rawFoodShared : rawFoodLocal;
    const foodDefaulted = (rawFood == null || asText(rawFood) === "") ? "10m" : asText(rawFood);
    const foodNormalized = normalizeFoodInput(foodDefaulted) || "10m";

    return {
      minutes: normalizeMinutes(parseJSON(storageGet(STORAGE.minutes), null)),
      buff: buffDefaulted,
      food: foodNormalized,
      lowDrop: storageGet(STORAGE.lowDrop) === "1",
      manualLoot: !!sharedLootState.manualLoot,
      manualOverrides: sharedLootState.manualOverrides || {},
      mirrorBackslot: storageGet(STORAGE.mirrorBackslot) === "1",
      keyPlannerImport: storageGet(STORAGE.keyPlannerImport) === "1",
      scrollEnabled: !!sharedScrollState.enabled,
      scrollCount: Math.max(1, Number(sharedScrollState.count) || 1),
    };
  }

  function persistState(opts = {}) {
    const { emitLootOverrides = false, emitCombatDropScroll = false } = opts || {};
    try {
      storageSet(STORAGE.minutes, JSON.stringify(state.minutes || {}));
      storageSet(STORAGE.buff, String(clampBuff(state.buff)));
      storageSet(STORAGE.food, asText(state.food || ""));
      storageSet(SHARED_FOOD_KEY, asText(state.food || ""));
      storageSet(STORAGE.lowDrop, state.lowDrop ? "1" : "0");
      persistSharedLootOverrideState();
      persistSharedCombatDropScrollState();
      storageSet(STORAGE.mirrorBackslot, state.mirrorBackslot ? "1" : "0");
      storageSet(STORAGE.keyPlannerImport, state.keyPlannerImport ? "1" : "0");
    } catch (_) { }
    if (emitLootOverrides) dispatchLootOverrideStateChanged();
    if (emitCombatDropScroll) dispatchCombatDropScrollStateChanged();
  }

  function clearSharedRunTimingState() {
    const sharedRunInputs = parseJSON(storageGet(SHARED_RUN_INPUTS_KEY), {});
    const nextRunInputs = (sharedRunInputs && typeof sharedRunInputs === "object")
      ? { ...sharedRunInputs, clearTime: "" }
      : { clearTime: "" };
    storageSet(SHARED_RUN_INPUTS_KEY, JSON.stringify(nextRunInputs));

    const sharedByContext = parseJSON(storageGet(SHARED_RUN_INPUTS_BY_CONTEXT_KEY), {});
    const nextByContext = {};
    if (sharedByContext && typeof sharedByContext === "object") {
      Object.keys(sharedByContext).forEach((contextKey) => {
        const row = sharedByContext[contextKey];
        if (!row || typeof row !== "object") return;
        nextByContext[contextKey] = {
          ...row,
          clearTime: "",
        };
      });
    }
    storageSet(SHARED_RUN_INPUTS_BY_CONTEXT_KEY, JSON.stringify(nextByContext));
  }

  function syncSharedRunTimingStateFromZoneMinutes() {
    const sharedByContext = parseJSON(storageGet(SHARED_RUN_INPUTS_BY_CONTEXT_KEY), {});
    const nextByContext = (sharedByContext && typeof sharedByContext === "object") ? { ...sharedByContext } : {};

    Object.keys(state.minutes || {}).forEach((zoneKey) => {
      const perTier = state.minutes?.[zoneKey];
      if (!perTier || typeof perTier !== "object") return;
      TIERS.forEach((tierKey) => {
        const contextKey = `${zoneKey}::${tierKey}`;
        const existing = nextByContext[contextKey];
        const row = (existing && typeof existing === "object") ? { ...existing } : {};
        row.clearTime = asText(perTier[tierKey] || "");
        nextByContext[contextKey] = row;
      });
    });
    storageSet(SHARED_RUN_INPUTS_BY_CONTEXT_KEY, JSON.stringify(nextByContext));

    const selectedDungeon = asText(storageGet(SELECTED_DUNGEON_KEY));
    const selectedTier = asText(storageGet(SELECTED_TIER_KEY)).toUpperCase();
    if (!selectedDungeon || !selectedTier) return;
    const selectedClearTime = asText(state?.minutes?.[selectedDungeon]?.[selectedTier] || "");
    const sharedRunInputs = parseJSON(storageGet(SHARED_RUN_INPUTS_KEY), {});
    const nextRunInputs = (sharedRunInputs && typeof sharedRunInputs === "object")
      ? { ...sharedRunInputs, clearTime: selectedClearTime }
      : { clearTime: selectedClearTime };
    storageSet(SHARED_RUN_INPUTS_KEY, JSON.stringify(nextRunInputs));
  }

  function ensureZoneState(zoneKey) {
    if (!state.minutes || typeof state.minutes !== "object") state.minutes = {};
    if (!state.minutes[zoneKey] || typeof state.minutes[zoneKey] !== "object") {
      state.minutes[zoneKey] = { T0: "", T1: "", T2: "" };
    }
    for (const t of TIERS) {
      if (typeof state.minutes[zoneKey][t] !== "string") state.minutes[zoneKey][t] = asText(state.minutes[zoneKey][t] || "");
    }
  }

  function shortForUiKey(uiKey) {
    const meta = getShared("DungeonMetaShared");
    if (meta && typeof meta.shortForUiOrSelf === "function") return meta.shortForUiOrSelf(uiKey);
    return UI_TO_SHORT[uiKey] || uiKey;
  }

  function readZones() {
    const cards = Array.from(document.querySelectorAll(".card[data-dungeon]"));
    if (!cards.length) {
      return FALLBACK_ZONES.map((z) => ({
        ...z,
        title: t(`d.${z.key}`, z.title),
        short: shortForUiKey(z.key),
      }));
    }

    return cards.map((card, i) => {
      const key = asText(card.getAttribute("data-dungeon"));
      const titleFromCard = asText(card.querySelector("h2")?.textContent || "");
      const title = titleFromCard || t(`d.${key}`, key);
      const icon = card.querySelector(".icon img")?.getAttribute("src") || FALLBACK_ZONES[i]?.icon || "";
      const accent = getComputedStyle(card).getPropertyValue("--card-accent").trim() || FALLBACK_ZONES[i]?.accent || "#34d399";
      return { key, title, icon, accent, short: shortForUiKey(key) };
    }).filter((z) => z.key);
  }

  function getUiStateShared() {
    return getShared("DungeonUiStateShared");
  }

  function hideAndClear(el) {
    const shared = getUiStateShared();
    if (shared && typeof shared.hideAndClear === "function") {
      shared.hideAndClear(el);
      return;
    }
    if (!el) return;
    el.hidden = true;
    el.innerHTML = "";
  }

  function injectStyleOnce() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      #zoneCompareInline { width:100%!important; border:0!important; background:transparent!important; box-shadow:none!important; padding:0!important; border-radius:0!important; }
      body.zone-compare-active .cardStage,
      body.zone-compare-active #selectionBar { display:none !important; }
      #zoneCompareInline .zcGrid { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:12px; max-width:var(--maxw); margin:0 auto; justify-content:center; }
      #zoneCompareInline .zcCard { border:1px solid rgba(255,255,255,.12); border-radius:16px; background:rgba(0,0,0,.18); padding:10px; }
      #zoneCompareInline .zcHead { display:grid; grid-template-columns:24px 1fr; align-items:center; gap:8px; margin-bottom:8px; }
      #zoneCompareInline .zcHead img { width:24px; height:24px; object-fit:contain; }
      #zoneCompareInline .zcHead h4 { margin:0; font-size:13px; line-height:1.2; }
      #zoneCompareInline .zcAfter { border:1px solid rgba(255,255,255,.10); border-radius:12px; padding:8px; margin-bottom:8px; }
      #zoneCompareInline .zcAfterHead { display:flex; align-items:center; gap:6px; margin:0 0 4px; }
      #zoneCompareInline .zcAfterHead p { margin:0; color:var(--muted-color); font-size:11px; }
      #zoneCompareInline .zcAfterHead .zcInfo { width:16px; height:16px; font-size:10px; }
      #zoneCompareInline .zcLine { display:flex; justify-content:space-between; gap:8px; font-size:12px; color:var(--muted-color); }
      #zoneCompareInline .zcLine span:last-child { color:var(--title-color); font-variant-numeric:tabular-nums; font-weight:700; }
      #zoneCompareInline .zcRange { display:inline-flex; align-items:center; gap:4px; justify-content:flex-end; }
      #zoneCompareInline .zcRangeSide { font-variant-numeric:tabular-nums; }
      #zoneCompareInline .zcRangeSep { color:var(--muted-color); opacity:.7; }
      #zoneCompareInline .zcNeg { color:#ef4444!important; font-weight:700; }
      #zoneCompareInline .zcTier { border:1px solid rgba(255,255,255,.10); border-radius:12px; padding:8px; }
      #zoneCompareInline .zcTierHead { display:grid; grid-template-columns:1fr auto; gap:10px; margin-bottom:6px; color:var(--muted-color); font-size:11px; }
      #zoneCompareInline .zcTierRow { display:grid; grid-template-columns:minmax(0,1.6fr) minmax(96px,0.55fr); gap:10px; align-items:center; padding:4px 6px; margin:1px -6px; border:1px solid transparent; border-radius:10px; }
      #zoneCompareInline .zcTierRow.zcBestRow { border-color:rgba(250,204,21,.95); background:rgba(250,204,21,.08); box-shadow:inset 0 0 0 1px rgba(250,204,21,.26); }
      #zoneCompareInline .zcTierInputWrap { display:grid; grid-template-columns:34px minmax(0,72px); gap:8px; align-items:center; }
      #zoneCompareInline .zcTag { border:1px solid color-mix(in srgb, var(--zc-accent) 65%, transparent); color:var(--zc-accent); border-radius:999px; font-size:11px; font-weight:700; text-align:center; padding:3px 0; }
      #zoneCompareInline .zcInput { width:100%; border:1px solid rgba(255,255,255,.16); border-radius:12px; background:rgba(0,0,0,.22); color:rgba(255,255,255,.92); padding:7px 10px; }
      #zoneCompareInline .zcInput:focus { outline:none; border-color:color-mix(in srgb, var(--accent) 55%, white 10%); box-shadow:0 0 0 2px rgba(52,211,153,.15); }
      #zoneCompareInline .zcTierInput { height:32px; padding:6px 8px; text-align:center; }
      #zoneCompareInline .zcProfitWrap { display:inline-flex; align-items:center; gap:6px; justify-content:flex-end; }
      #zoneCompareInline .zcProfit { min-width:0; text-align:right; font-size:12px; font-weight:700; color:var(--title-color); font-variant-numeric:tabular-nums; }
      #zoneCompareInline .zcProfitPos { color:#22c55e; }
      #zoneCompareInline .zcProfitNeg { color:#ef4444; }
      #zoneCompareInline .zcInfo { position:relative; width:18px; height:18px; border-radius:50%; border:1px solid rgba(255,255,255,.24); background:rgba(255,255,255,.04); color:var(--muted-color); font-size:11px; font-weight:700; line-height:1; padding:0; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; }
      #zoneCompareInline .zcInfoGlyph { display:inline-block; transform:translateY(-.5px); }
      #zoneCompareInline .zcInfoCopyGlyph::before { content:"i"; }
      #zoneCompareInline .zcInfo[data-copy-planner="1"] {
        transition:
          border-color .16s ease,
          color .16s ease,
          background .16s ease,
          box-shadow .18s ease,
          transform .16s ease;
      }
      #zoneCompareInline .zcInfo:not(.has-tip) { opacity:.4; }
      #zoneCompareInline .zcInfo[data-copy-planner="1"]:hover,
      #zoneCompareInline .zcInfo[data-copy-planner="1"]:focus-visible,
      #zoneCompareInline .zcInfo[data-copy-planner="1"].is-open {
        border-color: color-mix(in srgb, #7ab8ff 72%, rgba(255,255,255,.2));
        background: color-mix(in srgb, #7ab8ff 16%, rgba(255,255,255,.05));
        color: #7ab8ff;
        box-shadow:
          inset 0 0 0 1px color-mix(in srgb, #7ab8ff 22%, transparent),
          0 6px 18px color-mix(in srgb, #7ab8ff 18%, transparent);
        transform: translateY(-1px);
      }
      #zoneCompareInline .zcInfo[data-copy-planner="1"]:hover .zcInfoCopyGlyph::before,
      #zoneCompareInline .zcInfo[data-copy-planner="1"]:focus-visible .zcInfoCopyGlyph::before,
      #zoneCompareInline .zcInfo[data-copy-planner="1"].is-open .zcInfoCopyGlyph::before {
        content:"↗";
        font-size: 12px;
        font-weight: 800;
        text-shadow: 0 0 10px color-mix(in srgb, #7ab8ff 22%, transparent);
      }
      #zoneCompareInline .zcInfoTip {
        display:none;
        position:absolute;
        inset-inline-start:calc(50% + var(--tip-offset, 0px));
        bottom:calc(100% + 10px);
        transform:translateX(-50%) translateY(8px);
        width:max-content;
        min-width:min(250px, 90vw);
        max-width:min(420px, 90vw);
        white-space:pre-line;
        padding:10px 12px;
        border-radius:14px;
        border:1px solid rgba(255,255,255,.12);
        background:rgba(0,0,0,.55);
        backdrop-filter:blur(10px);
        color:rgba(255,255,255,.88);
        text-align:left;
        font-size:12px;
        line-height:1.32;
        font-weight:400;
        letter-spacing:.01em;
        font-family:inherit;
        opacity:0;
        visibility:hidden;
        pointer-events:none;
        transition:opacity .16s ease, transform .16s ease;
        z-index:70;
      }
      #zoneCompareInline .zcInfoTip::after {
        content:"";
        position:absolute;
        inset-inline-start:calc(50% - var(--tip-offset, 0px));
        top:100%;
        transform:translateX(-50%);
        border:7px solid transparent;
        border-top-color:rgba(0,0,0,.55);
      }
      #zoneCompareInline .zcInfo.has-tip:hover .zcInfoTip,
      #zoneCompareInline .zcInfo.has-tip:focus-visible .zcInfoTip,
      #zoneCompareInline .zcInfo.has-tip.is-open .zcInfoTip {
        display:block;
        opacity:1;
        visibility:visible;
        transform:translateX(-50%) translateY(0);
      }
      #zoneCompareInline .zcInfo.has-tip:hover,
      #zoneCompareInline .zcInfo.has-tip:focus-visible,
      #zoneCompareInline .zcInfo.has-tip.is-open {
        z-index:120;
      }
      #zoneCompareInline .zcInfo.has-tip:hover .zcInfoTip,
      #zoneCompareInline .zcInfo.has-tip:focus-visible .zcInfoTip,
      #zoneCompareInline .zcInfo.has-tip.is-open .zcInfoTip {
        z-index:121;
      }
      #zoneCompareInline .zcInfoTipNeg { color:#ef4444; font-weight:700; }
      #zoneCompareInline .zcInfoTipPos { color:#22c55e; font-weight:700; }
      #zoneCompareInline .zcPill { margin-top:12px; border:1px solid rgba(255,255,255,.12); border-radius:28px; background:rgba(255,255,255,.03); padding:14px 18px; display:grid; grid-template-columns:minmax(0,1fr) auto; gap:14px; align-items:end; }
      #zoneCompareInline .zcControlsGroup { min-width:0; width:100%; max-width:none; display:grid; gap:10px; justify-items:stretch; justify-self:stretch; align-items:start; }
      #zoneCompareInline .zcInputRail { width:100%; max-width:none; display:flex; flex-wrap:wrap; align-items:flex-start; justify-content:flex-start; gap:14px 18px; }
      #zoneCompareInline .zcBuffWrap, #zoneCompareInline .zcFoodWrap, #zoneCompareInline .zcScrollWrap { display:flex; flex-direction:column; gap:8px; align-items:flex-start; min-width:0; }
      #zoneCompareInline .zcLabel { margin:0; color:var(--muted-color); font-size:13px; white-space:nowrap; }
      #zoneCompareInline .zcLabel span { color:var(--title-color); font-weight:700; }
      #zoneCompareInline .zcInputRail .zcLabel { font-size:14px; }
      #zoneCompareInline .zcBuffWrap .zcInput { width:92px; text-align:center; }
      #zoneCompareInline .zcFoodWrap .zcInput { width:138px; max-width:min(138px, 100%); text-align:center; }
      #zoneCompareInline .zcScrollWrap { min-width:138px; }
      #zoneCompareInline .zcScrollBox {
        position:relative;
        width:138px;
        max-width:min(138px, 100%);
      }
      #zoneCompareInline .zcScrollBox.is-empty {
        opacity:.84;
      }
      #zoneCompareInline .zcScrollBox.is-empty .combatDropScrollIcon {
        opacity:.42;
        filter:saturate(.18);
      }
      #zoneCompareInline .zcScrollBox .combatDropScrollIcon {
        position:absolute;
        inset-inline-start:10px;
        top:50%;
        transform:translateY(-50%);
        width:18px;
        height:18px;
        object-fit:contain;
        opacity:.88;
        pointer-events:none;
      }
      #zoneCompareInline .zcScrollBox .zcScrollInput,
      #zoneCompareInline .zcScrollBox .zcScrollInput[type="text"] {
        width:100%;
        margin:0;
        padding-inline-start:34px;
        text-align:left;
      }
      #zoneCompareInline .zcScrollWrap .zcScrollInput { text-align:left; }
      #zoneCompareInline .zcScrollHint { width:100%; margin:0; color:var(--muted-color); font-size:12px; }
      #zoneCompareInline .zcOptionsWrap { width:100%; max-width:none; display:flex; flex-wrap:wrap; justify-content:flex-start; gap:10px; align-items:center; min-width:0; }
      #zoneCompareInline .zcCheckWrap { display:flex; align-items:center; gap:8px; }
      #zoneCompareInline .zcCheck { margin:0; }
      #zoneCompareInline .zcCheck .modeTglText { width:auto; white-space:nowrap; }
      #zoneCompareInline .zcJumpBtn {
        appearance:none;
        border:1px solid rgba(255,255,255,.10);
        background:rgba(255,255,255,.02);
        color:rgba(255,255,255,.82);
        border-radius:999px;
        min-width:34px;
        height:32px;
        padding:0 10px;
        display:inline-flex;
        align-items:center;
        justify-content:center;
        line-height:1;
        cursor:pointer;
        transition:border-color .18s ease, background .18s ease, color .18s ease, transform .18s ease, box-shadow .18s ease;
      }
      #zoneCompareInline .zcJumpBtn:hover,
      #zoneCompareInline .zcJumpBtn:focus-visible {
        border-color:color-mix(in srgb, var(--accent) 42%, rgba(255,255,255,.18));
        background:color-mix(in srgb, var(--accent) 10%, rgba(255,255,255,.04));
        color:rgba(255,255,255,.96);
        transform:translateY(-1px);
      }
      #zoneCompareInline .zcJumpBtn:focus-visible {
        outline:2px solid color-mix(in srgb, var(--accent) 55%, transparent);
        outline-offset:2px;
      }
      #zoneCompareInline .zcJumpBtn span { display:flex; align-items:center; justify-content:center; width:100%; height:100%; font-size:18px; line-height:1; transform:none; }
      #zoneCompareInline .zcJumpBtn.is-warning {
        border-color:color-mix(in srgb, #facc15 62%, rgba(255,255,255,.20));
        background:color-mix(in srgb, #facc15 12%, rgba(255,255,255,.03));
        color:#fde68a;
        box-shadow:0 0 0 1px color-mix(in srgb, #facc15 20%, transparent);
      }
      #zoneCompareInline .zcJumpBtn.is-warning:hover,
      #zoneCompareInline .zcJumpBtn.is-warning:focus-visible {
        border-color:color-mix(in srgb, #facc15 80%, rgba(255,255,255,.24));
        background:color-mix(in srgb, #facc15 18%, rgba(255,255,255,.05));
        color:#fef3c7;
      }
      #zoneCompareInline .zcAct { display:flex; align-items:flex-end; justify-content:flex-end; gap:10px; flex-wrap:nowrap; align-self:end; min-width:248px; padding-bottom:2px; }
      #zoneCompareInline .zcAct .simBtn { flex:0 0 140px; min-width:140px; height:42px; padding-inline:18px; }
      #zoneCompareInline .zcAct .miniBtn { flex:0 0 104px; min-width:104px; height:36px; padding-inline:16px; }
      #zoneCompareInline .zcAct > button { align-self:flex-end; }
      #zoneCompareInline .zcAct .miniBtn.zcResetArmed { border-color:rgba(248,113,113,.8); color:#fecaca; background:rgba(127,29,29,.25); font-size:11px; letter-spacing:.01em; transform:scale(.97); transform-origin:center; }
      #zoneCompareInline .zcStatus { margin-top:8px; }
      #zoneCompareInline .zcStatus.zcError { color:#ef4444; }
      #zoneCompareInline .lootOverrideSection {
        max-width:var(--maxw);
        margin:14px auto 0;
        background:
          linear-gradient(180deg, rgba(255,255,255,.035) 0%, rgba(255,255,255,.015) 100%);
        border:1px solid rgba(255,255,255,.10);
        border-radius:18px;
        box-shadow:0 10px 30px rgba(0,0,0,.18);
        padding:14px 16px;
      }
      #zoneCompareInline .lootOverrideSection .row { margin-top:10px; }
      #zoneCompareInline .lootOverrideSection > .row.spread:first-child { margin-top:0; }
      #zoneCompareInline .lootOverrideFilterField { flex:1 1 420px; min-width:220px; margin-top:0; }
      #zoneCompareInline .lootOverrideFilterField label { display:block; }
      #zoneCompareInline .lootOverrideList { max-height:260px; }
      #zoneCompareInline .zcWarn { color:#f59e0b; }
      #zoneCompareInline .zcWarnWrap {
        max-width:var(--maxw);
        margin:8px auto 0;
        border:1px solid rgba(239,68,68,.38);
        border-radius:10px;
        background:rgba(127,29,29,.18);
      }
      #zoneCompareInline .zcWarnToggle {
        width:100%;
        border:0;
        background:transparent;
        color:#fca5a5;
        padding:8px 10px;
        display:flex;
        align-items:center;
        gap:8px;
        font-size:12px;
        font-weight:700;
        cursor:pointer;
        text-align:left;
      }
      #zoneCompareInline .zcWarnCarrot {
        font-size:11px;
        line-height:1;
        transition:transform .16s ease;
      }
      #zoneCompareInline .zcWarnToggle[aria-expanded="true"] .zcWarnCarrot {
        transform:rotate(90deg);
      }
      #zoneCompareInline .zcWarnBody {
        color:#fecaca;
        font-size:12px;
        line-height:1.35;
        white-space:pre-line;
        padding:0 10px 10px;
      }
      @media (max-width:1280px) {
        #zoneCompareInline .zcGrid { gap:8px; }
        #zoneCompareInline .zcCard { padding:7px; min-width:0; }
        #zoneCompareInline .zcTierRow { grid-template-columns:minmax(0,1fr) 76px; gap:4px; }
        #zoneCompareInline .zcTierInputWrap { grid-template-columns:26px minmax(0,62px);gap:4px; }
        #zoneCompareInline .zcTierInput { min-width:0; padding:5px 2px; }
        #zoneCompareInline .zcLine { flex-wrap:wrap;gap:2px; }
        #zoneCompareInline .zcRange { margin-left:auto; }
        #zoneCompareInline .zcPill { grid-template-columns:1fr; border-radius:22px; }
        #zoneCompareInline .zcControlsGroup { width:100%; }
        #zoneCompareInline .zcInputRail { width:100%; max-width:none; }
        #zoneCompareInline .zcAct { justify-content:flex-end; }
      }
      @media (max-width:1060px) { #zoneCompareInline .zcGrid { grid-template-columns:repeat(3,minmax(0,1fr)); } }
      @media (max-width:760px) {
        #zoneCompareInline .zcGrid { grid-template-columns:1fr; }
        #zoneCompareInline .zcPill { grid-template-columns:1fr; border-radius:16px; }
        #zoneCompareInline .zcControlsGroup { width:100%; }
        #zoneCompareInline .zcInputRail { justify-content:flex-start; gap:12px; }
        #zoneCompareInline .zcBuffWrap, #zoneCompareInline .zcFoodWrap, #zoneCompareInline .zcScrollWrap { gap:6px; width:100%; }
        #zoneCompareInline .zcFoodWrap .zcInput, #zoneCompareInline .zcBuffWrap .zcInput { width:100%; max-width:none; }
        #zoneCompareInline .zcScrollBox { width:100%; max-width:none; }
        #zoneCompareInline .zcOptionsWrap { justify-content:flex-start; }
        #zoneCompareInline .zcAct { justify-content:flex-start; flex-wrap:wrap; }
        #zoneCompareInline .zcAct .simBtn, #zoneCompareInline .zcAct .miniBtn { width:100%; min-width:0; }
      }
      html[data-theme="light"] #zoneCompareInline .zcCard { background:var(--surface-elev-1); border-color:var(--card-border-color); }
      html[data-theme="light"] #zoneCompareInline .zcAfter, html[data-theme="light"] #zoneCompareInline .zcTier { border-color:var(--neutral-border); }
      html[data-theme="light"] #zoneCompareInline .zcPill { background:rgba(255,255,255,.6); border-color:var(--neutral-border); }
      html[data-theme="light"] #zoneCompareInline .zcJumpBtn { border-color:var(--neutral-border); background:rgba(255,255,255,.72); color:rgba(31,41,55,.78); }
      html[data-theme="light"] #zoneCompareInline .zcJumpBtn:hover,
      html[data-theme="light"] #zoneCompareInline .zcJumpBtn:focus-visible { color:rgba(31,41,55,.96); }
      html[data-theme="light"] #zoneCompareInline .zcJumpBtn.is-warning {
        border-color:color-mix(in srgb, #d97706 58%, rgba(148,163,184,.35));
        background:color-mix(in srgb, #fef3c7 78%, white 22%);
        color:#b45309;
        box-shadow:0 0 0 1px color-mix(in srgb, #facc15 18%, transparent);
      }
      html[data-theme="light"] #zoneCompareInline .lootOverrideSection {
        background:rgba(255,255,255,.74);
        border-color:var(--card-border-color);
        box-shadow:0 10px 24px rgba(59,66,82,.08);
      }
      html[data-theme="light"] #zoneCompareInline .zcLine, html[data-theme="light"] #zoneCompareInline .zcAfter p, html[data-theme="light"] #zoneCompareInline .zcTierHead, html[data-theme="light"] #zoneCompareInline .zcLabel, html[data-theme="light"] #zoneCompareInline .zcInfo { color:rgba(31,41,55,.82); }
      html[data-theme="light"] #zoneCompareInline .zcLine span:last-child, html[data-theme="light"] #zoneCompareInline .zcProfit { color:rgba(31,41,55,.96); }
      html[data-theme="light"] #zoneCompareInline .zcRangeSep { color:rgba(31,41,55,.65); }
      html[data-theme="light"] #zoneCompareInline .zcInput { background:#fff; border-color:var(--neutral-border); color:rgba(31,41,55,.96); }
      html[data-theme="light"] #zoneCompareInline .zcInfoTip { background:var(--tooltip-bg); border-color:var(--tooltip-border); color:var(--tooltip-text); box-shadow:0 14px 34px var(--shadow-strong); }
      html[data-theme="light"] #zoneCompareInline .zcInfoTip::after { border-top-color:var(--tooltip-bg); }
      html[data-theme="light"] #zoneCompareInline .zcInfo[data-copy-planner="1"]:hover,
      html[data-theme="light"] #zoneCompareInline .zcInfo[data-copy-planner="1"]:focus-visible,
      html[data-theme="light"] #zoneCompareInline .zcInfo[data-copy-planner="1"].is-open {
        border-color: color-mix(in srgb, #2563eb 60%, rgba(31,41,55,.24));
        background: color-mix(in srgb, #60a5fa 14%, rgba(255,255,255,.92));
        color: #2563eb;
        box-shadow:
          inset 0 0 0 1px color-mix(in srgb, #60a5fa 26%, transparent),
          0 8px 18px rgba(37, 99, 235, 0.12);
      }
      html[data-theme="light"] #zoneCompareInline .zcAct .miniBtn.zcResetArmed { border-color:rgba(220,38,38,.6); color:#991b1b; background:rgba(254,202,202,.55); font-size:11px; }
      html[data-theme="light"] #zoneCompareInline .zcTierRow.zcBestRow { border-color:rgba(202,138,4,.92); background:rgba(250,204,21,.18); box-shadow:inset 0 0 0 1px rgba(202,138,4,.24); }
      html[data-theme="light"] #zoneCompareInline .zcWarnWrap { border-color:rgba(220,38,38,.35); background:rgba(254,226,226,.75); }
      html[data-theme="light"] #zoneCompareInline .zcWarnToggle { color:#b91c1c; }
      html[data-theme="light"] #zoneCompareInline .zcWarnBody { color:#7f1d1d; }
    `;
    document.head.appendChild(style);
  }

  function cardHtml(zone) {
    const chestProfitTip = t(
      "ui.afterKeyPricesTip",
      "Estimated chest value after key costs.\nNormal subtracts entry and chest key costs.\nRefined subtracts chest key cost only.\nRange shows lower and higher market outcomes."
    );
    const tierRows = TIERS.map((tier) => `
      <div class="zcTierRow" data-zone="${zone.key}" data-tier="${tier}">
        <div class="zcTierInputWrap">
          <span class="zcTag">${tier}</span>
          <input id="zcMin-${zone.key}-${tier}" class="zcInput zcTierInput" type="text" inputmode="decimal" maxlength="4" placeholder="${getMinutesPlaceholderText()}" aria-label="${tf("aria.zoneCompareClearMinutes", "{zone} {tier} clear minutes", { zone: zone.title, tier })}" />
        </div>
        <div class="zcProfitWrap">
          <span id="zcProfit-${zone.key}-${tier}" class="zcProfit">-</span>
          <button id="zcTip-${zone.key}-${tier}" class="zcInfo" type="button" aria-label="${tf("aria.zoneCompareDetails", "{zone} {tier} details", { zone: zone.title, tier })}" aria-expanded="false">
            <span class="zcInfoGlyph zcInfoCopyGlyph" aria-hidden="true"></span>
            <span class="zcInfoTip" role="tooltip" hidden></span>
          </button>
        </div>
      </div>
    `).join("");

    return `
      <article class="zcCard" data-zone="${zone.key}" style="--zc-accent:${zone.accent};">
        <header class="zcHead">
          <img src="${zone.icon}" alt="" loading="lazy" onerror="this.style.display='none'" />
          <h4>${zone.title}</h4>
        </header>
        <section class="zcAfter">
          <div class="zcAfterHead">
            <p>${t("ui.afterKeyPrices", "Chest Profit")}</p>
            <button class="zcInfo has-tip" type="button" aria-label="${escAttr(t("ui.afterKeyPricesAria", "Chest profit explanation"))}" aria-expanded="false">
              <span class="zcInfoGlyph" aria-hidden="true">i</span>
              <span class="zcInfoTip" role="tooltip">${escText(chestProfitTip)}</span>
            </button>
          </div>
          <div class="zcLine">
            <span>${t("ui.normal", "Normal")}</span>
            <span class="zcRange">
              <span id="zcAfterNLow-${zone.key}" class="zcRangeSide">-</span>
              <span class="zcRangeSep">-</span>
              <span id="zcAfterNHigh-${zone.key}" class="zcRangeSide">-</span>
            </span>
          </div>
          <div class="zcLine">
            <span>${t("ui.refined", "Refined")}</span>
            <span class="zcRange">
              <span id="zcAfterRLow-${zone.key}" class="zcRangeSide">-</span>
              <span class="zcRangeSep">-</span>
              <span id="zcAfterRHigh-${zone.key}" class="zcRangeSide">-</span>
            </span>
          </div>
        </section>
        <section class="zcTier">
          <div class="zcTierHead"><span>${t("ui.clearTime", "Clear Time")}</span><span>${t("ui.dailyProfit", "Daily Profit")}</span></div>
          ${tierRows}
        </section>
      </article>
    `;
  }

  function panelHtml(zones) {
    return `
      <div class="zcGrid">${zones.map(cardHtml).join("")}</div>
      <div class="zcPill">
        <div class="zcControlsGroup">
          <div class="zcInputRail">
            <div class="zcBuffWrap">
              <label class="zcLabel" for="zcBuff">${t("ui.combatBuffTitle", "Combat Buff")}</label>
              <input id="zcBuff" class="zcInput" type="text" inputmode="decimal" placeholder="20" />
            </div>
            <div class="zcFoodWrap">
              <label class="zcLabel" for="zcFood">${t("ui.consumablesDay", "Consumables / day")}</label>
              <input id="zcFood" class="zcInput" type="text" inputmode="decimal" placeholder="${t("ui.putNumberHere", "Put your number in here")}" />
            </div>
            <div class="zcScrollWrap">
              <label class="zcLabel" for="zcScrollCount">${t("ui.combatDropScrolls", "Combat drop scrolls")}</label>
              <div class="zcScrollBox is-empty" id="zcScrollBox">
                <img class="combatDropScrollIcon" src="./assets/Svg/Scroll_of_combat_drop.svg" alt="" loading="lazy" onerror="this.style.display='none'" />
                <input id="zcScrollCount" class="zcInput zcScrollInput" type="text" inputmode="numeric" spellcheck="false" autocomplete="off" value="" placeholder="${escAttr(t("ui.none", "None"))}" aria-label="${escAttr(t("ui.combatDropScrollCount", "Combat drop scroll count"))}" />
              </div>
            </div>
          </div>
          <div class="zcScrollHint" id="zcScrollHint" hidden></div>
          <div class="zcOptionsWrap">
            <div class="zcCheckWrap">
              <input id="zcLowDrop" class="modeTglInp" type="checkbox" />
              <label class="modeTgl zcCheck" for="zcLowDrop">
                <span class="modeTglBox" aria-hidden="true">
                  <svg width="12" height="10" viewBox="0 0 12 10"><polyline points="1.5 6 4.5 9 10.5 1"></polyline></svg>
                </span>
                <span class="modeTglText">${t("ui.removeOnePercentDrops", "Remove drops below 1%")}</span>
              </label>
            </div>
            <div class="zcCheckWrap">
              <input id="zcMirrorBackslot" class="modeTglInp" type="checkbox" />
              <label class="modeTgl zcCheck" for="zcMirrorBackslot">
                <span class="modeTglBox" aria-hidden="true">
                  <svg width="12" height="10" viewBox="0 0 12 10"><polyline points="1.5 6 4.5 9 10.5 1"></polyline></svg>
                </span>
                <span class="modeTglText">${t("ui.backSlotEqualsMirror", "Back Slot = Mirror")}</span>
              </label>
            </div>
            <div class="zcCheckWrap">
              <input id="zcKeyPlannerImport" class="modeTglInp" type="checkbox" />
              <label class="modeTgl zcCheck" for="zcKeyPlannerImport">
                <span class="modeTglBox" aria-hidden="true">
                  <svg width="12" height="10" viewBox="0 0 12 10"><polyline points="1.5 6 4.5 9 10.5 1"></polyline></svg>
                </span>
                <span class="modeTglText">${t("ui.zoneCompareKeyPlannerValues", "Key Planner Crafting Values")}</span>
              </label>
              <button id="zcKeyPlannerOpenBtn" class="zcJumpBtn tipHost keyImportTip" type="button" data-tip="" aria-label="${escAttr(t("ui.openKeysTab", "Open Keys tab"))}" title="${escAttr(t("ui.openKeysTab", "Open Keys tab"))}">
                <span aria-hidden="true">↗</span>
              </button>
            </div>
          </div>
        </div>
        <div class="zcAct">
          <button id="zcReset" class="miniBtn" type="button">${t("ui.reset", "Reset")}</button>
          <button id="zcCalc" class="simBtn" type="button">${t("ui.calculate", "Calculate")}</button>
        </div>
      </div>
      <section id="zcLootOverrideSection" class="lootOverrideSection">
        <div class="row spread">
          <div>
            <div class="muted small">${t("ui.manualLootPrices", "Manual loot prices")}</div>
            <div class="muted small">${t("ui.overrideDropValues", "Override specific drop values used for EV calculations.")}</div>
          </div>
          <div class="checkSlide tipHost" id="zcManualLootToggleHost" data-tip="">
            <input type="checkbox" id="zcManualLootToggle" />
            <label for="zcManualLootToggle" aria-label="${t("aria.manualLootToggle", "Manual loot prices toggle")}"></label>
          </div>
        </div>
        <div class="lootOverrideControls">
          <div class="row spread">
            <div class="field lootOverrideFilterField">
              <label for="zcManualLootFilter">${t("ui.filterItems", "Filter items")}</label>
              <input id="zcManualLootFilter" type="text" inputmode="search" placeholder="${t("ui.typeToSearch", "Type to search...")}" />
            </div>
            <button class="ghostBtn tipHost" type="button" id="zcLootOverrideResetBtn" data-tip="${t("ui.officialApiPrices", "Current API Prices")}">${t("ui.resetLootPrices", "Reset Loot Prices")}</button>
          </div>
          <div class="fieldHint muted small" id="zcLootOverrideHint">
            ${t("ui.pricesShownMarket", "Prices shown are current market values (placeholder). Enter a value to override. Leave blank to use the market.")}
          </div>
        </div>
        <div class="lootOverrideList" id="zcLootOverrideList" role="list"></div>
      </section>
      <div id="zcStatus" class="zcStatus muted small" role="status" aria-live="polite" aria-atomic="true">${t("ui.enterTierClearThenCalc", "Enter any tier clear times, then Calculate.")}</div>
      <div id="zcWarnWrap" class="zcWarnWrap" hidden>
        <button id="zcWarnToggle" class="zcWarnToggle" type="button" aria-expanded="false">
          <span class="zcWarnCarrot">&#9656;</span>
          <span>${t("ui.apiWarnings", "API warnings")}</span>
        </button>
        <div id="zcWarnBody" class="zcWarnBody" hidden></div>
      </div>
    `;
  }

  function byId(id) {
    return document.getElementById(id);
  }

  function fmtCoins(v) {
    if (!Number.isFinite(v)) return "-";
    const shared = getNumberShared();
    const abs = Math.abs(v);
    let compact = "";
    if (shared && typeof shared.formatCoinsCompact === "function") {
      compact = String(shared.formatCoinsCompact(abs) || "").replace(/^-+/, "");
    } else if (abs >= 1e9) {
      compact = `${(abs / 1e9).toFixed(1).replace(/\\.0$/, "")}b`;
    } else if (abs >= 1e6) {
      compact = `${(abs / 1e6).toFixed(1).replace(/\\.0$/, "")}m`;
    } else if (abs >= 1e3) {
      compact = `${(abs / 1e3).toFixed(1).replace(/\\.0$/, "")}k`;
    } else {
      compact = `${Math.round(abs).toLocaleString()}`;
    }
    if (v < 0) return `(-${compact})`;
    return compact;
  }

  function fmtPlanMinutes(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return "-";
    const rounded = Math.round(n * 10) / 10;
    return Number.isInteger(rounded) ? String(Math.round(rounded)) : rounded.toFixed(1).replace(/\.0$/, "");
  }

  function fmtExpectedChestBonus(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return "0";
    return n.toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
  }

  function previewScrollMinutes(minutes = [], maxItems = 4) {
    if (!Array.isArray(minutes) || !minutes.length) return "";
    return minutes.slice(0, maxItems).map((minute) => `${fmtPlanMinutes(minute)}m`).join(", ");
  }

  function updateScrollHint() {
    const hint = byId("zcScrollHint");
    if (!hint) return;
    if (!state.scrollEnabled) {
      hint.textContent = "";
      hint.hidden = true;
      return;
    }
    const count = Math.max(1, Number(state.scrollCount) || 1);
    hint.textContent = tf(
      "ui.combatDropScrollHintCompareReady",
      "{count} scrolls ready. Each tier tooltip shows the best first activation timing.",
      {
        count: String(count),
      }
    );
    hint.hidden = false;
  }

  function parseMinutes(raw) {
    const shared = getPlayerInputShared();
    if (shared && typeof shared.parsePositiveMinutes === "function") return shared.parsePositiveMinutes(raw);
    const txt = asText(raw);
    const num = txt === "" ? NaN : Number(txt);
    return { num, ok: Number.isFinite(num) && num > 0 };
  }

  function normalizeFoodInput(raw) {
    const shared = getNumberShared();
    if (shared && typeof shared.normalizeFoodPerDayInput === "function") {
      return shared.normalizeFoodPerDayInput(raw);
    }
    if (raw == null) return "";
    const text = asText(raw);
    if (!text) return "";
    const cleaned = text
      .replace(/\$/g, "")
      .replace(/\s+/g, "")
      .replace(/,/g, "")
      .toLowerCase();
    const match = cleaned.match(/^(\d+(\.\d+)?)([km])?$/);
    if (!match) return text;
    const base = Number(match[1]);
    if (!Number.isFinite(base)) return text;
    const suffix = match[3] || "";
    if (!suffix) {
      if (base >= 1 && base <= 99) return `${match[1]}m`;
      if (base >= 100 && base <= 9999) return `${match[1]}k`;
    }
    return cleaned;
  }

  function getActiveApiSource() {
    const api = window.DungeonAPI || null;
    return String((api?.getActiveApiSource?.() || api?.getPricingModel?.() || "official"));
  }

  async function openKeysPlannerFromZoneCompare() {
    try {
      await window.KeysInline?.ensurePlannerOpen?.();
    } catch (_) { }
    const toggle = byId("keysToggle");
    if (toggle && !toggle.checked) {
      toggle.checked = true;
      toggle.dispatchEvent(new Event("change", { bubbles: true }));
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

  function buildZoneKeyPlannerSummaryTooltip(imported) {
    const info = imported && typeof imported === "object" ? imported : {};
    const apiSource = String(info.apiSource || "").trim().toLowerCase() === "other"
      ? t("ui.mooket", "Mooket")
      : t("ui.official", "Official");
    const buyMode = String(info.buyMode || "").trim().toLowerCase() === "order"
      ? t("ui.order", "Order")
      : t("ui.instant", "Instant");
    const artisan = info.artisanEnabled === false
      ? t("ui.offShort", "Off")
      : t("ui.onShort", "On");
    const pouchEnabled = !!info.guzzlingPouchEnabled;
    const pouchLevel = Math.max(0, Math.floor(Number(info.guzzlingPouchLevel) || 0));
    const pouch = !pouchEnabled
      ? t("ui.offShort", "Off")
      : tf("ui.keysImportTooltipPouchOn", "On (+{level})", { level: pouchLevel });
    return [
      tf("ui.keysImportTooltipSource", "Source: {source}", { source: apiSource }),
      tf("ui.keysImportTooltipBuyMode", "Buy mode: {mode}", { mode: buyMode }),
      tf("ui.keysImportTooltipArtisan", "Artisan tea: {state}", { state: artisan }),
      tf("ui.keysImportTooltipPouch", "Guzzling pouch: {state}", { state: pouch }),
    ].join("\n");
  }

  async function refreshKeyPlannerImportActionState(zones = readZones()) {
    const btn = byId("zcKeyPlannerOpenBtn");
    if (!btn) return;
    const token = ++keyPlannerActionToken;
    let needsWarning = false;
    let tooltipText = "";
    const shared = getKeyPricingImportShared();
    const source = getActiveApiSource();
    const targetZones = Array.isArray(zones) && zones.length ? zones : readZones();
    if (!shared?.ensureImportedPricing && !shared?.getCachedImportedPricing) {
      if (state.keyPlannerImport) needsWarning = true;
      btn.dataset.tip = "";
      btn.classList.toggle("is-warning", needsWarning);
      return;
    }
    for (const zone of targetZones) {
      const imported = state.keyPlannerImport
        ? await shared.ensureImportedPricing?.(zone.key, { apiSource: source })
        : shared.getCachedImportedPricing?.(zone.key, { apiSource: source })
          || await shared.ensureImportedPricing?.(zone.key, { apiSource: source });
      if (token !== keyPlannerActionToken) return;
      if (!tooltipText) tooltipText = buildZoneKeyPlannerSummaryTooltip(imported);
      if (state.keyPlannerImport && (!imported?.ok || !hasPriceSet(imported))) {
        needsWarning = true;
      }
    }
    if (token !== keyPlannerActionToken) return;
    btn.dataset.tip = tooltipText;
    btn.classList.toggle("is-warning", needsWarning);
  }

  function parseFood(raw) {
    const shared = getNumberShared();
    if (shared && typeof shared.parseFoodPerDay === "function") return shared.parseFoodPerDay(raw);
    const n = Number(asText(raw));
    return Number.isFinite(n) ? n : null;
  }

  function parseCompact(raw) {
    const shared = getNumberShared();
    if (shared && typeof shared.parseCompactNumber === "function") return shared.parseCompactNumber(raw);
    const n = Number(asText(raw));
    return Number.isFinite(n) ? n : null;
  }

  function escAttr(v) {
    const escapeAttr = getTextShared()?.escapeAttr;
    if (typeof escapeAttr === "function") return escapeAttr(v);
    return String(v == null ? "" : v);
  }

  function escText(v) {
    const escapeHtml = getTextShared()?.escapeHtml;
    if (typeof escapeHtml === "function") return escapeHtml(v);
    return String(v == null ? "" : v);
  }

  function formatRange(low, high) {
    if (!Number.isFinite(low) || !Number.isFinite(high)) return "-";
    const a = Math.min(low, high);
    const b = Math.max(low, high);
    if (Math.abs(b - a) < 1) return fmtCoins(a);
    return `${fmtCoins(a)} - ${fmtCoins(b)}`;
  }

  function highlightNegativeTokens(text) {
    const src = String(text == null ? "" : text);
    let out = "";
    let i = 0;
    const re = /\((Saving|Wasting) [^()]+\)|\(-[^()]+\)/g;
    re.lastIndex = 0;
    let m = re.exec(src);
    while (m) {
      out += escText(src.slice(i, m.index));
      const cls = m[0].includes("(Saving ") ? "zcInfoTipPos" : "zcInfoTipNeg";
      out += `<span class="${cls}">${escText(m[0])}</span>`;
      i = m.index + m[0].length;
      m = re.exec(src);
    }
    out += escText(src.slice(i));
    return out;
  }

  function getApiBuySidePrice(zoneKey, source, priceKey) {
    const api = window.DungeonAPI || null;
    const prices = api?.getKeyPricesAB?.(zoneKey, source) || null;
    if (!prices || typeof prices !== "object") return null;
    if (priceKey === "entry") {
      return Number.isFinite(prices.entryAsk) ? prices.entryAsk : prices.entryBid;
    }
    if (priceKey === "chest") {
      return Number.isFinite(prices.chestKeyAsk) ? prices.chestKeyAsk : prices.chestKeyBid;
    }
    return null;
  }

  function formatDailySavingsSegment(label, craftPrice, buyPrice, count) {
    if (!Number.isFinite(craftPrice) || !Number.isFinite(buyPrice) || !Number.isFinite(count) || count <= 0) return "";
    const total = (buyPrice - craftPrice) * count;
    if (!Number.isFinite(total) || Math.abs(total) < 1) return "";
    const token = total > 0
      ? tf("ui.keysImportDeltaSaving", "Saving {value}", { value: fmtCoins(Math.abs(total)) })
      : tf("ui.keysImportDeltaWasting", "Wasting {value}", { value: fmtCoins(Math.abs(total)) });
    return `${label} (${token})`;
  }

  function setTierTip(tipBtn, lines) {
    if (!tipBtn) return;
    const tipBody = tipBtn.querySelector(".zcInfoTip");
    if (!tipBody) return;
    const list = Array.isArray(lines) ? lines.map((line) => String(line == null ? "" : line)) : [];
    const hasContent = list.some((line) => asText(line) !== "");
    if (!hasContent) {
      tipBody.innerHTML = "";
      tipBody.hidden = true;
      tipBtn.classList.remove("is-open");
      tipBtn.classList.remove("has-tip");
      tipBtn.setAttribute("aria-expanded", "false");
      delete tipBtn.dataset.copyPlanner;
      delete tipBtn.dataset.plannerImport;
      return;
    }
    tipBody.innerHTML = list.map((line) => highlightNegativeTokens(line)).join("\n");
    tipBody.hidden = false;
    tipBtn.classList.add("has-tip");
    if (!tipBtn.hasAttribute("aria-expanded")) tipBtn.setAttribute("aria-expanded", "false");
  }

  function setTierPlannerImport(tipBtn, payload) {
    if (!tipBtn) return;
    if (!payload || typeof payload !== "object") {
      delete tipBtn.dataset.copyPlanner;
      delete tipBtn.dataset.plannerImport;
      return;
    }
    try {
      tipBtn.dataset.copyPlanner = "1";
      tipBtn.dataset.plannerImport = JSON.stringify(payload);
    } catch (_) {
      delete tipBtn.dataset.copyPlanner;
      delete tipBtn.dataset.plannerImport;
    }
  }

  function getTierPlannerImport(tipBtn) {
    const raw = String(tipBtn?.dataset?.plannerImport || "").trim();
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function copyTierPlannerImport(payload) {
    const importer = window.KeysInline?.importPlannerPayload;
    if (typeof importer !== "function") return false;
    try {
      return importer(payload) !== false;
    } catch (_) {
      return false;
    }
  }

  function closeOpenInfoTips(root, exceptBtn = null) {
    if (!root) return;
    root.querySelectorAll(".zcInfo.is-open").forEach((btn) => {
      if (exceptBtn && btn === exceptBtn) return;
      btn.classList.remove("is-open");
      btn.setAttribute("aria-expanded", "false");
    });
  }

  function bindInfoTipInteractions(root) {
    if (!root || root.dataset.zcInfoTipsBound === "1") return;
    root.dataset.zcInfoTipsBound = "1";

    const placeTip = (event) => {
      const btn = event.target.closest?.(".zcInfo.has-tip");
      if (!btn) return;
      const box = btn.getBoundingClientRect();
      const center = box.left + box.width / 2;
      const width = document.documentElement.clientWidth;
      const pad = Math.min(width / 2, Math.min(210, innerWidth * 0.45) + 8);
      const target = Math.max(pad, Math.min(center, width - pad));
      btn.style.setProperty("--tip-offset", (target - center) + "px");
    };
    root.addEventListener("pointerover", placeTip);
    root.addEventListener("focusin", placeTip);

    root.addEventListener("click", (event) => {
      const btn = event.target instanceof Element ? event.target.closest(".zcInfo") : null;
      if (btn && root.contains(btn)) {
        if (!btn.classList.contains("has-tip")) return;
        event.preventDefault();
        const plannerImport = getTierPlannerImport(btn);
        const hoverCopyReady = plannerImport && typeof btn.matches === "function" && btn.matches(":hover");
        const shouldCopy = !!plannerImport && (btn.classList.contains("is-open") || hoverCopyReady);
        if (shouldCopy) {
          closeOpenInfoTips(root);
          copyTierPlannerImport(plannerImport);
          return;
        }
        const nextOpen = !btn.classList.contains("is-open");
        if (nextOpen) placeTip(event);
        closeOpenInfoTips(root, nextOpen ? btn : null);
        btn.classList.toggle("is-open", nextOpen);
        btn.setAttribute("aria-expanded", nextOpen ? "true" : "false");
        return;
      }
      closeOpenInfoTips(root);
    });

    root.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      closeOpenInfoTips(root);
    });
  }

  function taxRate() {
    const calc = window.DungeonCalculations || null;
    if (calc && typeof calc.getDefaultTaxRate === "function") {
      const t = Number(calc.getDefaultTaxRate());
      if (Number.isFinite(t)) return t;
    }
    const api = window.DungeonAPI || null;
    const pct = Number(api?.getDefaultTaxPct?.());
    return Number.isFinite(pct) ? pct / 100 : 0.04;
  }

  function setStatus(msg, isError = false) {
    const el = byId("zcStatus");
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle("zcError", !!isError);
  }

  function setNegClass(el, n) {
    if (!el) return;
    el.classList.remove("zcNeg", "zcProfitPos", "zcProfitNeg");
    el.style.removeProperty("color");
    if (!Number.isFinite(n)) return;
    if (n < 0) el.classList.add("zcNeg", "zcProfitNeg");
    else if (n > 0) el.classList.add("zcProfitPos");
  }

  function lerp(a, b, t) {
    return Math.round(a + (b - a) * t);
  }

  function setAfterKeySideColor(el, value, anchors) {
    if (!el) return;
    el.classList.remove("zcNeg");
    el.style.removeProperty("color");
    if (!Number.isFinite(value)) return;
    const posAnchor = Math.max(1, Number(anchors?.posMax) || 1);
    if (value < 0) {
      el.style.color = "rgb(239, 68, 68)";
      el.classList.add("zcNeg");
      return;
    }
    const t = Math.max(0, Math.min(1, value / posAnchor));
    const r = lerp(120, 34, t);
    const g = lerp(180, 197, t);
    const b = lerp(150, 94, t);
    el.style.color = `rgb(${r}, ${g}, ${b})`;
  }

  function computeAfterKeyAnchors(zoneOut) {
    let posMax = 0;
    let negMaxAbs = 0;
    for (const pair of zoneOut || []) {
      const z = pair?.z;
      if (!z || z.error) continue;
      const vals = [z.nLow, z.nHigh, z.rLow, z.rHigh];
      for (const v of vals) {
        if (!Number.isFinite(v)) continue;
        if (v > 0) posMax = Math.max(posMax, v);
        if (v < 0) negMaxAbs = Math.max(negMaxAbs, Math.abs(v));
      }
    }
    return { posMax: posMax || 1, negMaxAbs: negMaxAbs || 1 };
  }

  function setProfitScaleColor(el, profit, anchors) {
    if (!el) return;
    el.classList.remove("zcNeg", "zcProfitPos", "zcProfitNeg");
    el.style.removeProperty("color");
    if (!Number.isFinite(profit)) return;
    if (profit === 0) return;

    const posMax = Math.max(1, Number(anchors?.posMax) || 1);
    const negMaxAbs = Math.max(1, Number(anchors?.negMaxAbs) || 1);

    if (profit > 0) {
      const rawT = Math.max(0, Math.min(1, profit / posMax));
      const t = Math.pow(rawT, 2.05);
      const pct = Math.round(2 + (98 * t));
      el.style.color = `color-mix(in srgb, #22c55e ${pct}%, var(--title-color))`;
      el.classList.add("zcProfitPos");
      return;
    }

    const rawT = Math.max(0, Math.min(1, Math.abs(profit) / negMaxAbs));
    const t = Math.pow(rawT, 1.85);
    const pct = Math.round(3 + (97 * t));
    el.style.color = `color-mix(in srgb, #fb7185 ${pct}%, var(--title-color))`;
    el.classList.add("zcNeg", "zcProfitNeg");
  }

  function applyProfitScaleAndBest(zones) {
    const rows = [];
    let posMax = 0;
    let negMaxAbs = 0;
    let best = null;

    for (const zone of zones) {
      for (const tier of TIERS) {
        const rowEl = byId(`zcMin-${zone.key}-${tier}`)?.closest(".zcTierRow") || null;
        const pEl = byId(`zcProfit-${zone.key}-${tier}`);
        if (rowEl) rowEl.classList.remove("zcBestRow");
        if (!pEl) continue;

        const profitRaw = Number(pEl.dataset?.profit);
        if (!Number.isFinite(profitRaw)) {
          pEl.classList.remove("zcNeg", "zcProfitPos", "zcProfitNeg");
          pEl.style.removeProperty("color");
          continue;
        }
        if (profitRaw > 0) posMax = Math.max(posMax, profitRaw);
        if (profitRaw < 0) negMaxAbs = Math.max(negMaxAbs, Math.abs(profitRaw));

        const cell = { rowEl, pEl, profit: profitRaw };
        rows.push(cell);
        if (!best || profitRaw > best.profit) best = cell;
      }
    }

    const anchors = { posMax: posMax || 1, negMaxAbs: negMaxAbs || 1 };
    rows.forEach((r) => setProfitScaleColor(r.pEl, r.profit, anchors));
    if (best?.rowEl) best.rowEl.classList.add("zcBestRow");
  }

  function renderApiWarnings(list) {
    const wrap = byId("zcWarnWrap");
    const toggle = byId("zcWarnToggle");
    const body = byId("zcWarnBody");
    if (!wrap || !toggle || !body) return;

    const arr = Array.isArray(list)
      ? Array.from(new Set(list.map((x) => asText(x).trim()).filter(Boolean)))
      : [];
    apiWarnings = arr;

    if (!arr.length) {
      wrap.hidden = true;
      body.hidden = true;
      body.textContent = "";
      toggle.setAttribute("aria-expanded", "false");
      apiWarningsOpen = false;
      return;
    }

    wrap.hidden = false;
    body.textContent = arr.join("\n\n");
    const expanded = !!apiWarningsOpen;
    toggle.setAttribute("aria-expanded", expanded ? "true" : "false");
    body.hidden = !expanded;
  }

  function hasPriceSet(prices) {
    return prices &&
      Number.isFinite(prices.entryAsk) && prices.entryAsk >= 0 &&
      Number.isFinite(prices.entryBid) && prices.entryBid >= 0 &&
      Number.isFinite(prices.chestKeyAsk) && prices.chestKeyAsk >= 0 &&
      Number.isFinite(prices.chestKeyBid) && prices.chestKeyBid >= 0;
  }

  function labelForHrid(hrid) {
    try {
      const init = window.InitCharacterData || null;
      const detail = init?.itemDetailMap?.[hrid] || init?.itemMap?.[hrid] || init?.items?.[hrid] || null;
      const name = detail?.name || detail?.displayName || detail?.localizedName || "";
      if (name) return String(name);
    } catch (_) { }
    const tail = String(hrid || "").split("/").pop() || "";
    return tail ? tail.replaceAll("_", " ") : String(hrid || "");
  }

  function iconPathForHrid(hrid) {
    const shared = getItemHridShared();
    if (shared && typeof shared.iconPathFromHrid === "function") {
      return shared.iconPathFromHrid(hrid, "./assets/Svg/");
    }
    const id = String(hrid || "").split("/").pop() || "";
    if (!id) return "";
    const file = `${id[0].toUpperCase()}${id.slice(1)}.svg`;
    return `./assets/Svg/${encodeURIComponent(file).replace(/%2F/g, "/")}`;
  }

  function showWarningPop(msg) {
    try {
      if (typeof window.showToast === "function") {
        window.showToast(msg);
        return;
      }
    } catch (_) { }

    const toast = document.createElement("div");
    toast.className = "toast";
    toast.textContent = msg;
    document.body.appendChild(toast);
    window.setTimeout(() => { toast.remove(); }, 3400);
  }

  function extractAskBid(market, hrid) {
    const row = market?.[hrid] || null;
    const normalize = getMarketShared()?.normalizeAskBidQuote;
    if (typeof normalize === "function") return normalize(row);
    return { ask: null, bid: null };
  }

  async function buildManualLootRows(zones, source) {
    const api = window.DungeonAPI || null;
    const ev = window.DungeonChestEV || null;
    if (!api || !ev?.getDungeonChestItems) return [];

    const seen = new Map();
    for (const zone of zones) {
      const market = api.getMarketSlim?.(zone.key, source) || null;
      const mirrorAB = extractAskBid(market, MIRROR_HRID);
      const mirrorPrice = (Number.isFinite(mirrorAB.bid) && mirrorAB.bid >= 0)
        ? mirrorAB.bid
        : ((Number.isFinite(mirrorAB.ask) && mirrorAB.ask >= 0) ? mirrorAB.ask : NaN);
      let items = [];
      try {
        items = await ev.getDungeonChestItems(zone.key, market, "bid");
      } catch (_) {
        items = [];
      }

      for (const item of items || []) {
        const hrid = asText(item?.hrid);
        if (!hrid || hrid === "/items/coin") continue;
        let defaultPrice = readOptionalNonNegativeNumber(item?.defaultPrice);
        if (BACKSLOT_HRIDS.includes(hrid) && state.mirrorBackslot && Number.isFinite(mirrorPrice) && mirrorPrice >= 0) {
          defaultPrice = mirrorPrice;
        }
        const askPrice = readOptionalPositiveNumber(item?.askPrice);
        if (!seen.has(hrid)) {
          seen.set(hrid, {
            hrid,
            name: asText(item?.name) || labelForHrid(hrid),
            iconPath: item?.iconPath || iconPathForHrid(hrid),
            defaultPrice: defaultPrice != null ? defaultPrice : null,
            askPrice,
            sourceZones: [zone.key],
            placeholder: defaultPrice != null ? fmtCoins(defaultPrice) : "",
          });
        } else {
          const existing = seen.get(hrid);
          const hasExistingDefault = readOptionalNonNegativeNumber(existing.defaultPrice) != null;
          if (!hasExistingDefault && defaultPrice != null) {
            existing.defaultPrice = defaultPrice;
            existing.placeholder = fmtCoins(defaultPrice);
          }
          const hasExistingAsk = readOptionalPositiveNumber(existing.askPrice) != null;
          if (!hasExistingAsk && askPrice != null) existing.askPrice = askPrice;
          if (!Array.isArray(existing.sourceZones)) existing.sourceZones = [];
          if (!existing.sourceZones.includes(zone.key)) existing.sourceZones.push(zone.key);
        }
      }
    }
    return Array.from(seen.values()).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  }

  async function renderManualPanel(zones, source) {
    const section = byId("zcLootOverrideSection");
    const toggle = byId("zcManualLootToggle");
    const toggleHost = byId("zcManualLootToggleHost");
    const filter = byId("zcManualLootFilter");
    const resetBtn = byId("zcLootOverrideResetBtn");
    const hint = byId("zcLootOverrideHint");
    const list = byId("zcLootOverrideList");
    if (!section || !toggle || !filter || !resetBtn || !hint || !list) return;
    syncLocalLootOverrideState();

    toggle.checked = !!state.manualLoot;
    section.classList.toggle("isOn", !!state.manualLoot);
    if (toggleHost) {
      toggleHost.dataset.tip = state.manualLoot
        ? t("ui.manualLootEnabled", "Manual loot prices enabled.")
        : t("ui.enableManualLoot", "Enable manual loot prices.");
    }

    if (!state.manualLoot) {
      list.innerHTML = "";
      hint.textContent = t("ui.enableManualLootEdit", "Enable Manual loot prices to edit item values.");
      return;
    }

    const rows = await buildManualLootRows(zones, source);
    if (!rows.length) {
      list.innerHTML = "";
      hint.textContent = t("ui.refreshPricingDefaults", "Refresh pricing to load market defaults for these items.");
      return;
    }

    hint.textContent = t("ui.pricesShownMarket", "Prices shown are current market values (placeholder). Enter a value to override. Leave blank to use the market.");
    const q = asText(filter.value).toLowerCase();
    const filtered = q
      ? rows.filter((r) => String(r.name || "").toLowerCase().includes(q))
      : rows;

    if (!filtered.length) {
      list.innerHTML = `<div class="muted small">${escText(t("ui.noItemsMatchFilter", "No items match your filter."))}</div>`;
      return;
    }

    let normalizedAskLocks = false;
    list.innerHTML = filtered.map((r) => {
      const currentMode = getLootOverrideMode(state.manualOverrides?.[r.hrid]);
      const custom = getCustomLootOverrideValue(state.manualOverrides?.[r.hrid]);
      const hasCustom = Number.isFinite(custom);
      const isAskLocked = currentMode === "Ask";
      const storedAskPrice = (state.manualOverrides?.[r.hrid] && typeof state.manualOverrides[r.hrid] === "object" && currentMode === "Ask")
        ? readOptionalPositiveNumber(state.manualOverrides[r.hrid].price)
        : null;
      const askPrice = readOptionalPositiveNumber(r.askPrice) ?? storedAskPrice;
      if (isAskLocked && storedAskPrice == null && askPrice != null) {
        state.manualOverrides[r.hrid] = { mode: "Ask", price: Math.round(askPrice) };
        normalizedAskLocks = true;
      }
      const askText = askPrice != null ? fmtCoins(askPrice) : "";
      const cls = isAskLocked
        ? "lootOverrideRow isAskLocked"
        : (hasCustom ? "lootOverrideRow isCustom" : "lootOverrideRow isDefault");
      const askAttr = askPrice != null ? String(askPrice) : "";
      return `
        <div class="${cls}" data-hrid="${escAttr(r.hrid)}" data-ask-price="${escAttr(askAttr)}">
          <div class="lootOverrideIcon">${r.iconPath ? `<img src="${escAttr(r.iconPath)}" alt="" loading="lazy" onerror="this.style.display='none'">` : ""}</div>
          <div class="lootOverrideName" title="${escAttr(r.name)}">${escText(r.name)}</div>
          <div class="lootOverrideInputWrap">
            <button class="lootOverrideAskBtn tipHost" type="button" data-tip="${escAttr(t("ui.lockAskPriceTip", "Lock to\nAsk price"))}" title="" aria-label="${escAttr(t("ui.lockAskPrice", "Lock to Ask price"))}" aria-pressed="${isAskLocked ? "true" : "false"}"><span class="lootOverrideAskGlyph" aria-hidden="true"></span></button>
            <input type="text" inputmode="decimal" placeholder="${escAttr(isAskLocked ? (askText || t("ui.ask", "Ask")) : (r.placeholder || "-"))}" value="${escAttr(isAskLocked ? askText : (hasCustom ? String(custom) : ""))}" ${isAskLocked ? "disabled" : ""} aria-label="${escAttr(tf("ui.manualPriceAria", "{item} manual price", { item: r.name }))}" />
          </div>
          <button class="lootOverrideResetOne tipHost" data-tip="${t("ui.reset", "Reset")}" title="" aria-label="${t("ui.reset", "Reset")}">R</button>
        </div>
      `;
    }).join("");

    if (normalizedAskLocks) {
      persistState({ emitLootOverrides: true });
      return;
    }

    list.querySelectorAll(".lootOverrideRow").forEach((rowEl) => {
      const hrid = rowEl.getAttribute("data-hrid");
      const input = rowEl.querySelector("input");
      const askBtn = rowEl.querySelector(".lootOverrideAskBtn");
      const resetOne = rowEl.querySelector(".lootOverrideResetOne");
      if (!hrid || !input) return;

      const commit = () => {
        const raw = asText(input.value);
        if (!raw) {
          delete state.manualOverrides[hrid];
          rowEl.classList.remove("isCustom", "isInvalid");
          rowEl.classList.add("isDefault");
          persistState({ emitLootOverrides: true });
          return;
        }
        const n = parseCompact(raw);
        if (!Number.isFinite(n) || n < 0) {
          rowEl.classList.add("isInvalid");
          return;
        }
        rowEl.classList.remove("isInvalid", "isDefault");
        rowEl.classList.add("isCustom");
        state.manualOverrides[hrid] = { mode: "Custom", price: Math.round(n) };
        input.value = String(Math.round(n));
        persistState({ emitLootOverrides: true });
      };

      if (askBtn) {
        askBtn.disabled = getLootOverrideMode(state.manualOverrides?.[hrid]) !== "Ask" && !readOptionalPositiveNumber(rowEl.dataset.askPrice);
        if (askBtn.disabled) askBtn.dataset.tip = t("ui.missingQuote", "Missing");
        askBtn.addEventListener("click", (e) => {
          e.preventDefault();
          const rowAskPrice = readOptionalPositiveNumber(rowEl.getAttribute("data-ask-price"));
          const storedAskPrice = readOptionalPositiveNumber(state.manualOverrides?.[hrid]?.price);
          const nextAskPrice = rowAskPrice != null
            ? rowAskPrice
            : storedAskPrice;
          if (getLootOverrideMode(state.manualOverrides?.[hrid]) === "Ask") delete state.manualOverrides[hrid];
          else state.manualOverrides[hrid] = nextAskPrice != null
            ? { mode: "Ask", price: Math.round(nextAskPrice) }
            : { mode: "Ask" };
          persistState({ emitLootOverrides: true });
          void renderManualPanel(zones, source);
        });
      }

      input.addEventListener("blur", commit);
      input.addEventListener("change", commit);
      input.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;
        commit();
      });

        if (resetOne) {
          resetOne.addEventListener("click", (e) => {
            e.preventDefault();
            delete state.manualOverrides[hrid];
            persistState({ emitLootOverrides: true });
            void renderManualPanel(zones, source);
          });
        }
    });
  }

  function mergeOverrides(base, more) {
    const out = {};
    if (base && typeof base === "object") Object.assign(out, base);
    if (more && typeof more === "object") Object.assign(out, more);
    return out;
  }

  function buildBackslotPolicyOverrides(market, warnings, zoneTitle) {
    const out = {};
    let defaultPrice = 0;

    if (state.mirrorBackslot) {
      const mirrorAB = extractAskBid(market, MIRROR_HRID);
      const mirrorPrice = (Number.isFinite(mirrorAB.bid) && mirrorAB.bid >= 0)
        ? mirrorAB.bid
        : ((Number.isFinite(mirrorAB.ask) && mirrorAB.ask >= 0) ? mirrorAB.ask : NaN);
      if (Number.isFinite(mirrorPrice) && mirrorPrice >= 0) {
        defaultPrice = mirrorPrice;
      } else if (Array.isArray(warnings) && zoneTitle) {
        warnings.push(`${zoneTitle}: ${t("ui.mirrorPriceMissing", "mirror API price missing; back-slot mirror override skipped.")}`);
      }
    }

    BACKSLOT_HRIDS.forEach((hrid) => {
      out[hrid] = defaultPrice;
    });
    return out;
  }

  async function refreshZone(zoneKey, source) {
    const api = window.DungeonAPI || null;
    if (!api?.refreshPricesForDungeon) return { ok: false, error: t("ui.apiRefreshUnavailable", "API refresh unavailable.") };
    try {
      const result = await api.refreshPricesForDungeon(zoneKey, source, { silent: true, reason: "zone-compare" });
      if (result && result.ok === false) {
        return { ok: false, error: result.error || t("ui.apiRefreshFailedShort", "API refresh failed.") };
      }
      return { ok: true, error: "" };
    } catch (e) {
      return { ok: false, error: e?.message || t("ui.apiRefreshFailedShort", "API refresh failed.") };
    }
  }

  async function computeZone(zone, source, tRate, baseOverrides) {
    const api = window.DungeonAPI || null;
    const evApi = window.DungeonChestEV || null;
    if (!api || !evApi?.computeDungeonChestEV) return { error: t("ui.calcModulesNotReady", "Calculation modules are not ready.") };

    const warnings = [];
    const rawPrices = state.keyPlannerImport
      ? await getKeyPricingImportShared()?.ensureImportedPricing?.(zone.key, { apiSource: source })
      : await window.DungeonPricingStateShared.withCraftCosts(zone.key, api.getKeyPricesAB?.(zone.key, source), source);
    const pricing = window.DungeonPricingStateShared;
    const keys = pricing.estimateKeyPrices(zone.key, rawPrices, true);
    const prices = keys.prices;
    const market = api.getMarketSlim?.(zone.key, source) || null;
    if (!market) {
      warnings.push(`${zone.title}: ${t("ui.marketSnapshotMissing", "market snapshot is missing.")}`);
      return { error: t("ui.missingMarketSnapshot", "Missing market snapshot."), warnings };
    }

    try {
      const backslotPolicy = buildBackslotPolicyOverrides(market, warnings, zone.title);
      const overrides = mergeOverrides(backslotPolicy, baseOverrides);
      const evBid = await evApi.computeDungeonChestEV({ dungeonKey: zone.key, marketData: market, side: "bid", priceOverrides: overrides, removeLowDrops: state.lowDrop });
      const evAsk = await evApi.computeDungeonChestEV({ dungeonKey: zone.key, marketData: market, side: "ask", priceOverrides: overrides, removeLowDrops: state.lowDrop });

      // Chest ranges use both sides. Tier totals use bids and only the rewards earned.
      const hasRunes = ["T1", "T2"].some(tier => parseMinutes(state.minutes?.[zone.key]?.[tier] || "").ok);
      const notes = pricing.profitNotes(keys, evBid, evAsk, { refined: true, rune: hasRunes });
      if (notes.length) warnings.push("* " + zone.title + " — " + notes.join("\n"));
      const normalPartial = pricing.profitNotes(keys, evBid, evAsk, {}).length > 0;
      const refinedPartial = [rawPrices?.chestKeyAsk, rawPrices?.chestKeyBid].some(v => !Number.isFinite(v) || v < 0)
        || [evBid, evAsk].some(ev => ev.refinedValuedVia === "unpriced");

      const chestEvLow = Math.min(Number(evBid?.chestEv), Number(evAsk?.chestEv));
      const chestEvHigh = Math.max(Number(evBid?.chestEv), Number(evAsk?.chestEv));
      const refinedEvLow = Math.min(Number(evBid?.refinedChestEv), Number(evAsk?.refinedChestEv));
      const refinedEvHigh = Math.max(Number(evBid?.refinedChestEv), Number(evAsk?.refinedChestEv));
      const entryCostLow = Math.min(prices.entryAsk, prices.entryBid);
      const entryCostHigh = Math.max(prices.entryAsk, prices.entryBid);
      const chestKeyCostLow = Math.min(prices.chestKeyAsk, prices.chestKeyBid);
      const chestKeyCostHigh = Math.max(prices.chestKeyAsk, prices.chestKeyBid);
      const nLow = (chestEvLow * (1 - tRate)) + evBid.chestCoins * tRate - chestKeyCostHigh - entryCostHigh;
      const nHigh = (chestEvHigh * (1 - tRate)) + evBid.chestCoins * tRate - chestKeyCostLow - entryCostLow;
      const rLow = (refinedEvLow * (1 - tRate)) - chestKeyCostHigh;
      const rHigh = (refinedEvHigh * (1 - tRate)) - chestKeyCostLow;
      if (![nLow, nHigh, rLow, rHigh].every(Number.isFinite)) {
        warnings.push(`${zone.title}: ${t("ui.evInvalidValues", "EV response had invalid values.")}`);
        return { error: t("ui.unableComputeEv", "Unable to compute EV."), warnings };
      }

      return {
        error: "",
        warnings,
        normalPartial, refinedPartial,
        standardKeys: pricing.estimateKeyPrices(zone.key, rawPrices, false),
        prices,
        evBid,
        evAsk,
        nLow,
        nHigh,
        rLow,
        rHigh,
        lowCount: evBid.filteredRows,
      };
    } catch (_) {
      warnings.push(`${zone.title}: ${t("ui.evCalculationFailed", "EV calculation failed.")}`);
      return { error: t("ui.evCalculationFailedZone", "EV calculation failed for this zone."), warnings };
    }
  }

  function applyZoneAfter(zone, z, anchors) {
    const nLowEl = byId(`zcAfterNLow-${zone.key}`);
    const nHighEl = byId(`zcAfterNHigh-${zone.key}`);
    const rLowEl = byId(`zcAfterRLow-${zone.key}`);
    const rHighEl = byId(`zcAfterRHigh-${zone.key}`);
    if (!nLowEl || !nHighEl || !rLowEl || !rHighEl) return;
    if (z?.error) {
      [nLowEl, nHighEl, rLowEl, rHighEl].forEach((el) => {
        el.textContent = "-";
        el.classList.remove("zcNeg");
        el.style.removeProperty("color");
      });
      return;
    }
    nLowEl.textContent = fmtCoins(z.nLow);
    nHighEl.textContent = fmtCoins(z.nHigh) + (z.normalPartial ? "*" : "");
    rLowEl.textContent = fmtCoins(z.rLow);
    rHighEl.textContent = fmtCoins(z.rHigh) + (z.refinedPartial ? "*" : "");

    setAfterKeySideColor(nLowEl, z.nLow, anchors);
    setAfterKeySideColor(nHighEl, z.nHigh, anchors);
    setAfterKeySideColor(rLowEl, z.rLow, anchors);
    setAfterKeySideColor(rHighEl, z.rHigh, anchors);
  }

  function applyZoneTiers(zone, z, tRate, foodPerDay) {
    const calc = window.DungeonCalculations || null;
    if (!calc) return 0;
    let count = 0;
    for (const tier of TIERS) {
      const pEl = byId(`zcProfit-${zone.key}-${tier}`);
      const tip = byId(`zcTip-${zone.key}-${tier}`);
      const rowEl = byId(`zcMin-${zone.key}-${tier}`)?.closest(".zcTierRow") || null;
      if (!pEl || !tip) continue;
      pEl.textContent = "-";
      pEl.classList.remove("zcProfitPos", "zcProfitNeg", "zcNeg");
      pEl.style.removeProperty("color");
      delete pEl.dataset.profit;
      setTierTip(tip, null);
      if (rowEl) rowEl.classList.remove("zcBestRow");

      const parsed = parseMinutes(state.minutes?.[zone.key]?.[tier] || "");
      if (!parsed.ok) continue;
      if (z?.error) { pEl.textContent = t("ui.missingQuote","Missing"); continue; }

      const combatDropScrollCount = state.scrollEnabled ? Math.max(1, Number(state.scrollCount) || 1) : 0;
      const sim = calc.computeLootCountsFor24h({
        dungeonKey: zone.key,
        clearMinutes: parsed.num,
        buffTier: state.buff,
        tierKey: tier,
        combatDropScrollCount,
      });
      const range = calc.computeChestCenteredProfitRangeAfterTaxAndFood({
        chestCount: sim.chest,
        refinedCount: sim.refined,
        runeCount: sim.runeCount, runeBid: z.evBid?.runePrice, runeAsk: z.evAsk?.runePrice,
        chestCoins: z.evBid?.chestCoins,
        chestEvBid: z.evBid?.chestEv,
        chestEvAsk: z.evAsk?.chestEv,
        refinedEvBid: z.evBid?.refinedChestEv,
        refinedEvAsk: z.evAsk?.refinedChestEv,
        entryAsk: z.prices.entryAsk,
        entryBid: z.prices.entryBid,
        chestKeyAsk: z.prices.chestKeyAsk,
        chestKeyBid: z.prices.chestKeyBid,
        taxRate: tRate,
        foodPerDay,
      });
      const point = calc.computeChestCenteredProfitPointAfterTaxAndFood({
        chestCount: sim.chest,
        refinedCount: sim.refined,
        runeCount: sim.runeCount, runePrice: z.evBid?.runePrice,
        chestCoins: z.evBid?.chestCoins,
        chestEv: z.evBid?.chestEv,
        refinedEv: z.evBid?.refinedChestEv,
        entryPrice: z.prices.entryBid,
        chestKeyPrice: z.prices.chestKeyBid,
        taxRate: tRate,
        foodPerDay,
      });

      const profit = Number(point?.profit);
      if (Number.isFinite(profit)) {
        const notes = window.DungeonPricingStateShared.profitNotes(z.standardKeys, z.evBid, null, {
          refined: sim.refined > 0, rune: sim.runeCount > 0,
        });
        pEl.textContent = fmtCoins(profit) + (notes.length ? "*" : "");
        pEl.dataset.profit = String(profit);
      }
      const normalTotalLow = Number(sim.chest || 0) * Number(z.nLow);
      const normalTotalHigh = Number(sim.chest || 0) * Number(z.nHigh);
      const refinedTotalLow = Number(sim.refined || 0) * Number(z.rLow);
      const refinedTotalHigh = Number(sim.refined || 0) * Number(z.rHigh);
      const chestTotalLow = normalTotalLow + refinedTotalLow;
      const chestTotalHigh = normalTotalHigh + refinedTotalHigh;
      const profitLow = Number(range?.profitLow);
      const profitHigh = Number(range?.profitHigh);
      const tipSource = getActiveApiSource();
      const entrySavingsLine = state.keyPlannerImport && !z.standardKeys.notes.length
        ? formatDailySavingsSegment(
          t("ui.entryKey", "Entry Key"),
          Number(z.prices.entryBid),
          getApiBuySidePrice(zone.key, tipSource, "entry"),
          Number(sim.entry || 0)
        )
        : "";
      const chestSavingsLine = state.keyPlannerImport && !z.standardKeys.notes.length
        ? formatDailySavingsSegment(
          t("ui.chestKey", "Chest Key"),
          Number(z.prices?.chestKeyBid),
          getApiBuySidePrice(zone.key, tipSource, "chest"),
          Number(sim.chestKey || 0)
        )
        : "";
      const keySavingsLine = [entrySavingsLine, chestSavingsLine].filter(Boolean).join(" | ");
      const tipLines = [
        `${zone.title} ${tier}`,
        "",
        tf("ui.tipRunsEntryChestKeys", "Runs/day: {runs} | Entry: {entry} | Chest keys: {chestKeys}", {
          runs: Number(sim.runs || 0).toLocaleString(),
          entry: Number(sim.entry || 0).toLocaleString(),
          chestKeys: Number(sim.chestKey || 0).toLocaleString(),
        }),
        sim.runeCount ? [
          t("ui.rune","Purity Rune"),
          tf("ui.runeDaily","Avg/day: {qty}", {qty: Number(sim.runeCount.toFixed(2)) || "<0.01"}),
          tf("ui.runeNet","Net/day: {value}", {value: z.evBid?.runePrice == null
            ? t("ui.missingQuote","Missing") : fmtCoins(sim.runeCount * z.evBid.runePrice * (1-tRate))})
        ].join(" · ") : "",
        tf("ui.tipChestsRefined", "Chests: {chests} | Refined: {refined}", {
          chests: Number(sim.chest || 0).toLocaleString(),
          refined: Number(sim.refined || 0).toLocaleString(),
        }),
        keySavingsLine ? tf("ui.tipDailyKeySavings", "Key savings/day: {value}", { value: keySavingsLine }) : "",
        "",
        tf("ui.tipDailyRegularTotal", "Normal total/day: {range}", { range: formatRange(normalTotalLow, normalTotalHigh) }),
        tf("ui.tipDailyRefinedTotal", "Refined total/day: {range}", { range: formatRange(refinedTotalLow, refinedTotalHigh) }),
        tf("ui.tipDailyChestTotal", "Chest total/day: {range}", { range: formatRange(chestTotalLow, chestTotalHigh) }),
        "",
        tf("ui.tipProfitLow", "Low (Instant sell): {value}", { value: fmtCoins(profitLow) }),
        tf("ui.tipProfitHigh", "High (List sell): {value}", { value: fmtCoins(profitHigh) }),
        tf("ui.tipStandardExplained", "Standard view: {value} | instant sell @ bid, keys @ bid", { value: fmtCoins(profit) }),
      ];
      if (state.scrollEnabled && sim.scrollPlan?.coveredChestCount) {
        const scrollPlan = sim.scrollPlan;
        tipLines.splice(4, 0,
          "",
          tf("ui.tipCombatDropScrollStart", "Best time to start: {minutes} min into run 1", {
            minutes: fmtPlanMinutes(scrollPlan.startOffsetMinutes),
          }),
          tf("ui.tipCombatDropScrollCovered", "Total number of buffed runs: {count}", {
            count: String(scrollPlan.coveredChestCount),
          }),
          tf("ui.tipCombatDropScrollBonusChest", "Extra expected chests: {value}", {
            value: fmtExpectedChestBonus(sim.scrollExtraExpectedChest),
          }),
          tf("ui.tipCombatDropScrollBonusRefined", "Extra expected refined: {value}", {
            value: fmtExpectedChestBonus(sim.scrollExtraExpectedRefined),
          })
        );
      }
      setTierTip(tip, tipLines);
      setTierPlannerImport(tip, {
        source: "zone_compare",
        uiKey: zone.key,
        tier,
        selectedType: "chest",
        entryCount: Number(sim.entry || 0),
        chestCount: Number(sim.chestKey || 0),
        targetCount: Number(sim.chestKey || 0),
        savedAt: Date.now(),
      });
      count += 1;
    }
    return count;
  }

  async function calculateAll(zones, opts = {}) {
    const btn = byId("zcCalc");
    const api = window.DungeonAPI || null;
    const calc = window.DungeonCalculations || null;
    const ev = window.DungeonChestEV || null;
    if (!btn) return;
    if (!api || !calc || !ev?.computeDungeonChestEV) {
      setStatus(t("ui.calculationDependenciesMissing", "Calculation dependencies are not loaded."), true);
      return;
    }

    const token = ++calcRunToken;
    btn.disabled = true;
    const prev = btn.textContent;
    btn.textContent = t("ui.calculating", "Calculating...");

    try {
      const source = String(api.getActiveApiSource?.() || api.getPricingModel?.() || "official");
      const tRate = taxRate();
      const food = parseFood(state.food);
      const foodPerDay = Number.isFinite(food) ? food : 0;

      const refreshPrices = opts.refreshPrices !== false;
      let refreshResults = zones.map(() => ({ ok: true, error: "" }));
      if (refreshPrices) {
        setStatus(t("ui.refreshingPricesAllZones", "Refreshing prices for all zones..."));
        if (typeof api.refreshPricesForAllDungeons === "function") {
          const bulk = await api.refreshPricesForAllDungeons(source, { silent: true, reason: "zone-compare" });
          refreshResults = zones.map((z) => {
            const result = bulk?.[z.key];
            if (!result) return { ok: false, error: t("ui.apiRefreshUnavailable", "API refresh unavailable.") };
            if (result.ok === false) return { ok: false, error: result.error || t("ui.apiRefreshFailedShort", "API refresh failed.") };
            return { ok: true, error: "" };
          });
        } else {
          refreshResults = await Promise.all(zones.map((z) => refreshZone(z.key, source)));
        }
      }
      if (token !== calcRunToken) return;

      setStatus(tf("ui.calculatingTierComparisons", "Calculating {count} tier comparisons...", {count: zones.length * TIERS.length}));
      const sharedLootState = syncLocalLootOverrideState();
      const baseOverrides = sharedLootState.manualLoot ? (sharedLootState.manualOverrides || null) : null;

      let tierCount = 0;
      let zoneErrors = 0;
      let lowCount = 0;
      const warnings = [];
      refreshResults.forEach((r, i) => {
        if (!r?.ok) warnings.push(`${zones[i]?.title || t("ui.zone", "Zone")}: ${r?.error || t("ui.apiRefreshFailedShort", "API refresh failed.")}`);
      });
      const zoneOut = await Promise.all(zones.map(async (zone) => {
        const z = await computeZone(zone, source, tRate, baseOverrides);
        return { zone, z };
      }));
      if (token !== calcRunToken) return;

      zoneOut.forEach(({ z }) => {
        if (z?.error) zoneErrors += 1;
        if (Number.isFinite(z?.lowCount)) lowCount += z.lowCount;
        if (Array.isArray(z?.warnings)) warnings.push(...z.warnings);
      });

      const anchors = computeAfterKeyAnchors(zoneOut);
      for (const row of zoneOut) {
        applyZoneAfter(row.zone, row.z, anchors);
        tierCount += applyZoneTiers(row.zone, row.z, tRate, foodPerDay);
      }
      applyProfitScaleAndBest(zones);

      const uniqueWarnings = Array.from(new Set(warnings.map((x) => asText(x).trim()).filter(Boolean)));
      if (!apiWarnings.length && uniqueWarnings.length) apiWarningsOpen = true;
      renderApiWarnings(uniqueWarnings);
      const firstWarn = uniqueWarnings.length
        ? tf("ui.apiPriceWarningPrefix", "API price warning: {warning}", { warning: uniqueWarnings[0] })
        : "";
      if (uniqueWarnings.length && !uniqueWarnings[0].startsWith("* ")) showWarningPop(firstWarn);

      if (tierCount <= 0) {
        if (uniqueWarnings.length && !uniqueWarnings[0].startsWith("* ")) {
          setStatus(`${firstWarn} ${t("ui.addTierMinutesThenCalc", "Add one or more tier minutes, then Calculate.")}`, true);
        } else {
          setStatus(t("ui.noValidClearTimes", "No valid clear times entered. Add one or more tier minutes, then Calculate."), true);
        }
        return;
      }
      const warn = zoneErrors > 0 ? tf("ui.zoneMissingDataCount", " {count} zone(s) had missing data.", { count: zoneErrors }) : "";
      const low = state.lowDrop ? tf("ui.lowChanceItemsZeroedCount", " {count} low-chance items were zeroed.", { count: lowCount }) : "";
      const warnNote = uniqueWarnings.length ? tf("ui.apiWarningsCount", " {count} API warning(s).", { count: uniqueWarnings.length }) : "";
      setStatus(tf("ui.calculationComplete", "Calculation complete: {count} tier result(s) updated.{warn}{low}{warnNote}", {
        count: tierCount,
        warn,
        low,
        warnNote,
      }));
    } catch (err) {
      setStatus(err?.message || t("ui.zoneComparisonFailed", "Zone comparison calculation failed."), true);
    } finally {
      if (token === calcRunToken) {
        btn.disabled = false;
        btn.textContent = prev || t("ui.calculate", "Calculate");
      }
    }
  }

  function syncInputs(zones) {
    const buff = byId("zcBuff");
    const food = byId("zcFood");
    const scrollCount = byId("zcScrollCount");
    const scrollBox = byId("zcScrollBox");
    const low = byId("zcLowDrop");
    const mirror = byId("zcMirrorBackslot");
    const keyPlanner = byId("zcKeyPlannerImport");
    const manual = byId("zcManualLootToggle");

    if (buff) buff.value = String(clampBuff(state.buff));
    if (food) food.value = asText(state.food || "");
    if (scrollCount) {
      scrollCount.value = state.scrollEnabled ? String(Math.max(1, Number(state.scrollCount) || 1)) : "";
    }
    if (scrollBox) {
      scrollBox.classList.toggle("is-empty", !state.scrollEnabled);
    }
    if (low) low.checked = !!state.lowDrop;
    if (mirror) mirror.checked = !!state.mirrorBackslot;
    if (keyPlanner) keyPlanner.checked = !!state.keyPlannerImport;
    if (manual) manual.checked = !!state.manualLoot;

    zones.forEach((z) => {
      ensureZoneState(z.key);
      TIERS.forEach((tier) => {
        const el = byId(`zcMin-${z.key}-${tier}`);
        if (el) el.value = asText(state.minutes[z.key][tier] || "");
      });
    });
    updateScrollHint();
  }

  function resetAllInputs(zones, source = "") {
    state.buff = 20;
    state.food = "10m";
    state.scrollEnabled = false;
    state.scrollCount = 1;
    state.lowDrop = false;
    state.mirrorBackslot = false;
    state.keyPlannerImport = false;
    state.manualLoot = false;
    zones.forEach((z) => {
      ensureZoneState(z.key);
      TIERS.forEach((tier) => {
        state.minutes[z.key][tier] = "";
        const inp = byId(`zcMin-${z.key}-${tier}`);
        if (inp) inp.value = "";
        const pEl = byId(`zcProfit-${z.key}-${tier}`);
        const rowEl = byId(`zcMin-${z.key}-${tier}`)?.closest(".zcTierRow") || null;
        if (pEl) {
          pEl.textContent = "-";
          pEl.classList.remove("zcProfitPos", "zcProfitNeg", "zcNeg");
          pEl.style.removeProperty("color");
          delete pEl.dataset.profit;
        }
        if (rowEl) rowEl.classList.remove("zcBestRow");
        const tip = byId(`zcTip-${z.key}-${tier}`);
        if (tip) setTierTip(tip, null);
      });
    });
    const buffEl = byId("zcBuff");
    if (buffEl) buffEl.value = "20";
    const foodEl = byId("zcFood");
    if (foodEl) foodEl.value = "10m";
    const scrollCountEl = byId("zcScrollCount");
    const scrollBoxEl = byId("zcScrollBox");
    if (scrollCountEl) {
      scrollCountEl.value = "";
    }
    if (scrollBoxEl) {
      scrollBoxEl.classList.add("is-empty");
    }
    const lowEl = byId("zcLowDrop");
    if (lowEl) lowEl.checked = false;
    const mirrorEl = byId("zcMirrorBackslot");
    if (mirrorEl) mirrorEl.checked = false;
    const keyPlannerEl = byId("zcKeyPlannerImport");
    if (keyPlannerEl) keyPlannerEl.checked = false;
    const manualEl = byId("zcManualLootToggle");
    if (manualEl) manualEl.checked = false;
    clearSharedRunTimingState();
    persistState({ emitLootOverrides: true, emitCombatDropScroll: true });
    renderApiWarnings([]);
    if (source) void renderManualPanel(zones, source);
    void refreshKeyPlannerImportActionState(zones);
    setStatus(t("ui.clearedZoneCompareInputs", "Cleared zone compare inputs."));
  }

  function bindEvents(zones) {
    const panel = byId("zoneCompareInline");
    const buff = byId("zcBuff");
    const food = byId("zcFood");
    const scrollCount = byId("zcScrollCount");
    const scrollBox = byId("zcScrollBox");
    const low = byId("zcLowDrop");
    const mirror = byId("zcMirrorBackslot");
    const keyPlanner = byId("zcKeyPlannerImport");
    const manual = byId("zcManualLootToggle");
    const manualFilter = byId("zcManualLootFilter");
    const manualReset = byId("zcLootOverrideResetBtn");
    const warnToggle = byId("zcWarnToggle");
    const calc = byId("zcCalc");
    const reset = byId("zcReset");
    const keyPlannerOpenBtn = byId("zcKeyPlannerOpenBtn");
    const source = getActiveApiSource();
    bindInfoTipInteractions(panel);
    const zoneIndexByKey = new Map(zones.map((z, i) => [z.key, i]));
    const tierIndexByKey = new Map(TIERS.map((t, i) => [t, i]));
    const focusTierInput = (zoneIdx, tierIdx) => {
      if (zoneIdx < 0 || zoneIdx >= zones.length) return;
      if (tierIdx < 0 || tierIdx >= TIERS.length) return;
      const target = byId(`zcMin-${zones[zoneIdx].key}-${TIERS[tierIdx]}`);
      if (!target) return;
      target.focus();
      target.select?.();
    };

    if (buff) {
      const commit = () => {
        const raw = asText(buff.value);
        const n = Number(raw);
        state.buff = Number.isFinite(n) ? clampBuff(n) : 20;
        buff.value = String(state.buff);
        persistState();
      };
      buff.addEventListener("change", commit);
      buff.addEventListener("blur", commit);
      buff.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;
        commit();
        void calculateAll(zones);
      });
    }

    if (food) {
      const commitLive = () => {
        state.food = asText(food.value);
        persistState();
      };
      const commitNormalized = () => {
        const normalized = getNumberShared().committedFood(food.value);
        state.food = normalized;
        if (String(food.value || "").trim() !== normalized) food.value = normalized;
        persistState();
      };
      food.addEventListener("input", commitLive);
      food.addEventListener("change", commitNormalized);
      food.addEventListener("blur", commitNormalized);
      food.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;
        commitNormalized();
        void calculateAll(zones);
      });
    }

    if (scrollCount) {
      if (scrollBox) {
        scrollBox.addEventListener("click", () => {
          scrollCount.focus();
        });
      }
      const normalizeScrollDraft = (raw) => {
        const digits = String(raw == null ? "" : raw).replace(/[^\d]/g, "");
        if (!digits) return { enabled: false, count: 1 };
        const numeric = Number(digits);
        if (!Number.isFinite(numeric) || numeric <= 0) return { enabled: false, count: 1 };
        return { enabled: true, count: clampCombatDropScrollCount(digits).num };
      };
      const commitLive = () => {
        const draft = normalizeScrollDraft(scrollCount.value || "");
        state.scrollEnabled = draft.enabled;
        state.scrollCount = draft.count;
        scrollCount.value = draft.enabled ? String(draft.count) : "";
        if (scrollBox) scrollBox.classList.toggle("is-empty", !draft.enabled);
        persistSharedCombatDropScrollState();
        updateScrollHint();
        syncInputs([]);
      };
      const commitNormalized = () => {
        const draft = normalizeScrollDraft(scrollCount.value || "");
        state.scrollEnabled = draft.enabled;
        state.scrollCount = draft.count;
        scrollCount.value = draft.enabled ? String(draft.count) : "";
        if (scrollBox) scrollBox.classList.toggle("is-empty", !draft.enabled);
        persistState({ emitCombatDropScroll: true });
        syncInputs([]);
      };
      scrollCount.addEventListener("focus", () => {
        scrollCount.select?.();
      });
      scrollCount.addEventListener("input", commitLive);
      scrollCount.addEventListener("change", commitNormalized);
      scrollCount.addEventListener("blur", commitNormalized);
      scrollCount.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;
        commitNormalized();
        void calculateAll(zones);
      });
    }

    if (low) {
      low.addEventListener("change", () => {
        state.lowDrop = !!low.checked;
        persistState();
      });
    }

    if (mirror) {
      mirror.addEventListener("change", () => {
        state.mirrorBackslot = !!mirror.checked;
        persistState();
        void renderManualPanel(zones, source);
      });
    }

    if (keyPlanner) {
      keyPlanner.addEventListener("change", () => {
        state.keyPlannerImport = !!keyPlanner.checked;
        persistState();
        void refreshKeyPlannerImportActionState(zones);
        const hasAnyMinutes = zones.some((zone) => TIERS.some((tier) => asText(state?.minutes?.[zone.key]?.[tier]).trim() !== ""));
        if (hasAnyMinutes) void calculateAll(zones, { refreshPrices: false });
      });
    }

    if (keyPlannerOpenBtn) {
      keyPlannerOpenBtn.addEventListener("click", async (event) => {
        event.preventDefault();
        event.stopPropagation();
        await openKeysPlannerFromZoneCompare();
      });
    }

    if (manual) {
      manual.addEventListener("change", () => {
        state.manualLoot = !!manual.checked;
        persistState({ emitLootOverrides: true });
        void renderManualPanel(zones, source);
      });
    }

    if (manualFilter) {
      manualFilter.addEventListener("input", () => {
        void renderManualPanel(zones, source);
      });
    }

    if (manualReset) {
      manualReset.addEventListener("click", async () => {
        const rows = await buildManualLootRows(zones, source);
        const toClear = rows
          .map((row) => asText(row?.hrid))
          .filter((hrid) => hrid.startsWith("/items/"));
        if (!toClear.length) return;
        toClear.forEach((hrid) => { delete state.manualOverrides[hrid]; });
        persistState({ emitLootOverrides: true });
        void renderManualPanel(zones, source);
        setStatus(t("ui.manualLootOverridesReset", "Manual loot overrides reset to market prices."));
      });
    }

    if (warnToggle) {
      warnToggle.addEventListener("click", () => {
        apiWarningsOpen = !apiWarningsOpen;
        renderApiWarnings(apiWarnings);
      });
    }

    zones.forEach((z) => {
      ensureZoneState(z.key);
      TIERS.forEach((tier) => {
        const input = byId(`zcMin-${z.key}-${tier}`);
        if (!input) return;
        const commit = () => {
          const nextValue = String(input.value == null ? "" : input.value).slice(0, 4);
          if (input.value !== nextValue) input.value = nextValue;
          state.minutes[z.key][tier] = asText(nextValue);
          persistState();
          syncSharedRunTimingStateFromZoneMinutes();
        };
        input.addEventListener("input", commit);
        input.addEventListener("change", commit);
        input.addEventListener("blur", commit);
        input.addEventListener("keydown", (e) => {
          if (e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "ArrowRight") {
            const zIdx = Number(zoneIndexByKey.get(z.key));
            const tIdx = Number(tierIndexByKey.get(tier));
            let nextZ = zIdx;
            let nextT = tIdx;
            if (e.key === "ArrowUp") nextT = tIdx - 1;
            if (e.key === "ArrowDown") nextT = tIdx + 1;
            if (e.key === "ArrowLeft") nextZ = zIdx - 1;
            if (e.key === "ArrowRight") nextZ = zIdx + 1;
            e.preventDefault();
            focusTierInput(nextZ, nextT);
            return;
          }
          if (e.key !== "Enter") return;
          commit();
          void calculateAll(zones);
        });
      });
    });

    if (calc) calc.addEventListener("click", () => { void calculateAll(zones); });
    if (reset) {
      let resetArmed = false;
      let resetArmedAt = 0;
      let resetArmTimer = 0;
      const applyResetDefaultsOnly = () => {
        state.buff = 20;
        state.food = "10m";
        state.scrollEnabled = false;
        state.scrollCount = 1;
        state.lowDrop = false;
        state.mirrorBackslot = false;
        state.keyPlannerImport = false;
        state.manualLoot = false;

        const buffEl = byId("zcBuff");
        if (buffEl) buffEl.value = "20";
        const foodEl = byId("zcFood");
        if (foodEl) foodEl.value = "10m";
        const scrollCountEl = byId("zcScrollCount");
        if (scrollCountEl) {
          scrollCountEl.value = "";
          scrollCountEl.classList.add("is-empty");
        }
        const lowEl = byId("zcLowDrop");
        if (lowEl) lowEl.checked = false;
        const mirrorEl = byId("zcMirrorBackslot");
        if (mirrorEl) mirrorEl.checked = false;
        const keyPlannerEl = byId("zcKeyPlannerImport");
        if (keyPlannerEl) keyPlannerEl.checked = false;
        const manualEl = byId("zcManualLootToggle");
        if (manualEl) manualEl.checked = false;

        persistState({ emitLootOverrides: true, emitCombatDropScroll: true });
        void renderManualPanel(zones, source);
        void refreshKeyPlannerImportActionState(zones);
        updateScrollHint();
      };
      const clearResetArm = () => {
        resetArmed = false;
        resetArmedAt = 0;
        if (resetArmTimer) {
          window.clearTimeout(resetArmTimer);
          resetArmTimer = 0;
        }
        reset.textContent = t("ui.reset", "Reset");
        reset.classList.remove("zcResetArmed");
      };
      reset.addEventListener("click", () => {
        const now = Date.now();
        if (resetArmed && (now - resetArmedAt) <= 3000) {
          clearResetArm();
          resetAllInputs(zones, source);
          return;
        }
        applyResetDefaultsOnly();
        resetArmed = true;
        resetArmedAt = now;
        reset.textContent = t("ui.resetTimes", "Reset Times");
        reset.classList.add("zcResetArmed");
        setStatus(t("ui.defaultsRestoredClickAgain", "Defaults restored. Click Reset Times again to clear tier minutes."));
        if (resetArmTimer) window.clearTimeout(resetArmTimer);
        resetArmTimer = window.setTimeout(() => {
          clearResetArm();
        }, 3000);
      });
    }
  }

  async function render() {
    const panel = byId("zoneCompareInline");
    const toggle = byId("zoneCompareToggle");
    if (!panel || !toggle || !toggle.checked) {
      hideAndClear(panel);
      return;
    }

    // Re-hydrate from shared storage so quick/advanced edits are reflected when entering Zone Compare.
      state = loadState();

    injectStyleOnce();
    const zones = readZones();
    zones.forEach((z) => ensureZoneState(z.key));
    persistState();

    panel.innerHTML = panelHtml(zones);
    panel.hidden = false;
    syncInputs(zones);
    syncZoneMinutePlaceholders(panel);
    window.requestAnimationFrame(() => syncZoneMinutePlaceholders(panel));
    bindEvents(zones);
    renderApiWarnings(apiWarnings);
    void refreshKeyPlannerImportActionState(zones);
    const source = getActiveApiSource();
    await renderManualPanel(zones, source);
    try {
      document.dispatchEvent(new CustomEvent("zone-compare:rendered"));
    } catch (_) { }
  }

  async function getRelevantPricingHrids() {
    const api = window.DungeonAPI || null;
    const ev = window.DungeonChestEV || null;
    if (!api || !ev?.getEvRelevantHrids) return [];
    const source = String((api.getActiveApiSource?.() || api.getPricingModel?.() || "official"));
    const zones = readZones();
    const hrids = new Set();
    for (const zone of zones) {
      const market = api.getMarketSlim?.(zone.key, source) || null;
      let relevant = [];
      try {
        relevant = await ev.getEvRelevantHrids(zone.key, market);
      } catch (_) {
        relevant = [];
      }
      (relevant || []).forEach((hrid) => {
        const text = String(hrid || "").trim();
        if (!text || text === "/items/coin") return;
        if (text.toLowerCase().endsWith("_token")) return;
        hrids.add(text);
      });
    }
    return Array.from(hrids);
  }

  function bind() {
    const panel = byId("zoneCompareInline");
    const toggle = byId("zoneCompareToggle");
    if (!panel || !toggle) return;

    const apply = () => {
      document.body.classList.toggle("zone-compare-active", !!toggle.checked);
      if (!toggle.checked) {
        hideAndClear(panel);
        return;
      }
      void render();
    };

    toggle.addEventListener("change", apply);
    window.addEventListener("resize", () => {
      if (toggle.checked) window.requestAnimationFrame(() => syncZoneMinutePlaceholders(panel));
    }, { passive: true });
    document.addEventListener("site:lang-changed", () => {
      if (toggle.checked) void render();
    });
    document.addEventListener("dungeon:combat-drop-scroll-changed", (event) => {
      const detail = event?.detail || {};
      if (String(detail.source || "") === "zone-compare") return;
      state.scrollEnabled = !!detail.enabled;
      state.scrollCount = Math.max(1, Number(detail.count) || 1);
      if (toggle.checked) syncInputs(readZones());
    });
    document.addEventListener("dungeon:loot-overrides-changed", () => {
      if (!toggle.checked) return;
      const api = window.DungeonAPI || null;
      const source = String(api?.getActiveApiSource?.() || api?.getPricingModel?.() || "official");
      void renderManualPanel(readZones(), source);
    });
    document.addEventListener("dungeon:prices-refreshed", () => {
      if (!toggle.checked) return;
      const api = window.DungeonAPI || null;
      const source = String(api?.getActiveApiSource?.() || api?.getPricingModel?.() || "official");
      void renderManualPanel(readZones(), source);
    });
    document.addEventListener("keys:import-pricing-changed", () => {
      if (!toggle.checked) return;
      const zones = readZones();
      void refreshKeyPlannerImportActionState(zones);
      const hasAnyMinutes = zones.some((zone) => TIERS.some((tier) => asText(state?.minutes?.[zone.key]?.[tier]).trim() !== ""));
      if (state.keyPlannerImport && hasAnyMinutes) void calculateAll(zones, { refreshPrices: false });
    });
    document.addEventListener("dungeon:personal-loot-import-changed", () => {
      if (!toggle.checked) return;
      const zones = readZones();
      const api = window.DungeonAPI || null;
      const source = String(api?.getActiveApiSource?.() || api?.getPricingModel?.() || "official");
      void renderManualPanel(zones, source);
      void refreshKeyPlannerImportActionState(zones);
      const hasAnyMinutes = zones.some((zone) => TIERS.some((tier) => asText(state?.minutes?.[zone.key]?.[tier]).trim() !== ""));
      if (hasAnyMinutes) void calculateAll(zones);
    });
    document.addEventListener("dungeon:pricing-context-changed", () => {
      if (!toggle.checked) return;
      const zones = readZones();
      const api = window.DungeonAPI || null;
      const source = String(api?.getActiveApiSource?.() || api?.getPricingModel?.() || "official");
      void renderManualPanel(zones, source);
      void refreshKeyPlannerImportActionState(zones);
    });
    apply();

    window.ZoneCompareInline = {
      render,
      isActive: () => !!toggle.checked,
      getRelevantPricingHrids,
    };
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();
})();

