"use strict";

const $ = (id) => document.getElementById(id);
const make = (tag, text, cls) => {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (cls) element.className = cls;
  return element;
};
function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    $("feedback").textContent = "Браузер не разрешает сохранить настройки между визитами.";
  }
}
const valid = (p) =>
  typeof p?.name === "string" && p.name.trim() && Number.isFinite(p.lat) && Number.isFinite(p.lon);
const minsk = { name: "Минск", country: "Беларусь", lat: 53.9002, lon: 27.5665 };
const last = read("sky-place", null);
let unit = read("sky-unit", "C") === "F" ? "F" : "C";
let favorites = read("favorites", []);
if (!Array.isArray(favorites)) favorites = [];
favorites = favorites.filter((p) => valid(p) || (typeof p === "string" && p.trim()));
const nameOf = (p) => (typeof p === "string" ? p : p.name);
const match = (a, b) =>
  valid(a) && valid(b)
    ? a.lat === b.lat && a.lon === b.lon
    : nameOf(a).toLowerCase() === nameOf(b).toLowerCase();
const regionOf = (p) => [...new Set([p.region, p.country].filter((s) => s && s !== p.name))].join(", ");
let place,
  data,
  offsets = 0,
  requestNumber = 0,
  pending;
const degrees = (v) => Math.round(unit === "C" ? v : v * 1.8 + 32) + "°";
const percent = (n) => (n == null ? "—" : n + "%");
const timePart = (t) => (t ? t.slice(11, 16) : "—");
const localDate = (s, options) =>
  new Date(s.slice(0, 10) + "T12:00:00Z").toLocaleDateString("ru", { ...options, timeZone: "UTC" });
const capitalize = (s) => s[0].toUpperCase() + s.slice(1);

function weather(code) {
  if (code === 0) return ["Ясно", "sun"];
  if (code === 1 || code === 2)
    return [code === 1 ? "Преимущественно ясно" : "Переменная облачность", "part"];
  if (code === 3) return ["Пасмурно", "cloud"];
  if (code < 50) return ["Туман", "fog"];
  if (code < 60) return ["Морось", "rain"];
  if (code < 70) return ["Дождь", "rain"];
  if (code < 80 || code === 85 || code === 86) return ["Снег", "snow"];
  if (code < 90) return ["Ливень", "rain"];
  return ["Гроза", "storm"];
}

// Static SVG shapes only. Place names and provider text go through textContent.
function icon(code, day = true) {
  const [label, type] = weather(code);
  const container = make("span");
  const orb = day
    ? '<circle fill="#ffb735" cx="23" cy="19" r="13"/>'
    : '<path fill="#ffd16a" d="M17 5a14 14 0 1 0 18 18A16 16 0 0 1 17 5"/>';
  const marks = {
    rain: '<path d="m14 33-2 5m11-5-2 7m11-7-2 5" stroke="#4097ea" stroke-width="3"/>',
    snow: '<path d="M11 36h.1M21 39h.1M31 36h.1" stroke="#66b4f0" stroke-width="4"/>',
    fog: '<path d="M7 34h28M13 39h18" stroke="#90b3cf" stroke-width="2.5"/>',
    storm: '<path d="M21 26h8l-6 7h4l-10 10 3-8h-5z" fill="#f9a824"/>',
  };
  const shape =
    type === "sun"
      ? orb
      : (type === "part" ? '<g transform="translate(7,-1) scale(.91)">' + orb + "</g>" : "") +
        '<path fill="#93badd" d="M12 30a7 7 0 0 1 1-14 11 11 0 0 1 21 1 7 7 0 0 1 0 13z"/>' +
        '<path fill="#d1e6fa" d="M9 31a7 7 0 0 1 0-14 10 10 0 0 1 19 2 6 6 0 1 1 1 12z"/>' +
        (marks[type] || "");
  container.innerHTML = '<svg viewBox="0 0 44 44" style="stroke:none" role="img">' + shape + "</svg>";
  const svg = container.firstChild;
  svg.setAttribute("aria-label", label);
  return svg;
}
function renderFavorites() {
  const list = $("favorites");
  list.replaceChildren();
  if (!favorites.length)
    list.textContent = "Нажмите на звезду рядом с городом, чтобы закрепить его здесь.";
  favorites.forEach((city, i) => {
    const active = place && match(city, place);
    const row = make("div", undefined, active ? "active" : "");
    const duplicate = favorites.some((other, j) => j !== i && nameOf(other) === nameOf(city));
    const label = nameOf(city) + (duplicate && regionOf(city) ? ", " + regionOf(city) : "");
    const choose = make("button", label);
    choose.title = regionOf(city) || label;
    choose.onclick = () => loadWeather(city);
    const remove = make("button", "×");
    remove.setAttribute("aria-label", "Убрать из избранного " + label);
    remove.onclick = () => {
      favorites.splice(i, 1);
      saveFavorites();
    };
    row.append(choose, remove);
    list.append(row);
  });
  const starred = place && favorites.some((p) => match(p, place));
  $("star").setAttribute("aria-pressed", String(Boolean(starred)));
  $("star").setAttribute(
    "aria-label",
    starred ? "Убрать город из избранного" : "Добавить город в избранное",
  );
}
function saveFavorites() {
  write("favorites", favorites);
  renderFavorites();
}
$("star").onclick = () => {
  const i = favorites.findIndex((city) => match(city, place));
  if (i < 0) favorites.push(place);
  else favorites.splice(i, 1);
  saveFavorites();
};

