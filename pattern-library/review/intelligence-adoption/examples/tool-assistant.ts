import { object, runTurn } from './chat-model.js';

export interface Item {
	sku: string;
	name: string;
	quantity: number;
	notes?: string;
}
export interface Stock {
	list(): Promise<Item[]>;
	get(sku: string): Promise<Item | null>;
	add(item: Item): Promise<void>;
	setQuantity(sku: string, quantity: number): Promise<void>;
	remove(sku: string): Promise<void>;
}
type Surface = 'shop' | 'warehouse';
type Risk = 'read' | 'create' | 'write' | 'destructive';
type Input = Record<string, unknown>;
type Approve = (request: { tool: string; input: Input }) => Promise<boolean>;

const TOOL_TIME_MS = 2000;
const RESULT_CHARACTERS = 4000;
const REQUESTS: Record<Surface, number> = { shop: 3, warehouse: 5 };

const FIELDS = {
	sku: { schema: { type: 'string' }, accepts: (value: unknown) => typeof value === 'string' && value !== '' },
	name: { schema: { type: 'string' }, accepts: (value: unknown) => typeof value === 'string' && value !== '' },
	quantity: {
		schema: { type: 'integer', minimum: 0 },
		accepts: (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0,
	},
};
interface Tool {
	name: string;
	description: string;
	risk: Risk;
	surfaces: Surface[];
	fields: (keyof typeof FIELDS)[];
	run(stock: Stock, input: Item): Promise<unknown>;
}

const MANIFEST: Tool[] = [
	{
		name: 'list_items',
		description: 'All items',
		risk: 'read',
		surfaces: ['shop', 'warehouse'],
		fields: [],
		run: (stock) => stock.list(),
	},
	{
		name: 'get_item',
		description: 'One item',
		risk: 'read',
		surfaces: ['shop', 'warehouse'],
		fields: ['sku'],
		run: (stock, { sku }) => stock.get(sku),
	},
	{
		name: 'add_item',
		description: 'Add an item',
		risk: 'create',
		surfaces: ['warehouse'],
		fields: ['sku', 'name', 'quantity'],
		run: (stock, item) => stock.add(item),
	},
	{
		name: 'set_quantity',
		description: 'Change a quantity',
		risk: 'write',
		surfaces: ['warehouse'],
		fields: ['sku', 'quantity'],
		run: (stock, { sku, quantity }) => stock.setQuantity(sku, quantity),
	},
	{
		name: 'remove_item',
		description: 'Remove an item',
		risk: 'destructive',
		surfaces: ['warehouse'],
		fields: ['sku'],
		run: (stock, { sku }) => stock.remove(sku),
	},
];

export const tools = MANIFEST.map(({ name, risk, surfaces }) => ({ name, risk, surfaces }));
const requiresApproval = (risk: Risk) => risk === 'write' || risk === 'destructive';

function openStockAssistant({ baseUrl, stock, approve }: { baseUrl: string; stock: Stock; approve?: Approve }) {
	async function execute(surface: Surface, name: string, input: Input | null) {
		const tool = MANIFEST.find((entry) => entry.name === name && entry.surfaces.includes(surface));
		if (!tool) return { outcome: 'refused', told: 'There is no such tool here.' } as const;
		if (!input || !tool.fields.every((field) => FIELDS[field].accepts(input[field])))
			return { outcome: 'refused', told: 'The input does not fit the tool.' } as const;
		if (requiresApproval(tool.risk)) {
			const yes = await Promise.resolve(approve?.({ tool: name, input: { ...input } })).catch(() => false);
			if (yes !== true) return { outcome: 'refused', told: 'A person did not approve this.' } as const;
		}
		try {
			const result = await inTime(tool.run(stock, input as unknown as Item));
			return { outcome: 'done', told: shorten(JSON.stringify(result ?? 'done')) } as const;
		} catch {
			return { outcome: 'failed', told: 'The tool failed or took too long.' } as const;
		}
	}

	return {
		async ask({ surface, question }: { surface: Surface; question: string }) {
			const calls: { tool: string; input: unknown; outcome: 'done' | 'refused' | 'failed' }[] = [];
			const text = await runTurn({
				baseUrl,
				messages: [
					{ role: 'system', content: 'You help in a small warehouse. Answer briefly.' },
					{ role: 'user', content: question },
				],
				tools: MANIFEST.filter(({ surfaces }) => surfaces.includes(surface)).map(({ name, description, fields }) => ({
					name,
					description,
					parameters: object(Object.fromEntries(fields.map((field) => [field, FIELDS[field].schema]))),
				})),
				maxRequests: REQUESTS[surface],
				execute: async (name, input) => {
					const { outcome, told } = await execute(surface, name, input);
					calls.push({ tool: name, input, outcome });
					return told;
				},
			});
			return { text, calls };
		},
	};
}

function inTime<T>(work: Promise<T>): Promise<T> {
	let timer: NodeJS.Timeout | undefined;
	const late = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new Error('late')), TOOL_TIME_MS);
	});
	return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

function shorten(text: string): string {
	if (text.length <= RESULT_CHARACTERS) return text;
	const note = ` … [shortened, ${text.length} characters in all]`;
	return text.slice(0, RESULT_CHARACTERS - note.length) + note;
}

export { openStockAssistant as openAssistant };
