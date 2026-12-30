import { readCsvGrid } from '#lib/desk/csv-grid.ts';
import type { GridDocument } from '#lib/desk/grid-document.ts';
import { type NamedSheet, readSheets, SHEET_FILE_FORMAT, SHEET_FILE_KIND } from '#lib/desk/sheet-file.ts';
import {
	ATTRIBUTE_RECORD_FORMAT,
	type AttributeRecord,
	coreAttributeKinds,
	createAttributeEngine,
	parseAttributeRecord,
	serializeAttributeRecord,
} from '#lib/dynamic-attributes/index.ts';
import { parseExactJson } from '#lib/utils/exact-json.ts';
import { endingOf } from './project-tree.ts';

export type TextReason = 'too-large' | 'broken' | 'no-fit' | 'newer-format';

/** `sheets` for a file that can hold several, the first of them being `grid`. */
export type GridReading = { as: 'grid'; grid: GridDocument; sheets?: readonly NamedSheet[] };
export type RecordReading = { as: 'record'; record: AttributeRecord };

/** A document as the editor that fits it sees it, or why it is edited as text. */
export type StructuredReading = GridReading | RecordReading | { as: 'text'; reason: TextReason };

const engine = createAttributeEngine(coreAttributeKinds);
export const recordEngine = engine;

const asText = (reason: TextReason): StructuredReading => ({ as: 'text', reason });

function readCsvDocument(content: string): StructuredReading {
	const grid = readCsvGrid(content);
	return typeof grid === 'string' ? asText(grid) : { as: 'grid', grid };
}

const isObject = (value: unknown): value is Record<string, unknown> =>
	value !== null && typeof value === 'object' && !Array.isArray(value);

function readJsonDocument(content: string): StructuredReading {
	const parsed = parseExactJson(content);
	if (!parsed) return asText('broken');
	const { value, exact } = parsed;
	if (!isObject(value)) return asText('no-fit');
	const isSheet = value.kind === SHEET_FILE_KIND;
	const isRecord = !isSheet && typeof value.format === 'number' && Array.isArray(value.attributes);
	if (!isSheet && !isRecord) return asText('no-fit');
	const newest = isSheet ? SHEET_FILE_FORMAT : ATTRIBUTE_RECORD_FORMAT;
	if (typeof value.format === 'number' && value.format > newest) return asText('newer-format');
	if (!exact) return asText('no-fit');
	if (isSheet) {
		const sheets = readSheets(value);
		return sheets ? { as: 'grid', grid: sheets[0].grid, sheets } : asText('no-fit');
	}
	const read = parseAttributeRecord(value, { kinds: engine.kinds, limits: engine.limits });
	return read.ok ? { as: 'record', record: read.record } : asText('no-fit');
}

/** The ending says how a document is read, its content which editor fits. */
export const readStructured = (name: string, content: string) =>
	endingOf(name) === '.csv' ? readCsvDocument(content) : readJsonDocument(content);

/** The record's own canonical form with line breaks, so that a change shows as a few lines in other programs. */
export const recordText = (record: AttributeRecord) =>
	`${JSON.stringify(JSON.parse(serializeAttributeRecord(record)), null, '\t')}\n`;
