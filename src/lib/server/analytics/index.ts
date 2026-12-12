/**
 * The analytics domain's door for other domains.
 *
 * Deliberately small. The collector runs as a hook (`collector.hook.ts`) and is reached
 * by `hooks.server.ts` directly; the lanes' write chokepoints live in `db/analytics/`.
 * What other domains need from here is the buffered lanes: the `jobs/` flushes and the
 * admin pages drain the bot hits and the rendered page-request counts, and the ranges job
 * publishes the prefixes the bot lane verifies against.
 */

export { classifyBot } from './bot-classify';
export { flushBotHits } from './bot-hit-buffer';
export { publishBotRanges } from './bot-ranges';
export type { AnalyticsMeasure, MeasureComparison, MeasureState } from './measure-comparison';
export { compareMeasures, measureWindow } from './measure-comparison';
export { flushPageRequests } from './page-request-buffer';
