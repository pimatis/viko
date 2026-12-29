/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import { describeUndoHistory, historyJump } from './undo-history';

describe('undo history view', () => {
	test('empty history has no steps and sits at the initial state', () => {
		const view = describeUndoHistory<string>([], []);
		expect(view).toEqual({ applied: [], redoable: [], activeIndex: 0, totalSteps: 0 });
		expect(historyJump(view, 'applied', 0)).toBeNull();
		expect(historyJump(view, 'redoable', 0)).toBeNull();
	});

	test('lists applied operations newest first with undo distances', () => {
		const view = describeUndoHistory(['move', 'trim', 'color'], []);
		expect(view.applied).toEqual([
			{ label: 'color', undos: 0, current: true },
			{ label: 'trim', undos: 1, current: false },
			{ label: 'move', undos: 2, current: false }
		]);
		expect(view.redoable).toEqual([]);
		expect(view.activeIndex).toBe(3);
		expect(view.totalSteps).toBe(3);
		expect(historyJump(view, 'applied', 1)).toEqual({ direction: 'undo', steps: 1 });
		expect(historyJump(view, 'applied', 2)).toEqual({ direction: 'undo', steps: 2 });
		// the current row needs no undo and out-of-range rows are ignored
		expect(historyJump(view, 'applied', 0)).toBeNull();
		expect(historyJump(view, 'applied', 3)).toBeNull();
	});

	test('lists redoable operations with the next redo first', () => {
		// undo stack [move, trim] after undoing color then trim
		const view = describeUndoHistory(['move'], ['color', 'trim']);
		expect(view.applied).toEqual([{ label: 'move', undos: 0, current: true }]);
		expect(view.redoable).toEqual([
			{ label: 'trim', redos: 1 },
			{ label: 'color', redos: 2 }
		]);
		expect(view.activeIndex).toBe(1);
		expect(view.totalSteps).toBe(3);
		expect(historyJump(view, 'redoable', 0)).toEqual({ direction: 'redo', steps: 1 });
		expect(historyJump(view, 'redoable', 1)).toEqual({ direction: 'redo', steps: 2 });
		expect(historyJump(view, 'redoable', 2)).toBeNull();
		// a jump from the applied section still targets the applied state
		expect(historyJump(view, 'applied', 0)).toBeNull();
	});

	test('undoing every operation leaves only redoable steps', () => {
		const view = describeUndoHistory([], ['split', 'nudge']);
		expect(view.applied).toEqual([]);
		expect(view.redoable).toEqual([
			{ label: 'nudge', redos: 1 },
			{ label: 'split', redos: 2 }
		]);
		expect(view.activeIndex).toBe(0);
		expect(view.totalSteps).toBe(2);
		expect(historyJump(view, 'redoable', 1)).toEqual({ direction: 'redo', steps: 2 });
	});

	test('a new operation after undo drops nothing from the current view', () => {
		// redo stack is cleared by pushUndoSnapshot before this view is built
		const view = describeUndoHistory(['move', 'style'], []);
		expect(view.applied.map((step) => step.label)).toEqual(['style', 'move']);
		expect(view.redoable).toEqual([]);
		expect(view.activeIndex).toBe(2);
	});
});
