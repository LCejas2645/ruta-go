# RutaGo · Planificador de Entregas para Repartidores

Aplicación web **mobile-first** pensada para repartidores urbanos (10 a 60 entregas diarias) que necesitan marcar sus paradas en orden directamente sobre el mapa de su ciudad (**San Luis** por defecto) y obtener un listado claro y accionable para completar el recorrido.

---

## Qué resuelve (MVP v1)

1. **Mapa interactivo de la ciudad**: centrado en San Luis, Argentina (con selector rápido para San Luis Potosí y San Luis Río Colorado si fuera otra ciudad homónima).
2. **Marcado en orden con un toque**: cada clic/toque agrega la parada numerada (`1`, `2`, `3`...) conectada por una línea de recorrido.
3. **Ajuste fino sin borrar**: los pines se pueden arrastrar sobre el mapa para corregir la ubicación exacta.
4. **Geocodificación inversa automática**: al marcar un punto, consulta OpenStreetMap (Nominatim) en segundo plano con cola de peticiones para obtener la calle aproximada sin trabar la carga rápida.
5. **Listado final de entregas**:
   - Resumen con total de entregas, progreso completado y distancia estimada.
   - Notas/referencias editables por parada (ej. *"Portón rojo, tocar timbre"*).
   - Reordenamiento (`↑` / `↓`), eliminación con renumeración automática y botón **Marcar entregado**.
   - Enlace directo a **Google Maps** para navegar hasta cada punto.
   - Exportación rápida (**Copiar listado** para WhatsApp o **Imprimir / PDF**).
6. **Persistencia local**: guarda el progreso en `localStorage` para no perder la ruta si se recarga el navegador.

---

## Cómo ejecutarlo

No requiere instalación de Node.js ni dependencias locales para correr este MVP:

1. Hacé doble clic en `abrir-app.bat` (levanta un servidor local en `http://localhost:8765` usando PowerShell y abre el navegador automáticamente).
2. También podés abrir `index.html` directo o subir la carpeta completa a **Vercel**, **Netlify**, **Cloudflare Pages** o **GitHub Pages**.

---

## Arquitectura del proyecto

```text
reparto-san-luis/
├── index.html                  # Estructura semántica y carga de MapLibre GL + módulos
├── styles/
│   └── main.css                # Sistema de diseño responsive (desktop split + mobile tabs + print)
└── src/
    ├── config/
    │   └── cities.js           # Presets de ciudades (coordenadas, zoom, código de país)
    ├── state/
    │   └── routeStore.js       # Store observable con persistencia en localStorage y cálculo Haversine
    ├── services/
    │   ├── geocoding.js        # Búsqueda de calles y geocodificación inversa con Photon
    │   └── mapController.js    # Controlador de MapLibre GL + OpenFreeMap (pines numerados, drag & drop, ruta)
    ├── ui/
    │   └── deliveryList.js     # Renderizado del listado, filtros, notas y acciones por parada
    └── app.js                  # Orquestación de eventos, vistas mobile/desktop y exportación
```

### Decisiones técnicas pensadas para portfolio
- **Separación por capas** (`config`, `state`, `services`, `ui`): el código está desacoplado para poder migrarlo fácilmente a **React + TypeScript + Vite** o **Next.js** cuando el proyecto crezca.
- **Resiliencia en calle**: si la API de direcciones falla o no hay buena señal, la app no se bloquea y guarda las coordenadas igualmente.
- **Mobile-first real**: pensado para usarse con una mano desde el celular durante el reparto.

---

## Roadmap para convertirlo en producto / proyecto estrella de portfolio

Si querés hacer crecer esta app para conseguir trabajo o monetizarla con empresas de logística local:

- **Fase 2 — Optimización de ruta (Vendedor Viajero / TSP)**: botón *"Ordenar ruta más corta"* usando OSRM o algoritmo heurístico (Nearest Neighbor + 2-opt) cuando el repartidor carga 40 paquetes desordenados.
- **Fase 3 — Backend + PWA Offline**:
  - Migrar a **React / Next.js + TypeScript** con **IndexedDB** + Service Worker (PWA instalable).
  - Base de datos (**PostgreSQL / Supabase**) con autenticación para flotas de varios repartidores.
- **Fase 4 — Prueba de entrega (POD) y métricas**:
  - Foto/firma de entrega, horarios reales por parada, historial diario y dashboard para el dueño del negocio.
- **Fase 5 — Importación masiva**:
  - Subir un CSV/Excel o pegar una lista de direcciones para geocodificar 50 puntos automáticamente.
