// Review sheets: every panel uses the same viewBox, so all four drawings share one scale.
const { chromium } = require('playwright');
const fs = require('node:fs');
const out = process.argv[2];
const strip = (s) => s.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
const orig = `<g transform="translate(2 -10.6) scale(4.4)">${strip(fs.readFileSync(`${__dirname}/../../../src/lib/components/primitives/logo/logo-hero.svg`, 'utf8'))}</g>`;
const art = {
	O: orig,
	A: strip(fs.readFileSync(`${__dirname}/concept-a-restoration.svg`, 'utf8')),
	B: strip(fs.readFileSync(`${__dirname}/concept-b-evolution.svg`, 'utf8')),
	C: strip(fs.readFileSync(`${__dirname}/concept-c-reinvention.svg`, 'utf8')),
};
let uid = 0;
const svg = (k, w, box = '30 30 1100 1100', h = w) => {
	const u = `u${uid++}`;
	return `<svg width="${w}" height="${h}" viewBox="${box}">${art[k].replace(/id="([^"]+)"/g, `id="${u}$1"`).replace(/url\(#([^)]+)\)/g, `url(#${u}$1)`)}</svg>`;
};
const N = {
	O: ['Original', 'current logo-hero.svg'],
	A: ['A  Restoration', 'closest to the original, errors repaired'],
	B: ['B  Evolution', 'true Velociraptor proportions'],
	C: ['C  Reinvention', 'bold contemporary mascot'],
};
const css = `*{box-sizing:border-box}body{margin:0;background:#fff;color:#111;font:24px/1.35 "DejaVu Sans",Arial,sans-serif}h1{font-size:34px;margin:0 0 24px}.p{padding:44px}.g{display:grid;gap:28px}.c{border:2px solid #ccc;border-radius:10px;padding:18px 22px;background:#fff}b{font-size:30px;white-space:pre}small{font-size:21px;color:#555;display:block}svg{display:block}.d{background:#15171c;color:#eee}`;
const head = (k) => `<b>${N[k][0]}</b><small>${N[k][1]}</small>`;
const pages = {
	'1-comparison': [
		2000,
		`<div class="p"><h1>v10r raptor study: original and three concepts, equal scale</h1><div class="g" style="grid-template-columns:1fr 1fr">${[...'OABC'].map((k) => `<div class="c">${head(k)}${svg(k, 890)}</div>`).join('')}</div></div>`,
	],
	'3-small-sizes': [
		1800,
		`<div class="p"><h1>Small sizes, light and dark</h1><div class="g">${[...'OABC'].map((k) => `<div class="c" style="display:grid;grid-template-columns:270px 1fr 1fr;align-items:center;gap:20px"><div>${head(k)}</div>${['', 'd'].map((d) => `<div class="${d}" style="display:flex;align-items:end;gap:22px;padding:20px;${d && k === 'O' ? 'color:#eee' : 'color:#111'}">${[240, 128, 64, 48, 32].map((s) => svg(k, s)).join('')}</div>`).join('')}</div>`).join('')}</div><small style="margin-top:20px">240, 128, 64, 48 and 32 px. On dark, the original is shown the way the site shows it: light ink, no bone fill.</small></div>`,
	],
};
const rows = [
	[
		'Skull openings',
		'Original: eye socket and cheek opening run together around a loose spike. Now: separate nostril, snout openings, eye socket and cheek openings, each with a complete bar between.',
		['340 200 480 300', '340 200 480 300', '300 120 480 300', '330 270 520 325'],
	],
	[
		'Tooth roots and spacing',
		'Original: slivers, doubled teeth, a second row hanging from nothing. Now: one socket per tooth, even rhythm, and a bone edge carrying the far row.',
		['70 340 400 250', '70 340 400 250', '90 290 368 230', '100 420 448 280'],
	],
	[
		'Jaw hinge',
		'Original: the jaw ends in a knob under a stray tube. Now: the skull’s joint sits in a socket on the jaw, so it can swing.',
		['620 380 320 200', '620 380 320 200', '640 390 320 200', '600 460 400 250'],
	],
	[
		'Neck',
		'Original: a ribbed hose with loose thorns beside it. Now: linked neck bones with arch, spine and neck rib in one S-curve.',
		['620 480 480 300', '720 400 480 300', '740 460 480 300', '660 480 544 340'],
	],
	[
		'Rib connections',
		'Original: ribs cross and start in mid-air. Now: each rib hangs from its own vertebra. C leaves the ribcage out.',
		['600 740 480 300', '640 760 480 300', '660 800 480 300', null],
	],
	[
		'Sunglasses',
		'Original: top rim and bridge missing, lenses float. Now: one frame in one perspective, resting on the snout, with an arm to the back of the skull.',
		['130 70 720 450', '130 60 720 450', '220 50 720 450', '200 90 720 450'],
	],
];
pages['4-corrections'] = [
	2400,
	`<div class="p"><h1>Close-ups of the main corrections</h1><div class="g" style="grid-template-columns:repeat(4,1fr);gap:18px">${[...'OABC'].map((k) => `<b>${N[k][0]}</b>`).join('')}${rows.map(([t, d, v]) => `<div style="grid-column:1/-1;margin-top:14px"><b style="font-size:26px">${t}</b><small style="font-size:22px">${d}</small></div>${v.map((b, i) => `<div style="border:2px solid #ccc;border-radius:8px;overflow:hidden;height:352px;display:grid;place-items:center">${b ? svg('OABC'[i], 560, b, 350) : '<small>no ribcage</small>'}</div>`).join('')}`).join('')}</div></div>`,
];
for (const [k, n] of [
	['A', '2a-restoration'],
	['B', '2b-evolution'],
	['C', '2c-reinvention'],
	['O', '0-original'],
])
	pages[n] = [1800, svg(k, 1800)];
(async () => {
	const b = await chromium.launch(
		fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {},
	);
	for (const [n, [w, h]] of Object.entries(pages)) {
		const p = await b.newPage({ viewport: { width: w, height: 600 } });
		await p.setContent(`<style>${css}</style>${h}`);
		await p.screenshot({ path: `${out}/${n}.png`, fullPage: true });
		await p.close();
	}
	await b.close();
})();
