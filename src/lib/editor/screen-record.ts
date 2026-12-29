import type { MessageKey } from '$lib/i18n/en';
import { mediaErrorName } from './media-devices';

export const SCREEN_RECORD_MIME_CANDIDATES = [
	'video/webm;codecs=vp9,opus',
	'video/webm;codecs=vp8,opus',
	'video/webm',
	'video/mp4'
];

export type DisplayMediaDevicesLike = {
	getDisplayMedia?: unknown;
	getSupportedConstraints?: () => object | null | undefined;
};

export type MimeSupportCheck = (mimeType: string) => boolean;

export function pickScreenRecorderMimeType(isSupported?: MimeSupportCheck): string {
	let check = isSupported;
	if (!check) {
		if (typeof MediaRecorder === 'undefined') return '';
		check = (type) => MediaRecorder.isTypeSupported(type);
	}
	for (const candidate of SCREEN_RECORD_MIME_CANDIDATES) {
		try {
			if (check(candidate)) return candidate;
		} catch {
			// A browser can throw for unknown codec strings; keep looking.
		}
	}
	return '';
}

export function buildDisplayConstraints(includeAudio: boolean): DisplayMediaStreamOptions {
	return {
		video: true,
		audio: includeAudio
	};
}

export function supportsScreenRecording(mediaDevices?: DisplayMediaDevicesLike | null): boolean {
	return typeof mediaDevices?.getDisplayMedia === 'function';
}

/**
 * Chromium exposes `displaySurface` in its supported constraints and can
 * capture tab/system audio with getDisplayMedia. Browsers without that hint
 * get a disabled toggle; the recorder still falls back to video-only if an
 * audio request is rejected.
 */
export function supportsSystemAudio(mediaDevices?: DisplayMediaDevicesLike | null): boolean {
	if (!supportsScreenRecording(mediaDevices)) return false;
	try {
		const constraints = mediaDevices?.getSupportedConstraints?.();
		if (!constraints || typeof constraints !== 'object') return false;
		return Boolean((constraints as Record<string, unknown>).displaySurface);
	} catch {
		return false;
	}
}

export function isScreenRecordCancelError(error: unknown): boolean {
	const name = mediaErrorName(error);
	return name === 'NotAllowedError' || name === 'AbortError' || name === 'PermissionDeniedError';
}

export function isScreenAudioConstraintError(error: unknown): boolean {
	const name = mediaErrorName(error);
	return name === 'TypeError' || name === 'NotSupportedError' || name === 'OverconstrainedError';
}

export function screenRecordErrorKey(error: unknown): MessageKey {
	const name = mediaErrorName(error);
	if (name === 'SecurityError') return 'screenPermissionDenied';
	if (name === 'NotSupportedError') return 'screenUnsupported';
	if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'NotFoundError') {
		return 'screenCaptureFailed';
	}
	return 'screenStartFailed';
}
