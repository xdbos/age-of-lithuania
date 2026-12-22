# Age of Lithuania

**[Open the live map](https://age-of-lithuania.xdbos.workers.dev)**

A live traffic map of Lithuania in the style of Age of Empires II. Cars are scouts, buses are siege rams, and ships sail in and out of Klaipėda.
Drag to move, scroll to zoom, click a unit to see what it really is.

![Klaipėda harbour by day, with ships at the quays and scouts on the roads](docs/klaipeda.jpg)
![Vilnius, Kaunas and Alytus at night, under drifting clouds](docs/night.jpg)

## What the units mean

| On the map | Really is | How live |
|---|---|---|
| Scouts on numbered roads | Traffic measured by eismoinfo.lt road sensors | Numbers and speed follow the sensors; each rider is illustrative |
| Scouts on city streets | Estimate from the highway sensors around that city | Estimated |
| Siege rams | Trolleybuses | Real GPS position |
| Capped rams | Express buses (routes ending in G) | Real GPS position |
| Battering rams | Other buses | Real GPS position |
| Trade cogs | Cargo ships | Real position |
| Heavy galleons | Tankers | Real position |
| Transport ships | Passenger ships and ferries | Real position |
| Fishing ships | Fishing and pleasure boats | Real position |
| Galleys | Tugs, pilots, service vessels | Real position |
| War galleys | Navy ships | Real position |
| Villager hammering at a building site | Roadworks on a state road | Live notice; the building rises as the planned end date comes closer |
| Palisade across a road | Closed road | Live notice |

Buses: Vilnius, Kaunas, Klaipėda, Panevėžys, Alytus, Druskininkai. No public feed was found for Šiauliai.
Scout factions are decoration. They do not show where a vehicle is from.

## Run it yourself

Needs Node 22 or newer. Nothing to install:

    node server.mjs

Then open http://localhost:8080.

## Ships

Ships come from https://openwaters.io/ais/, read directly by the page every minute. No account or key needed.
It is free for personal use only: a commercial or ad-supported site needs their paid plan.
Ships with the Lithuanian flag report a Lithuanian destination.

## Weather

Clouds, wind, rain, snowfall and snow on the ground come from https://open-meteo.com/, read directly by the page every 15 minutes at 48 places.
It is free for non-commercial use only. Turn it off under Settings.

## Hills

Slopes are lit from the right. Lithuania is quite flat, so the relief is strongly exaggerated. The ground itself stays flat.

## Night

The map darkens with the real sun over Lithuania. Turn it off under Settings.

## Sound

The jingle, music and hoofbeats are original and made in the browser (`public/synth.js`). To use your own recordings, see `public/sound/README.txt`.
Most browsers stay silent until the first click on the page.

## Putting it online

`npx wrangler@4 login`, then `npm run deploy`. It runs on the free plan of Cloudflare Workers (`worker.mjs`, `wrangler.json`).
Files in `public/sound` are never uploaded, so the public version plays the built-in sounds.

## Rebuilding

- Tests: `npm test`
- Sprites (models are in `tools/sprites.js`): `npm install`, then `npm run sprites`. Needs Chrome or Edge.
- Map data: `bash tools/fetch_osm.sh`, `python tools/fetch_land.py`, `python tools/fetch_land_wide.py src`, then `python tools/build_map.py src`. Needs numpy, pillow, pyproj and rasterio.

### Close-up buildings

Zoom in anywhere in Lithuania to see the buildings in their real place and shape, from OpenStreetMap, dressed in medieval walls and roofs. Heights are estimates where the map does not list them. The finished pieces (about 190 MB) are not in this repository; without them the map still works, but keeps its simple houses up close. To build them:

1. Download `lithuania-latest.osm.pbf` from https://download.geofabrik.de/europe/lithuania.html
2. `python tools/fetch_detail.py lithuania-latest.osm.pbf squares` (also needs the `osmium` package)
3. `python tools/fetch_land20.py src`, then `python tools/detail_land.py src squares` draws the ground
4. `node tools/build_detail.mjs squares` shapes the buildings; add square names such as `58_606` to redo only those

## Credits

Roads © OpenStreetMap contributors (ODbL). Land cover © ESA WorldCover 2021 (CC BY 4.0). Heights produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. Live data: eismoinfo.lt, roadworks from Via Lietuva (CC BY 4.0), stops.lt, weather from [Open-Meteo](https://open-meteo.com/) (CC BY 4.0), [Open Waters AIS](https://openwaters.io/ais/), [AISHub](https://www.aishub.net).
All artwork is original. This is a fan project, not affiliated with or endorsed by Microsoft.
