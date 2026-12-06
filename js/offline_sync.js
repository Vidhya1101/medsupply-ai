/**
 * Project MedSupply — Offline-First Clinic PWA & IndexedDB Sync Queue
 */

(function (global) {
  'use strict';

  const DB_NAME = 'medsupply_offline_db';
  const STORE_NAME = 'offline_queue';

  const state = {
    simulateOffline: false,
    swRegistered: false,
    queue: [],
  };

  const openDb = () =>
    new Promise((resolve, reject) => {
      if (!('indexedDB' in global)) {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });

  const loadQueue = async () => {
    try {
      const db = await openDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => {
          state.queue = req.result || [];
          resolve(state.queue);
        };
        req.onerror = () => reject(req.error);
      });
    } catch (_err) {
      return state.queue;
    }
  };

  const enqueueOfflineAction = async (actionObj) => {
    const entry = {
      timestamp: new Date().toISOString(),
      status: 'Queued Offline',
      ...actionObj,
    };
    try {
      const db = await openDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const req = tx.objectStore(STORE_NAME).add(entry);
        req.onsuccess = () => {
          entry.id = req.result;
          resolve();
        };
        req.onerror = () => reject(req.error);
      });
    } catch (_err) {
      entry.id = Date.now();
    }
    state.queue.push(entry);
    return entry;
  };

  const clearQueue = async () => {
    try {
      const db = await openDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const req = tx.objectStore(STORE_NAME).clear();
        req.onsuccess = resolve;
        req.onerror = () => reject(req.error);
      });
    } catch (_err) {
      // Fallback memory clear
    }
    state.queue = [];
  };

  const registerServiceWorker = async () => {
    if ('serviceWorker' in navigator && (location.protocol === 'http:' || location.protocol === 'https:')) {
      try {
        await navigator.serviceWorker.register('sw.js');
        state.swRegistered = true;
      } catch (_err) {
        state.swRegistered = false;
      }
    }
    return state.swRegistered;
  };

  const isOfflineEffective = () => state.simulateOffline || !navigator.onLine;

  global.MedSupplyOffline = {
    state,
    loadQueue,
    enqueueOfflineAction,
    clearQueue,
    registerServiceWorker,
    isOfflineEffective,
  };
})(window);
