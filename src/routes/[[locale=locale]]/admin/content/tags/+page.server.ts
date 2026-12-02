import { fail } from '@sveltejs/kit';
import { getAuditContext, recordAuditEvent } from '#lib/server/admin/index.ts';
import {
	createDomain,
	createTag,
	deleteDomain,
	deleteTag,
	listDomains,
	listTags,
	updateDomain,
	updateTag,
} from '#lib/server/blog/index.ts';
import { commandFields } from '#lib/server/http/command-form.ts';
import { requireAdmin } from '#lib/server/http/guards.ts';
import { SLUG_PATTERN } from '#lib/server/schemas/index.ts';
import type { Actions, PageServerLoad } from './$types';

// Only the lucide collection is registered in presetIcons (uno.config.ts), so
// non-lucide prefixes would validate but render blank — restrict to lucide.
const ICON_RE = /^i-lucide-[a-z0-9-]+$/;

export const load: PageServerLoad = async ({ locals }) => {
	requireAdmin(locals);

	const [tagsResult, domainsResult] = await Promise.all([listTags(), listDomains()]);
	return { title: 'Tags & Domains', tags: tagsResult.items, domains: domainsResult.items };
};

/** A free-text field: absent or a file reads as empty, never as a cast `null`. */
function formText(form: FormData, name: string): string {
	const value = form.get(name);
	return typeof value === 'string' ? value : '';
}

