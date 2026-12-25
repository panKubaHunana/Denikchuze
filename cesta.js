'use strict';
/* Virtuální cesta kolem světa a odznaky. Funkce a data z app.js se používají až při vykreslení. */
const STOPS = [['Praha', 50.08, 14.43], ['Vídeň', 48.21, 16.37], ['Budapešť', 47.5, 19.04], ['Bělehrad', 44.82, 20.46], ['Sofie', 42.7, 23.32],
  ['Istanbul', 41.01, 28.98], ['Ankara', 39.93, 32.86], ['Tbilisi', 41.72, 44.79], ['Baku', 40.41, 49.87], ['Samarkand', 39.65, 66.96],
  ['Dillí', 28.61, 77.21], ['Káthmándú', 27.72, 85.32], ['Bangkok', 13.76, 100.5], ['Singapur', 1.35, 103.82], ['Darwin', -12.46, 130.84],
  ['Sydney', -33.87, 151.21], ['Auckland', -36.85, 174.76], ['Honolulu', 21.31, -157.86], ['San Francisco', 37.77, -122.42], ['Denver', 39.74, -104.99],
  ['Chicago', 41.88, -87.63], ['New York', 40.71, -74.01], ['Reykjavík', 64.15, -21.94], ['Edinburgh', 55.95, -3.19], ['Londýn', 51.51, -0.13],
  ['Paříž', 48.86, 2.35], ['Praha', 50.08, 14.43]];
const RAD = Math.PI / 180;
const vec = (lat, lon) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
const angle = (a, b) => Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
// Bod na nejkratší spojnici dvou míst na kouli, t = 0 až 1.
function between(a, b, t) {
  const w = angle(a, b); if (w < 1e-9) return a;
  const p = Math.sin((1 - t) * w) / Math.sin(w), q = Math.sin(t * w) / Math.sin(w);
  return [0, 1, 2].map(i => p * a[i] + q * b[i]);
}
const SV = STOPS.map(s => vec(s[1], s[2]));
const LEGS = SV.slice(1).map((v, i) => angle(SV[i], v) * 6371);
const AT = LEGS.reduce((a, d) => [...a, a.at(-1) + d], [0]); // km od startu ke každému městu
const LOOP = AT.at(-1);

// Zápisy v čase: dny, a za měsíce bez denních zápisů měsíční souhrny (k poslednímu dni měsíce).
function timeline() {
  const has = new Set(Object.keys(db.days).map(k => k.slice(0, 7)));
  const m = Object.entries(db.months).filter(([ym]) => !has.has(ym)).map(([ym, r]) => [`${ym}-${pad(daysIn(ym))}`, r, true]);
  return [...Object.entries(db.days).map(([k, r]) => [k, r, false]), ...m].sort((a, b) => a[0] < b[0] ? -1 : 1);
}
const when = (k, isMonth) => isMonth ? `${+k.slice(5, 7)}/${k.slice(0, 4)}` : fmtDate(k, { day: 'numeric', month: 'numeric', year: 'numeric' });

