# Runtime lab measurements

Dated runs of the service and its client, with their conditions. What they settled, and the hosted figures: [`external-service.md`](../../docs/blueprint/architecture/external-service.md#measurement).

**Local, 2026-10-22** — `verify.ts` against the container, cloud sandbox (Linux, 4 vCPU, Docker 29.9 rootful, loopback), Bun 1.3.12, 200 sequential `evaluate` calls per run. Two runs, to show the spread:

| | run A: process up ~10 min (p50 / p95 / max) | run B: final image, process 1 s old (p50 / p95 / max) |
|---|---|---|
| HTTP round trip | 0.74 / 2.49 / 4.49 ms | 1.39 / 4.72 / 13.04 ms |
| Service processing (`app`) | 0.03 / 0.06 / 0.08 ms | 0.06 / 0.11 / 2.47 ms |
| Client overhead | 0.12 / 0.30 / 2.04 ms | 0.25 / 0.51 / 1.63 ms |
| Client total | 0.88 / 2.88 / 4.69 ms | 1.68 / 5.14 / 13.34 ms |

Loopback figures in a shared sandbox move by ~2× between runs; read them as orders of magnitude. Failure detection: connection refused → `unreachable` in 3–34 ms (two attempts, jittered backoff); spent deadline → `timed_out` in 0.12–0.2 ms (nothing sent); a stopped container → `unreachable` in 23 ms. A **1 ms** budget lost the race to the warm local service 15–19 times in 20 across runs — which is why the lab's deadline drill uses a spent budget rather than a tiny one. Container start → first liveness answer: 318–362 ms (4 runs, image present). An unfinished request head and an idle keep-alive connection are both closed at 5.0 s. Image: 11.7 MB compressed, 46.4 MB unpacked. Build: 33 s with base images cached, 8 s for a source-only rebuild (dependency layer cached).

**Render Free, Frankfurt, 2026-10-23** — first deploy, from the build and runtime logs: dependencies compiled in 15.5 s and the crate in 4.4 s on Render's builder; Render exports the layer cache to its registry, so the manifest-only dependency layer is reused by later builds. The process bound `0.0.0.0:10000` from Render's `PORT` and logged `bootMs` 0.30 (process start to listening). Render probes `HEAD /` and `GET /` once at deploy — two `404` log lines, expected: the service has no route there.

**Hardening pass, 2026-10-23 — cloud sandbox, host binaries** (Linux, 4 vCPU, rustc 1.97.1, Bun 1.3.12, loopback; 4 concurrent `evaluate` clients, 3 s per request). *Before* = release 0.1.0 (`println!`), *after* = 0.1.1 (`log.rs`):

| Log reader | Before | After |
|---|---|---|
| stalled (a FIFO held open, never read) | ~535 requests served, then every request timed out; `/health/live` unanswered after 3 s; SIGTERM ignored for >15 s | 3000/3000 served; `/health/live` in ~1 ms; SIGTERM → exit 0 in 1.0 s (the bounded flush) |
| closed (the pipe's reader gone) | 5/5 requests reset, five `failed printing to stdout` panics | 5/5 answered, no panic |
| normal (stdout to a file), 5 alternating rounds × 5000 | 9063 req/s median (8329–11091), p50 0.35 ms | 9366 req/s median (8746–10790), p50 0.33 ms |

The normal-path ranges overlap — no difference is claimed on an unthrottled host. Service time (`app`) was 20–21 µs in both, and both wrote every line: 25 003 of 25 003.

**Controlled lab, 2026-10-23 — the image under the free-tier envelope** (`bench.sh`: Docker 29.9.1, `--cpus 0.1 --memory 512m`, read-only, no capabilities; 300 × `evaluate` in 4 lanes; 6 alternating rounds per build). Cgroup limits reproduce the CPU quota and memory ceiling, not Render's proxy, network or scheduler:

| Medians of 6 rounds (spread) | before — `println!` | first sink — wake per line | after — timed drain |
|---|---|---|---|
| HTTP round trip p50 | 2.89 ms (2.43–3.04) | 3.45 ms (2.77–3.72) | **2.29 ms** (2.06–2.31) |
| HTTP round trip p95 | 10.9 ms (8.2–22.1) | 35.7 ms (7.0–42.2) | **7.8 ms** (6.4–24.4) |
| burst throughput | 783 calls/s (718–837) | 633 calls/s (596–792) | **884 calls/s** (756–970) |

Same envelope, release 0.1.1: Tokio sees the quota (`"workers": 1`; 4 at `--cpus 4`); container run → first liveness answer 682 ms (442 ms at `--cpus 4`); service time 30 µs; memory 1.4–1.9 MiB idle and after a run. At 0.1 CPU the median barely moves and the tail grows: CFS throttling — 10 ms of CPU per 100 ms period — shows up as tens of ms at p95 for any build. p99 is not quoted from 300-sample runs (three values above it); `verify.ts` prints it only from 100 samples and marks it indicative.

Image: 11.6 MB compressed (`docker save | gzip`), 46.4 MB unpacked — unchanged. Build in the sandbox: 47–61 s cold (crates fetched through the sandbox's egress proxy), 12 s for a source-only change. A release build with `lto = "fat"`, `codegen-units = 1` and `panic = "abort"` was measured and rejected: binary 2.44 → 1.55 MB and `app` p50 −7 µs, for a 90 s build instead of 47 s — against a hop of tens of ms and Render's 500 free build minutes (see below).

## How the log writer was chosen

Reproduced against the released binary (2026-10-23): a reader that stalled — a container log driver in its default *blocking* mode, a slow collector — stopped every Tokio worker, the accept loop and `/health/live` included, and SIGTERM went unanswered for over 15 s; a reader that went away turned every request into a reset connection while the process stayed up.

The first version used a channel that woke the writer for every line. Measured under the free-tier envelope, that wake-up — paid from the same 0.1 CPU quota as the requests — cost a fifth of burst throughput and tripled p95 against plain `println!`; writing in batches did not help, removing the wake did. The timed drain is the measured winner: on a fractional CPU, a per-event cross-thread wake-up is not free.

## Tuning left out after measuring

- **Release-profile tuning (LTO, `codegen-units = 1`, `panic = "abort"`) and an alternative allocator.** Measured: 7 µs off a call that crosses tens of ms of network, for double the build minutes. `panic = "abort"` would also turn any handler panic — the logging panic was one — into a process crash instead of one dropped connection. An allocator matters at high allocation rates; this process holds ~2 MiB.
- **`TCP_NODELAY` on accepted sockets.** hyper writes a small head and body in one flush; no Nagle/delayed-ACK stall (40 ms) appeared — loopback p99 1.5–2.2 ms. Revisit if responses become streamed or large.
- **A long-lived undici `Agent` for connection reuse.** Node's fetch keeps an idle connection 4 s, so most lab actions — seconds apart — open a new TLS connection. Same-metro, that costs a few tens of ms (the production `401`/`400` rows in the design document); a module-scope Agent needs the npm `undici` package beside Node's bundled one and risks stale sockets after a Fluid instance suspends. The idle-gap series measures the cost first.
