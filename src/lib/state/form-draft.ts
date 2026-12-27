/**
 * Form drafts: what a person typed, kept in the browser until they submit, so a closed tab,
 * a crash or an expired session costs nothing.
 *
 * Framework-free — `form-draft-recovery.ts` follows a Superforms form with it. Each page load writes
 * a slot of its own (`document-drafts.ts`), so a second tab never erases the first one's draft.
 * Storage is injected (`() => Storage | null`), so private mode, a full quota or SSR degrade to
 * "no draft" instead of an exception.
 *
 * What a draft never holds: fields outside the form's own shape, values whose type differs
 * from the form's, and anything that looks like a credential — password, token, card number
 * and the like are dropped by name before a write, whatever the caller excluded. A draft is a
 * convenience, not a record: sign-out's `Clear-Site-Data: "storage"` erases it on purpose.
 */
import { createDocumentDrafts } from './document-drafts.ts';

/**
 * Words that mark a field a draft never stores, whatever the form says. Field names are split
 * into words first (`pinCode` → pin, code; `api_key` → api, key), so a word list matches the
 * names people actually write; over-excluding a harmless field only means it is not drafted.
 */
const SENSITIVE_WORDS = new Set([
	'password',
	'passwd',
	'passphrase',
	'pass',
	'pwd',
	'secret',
	'token',
	'otp',
	'totp',
	'mfa',
	'pin',
	'code',
	'key',
	'apikey',
	'credential',
	'credentials',
	'auth',
	'cvc',
	'cvv',
	'card',
	'iban',
	'ssn',
	'account',
	'routing',
	'private',
]);
/** Credential words that also hide inside a single lower-case word (`newpassword`). */
const SENSITIVE_INFIX = /password|passwd|secret|token|apikey|credential/;

export function isSensitiveField(name: string): boolean {
	const words = name
		.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
		.toLowerCase()
		.split(/[^a-z0-9]+/)
		.filter(Boolean);
	return words.some((w) => SENSITIVE_WORDS.has(w) || SENSITIVE_INFIX.test(w));
}

type DraftValue = string | number | boolean | string[];

export interface FormDraft<T> {
	key: string;
	savedAt: number;
	data: Partial<T>;
	/** What each drafted field held before the person changed it. */
	base: Partial<T>;
	/** The browser refused or lost it: this page alone holds it, and leaving loses it. */
	inMemory?: true;
}

export interface FormDraftStore<T> {
	/** The drafts earlier page loads and other tabs left for this form, newest first. */
	list(): FormDraft<T>[];
	/**
	 * Store the fields of `data` that differ from `base`, the data the form was loaded with. False
	 * when any change could not be kept: the browser refused or ignored the write, or a changed field
	 * holds a value a draft cannot carry.
	 */
	write(data: T, base?: T): boolean;
	/** Whether the browser still holds what was written: another tab's sign-out erases it unannounced. */
	holdsAll(): boolean;
	/** Forget this page load's own draft. */
	clear(): void;
	/** Drop a listed draft once it was restored or waved off. */
	discard(key: string): void;
	/** Leave the current draft behind as a listed one and write to a new slot from here on. */
	handOver(): void;
}

export interface FormDraftStoreOptions<T> {
	formId: string;
	/** The signed-in user's id, or null for a public form. Keys never cross accounts. */
	owner: string | null;
	/** The form's initial data: it fixes which fields exist and what type each one has. */
	template: T;
	/** Bump when the form's shape changes; a draft of another version is dropped. */
	version?: number;
	exclude?: readonly (keyof T & string)[];
	storage: () => Storage | null;
}

function isDraftValue(value: unknown): value is DraftValue {
	return (
		typeof value === 'string' ||
		typeof value === 'boolean' ||
		(typeof value === 'number' && Number.isFinite(value)) ||
		(Array.isArray(value) && value.every((v) => typeof v === 'string'))
	);
}

/** The fields of `template` a draft may hold. */
function draftableFields<T extends object>(template: T, exclude: readonly string[]): string[] {
	return Object.entries(template)
		.filter(([name, value]) => !exclude.includes(name) && !isSensitiveField(name) && isDraftValue(value))
		.map(([name]) => name);
}

function sameKind(a: unknown, b: unknown): boolean {
	return Array.isArray(a) ? Array.isArray(b) : typeof a === typeof b;
}

/** Keep only the draftable fields of `data` that have the template's type. */
function sanitize<T extends object>(data: unknown, template: T, fields: readonly string[]): Partial<T> {
	if (typeof data !== 'object' || data === null) return {};
	const source = data as Record<string, unknown>;
	const clean: Record<string, unknown> = {};
	for (const name of fields) {
		const value = source[name];
		if (isDraftValue(value) && sameKind(value, (template as Record<string, unknown>)[name])) clean[name] = value;
	}
	return clean as Partial<T>;
}

