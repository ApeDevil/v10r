import type { SpreadsheetState } from '#lib/components/desk/panels/spreadsheet/spreadsheet.state.svelte.ts';
import type { SpreadsheetCells } from '#lib/desk/spreadsheet-cells.ts';
import type { SupplyVariant } from '#lib/desk/supply-log.ts';

export const SUPPLY_STORAGE_PREFIX = 'afs-playground:';

export type SessionOrigin = 'memory' | 'local-storage' | 'fixture';

export interface DocumentSession {
	text: string;
	preview: boolean;
}

interface StoredSessions {
	sheets: Record<string, SpreadsheetCells>;
	documents: Record<string, { text: string }>;
}

/**
 * The edits of one variant's panels, kept outside the panel components so a closed panel's work
 * survives its component. Every key it writes or removes starts with its variant's prefix.
 */
export function createSupplySessions(variant: SupplyVariant) {
	const prefix = `${SUPPLY_STORAGE_PREFIX}${variant}:`;
	const sessionsKey = `${prefix}sessions`;
	const sheets = new Map<string, SpreadsheetCells>();
	const documents = new Map<string, DocumentSession>();
	const liveSheets = new Map<string, SpreadsheetState>();
	const edited = new Set<string>();

	function readStored(): StoredSessions {
		try {
			const raw = localStorage.getItem(sessionsKey);
			const parsed = raw ? (JSON.parse(raw) as Partial<StoredSessions>) : {};
			return { sheets: parsed.sheets ?? {}, documents: parsed.documents ?? {} };
		} catch {
			return { sheets: {}, documents: {} };
		}
	}

	function writeStored(): void {
		const stored: StoredSessions = {
			sheets: Object.fromEntries(sheets),
			documents: Object.fromEntries([...documents].map(([id, doc]) => [id, { text: doc.text }])),
		};
		try {
			localStorage.setItem(sessionsKey, JSON.stringify(stored));
		} catch {
			/* storage refused: edits stay in memory for this page */
		}
	}

	return {
		prefix,
		storageKey: sessionsKey,

		sheet(
			panelId: string,
			fixture: SpreadsheetCells,
		): { cells: SpreadsheetCells; origin: SessionOrigin; edited: boolean } {
			const held = sheets.get(panelId);
			if (held) return { cells: held, origin: 'memory', edited: edited.has(panelId) };
			const stored = readStored().sheets[panelId];
			const cells = stored ?? fixture;
			sheets.set(panelId, cells);
			if (stored) edited.add(panelId);
			return { cells, origin: stored ? 'local-storage' : 'fixture', edited: !!stored };
		},

		liveSheets,

		holds(panelId: string): boolean {
			return sheets.has(panelId) || documents.has(panelId);
		},

		saveSheet(panelId: string, cells: SpreadsheetCells): void {
			sheets.set(panelId, cells);
			edited.add(panelId);
			writeStored();
		},

		document(panelId: string, fixture: string): { doc: DocumentSession; origin: SessionOrigin; edited: boolean } {
			const held = documents.get(panelId);
			if (held) return { doc: held, origin: 'memory', edited: edited.has(panelId) };
			const stored = readStored().documents[panelId];
			const doc = $state<DocumentSession>({ text: stored?.text ?? fixture, preview: true });
			documents.set(panelId, doc);
			if (stored) edited.add(panelId);
			return { doc, origin: stored ? 'local-storage' : 'fixture', edited: !!stored };
		},

		saveDocument(panelId: string): void {
			edited.add(panelId);
			writeStored();
		},

		reset(): void {
			sheets.clear();
			liveSheets.clear();
			documents.clear();
			edited.clear();
			const own: string[] = [];
			for (let i = 0; i < localStorage.length; i++) {
				const key = localStorage.key(i);
				if (key?.startsWith(prefix)) own.push(key);
			}
			for (const key of own) localStorage.removeItem(key);
		},
	};
}

export type SupplySessions = ReturnType<typeof createSupplySessions>;
