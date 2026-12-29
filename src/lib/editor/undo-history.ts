import type { MessageKey } from '$lib/i18n/en';

export type HistoryLabel = MessageKey;

export const DEFAULT_HISTORY_LABEL: HistoryLabel = 'historyEdit';

export type HistorySection = 'applied' | 'redoable';

export type AppliedHistoryStep<L> = {
	label: L;
	// 0 is the current state; n means clicking the row needs n undos.
	undos: number;
	current: boolean;
};

export type RedoableHistoryStep<L> = {
	label: L;
	// 1 is the next redo; n means clicking the row needs n redos.
	redos: number;
};

export type UndoHistoryView<L> = {
	// newest applied operation first
	applied: AppliedHistoryStep<L>[];
	// next redo first
	redoable: RedoableHistoryStep<L>[];
	// number of applied operations; 0 is the initial state
	activeIndex: number;
	totalSteps: number;
};

export type HistoryJump = {
	direction: 'undo' | 'redo';
	steps: number;
};

// undoLabels and redoLabels use the stack order kept by the timeline: both
// arrays are oldest first, with the top of the stack at the end.
export function describeUndoHistory<L>(
	undoLabels: readonly L[],
	redoLabels: readonly L[]
): UndoHistoryView<L> {
	const applied = [...undoLabels].reverse().map((label, index) => ({
		label,
		undos: index,
		current: index === 0
	}));
	const redoable = [...redoLabels].reverse().map((label, index) => ({
		label,
		redos: index + 1
	}));
	return {
		applied,
		redoable,
		activeIndex: undoLabels.length,
		totalSteps: undoLabels.length + redoLabels.length
	};
}

export function historyJump<L>(
	view: UndoHistoryView<L>,
	section: HistorySection,
	index: number
): HistoryJump | null {
	if (section === 'applied') {
		const step = view.applied[index];
		if (!step || step.undos === 0) return null;
		return { direction: 'undo', steps: step.undos };
	}
	const step = view.redoable[index];
	if (!step) return null;
	return { direction: 'redo', steps: step.redos };
}
