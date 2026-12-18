(function (global) {
  'use strict';

  function createDeliveryListUI(elements, callbacks) {
    function createEmptyState(cityName) {
      const div = document.createElement('div');
      div.className = 'empty-state';
      div.innerHTML =
        '<div class="empty-icon" aria-hidden="true">📍</div>' +
        '<h3>Tu hoja de ruta está vacía</h3>' +
        '<p>Hacé clic o tocá sobre el mapa de <strong></strong> para ir marcando cada entrega en el orden que querés recorrerlas (de 10 a 60 paradas diarias).</p>';
      div.querySelector('strong').textContent = cityName;
      return div;
    }

    function createNoFilterMatches() {
      const div = document.createElement('div');
      div.className = 'empty-state';
      div.innerHTML =
        '<div class="empty-icon" aria-hidden="true">✅</div>' +
        '<h3>No hay entregas en este filtro</h3>' +
        '<p>Cambiá el filtro arriba para ver el resto de tus paradas.</p>';
      return div;
    }

    function render(state, city, totalDistanceKm) {
      const total = state.stops.length;
      const deliveredCount = state.stops.filter((s) => s.delivered).length;
      const pct = total > 0 ? Math.round((deliveredCount / total) * 100) : 0;

      // Update summary stats
      elements.statTotal.textContent = String(total);
      elements.statDone.textContent = `${deliveredCount} / ${total}`;
      elements.statDistance.textContent = `${totalDistanceKm.toFixed(1)} km`;
      elements.progressFill.style.width = `${pct}%`;

      if (total === 0) {
        elements.listSubtitle.textContent = 'Marcá puntos en el mapa para armar tu recorrido.';
      } else if (total < 10) {
        elements.listSubtitle.textContent = `${total} ${total === 1 ? 'parada cargada' : 'paradas cargadas'} · Podés seguir agregando.`;
      } else if (total <= 60) {
        elements.listSubtitle.textContent = `Ruta lista con ${total} entregas en orden de recorrido.`;
      } else {
        elements.listSubtitle.textContent = `Ruta extensa (${total} entregas). Revisá el orden antes de salir.`;
      }

      elements.copyListBtn.disabled = total === 0;
      elements.printListBtn.disabled = total === 0;

      // Update filter pills
      elements.filterPills.forEach((pill) => {
        pill.classList.toggle('active', pill.dataset.filter === state.filter);
      });

      // Render cards
      const container = elements.container;
      container.innerHTML = '';

      if (total === 0) {
        container.appendChild(createEmptyState(city.name));
        return;
      }

      const indexedStops = state.stops.map((stop, idx) => ({
        stop,
        orderNumber: idx + 1,
      }));

      const visibleStops = indexedStops.filter(({ stop }) => {
        if (state.filter === 'pending') return !stop.delivered;
        if (state.filter === 'delivered') return stop.delivered;
        return true;
      });

      if (visibleStops.length === 0) {
        container.appendChild(createNoFilterMatches());
        return;
      }

      const fragment = document.createDocumentFragment();

      visibleStops.forEach(({ stop, orderNumber }) => {
        const card = document.createElement('article');
        card.className = 'stop-card';
        if (stop.delivered) card.classList.add('delivered');
        if (stop.id === state.selectedStopId) card.classList.add('selected');
        card.dataset.stopId = stop.id;

        const badge = document.createElement('button');
        badge.type = 'button';
        badge.className = 'stop-order-badge';
        badge.title = 'Ver este punto en el mapa';
        badge.textContent = stop.delivered ? '✓' : String(orderNumber);
        badge.addEventListener('click', () => callbacks.onFocusStop(stop.id));

        const content = document.createElement('div');
        content.className = 'stop-content';

        const titleRow = document.createElement('div');
        titleRow.className = 'stop-title-row';

        const addressEl = document.createElement('div');
        addressEl.className = 'stop-address';
        addressEl.textContent = stop.address;
        addressEl.title = 'Centrar mapa en esta entrega';
        addressEl.addEventListener('click', () => callbacks.onFocusStop(stop.id));

        const editAddrBtn = document.createElement('button');
        editAddrBtn.type = 'button';
        editAddrBtn.className = 'edit-address-btn';
        editAddrBtn.title = 'Editar dirección o altura';
        editAddrBtn.setAttribute('aria-label', `Editar dirección de parada ${orderNumber}`);
        editAddrBtn.textContent = '✎';
        editAddrBtn.addEventListener('click', () => {
          const input = document.createElement('input');
          input.type = 'text';
          input.className = 'stop-address-edit';
          input.value = stop.address;
          input.maxLength = 120;

          let committed = false;
          const finish = (save) => {
            if (committed) return;
            committed = true;
            const val = input.value.trim();
            if (save && val && val !== stop.address) {
              callbacks.onUpdateAddress(stop.id, val);
              return;
            }
            if (input.parentNode === titleRow) {
              titleRow.replaceChild(addressEl, input);
            }
            editAddrBtn.style.display = '';
          };

          input.addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter') {
              ev.preventDefault();
              finish(true);
            } else if (ev.key === 'Escape') {
              finish(false);
            }
          });
          input.addEventListener('blur', () => finish(true));

          editAddrBtn.style.display = 'none';
          titleRow.replaceChild(input, addressEl);
          input.focus();
          input.select();
        });

        titleRow.appendChild(addressEl);
        titleRow.appendChild(editAddrBtn);

        const coordsEl = document.createElement('div');
        coordsEl.className = 'stop-coords';
        coordsEl.textContent = `Parada #${orderNumber} · ${stop.lat.toFixed(4)}, ${stop.lng.toFixed(4)}`;

        const noteInput = document.createElement('input');
        noteInput.type = 'text';
        noteInput.className = 'stop-note-input';
        noteInput.placeholder = 'Agregar referencia (ej: portón azul, cliente Juan)...';
        noteInput.value = stop.note || '';
        noteInput.maxLength = 120;
        noteInput.setAttribute('aria-label', `Nota para parada ${orderNumber}`);
        noteInput.addEventListener('input', (e) => {
          callbacks.onUpdateNote(stop.id, e.target.value);
        });

        const actions = document.createElement('div');
        actions.className = 'stop-actions';

        const leftActions = document.createElement('div');
        leftActions.className = 'stop-actions-left';

        const doneBtn = document.createElement('button');
        doneBtn.type = 'button';
        doneBtn.className = 'chip-btn chip-btn-done' + (stop.delivered ? ' active' : '');
        doneBtn.textContent = stop.delivered ? '✓ Entregado' : 'Marcar entregado';
        doneBtn.addEventListener('click', () => callbacks.onToggleDelivered(stop.id));

        const mapsLink = document.createElement('a');
        mapsLink.className = 'chip-btn';
        mapsLink.href = `https://www.google.com/maps/dir/?api=1&destination=${stop.lat},${stop.lng}`;
        mapsLink.target = '_blank';
        mapsLink.rel = 'noopener noreferrer';
        mapsLink.textContent = 'Google Maps ↗';
        mapsLink.title = 'Abrir navegación hacia este punto';

        leftActions.appendChild(doneBtn);
        leftActions.appendChild(mapsLink);

        const rightActions = document.createElement('div');
        rightActions.className = 'stop-actions-right';

        const upBtn = document.createElement('button');
        upBtn.type = 'button';
        upBtn.className = 'chip-btn';
        upBtn.textContent = '↑';
        upBtn.title = 'Subir en el orden';
        upBtn.disabled = orderNumber === 1;
        upBtn.addEventListener('click', () => callbacks.onMoveStop(stop.id, -1));

        const downBtn = document.createElement('button');
        downBtn.type = 'button';
        downBtn.className = 'chip-btn';
        downBtn.textContent = '↓';
        downBtn.title = 'Bajar en el orden';
        downBtn.disabled = orderNumber === total;
        downBtn.addEventListener('click', () => callbacks.onMoveStop(stop.id, 1));

        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'chip-btn chip-btn-danger';
        removeBtn.textContent = '×';
        removeBtn.title = 'Eliminar parada';
        removeBtn.addEventListener('click', () => callbacks.onRemoveStop(stop.id));

        rightActions.appendChild(upBtn);
        rightActions.appendChild(downBtn);
        rightActions.appendChild(removeBtn);

        actions.appendChild(leftActions);
        actions.appendChild(rightActions);

        content.appendChild(titleRow);
        content.appendChild(coordsEl);
        content.appendChild(noteInput);
        content.appendChild(actions);

        card.appendChild(badge);
        card.appendChild(content);
        fragment.appendChild(card);
      });

      container.appendChild(fragment);
    }

    return {
      render,
    };
  }

  global.RutaGo = global.RutaGo || {};
  global.RutaGo.createDeliveryListUI = createDeliveryListUI;
})(window);
