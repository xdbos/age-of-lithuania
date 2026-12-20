#!/bin/bash
# Downloads the OpenStreetMap extracts that build_map.py reads, into ./src. Overpass is often busy, hence the retries.
mkdir -p src
q() {
  for n in 1 2 3 4 5; do
    curl -sS --compressed -m 280 -A 'map-build-script/1.0' -o "src/$1.json" --data-urlencode "data=[out:json][timeout:250];$2" https://overpass-api.de/api/interpreter
    node -e "JSON.parse(require('fs').readFileSync('src/$1.json')).elements[0].type" 2>/dev/null && echo "$1 ok" && return
    sleep 20
  done
  echo "$1 FAILED"; exit 1
}
LT='area["ISO3166-1"="LT"][admin_level=2]->.a;'
q border 'rel["ISO3166-1"="LT"][admin_level=2];out geom;'
q roads "$LT"'way(area.a)[highway~"^(motorway|trunk|primary|secondary|tertiary)$"][ref];out tags geom;'
q places "$LT"'node(area.a)[place~"^(city|town)$"];out;'
q rivers 'way(53.88,20.9,56.46,26.9)[waterway=river][name~"^(Nemunas|Neris|Venta|Šventoji|Nevėžis|Merkys|Minija|Mūša|Jūra|Dubysa|Šešupė|Lėvuo|Danė|Akmena-Danė|Vilnia|Žeimena)$"];out tags geom;'
city() { q "city_$1" "way($2)[highway~\"^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|living_street)(_link)?\$\"];out tags geom;"; }
city vilnius 54.60,25.10,54.80,25.42
city kaunas 54.84,23.77,54.98,24.06
city klaipeda 55.60,21.07,55.79,21.26
city siauliai 55.87,23.20,55.98,23.42
city panevezys 55.69,24.28,55.78,24.45
city alytus 54.36,23.97,54.44,24.12
city druskininkai 53.99,23.92,54.05,24.06