function globe(km) {
  const pos = km % LOOP; let leg = AT.findIndex((a, i) => i && pos < a) - 1; if (leg < 0) leg = LEGS.length - 1;
  const here = between(SV[leg], SV[leg + 1], (pos - AT[leg]) / LEGS[leg]);
  const lat0 = Math.asin(here[2]) - 6 * RAD, lon0 = Math.atan2(here[1], here[0]), R = 150, C = 160;
  const sl = Math.sin(lat0), cl = Math.cos(lat0), so = Math.sin(lon0), co = Math.cos(lon0);
  const proj = v => { const a = v[0] * co + v[1] * so; return [-v[0] * so + v[1] * co, cl * v[2] - sl * a, sl * v[2] + cl * a]; };
  const xy = p => `${(C + p[0] * R).toFixed(1)},${(C - p[1] * R).toFixed(1)}`;
  let land = '';
  for (const ring of LAND) {
    let seen = false; const pts = [];
    for (let i = 0; i < ring.length; i += 2) {
      const p = proj(vec(ring[i + 1] / 10, ring[i] / 10));
      if (p[2] > 0) seen = true; else { const l = Math.hypot(p[0], p[1]) || 1; p[0] /= l; p[1] /= l; } // odvrácená strana se přitiskne k obrysu
      pts.push(xy(p));
    }
    if (seen) land += 'M' + pts.join('L') + 'Z';
  }
  const line = (from, to) => { let d = '', pen = false; for (let i = 0; i < LEGS.length; i++) { const a = Math.max(from, AT[i]), b = Math.min(to, AT[i + 1]); if (b <= a) continue; const n = Math.max(2, Math.ceil((b - a) / 150)); for (let j = 0; j <= n; j++) { const p = proj(between(SV[i], SV[i + 1], (a + (b - a) * j / n - AT[i]) / LEGS[i])); if (p[2] <= 0) { pen = false; continue; } d += (pen ? 'L' : 'M') + xy(p); pen = true; } } return d; };
  const dots = STOPS.slice(0, -1).map((s, i) => { const p = proj(SV[i]); return p[2] > .05 ? `<circle cx="${C + p[0] * R}" cy="${C - p[1] * R}" r="4" fill="${AT[i] <= pos ? 'var(--s)' : '#fff'}" stroke="#0b1a2c" stroke-width="1.5"/>` : ''; }).join('');
  const h = proj(here), x = C + h[0] * R, y = C - h[1] * R;
  const pin = `<g transform="translate(${x} ${y})"><path d="M0,0L-14.5,-21A18,18 0 1 1 14.5,-21Z" fill="#07090b" stroke="#fff" stroke-width="3" stroke-linejoin="round"/><g fill="none" stroke-width="4"><circle cy="-32" r="13" stroke="var(--s)"/><circle cy="-32" r="8" stroke="var(--w)"/><circle cy="-32" r="3" stroke="var(--b)"/></g></g>`;
  return `<svg viewBox="0 0 320 320" role="img" aria-label="Zeměkoule s tvojí cestou"><circle cx="${C}" cy="${C}" r="${R}" fill="#1b6fbd"/><path d="${land}" fill="#eef4f9"/><path d="${line(pos, LOOP)}" fill="none" stroke="#0b1a2c" stroke-width="1.6" stroke-dasharray="4 4" opacity=".55"/><path d="${line(0, pos)}" fill="none" stroke="var(--s)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>${dots}${pin}</svg>`;
}

