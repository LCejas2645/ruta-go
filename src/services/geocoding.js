(function (global) {
  'use strict';

  const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org';
  const PHOTON_BASE = 'https://photon.komoot.io';
  const MIN_INTERVAL_MS = 1100;

  let lastRequestAt = 0;
  let queuePromise = Promise.resolve();

  function formatFallbackCoords(lat, lng) {
    return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  }

  function isCoordinateAddress(text) {
    return typeof text === 'string' && /^-?\d+\.\d+,\s*-?\d+\.\d+$/.test(text.trim());
  }

  function formatNominatimAddress(data) {
    if (!data || !data.address) return null;
    const a = data.address;
    const road = a.road || a.pedestrian || a.residential || a.path || a.footway || '';
    const houseNumber = a.house_number ? ` ${a.house_number}` : '';
    const neighborhood = a.neighbourhood || a.suburb || a.quarter || '';

    if (road) {
      return neighborhood ? `${road}${houseNumber} · ${neighborhood}` : `${road}${houseNumber}`;
    }
    if (a.amenity || a.building || a.shop) {
      const place = a.amenity || a.building || a.shop;
      return neighborhood ? `${place} · ${neighborhood}` : place;
    }
    if (data.name) {
      return data.name;
    }
    return null;
  }

  function formatPhotonProps(props) {
    if (!props) return null;
    const street = props.street || props.name || '';
    const houseNumber = props.housenumber ? ` ${props.housenumber}` : '';
    const district = props.district || props.suburb || '';

    if (street) {
      return district && district !== street
        ? `${street}${houseNumber} · ${district}`
        : `${street}${houseNumber}`;
    }
    return null;
  }

  function enqueueRequest(task) {
    queuePromise = queuePromise.then(async () => {
      const now = Date.now();
      const waitMs = Math.max(0, MIN_INTERVAL_MS - (now - lastRequestAt));
      if (waitMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }
      lastRequestAt = Date.now();
      return task();
    });
    return queuePromise;
  }

  async function tryNominatimReverse(lat, lng) {
    try {
      const url = `${NOMINATIM_BASE}/reverse?format=jsonv2&lat=${encodeURIComponent(
        lat
      )}&lon=${encodeURIComponent(lng)}&zoom=18&addressdetails=1&accept-language=es`;
      const response = await fetch(url);
      if (!response.ok) return null;
      const data = await response.json();
      return formatNominatimAddress(data);
    } catch (_) {
      return null;
    }
  }

  async function tryPhotonReverse(lat, lng) {
    try {
      const url = `${PHOTON_BASE}/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(
        lng
      )}&limit=3`;
      const response = await fetch(url);
      if (!response.ok) return null;
      const data = await response.json();
      const features = data && Array.isArray(data.features) ? data.features : [];
      for (let i = 0; i < features.length; i++) {
        const formatted = formatPhotonProps(features[i] && features[i].properties);
        if (formatted) return formatted;
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  function reverseGeocode(lat, lng, streetHint) {
    return enqueueRequest(async () => {
      const nominatimResult = await tryNominatimReverse(lat, lng);
      if (nominatimResult) return nominatimResult;

      const photonResult = await tryPhotonReverse(lat, lng);
      if (photonResult) return photonResult;

      if (streetHint) return streetHint;

      return formatFallbackCoords(lat, lng);
    });
  }

  async function searchAddress(query, city) {
    const trimmed = (query || '').trim();
    if (!trimmed) return null;

    const fullQuery = `${trimmed}, ${city.searchSuffix}`;

    // 1. Try Photon (fast & biased to city center)
    try {
      const photonUrl = `${PHOTON_BASE}/api/?q=${encodeURIComponent(
        fullQuery
      )}&lat=${encodeURIComponent(city.lat)}&lon=${encodeURIComponent(city.lng)}&limit=1`;
      const response = await fetch(photonUrl);
      if (response.ok) {
        const data = await response.json();
        const hit = data && Array.isArray(data.features) ? data.features[0] : null;
        if (hit && hit.geometry && Array.isArray(hit.geometry.coordinates)) {
          const [lng, lat] = hit.geometry.coordinates;
          return {
            lat: Number(lat),
            lng: Number(lng),
            label: formatPhotonProps(hit.properties) || trimmed,
          };
        }
      }
    } catch (_) {
      // Fall through to Nominatim
    }

    // 2. Fallback to Nominatim
    try {
      const nomUrl = `${NOMINATIM_BASE}/search?format=jsonv2&limit=1&countrycodes=${encodeURIComponent(
        city.countryCode
      )}&accept-language=es&q=${encodeURIComponent(fullQuery)}`;
      const response = await fetch(nomUrl);
      if (!response.ok) return null;
      const results = await response.json();
      if (!Array.isArray(results) || results.length === 0) return null;
      const hit = results[0];
      return {
        lat: parseFloat(hit.lat),
        lng: parseFloat(hit.lon),
        label: hit.display_name ? hit.display_name.split(',').slice(0, 2).join(', ') : trimmed,
      };
    } catch (_) {
      return null;
    }
  }

  global.RutaGo = global.RutaGo || {};
  global.RutaGo.Geocoding = {
    reverseGeocode,
    searchAddress,
    formatFallbackCoords,
    isCoordinateAddress,
  };
})(window);
