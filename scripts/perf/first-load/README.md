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
| `/impressum` | 204.3 (105 files) | **122.9** (78) | 12.8 (8) | 43.9 (32) | 336.7 (130) | 286.1 (128) |
| `/docs/foundation/principles` | 206.9 (109) | **125.4** (82) | 12.8 (8) | 43.9 (32) | 346.5 (137) | 295.9 (135) |
| `/` | 212.1 (106) | **165.4** (95) | 12.6 (7) | 22.3 (18) | 444.4 (133) | 407.2 (134) |
| `/showcases/shell/toasts` | 208.7 (113) | **140.7** (87) | 13.7 (9) | 44.8 (33) | 343.2 (142) | 306.0 (141) |

Over all routes the median falls from 256.4 to 188 KB (measured by `snapshot.ts`) and the whole site's
client JavaScript from 2,854 to 2,779 KB. The ceilings in `budgets.json` were lowered with it.

First paint and the first press of the phone menu that is answered, in ms. The edge either sends
urgent responses first (RFC 9218) or shares the link evenly:

| Page | Edge | First paint before | after | Menu answers before | after |
|---|---|--:|--:|--:|--:|
| `/impressum` | honours | 1,124 (1,044–1,168) | **1,012** (1,008–1,020) | 2,964 (2,902–3,204) | **2,520** (2,422–2,592) |
|  | ignores | 2,024 (2,004–2,068) | **1,616** (1,596–1,628) | 2,997 (2,882–3,141) | **2,483** (2,464–2,523) |
| `/docs/foundation/principles` | honours | 1,128 (1,088–1,260) | 1,112 (1,092–1,148) | 3,044 (2,977–3,235) | **2,581** (2,565–2,679) |
|  | ignores | 2,100 (2,076–2,112) | **1,696** (1,668–1,704) | 3,024 (3,006–3,045) | **2,564** (2,531–2,592) |
| `/` | honours | 1,132 (1,120–1,168) | 1,164 (1,136–1,276) | 3,458 (3,426–3,509) | **3,253** (3,155–3,293) |
|  | ignores | 2,280 (2,200–2,324) | **2,060** (1,984–2,080) | 3,485 (3,463–3,530) | **3,197** (3,117–3,225) |
| `/showcases/shell/toasts` | honours | 1,116 (988–1,124) | 988 (980–1,008) | 2,913 (2,871–2,998) | **2,513** (2,497–2,538) |
|  | ignores | 2,060 (2,040–2,068) | **1,700** (1,680–1,708) | 2,950 (2,906–3,258) | **2,527** (2,491–2,644) |

Bold: the ranges before and after do not overlap. Main-thread time falls by 65 to 150 ms in seven of
the eight medians and rises by 90 ms in one (`/`, honours); most of its ranges overlap.

**First use of what moved.** Pressing `?` from the first script on shows the shortcuts help at 2,806 ms
(2,768–2,892) against 2,864 (2,830–2,944), and at 2,788 (2,751–2,906) against 2,858 (2,806–2,978) where
the edge ignores priorities: the lighter start pays for the later download.

## What moved and when it arrives

| Part | Arrives |
|---|---|
| Account menu with its dropdown, theme and language choices and sign-out question | when the account answer says somebody is signed in; a stand-in button holds the place and hands over a press and the focus |
| Session-expired dialog | while signed in, before it can be needed, so it opens without a network |
| Shortcuts help | at idle, with the command palette |
| Cookie choices behind "Customize" | at idle while the banner shows, or on the press |
| Tooltip code (bits-ui, floating-ui) | with the pages that use a `Tooltip`; icon buttons and rail links show the browser's own hint |
| Descriptions of showcases, docs sections, workflows and studio areas, in three languages | with the pages that print them; `src/lib/nav/menu-weight.gate.test.ts` keeps them out of the menu |

**Compiled messages.** Splitting alone made the whole site 5.6 KB larger, because small files compress
worse. Paraglide gives each message a function per language and its own choice between them;
`scripts/build/compact-messages.ts` rewrites that at build time to one call with the texts. It takes
80 KB off the site's client JavaScript, about 3 KB off each start and most of the 15 MB by which the five
server function bundles shrank (238.8 to 223.8 MB; ceiling lowered from 240 to 228). Its test compares all messages in all
languages with what Paraglide compiled.

`tests/browser/shell-on-demand.spec.ts` covers hydration and the fallbacks on the production build:
opening without a network, a press before the code arrived, a failed download (offers a reload), the
keyboard, the phone drawer and a session that ends offline.

## Script preloads: a simpler alternative, kept as they are

Taking the `modulepreload` links out, or marking them low priority, needs no code to move.
`/impressum`, new build:

| Preloads | Edge | First paint | Menu answers |
|---|---|--:|--:|
| as built | honours | 1,004 (996–1,032) | 2,433 (2,408–2,556) |
| none | honours | 980 (940–992) | 3,220 (3,153–3,250) |
| low | honours | 992 (960–1,008) | 2,723 (2,673–2,811) |
| as built | ignores | 1,620 (1,588–1,632) | 2,469 (2,398–2,611) |
| none | ignores | 980 (968–1,012) | 3,140 (3,049–3,207) |
| low | ignores | 988 (980–1,000) | 2,660 (2,573–2,759) |

Without preloads the first press waits 0.7 to 0.8 s longer. Low priority costs 0.2 to 0.3 s and paints
0.6 s sooner, but only where the edge ignores priorities; where it honours them the paint is the same. The 2 s
paint gap in the minimum-page study came from a server that ignores them. **Decision: keep the
preloads as built** until somebody has seen how the hosting platform orders responses. If it ignores
priorities, `low` is the better setting.

## Still in the first load

- `/` keeps bits-ui: the hero's language and theme menus are the page's own controls.
- The route table is about 16 KB for every visitor and grows with each route.
- Paraglide ships each message in three languages (about 26 KB on every page before this change).
- Admin menu names (about 2 KB) travel to everyone.
- The start is still 78 files. Joining small files with the bundler's `codeSplitting` groups was tried and
  dropped: one setting put 353 KB of messages into every start, and SvelteKit 3.1 stops the build when
  a group takes its runtime (`Could not find the client runtime chunk`).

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
