# Heavy work beside a page that answers: adoption guide

For `main-thread-budget` and `idle-work`. No package is needed.

**Core files**

| File | Take |
|---|---|
| `src/lib/workers/model-evaluator.ts` | The page's side: stop by `terminate`, the latest wins, `onerror`. The card does not name it |
| `src/lib/workers/image-analysis.ts`, `image-analysis.worker.ts` | One function for both sides; the worker file only passes messages |
| `src/lib/utils/when-idle.ts` | The idle helper. The card names its caller, `AppShell.svelte`, which you can skip |

`workers.md` and `runtime.md` are background; nothing about WASM is needed.

**Must hold**

1. The work itself is a plain function of its own, called directly for small input and by the worker for the rest.
2. Post the `File`, not its bytes: it is passed as a handle, and the worker reads it with `file.stream()`. The page never holds 40 MB.
3. To stop is `worker.terminate()`. A message "please stop" is not read while the worker calculates.
   **A worker that reads a stream in a loop also has to pause**: `await new Promise((done) => setTimeout(done))` about every 50 ms. Without it a
   cancelled count went on for 600 to 800 ms in Chromium, with it for about 50 ms.
4. Each run has an identity. A result, an error or a status of an older run is thrown away, also when it was counted without a worker.
5. Four ways to fail end in words, not in silence: the worker reports an error, does not load (`onerror`), dies, or **never answers**.
   The last needs a time limit on the page; v10r has none. Let the worker send a sign of life and limit the
   silence, so that a slow device is not taken for a dead worker.
6. Text from pieces: `new TextDecoderStream('utf-8', { fatal: true })` joins characters cut between pieces and refuses other bytes.
   A word can be cut between pieces too: keep the rest, but do not scan it again with every piece.
7. Send back the result only, never the table it was made from.
8. Where "small" ends is measured on a slowed page. One worker measured 12 ms for 32 KB without and 54 ms for 64 KB with a worker, at 6x slowdown.
9. Reset the input's value after a choice, or the same file cannot be picked twice.

**Idle work.** `requestIdleCallback` is off by default in released Safari, and where it exists it promises nothing. Set a timer of your own beside
it, and load once:

```ts
let asked = false;
const once = () => { if (!asked) { asked = true; void load(); } };
if (typeof requestIdleCallback === 'function') requestIdleCallback(once);
setTimeout(once, 3000);
```

Start it after `load`. A failure of idle work is silent for the reader and leaves the page working.

`worker: { format: 'es' }` in the Vite settings is what v10r uses. A worker with ordinary imports also builds without it in Vite 8.