function tripView() {
  const y = today().slice(0, 4), rows = timeline().filter(([k]) => ui.trip === 'all' || k.slice(0, 4) === y);
  let km = 0; const reached = [];
  for (const [k, r, mon] of rows) {
    const before = km; km += (r.w || 0) + (r.b || 0);
    for (let n = Math.floor(before / LOOP); n <= Math.floor(km / LOOP); n++) AT.forEach((a, i) => { const at = n * LOOP + a; if (i && at > before && at <= km) reached.push({ name: STOPS[i][0], at, on: when(k, mon) }); });
  }
  const pos = km % LOOP, next = AT.findIndex(a => a > pos + 1e-6), left = AT[next] - pos;
  const from = addDays(today(), -30), last = rows.filter(([k, , mon]) => !mon && k >= from), pace = last.reduce((a, [, r]) => a + (r.w || 0) + (r.b || 0), 0) / 30;
  const loops = Math.floor(km / LOOP);
  return `<div class="seg" role="group" aria-label="Od kdy počítat">${[['all', 'Od začátku'], ['year', 'Letos']].map(([k, n]) => `<button data-trip="${k}" aria-pressed="${ui.trip === k}">${n}</button>`).join('')}</div>
  <div class="globe">${globe(km)}<div class="gl"><div><span>Ušel a ujel jsi</span><b class="num">${nf0.format(km)} km</b></div><div><span>Další: ${STOPS[next][0]}</span><b class="num">${nf0.format(Math.ceil(left))} km</b></div></div></div>
  <div class="card"><div class="row"><b>Cesta kolem světa${loops ? `, ${loops + 1}. kolo` : ''}</b><span class="num">${nf1.format(pos / LOOP * 100)} %</span></div><div class="prog"><i style="width:${pos / LOOP * 100}%;background:var(--s)"></i></div>
  <div class="muted">${nf0.format(LOOP)} km z Prahy do Prahy, města jsou spojená vzdušnou čarou. Počítá se chůze i kolo.${pace > .5 ? ` Tempem posledních 30 dní budeš v dalším městě asi za ${dnu(Math.ceil(left / pace))}.` : ''}</div></div>
  ${reached.length ? `<div class="card scroll"><h2>Navštívená města</h2><table><thead><tr><th>Město</th><th>Km</th><th>Kdy</th></tr></thead><tbody>${reached.reverse().map(r => `<tr><td>${r.name}</td><td>${nf0.format(r.at)}</td><td>${r.on}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
}

const BADGES = [
  ['Kroky za den', 's', [10000, 15000, 20000, 30000, 40000], 'kroků'], ['Pěšky za den', 'w', [10, 15, 20, 30, 42.2], 'km'], ['Kolo za den', 'b', [10, 25, 50, 75, 100], 'km'],
  ['Série s cílem', 's', [3, 7, 14, 30, 60], 'dní'], ['Kroky za měsíc', 's', [2e5, 3e5, 4e5, 5e5, 6e5], 'kroků'],
  ['Kroky celkem', 's', [1e6, 5e6, 1e7, 2.5e7, 5e7], 'kroků'], ['Pěšky celkem', 'w', [500, 1000, 5000, 10000, 20000], 'km'], ['Kolo celkem', 'b', [100, 500, 1000, 5000, 10000], 'km'],
];
function badgeData() {
  const best = BADGES.map(() => 0), dates = BADGES.map(() => []);
  const hit = (i, v, on) => { if (v > best[i]) best[i] = v; BADGES[i][2].forEach((lim, n) => { if (v >= lim && !dates[i][n]) dates[i][n] = on; }); };
  const tot = { s: 0, w: 0, b: 0 }, mon = {}; let run = 0, prev = null;
  for (const [k, r, isM] of timeline()) {
    const on = when(k, isM), ym = k.slice(0, 7);
    if (!isM) {
      hit(0, r.s || 0, on); hit(1, r.w || 0, on); hit(2, r.b || 0, on);
      const ok = db.set.goals.s > 0 && r.s >= db.set.goals.s;
      run = ok ? (prev && addDays(prev, 1) === k ? run + 1 : 1) : 0; prev = k; hit(3, run, on);
    } else { run = 0; prev = null; }
    mon[ym] = (mon[ym] || 0) + (r.s || 0); hit(4, mon[ym], on);
    ['s', 'w', 'b'].forEach((f, i) => { tot[f] += r[f] || 0; hit(5 + i, tot[f], on); });
  }
  return BADGES.map(([name, f, lim, unit], i) => ({ name, f, lim, unit, best: best[i], dates: dates[i], level: dates[i].filter(Boolean).length }));
}
function badgesView() {
  const all = badgeData(), got = all.reduce((a, b) => a + b.level, 0), n = v => v >= 1e6 ? nf1.format(v / 1e6).replace(',0', '') + ' mil.' : nf1.format(v).replace(',0', '');
  return `<div class="card"><div class="row"><b>Získané odznaky</b><span class="num">${got} ze ${all.length * 5}</span></div><div class="prog"><i style="width:${got / all.length / 5 * 100}%"></i></div></div><div class="badges">` + all.map(b => {
    const next = b.lim[b.level], p = next ? Math.min(1, b.best / next) : 1, c = METRICS[b.f].color;
    return `<div class="card badge ${b.level ? '' : 'no'}"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="43" fill="none" stroke="${c}" stroke-width="10" opacity=".22"/>${p > 0 ? `<circle cx="50" cy="50" r="43" fill="none" stroke="${c}" stroke-width="10" stroke-linecap="round" pathLength="100" stroke-dasharray="${p * 100} 200" transform="rotate(-90 50 50)"/>` : ''}<text x="50" y="62" text-anchor="middle">${b.level}</text></svg>
    <b>${b.name}</b><span>${b.level ? `${n(b.lim[b.level - 1])} ${b.unit}<br>${b.dates[b.level - 1]}` : 'zatím bez odznaku'}</span><small>${next ? `Další: ${n(next)} ${b.unit}` : 'Nejvyšší stupeň'}</small></div>`;
  }).join('') + `</div><p class="muted">Číslo v kroužku je získaný stupeň z pěti. Kroužek ukazuje, jak blízko byl tvůj nejlepší výkon dalšímu stupni.</p>`;
}
