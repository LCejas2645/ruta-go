(function (global) {
  'use strict';

  document.addEventListener('DOMContentLoaded', () => {
    const { Cities, createRouteStore, Geocoding, createMapController, createDeliveryListUI } =
      global.RutaGo;

    const store = createRouteStore();

    // DOM References
    const appShell = document.getElementById('appShell');
    const citySelect = document.getElementById('citySelect');
    const stopCounter = document.getElementById('stopCounter');
    const stopCounterText = document.getElementById('stopCounterText');
    const finishBtn = document.getElementById('finishBtn');

    const searchForm = document.getElementById('searchForm');
    const searchInput = document.getElementById('searchInput');
    const orderModeBtn = document.getElementById('orderModeBtn');
    const locateBtn = document.getElementById('locateBtn');
    const undoBtn = document.getElementById('undoBtn');
    const clearBtn = document.getElementById('clearBtn');
    const mapHint = document.getElementById('mapHint');
    const mapHintText = document.getElementById('mapHintText');
    const orderingBanner = document.getElementById('orderingBanner');
    const orderingBannerText = document.getElementById('orderingBannerText');
    const applyOrderBtn = document.getElementById('applyOrderBtn');
    const cancelOrderBtn = document.getElementById('cancelOrderBtn');

    const mobileBarCount = document.getElementById('mobileBarCount');
    const mobileBarLast = document.getElementById('mobileBarLast');
    const mobileFinishBtn = document.getElementById('mobileFinishBtn');
    const tabMap = document.getElementById('tabMap');
    const tabList = document.getElementById('tabList');
    const tabListBadge = document.getElementById('tabListBadge');
    const backToMapBtn = document.getElementById('backToMapBtn');
    const addMoreBtn = document.getElementById('addMoreBtn');

    const copyListBtn = document.getElementById('copyListBtn');
    const printListBtn = document.getElementById('printListBtn');
    const filterPills = Array.from(document.querySelectorAll('.filter-pills .pill'));
    const toastEl = document.getElementById('toast');

    let toastTimer = null;
    function showToast(message) {
      toastEl.textContent = message;
      toastEl.classList.add('visible');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        toastEl.classList.remove('visible');
      }, 2600);
    }

    // Populate City Selector
    Cities.listCities().forEach((city) => {
      const opt = document.createElement('option');
      opt.value = city.id;
      opt.textContent = city.name;
      citySelect.appendChild(opt);
    });

    const initialState = store.getState();
    const initialCity = Cities.getCity(initialState.cityId);
    citySelect.value = initialCity.id;

    function resolveAddressAsync(stopId, lat, lng, streetHint) {
      Geocoding.reverseGeocode(lat, lng, streetHint).then((address) => {
        store.updateStop(stopId, { address });
      });
    }

    // Initialize Map
    const mapController = createMapController('map', initialCity, {
      onMapClick: (lat, lng, streetHint) => {
        const stop = store.addStop({
          lat,
          lng,
          address: streetHint || 'Buscando dirección...',
        });
        const total = store.getState().stops.length;
        showToast(streetHint ? `Parada #${total}: ${streetHint}` : `Parada #${total} agregada`);
        resolveAddressAsync(stop.id, lat, lng, streetHint);
      },
      onMarkerSelect: (stopId) => {
        const current = store.getState();
        if (current.orderingMode) {
          const res = store.assignMapOrderStop(stopId);
          if (res.completed) {
            showToast('¡Orden completo aplicado al listado!');
          } else if (res.assignedNumber) {
            showToast(`Asignado como entrega #${res.assignedNumber}`);
          } else if (res.removed) {
            showToast('Número quitado, tocá otro pin');
          }
          return;
        }
        store.setSelectedStop(stopId);
        const card = document.querySelector(`.stop-card[data-stop-id="${stopId}"]`);
        if (card) {
          card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      },
      onOrderingBackgroundClick: () => {
        showToast('Tocá los pines en orden (o presioná Cancelar para agregar más)');
      },
      onMarkerMoved: (stopId, lat, lng, streetHint) => {
        store.updateStop(stopId, {
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
          address: streetHint || 'Actualizando dirección...',
        });
        resolveAddressAsync(stopId, lat, lng, streetHint);
      },
    });

    // Initialize Delivery List UI
    const listUI = createDeliveryListUI(
      {
        container: document.getElementById('deliveryListContainer'),
        listSubtitle: document.getElementById('listSubtitle'),
        statTotal: document.getElementById('statTotal'),
        statDone: document.getElementById('statDone'),
        statDistance: document.getElementById('statDistance'),
        progressFill: document.getElementById('progressFill'),
        copyListBtn,
        printListBtn,
        filterPills,
      },
      {
        onFocusStop: (stopId) => {
          const stop = store.getState().stops.find((s) => s.id === stopId);
          if (!stop) return;
          store.setSelectedStop(stopId);
          setActiveView('map');
          mapController.focusStop(stop);
        },
        onToggleDelivered: (stopId) => {
          store.toggleDelivered(stopId);
        },
        onMoveStop: (stopId, direction) => {
          store.moveStop(stopId, direction);
        },
        onMoveStopToIndex: (stopId, targetIndex) => {
          store.moveStopToIndex(stopId, targetIndex);
          showToast(`Parada movida a posición #${targetIndex + 1}`);
        },
        onNeedMoreStops: () => {
          showToast('Agregá al menos 2 paradas para asignar el orden');
        },
        onRemoveStop: (stopId) => {
          store.removeStop(stopId);
          showToast('Parada eliminada y orden actualizado');
        },
        onUpdateNote: (stopId, note) => {
          store.updateStop(stopId, { note }, { silent: true });
        },
        onUpdateAddress: (stopId, address) => {
          const clean = (address || '').trim();
          if (clean) {
            store.updateStop(stopId, { address: clean });
          }
        },
      }
    );

    // View Switching (Mobile tabs & Desktop "Ver listado" emphasis)
    function setActiveView(view) {
      appShell.dataset.view = view;
      tabMap.classList.toggle('active', view === 'map');
      tabList.classList.toggle('active', view === 'list');
      if (view === 'map') {
        appShell.removeAttribute('data-desktop-focus');
        mapController.invalidateSize();
      } else {
        appShell.dataset.desktopFocus = 'list';
        mapController.invalidateSize();
      }
    }

    function updateShellControls(state) {
      const count = state.stops.length;
      stopCounterText.textContent = `${count} ${count === 1 ? 'entrega' : 'entregas'}`;
      stopCounter.classList.toggle('has-stops', count > 0 && count < store.RECOMMENDED_MIN);
      stopCounter.classList.toggle(
        'optimal',
        count >= store.RECOMMENDED_MIN && count <= store.RECOMMENDED_MAX
      );
      stopCounter.classList.toggle('high', count > store.RECOMMENDED_MAX);

      finishBtn.disabled = count === 0;
      mobileFinishBtn.disabled = count === 0;
      orderModeBtn.disabled = count < 2;
      orderModeBtn.classList.toggle('active', Boolean(state.orderingMode));
      undoBtn.disabled = count === 0 || Boolean(state.orderingMode);
      clearBtn.disabled = count === 0 || Boolean(state.orderingMode);
      tabListBadge.textContent = String(count);

      orderingBanner.classList.toggle('hidden', !state.orderingMode);
      mapHint.classList.toggle('hidden', Boolean(state.orderingMode));

      if (state.orderingMode) {
        const assignedCount = state.sequenceOrderIds.length;
        orderingBannerText.textContent = `${assignedCount} de ${count} pines numerados · Tocá el siguiente pin (${assignedCount + 1})`;
        applyOrderBtn.disabled = assignedCount === 0;
      }

      mobileBarCount.textContent =
        count === 0
          ? '0 puntos marcados'
          : `${count} ${count === 1 ? 'punto marcado' : 'puntos marcados'}`;

      if (count === 0) {
        mobileBarLast.textContent = 'Tocá el mapa para agregar en orden';
        mapHintText.textContent =
          'Tocá en el mapa para marcar la entrega #1. Podés arrastrar los pines para ajustarlos.';
      } else {
        const lastStop = state.stops[count - 1];
        mobileBarLast.textContent = `Último (#${count}): ${lastStop.address}`;
        mapHintText.textContent = `Tocá en el mapa para marcar la parada #${count + 1}, o presioná "Ver listado".`;
      }
    }

    function renderAll(state) {
      const city = Cities.getCity(state.cityId);
      const distanceKm = store.getTotalDistanceKm();
      updateShellControls(state);
      mapController.render(state);
      listUI.render(state, city, distanceKm);
    }

    store.subscribe(renderAll);
    renderAll(store.getState());

    // Re-resolve any previously saved stops that only stored fallback coordinates
    initialState.stops.forEach((stop) => {
      if (
        stop.address === 'Buscando dirección...' ||
        stop.address === 'Actualizando dirección...' ||
        Geocoding.isCoordinateAddress(stop.address)
      ) {
        resolveAddressAsync(stop.id, stop.lat, stop.lng, null);
      }
    });

    // City Change
    citySelect.addEventListener('change', () => {
      const nextCity = Cities.getCity(citySelect.value);
      store.setCity(nextCity.id);
      mapController.setView(nextCity.lat, nextCity.lng, nextCity.zoom);
      showToast(`Mapa centrado en ${nextCity.name}`);
    });

    // Address Search
    searchForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const query = searchInput.value.trim();
      if (!query) return;
      const city = Cities.getCity(store.getState().cityId);
      showToast('Buscando dirección...');
      const hit = await Geocoding.searchAddress(query, city);
      if (!hit) {
        showToast('No encontramos esa dirección en la ciudad');
        return;
      }
      mapController.showSearchMarker(hit.lat, hit.lng, hit.label);
    });

    // GPS Location
    locateBtn.addEventListener('click', () => {
      if (!navigator.geolocation) {
        showToast('Tu navegador no soporta geolocalización');
        return;
      }
      showToast('Obteniendo ubicación actual...');
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          mapController.setView(pos.coords.latitude, pos.coords.longitude, 16);
          showToast('Mapa centrado en tu ubicación');
        },
        () => {
          showToast('No se pudo obtener el GPS');
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );
    });

    // Map Ordering Mode
    orderModeBtn.addEventListener('click', () => {
      const current = store.getState();
      if (current.orderingMode) {
        store.cancelMapOrdering();
      } else {
        store.startMapOrdering();
        showToast('Tocá los pines sobre el mapa en el orden 1, 2, 3...');
      }
    });

    applyOrderBtn.addEventListener('click', () => {
      if (store.applyMapOrdering()) {
        showToast('Nuevo orden aplicado al listado');
      }
    });

    cancelOrderBtn.addEventListener('click', () => {
      store.cancelMapOrdering();
      showToast('Modo ordenar cancelado');
    });

    // Undo & Clear
    undoBtn.addEventListener('click', () => {
      const removed = store.undoLast();
      if (removed) showToast('Último punto deshecho');
    });

    clearBtn.addEventListener('click', () => {
      const count = store.getState().stops.length;
      if (count === 0) return;
      if (global.confirm(`¿Borrar las ${count} paradas cargadas hoy?`)) {
        store.clearRoute();
        showToast('Ruta reiniciada');
      }
    });

    // View buttons
    finishBtn.addEventListener('click', () => {
      const isListFocused = appShell.dataset.desktopFocus === 'list';
      if (isListFocused) {
        appShell.removeAttribute('data-desktop-focus');
        finishBtn.textContent = 'Ver listado';
      } else {
        setActiveView('list');
        finishBtn.textContent = 'Enfocar mapa';
      }
    });

    mobileFinishBtn.addEventListener('click', () => setActiveView('list'));
    tabMap.addEventListener('click', () => setActiveView('map'));
    tabList.addEventListener('click', () => setActiveView('list'));
    backToMapBtn.addEventListener('click', () => setActiveView('map'));
    addMoreBtn.addEventListener('click', () => {
      setActiveView('map');
      finishBtn.textContent = 'Ver listado';
    });

    // Filters
    filterPills.forEach((pill) => {
      pill.addEventListener('click', () => {
        store.setFilter(pill.dataset.filter);
      });
    });

    // Copy & Print
    copyListBtn.addEventListener('click', async () => {
      const state = store.getState();
      if (state.stops.length === 0) return;
      const city = Cities.getCity(state.cityId);
      const lines = [
        `Hoja de ruta - ${city.name} (${state.stops.length} entregas)`,
        '',
        ...state.stops.map((s, idx) => {
          const check = s.delivered ? '[✓]' : '[ ]';
          const note = s.note ? ` (${s.note})` : '';
          return `${idx + 1}. ${check} ${s.address}${note}`;
        }),
      ];
      const text = lines.join('\n');
      try {
        await navigator.clipboard.writeText(text);
        showToast('Listado copiado al portapapeles');
      } catch (_) {
        showToast('No se pudo copiar automáticamente');
      }
    });

    printListBtn.addEventListener('click', () => {
      global.print();
    });
  });
})(window);
