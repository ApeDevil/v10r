import type { Locale } from '#lib/i18n/index.ts';
import type { SearchRecord } from '#lib/search/types.ts';

type WordsByLanguage = { readonly en: string } & { readonly [L in Exclude<Locale, 'en'>]?: string };

/**
 * What people type for a page whose title says it another way, by locale-bare address. A reader of
 * any language finds a page by its English words and by those of their own language.
 */
export const EVERYDAY_WORDS: Readonly<Record<string, WordsByLanguage>> = {
	'/': {
		en: 'about, introduction, overview, start, getting started, begin',
		de: 'Einführung, Überblick, Start, starten, anfangen, loslegen, beginnen',
		ru: 'введение, обзор, начало, начать, старт',
	},
	'/tour': { en: 'tour, intro, how it works, start', de: 'Tour, Rundgang, Einstieg', ru: 'тур, обзор, начало' },
	'/use-with-your-agent': {
		en: 'connect, install, mcp, claude code, codex, ai agent',
		de: 'verbinden, installieren, KI-Agent',
		ru: 'подключить, установить, агент',
	},
	'/docs': {
		en: 'documentation, guide, manual, help, start',
		de: 'Dokumentation, Anleitung, Handbuch, Hilfe',
		ru: 'документация, руководство, помощь',
	},
	'/docs/pattern-library': { en: 'patterns, recipes, examples', de: 'Muster, Beispiele', ru: 'паттерны, примеры' },
	'/auth/login': {
		en: 'login, signin, sign in, sign up, register, account, password',
		de: 'Login, einloggen, Anmeldung, registrieren, Konto, Passwort',
		ru: 'логин, вход, регистрация, аккаунт, пароль',
	},
	'/showcases/auth/authn': {
		en: 'login, signin, sign in, authentication, password, passkey, magic link, user accounts',
		de: 'Login, Anmeldung, Authentifizierung, Passwort, Konto',
		ru: 'логин, вход, аутентификация, пароль',
	},
	'/showcases/auth/authz': {
		en: 'authorization, permissions, roles, access rights',
		de: 'Berechtigungen, Rollen, Rechte',
		ru: 'права, роли, доступ',
	},
	'/showcases/auth/users': { en: 'user management, accounts', de: 'Benutzerverwaltung', ru: 'пользователи' },
	'/cost-efficiency': {
		en: 'costs, money, cheap, bill, savings',
		de: 'Kosten, Geld, sparen',
		ru: 'расходы, экономия, деньги',
	},
	'/scalability': { en: 'scaling, growth, traffic, load', de: 'Skalierung, Wachstum, Last', ru: 'масштаб, нагрузка' },
	'/assurance': { en: 'testing, quality, verification', de: 'Tests, Qualität', ru: 'тесты, качество' },
	'/trends': {
		en: 'future, forecast, outlook, technology radar, hype, predictions',
		de: 'Zukunft, Prognose, Ausblick, Technik',
		ru: 'будущее, прогноз, технологии',
	},
	'/code-garden': { en: 'clean code, refactoring, naming', de: 'sauberer Code', ru: 'чистый код' },
	'/showcases/mcp': {
		en: 'connect, install, setup, start, coding agent, Claude, Cursor, Copilot',
		de: 'verbinden, installieren, einrichten',
		ru: 'подключить, установить',
	},
	'/showcases/ui/components/primitives': {
		en: 'button, input, checkbox, radio, switch, select, dropdown, slider, tabs, tooltip, badge, avatar, accordion, calendar, date picker',
		de: 'Schaltfläche, Knopf, Eingabefeld, Schalter, Auswahl, Kalender',
		ru: 'кнопка, поле ввода, переключатель, календарь',
	},
	'/showcases/ui/components/composites': {
		en: 'alert, breadcrumb, pagination, command palette, empty state, split button',
		de: 'Hinweis, Seitennavigation',
		ru: 'уведомление, пагинация',
	},
	'/showcases/ui/tables': { en: 'data table, grid', de: 'Tabelle', ru: 'таблица' },
	'/showcases/shell/style': {
		en: 'theme, dark mode, light mode, palette, fonts',
		de: 'Design, Dunkelmodus, Farbschema, Schrift',
		ru: 'тема, тёмная тема, палитра, шрифт',
	},
	'/showcases/shell/modals': { en: 'dialog, popup', de: 'Dialog, Fenster', ru: 'диалог, окно' },
	'/showcases/shell/toasts': { en: 'message, notification', de: 'Meldung, Benachrichtigung', ru: 'сообщение' },
	'/showcases/shell/errors': { en: 'error page, 404', de: 'Fehlerseite', ru: 'ошибка' },
	'/showcases/forms/basics/contact': { en: 'contact form', de: 'Kontaktformular', ru: 'форма обратной связи' },
	'/showcases/forms/patterns/wizard': { en: 'multi-step form', de: 'mehrstufiges Formular', ru: 'пошаговая форма' },
	'/showcases/forms/validation/realtime': { en: 'form validation', de: 'Formularprüfung', ru: 'проверка формы' },
	'/showcases/viz': { en: 'data visualization, dashboard', de: 'Datenvisualisierung', ru: 'визуализация данных' },
	'/showcases/viz/charts': { en: 'bar chart, line chart, pie chart', de: 'Diagramm, Balkendiagramm', ru: 'график' },
	'/showcases/viz/maps': { en: 'map, location', de: 'Karte, Standort', ru: 'карта' },
	'/showcases/i18n': {
		en: 'language, languages, translation, multilingual, internationalization, localization',
		de: 'Sprache, Sprachen, Übersetzung, mehrsprachig',
		ru: 'язык, языки, перевод, многоязычный',
	},
	'/showcases/pwa': { en: 'offline, install app, mobile app, push', de: 'offline, App installieren', ru: 'офлайн' },
	'/showcases/desk': { en: 'workspace, panels, editor', de: 'Arbeitsbereich', ru: 'рабочее пространство' },
	'/showcases/payment-walkthrough': {
		en: 'pay, checkout, Stripe, credit card, shop',
		de: 'Zahlung, bezahlen, Kasse, Kreditkarte',
		ru: 'оплата, платёж, карта',
	},
	'/showcases/db/storage/transfer': {
		en: 'file upload, download, files',
		de: 'Datei hochladen, herunterladen',
		ru: 'загрузка файла, скачать',
	},
	'/showcases/db/relational/types': { en: 'PostgreSQL, SQL, database', de: 'Datenbank', ru: 'база данных' },
	'/showcases/ai/chatbot': { en: 'chat, assistant, Velo, ask', de: 'Assistent, fragen', ru: 'ассистент, чат' },
	'/showcases/jobs': { en: 'cron, scheduled tasks, background', de: 'geplante Aufgaben', ru: 'задачи по расписанию' },
	'/showcases/notifications/send': { en: 'email, push message', de: 'E-Mail', ru: 'письмо' },
	'/showcases/privacy': { en: 'GDPR, data protection', de: 'DSGVO, Datenschutz', ru: 'защита данных' },
};

/** The records with the everyday words of their address added to their search terms. */
export function withEverydayWords(records: readonly SearchRecord[], locale: Locale): SearchRecord[] {
	return records.map((record) => {
		const words = record.anchor === null ? EVERYDAY_WORDS[record.path] : undefined;
		if (!words) return record;
		const own = locale === 'en' ? undefined : words[locale];
		return { ...record, keywords: [...(record.keywords ?? []), words.en, ...(own ? [own] : [])] };
	});
}