function changed(a: unknown, b: unknown): boolean {
	return JSON.stringify(a) !== JSON.stringify(b);
}

/** The fields of `data` that no longer hold what `base` holds. */
export function changedFields<T extends object>(data: T, base: T): Partial<T> {
	return Object.fromEntries(
		Object.entries(data).filter(([name, value]) => changed(value, (base as Record<string, unknown>)[name])),
	) as Partial<T>;
}

export interface DraftComparison<T> {
	/** Drafted fields the form still shows as they were before the draft. */
	restorable: Partial<T>;
	/** Drafted fields that got another value since, by a newer save or by typing. */
	contested: Partial<T>;
}

/** What restoring `draft` would change in `current`; a drafted value the form already shows is in neither part. */
export function compareDraft<T extends object>(
	draft: Pick<FormDraft<T>, 'data' | 'base'>,
	current: T,
): DraftComparison<T> {
	const now = current as Record<string, unknown>;
	const base = draft.base as Record<string, unknown>;
	const open = Object.entries(draft.data).filter(([name, value]) => changed(value, now[name]));
	const part = (contested: boolean) =>
		Object.fromEntries(open.filter(([name]) => changed(now[name], base[name]) === contested)) as Partial<T>;
	return { restorable: part(false), contested: part(true) };
}

interface StoredDraft {
	data: object;
	base: object;
}

const isStoredDraft = (content: unknown): content is StoredDraft =>
	typeof (content as StoredDraft | null)?.data === 'object' && typeof (content as StoredDraft).base === 'object';

export function createFormDraftStore<T extends object>(options: FormDraftStoreOptions<T>): FormDraftStore<T> {
	const version = options.version ?? 1;
	const exclude: readonly string[] = options.exclude ?? [];
	const fields = draftableFields(options.template, exclude);

	let page = crypto.randomUUID();
	const openSlot = (writerId: string = page) =>
		createDocumentDrafts<StoredDraft>(
			() => {
				const storage = options.storage();
				if (!storage) throw new Error('This browser offers no storage');
				return storage;
			},
			{
				namespace: 'form',
				userId: options.owner ?? 'anon',
				fileId: options.formId,
				writerId,
				accepts: isStoredDraft,
			},
		);
	let slot = openSlot();
	let latest: FormDraft<T> | null = null;
	let inMemory: FormDraft<T>[] = [];

	const holdsLatest = () => {
		const expected = latest;
		if (!expected) return true;
		let held = false;
		attempt(() => {
			const stored = openSlot('')
				.list()
				.find(({ key }) => key.endsWith(`:${expected.key}`));
			held = stored !== undefined && !changed(stored.content, { data: expected.data, base: expected.base });
		});
		return held;
	};

	/** Run a storage access; false when the browser refuses it. */
	function attempt(access: () => void): boolean {
		try {
			access();
			return true;
		} catch {
			return false;
		}
	}

	return {
		list() {
			const drafts = [...inMemory];
			attempt(() => {
				for (const { key, version: stored, updatedAt, content } of slot.list()) {
					const data = sanitize(content.data, options.template, fields);
					if (stored !== version || Object.keys(data).length === 0) continue;
					drafts.push({ key, savedAt: updatedAt, data, base: sanitize(content.base, options.template, fields) });
				}
			});
			return drafts.sort((a, b) => b.savedAt - a.savedAt);
		},

		write(data, base = options.template) {
			const edits = changedFields(data, base);
			const kept = sanitize(edits, options.template, fields);
			const names = Object.keys(kept);
			latest = null;
			if (names.length > 0) {
				const content = { data: kept, base: sanitize(base, options.template, names) };
				latest = JSON.parse(JSON.stringify({ key: page, savedAt: Date.now(), ...content }));
				attempt(() => slot.write(version, content));
			} else attempt(() => slot.clear());
			return (
				holdsLatest() &&
				Object.keys(edits).every((name) => name in kept || exclude.includes(name) || isSensitiveField(name))
			);
		},

		holdsAll: () => inMemory.length === 0 && holdsLatest(),

		clear() {
			latest = null;
			attempt(() => slot.clear());
		},

		discard(key) {
			inMemory = inMemory.filter((draft) => draft.key !== key);
			attempt(() => slot.discard(key));
		},

		handOver() {
			if (latest && !holdsLatest()) inMemory = [...inMemory, { ...latest, inMemory: true }];
			latest = null;
			page = crypto.randomUUID();
			slot = openSlot();
		},
	};
}
