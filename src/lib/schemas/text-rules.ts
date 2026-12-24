import * as v from 'valibot';

export const EMAIL_MAX_LENGTH = 254;
export const PASSWORD_MAX_LENGTH = 200;
export const URL_MAX_LENGTH = 2048;

/** A line may hold a tab; a block may also hold line breaks. PostgreSQL `text` refuses U+0000. */
const FORBIDDEN_IN_LINE = /(?!\t)[\p{Cc}\p{Cs}]/u;
const FORBIDDEN_IN_BLOCK = /(?![\t\n])[\p{Cc}\p{Cs}]/u;

export const singleLine = (message = 'Remove line breaks and control characters') =>
	v.check<string, string>((text) => !FORBIDDEN_IN_LINE.test(text), message);

/** Browsers post a line break as CRLF, so a length counted before this differs from the one the page showed. */
export const unixLineBreaks = () => v.transform((text: string) => text.replace(/\r\n?/g, '\n'));

export const textBlock = (message = 'Remove control characters') =>
	v.check<string, string>((text) => !FORBIDDEN_IN_BLOCK.test(text), message);

export const emailAddress = (required = 'Email is required') =>
	v.pipe(
		v.string(),
		v.trim(),
		v.nonEmpty(required),
		v.maxLength(EMAIL_MAX_LENGTH, `Max ${EMAIL_MAX_LENGTH} characters`),
		v.toLowerCase(),
		v.email('Invalid email address'),
	);
