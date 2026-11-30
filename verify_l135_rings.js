// Verify Local 135 (Las Vegas) zone rings are in the right order and the
// sidebar rate card matches the CBA (Art. IX): Free 0-19, Zone 1 to 45 ($32),
// Zone 2 to 75 ($40), Zone 3 to 150 ($56), Zone 4 beyond 150 ($64).
// Las Vegas -> a job site in Lincoln County NV (about 150 road miles).
const puppeteer = require('puppeteer-core');
const EXE = process.env.CHROME || '/usr/bin/chromium-browser';
const BASE = process.argv[2] || 'http://127.0.0.1:8731';
const SHOT = process.argv[3] || '/tmp/l135_rings.png';
const sleep = ms => new Promise(r => setTimeout(r, ms));

function ringState() {
  const circles = [];
  window.subwattMap.eachLayer(l => {
    if (l.getRadius && l.options && l.options.className === 'zone-ring') circles.push({ mi: Math.round(l.getRadius() / 1609.34), tip: String(l.getTooltip ? l.getTooltip().getContent() : '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() });
  });
  circles.sort((a, b) => a.mi - b.mi);
  return circles;
}
const clickDispatch = (localId, frag) => { const h = document.querySelector('.lrow[data-local="' + localId + '"] .lrow-head'); if (h) h.click(); let t = null; document.querySelectorAll('.lrow[data-local="' + localId + '"] .dp-btn').forEach(b => { if ((b.getAttribute('data-dp-name') || '').toLowerCase().includes(frag)) t = b; }); if (!t) return 'NO_DISPATCH'; t.click(); return 'ok'; };
const card = () => { const o = document.getElementById('calc-out'); const m = document.getElementById('calc-mi'); return { miles: m ? m.value : null, text: o ? o.innerText.replace(/\s+/g, ' ').trim() : null }; };
const setMiles = v => { const m = document.getElementById('calc-mi'); m.value = v; window.updateCost(); const o = document.getElementById('calc-out'); return o.innerText.replace(/\s+/g, ' ').trim(); };

(async () => {
  const browser = await puppeteer.launch({ executablePath: EXE, headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage();
  await page.setCacheEnabled(false);
  await page.setViewport({ width: 1400, height: 1000 });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(BASE + '/?cb=' + Date.now(), { waitUntil: 'networkidle2', timeout: 60000 });
  await page.waitForFunction(() => window.subwattMap && document.querySelectorAll('.dp-btn').length > 0, { timeout: 40000 }).catch(() => {});
  await sleep(1500);
  // Click a job site in Lincoln County NV (FIPS 32017), south of Caliente.
  await page.evaluate(() => { let t = null; window.subwattMap.eachLayer(l => { if (t) return; if (l.feature && String(l.feature.id) === '32017') t = l; if (l.eachLayer) l.eachLayer(s => { if (!t && s.feature && String(s.feature.id) === '32017') t = s; }); }); if (t) t.fire('click', { latlng: L.latLng(37.36, -114.53) }); });
  await sleep(3000);
  const r = {};
  // Las Vegas is auto-selected as the dispatch; clicking it again would turn it off.
  if (!(await page.evaluate(() => !!document.getElementById('calc-mi')))) r.click = await page.evaluate(clickDispatch, 135, 'las vegas');
  await sleep(5000);
  r.rings = await page.evaluate(ringState);
  r.routed = await page.evaluate(card);
  await page.evaluate(() => window.subwattMap.fitBounds(L.latLng(36.1716, -115.1391).toBounds(2 * 190 * 1609.34)));
  await sleep(2500);
  await page.screenshot({ path: SHOT });
  r.byMiles = {};
  for (const mi of [10, 19, 20, 45, 46, 75, 76, 150, 151, 153, 300]) r.byMiles[mi] = await page.evaluate(setMiles, mi);
  console.log(JSON.stringify({ r, errors }, null, 1));

  const ok = []; const c = (n, v) => ok.push([n, !!v]);
  const order = r.rings.map(x => (x.tip.match(/Free Zone|Zone \d/) || ['?'])[0]).join(' > ');
  c('5 rings drawn', r.rings.length === 5);
  c('ring order inside-out is Free, 1, 2, 3, 4 (got ' + order + ')', order === 'Free Zone > Zone 1 > Zone 2 > Zone 3 > Zone 4');
  c('ring radii are 19, 45, 75, 150, then Zone 4 beyond 150', r.rings.slice(0, 4).map(x => x.mi).join() === '19,45,75,150' && r.rings[4] && r.rings[4].mi > 150);
  c('Zone 3 ring says $56, Zone 4 ring says $64', /\$56/.test((r.rings[3] || {}).tip) && /\$64/.test((r.rings[4] || {}).tip));
  const want = { 10: ['Free', 0], 19: ['Free', 0], 20: ['Zone 1', 32], 45: ['Zone 1', 32], 46: ['Zone 2', 40], 75: ['Zone 2', 40], 76: ['Zone 3', 56], 150: ['Zone 3', 56], 151: ['Zone 4', 64], 153: ['Zone 4', 64], 300: ['Zone 4', 64] };
  Object.keys(want).forEach(mi => { const t = r.byMiles[mi] || ''; const [z, amt] = want[mi]; c('sidebar at ' + mi + ' mi -> ' + z + ' $' + amt + '/day', t.toUpperCase().includes(z.toUpperCase()) && t.includes(amt ? '$' + amt.toFixed(2) : '$0')); });
  c('no page errors', errors.length === 0);
  ok.forEach(([n, p]) => console.log((p ? 'PASS ' : 'FAIL ') + n));
  await browser.close();
  process.exit(ok.every(x => x[1]) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
