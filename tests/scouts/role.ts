import type { Resident } from '../../scripts/local-world/residents.ts';
import type { WorldDatabase } from '../../scripts/local-world/world-database.ts';
import type { SiteMode } from '../../scripts/local-world/world-environment.ts';

export interface World {
	database: WorldDatabase;
	mode: SiteMode;
}

/** The screen and the input a scout has. `phone-keyboard` is a phone-sized window without mouse or touch. */
export type Equipment = 'desktop' | 'phone' | 'phone-keyboard';

export interface ScoutRole {
	name: string;
	/** What the person wants, never how the site does it. */
	goal: string;
	limits: string;
	equipment: Equipment;
	/** Roles of one wave run side by side; a later wave meets what the earlier ones left behind. */
	wave: number;
	/** Who this is and what happened to them before, made when the scout begins. `null` is signed out. */
	arrive(world: World, ground: string): Promise<Resident | null>;
}

export interface ScoutedFeature {
	name: string;
	roles: readonly ScoutRole[];
	/** A place in the feature that nobody in this world has used yet. */
	freshGround(world: World): Promise<string>;
	page(ground: string): string;
}
