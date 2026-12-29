import { describe, expect, it } from 'vitest';
import messages from '../../../../messages/en.json';
import { escapeHtml } from './channels/email';
import { NOTIFICATION_MESSAGES } from './notification-messages';
import { type DigestItem, messageOf, renderDigest, renderNotification } from './render-message';

const item = (messageKey: string): DigestItem => ({ messageKey, messageParams: {} });

describe('renderNotification', () => {
	it('renders in the requested locale', () => {
		expect(renderNotification('notif_mention', {}, 'de')).not.toBe(renderNotification('notif_mention', {}, 'en'));
	});

	it('knows every notification message', () => {
		const written = Object.keys(messages).filter((key) => key.startsWith('notif_'));
		expect(Object.keys(NOTIFICATION_MESSAGES)).toEqual(expect.arrayContaining(written));
	});

	it('surfaces an unknown key rather than rendering empty', () => {
		expect(renderNotification('notif_does_not_exist', {}, 'en')).toBe('notif_does_not_exist');
	});
});

describe('messageOf', () => {
	it.each([
		'en',
		'de',
		'ru',
	])('tells what happened and what to do in a security notice, without a link (%s)', (locale) => {
		const { subject, body } = messageOf({ ...item('notif_security_passkey_added'), type: 'security' }, locale);
		expect(subject).toBe(renderNotification('notif_security_subject', {}, locale));
		expect(body).toContain(renderNotification('notif_security_passkey_added', {}, locale));
		expect(body).toContain(renderNotification('notif_security_advice', {}, locale));
		expect(body).not.toMatch(/https?:|www\./);
	});

	it('adds no account advice to an urgent notice about something else', () => {
		const text = renderNotification('notif_tribe_child_safety', {}, 'en');
		expect(messageOf({ ...item('notif_tribe_child_safety'), type: 'security' }, 'en')).toEqual({
			subject: text,
			body: text,
		});
	});
});

describe('renderDigest', () => {
	it('lists one bullet per item', () => {
		const { body } = renderDigest([item('notif_mention'), item('notif_comment')], 'en');
		expect(body.split('•')).toHaveLength(3); // intro + 2 items
	});

	it('renders in the recipient locale', () => {
		const en = renderDigest([item('notif_mention')], 'en');
		const de = renderDigest([item('notif_mention')], 'de');
		expect(de.body).not.toBe(en.body);
	});

	it('REPORTS overflow rather than silently truncating', () => {
		const many = Array.from({ length: 50 }, () => item('notif_mention'));
		const { body } = renderDigest(many, 'en', 200);
		expect(body).toMatch(/\+\d+ more/);
		expect(body.length).toBeLessThanOrEqual(200);
	});

	it('a single item needs no overflow marker', () => {
		expect(renderDigest([item('notif_mention')], 'en').body).not.toMatch(/more/);
	});
});

describe('escapeHtml', () => {
	it('neutralises markup', () => {
		expect(escapeHtml('<script>alert(1)</script>')).toBe('&lt;script&gt;alert(1)&lt;/script&gt;');
	});

	it('escapes ampersands first so entities are not double-broken', () => {
		expect(escapeHtml('&lt;')).toBe('&amp;lt;');
	});

	it('escapes quotes for attribute contexts', () => {
		expect(escapeHtml(`"x" 'y'`)).toBe('&quot;x&quot; &#39;y&#39;');
	});
});
