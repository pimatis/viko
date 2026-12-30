import type { MessageKey } from '$lib/i18n/en';
import type { CustomEffectSnapshot } from './custom-effects';

export type EffectKind = 'effects' | 'transitions' | 'filters' | 'clip-transitions';

export type EffectPreset = {
	id: string;
	name: MessageKey;
	kind: EffectKind;
	category: MessageKey;
};

export type ClipEffect = {
	id: string;
	presetId: string;
	/** 0-100 strength, missing means full strength */
	intensity?: number;
	/** self-contained snapshot for user-defined presets, survives preset deletion */
	custom?: CustomEffectSnapshot;
};

export type EffectApplyRequest = {
	id: string;
	presetId: string;
	custom?: CustomEffectSnapshot;
};

export type EffectVisualState = {
	filter: string;
	transform: string;
	opacity: number;
};

export type ClipTransition = {
	presetId: string;
	duration: number;
	incomingClipId: string;
};

export type TransitionApplyRequest = {
	id: string;
	clipId: string;
	presetId: string;
};

export type TransitionRole = 'outgoing' | 'incoming';

export type ClipTransitionVisualState = {
	opacity: number;
	transform: string;
	translateXPercent: number;
	clipInsetRightPercent: number;
	filter?: string;
	overlayColor?: string;
	overlayOpacity?: number;
};
