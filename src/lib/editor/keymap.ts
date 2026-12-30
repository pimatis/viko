import type { ShortcutSpec } from '$lib/shortcuts';
import type { MessageKey } from '$lib/i18n/en';

// One source of truth for the timeline keyboard. The Timeline bindings, the
// shortcut dialog and the guide all read from here, so a key can never be
// documented differently from the way it works.
export type KeymapGroup = 'File' | 'Edit' | 'Tools' | 'Playback' | 'Timeline' | 'View';

export type KeymapEntry = {
	id: string;
	label: MessageKey;
	group: KeymapGroup;
	spec: ShortcutSpec;
};

export type ShortcutProfileId = 'viko' | 'premiere' | 'resolve' | 'final-cut';

export type ShortcutProfile = {
	id: ShortcutProfileId;
	label: MessageKey;
};

export const KEYMAP: KeymapEntry[] = [
	// ---- file ----
	{ id: 'new-project', label: 'newProject', group: 'File', spec: { key: 'n', ctrlOrMeta: true } },
	{ id: 'open-project', label: 'openProject', group: 'File', spec: { key: 'o', ctrlOrMeta: true } },
	{ id: 'save', label: 'save', group: 'File', spec: { key: 's', ctrlOrMeta: true } },
	{
		id: 'save-as',
		label: 'saveAs',
		group: 'File',
		spec: { key: 's', ctrlOrMeta: true, shift: true }
	},
	{ id: 'export', label: 'exportVideo2', group: 'File', spec: { key: 'e', ctrlOrMeta: true } },

	// ---- edit ----
	{ id: 'undo', label: 'undo', group: 'Edit', spec: { key: 'z', ctrlOrMeta: true } },
	{ id: 'redo', label: 'redo', group: 'Edit', spec: { key: 'z', ctrlOrMeta: true, shift: true } },
	{
		id: 'select-all',
		label: 'selectAllClips',
		group: 'Edit',
		spec: { key: 'a', ctrlOrMeta: true }
	},
	{ id: 'split', label: 'splitAtPlayhead', group: 'Edit', spec: { key: 's' } },
	{
		id: 'split-all-at-playhead',
		label: 'splitAllAtPlayhead',
		group: 'Edit',
		spec: { key: 's', shift: true }
	},
	{
		id: 'split-at-markers',
		label: 'splitAtMarkers',
		group: 'Edit',
		spec: { key: 'm', shift: true }
	},
	{ id: 'delete', label: 'deleteClipLeavesAGap', group: 'Edit', spec: { key: 'Delete' } },
	{
		id: 'ripple-delete',
		label: 'rippleDeleteClosesTheGap',
		group: 'Edit',
		spec: { key: 'r' }
	},
	{ id: 'trim-start', label: 'trimClipStart2', group: 'Edit', spec: { key: 'q', shift: true } },
	{ id: 'trim-end', label: 'trimClipEnd2', group: 'Edit', spec: { key: 'w', shift: true } },
	{
		id: 'ripple-trim-previous',
		label: 'rippleTrimPrevious',
		group: 'Edit',
		spec: { key: 'q' }
	},
	{ id: 'ripple-trim-next', label: 'rippleTrimNext', group: 'Edit', spec: { key: 'w' } },
	{
		id: 'trim-start-inward-frame',
		label: 'trimStartInwardFrame',
		group: 'Edit',
		spec: { key: 'i', alt: true }
	},
	{
		id: 'trim-start-inward-second',
		label: 'trimStartInwardSecond',
		group: 'Edit',
		spec: { key: 'i', alt: true, shift: true }
	},
	{
		id: 'trim-start-outward-frame',
		label: 'trimStartOutwardFrame',
		group: 'Edit',
		spec: { key: 'o', alt: true }
	},
	{
		id: 'trim-start-outward-second',
		label: 'trimStartOutwardSecond',
		group: 'Edit',
		spec: { key: 'o', alt: true, shift: true }
	},
	{
		id: 'trim-end-inward-frame',
		label: 'trimEndInwardFrame',
		group: 'Edit',
		spec: { key: 'i', ctrlOrMeta: true, alt: true }
	},
	{
		id: 'trim-end-inward-second',
		label: 'trimEndInwardSecond',
		group: 'Edit',
		spec: { key: 'i', ctrlOrMeta: true, alt: true, shift: true }
	},
	{
		id: 'trim-end-outward-frame',
		label: 'trimEndOutwardFrame',
		group: 'Edit',
		spec: { key: 'o', ctrlOrMeta: true, alt: true }
	},
	{
		id: 'trim-end-outward-second',
		label: 'trimEndOutwardSecond',
		group: 'Edit',
		spec: { key: 'o', ctrlOrMeta: true, alt: true, shift: true }
	},
	{
		id: 'nudge-left-frame',
		label: 'nudgeLeftOneFrame',
		group: 'Edit',
		spec: { key: 'ArrowLeft', alt: true }
	},
	{
		id: 'nudge-right-frame',
		label: 'nudgeRightOneFrame',
		group: 'Edit',
		spec: { key: 'ArrowRight', alt: true }
	},
	{
		id: 'nudge-left-second',
		label: 'nudgeLeftOneSecond',
		group: 'Edit',
		spec: { key: 'ArrowLeft', alt: true, shift: true }
	},
	{
		id: 'nudge-right-second',
		label: 'nudgeRightOneSecond',
		group: 'Edit',
		spec: { key: 'ArrowRight', alt: true, shift: true }
	},
	{
		id: 'move-clip-up-track',
		label: 'moveClipUpOneTrack',
		group: 'Edit',
		spec: { key: 'ArrowUp', alt: true }
	},
	{
		id: 'move-clip-down-track',
		label: 'moveClipDownOneTrack',
		group: 'Edit',
		spec: { key: 'ArrowDown', alt: true }
	},
	{ id: 'in', label: 'setInPoint', group: 'Edit', spec: { key: 'i' } },
	{ id: 'out', label: 'setOutPoint', group: 'Edit', spec: { key: 'o' } },
	{
		id: 'clear-in-out',
		label: 'clearInOutPoints2',
		group: 'Edit',
		spec: { key: 'i', ctrlOrMeta: true, shift: true }
	},
	{
		id: 'insert',
		label: 'insertAtPlayheadAction',
		group: 'Edit',
		spec: { key: ',' }
	},
	{
		id: 'overwrite',
		label: 'overwriteAtPlayheadAction',
		group: 'Edit',
		spec: { key: '.' }
	},
	{ id: 'marker', label: 'addMarkerAtPlayhead', group: 'Edit', spec: { key: 'm' } },
	{ id: 'keyframe', label: 'addKeyframeAtPlayhead', group: 'Edit', spec: { key: 'k' } },
	{
		id: 'freeze',
		label: 'freezeFrameAtPlayhead',
		group: 'Edit',
		spec: { key: 'f' }
	},
	{ id: 'reverse', label: 'reverseClip', group: 'Edit', spec: { key: 'r', shift: true } },
	{ id: 'detach-audio', label: 'detachAudio', group: 'Edit', spec: { key: 'd', shift: true } },
	{ id: 'copy', label: 'copy', group: 'Edit', spec: { key: 'c', ctrlOrMeta: true } },
	{ id: 'cut', label: 'cut', group: 'Edit', spec: { key: 'x', ctrlOrMeta: true } },
	{ id: 'paste', label: 'paste', group: 'Edit', spec: { key: 'v', ctrlOrMeta: true } },
	{ id: 'duplicate', label: 'duplicate', group: 'Edit', spec: { key: 'd', ctrlOrMeta: true } },
	{ id: 'group', label: 'groupClips', group: 'Edit', spec: { key: 'g', ctrlOrMeta: true } },
	{
		id: 'ungroup',
		label: 'ungroupClips',
		group: 'Edit',
		spec: { key: 'g', ctrlOrMeta: true, shift: true }
	},

	// ---- tools ----
	{ id: 'tool-select', label: 'selectionTool', group: 'Tools', spec: { key: 'v' } },
	{ id: 'tool-razor', label: 'razorTool', group: 'Tools', spec: { key: 'b' } },
	{ id: 'tool-hand', label: 'handTool', group: 'Tools', spec: { key: 'h' } },
	{ id: 'tool-text', label: 'textTool', group: 'Tools', spec: { key: 't' } },
	{ id: 'tool-slip', label: 'slipTool', group: 'Tools', spec: { key: 'y' } },
	{ id: 'tool-rolling', label: 'rollingEditTool', group: 'Tools', spec: { key: 'n' } },
	{ id: 'tool-slide', label: 'slideTool', group: 'Tools', spec: { key: 'u' } },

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
	{ id: 'previous-cut', label: 'goToPreviousCut', group: 'Playback', spec: { key: 'ArrowUp' } },
	{ id: 'next-cut', label: 'goToNextCut', group: 'Playback', spec: { key: 'ArrowDown' } },
	{ id: 'shuttle-back', label: 'shuttleBack', group: 'Playback', spec: { key: 'j' } },
	{ id: 'shuttle-forward', label: 'shuttleForward', group: 'Playback', spec: { key: 'l' } },

	// ---- timeline ----
	{
		id: 'zoom-in',
		label: 'zoomIn2',
		group: 'Timeline',
		spec: { key: '=', keys: ['=', '+'], ctrlOrMeta: true }
	},
	{
		id: 'zoom-out',
		label: 'zoomOut2',
		group: 'Timeline',
		spec: { key: '-', ctrlOrMeta: true }
	},
	{
		id: 'fit-timeline',
		label: 'fitTimelineToWindow',
		group: 'Timeline',
		spec: { key: 'z', shift: true }
	},
	{
		id: 'shortcuts',
		label: 'keyboardShortcuts2',
		group: 'Timeline',
		spec: { key: '/', ctrlOrMeta: true }
	},

	// ---- view ----
	{
		id: 'toggle-sidebar',
		label: 'toggleSidebar2',
		group: 'View',
		spec: { key: 'b', ctrlOrMeta: true }
	},
	{
		id: 'fit-preview',
		label: 'fitToScreen',
		group: 'View',
		spec: { key: '0', ctrlOrMeta: true }
	},
	{
		id: 'find-clip',
		label: 'findClip',
		group: 'View',
		spec: { key: 'f', ctrlOrMeta: true, shift: true }
	},
	{
		id: 'command-palette',
		label: 'commandPalette',
		group: 'View',
		spec: { key: 'k', ctrlOrMeta: true }
	}
];

