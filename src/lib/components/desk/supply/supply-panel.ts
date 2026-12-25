import type { Component } from 'svelte';
import type { SpreadsheetState } from '#lib/components/desk/panels/spreadsheet/spreadsheet.state.svelte.ts';
import type { SupplyUnitRef } from '#lib/desk/supply-log.ts';
import type { SupplyPanelType, SupplyToolName } from './supply-catalog.ts';
import type { SupplyModule, SupplyProducer } from './supply-producer.ts';
import type { SupplySessions } from './supply-sessions.state.svelte.ts';

/** What the host hands every panel it supplies: who it is, where it records, and where its edits live. */
export interface SupplyPanelProps {
	panelId: string;
	/** The demo document the panel shows; edits belong to it, not to the panel instance. */
	documentKey: string;
	unit: SupplyUnitRef;
	producer: SupplyProducer;
	sessions: SupplySessions;
	/** Bumped by the host each time a command from the static catalog targets this panel. */
	command: { id: string; seq: number } | null;
	parts: SupplyModules['parts'];
}

export interface SupplyPreviewProps {
	html: string;
	onready: () => void;
}

export interface SupplyToolProps {
	sheet: SpreadsheetState | undefined;
	onclose: () => void;
}

/** Everything one variant supplies after the shell: the same components, handed over eagerly or on first use. */
export interface SupplyModules {
	panels: Record<SupplyPanelType, SupplyModule<Component<SupplyPanelProps>>>;
	tools: Record<SupplyToolName, SupplyModule<Component<SupplyToolProps>>>;
	parts: { 'notes-preview': SupplyModule<Component<SupplyPreviewProps>> };
}
