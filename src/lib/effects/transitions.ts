import type { ClipTransitionVisualState, TransitionRole } from './types';

const IDENTITY_TRANSFORM = 'none';
const IDENTITY_STATE: ClipTransitionVisualState = {
	opacity: 1,
	transform: IDENTITY_TRANSFORM,
	translateXPercent: 0,
	clipInsetRightPercent: 0
};

type TransitionOutgoingClip = {
	startTime: number;
	duration: number;
	clipTransition?: { incomingClipId: string; duration: number };
};

type TransitionIncomingClip = {
	id: string;
	startTime: number;
};

export function getClipPairTransitionProgress(
	outgoing: TransitionOutgoingClip,
	incoming: TransitionIncomingClip,
	currentTime: number
): number | null {
	const transition = outgoing.clipTransition;
	if (!transition || transition.incomingClipId !== incoming.id) return null;

	const transitionStart = incoming.startTime;
	const transitionEnd = outgoing.startTime + outgoing.duration;
	const overlapDuration = transitionEnd - transitionStart;
	if (overlapDuration <= 0) return null;
	if (Math.abs(overlapDuration - transition.duration) > 1 / 30) return null;
	if (currentTime < transitionStart || currentTime >= transitionEnd) return null;

	return Math.min(1, Math.max(0, (currentTime - transitionStart) / overlapDuration));
}

// compute the visual state for a clip participating in a pair transition
// progress is 0 at the start of the transition and 1 at the end
// the outgoing clip fades/moves out while the incoming clip fades/moves in
export function getClipTransitionVisualState(
	presetId: string,
	role: TransitionRole,
	progress: number
): ClipTransitionVisualState {
	const p = Math.min(1, Math.max(0, progress));

	switch (presetId) {
		case 'clip-transition-cross-dissolve':
			return getCrossDissolveState(role, p);
		case 'clip-transition-wipe':
			return getWipeState(role, p);
		case 'clip-transition-push':
			return getPushState(role, p);
		case 'clip-transition-fade-black':
			return getFadeBlackState(role, p);
		case 'clip-transition-dip-white':
			return getDipWhiteState(role, p);
		case 'clip-transition-zoom-blur':
			return getZoomBlurState(role, p);
		default:
			return IDENTITY_STATE;
	}
}

function getCrossDissolveState(role: TransitionRole, progress: number): ClipTransitionVisualState {
	if (role === 'outgoing') {
		return { ...IDENTITY_STATE, opacity: 1 - progress };
	}
	return { ...IDENTITY_STATE, opacity: progress };
}

function getWipeState(role: TransitionRole, progress: number): ClipTransitionVisualState {
	if (role === 'outgoing') {
		return IDENTITY_STATE;
	}
	return {
		opacity: 1,
		transform: IDENTITY_TRANSFORM,
		translateXPercent: 0,
		clipInsetRightPercent: (1 - progress) * 100
	};
}

function getFadeBlackState(role: TransitionRole, progress: number): ClipTransitionVisualState {
	// both sides fade down to the black canvas in the middle of the transition
	const eased = progress * progress * (3 - 2 * progress);
	if (role === 'outgoing') return { ...IDENTITY_STATE, opacity: 1 - eased };
	return { ...IDENTITY_STATE, opacity: eased };
}

function getDipWhiteState(role: TransitionRole, progress: number): ClipTransitionVisualState {
	const flash = Math.sin(Math.PI * progress);
	return {
		...IDENTITY_STATE,
		filter: flash > 0.02 ? `brightness(${1 + flash * 2.4}) saturate(${1 - flash * 0.85})` : 'none'
	};
}

function getZoomBlurState(role: TransitionRole, progress: number): ClipTransitionVisualState {
	if (role === 'outgoing') {
		return {
			opacity: 1,
			transform: `scale(${1 + progress * 0.5})`,
			translateXPercent: 0,
			clipInsetRightPercent: 0,
			filter: progress > 0.01 ? `blur(${progress * 9}px)` : 'none'
		};
	}
	return {
		opacity: 1,
		transform: `scale(${1.45 - progress * 0.45})`,
		translateXPercent: 0,
		clipInsetRightPercent: 0,
		filter: progress < 0.99 ? `blur(${(1 - progress) * 9}px)` : 'none'
	};
}

function getPushState(role: TransitionRole, progress: number): ClipTransitionVisualState {
	if (role === 'outgoing') {
		return {
			opacity: 1,
			transform: `translateX(${-progress * 100}%)`,
			translateXPercent: -progress * 100,
			clipInsetRightPercent: 0
		};
	}
	return {
		opacity: 1,
		transform: `translateX(${(1 - progress) * 100}%)`,
		translateXPercent: (1 - progress) * 100,
		clipInsetRightPercent: 0
	};
}
