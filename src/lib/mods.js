/**
 * Mod Manager store.
 *
 * Owns which mod packs are enabled, their settings, and any parts imported from
 * real `.cfg` files. Enabled packs are pushed into the live part catalog
 * (data/parts.js) and the live solar system (lib/solarSystem.js) by mutating the
 * exported arrays in place, so the VAB, SPH, flight scene, map, tracking station
 * and transfer planner all see the change without a reload.
 *
 * Persistence: localStorage only (no backend), matching the rest of the sim.
 */
import { useEffect, useState } from 'react';
import { DEFAULT_MODS, MOD_PACKS, MOD_PACK_MAP } from '../data/modPacks.js';
import { MOD_PARTS } from '../data/modParts.js';
import { rebuildCatalog } from '../data/parts.js';
import { OPM_BODIES, OPM_REPLACES } from '../data/opm.js';
import { rebuildBodies } from './solarSystem.js';
import { setChattererOptions } from './chatterer.js';

/* Mod Manager panel visibility — lets any screen open the manager without
   threading a prop through every component. */
let panelOpen = false;
const panelListeners = new Set();

function notifyPanel() {
  for (const listener of panelListeners) listener(panelOpen);
}

export function openMods() {
  panelOpen = true;
  notifyPanel();
}

export function closeMods() {
  panelOpen = false;
  notifyPanel();
}

export function toggleMods() {
  panelOpen = !panelOpen;
  notifyPanel();
}

export function useModsPanelOpen() {
  const [open, setOpen] = useState(panelOpen);
  useEffect(() => {
    panelListeners.add(setOpen);
    setOpen(panelOpen);
    return () => panelListeners.delete(setOpen);
  }, []);
  return open;
}

const STORAGE_KEY = 'ksc.v1.mods';

/** Packs that ship preloaded; saved profiles from older builds are migrated on. */
export const PRELOADED_MODS = ['trajectories', 'dpai', 'scansat', 'freeiva'];
/* Schema 3: profiles saved while the preloaded packs' duplicate defaultOn key
   kept them off are migrated on, exactly like older profiles. */
const MOD_SCHEMA = 3;

export const REENTRY_DIFFICULTY = [
  { id: 'visuals', label: 'Visuals Only', blurb: 'Plasma and heating visuals, no part damage.' },
  { id: 'normal', label: 'Normal', blurb: 'Heat shields matter; unshielded parts can burn off.' },
  { id: 'deadly', label: 'Deadly', blurb: 'Full Deadly Reentry: destruction, G-LOC and structural failure.' },
];

const defaults = () => ({
  version: MOD_SCHEMA,
  enabled: Object.fromEntries(MOD_PACKS.map((pack) => [pack.id, DEFAULT_MODS.includes(pack.id)])),
  settings: {
    reentryDifficulty: 'normal',
    chattererVolume: 0.5,
    chattererMuted: false,
    waterfallPlumes: true,
    evaClouds: true,
    cityLights: true,
    scatterer: true,
    freeIvaDefault: false,
  },
  imported: [],
});

let state = null;
const listeners = new Set();

function read() {
  if (typeof window === 'undefined') return defaults();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults();
    const parsed = JSON.parse(raw);
    const base = defaults();
    const enabled = { ...base.enabled, ...(parsed.enabled || {}) };
    // Preloaded packs are switched on for profiles saved before they shipped.
    if ((parsed.version || 1) < MOD_SCHEMA) {
      for (const id of PRELOADED_MODS) if (base.enabled[id]) enabled[id] = true;
    }
    return {
      ...base,
      ...parsed,
      version: MOD_SCHEMA,
      enabled,
      settings: { ...base.settings, ...(parsed.settings || {}) },
      imported: Array.isArray(parsed.imported) ? parsed.imported : [],
    };
  } catch {
    return defaults();
  }
}

function persist() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* storage full or blocked — the session still works in memory */
  }
}

function notify() {
  for (const listener of listeners) {
    try {
      listener(state);
    } catch {
      /* a broken subscriber must not stop the others */
    }
  }
}

/** Part definitions contributed by every enabled pack. */
function enabledModParts() {
  return MOD_PARTS.filter((part) => state.enabled[part.mod]);
}

/** Push the current mod state into the live catalogs. */
export function applyMods() {
  const imported = state.imported.map((entry) => entry.def).filter(Boolean);
  rebuildCatalog([...enabledModParts(), ...imported]);

  const opmOn = Boolean(state.enabled.opm);
  rebuildBodies(opmOn ? OPM_BODIES : [], opmOn ? OPM_REPLACES : []);

  setChattererOptions({
    muted: state.settings.chattererMuted || !state.enabled.chatterer,
    volume: state.settings.chattererVolume,
  });
  return state;
}

export function getModState() {
  if (!state) {
    state = read();
    applyMods();
  }
  return state;
}

export function isModEnabled(id) {
  return Boolean(getModState().enabled[id]);
}

export function getModSettings() {
  return getModState().settings;
}

export function reentryDifficulty() {
  return getModState().settings.reentryDifficulty || 'normal';
}

export function subscribeMods(listener) {
  getModState();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setModEnabled(id, enabled) {
  getModState();
  if (!MOD_PACK_MAP[id]) return state;
  state = { ...state, enabled: { ...state.enabled, [id]: Boolean(enabled) } };
  persist();
  applyMods();
  notify();
  return state;
}

export function toggleMod(id) {
  return setModEnabled(id, !getModState().enabled[id]);
}

export function setModSettings(patch) {
  getModState();
  state = { ...state, settings: { ...state.settings, ...patch } };
  persist();
  applyMods();
  notify();
  return state;
}

export function setReentryDifficulty(level) {
  if (!REENTRY_DIFFICULTY.some((entry) => entry.id === level)) return state;
  return setModSettings({ reentryDifficulty: level });
}

/** Register a part parsed from a real .cfg file. */
export function importCfgPart(def, meta = {}) {
  getModState();
  if (!def || !def.id) return { ok: false, error: 'Parsed part has no id.' };
  const exists = state.imported.some((entry) => entry.def.id === def.id);
  const record = {
    id: def.id,
    def,
    meta,
    addedAt: new Date().toISOString(),
  };
  state = {
    ...state,
    imported: exists
      ? state.imported.map((entry) => (entry.def.id === def.id ? record : entry))
      : [...state.imported, record],
  };
  persist();
  applyMods();
  notify();
  return { ok: true, replaced: exists, def };
}

export function removeImportedPart(id) {
  getModState();
  state = { ...state, imported: state.imported.filter((entry) => entry.def.id !== id) };
  persist();
  applyMods();
  notify();
  return state;
}

export function clearImportedParts() {
  getModState();
  state = { ...state, imported: [] };
  persist();
  applyMods();
  notify();
  return state;
}

export function importedParts() {
  return getModState().imported;
}

export function enabledCount() {
  const current = getModState();
  return MOD_PACKS.filter((pack) => current.enabled[pack.id]).length;
}

/** React binding: re-renders the caller whenever mods change. */
export function useMods() {
  const [snapshot, setSnapshot] = useState(() => getModState());
  useEffect(() => subscribeMods((next) => setSnapshot({ ...next })), []);
  return snapshot;
}

// Apply persisted mods as soon as the module loads so the very first render of
// the VAB/SPH palette and the orbital map already include them.
getModState();
