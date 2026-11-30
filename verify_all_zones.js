// Full audit: for every local (and every sub-area table) click a job site,
// read the dispatch rings off the map and sweep the sidebar calculator across
// each zone boundary. Expected numbers are transcribed from the CBAs in CBAs/
// (Local 7 has no CBA PDF in the repo; its rows mirror the stored table).
//   node verify_all_zones.js [base-url]
const puppeteer = require('puppeteer-core');
const EXE = process.env.CHROME || '/usr/bin/chromium-browser';
const BASE = process.argv[2] || 'http://127.0.0.1:8731';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const IRS = 0.76;

// rings: bounded ring radii inside-out (the open-ended last ring must sit beyond them).
// pay: [road miles, $/day] pairs straddling every boundary.
const CASES = [
  { name: 'Local 82 (Grant Co. WA)', fips: '53025', at: [47.13, -119.28], rings: [30, 40, 50, 60, 70], tail: true,
    pay: [[20, 0], [30, 0], [31, 30], [40, 30], [41, 40], [50, 40], [51, 55], [60, 55], [61, 65], [70, 65], [71, 140], [200, 140]] },
  { name: 'Local 7 base (King Co. WA)', fips: '53033', at: [47.50, -121.90], rings: [20, 70], tail: true,
    pay: [[10, 0], [20, 0], [21, +(IRS * 2 * 1).toFixed(2)], [70, +(IRS * 2 * 50).toFixed(2)], [71, 150], [200, 150]] },
  { name: 'Local 7 Central WA (Yakima Co.)', toggle: 7, fips: '53077', at: [46.60, -120.50], rings: [20, 30, 40, 50, 60, 70], tail: true,
    pay: [[20, 0], [21, 20], [30, 20], [31, 30], [40, 30], [41, 40], [50, 40], [51, 50], [60, 50], [61, 60], [70, 60], [71, 150]] },
  { name: 'Local 36 (Marion Co. OR)', fips: '41047', at: [44.94, -123.03], rings: [30, 50, 70, 100], tail: true,
    pay: [[30, 0], [31, 30], [50, 30], [51, 65], [70, 65], [71, 85], [100, 85], [101, 160], [300, 160]] },
  { name: 'Local 69 rest of territory (Utah Co.)', fips: '49049', at: [40.23, -111.66], rings: [25, 35, 45, 55, 80], tail: true,
    pay: [[25, 0], [26, 26], [35, 26], [36, 35], [45, 35], [46, 45], [55, 45], [56, 55], [80, 55], [81, 150], [300, 150]] },
  { name: 'Local 69 Salt Lake Valley (Salt Lake Co.)', fips: '49035', at: [40.60, -111.90], rings: [30, 40, 50, 80], tail: true,
    pay: [[30, 0], [31, 35], [40, 35], [41, 45], [50, 45], [51, 55], [80, 55], [81, 150], [300, 150]] },
  { name: 'Local 73 base (Maricopa Co. AZ)', fips: '04013', at: [33.60, -112.30], rings: [45, 65], tail: true,
    pay: [[45, 0], [46, 40], [65, 40], [66, 95], [300, 95]] },
  { name: 'Local 73 Southern AZ (Pima Co.)', fips: '04019', at: [32.10, -111.00], rings: [45, 85], tail: true,
    pay: [[45, 0], [46, 40], [85, 40], [86, 95], [300, 95]] },
  { name: 'Local 76 (Santa Fe Co. NM)', fips: '35049', at: [35.60, -106.00], rings: [66], tail: true,
    pay: [[10, 0], [66, 0], [67, 85], [300, 85]] },
  { name: 'Local 76 Los Alamos Co.', fips: '35028', at: [35.88, -106.30], rings: [66], tail: true,
    pay: [[10, 40], [66, 40], [100, 40]] },
  { name: 'Local 28 (Larimer Co. CO)', fips: '08069', at: [40.55, -105.10], rings: [40, 80], tail: false,
    pay: [[40, 0], [41, 40], [80, 40], [81, 80], [300, 80]] },
  { name: 'Local 16 Sacramento Co. (county rate)', fips: '06067', at: [38.50, -121.40], noRings: true, rings: null,
    pay: [[5, 15], [90, 15]] },
  { name: 'Local 16 Santa Clara Co. (county rate)', fips: '06085', at: [37.30, -121.90], noRings: true, rings: null,
    pay: [[5, 25], [90, 25]] },
  { name: 'Local 16 Butte Co. (subsistence county)', fips: '06007', at: [39.70, -121.80], rings: null,
    pay: [[5, 100], [200, 100]] },
  { name: 'Local 16 Nevada (Washoe Co.)', fips: '32031', at: [39.60, -119.80], rings: [20, 40, 60], tail: true,
    pay: [[20, 15], [21, 25], [40, 25], [41, 35], [60, 35], [61, 100], [300, 100]] },
  { name: 'Local 135 (Lincoln Co. NV)', fips: '32017', at: [37.36, -114.53], rings: [19, 45, 75, 150], tail: true,
    pay: [[19, 0], [20, 32], [45, 32], [46, 40], [75, 40], [76, 56], [150, 56], [151, 64], [300, 64]] }
];

