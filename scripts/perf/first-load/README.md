# JavaScript on first load

What a first visit downloads and runs before anyone asks for anything, what was taken out of it
(#410), and what that did to the first use.

Base: main d58af32. Tested: the branch of #410, both production builds. Bytes are gzip bodies in KB
(1,024 bytes). Timings are lab figures, not field data: headless Chromium, 390x844, 1.6 Mbit/s with
150 ms latency, CPU slowed 4x, 5 interleaved runs after a discarded one, median (range). The pages are
the sample of [../minimum-page/README.md](../minimum-page/README.md), visited signed out.

```bash
bun run build     # in a checkout of each build
VERCEL=1 VERCEL_ENV=production node --experimental-strip-types scripts/perf/serve-build-output.ts --port 4181 &   # before
VERCEL=1 VERCEL_ENV=production node --experimental-strip-types scripts/perf/serve-build-output.ts --port 4180 &   # after
B=before=http://localhost:4181,after=http://localhost:4180
node --experimental-strip-types scripts/perf/first-load-probe.ts --builds $B --runs 0          # bytes only, 1 minute
node --experimental-strip-types scripts/perf/first-load-probe.ts --builds $B --runs 5          # 10 minutes
node --experimental-strip-types scripts/perf/first-load-probe.ts --builds $B --paths /impressum --preloads as-built,none,low --urgencies
node --experimental-strip-types scripts/perf/first-load-probe.ts --builds $B --paths /impressum --uses shortcuts
```

## Result

Scripts the document names (the startup), and scripts the page then asks for by itself:

| Page | Startup before | after | Later before | after | Whole visit before | after |
|---|--:|--:|--:|--:|--:|--:|
| `/impressum` | 204.3 (105 files) | **126.3** (77) | 12.8 (8) | 44.3 (32) | 336.7 (130) | 289.9 (127) |
| `/docs/foundation/principles` | 206.9 (109) | **128.9** (81) | 12.8 (8) | 44.3 (32) | 346.5 (137) | 299.7 (134) |
| `/` | 212.1 (106) | **169.3** (94) | 12.6 (7) | 22.7 (18) | 444.4 (133) | 411.5 (133) |
| `/showcases/shell/toasts` | 208.7 (113) | **147.5** (86) | 13.7 (9) | 45.1 (33) | 343.2 (142) | 313.2 (140) |

First paint and the first press of the phone menu that is answered, in ms. The edge either sends
urgent responses first (RFC 9218) or shares the link evenly:

| Page | Edge | First paint before | after | Menu answers before | after |
|---|---|--:|--:|--:|--:|
| `/impressum` | honours | 1,004 (996–1,136) | 1,004 (984–1,024) | 2,944 (2,903–3,073) | **2,498** (2,438–2,518) |
| | ignores | 2,012 (2,000–2,028) | **1,608** (1,596–1,616) | 2,926 (2,831–2,989) | **2,415** (2,375–2,570) |
| `/docs/foundation/principles` | honours | 1,212 (1,080–1,264) | 1,108 (1,084–1,116) | 3,082 (2,992–3,117) | **2,601** (2,552–2,707) |
| | ignores | 2,164 (2,136–2,200) | **1,728** (1,692–1,768) | 3,229 (3,097–3,288) | **2,679** (2,628–2,718) |
| `/` | honours | 1,244 (1,140–1,292) | 1,164 (1,152–1,272) | 3,490 (3,422–3,739) | **3,190** (3,180–3,281) |
| | ignores | 2,236 (2,204–2,256) | **2,016** (2,000–2,044) | 3,848 (3,615–4,060) | **3,520** (3,335–3,602) |
| `/showcases/shell/toasts` | honours | 1,016 (1,000–1,140) | 1,008 (988–1,032) | 3,000 (2,950–3,065) | **2,617** (2,576–2,779) |
| | ignores | 2,064 (2,032–2,092) | **1,748** (1,724–1,796) | 2,942 (2,932–3,286) | **2,597** (2,574–3,016) |

Bold timings have ranges that do not overlap, or overlap only in one outlying run. Main-thread time
falls by 70 to 210 ms in the medians, but its ranges mostly overlap.

**First use of what moved.** Pressing `?` from the first script on shows the shortcuts help at 2,853 ms
(2,785–2,914) against 2,849 (2,819–2,912): the later download costs what the lighter start saves.

## What moved and when it arrives

| Part | Arrives |
|---|---|
| Account menu with its dropdown, theme and language choices and sign-out question | when the account answer says somebody is signed in; a stand-in button holds the place and hands over a press and the focus |
| Session-expired dialog | while signed in, before it can be needed, so it opens without a network |
| Shortcuts help | at idle, with the command palette |
| Cookie choices behind "Customize" | at idle while the banner shows, or on the press |
| Tooltip code (bits-ui, floating-ui) | with the pages that use a `Tooltip`; icon buttons and rail links show the browser's own hint |
| Descriptions of showcases, docs sections, workflows and studio areas, in three languages | with the pages that print them; `src/lib/nav/menu-weight.gate.test.ts` keeps them out of the menu |

`tests/browser/shell-on-demand.spec.ts` covers hydration and the fallbacks on the production build:
opening without a network, a press before the code arrived, a failed download (offers a reload), the
keyboard, the phone drawer and a session that ends offline.

## Script preloads: a simpler alternative, kept as they are

Taking the `modulepreload` links out, or marking them low priority, needs no code to move.
`/impressum`, new build:

| Preloads | Edge | First paint | Menu answers |
|---|---|--:|--:|
| as built | honours | 1,004 (988–1,028) | 2,481 (2,411–2,607) |
| none | honours | 948 (928–1,008) | 3,237 (3,114–3,272) |
| low | honours | 972 (956–984) | 2,726 (2,666–2,827) |
| as built | ignores | 1,616 (1,596–1,640) | 2,448 (2,375–2,540) |
| none | ignores | 976 (960–984) | 3,076 (3,044–3,188) |
| low | ignores | 988 (976–1,000) | 2,699 (2,649–2,748) |

Without preloads the first press waits 0.6 to 0.8 s longer. Low priority costs 0.25 s and paints 0.6 s
sooner, but only where the edge ignores priorities; where it honours them it gains 30 ms. The 2 s
paint gap in the minimum-page study came from a server that ignores them. **Decision: keep the
preloads as built** until somebody has seen how the hosting platform orders responses. If it ignores
priorities, `low` is the better setting.

## Still in the first load

- `/` keeps bits-ui: the hero's language and theme menus are the page's own controls.
- The route table is about 16 KB for every visitor and grows with each route.
- Paraglide ships each message in three languages (about 26 KB before this change).
- Admin menu names (about 2 KB) travel to everyone.

## Limits

One machine, one browser, no real device or CDN. The slow link is applied in
[slow-link.ts](./slow-link.ts), because the browser's own throttling gives every response the same
share and hides priorities. A signed-in visit downloads the account menu after the account answer: it
gains the earlier start, not the bytes. The native hint appears later than the styled one and touch
screens do not show it; every such control keeps its accessible name.

## Sources

- [SvelteKit, Performance](https://svelte.dev/docs/kit/performance): static imports are bundled with the
  page; code needed under a condition belongs behind `import(...)`. The rule applied here.
- [RFC 9218](https://www.rfc-editor.org/rfc/rfc9218): urgency 0 to 7, default 3, urgent first. The model of
  the edge that honours priorities.
- [HTTP/3 Prioritization Demystified](https://calendar.perfplanet.com/2022/http-3-prioritization-demystified/):
  some stacks ignore the browser's signals, which is why both edges are measured.
