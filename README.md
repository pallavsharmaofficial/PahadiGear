# PahadiGear

Off-road driving in a Jimny on real roads and treks of Himachal Pradesh and Uttarakhand, with a real clutch and gearbox. Drive alone, race, or explore live with a friend anywhere in the world.

**Play:** https://pallavsharmaofficial.github.io/PahadiGear/
**Android app:** https://github.com/pallavsharmaofficial/PahadiGear/releases/download/latest/pahadigear.apk

![Screens](docs/shot.jpg)

## Places
| Map | State | Routes |
|---|---|---|
| Rohtang La | Himachal | Marhi to Rohtang, Koksar, Gramphu |
| Kaza, Key & Kibber | Himachal | Key, Kibber and Chicham, Hikkim, Langza |
| Kunzum & Chandratal | Himachal | Chandratal track, Batal to Kunzum |
| Sach Pass | Himachal | Alwas to Sach Pass, Killar side |
| Jalori Pass | Himachal | Shoja, Khanag, Serolsar trail |
| Chopta & Tungnath | Uttarakhand | Chopta road, Tungnath, Mandal |
| Badrinath & Mana | Uttarakhand | Badrinath, Mana, Mana Pass track, Vasudhara |
| Sankri & Har Ki Dun | Uttarakhand | Taluka, Sankri, Kedarkantha, Gangwar |

Each map is a 16 x 16 km square at true scale, with the surrounding ranges out to about 50 km.

## Controls
| Key | Action | Key | Action |
|---|---|---|---|
| Shift | Clutch | X | 2H, 4H, 4L |
| W / S | Gas / brake | I | Ignition |
| A / D | Steer | Space | Handbrake |
| 1 to 5, 6, 0 | Gears, reverse, neutral | F | Winch |
| E / Q | Gear up / down | R | Back to the road |
| C, L, H | Camera, lights, horn | Esc | Menu |

Phones get a steering wheel (or tilt), three analogue pedals and an H-gate. Gamepads work. Choose real clutch, auto clutch or automatic in the menu.

## Driving with a friend
Press "Drive with a friend" and send the 6-letter code or link. The host picks the place and can start a race from the menu. Up to four can join. Positions travel directly between players (WebRTC). When a network blocks that, as mobile data often does, they go through public MQTT brokers instead, encrypted with a key made from the room code. Those brokers are free public services with no uptime promise.

## What is real and what is not
- Real: terrain (30 m elevation data), roads, trails, rivers, villages, place names, satellite colour, gear ratios, torque, weight, wheelbase and power loss with altitude.
- Simulated at 480 steps a second: live axles, springs and dampers, tyre grip per surface, clutch, stalling, engine braking, transfer case.
- Made up: anything smaller than the 30 m data shows. That means ruts, rocks, individual trees and the look of each house.
- The names are real but many of these trails are for walking only. Drive them here, not there.

## Run it
```
npm install
npm run dev
npm test
```
`tools/` rebuilds the maps from the source data: `fetch_overture.py`, `fetch_rasters.py`, then `build_packs.py`. The key in `android/` only signs sideloaded test builds; a Play Store release needs a private one.

## Credits
- Elevation: produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA; all rights reserved.
- Colour: contains modified Copernicus Sentinel data. Land cover: © ESA WorldCover project, CC BY 4.0.
- Map data: © OpenStreetMap contributors and Overture Maps Foundation, [ODbL](https://opendatacommons.org/licenses/odbl/).
- Ground photo scans: Poly Haven (CC0).
- Built with three.js and MQTT.js. Fonts: Khand and Mukta (OFL).

An independent fan project, not connected with Suzuki or Maruti Suzuki.