function ringState() {
  const circles = [];
  window.subwattMap.eachLayer(l => {
    if (l.getRadius && l.options && l.options.className === 'zone-ring') circles.push({ mi: Math.round(l.getRadius() / 1609.34), tip: String(l.getTooltip ? l.getTooltip().getContent() : '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() });
  });
  circles.sort((a, b) => a.mi - b.mi);
  return circles;
}
const clickCounty = (fips, lat, lng) => { let t = null; window.subwattMap.eachLayer(l => { if (!t && l.feature && String(l.feature.id).padStart(5, '0') === fips) t = l; }); if (!t) return 'NO_COUNTY'; t.fire('click', { latlng: L.latLng(lat, lng) }); return 'ok'; };
const setMiles = v => { const m = document.getElementById('calc-mi'); if (!m) return null; m.value = v; window.updateCost(); return document.getElementById('calc-out').innerText.replace(/\s+/g, ' ').trim(); };
const dayRate = t => { const m = /\$([\d,]+(?:\.\d+)?)\s*\/\s*(?:worker\s*\/\s*)?day/i.exec(t || ''); return m ? parseFloat(m[1].replace(/,/g, '')) : null; };

(async () => {
  const browser = await puppeteer.launch({ executablePath: EXE, headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const results = []; let bad = 0;
  for (const c of CASES) {
    const page = await browser.newPage();
    await page.setCacheEnabled(false);
    await page.setViewport({ width: 1400, height: 1000 });
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(BASE + '/?cb=' + Date.now(), { waitUntil: 'networkidle2', timeout: 60000 });
    await page.waitForFunction(() => window.subwattMap && document.querySelectorAll('.dp-btn').length > 0, { timeout: 40000 }).catch(() => {});
    await sleep(1200);
    const clicked = await page.evaluate(clickCounty, c.fips, c.at[0], c.at[1]);
    await sleep(5000);
    // A job in another local's territory prices on the dispatch local by default;
    // the Rate Zone toggle switches to the named local's own table.
    if (c.toggle) { await page.evaluate(n => { const b = Array.from(document.querySelectorAll('#rate-toggle button')).find(x => x.textContent.includes('Local ' + n)); if (b) b.click(); }, c.toggle); await sleep(1200); }
    const rings = await page.evaluate(ringState);
    const fails = [];
    // California Local 16 rates are by county: no mileage rings belong around San Leandro.
    if (c.noRings && rings.length) fails.push('rings drawn where none belong: ' + rings.map(r => r.mi).join());
    if (clicked !== 'ok') fails.push('county not found');
    if (c.rings) {
      const radii = rings.map(r => r.mi);
      const bounded = c.tail ? radii.slice(0, -1) : radii.slice(0, c.rings.length);
      if (bounded.slice(0, c.rings.length).join() !== c.rings.join()) fails.push('ring radii ' + radii.join() + ' (want ' + c.rings.join() + (c.tail ? ',+outer' : '') + ')');
      if (c.tail && !(radii.length === c.rings.length + 1 && radii[radii.length - 1] > c.rings[c.rings.length - 1])) fails.push('outer ring not beyond the last bounded zone: ' + radii.join());
      // Draw order must equal table order: sorting by radius must not shuffle anything.
      const drawn = await page.evaluate(() => { const a = []; window.subwattMap.eachLayer(l => { if (l.getRadius && l.options && l.options.className === 'zone-ring') a.push(Math.round(l.getRadius() / 1609.34)); }); return a; });
      const asc = drawn.slice().sort((a, b) => a - b).join(), desc = drawn.slice().sort((a, b) => b - a).join();
      if (drawn.join() !== asc && drawn.join() !== desc) fails.push('rings out of order: ' + drawn.join());
    }
    const pay = [];
    for (const [mi, want] of c.pay) {
      const text = await page.evaluate(setMiles, mi);
      const got = dayRate(text);
      pay.push(mi + 'mi=$' + got);
      if (got === null || Math.abs(got - want) > 0.005) fails.push(mi + ' mi: sidebar $' + got + ', agreement $' + want + ' [' + String(text).slice(0, 70) + ']');
    }
    if (errors.length) fails.push('page errors: ' + errors.join(' | '));
    if (fails.length) bad++;
    results.push({ name: c.name, rings: rings.map(r => r.mi + ':' + r.tip.replace(/ —.*/, '')), pay: pay.join(' '), fails });
    console.log((fails.length ? 'FAIL ' : 'PASS ') + c.name);
    console.log('     rings: ' + (rings.map(r => r.mi + 'mi ' + r.tip.replace(/ —.*/, '')).join(' | ') || '(none)'));
    console.log('     pay:   ' + pay.join('  '));
    fails.forEach(f => console.log('     !! ' + f));
    await page.close();
  }
  // Offline fallback: with Supabase unreachable and no cached copy, the bundled
  // data.json must still bring up every local.
  {
    const page = await browser.newPage();
    await page.setCacheEnabled(false);
    await page.setRequestInterception(true);
    page.on('request', r => (/supabase\.co/.test(r.url()) ? r.abort() : r.continue()));
    await page.goto(BASE + '/?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => document.querySelectorAll('.lrow').length > 0, { timeout: 40000 }).catch(() => {});
    const rows = await page.evaluate(() => Array.from(document.querySelectorAll('.lrow')).map(r => r.getAttribute('data-local')));
    const ok = rows.length === 9;
    if (!ok) bad++;
    console.log((ok ? 'PASS ' : 'FAIL ') + 'offline backup (data.json) loads all 9 locals: ' + rows.join(','));
    await page.close();
  }
  await browser.close();
  console.log(bad ? bad + ' case(s) FAILED' : 'ALL ' + CASES.length + ' CASES + OFFLINE BACKUP PASS');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
