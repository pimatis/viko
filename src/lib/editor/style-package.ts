import type { ClipEffect } from '$lib/effects';
import { cloneColorGrade, DEFAULT_COLOR_GRADE, type ColorGrade } from '$lib/grading';
import {
	cloneClipMask,
	clampKeyframeValue,
	DEFAULT_COLOR_ADJUST,
	DEFAULT_VISUAL_TRANSFORM,
	type ChromaKey,
	type Clip,
	type ClipMask,
	type ClipRegionMask,
	type ColorAdjust,
	type VisualTransform
} from './timeline';

export const CLIP_STYLE_GROUPS = [
	'effects',
	'grading',
	'transform',
	'chromaMask',
	'audio'
] as const;

export type ClipStyleGroup = (typeof CLIP_STYLE_GROUPS)[number];

export type ClipStyleGroupSelection = Record<ClipStyleGroup, boolean>;

export const DEFAULT_CLIP_STYLE_GROUPS: ClipStyleGroupSelection = {
	effects: true,
	grading: true,
	transform: true,
	chromaMask: true,
	audio: true
};

export type ClipStyleTransform = {
	x: number;
	y: number;
	scale: number;
	rotation: number;
	flipX: boolean;
	flipY: boolean;
};

export type ClipStylePackage = {
	effects: ClipEffect[];
	colorAdjust: ColorAdjust;
	colorGrade: ColorGrade;
	transform: ClipStyleTransform;
	opacity: number;
	chromaKey?: ChromaKey;
	mask?: ClipRegionMask;
	shapeMask?: ClipMask;
	volume: number;
	audioFadeIn: number;
	audioFadeOut: number;
};

function cloneChromaKey(chromaKey: ChromaKey): ChromaKey {
	return { ...chromaKey };
}

function cloneRegionMask(mask: ClipRegionMask): ClipRegionMask {
	return { ...mask };
}

// captures every style field into one plain package so the clipboard never
// points at the live clip or its nested arrays
export function createClipStylePackage(clip: Clip): ClipStylePackage {
	const transform = clip.visualTransform ?? DEFAULT_VISUAL_TRANSFORM;
	return {
		effects: (clip.effects ?? []).map((effect) => ({ ...effect })),
		colorAdjust: { ...DEFAULT_COLOR_ADJUST, ...clip.colorAdjust },
		colorGrade: cloneColorGrade(clip.colorGrade ?? DEFAULT_COLOR_GRADE),
		transform: {
			x: clampKeyframeValue('x', transform.x),
			y: clampKeyframeValue('y', transform.y),
			scale: clampKeyframeValue('scale', transform.scale),
			rotation: clampKeyframeValue('rotation', transform.rotation),
			flipX: transform.flipX === true,
			flipY: transform.flipY === true
		},
		opacity: Math.min(1, Math.max(0, Number.isFinite(clip.opacity) ? (clip.opacity ?? 1) : 1)),
		chromaKey: clip.chromaKey ? cloneChromaKey(clip.chromaKey) : undefined,
		mask: clip.mask ? cloneRegionMask(clip.mask) : undefined,
		shapeMask: transform.mask ? cloneClipMask(transform.mask) : undefined,
		volume: clampKeyframeValue('volume', clip.volume ?? 1),
		audioFadeIn: clampKeyframeValue('audioFadeIn', clip.audioFadeIn ?? 0),
		audioFadeOut: clampKeyframeValue('audioFadeOut', clip.audioFadeOut ?? 0)
	};
}

// merges the selected groups from a style package into a target clip. Groups
// that are disabled and unrelated clip fields stay exactly as they were.
export function applyClipStylePackage(
	clip: Clip,
	stylePackage: ClipStylePackage,
	groups: ClipStyleGroupSelection = DEFAULT_CLIP_STYLE_GROUPS
): Clip {
	if (!CLIP_STYLE_GROUPS.some((group) => groups[group])) return clip;
	let next: Clip = { ...clip };

	if (groups.effects) {
		next.effects =
			stylePackage.effects.length > 0
				? stylePackage.effects.map((effect) => ({ ...effect }))
				: undefined;
	}

	if (groups.grading) {
		next.colorAdjust = { ...stylePackage.colorAdjust };
		next.colorGrade = cloneColorGrade(stylePackage.colorGrade);
	}

	if (groups.transform) {
		const current = clip.visualTransform ?? DEFAULT_VISUAL_TRANSFORM;
		const visualTransform: VisualTransform = {
			...current,
			x: stylePackage.transform.x,
			y: stylePackage.transform.y,
			scale: stylePackage.transform.scale,
			rotation: stylePackage.transform.rotation,
			flipX: stylePackage.transform.flipX,
			flipY: stylePackage.transform.flipY
		};
		next.visualTransform = visualTransform;
		next.opacity = stylePackage.opacity;
	}

	if (groups.chromaMask) {
		next.chromaKey = stylePackage.chromaKey ? cloneChromaKey(stylePackage.chromaKey) : undefined;
		next.mask = stylePackage.mask ? cloneRegionMask(stylePackage.mask) : undefined;
		if (stylePackage.shapeMask || next.visualTransform) {
			next.visualTransform = {
				...(next.visualTransform ?? DEFAULT_VISUAL_TRANSFORM),
				mask: stylePackage.shapeMask ? cloneClipMask(stylePackage.shapeMask) : undefined
			};
		}
	}

	if (groups.audio) {
		next.volume = stylePackage.volume;
		next.audioFadeIn = stylePackage.audioFadeIn;
		next.audioFadeOut = stylePackage.audioFadeOut;
	}

	return next;
}
