import { getManifest } from '#lib/server/docs/loader.ts';
import { topicsOf } from '#lib/server/docs/topics.ts';

export const load = () => ({ title: 'Blueprint — Docs', topics: topicsOf(getManifest().blueprint) });
