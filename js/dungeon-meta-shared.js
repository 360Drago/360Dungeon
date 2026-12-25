// js/dungeon-meta-shared.js
(() => {
  "use strict";
  // Ownership: shared dungeon uiKey metadata helpers.
  // Invariant: preserve current uiKey->short/name mappings and unknown-key fallbacks.

  // Append only. Saved links use this order.
  const zones = [
    { key: "chimerical_den", title: "Chimerical Den", icon: "./assets/Svg/Chimerical_den.svg", accent: "#34d399" },
    { key: "sinister_circus", title: "Sinister Circus", icon: "./assets/Svg/Sinister_circus.svg", accent: "#f472b6" },
    { key: "enchanted_fortress", title: "Enchanted Fortress", icon: "./assets/Svg/Enchanted_fortress.svg", accent: "#a78bfa" },
    { key: "pirate_cove", title: "Pirate Cove", icon: "./assets/Svg/Pirate_cove.svg", accent: "#fb923c" },
    { key: "constellation_temple", title: "Constellation Temple", icon: "./assets/Svg/constellation_chest.svg", accent: "#38bdf8" },
  ];
  const uiKeys = zones.map(z => z.key);
  const shortNames = Object.fromEntries(uiKeys.map(k => [k, k.split("_")[0]]));
  const names = Object.fromEntries(zones.map(z => [z.key, z.title]));
  const chests = Object.fromEntries(Object.values(shortNames).map(id => [id, {
    chest: "/items/" + id + "_chest", refined: "/items/" + id + "_refinement_chest"
  }]));

  function shortForUiKey(uiKey) {
    return shortNames[uiKey] || null;
  }

  function shortForUiOrSelf(uiKey) {
    return shortNames[uiKey] || uiKey;
  }

  function displayNameForUiKey(uiKey) {
    return names[uiKey] || uiKey;
  }

  function marketHridsForUiKey(uiKey) {
    const short = shortForUiKey(uiKey);
    if (!short) return null;
    return {
      entry: `/items/${short}_entry_key`,
      chestKey: `/items/${short}_chest_key`,
    };
  }

  window.DungeonMetaShared = {
    zones, uiKeys, shortNames, names, chests,
    shortForUiKey,
    shortForUiOrSelf,
    displayNameForUiKey,
    marketHridsForUiKey,
  };
})();

