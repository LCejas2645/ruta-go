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
      if (state.selectedStopId === id) {
        state.selectedStopId = null;
      }
      if (state.stops.length !== prevLen) emit();
    }

    function undoLast() {
      if (state.stops.length === 0) return null;
      const removed = state.stops[state.stops.length - 1];
      state.stops = state.stops.slice(0, -1);
      if (state.selectedStopId === removed.id) {
        state.selectedStopId = null;
      }
      emit();
      return removed;
    }

    function moveStop(id, direction) {
      const index = state.stops.findIndex((s) => s.id === id);
      if (index === -1) return;
      const targetIndex = index + direction;
      if (targetIndex < 0 || targetIndex >= state.stops.length) return;

      const copy = [...state.stops];
      const [item] = copy.splice(index, 1);
      copy.splice(targetIndex, 0, item);
      state.stops = copy;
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
