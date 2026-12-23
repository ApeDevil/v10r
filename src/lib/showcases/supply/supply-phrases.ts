import type { Locale } from '#lib/i18n/index.ts';

export type PluralForms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };

export function fillPhrase(phrase: string, values: Record<string, string | number>): string {
	return phrase.replace(/\{(\w+)\}/g, (slot, name: string) => String(values[name] ?? slot));
}

export function countPhrase(forms: PluralForms, count: number, locale: Locale): string {
	return fillPhrase(forms[new Intl.PluralRules(locale).select(count)] ?? forms.other, { count });
}
