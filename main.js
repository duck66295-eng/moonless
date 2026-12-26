(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const RAD = Math.PI / 180;
  const DAY = 864e5;
  const LAMPS = 24;
  const LATITUDE = 50;

  /* ---------- New moons (Meeus, Astronomical Algorithms, ch. 49) ---------- */

  function newMoon(k) {
    const T = k / 1236.85;
    const E = 1 - 0.002516 * T;
    const M = (2.5534 + 29.1053567 * k) * RAD;          // sun's mean anomaly
    const m = (201.5643 + 385.81693528 * k + 0.0107582 * T * T) * RAD; // moon's mean anomaly
    const F = (160.7108 + 390.67050284 * k - 0.0016118 * T * T) * RAD; // moon's argument of latitude
    const jde = 2451550.09766 + 29.530588861 * k + 0.00015437 * T * T
      - 0.4072 * Math.sin(m) + 0.17241 * E * Math.sin(M) + 0.01608 * Math.sin(2 * m)
      + 0.01039 * Math.sin(2 * F) + 0.00739 * E * Math.sin(m - M) - 0.00514 * E * Math.sin(m + M)
      + 0.00208 * E * E * Math.sin(2 * M) - 0.00111 * Math.sin(m - 2 * F)
      - 0.00057 * Math.sin(m + 2 * F) + 0.00056 * E * Math.sin(2 * m + M)
      - 0.00042 * Math.sin(3 * m) + 0.00042 * E * Math.sin(M + 2 * F)
      + 0.00038 * E * Math.sin(M - 2 * F) - 0.00024 * E * Math.sin(2 * m - M)
      - 0.00017 * Math.sin((124.7746 - 1.56375588 * k) * RAD)
      + 0.00033 * Math.sin((299.77 + 0.107408 * k) * RAD)
      + 0.00017 * Math.sin((251.88 + 0.016321 * k) * RAD);
    return new Date((jde - 2440587.5) * DAY - 70e3);    // about 70 s from dynamical time to UTC
  }

  // The evening whose midnight falls closest to the new moon, in local time.
  function eveningOf(moon) {
    const midnight = new Date(moon);
    midnight.setHours(moon.getHours() >= 12 ? 24 : 0, 0, 0, 0);
    return new Date(midnight.getFullYear(), midnight.getMonth(), midnight.getDate() - 1);
  }

  function nextNights(count, now = new Date()) {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const nights = [];
    let k = Math.floor((now - Date.UTC(2000, 0, 6)) / DAY / 29.530588861) - 1;
    for (; nights.length < count; k++) {
      const evening = eveningOf(newMoon(k));
      if (evening >= today) nights.push(evening);
    }
    return nights;
  }

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const nights = nextNights(6, now);
  const pad = (n) => String(n).padStart(2, "0");
  const isoDay = (d, sep = "-") => [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join(sep);
  const say = (d, options) => new Intl.DateTimeFormat("en-GB", options).format(d);

  function away(d) {
    const days = Math.round((d - today) / DAY);
    return days === 0 ? "tonight" : days === 1 ? "tomorrow" : `in ${days} days`;
  }

  $("next").textContent = say(nights[0], { day: "numeric", month: "long" });
  $("dates").append(...nights.map((night) => {
    const li = document.createElement("li");
    const time = document.createElement("time");
    const weekday = document.createElement("span");
    const wait = document.createElement("span");
    time.dateTime = isoDay(night);
    time.textContent = say(night, { day: "numeric", month: "long" });
    weekday.textContent = say(night, { weekday: "long" });
    wait.textContent = away(night);
    li.append(time, weekday, " ", wait);
    return li;
  }));

  /* ---------- Calendar file ---------- */

  $("ics").hidden = false;
  $("ics").addEventListener("click", () => {
    const stamp = now.toISOString().replace(/[-:]|\.\d+/g, "");
    const events = nights.flatMap((night) => {
      const day = isoDay(night, "");
      const after = isoDay(new Date(night.getFullYear(), night.getMonth(), night.getDate() + 1), "");
      return [
        "BEGIN:VEVENT", `UID:moonless-${day}@moonless.example`, `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${day}`, `DTEND;VALUE=DATE:${after}`,
        "SUMMARY:Moonless night", "DESCRIPTION:New moon. Lights off\\, look up.",
        "TRANSP:TRANSPARENT", "END:VEVENT",
      ];
    });
    const file = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Moonless//Concept project//EN", ...events, "END:VCALENDAR", ""].join("\r\n");
    const url = URL.createObjectURL(new Blob([file], { type: "text/calendar" }));
    const link = Object.assign(document.createElement("a"), { href: url, download: "moonless.ics" });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  /* ---------- Sky ---------- */

  // Star positions at local midnight, looking south, in a stereographic projection
  // centred on the horizon: x runs east to west, y runs up from the ground.
  function project(night) {
    const midnight = Date.UTC(night.getFullYear(), night.getMonth(), night.getDate() + 1);
    const days = midnight / DAY + 2440587.5 - 2451545;
    const sidereal = ((280.46062 + 360.98564737 * days) % 360 + 360) % 360;
    const raw = atob(window.STARS);
    const sinLat = Math.sin(LATITUDE * RAD), cosLat = Math.cos(LATITUDE * RAD);
    const list = [];
    for (let i = 0; i < raw.length; i += 5) {
      const u16 = raw.charCodeAt(i) | raw.charCodeAt(i + 1) << 8;
      const i16 = (raw.charCodeAt(i + 2) | raw.charCodeAt(i + 3) << 8) << 16 >> 16;
      const hour = sidereal * RAD - u16 / 65535 * 2 * Math.PI;
      const dec = i16 / 32767 * Math.PI / 2;
      const up = sinLat * Math.sin(dec) + cosLat * Math.cos(dec) * Math.cos(hour);
      const south = sinLat * Math.cos(dec) * Math.cos(hour) - cosLat * Math.sin(dec);
      const west = Math.cos(dec) * Math.sin(hour);
      if (up <= 0 || south < -0.5) continue;
      const k = 2 / (1 + south);
      list.push({ x: west * k, y: up * k, mag: raw.charCodeAt(i + 4) / 25 - 2 });
    }
    return list;
  }

  const canvas = $("sky");
  const ctx = canvas.getContext("2d");
  const lamps = $("lamps");
  const dimmer = $("dimmer");
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const stars = project(nights[0]);
  let view = null;
  let shown = LAMPS;   // lamps lit, as drawn; eases towards target
  let target = LAMPS;
  let frame = 0;

  function measure() {
    const box = canvas.getBoundingClientRect();
    const row = lamps.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(box.width * dpr);
    canvas.height = Math.round(box.height * dpr);
    const ground = row.bottom - box.top;
    view = {
      dpr, width: box.width, ground,
      left: row.left - box.left, row: row.width,
      scale: Math.max(box.width / 3.1, ground / 1.75),
      pan: box.width < 700 ? 0.3 : 0, // on a narrow screen, face slightly west of south
      text: [...document.querySelectorAll(".bar a, .pitch p")].map((el) => {
        const r = el.getBoundingClientRect();
        return [r.left - box.left - 8, r.top - box.top - 4, r.right - box.left + 8, r.bottom - box.top + 4];
      }),
    };
    draw();
  }

  // The faintest star you can see above a given spot: magnitude 2 over lit lamps, 6.5 over dark ones.
  function faintest(x) {
    const spot = (x - view.left) / view.row * LAMPS;
    const t = Math.min(1, Math.max(0, (spot - shown + 1.5) / 4));
    const allOff = Math.max(0, 1 - shown / 4);
    return 2 + 4.5 * Math.max(t * t * (3 - 2 * t), allOff);
  }

  function draw() {
    const { dpr, width, ground, scale, pan, text } = view;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, canvas.height / dpr);
    ctx.fillStyle = "#fff";
    let seen = 0;
    for (const star of stars) {
      const x = width / 2 + (star.x - pan) * scale;
      const y = ground - star.y * scale;
      if (x < 0 || x > width || y < 0) continue;
      const over = faintest(x) - star.mag;
      if (over <= 0) continue;
      seen++;
      const behindText = text.some(([l, t, r, b]) => x > l && x < r && y > t && y < b);
      const radius = 0.7 + 2 * Math.pow(10, -0.17 * (star.mag + 1.5));
      ctx.globalAlpha = Math.min(1, 0.3 + over * 0.5) * Math.min(1, 1.3 - star.mag * 0.11) * (behindText ? 0.25 : 1);
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    const lit = Math.round(shown);
    lamps.style.setProperty("--on", lit);
    $("lit").textContent = lit;
    $("hint").textContent = lit ? "Drag to switch the streetlights off" : "All dark. Now look up.";
    $("seen").textContent = seen.toLocaleString("en-GB");
  }

  function step() {
    const gap = target - shown;
    shown = Math.abs(gap) < 0.02 ? target : shown + gap * 0.16;
    draw();
    frame = shown === target ? 0 : requestAnimationFrame(step);
  }

  function dimTo(count) {
    target = count;
    if (still.matches) { shown = target; draw(); return; }
    if (!frame) frame = requestAnimationFrame(step);
  }

  dimmer.addEventListener("input", () => dimTo(Number(dimmer.value)));
  $("count").textContent = (atob(window.STARS).length / 5).toLocaleString("en-GB");
  new ResizeObserver(measure).observe(canvas);
  document.fonts?.ready.then(measure);
  measure();

  // Open with every lamp on, then switch a few off so the link between lamps and stars is clear.
  const opening = 13;
  setTimeout(() => {
    if (Number(dimmer.value) !== LAMPS) return;
    dimmer.value = opening;
    dimTo(opening);
  }, still.matches ? 0 : 900);
})();
