import { getContext, setContext } from 'svelte';
import { apiFetch } from '#lib/api.ts';

export type TribeFetch = typeof apiFetch;

const TRIBE_FETCH = Symbol('tribe-fetch');

export const answerTribeRequestsWith = (tribeFetch: TribeFetch): TribeFetch => setContext(TRIBE_FETCH, tribeFetch);

export const usedTribeFetch = (): TribeFetch => getContext<TribeFetch | undefined>(TRIBE_FETCH) ?? apiFetch;
