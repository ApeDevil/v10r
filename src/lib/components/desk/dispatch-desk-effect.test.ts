import { describe, expect, it, vi } from 'vitest';
import type { DeskEffect } from '#lib/types/ai-tools.ts';
import { makeMockActions } from './desk-context.fixtures';
import { dispatchDeskEffect, type EffectActions } from './dispatch-desk-effect';
import { collectLeaves } from './dock.operations';
import { createDockState } from './dock.state.svelte';
import { findFilePanel } from './file-panel';
import { focusPanel } from './panel-actions';

describe('dispatchDeskEffect', () => {
	it('desk:open_panel adds panel when no open panel shows the file', () => {
		const actions = makeMockActions(vi, false);
		const effect: DeskEffect = {
			type: 'desk:open_panel',
			panelType: 'spreadsheet',
			fileId: 'f1',
			label: 'Budget',
		};
		expect(dispatchDeskEffect(effect, actions)).toBe(true);

		expect(actions.findFilePanel).toHaveBeenCalledWith('spreadsheet', 'f1');
		expect(actions.focusPanel).not.toHaveBeenCalled();
		expect(actions.addPanel).toHaveBeenCalledWith({
			id: 'spreadsheet-f1',
			type: 'spreadsheet',
			label: 'Budget',
			closable: true,
			meta: { fileId: 'f1' },
		});
	});

	it('desk:open_panel focuses the open instance instead of adding — whatever id the Explorer minted', () => {
		const actions = makeMockActions(vi, true);
		(actions.findFilePanel as ReturnType<typeof vi.fn>).mockReturnValue('spreadsheet-f1-1725000000000');
		const effect: DeskEffect = {
			type: 'desk:open_panel',
			panelType: 'spreadsheet',
			fileId: 'f1',
			label: 'Budget',
		};
		expect(dispatchDeskEffect(effect, actions)).toBe(true);

		expect(actions.focusPanel).toHaveBeenCalledWith('spreadsheet-f1-1725000000000');
		expect(actions.addPanel).not.toHaveBeenCalled();
	});

	it('desk:refresh_file publishes to bus', () => {
		const actions = makeMockActions(vi);
		dispatchDeskEffect({ type: 'desk:refresh_file', fileId: 'f1' }, actions);

		expect(actions.publish).toHaveBeenCalledWith('ai:refresh_file', { fileId: 'f1' });
	});

	it('desk:refresh_explorer publishes to bus', () => {
		const actions = makeMockActions(vi);
		dispatchDeskEffect({ type: 'desk:refresh_explorer' }, actions);

		expect(actions.publish).toHaveBeenCalledWith('ai:refresh_explorer', expect.anything());
	});

	it('desk:tab_indicator updates the open panel with ai-modified', () => {
		const actions = makeMockActions(vi, true);
		dispatchDeskEffect(
			{ type: 'desk:tab_indicator', fileId: 'f1', panelType: 'spreadsheet', variant: 'modified' },
			actions,
		);

		expect(actions.updatePanel).toHaveBeenCalledWith('spreadsheet-f1', { indicator: 'ai-modified' });
	});

	it('desk:tab_indicator clears indicator for non-modified variant', () => {
		const actions = makeMockActions(vi, true);
		dispatchDeskEffect({ type: 'desk:tab_indicator', fileId: 'f1', panelType: 'editor', variant: 'created' }, actions);

		expect(actions.updatePanel).toHaveBeenCalledWith('editor-f1', { indicator: undefined });
	});

	it('desk:tab_indicator with no open panel marks nothing and is still applied', () => {
		const actions = makeMockActions(vi, false);
		expect(
			dispatchDeskEffect(
				{ type: 'desk:tab_indicator', fileId: 'f1', panelType: 'editor', variant: 'modified' },
				actions,
			),
		).toBe(true);
		expect(actions.updatePanel).not.toHaveBeenCalled();
	});

	it('unknown effect type reports not-applied', () => {
		const actions = makeMockActions(vi);
		const effect = { type: 'desk:unknown_future_effect' } as unknown as DeskEffect;
		expect(dispatchDeskEffect(effect, actions)).toBe(false);

		expect(actions.addPanel).not.toHaveBeenCalled();
		expect(actions.publish).not.toHaveBeenCalled();
		expect(actions.updatePanel).not.toHaveBeenCalled();
	});

	it('null/undefined effect does not throw and reports not-applied', () => {
		const actions = makeMockActions(vi);
		expect(dispatchDeskEffect(null as unknown as DeskEffect, actions)).toBe(false);
		expect(dispatchDeskEffect(undefined as unknown as DeskEffect, actions)).toBe(false);
	});
});

describe('against a real dock', () => {
	function deskWith(tabs: string[]) {
		const dock = createDockState(
			{ type: 'leaf', id: 'l1', tabs, activeTab: tabs[0] ?? '' },
			Object.fromEntries(tabs.map((id) => [id, { id, type: 'spreadsheet', label: id }])),
		);
		const actions: EffectActions = {
			focusPanel: (panelId) => focusPanel(dock, panelId),
			addPanel: dock.addPanel,
			updatePanel: dock.updatePanel,
			publish: vi.fn(),
			findFilePanel: (type, fileId) => findFilePanel(dock.root, dock.panels, type, fileId),
		};
		return { dock, actions };
	}
	const open: DeskEffect = {
		type: 'desk:open_panel',
		panelType: 'spreadsheet',
		fileId: 'fil_target',
		label: 'Budget',
	};
	const openTabs = (dock: ReturnType<typeof createDockState>) => collectLeaves(dock.root).flatMap((leaf) => leaf.tabs);

	it('the file the reader asked for ends up in front, once', () => {
		const { dock, actions } = deskWith(['spreadsheet-fil_other', 'spreadsheet-fil_target-1725000000000']);
		expect(dispatchDeskEffect(open, actions)).toBe(true);
		expect(dispatchDeskEffect(open, actions)).toBe(true);
		expect(openTabs(dock)).toHaveLength(2);
		expect(dock.focusedPanelId).toBe('spreadsheet-fil_target-1725000000000');
	});

	it('reopens a panel closed before the effect arrived, and marks nothing on a closed one', () => {
		const { dock, actions } = deskWith(['spreadsheet-fil_other', 'spreadsheet-fil_target']);
		dock.closePanel('spreadsheet-fil_target');
		dispatchDeskEffect(
			{ type: 'desk:tab_indicator', fileId: 'fil_target', panelType: 'spreadsheet', variant: 'modified' },
			actions,
		);
		expect(openTabs(dock)).toEqual(['spreadsheet-fil_other']);
		expect(dock.panels['spreadsheet-fil_target']?.indicator).toBeUndefined();
		dispatchDeskEffect(open, actions);
		expect(dock.focusedPanelId).toBe('spreadsheet-fil_target');
	});
});