function renderHours() {
  if (!data) return;
  const series = data.hourly;
  const count = innerWidth <= 670 ? 5 : innerWidth <= 1080 ? 7 : 8;
  const start = Math.max(
    0,
    series.time.findIndex((t) => t.slice(0, 13) === data.current.time.slice(0, 13)),
  );
  const end = Math.min(24, series.time.length - start);
  offsets = Math.min(offsets, Math.max(0, end - count));
  const hours = $("hours");
  hours.replaceChildren();
  const temps = series.temperature_2m.slice(start + offsets, start + offsets + count);
  const low = Math.min(...temps),
    high = Math.max(...temps);
  const width = hours.clientWidth || 560;
  const points = temps.map((temp, n) => {
    const i = start + offsets + n;
    const node = make("div", undefined, "hour");
    const label = i === start ? "Сейчас" : timePart(series.time[i]);
    const p = percent(series.precipitation_probability[i]);
    const chance = make("small", p);
    chance.title = "Вероятность осадков";
    chance.setAttribute("aria-label", chance.title + " " + p);
    node.append(
      make("span", label),
      icon(series.weather_code[i], series.is_day[i]),
      make("b", degrees(temp)),
      chance,
    );
    hours.append(node);
    return [
      ((n + 0.5) * width) / temps.length,
      high === low ? 34 : 52 - ((temp - low) * 37) / (high - low),
    ];
  });
  const chart = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  chart.setAttribute("class", "chart");
  chart.setAttribute("aria-hidden", "true");
  chart.setAttribute("viewBox", "0 0 " + width + " 73");
  let path = "M0 " + points[0][1] + " L" + points[0];
  for (let n = 1; n < points.length; n++) {
    const [x, y] = points[n],
      [px, py] = points[n - 1];
    const mid = (x + px) / 2;
    path += " C" + mid + " " + py + " " + mid + " " + y + " " + x + " " + y;
  }
  path += " H" + width;
  chart.innerHTML =
    '<defs><linearGradient id="fill" x2="0" y2="1"><stop stop-color="#75b3ff" stop-opacity=".32"/><stop offset="1" stop-color="#75b3ff" stop-opacity=".02"/></linearGradient></defs>' +
    '<path fill="url(#fill)" stroke="none" d="' +
    path +
    'V73H0Z"/><path stroke="#3274dd" stroke-width="2.5" d="' +
    path +
    '"/>' +
    points
      .map(
        ([x, y]) =>
          '<circle cx="' +
          x +
          '" cy="' +
          y +
          '" r="3.5" fill="white" stroke="#3274dd" stroke-width="2"/>',
      )
      .join("");
  hours.append(chart);
  $("prev").disabled = offsets === 0;
  $("next").disabled = offsets + count >= end;
  $("prev").onclick = () => {
    offsets = Math.max(0, offsets - count);
    renderHours();
  };
  $("next").onclick = () => {
    offsets += count;
    renderHours();
  };
}
function renderDays() {
  const days = $("days"),
    d = data.daily;
  const cold = Math.min(...d.temperature_2m_min),
    hot = Math.max(...d.temperature_2m_max);
  const span = hot - cold || 1;
  days.replaceChildren();
  d.time.forEach((t, i) => {
    const day = make("div", undefined, "day");
    const label =
      i === 0
        ? "Сегодня"
        : i === 1
          ? "Завтра"
          : capitalize(localDate(t, { weekday: "short", day: "numeric", month: "short" }));
    const lo = d.temperature_2m_min[i],
      hi = d.temperature_2m_max[i];
    const bar = make("span", undefined, "bar"),
      range = make("i");
    range.style.left = (96 * (lo - cold)) / span + "%";
    range.style.width = 4 + (96 * (hi - lo)) / span + "%";
    bar.append(range);
    const symbol = icon(d.weather_code[i]);
    day.title =
      weather(d.weather_code[i])[0] +
      " · Вероятность осадков " +
      percent(d.precipitation_probability_max[i]);
    day.append(
      make("span", label),
      symbol,
      make("span", degrees(lo), "low"),
      bar,
      make("span", degrees(hi)),
    );
    days.append(day);
  });
  $("rise").textContent = timePart(d.sunrise[0]);
  $("set").textContent = timePart(d.sunset[0]);
  const minutes = (value) => Number(value?.slice(11, 13)) * 60 + Number(value?.slice(14, 16));
  const rise = minutes(d.sunrise[0]),
    set = minutes(d.sunset[0]);
  const fraction = (minutes(data.current.time) - rise) / (set - rise);
  $("sun").style.display = fraction >= 0 && fraction <= 1 ? "" : "none";
  if (fraction >= 0 && fraction <= 1) {
    const width = $("sun").ownerSVGElement.clientWidth;
    const x = 1 + 298 * fraction;
    $("sun").setAttribute(
      "transform",
      "translate(" + x + " 0) scale(" + (300 * 48) / (width * 52) + " 1) translate(" + -x + " 0)",
    );
    $("sun").setAttribute("cx", 1 + 298 * fraction);
    $("sun").setAttribute("cy", 49 - 178 * fraction * (1 - fraction));
  }
}
function render() {
  document
    .querySelectorAll("#units button")
    .forEach((b) => b.setAttribute("aria-pressed", String(b.value === unit)));
  renderFavorites();
  if (!data) return;
  const c = data.current;
  document.title = place.name + " " + degrees(c.temperature_2m) + " — Небо";
  $("location").textContent = place.name;
  $("clock").textContent = [
    regionOf(place),
    localDate(c.time, { weekday: "long", day: "numeric", month: "long" }),
    timePart(c.time),
  ]
    .filter(Boolean)
    .join(" · ");
  $("temperature").textContent = degrees(c.temperature_2m);
  $("feels").textContent = degrees(c.apparent_temperature);
  $("humidity").textContent = percent(c.relative_humidity_2m);
  $("wind").textContent = c.wind_speed_10m.toLocaleString("ru") + " м/с";
  $("condition").replaceChildren(icon(c.weather_code, c.is_day), weather(c.weather_code)[0]);
  $("current").hidden = $("forecast").hidden = false;
  renderHours();
  renderDays();
}
document.querySelectorAll("#units button").forEach(
  (button) =>
    (button.onclick = () => {
      unit = button.value;
      write("sky-unit", unit);
      render();
    }),
);
window.addEventListener("resize", () => {
  if (data) {
    renderHours();
    renderDays();
  }
});

