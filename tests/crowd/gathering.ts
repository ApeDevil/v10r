import type { Crowd } from './crowd.ts';

/** One thing a crowd does at the same moment, and what must hold afterwards. */
export interface Gathering {
	name: string;
	play(crowd: Crowd): Promise<void>;
}

/** A rule taken out of the running site on purpose: the gathering must notice it, for this reason. */
export interface BrokenRule {
	rule: string;
	gathering: string;
	file: string;
	/** Occurs exactly once in the file. */
	code: string;
	brokenCode: string;
	noticedAs: string;
}

export interface CrowdedFeature {
	gatherings: readonly Gathering[];
	brokenRules: readonly BrokenRule[];
}
