(function (global) {
  'use strict';

  const CITIES = {
    'san-luis-ar': {
      id: 'san-luis-ar',
      name: 'San Luis, Argentina',
      lat: -33.3017,
      lng: -66.3378,
      zoom: 13,
      countryCode: 'ar',
      searchSuffix: 'San Luis, Argentina',
    },
    'san-luis-potosi-mx': {
      id: 'san-luis-potosi-mx',
      name: 'San Luis Potosí, México',
      lat: 22.1565,
      lng: -100.9855,
      zoom: 13,
      countryCode: 'mx',
      searchSuffix: 'San Luis Potosí, México',
    },
    'san-luis-rc-mx': {
      id: 'san-luis-rc-mx',
      name: 'San Luis Río Colorado, MX',
      lat: 32.4561,
      lng: -114.7719,
      zoom: 13,
      countryCode: 'mx',
      searchSuffix: 'San Luis Río Colorado, México',
    },
  };

  function getCity(cityId) {
    return CITIES[cityId] || CITIES['san-luis-ar'];
  }

  function listCities() {
    return Object.values(CITIES);
  }

  global.RutaGo = global.RutaGo || {};
  global.RutaGo.Cities = {
    DEFAULT_CITY_ID: 'san-luis-ar',
    getCity,
    listCities,
  };
})(window);
