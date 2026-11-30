/**
 * Command forms: the canonical reader for a form action that names its targets and carries
 * nothing else to validate (delete this row, approve that request, revoke one session).
 *
 * Three form responsibilities, one approach each (Stage 8D, F-10; `docs/blueprint/forms.md`):
 * - **simple native**: browser constraint validation (`required`, `type`, `maxlength`) for the
 *   person's convenience only; the server never trusts it;
 * - **structured validated**: Superforms + a Valibot schema (`superValidate`), field errors
 *   returned with the form, for anything a person types;
 * - **server-authoritative command**: this reader. The server is the only judge; a missing or
 *   malformed target is a 400 the adapter answers with `fail`, never a cast (`get('id') as
 *   string` turned a missing field into the string "null" or `null` passed on as a string).
 *
 * Framework-free on purpose: it returns a result and the adapter decides the response, so
 * `fail` stays in the adapter (architecture gate).
 */

/** The longest target value accepted: ids here are UUIDs, nanoids or slugs, never prose. */
export const MAX_COMMAND_FIELD_LENGTH = 200;

export type CommandFields<K extends string> =
	| { ok: true; fields: Record<K, string> }
	| { ok: false; missing: K[]; malformed: K[] };

/**
 * Read the named fields of a command form: each must be present, a string, non-blank after
 * trimming, at most `MAX_COMMAND_FIELD_LENGTH` characters and free of control characters.
 */
export function commandFields<K extends string>(form: FormData, names: readonly K[]): CommandFields<K> {
	const fields = {} as Record<K, string>;
	const missing: K[] = [];
	const malformed: K[] = [];
	for (const name of names) {
		const raw = form.get(name);
		if (raw === null || (typeof raw === 'string' && raw.trim() === '')) {
			missing.push(name);
			continue;
		}
		if (
			typeof raw !== 'string' ||
			raw.length > MAX_COMMAND_FIELD_LENGTH ||
			// biome-ignore lint/suspicious/noControlCharactersInRegex: refusing control characters is the point
			/[\u0000-\u001f\u007f]/.test(raw)
		) {
			malformed.push(name);
			continue;
		}
		fields[name] = raw.trim();
	}
	return missing.length || malformed.length ? { ok: false, missing, malformed } : { ok: true, fields };
}

/** `commandFields` over a request's form body. */
export async function readCommandFields<K extends string>(
	request: Request,
	names: readonly K[],
): Promise<CommandFields<K>> {
	return commandFields(await request.formData(), names);
}