export const KEYMAP_GROUPS: KeymapGroup[] = ['File', 'Edit', 'Tools', 'Playback', 'Timeline', 'View'];

export const SHORTCUT_PROFILES: ShortcutProfile[] = [
	{ id: 'viko', label: 'shortcutProfileViko' },
	{ id: 'premiere', label: 'shortcutProfilePremiere' },
	{ id: 'resolve', label: 'shortcutProfileResolve' },
	{ id: 'final-cut', label: 'shortcutProfileFinalCut' }
];

export const DEFAULT_SHORTCUT_PROFILE: ShortcutProfileId = 'viko';

// Each profile only overrides the keys that differ from the Viko defaults.
const PROFILE_OVERRIDES: Record<ShortcutProfileId, Record<string, ShortcutSpec>> = {
	viko: {},
	premiere: {
		split: { key: 'k', ctrlOrMeta: true },
		'command-palette': { key: 'k', ctrlOrMeta: true, shift: true },
		'ripple-delete': { key: 'Delete', shift: true },
		'tool-razor': { key: 'c' },
		'zoom-in': { key: '=', keys: ['=', '+'] },
		'zoom-out': { key: '-' }
	},
	resolve: {
		split: { key: 'b', ctrlOrMeta: true },
		'ripple-delete': { key: 'Delete', shift: true },
		'toggle-sidebar': { key: 'b', ctrlOrMeta: true, alt: true },
		'tool-select': { key: 'a' },
		'tool-razor': { key: 'b' }
	},
	'final-cut': {
		split: { key: 'b', ctrlOrMeta: true },
		'ripple-delete': { key: 'Delete', alt: true },
		'toggle-sidebar': { key: 'b', ctrlOrMeta: true, alt: true },
		'tool-select': { key: 'a' },
		'tool-razor': { key: 'b' },
		'trim-start': { key: '[', alt: true },
		'trim-end': { key: ']', alt: true }
	}
};

