"use client";
// Reading the businesses and saved runs kept in this browser. Both return "still loading" (null / undefined) on the server and
// during the first browser render, because localStorage only exists in the browser.
import { useSyncExternalStore } from "react";
import { getSample } from "./samples.js";
import { parseBusinesses, snapshotBusinesses, subscribeBusinesses } from "./businesses.js";
import { parseRuns, snapshotHistory, subscribeHistory } from "./history.js";
import { parseBanks, snapshotBanks, subscribeBanks } from "./idea-bank.js";

// Every idea bank, by business id; null while loading.
export function useBanks() {
  const raw = useSyncExternalStore(subscribeBanks, snapshotBanks, () => null);
  return raw === null ? null : parseBanks(raw);
}

// One business's idea bank: undefined while loading, null when it has none yet.
export function useBank(businessId) {
  const banks = useBanks();
  return banks === null ? undefined : banks[businessId] || null;
}

// All saved runs, newest change first; null while loading.
export function useRuns() {
  const raw = useSyncExternalStore(subscribeHistory, snapshotHistory, () => null);
  return raw === null ? null : parseRuns(raw).sort((a, b) => b.updatedAt - a.updatedAt);
}

// The saved businesses (not the samples), newest change first; null while loading.
export function useSavedBusinesses() {
  const raw = useSyncExternalStore(subscribeBusinesses, snapshotBusinesses, () => null);
  return raw === null ? null : parseBusinesses(raw).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

// One business by id (a built-in sample or a saved one): undefined while loading, null when there is none.
export function useBusiness(id) {
  const saved = useSavedBusinesses();
  if (saved === null) return undefined;
  return getSample(id) || saved.find((b) => b.id === id) || null;
}