async function getJSON(url, args, signal) {
  const response = await fetch(url + "?" + new URLSearchParams(args), { signal });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Сервис временно недоступен.");
  return result;
}
async function loadWeather(target) {
  const number = ++requestNumber;
  pending?.abort();
  pending = new AbortController();
  const { signal } = pending;
  const status = $("feedback");
  status.textContent = "Загружаем прогноз для города " + nameOf(target) + "…";
  try {
    const city = valid(target)
      ? target
      : (await getJSON("/api/cities/", { q: target }, signal)).results[0];
    if (!city) throw new Error("Город не найден. Проверьте название.");
    const result = await getJSON("/api/forecast/", { lat: city.lat, lon: city.lon }, signal);
    if (number !== requestNumber) return;
    place = city;
    data = result;
    offsets = 0;
    status.replaceChildren();
    write("sky-place", place);
    if (typeof target === "string") {
      favorites = favorites.map((p) => (p === target ? place : p));
      write("favorites", favorites);
    }
    render();
  } catch (error) {
    if (number !== requestNumber) return;
    const retry = make("button", "Повторить");
    retry.onclick = () => loadWeather(target);
    status.replaceChildren(
      nameOf(target) + " — " + (error instanceof TypeError ? "Проверьте подключение." : error.message),
      retry,
    );
  }
}