const BY_ID = new Map(KEYMAP.map((entry) => [entry.id, entry]));

export function keymapEntry(id: string): KeymapEntry | undefined {
	return BY_ID.get(id);
}

export function profileShortcutSpec(profileId: ShortcutProfileId, id: string): ShortcutSpec {
	const entry = BY_ID.get(id);
	if (!entry) throw new Error(`Unknown keymap entry: ${id}`);
	return PROFILE_OVERRIDES[profileId]?.[id] ?? entry.spec;
}

export function isShortcutProfileId(value: unknown): value is ShortcutProfileId {
	return value === 'viko' || value === 'premiere' || value === 'resolve' || value === 'final-cut';
}

export function sanitizeShortcutSpec(value: unknown): ShortcutSpec | null {
	if (typeof value !== 'object' || value === null) return null;
	const raw = value as Record<string, unknown>;
	if (typeof raw.key !== 'string' || raw.key.length === 0) return null;
	const spec: ShortcutSpec = { key: raw.key };
	if (Array.isArray(raw.keys)) {
		const keys = raw.keys.filter(
			(key): key is string => typeof key === 'string' && key.length > 0
		);
		if (keys.length > 0) spec.keys = keys;
	}
	if (raw.ctrl === true) spec.ctrl = true;
	if (raw.meta === true) spec.meta = true;
	if (raw.ctrlOrMeta === true) spec.ctrlOrMeta = true;
	if (raw.shift === true) spec.shift = true;
	if (raw.alt === true) spec.alt = true;
	return spec;
}