export const actions: Actions = {
	create: async (event) => {
		requireAdmin(event.locals);
		const formData = await event.request.formData();
		const name = formText(formData, 'name').trim();
		const slug = formText(formData, 'slug').trim();
		const icon = formText(formData, 'icon').trim() || null;
		const colorStr = formText(formData, 'color');
		const color = colorStr ? Number.parseInt(colorStr, 10) : null;
		const glyph = formText(formData, 'glyph').trim() || null;

		if (!name) return fail(400, { message: 'Tag name is required.' });
		if (!slug) return fail(400, { message: 'Tag slug is required.' });
		if (!SLUG_PATTERN.test(slug)) return fail(400, { message: 'Slug must be lowercase alphanumeric with hyphens.' });
		if (icon && !ICON_RE.test(icon))
			return fail(400, { message: 'Icon must be a valid icon class (e.g. i-lucide-code).' });
		if (color !== null && (Number.isNaN(color) || color < 1 || color > 8))
			return fail(400, { message: 'Color must be 1-8.' });

		try {
			const tag = await createTag(name, slug, { icon, color, glyph });

			const ctx = getAuditContext(event.locals.user, event.getClientAddress());
			await recordAuditEvent({
				...ctx,
				action: 'blog.tag.create',
				targetType: 'tag',
				targetId: tag.id,
				detail: { name, slug },
			});

			return { success: true, message: `Tag "${name}" created.` };
		} catch (e) {
			if (e instanceof Error && e.message.includes('unique')) {
				return fail(400, { message: 'Tag slug already exists.' });
			}
			return fail(500, { message: e instanceof Error ? e.message : 'Failed to create tag.' });
		}
	},

	updateTag: async (event) => {
		requireAdmin(event.locals);
		const formData = await event.request.formData();
		const command = commandFields(formData, ['tagId']);
		if (!command.ok) return fail(400, { message: 'Tag ID required.' });
		const { tagId } = command.fields;
		const name = formText(formData, 'name').trim();
		const slug = formText(formData, 'slug').trim();
		const icon = formText(formData, 'icon').trim() || null;
		const colorStr = formText(formData, 'color');
		const color = colorStr ? Number.parseInt(colorStr, 10) : null;
		const glyph = formText(formData, 'glyph').trim() || null;
		const nameDe = formText(formData, 'nameDe').trim();
		const nameRu = formText(formData, 'nameRu').trim();
		const nameI18n: { de?: string; ru?: string } = {};
		if (nameDe) nameI18n.de = nameDe;
		if (nameRu) nameI18n.ru = nameRu;

		if (!name) return fail(400, { message: 'Tag name is required.' });
		if (!slug) return fail(400, { message: 'Tag slug is required.' });
		if (!SLUG_PATTERN.test(slug)) return fail(400, { message: 'Slug must be lowercase alphanumeric with hyphens.' });
		if (icon && !ICON_RE.test(icon))
			return fail(400, { message: 'Icon must be a valid icon class (e.g. i-lucide-code).' });
		if (color !== null && (Number.isNaN(color) || color < 1 || color > 8))
			return fail(400, { message: 'Color must be 1-8.' });

		try {
			const updated = await updateTag(tagId, { name, slug, icon, color, glyph, nameI18n });
			if (!updated) return fail(404, { message: 'Tag not found.' });

			const ctx = getAuditContext(event.locals.user, event.getClientAddress());
			await recordAuditEvent({
				...ctx,
				action: 'blog.tag.update',
				targetType: 'tag',
				targetId: tagId,
				detail: { name, slug, icon, color, glyph },
			});

			return { success: true, message: `Tag "${name}" updated.` };
		} catch (e) {
			if (e instanceof Error && e.message.includes('unique')) {
				return fail(400, { message: 'Tag slug already exists.' });
			}
			return fail(500, { message: e instanceof Error ? e.message : 'Failed to rename tag.' });
		}
	},

	delete: async (event) => {
		requireAdmin(event.locals);
		const formData = await event.request.formData();
		const command = commandFields(formData, ['tagId']);
		if (!command.ok) return fail(400, { message: 'Tag ID required.' });
		const { tagId } = command.fields;

		try {
			const deleted = await deleteTag(tagId);
			if (!deleted) return fail(404, { message: 'Tag not found.' });

			const ctx = getAuditContext(event.locals.user, event.getClientAddress());
			await recordAuditEvent({
				...ctx,
				action: 'blog.tag.delete',
				targetType: 'tag',
				targetId: tagId,
			});

			return { success: true, message: 'Tag deleted.' };
		} catch (e) {
			return fail(500, { message: e instanceof Error ? e.message : 'Failed to delete tag.' });
		}
	},

	createDomain: async (event) => {
		requireAdmin(event.locals);
		const formData = await event.request.formData();
		const name = formText(formData, 'name').trim();
		const slug = formText(formData, 'slug').trim();
		const icon = formText(formData, 'icon').trim() || null;
		const colorStr = formText(formData, 'color');
		const color = colorStr ? Number.parseInt(colorStr, 10) : null;
		const description = formText(formData, 'description').trim() || null;

		if (!name) return fail(400, { message: 'Domain name is required.' });
		if (!slug) return fail(400, { message: 'Domain slug is required.' });
		if (!SLUG_PATTERN.test(slug)) return fail(400, { message: 'Slug must be lowercase alphanumeric with hyphens.' });
		if (icon && !ICON_RE.test(icon))
			return fail(400, { message: 'Icon must be a valid icon class (e.g. i-lucide-code).' });
		if (color !== null && (Number.isNaN(color) || color < 1 || color > 8))
			return fail(400, { message: 'Color must be 1-8.' });

		try {
			const domain = await createDomain(name, slug, { icon, color, description });

			const ctx = getAuditContext(event.locals.user, event.getClientAddress());
			await recordAuditEvent({
				...ctx,
				action: 'blog.domain.create',
				targetType: 'domain',
				targetId: domain.id,
				detail: { name, slug, icon, color },
			});

			return { success: true, message: `Domain "${name}" created.` };
		} catch (e) {
			if (e instanceof Error && e.message.includes('unique')) {
				return fail(400, { message: 'Domain slug already exists.' });
			}
			return fail(500, { message: e instanceof Error ? e.message : 'Failed to create domain.' });
		}
	},

	updateDomain: async (event) => {
		requireAdmin(event.locals);
		const formData = await event.request.formData();
		const command = commandFields(formData, ['domainId']);
		if (!command.ok) return fail(400, { message: 'Domain ID required.' });
		const { domainId } = command.fields;
		const name = formText(formData, 'name').trim();
		const slug = formText(formData, 'slug').trim();
		const icon = formText(formData, 'icon').trim() || null;
		const colorStr = formText(formData, 'color');
		const color = colorStr ? Number.parseInt(colorStr, 10) : null;
		const description = formText(formData, 'description').trim() || null;

		if (!name) return fail(400, { message: 'Domain name is required.' });
		if (!slug) return fail(400, { message: 'Domain slug is required.' });
		if (!SLUG_PATTERN.test(slug)) return fail(400, { message: 'Slug must be lowercase alphanumeric with hyphens.' });
		if (icon && !ICON_RE.test(icon))
			return fail(400, { message: 'Icon must be a valid icon class (e.g. i-lucide-code).' });
		if (color !== null && (Number.isNaN(color) || color < 1 || color > 8))
			return fail(400, { message: 'Color must be 1-8.' });

		try {
			const updated = await updateDomain(domainId, { name, slug, icon, color, description });
			if (!updated) return fail(404, { message: 'Domain not found.' });

			const ctx = getAuditContext(event.locals.user, event.getClientAddress());
			await recordAuditEvent({
				...ctx,
				action: 'blog.domain.update',
				targetType: 'domain',
				targetId: domainId,
				detail: { name, slug, icon, color },
			});

			return { success: true, message: `Domain "${name}" updated.` };
		} catch (e) {
			if (e instanceof Error && e.message.includes('unique')) {
				return fail(400, { message: 'Domain slug already exists.' });
			}
			return fail(500, { message: e instanceof Error ? e.message : 'Failed to update domain.' });
		}
	},

	deleteDomain: async (event) => {
		requireAdmin(event.locals);
		const formData = await event.request.formData();
		const command = commandFields(formData, ['domainId']);
		if (!command.ok) return fail(400, { message: 'Domain ID required.' });
		const { domainId } = command.fields;

		try {
			const deleted = await deleteDomain(domainId);
			if (!deleted) return fail(404, { message: 'Domain not found.' });

			const ctx = getAuditContext(event.locals.user, event.getClientAddress());
			await recordAuditEvent({
				...ctx,
				action: 'blog.domain.delete',
				targetType: 'domain',
				targetId: domainId,
			});

			return { success: true, message: 'Domain deleted.' };
		} catch (e) {
			return fail(500, { message: e instanceof Error ? e.message : 'Failed to delete domain.' });
		}
	},
};
