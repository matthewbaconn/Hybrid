// A made-up forecast for tests, in the shape GET /api/weather answers with (api/weather.mjs). Takes the hour-by-hour lists the tests
// already keep. Use mockWx AFTER the test's other API routes: Playwright tries the newest route first.
const COND = {0: "Clear", 1: "Mostly clear", 2: "Partly cloudy", 3: "Cloudy", 61: "Light rain", 63: "Rain"};
export const wxShape = j => { const c = j.current, h = j.hourly, d = j.daily;
  return {now: {temp_f: Math.round(c.temperature_2m), feels_f: Math.round(c.apparent_temperature), dew_f: Math.round(c.dew_point_2m), cond: COND[c.weather_code] || "—", precip_pct: h.precipitation_probability[0]},
    today: {lo_f: Math.round(d.temperature_2m_min[0]), hi_f: Math.round(d.temperature_2m_max[0])},
    hours: h.time.map((t, i) => ({t, temp_f: h.temperature_2m[i], feels_f: h.apparent_temperature[i], dew_f: h.dew_point_2m[i], precip_pct: h.precipitation_probability[i], wind_mph: h.wind_speed_10m ? h.wind_speed_10m[i] : null, cond: COND[h.weather_code[i]] || ""}))}; };
export const WX_URL = /\/api\/weather\?/;
export const mockWx = (p, j) => p.route(WX_URL, r => r.fulfill({json: wxShape(j)}));
