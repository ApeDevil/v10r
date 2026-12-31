export interface TribeSeed {
	type: string;
	id: string;
}

/** The end of an address that opens this tribe on the page of its seed. */
export const tribeHash = ({ type, id }: TribeSeed): string => `#tribe-${encodeURIComponent(`${type}-${id}`)}`;

export const SEED_TYPE_MAX_LENGTH = 40;
export const SEED_ID_MAX_LENGTH = 200;
