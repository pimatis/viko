import { formatShortcut, type ShortcutSpec } from '$lib/shortcuts';
import { t } from '$lib/i18n/index.svelte';
import type { MessageKey } from '$lib/i18n/en';

// One source of truth for the timeline keyboard. The Timeline bindings and the
// "Keyboard shortcuts" dialog both read from here, so a key can never be
// documented differently from the way it works.
export type KeymapGroup = 'Playback' | 'Edit' | 'Timeline';

export type KeymapEntry = {
	id: string;
	/** English text; read `labelOf()` for the translated label */
	label: string;
	group: KeymapGroup;
	spec: ShortcutSpec;
};

export const KEYMAP: KeymapEntry[] = [
	// ---- playback ----
	{ id: 'play', label: 'playOrPause', group: 'Playback', spec: { key: ' ' } },
	{ id: 'step-back', label: 'oneFrameBack', group: 'Playback', spec: { key: 'ArrowLeft' } },
	{
		id: 'step-forward',
		label: 'oneFrameForward',
		group: 'Playback',
		spec: { key: 'ArrowRight' }
	},
	{
		id: 'ten-back',
		label: 'tenFramesBack',
		group: 'Playback',
		spec: { key: 'ArrowLeft', shift: true }
	},
	{
		id: 'ten-forward',
		label: 'tenFramesForward',
		group: 'Playback',
		spec: { key: 'ArrowRight', shift: true }
	},
	{ id: 'start', label: 'timelineStart', group: 'Playback', spec: { key: 'Home' } },
	{ id: 'end', label: 'timelineEnd', group: 'Playback', spec: { key: 'End' } },

	// ---- edit ----
	{ id: 'split', label: 'splitAtPlayhead', group: 'Edit', spec: { key: 's' } },
	{ id: 'delete', label: 'deleteClipLeavesAGap', group: 'Edit', spec: { key: 'Delete' } },
	{ id: 'ripple-delete', label: 'rippleDeleteClosesTheGap', group: 'Edit', spec: { key: 'r' } },
	{ id: 'in', label: 'setInPoint', group: 'Edit', spec: { key: 'i' } },
	{ id: 'out', label: 'setOutPoint', group: 'Edit', spec: { key: 'o' } },
	{ id: 'undo', label: 'undo', group: 'Edit', spec: { key: 'z', ctrlOrMeta: true } },
	{ id: 'redo', label: 'redo', group: 'Edit', spec: { key: 'z', ctrlOrMeta: true, shift: true } },
	{ id: 'trim-start', label: 'trimClipStart2', group: 'Edit', spec: { key: 'q' } },
	{ id: 'trim-end', label: 'trimClipEnd2', group: 'Edit', spec: { key: 'w' } },
	{ id: 'marker', label: 'addMarkerAtPlayhead', group: 'Edit', spec: { key: 'm' } },
	{ id: 'keyframe', label: 'addKeyframeAtPlayhead', group: 'Edit', spec: { key: 'k' } },
	{ id: 'freeze', label: 'freezeFrameAtPlayhead', group: 'Edit', spec: { key: 'f' } },
	{ id: 'reverse', label: 'reverseClip', group: 'Edit', spec: { key: 'r', shift: true } },
	{ id: 'detach-audio', label: 'detachAudio', group: 'Edit', spec: { key: 'd', shift: true } },
	{ id: 'select-all', label: 'selectAllClips', group: 'Edit', spec: { key: 'a', ctrlOrMeta: true } },
	{ id: 'copy', label: 'copy', group: 'Edit', spec: { key: 'c', ctrlOrMeta: true } },
	{ id: 'cut', label: 'cut', group: 'Edit', spec: { key: 'x', ctrlOrMeta: true } },
	{ id: 'paste', label: 'paste', group: 'Edit', spec: { key: 'v', ctrlOrMeta: true } },
	{ id: 'duplicate', label: 'duplicate', group: 'Edit', spec: { key: 'd', ctrlOrMeta: true } },
	{ id: 'group', label: 'groupClips', group: 'Edit', spec: { key: 'g', ctrlOrMeta: true } },
	{ id: 'ungroup', label: 'ungroupClips', group: 'Edit', spec: { key: 'g', ctrlOrMeta: true, shift: true } },

	// ---- timeline ----
	{ id: 'zoom-in', label: 'zoomIn2', group: 'Timeline', spec: { key: '=', keys: ['=', '+'], ctrlOrMeta: true } },
	{ id: 'zoom-out', label: 'zoomOut2', group: 'Timeline', spec: { key: '-', ctrlOrMeta: true } },
	{ id: 'shortcuts', label: 'keyboardShortcuts2', group: 'Timeline', spec: { key: '/', ctrlOrMeta: true } }
];

const BY_ID = new Map(KEYMAP.map((entry) => [entry.id, entry]));

export function key(entryId: string): ShortcutSpec {
	const entry = BY_ID.get(entryId);
	if (!entry) throw new Error(`Unknown keymap entry: ${entryId}`);
	return entry.spec;
}

// the label is rendered from the same spec the handler matches, so the dialog
// can never list a key that does not work
export function labelFor(entry: KeymapEntry): string {
	return formatShortcut(entry.spec);
}

/** Translated name of the action. The stored value is the message key. */
export function labelOf(entry: KeymapEntry): string {
	return t(entry.label as MessageKey);
}

const GROUP_LABELS: Record<KeymapGroup, MessageKey> = {
	Playback: 'playback',
	Edit: 'edit',
	Timeline: 'timeline'
};

export function groupLabel(group: KeymapGroup): string {
	return t(GROUP_LABELS[group]);
}

export function keymapGroups(): { group: KeymapGroup; entries: KeymapEntry[] }[] {
	const groups: KeymapGroup[] = ['Playback', 'Edit', 'Timeline'];
	return groups.map((group) => ({ group, entries: KEYMAP.filter((e) => e.group === group) }));
}
