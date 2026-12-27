(function (global) {
  'use strict';

  const STORAGE_KEY = 'rutago_state_v1';
  const RECOMMENDED_MIN = 10;
  const RECOMMENDED_MAX = 60;

  function generateId() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return global.crypto.randomUUID();
    }
    return 'stop_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function haversineKm(a, b) {
    const R = 6371;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLng = toRad(b.lng - a.lng);
    const sinLat = Math.sin(dLat / 2);
    const sinLng = Math.sin(dLng / 2);
    const h =
      sinLat * sinLat +
      Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
    return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }

  function loadPersistedState() {
    try {
      const raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.stops)) return null;
      return {
        cityId: typeof parsed.cityId === 'string' ? parsed.cityId : global.RutaGo.Cities.DEFAULT_CITY_ID,
        stops: parsed.stops.filter(
          (s) => s && typeof s.lat === 'number' && typeof s.lng === 'number'
        ),
      };
    } catch (_) {
      return null;
    }
  }

  function createRouteStore() {
    const persisted = loadPersistedState();
    let state = {
      cityId: persisted ? persisted.cityId : global.RutaGo.Cities.DEFAULT_CITY_ID,
      stops: persisted ? persisted.stops : [],
      selectedStopId: null,
      filter: 'all', // 'all' | 'pending' | 'delivered'
      orderingMode: false,
      sequenceOrderIds: [],
    };

    const listeners = new Set();

    function persist() {
      try {
        global.localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            cityId: state.cityId,
            stops: state.stops,
          })
        );
      } catch (_) {
        // Ignore storage quota / private mode failures gracefully
      }
    }

    function emit() {
      persist();
      const snapshot = getState();
      listeners.forEach((fn) => fn(snapshot));
    }

    function getState() {
      return {
        ...state,
        stops: state.stops.map((s) => ({ ...s })),
        sequenceOrderIds: [...state.sequenceOrderIds],
      };
    }

    function subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    }

    function addStop({ lat, lng, address }) {
      const nextStop = {
        id: generateId(),
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        address: address || 'Buscando dirección...',
        note: '',
        delivered: false,
        createdAt: Date.now(),
      };
      state.stops = [...state.stops, nextStop];
      state.selectedStopId = nextStop.id;
      emit();
      return { ...nextStop };
    }

    function updateStop(id, patch, options = {}) {
      let changed = false;
      state.stops = state.stops.map((stop) => {
        if (stop.id !== id) return stop;
        changed = true;
        return { ...stop, ...patch };
      });
      if (changed) {
        if (options.silent) {
          persist();
        } else {
          emit();
        }
      }
    }

    function removeStop(id) {
      const prevLen = state.stops.length;
      state.stops = state.stops.filter((stop) => stop.id !== id);
      state.sequenceOrderIds = state.sequenceOrderIds.filter((x) => x !== id);
      if (state.stops.length < 2) {
        state.orderingMode = false;
        state.sequenceOrderIds = [];
      }
      if (state.selectedStopId === id) {
        state.selectedStopId = null;
      }
      if (state.stops.length !== prevLen) emit();
    }

    function undoLast() {
      if (state.stops.length === 0) return null;
      const removed = state.stops[state.stops.length - 1];
      state.stops = state.stops.slice(0, -1);
      state.sequenceOrderIds = state.sequenceOrderIds.filter((x) => x !== removed.id);
      if (state.stops.length < 2) {
        state.orderingMode = false;
        state.sequenceOrderIds = [];
      }
      if (state.selectedStopId === removed.id) {
        state.selectedStopId = null;
      }
      emit();
      return removed;
    }

    function moveStopToIndex(id, targetIndex) {
      const currentIndex = state.stops.findIndex((s) => s.id === id);
      if (currentIndex === -1) return false;
      const clampedIndex = Math.max(0, Math.min(state.stops.length - 1, targetIndex));
      if (currentIndex === clampedIndex) return false;

      const copy = [...state.stops];
      const [item] = copy.splice(currentIndex, 1);
      copy.splice(clampedIndex, 0, item);
      state.stops = copy;
      emit();
      return true;
    }

    function moveStop(id, direction) {
      const index = state.stops.findIndex((s) => s.id === id);
      if (index === -1) return;
      moveStopToIndex(id, index + direction);
    }

    function startMapOrdering() {
      if (state.stops.length < 2) return;
      state.orderingMode = true;
      state.sequenceOrderIds = [];
      emit();
    }

    function applyMapOrdering() {
      if (!state.orderingMode) return false;
      const byId = new Map(state.stops.map((s) => [s.id, s]));
      const assignedSet = new Set(state.sequenceOrderIds);
      const ordered = state.sequenceOrderIds.map((id) => byId.get(id)).filter(Boolean);
      const remaining = state.stops.filter((s) => !assignedSet.has(s.id));

      state.stops = [...ordered, ...remaining];
      state.orderingMode = false;
      state.sequenceOrderIds = [];
      emit();
      return true;
    }

    function assignMapOrderStop(id) {
      if (!state.orderingMode) return { completed: false };
      const existingIdx = state.sequenceOrderIds.indexOf(id);
      if (existingIdx !== -1) {
        state.sequenceOrderIds = state.sequenceOrderIds.filter((x) => x !== id);
        emit();
        return { completed: false, removed: true };
      }

      state.sequenceOrderIds = [...state.sequenceOrderIds, id];
      if (state.sequenceOrderIds.length >= state.stops.length) {
        applyMapOrdering();
        return { completed: true };
      }
      emit();
      return { completed: false, assignedNumber: state.sequenceOrderIds.length };
    }

    function cancelMapOrdering() {
      if (!state.orderingMode) return;
      state.orderingMode = false;
      state.sequenceOrderIds = [];
      emit();
    }

    function toggleDelivered(id) {
      state.stops = state.stops.map((stop) =>
        stop.id === id ? { ...stop, delivered: !stop.delivered } : stop
      );
      emit();
    }

    function clearRoute() {
      if (state.stops.length === 0) return;
      state.stops = [];
      state.selectedStopId = null;
      state.orderingMode = false;
      state.sequenceOrderIds = [];
      emit();
    }

    function setCity(cityId) {
      if (state.cityId === cityId) return;
      state.cityId = cityId;
      emit();
    }

    function setSelectedStop(id) {
      state.selectedStopId = id;
      emit();
    }

    function setFilter(filter) {
      if (!['all', 'pending', 'delivered'].includes(filter)) return;
      state.filter = filter;
      emit();
    }

    function getTotalDistanceKm() {
      if (state.stops.length < 2) return 0;
      let total = 0;
      for (let i = 1; i < state.stops.length; i++) {
        total += haversineKm(state.stops[i - 1], state.stops[i]);
      }
      return total;
    }

    return {
      RECOMMENDED_MIN,
      RECOMMENDED_MAX,
      getState,
      subscribe,
      addStop,
      updateStop,
      removeStop,
      undoLast,
      moveStop,
      moveStopToIndex,
      startMapOrdering,
      assignMapOrderStop,
      applyMapOrdering,
      cancelMapOrdering,
      toggleDelivered,
      clearRoute,
      setCity,
      setSelectedStop,
      setFilter,
      getTotalDistanceKm,
    };
  }

  global.RutaGo = global.RutaGo || {};
  global.RutaGo.createRouteStore = createRouteStore;
})(window);
