import { formatShortcut, type ShortcutSpec } from '$lib/shortcuts';

// One source of truth for the timeline keyboard. The Timeline bindings and the
// "Keyboard shortcuts" dialog both read from here, so a key can never be
// documented differently from the way it works.
export type KeymapGroup = 'Playback' | 'Edit' | 'Timeline';

export type KeymapEntry = {
	id: string;
	label: string;
	group: KeymapGroup;
	spec: ShortcutSpec;
};

export const KEYMAP: KeymapEntry[] = [
	// ---- playback ----
	{ id: 'play', label: 'Play or pause', group: 'Playback', spec: { key: ' ' } },
	{ id: 'step-back', label: 'One frame back', group: 'Playback', spec: { key: 'ArrowLeft' } },
	{
		id: 'step-forward',
		label: 'One frame forward',
		group: 'Playback',
		spec: { key: 'ArrowRight' }
	},
	{
		id: 'ten-back',
		label: 'Ten frames back',
		group: 'Playback',
		spec: { key: 'ArrowLeft', shift: true }
	},
	{
		id: 'ten-forward',
		label: 'Ten frames forward',
		group: 'Playback',
		spec: { key: 'ArrowRight', shift: true }
	},
	{ id: 'start', label: 'Timeline start', group: 'Playback', spec: { key: 'Home' } },
	{ id: 'end', label: 'Timeline end', group: 'Playback', spec: { key: 'End' } },

	// ---- edit ----
	{ id: 'split', label: 'Split at playhead', group: 'Edit', spec: { key: 's' } },
	{ id: 'delete', label: 'Delete clip (leaves a gap)', group: 'Edit', spec: { key: 'Delete' } },
	{ id: 'ripple-delete', label: 'Ripple delete (closes the gap)', group: 'Edit', spec: { key: 'r' } },
	{ id: 'in', label: 'Set in point', group: 'Edit', spec: { key: 'i' } },
	{ id: 'out', label: 'Set out point', group: 'Edit', spec: { key: 'o' } },
	{ id: 'undo', label: 'Undo', group: 'Edit', spec: { key: 'z', ctrlOrMeta: true } },
	{ id: 'redo', label: 'Redo', group: 'Edit', spec: { key: 'z', ctrlOrMeta: true, shift: true } },
	{ id: 'trim-start', label: 'Trim clip start', group: 'Edit', spec: { key: 'q' } },
	{ id: 'trim-end', label: 'Trim clip end', group: 'Edit', spec: { key: 'w' } },
	{ id: 'marker', label: 'Add marker at playhead', group: 'Edit', spec: { key: 'm' } },
	{ id: 'keyframe', label: 'Add keyframe at playhead', group: 'Edit', spec: { key: 'k' } },
	{ id: 'freeze', label: 'Freeze frame at playhead', group: 'Edit', spec: { key: 'f' } },
	{ id: 'reverse', label: 'Reverse clip', group: 'Edit', spec: { key: 'r', shift: true } },
	{ id: 'detach-audio', label: 'Detach audio', group: 'Edit', spec: { key: 'd', shift: true } },
	{ id: 'select-all', label: 'Select all clips', group: 'Edit', spec: { key: 'a', ctrlOrMeta: true } },
	{ id: 'copy', label: 'Copy', group: 'Edit', spec: { key: 'c', ctrlOrMeta: true } },
	{ id: 'cut', label: 'Cut', group: 'Edit', spec: { key: 'x', ctrlOrMeta: true } },
	{ id: 'paste', label: 'Paste', group: 'Edit', spec: { key: 'v', ctrlOrMeta: true } },
	{ id: 'duplicate', label: 'Duplicate', group: 'Edit', spec: { key: 'd', ctrlOrMeta: true } },
	{ id: 'group', label: 'Group clips', group: 'Edit', spec: { key: 'g', ctrlOrMeta: true } },
	{ id: 'ungroup', label: 'Ungroup clips', group: 'Edit', spec: { key: 'g', ctrlOrMeta: true, shift: true } },

	// ---- timeline ----
	{ id: 'zoom-in', label: 'Zoom in', group: 'Timeline', spec: { key: '=', keys: ['=', '+'], ctrlOrMeta: true } },
	{ id: 'zoom-out', label: 'Zoom out', group: 'Timeline', spec: { key: '-', ctrlOrMeta: true } },
	{ id: 'shortcuts', label: 'Keyboard shortcuts', group: 'Timeline', spec: { key: '/', ctrlOrMeta: true } }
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

export function keymapGroups(): { group: KeymapGroup; entries: KeymapEntry[] }[] {
	const groups: KeymapGroup[] = ['Playback', 'Edit', 'Timeline'];
	return groups.map((group) => ({ group, entries: KEYMAP.filter((e) => e.group === group) }));
}
