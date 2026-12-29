// 3D globe for the Map and the Weather page (user, 2026-12-29): the same tiles, pictures and overlays as the flat map, seen as a sphere from far away (orthographic view, north up).
// Tiles and pictures are drawn in small pieces on a 2D canvas. WebGL is not used: it may not read the pictures of NOAA and BMKG, which are sent without permission for other sites.
'use strict';
function globeNew(zmax = 9) { // zmax: closest zoom
  const V = { lat: 0, lon: 0, z: 2, w: 0, h: 0, R: 1 }; let sp = 0, cp = 1; const PI2 = 2 * Math.PI, lonU = u => u * 360 - 180;
  const zOf = R => Math.log2(R * PI2 / 256), size = (w, h) => { V.w = w; V.h = h; V.R = 256 * 2 ** V.z / PI2; sp = Math.sin(rad(V.lat)); cp = Math.cos(rad(V.lat)); };
  function pr(lat, lon) { // screen x, y and depth: above 0 = on the side we see
    const a = rad(lat), b = rad(lon - V.lon), s = Math.sin(a), c = Math.cos(a), k = Math.cos(b); return [V.w / 2 + V.R * c * Math.sin(b), V.h / 2 - V.R * (cp * s - sp * c * k), sp * s + cp * c * k];
  }
  const edge = q => { if (q[2] >= 0) return q; const x = q[0] - V.w / 2, y = q[1] - V.h / 2, d = Math.hypot(x, y) || 1; return [V.w / 2 + x * V.R / d, V.h / 2 + y * V.R / d, q[2]]; }; // a point behind the globe goes to its edge
  const px = p => { const q = pr(p.lat, p.lon); return q[2] > 0 ? q : [-9999, -9999, q[2]]; };
  function inv(x, y) { // point of the earth at a point of the screen; null beside the globe
    const a = (x - V.w / 2) / V.R, b = (V.h / 2 - y) / V.R, r = a * a + b * b; if (r > 1) return null; const c = Math.sqrt(1 - r);
    return { lat: deg(Math.asin(Math.max(-1, Math.min(1, c * sp + b * cp)))), lon: (V.lon + deg(Math.atan2(a, c * cp - b * sp)) + 540) % 360 - 180 };
  }
  function cut(G, closed) { // the parts of a line or area on the side we see, as lists of screen points
    const L = []; G.forEach((p, i) => { const o = G[i - 1]; if (o) { const dl = near180(p.lon, o.lon) - o.lon, n = Math.ceil(Math.max(Math.abs(dl), Math.abs(p.lat - o.lat)) / 3); for (let j = 1; j < n; j++) L.push(pr(o.lat + (p.lat - o.lat) * j / n, o.lon + dl * j / n)); } L.push(pr(p.lat, p.lon)); });
    if (closed) return L.some(q => q[2] > 0) ? [L.map(edge)] : [];
    const r = []; let c = null; L.forEach((q, i) => { if (q[2] > 0) { if (!c) r.push(c = i ? [edge(L[i - 1])] : []); c.push(q); } else if (c) { c.push(edge(q)); c = null; } }); return r.filter(x => x.length > 1);
  }
  const str = l => l.map(p => 'M' + p.map(q => q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('L')).join('');
  function grid(st) { let g = ''; for (let v = -180; v < 180; v += st) g += str(cut([{ lat: -80, lon: v }, { lat: 80, lon: v }])); for (let v = -90 + st; v < 90; v += st) g += str(cut([-180, -60, 60, 180].map(lon => ({ lat: v, lon })).flatMap((p, i, a) => i ? [{ lat: v, lon: (a[i - 1].lon + p.lon) / 2 }, p] : [p]))); return `<path class="gr" d="${g}"/>`; }
  function want(max) { // tiles on the side we see and on the screen
    const zt = Math.max(2, Math.min(max, Math.round(V.z + Math.log2(Math.max(.2, cp)) + .3))), out = [];
    const see = (z, x, y) => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9, N = 2 ** z; for (let i = 0; i <= 4; i++) { const la = unmy((y + i / 4) / N); for (let j = 0; j <= 4; j++) { const q = pr(la, lonU((x + j / 4) / N)); if (q[2] < -.03) continue; a = Math.min(a, q[0]); b = Math.max(b, q[0]); c = Math.min(c, q[1]); d = Math.max(d, q[1]); } } return a < V.w && b > 0 && c < V.h && d > 0; };
    const go = (z, x, y) => { if (z > 1 && !see(z, x, y)) return; if (z === zt) out.push([z, x, y]); else for (let i = 0; i < 4; i++) go(z + 1, 2 * x + (i & 1), 2 * y + (i >> 1)); }; go(0, 0, 0); return out;
  }
  function open(cv) { const k = Math.min(2, devicePixelRatio || 1), W = Math.round(V.w * k), H = Math.round(V.h * k), c = cv.getContext('2d'); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, V.w, V.h); c.save(); c.beginPath(); c.arc(V.w / 2, V.h / 2, V.R, 0, PI2); c.clip(); return [c, k]; }
  function skin(c, k, img, [z, x, y], src) { // one tile area; src gives the piece of the picture for a piece of the world
    const N = 2 ** z, n = Math.max(2, Math.min(24, Math.ceil(PI2 * V.R / N / 30))), P = []; for (let i = 0; i <= n; i++) { const la = unmy((y + i / n) / N); for (let j = 0; j <= n; j++) P.push(edge(pr(la, lonU((x + j / n) / N)))); }
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const o = i * (n + 1) + j, A = P[o], B = P[o + 1], C = P[o + n + 1], D = P[o + n + 2]; if (A[2] < 0 && B[2] < 0 && C[2] < 0 && D[2] < 0) continue;
      const mx0 = (A[0] + B[0] + C[0] + D[0]) / 4, my0 = (A[1] + B[1] + C[1] + D[1]) / 4; if (mx0 < -60 || my0 < -60 || mx0 > V.w + 60 || my0 > V.h + 60) continue;
      const ax = (B[0] - A[0] + D[0] - C[0]) / 2, ay = (B[1] - A[1] + D[1] - C[1]) / 2, bx = (C[0] - A[0] + D[0] - B[0]) / 2, by = (C[1] - A[1] + D[1] - B[1]) / 2, S = Math.abs(ax * by - ay * bx); if (S < .05) continue;
      const s = src((x + j / n) / N, (y + i / n) / N, (x + (j + 1) / n) / N, (y + (i + 1) / n) / N); if (!s) continue; const e = Math.min(.5, .6 * Math.hypot(bx, by) / S), f = Math.min(.5, .6 * Math.hypot(ax, ay) / S); // 0.6 px over the edge closes the joints
      c.setTransform(k * ax, k * ay, k * bx, k * by, k * (mx0 - (ax + bx) / 2), k * (my0 - (ay + by) / 2)); c.drawImage(img, s[0], s[1], s[2], s[3], -e, -f, 1 + 2 * e, 1 + 2 * f);
    }
  }
  function tiles(cv, M, { url, key, max, base, draw, ok, bad }) { // M = pictures already asked for
    const [c, k] = open(cv), l = want(max), use = new Set(), id = t => key + '|' + t.join('/');
    if (base) { c.fillStyle = '#aad3df'; c.fillRect(0, 0, V.w, V.h); const s = cut(Array.from({ length: 73 }, (_, i) => ({ lat: -85, lon: i * 5 - 180 })), 1)[0]; if (s) { c.fillStyle = '#f2efe9'; c.beginPath(); s.forEach(q => c.lineTo(q[0], q[1])); c.fill(); } }
    const ask = t => { const i = id(t); use.add(i); if (M.has(i)) return; const m = new Image(); m.onload = () => { m.ok = 1; ok?.(); draw(); }; m.onerror = () => { m.bad = 1; bad?.(); }; m.src = url(...t); M.set(i, m); };
    l.forEach(ask); if (base) want(2).forEach(ask);
    for (const t of l) { let [z, x, y] = t, m; while (z >= 0 && !(m = M.get(id([z, x, y])))?.ok) { z--; x >>= 1; y >>= 1; } if (z < 0) continue; use.add(id([z, x, y])); const N = 2 ** z, q = m.naturalWidth; skin(c, k, m, t, (a, b, d, e) => [(a * N - x) * q, (b * N - y) * q, (d - a) * N * q, (e - b) * N * q]); }
    for (const [i, m] of M) if (!use.has(i) && (!m.ok || M.size > 260)) { m.onload = m.onerror = null; if (!m.ok) m.src = ''; M.delete(i); }
    c.restore();
  }
  function pic(cv, img, src) { const [c, k] = open(cv); if (img?.naturalWidth) for (const t of want(9)) skin(c, k, img, t, src); c.restore(); }
  function fit(P, w, h, wide) { // all points in view; wide = the first view, far enough away to see a globe
    P = P.filter(p => isFinite(p.lat) && isFinite(p.lon)); if (!P.length) P = [{ lat: -2, lon: 118 }];
    const a = P.reduce((s, p) => { const c = Math.cos(rad(p.lat)); return [s[0] + c * Math.cos(rad(p.lon)), s[1] + c * Math.sin(rad(p.lon)), s[2] + Math.sin(rad(p.lat))]; }, [0, 0, 0]), m = { lat: deg(Math.atan2(a[2], Math.hypot(a[0], a[1]))), lon: deg(Math.atan2(a[1], a[0])) };
    const d = Math.max(.01, ...P.map(p => gc(m, p).d / 3440.065)), s = Math.min(w, h), R = Math.max(.44 * s, Math.min((s / 2 - 45) / Math.sin(Math.min(d, 1.4)), wide ? .72 * s : 1e9)); Object.assign(V, m); V.z = Math.min(7, zOf(R)); size(w, h);
  }
  const pan = (dx, dy) => { V.lon = (V.lon - deg(dx / V.R) / Math.max(.15, cp) + 540) % 360 - 180; V.lat = Math.max(-85, Math.min(85, V.lat + deg(dy / V.R))); size(V.w, V.h); };
  const zoom = (d, x, y) => { const a = inv(x, y); V.z = Math.max(zOf(.3 * Math.min(V.w, V.h)), Math.min(zmax, V.z + d)); size(V.w, V.h); const b = a && inv(x, y); if (b) { V.lon = (near180(V.lon + a.lon - b.lon, 0)); V.lat = Math.max(-85, Math.min(85, V.lat + a.lat - b.lat)); size(V.w, V.h); } };
  const north = (lat, lon) => { const a = pr(lat - .5, lon), b = pr(lat + .5, lon); return deg(Math.atan2(b[0] - a[0], a[1] - b[1])); }; // direction of north on the screen
  const ball = () => { const x = V.w / 2, y = V.h / 2, r = V.R; return `<defs><radialGradient id="glS" gradientUnits="userSpaceOnUse" cx="${x}" cy="${y}" r="${r}"><stop offset=".72" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".42"/></radialGradient><radialGradient id="glA" gradientUnits="userSpaceOnUse" cx="${x}" cy="${y}" r="${r + 16}"><stop offset="${r / (r + 16)}" stop-color="#8cc4ff" stop-opacity=".55"/><stop offset="1" stop-color="#8cc4ff" stop-opacity="0"/></radialGradient></defs><circle cx="${x}" cy="${y}" r="${r}" fill="url(#glS)"/><circle cx="${x}" cy="${y}" r="${r + 8}" fill="none" stroke="url(#glA)" stroke-width="16"/>`; };
  return { V, size, px, pr, inv, cut, str, grid, tiles, pic, fit, pan, zoom, north, ball };
}
