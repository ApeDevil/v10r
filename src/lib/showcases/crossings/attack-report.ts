/** `limited` means the attack worked at first and stopped working later. */
export type AttackVerdict = 'worked' | 'limited' | 'failed';

export interface AttackStep {
	by: 'you' | 'attacker' | 'target';
	/** Names the sentence in the words of the page. */
	event: string;
	count?: number;
	/** The start of what was really sent or recorded, in hexadecimal. */
	bytes?: string;
	refused?: boolean;
}

export interface AttackReport {
	steps: AttackStep[];
	verdict: AttackVerdict;
}

const SHOWN_BYTES = 8;

export function shownBytes(bytes: Uint8Array): string {
	const start = [...bytes.subarray(0, SHOWN_BYTES)].map((byte) => byte.toString(16).padStart(2, '0')).join(' ');
	return bytes.length > SHOWN_BYTES ? `${start} …` : start;
}
