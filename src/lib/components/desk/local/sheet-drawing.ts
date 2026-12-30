import { type Component, getContext, setContext } from 'svelte';
import type { SheetChart } from '#lib/desk/sheet-chart.ts';
import type { SpreadsheetState } from '../panels/spreadsheet/spreadsheet.state.svelte.ts';

type SheetDrawingComponent = Component<{ sheet: SpreadsheetState; chart: SheetChart }>;
export type LoadSheetDrawing = () => Promise<{ default: SheetDrawingComponent }>;

const SHEET_DRAWING_CTX = Symbol('sheet-drawing');

/** The chart library is a feature beside the Desk, so the page that has both brings the drawing. */
export const provideSheetDrawing = (load: LoadSheetDrawing) => setContext(SHEET_DRAWING_CTX, load);

export const providedSheetDrawing = () => getContext<LoadSheetDrawing | undefined>(SHEET_DRAWING_CTX);
