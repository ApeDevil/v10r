import * as v from 'valibot';
import { emailAddress, PASSWORD_MAX_LENGTH, singleLine, textBlock, unixLineBreaks } from '../text-rules.ts';

export const confirmSchema = v.object({
	confirmation: v.pipe(
		v.string(),
		v.nonEmpty('Type DELETE to confirm'),
		v.check((val) => val === 'DELETE', 'You must type DELETE exactly'),
	),
});

export const feedbackFormSchema = v.object({
	rating: v.pipe(v.number(), v.integer(), v.minValue(1, 'Please select a rating'), v.maxValue(5, 'Max rating is 5')),
	comment: v.pipe(
		v.string(),
		unixLineBreaks(),
		v.trim(),
		v.nonEmpty('Please leave a comment'),
		v.minLength(10, 'At least 10 characters'),
		v.maxLength(500, 'Max 500 characters'),
		textBlock(),
	),
	recommend: v.optional(v.boolean(), false),
});

export const profileEditSchema = v.object({
	name: v.pipe(
		v.string(),
		v.trim(),
		v.nonEmpty('Name is required'),
		v.maxLength(100, 'Max 100 characters'),
		singleLine(),
	),
	email: emailAddress(),
	role: v.picklist(['viewer', 'editor', 'admin', 'owner'], 'Select a role'),
	bio: v.optional(v.pipe(v.string(), unixLineBreaks(), v.maxLength(300, 'Max 300 characters'), textBlock()), ''),
	active: v.optional(v.boolean(), true),
});

/** The draft-recovery showcase: two text fields worth losing, and a password a draft must never keep. */
export const draftMessageSchema = v.object({
	subject: v.pipe(
		v.string(),
		v.trim(),
		v.nonEmpty('Subject is required'),
		v.maxLength(120, 'Max 120 characters'),
		singleLine(),
	),
	message: v.pipe(
		v.string(),
		unixLineBreaks(),
		v.trim(),
		v.nonEmpty('Message is required'),
		v.maxLength(2000, 'Max 2000 characters'),
		textBlock(),
	),
	password: v.optional(
		v.pipe(v.string(), v.maxLength(PASSWORD_MAX_LENGTH, `Max ${PASSWORD_MAX_LENGTH} characters`), singleLine()),
		'',
	),
});