const input = $("city"),
  list = $("choices");
let timer,
  controller,
  options = [],
  selected = -1;
function closeList() {
  clearTimeout(timer);
  controller?.abort();
  list.hidden = true;
  list.replaceChildren();
  selected = -1;
  options = [];
  input.removeAttribute("aria-activedescendant");
  input.setAttribute("aria-expanded", "false");
}
function choose(option) {
  closeList();
  input.value = "";
  input.blur();
  loadWeather(option);
}
async function search(submit = false) {
  const query = input.value.trim();
  closeList();
  list.hidden = false;
  input.setAttribute("aria-expanded", "true");
  if (query.length < 2) {
    list.append(make("p", "Введите хотя бы две буквы."));
    return;
  }
  controller = new AbortController();
  const { signal } = controller;
  list.append(make("p", "Ищем город…"));
  try {
    const response = await getJSON("/api/cities/", { q: query }, signal);
    if (signal.aborted) return;
    options = response.results;
    list.replaceChildren();
    if (!options.length) list.append(make("p", "Ничего не найдено. Уточните название."));
    if (submit && options.length) return choose(options[0]);
    options.forEach((city, index) => {
      const row = make("div", city.name);
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", "false");
      row.id = "option-" + index;
      row.append(make("small", regionOf(city)));
      row.onclick = () => choose(city);
      list.append(row);
    });
  } catch (e) {
    if (!signal.aborted) list.replaceChildren(make("p", "Не удалось найти город. Повторите поиск."));
  }
}
input.oninput = () => {
  closeList();
  if (input.value.trim().length >= 2) timer = setTimeout(() => search(), 300);
};
input.onkeydown = (e) => {
  if (e.key === "Escape") closeList();
  if (!options.length || !["ArrowUp", "ArrowDown"].includes(e.key)) return;
  e.preventDefault();
  selected =
    e.key === "ArrowUp"
      ? selected <= 0
        ? options.length - 1
        : selected - 1
      : (selected + 1) % options.length;
  Array.from(list.children).forEach((el, i) => el.setAttribute("aria-selected", String(i === selected)));
  input.setAttribute("aria-activedescendant", list.children[selected].id);
  list.children[selected].scrollIntoView({ block: "nearest" });
};
$("search").onsubmit = (e) => {
  e.preventDefault();
  if (options.length) choose(options[Math.max(0, selected)]);
  else search(true);
};
document.addEventListener("pointerdown", (e) => {
  if (!$("search").contains(e.target)) closeList();
});
$("search").addEventListener("focusout", (e) => {
  if (e.relatedTarget && !$("search").contains(e.relatedTarget)) closeList();
});
render();
loadWeather(valid(last) ? last : minsk);
