(function (global) {
  'use strict';

  function createDeliveryListUI(elements, callbacks) {
    let activeDragCleanup = null;

    function createEmptyState(cityName) {
      const div = document.createElement('div');
      div.className = 'empty-state';
      div.innerHTML =
        '<div class="empty-icon" aria-hidden="true">📍</div>' +
        '<h3>Tu hoja de ruta está vacía</h3>' +
        '<p>Hacé clic o tocá sobre el mapa de <strong></strong> para ir marcando cada entrega. Después podés asignar el orden 1, 2, 3 arrastrando o editando el número.</p>';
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

    function attachDragHandlers(handle, card, stopId, startIndex, container) {
      handle.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.preventDefault();

        if (activeDragCleanup) {
          activeDragCleanup();
        }

        const startY = e.clientY;
        const initialScrollTop = container.scrollTop;
        let currentClientY = e.clientY;
        let targetIndex = startIndex;
        let autoScrollFrame = null;

        const allCards = Array.from(container.querySelectorAll('.stop-card'));
        const otherCards = allCards.filter((c) => c !== card);

        card.classList.add('dragging');
        handle.classList.add('grabbing');

        function clearDropIndicators() {
          otherCards.forEach((c) => {
            c.classList.remove('drop-before', 'drop-after');
          });
        }

        function updatePosition() {
          const scrollDelta = container.scrollTop - initialScrollTop;
          const deltaY = currentClientY - startY + scrollDelta;
          card.style.transform = `translateY(${deltaY}px)`;

          let insertSlot = 0;
          for (let i = 0; i < otherCards.length; i++) {
            const rect = otherCards[i].getBoundingClientRect();
            const midpoint = rect.top + rect.height / 2;
            if (currentClientY > midpoint) {
              insertSlot = i + 1;
            }
          }

          targetIndex = insertSlot;
          clearDropIndicators();

          if (targetIndex !== startIndex) {
            if (insertSlot < otherCards.length) {
              otherCards[insertSlot].classList.add('drop-before');
            } else if (otherCards.length > 0) {
              otherCards[otherCards.length - 1].classList.add('drop-after');
            }
          }
        }

        function stepAutoScroll() {
          const containerRect = container.getBoundingClientRect();
          const edgeThreshold = 46;
          let scrollStep = 0;

          if (currentClientY < containerRect.top + edgeThreshold) {
            scrollStep = -7;
          } else if (currentClientY > containerRect.bottom - edgeThreshold) {
            scrollStep = 7;
          }

          if (scrollStep !== 0) {
            container.scrollTop += scrollStep;
            updatePosition();
            autoScrollFrame = requestAnimationFrame(stepAutoScroll);
          } else {
            autoScrollFrame = null;
          }
        }

        function onPointerMove(moveEvent) {
          currentClientY = moveEvent.clientY;
          updatePosition();
          if (!autoScrollFrame) {
            const containerRect = container.getBoundingClientRect();
            if (
              currentClientY < containerRect.top + 46 ||
              currentClientY > containerRect.bottom - 46
            ) {
              autoScrollFrame = requestAnimationFrame(stepAutoScroll);
            }
          }
        }

        function cleanup(commit) {
          global.removeEventListener('pointermove', onPointerMove);
          global.removeEventListener('pointerup', onPointerUp);
          global.removeEventListener('pointercancel', onPointerCancel);
          if (autoScrollFrame) {
            cancelAnimationFrame(autoScrollFrame);
            autoScrollFrame = null;
          }
          clearDropIndicators();
          card.classList.remove('dragging');
          handle.classList.remove('grabbing');
          card.style.transform = '';
          activeDragCleanup = null;

          if (commit && targetIndex !== startIndex) {
            callbacks.onMoveStopToIndex(stopId, targetIndex);
          }
        }

        function onPointerUp() {
          cleanup(true);
        }

        function onPointerCancel() {
          cleanup(false);
        }

        activeDragCleanup = () => cleanup(false);

        global.addEventListener('pointermove', onPointerMove);
        global.addEventListener('pointerup', onPointerUp);
        global.addEventListener('pointercancel', onPointerCancel);
      });
    }

    function render(state, city, totalDistanceKm) {
      if (activeDragCleanup) {
        activeDragCleanup();
      }

      const total = state.stops.length;
      const deliveredCount = state.stops.filter((s) => s.delivered).length;
      const pct = total > 0 ? Math.round((deliveredCount / total) * 100) : 0;
      const canDragReorder = state.filter === 'all' && total > 1;

      // Update summary stats
      elements.statTotal.textContent = String(total);
      elements.statDone.textContent = `${deliveredCount} / ${total}`;
      elements.statDistance.textContent = `${totalDistanceKm.toFixed(1)} km`;
      elements.progressFill.style.width = `${pct}%`;

      if (total === 0) {
        elements.listSubtitle.textContent = 'Marcá puntos en el mapa para armar tu recorrido.';
      } else if (state.filter !== 'all') {
        elements.listSubtitle.textContent = 'Cambiá al filtro "Todas" para reordenar arrastrando.';
      } else if (total === 1) {
        elements.listSubtitle.textContent = '1 parada cargada · Agregá más puntos en el mapa.';
      } else {
        elements.listSubtitle.textContent = `${total} entregas · Arrastrá desde ⠿ o tocá el número para ordenar.`;
      }

      elements.copyListBtn.disabled = total === 0;
      elements.printListBtn.disabled = total === 0;

      // Update filter pills
      elements.filterPills.forEach((pill) => {
        pill.classList.toggle('active', pill.dataset.filter === state.filter);
      });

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

        if (canDragReorder) {
          const dragHandle = document.createElement('button');
          dragHandle.type = 'button';
          dragHandle.className = 'drag-handle';
          dragHandle.title = 'Arrastrar para cambiar de posición';
          dragHandle.setAttribute('aria-label', `Reordenar parada ${orderNumber}`);
          dragHandle.textContent = '⠿';
          attachDragHandlers(dragHandle, card, stop.id, orderNumber - 1, container);
          card.appendChild(dragHandle);
        }

        const badgeWrap = document.createElement('div');
        badgeWrap.className = 'stop-badge-wrap';

        const badge = document.createElement('button');
        badge.type = 'button';
        badge.className = 'stop-order-badge';
        badge.title = total > 1 ? 'Tocá para asignar número de orden' : 'Parada #1';
        badge.textContent = stop.delivered ? '✓' : String(orderNumber);

        badge.addEventListener('click', (e) => {
          e.stopPropagation();
          if (total <= 1) {
            if (typeof callbacks.onNeedMoreStops === 'function') {
              callbacks.onNeedMoreStops();
            }
            return;
          }
          const orderInput = document.createElement('input');
          orderInput.type = 'text';
          orderInput.inputMode = 'numeric';
          orderInput.pattern = '[0-9]*';
          orderInput.className = 'stop-order-input';
          orderInput.value = String(orderNumber);
          orderInput.maxLength = 3;
          orderInput.setAttribute('aria-label', `Nuevo número de orden para parada ${orderNumber}`);

          const openedAt = Date.now();
          let done = false;
          const finishOrder = (save) => {
            if (done) return;
            done = true;
            const digits = orderInput.value.replace(/\D+/g, '');
            const parsed = parseInt(digits, 10);
            if (save && !Number.isNaN(parsed)) {
              const targetIdx = Math.max(0, Math.min(total - 1, parsed - 1));
              if (targetIdx !== orderNumber - 1) {
                callbacks.onMoveStopToIndex(stop.id, targetIdx);
                return;
              }
            }
            if (orderInput.parentNode === badgeWrap) {
              badgeWrap.replaceChild(badge, orderInput);
            }
          };

          orderInput.addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter') {
              ev.preventDefault();
              finishOrder(true);
            } else if (ev.key === 'Escape') {
              finishOrder(false);
            }
          });
          orderInput.addEventListener('blur', () => {
            if (Date.now() - openedAt < 120) {
              orderInput.focus();
              return;
            }
            finishOrder(true);
          });

          badgeWrap.replaceChild(orderInput, badge);
          orderInput.focus();
          try {
            orderInput.select();
          } catch (_) {}
        });

        badgeWrap.appendChild(badge);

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
        coordsEl.textContent = `Orden #${orderNumber} · ${stop.lat.toFixed(4)}, ${stop.lng.toFixed(4)}`;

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

        card.appendChild(badgeWrap);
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
