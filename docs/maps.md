# Route maps

Matthew, Dec 21-22, 2026: "a clearer map instead of the dark one", with a choice of layer. He picked A: Apple's light map in both looks.

| Where | Map | Key |
| --- | --- | --- |
| iPhone app | Apple's own map, as a picture of what's on screen (`ios/App/App/MilesetMapPlugin.swift`) | none |
| Web app at app.milesetapp.com | Apple's live map (MapKit JS), under the route | `MAPKIT_TOKEN` in index.html |
| Web app anywhere else (app.hybrdrunning.com, a local copy) | OpenStreetMap, light, no layer button | none |
| Apple's map can't load, key refused, or over the daily limit | OpenStreetMap, no layer button | none |
| A friend's shared route (Dec 30, held as `friendmap`) | the same maps, always Standard, no zoom or layer button | as above |
| Nothing loads (offline) | the route drawn on its own | none |

- All of it goes through `mapBase()` in index.html. Leaflet draws the route, dots and gestures on top.
- The layer button (Standard, Satellite, Hybrid) is on a workout's map and its full-screen one. The choice is kept on the phone (`hy-map`).
  Activities cards and the Run complete screen are always Standard.
- A friend's route shows only the pieces the server stored: at least 400 m from the start and finish. The app draws no start or finish dot,
  never joins the pieces, and frames the map on those pieces alone. The server sends a friend the distance to a tenth of a mile, because the
  exact total minus the line on the map gives the length of the hidden part. Tests: `tests/friend_maps.mjs`, `tests/community.mjs`.
- `MAPKIT_TOKEN` is public by design: every browser that opens the web app gets it. Apple only accepts it from app.milesetapp.com, and it
  doesn't expire. To replace it: Apple developer account > Certificates, Identifiers & Profiles > Services > Maps > Tokens. To add an
  address, make a token for it and extend `MAPKIT_HOST`. Free up to 250,000 map views a day.
- Never put an Apple map in a share picture: whether that's allowed isn't confirmed. Share pictures use OpenStreetMap data with credit.
- Tests: `tests/map_layers.mjs` (stand-ins for Apple). Apple's real maps can't be reached from a cloud workspace; push a
  `claude/preview-shots-maps` branch to picture them on a Mac runner.
