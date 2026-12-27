(function (global) {
  'use strict';

  const OPENFREEMAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

  function createMapController(containerId, initialCity, callbacks) {
    const maplibregl = global.maplibregl;
    const container = document.getElementById(containerId);

    if (!maplibregl) {
      if (container) {
        container.innerHTML =
          '<div style="display:grid;place-items:center;height:100%;padding:24px;text-align:center;color:#475569;">' +
          '<div><strong>No se pudo cargar el mapa</strong><p style="margin-top:6px;font-size:13px;">Verificá tu conexión a internet para cargar MapLibre y OpenFreeMap.</p></div>' +
          '</div>';
      }
      return {
        render: () => {},
        setView: () => {},
        focusStop: () => {},
        invalidateSize: () => {},
        showSearchMarker: () => {},
      };
    }

    const map = new maplibregl.Map({
      container: containerId,
      style: OPENFREEMAP_STYLE,
      center: [initialCity.lng, initialCity.lat],
      zoom: initialCity.zoom,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');

    let isLoaded = false;
    let isOrderingMode = false;
    let latestLineStops = [];
    let searchMarker = null;
    const activeMarkers = [];
    const markerById = new Map();

    function buildRouteGeoJson(stops) {
      return {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: stops.map((s) => [s.lng, s.lat]),
        },
      };
    }

    function updateRouteLine(stops) {
      if (!isLoaded) return;
      const source = map.getSource('route-line');
      if (source) {
        source.setData(buildRouteGeoJson(stops));
      }
    }

    map.on('load', () => {
      isLoaded = true;
      map.addSource('route-line', {
        type: 'geojson',
        data: buildRouteGeoJson(latestLineStops),
      });

      map.addLayer({
        id: 'route-line-layer',
        type: 'line',
        source: 'route-line',
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
        },
        paint: {
          'line-color': '#2563eb',
          'line-width': 4,
          'line-opacity': 0.82,
          'line-dasharray': [2, 1.5],
        },
      });
    });

    function findNearestStreetName(lngLat) {
      try {
        const pt = map.project(lngLat);
        const radius = 42;
        const bbox = [
          [pt.x - radius, pt.y - radius],
          [pt.x + radius, pt.y + radius],
        ];
        const features = map.queryRenderedFeatures(bbox);
        let bestName = null;
        let bestDist = Infinity;

        for (let i = 0; i < features.length; i++) {
          const f = features[i];
          const props = f.properties || {};
          const name = props['name:es'] || props.name;
          if (!name || typeof name !== 'string') continue;

          const srcLayer = (f.sourceLayer || '').toLowerCase();
          const layerId = (f.layer && f.layer.id ? f.layer.id : '').toLowerCase();
          const isRoadLayer =
            srcLayer === 'transportation_name' ||
            srcLayer === 'transportation' ||
            /road|street|highway|label_road/.test(layerId);

          if (!isRoadLayer) continue;

          const geom = f.geometry;
          if (!geom || !geom.coordinates) continue;

          const lines =
            geom.type === 'LineString'
              ? [geom.coordinates]
              : geom.type === 'MultiLineString'
                ? geom.coordinates
                : [];

          for (let l = 0; l < lines.length; l++) {
            const coords = lines[l];
            for (let c = 0; c < coords.length; c++) {
              const dx = coords[c][0] - lngLat.lng;
              const dy = coords[c][1] - lngLat.lat;
              const dist = dx * dx + dy * dy;
              if (dist < bestDist) {
                bestDist = dist;
                bestName = name;
              }
            }
          }
        }

        return bestName;
      } catch (_) {
        return null;
      }
    }

    map.on('click', (e) => {
      if (isOrderingMode) {
        if (callbacks && typeof callbacks.onOrderingBackgroundClick === 'function') {
          callbacks.onOrderingBackgroundClick();
        }
        return;
      }
      if (callbacks && typeof callbacks.onMapClick === 'function') {
        const streetHint = findNearestStreetName(e.lngLat);
        callbacks.onMapClick(e.lngLat.lat, e.lngLat.lng, streetHint);
      }
    });

    function escapeHtml(text) {
      const div = document.createElement('div');
      div.textContent = text || '';
      return div.innerHTML;
    }

    function clearMarkers() {
      while (activeMarkers.length > 0) {
        const m = activeMarkers.pop();
        m.remove();
      }
      markerById.clear();
    }

    function render(state) {
      isOrderingMode = Boolean(state.orderingMode);
      const byId = new Map(state.stops.map((s) => [s.id, s]));
      const sequenceIndexById = new Map(
        (state.sequenceOrderIds || []).map((id, i) => [id, i + 1])
      );

      latestLineStops = isOrderingMode
        ? (state.sequenceOrderIds || []).map((id) => byId.get(id)).filter(Boolean)
        : state.stops;

      clearMarkers();
      updateRouteLine(latestLineStops);

      state.stops.forEach((stop, index) => {
        const assignedOrder = sequenceIndexById.get(stop.id);
        const orderNumber = isOrderingMode ? assignedOrder || '•' : index + 1;
        const isSelected = stop.id === state.selectedStopId;

        const classes = ['pin-badge'];
        if (isOrderingMode) {
          classes.push(assignedOrder ? 'assigned' : 'unassigned');
        } else {
          if (stop.delivered) classes.push('delivered');
          if (isSelected) classes.push('selected');
        }

        const el = document.createElement('div');
        el.className = 'delivery-marker';
        el.innerHTML = `<div class="${classes.join(' ')}"><span>${orderNumber}</span></div>`;

        const statusLabel = stop.delivered ? 'Entregado' : 'Pendiente';
        const noteHtml = stop.note
          ? `<div style="margin-top:4px;font-size:12px;color:#475569;">Nota: ${escapeHtml(stop.note)}</div>`
          : '';

        const popup = new maplibregl.Popup({ offset: 28 }).setHTML(
          `<div style="min-width:170px;font-family:inherit;">
            <strong style="font-size:13px;">Parada #${orderNumber} · ${statusLabel}</strong>
            <div style="margin-top:3px;font-size:12.5px;">${escapeHtml(stop.address)}</div>
            ${noteHtml}
            <div style="margin-top:6px;font-size:11px;color:#64748b;">Podés arrastrar este pin para ajustar la ubicación</div>
          </div>`
        );

        const marker = new maplibregl.Marker({
          element: el,
          anchor: 'bottom',
          draggable: !isOrderingMode,
        })
          .setLngLat([stop.lng, stop.lat])
          .setPopup(popup)
          .addTo(map);

        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (callbacks && typeof callbacks.onMarkerSelect === 'function') {
            callbacks.onMarkerSelect(stop.id);
          }
          if (!isOrderingMode) {
            marker.togglePopup();
          }
        });

        marker.on('dragend', () => {
          const pos = marker.getLngLat();
          if (callbacks && typeof callbacks.onMarkerMoved === 'function') {
            const streetHint = findNearestStreetName(pos);
            callbacks.onMarkerMoved(stop.id, pos.lat, pos.lng, streetHint);
          }
        });

        activeMarkers.push(marker);
        markerById.set(stop.id, marker);
      });
    }

    function setView(lat, lng, zoom) {
      map.flyTo({
        center: [lng, lat],
        zoom: zoom || map.getZoom(),
        essential: true,
      });
    }

    function focusStop(stop) {
      if (!stop) return;
      map.flyTo({
        center: [stop.lng, stop.lat],
        zoom: Math.max(map.getZoom(), 15),
        essential: true,
      });
      const marker = markerById.get(stop.id);
      if (marker) {
        const popup = marker.getPopup();
        if (popup && !popup.isOpen()) {
          marker.togglePopup();
        }
      }
    }

    function showSearchMarker(lat, lng, label) {
      if (searchMarker) {
        searchMarker.remove();
      }
      const el = document.createElement('div');
      el.className = 'search-pin';
      el.addEventListener('click', (ev) => ev.stopPropagation());

      const popup = new maplibregl.Popup({ offset: 14 }).setHTML(
        `<strong>${escapeHtml(label)}</strong><br/><span style="font-size:11.5px;">Tocá cerca de aquí para marcar una parada</span>`
      );

      searchMarker = new maplibregl.Marker({ element: el })
        .setLngLat([lng, lat])
        .setPopup(popup)
        .addTo(map);

      searchMarker.togglePopup();
      map.flyTo({
        center: [lng, lat],
        zoom: 16,
        essential: true,
      });
    }

    function invalidateSize() {
      setTimeout(() => {
        map.resize();
      }, 60);
    }

    return {
      render,
      setView,
      focusStop,
      invalidateSize,
      showSearchMarker,
    };
  }

  global.RutaGo = global.RutaGo || {};
  global.RutaGo.createMapController = createMapController;
})(window);
