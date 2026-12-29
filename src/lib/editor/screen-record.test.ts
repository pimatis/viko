/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	SCREEN_RECORD_MIME_CANDIDATES,
	buildDisplayConstraints,
	isScreenAudioConstraintError,
	isScreenRecordCancelError,
	pickScreenRecorderMimeType,
	screenRecordErrorKey,
	supportsScreenRecording,
	supportsSystemAudio
} from './screen-record';

describe('screen recorder mime selection', () => {
	test('prefers the first supported candidate in order', () => {
		const supported = new Set(['video/webm;codecs=vp8,opus', 'video/webm']);
		expect(pickScreenRecorderMimeType((type) => supported.has(type))).toBe(
			'video/webm;codecs=vp8,opus'
		);
		expect(pickScreenRecorderMimeType((type) => type === 'video/webm')).toBe('video/webm');
	});

	test('returns an empty string when nothing is supported or the check throws', () => {
		expect(pickScreenRecorderMimeType(() => false)).toBe('');
		expect(
			pickScreenRecorderMimeType((type) => {
				if (type === SCREEN_RECORD_MIME_CANDIDATES[0]) throw new Error('unknown');
				return type === 'video/mp4';
			})
		).toBe('video/mp4');
	});
});

describe('display media constraints and support', () => {
	test('requests system audio only when the option is enabled', () => {
		expect(buildDisplayConstraints(true)).toEqual({ video: true, audio: true });
		expect(buildDisplayConstraints(false)).toEqual({ video: true, audio: false });
	});

	test('detects getDisplayMedia availability', () => {
		expect(supportsScreenRecording(null)).toBe(false);
		expect(supportsScreenRecording({})).toBe(false);
		expect(supportsScreenRecording({ getDisplayMedia: 'nope' })).toBe(false);
		expect(supportsScreenRecording({ getDisplayMedia: () => {} })).toBe(true);
	});

	test('detects system audio support from the displaySurface constraint hint', () => {
		const base = { getDisplayMedia: () => {} };
		expect(
			supportsSystemAudio({
				...base,
				getSupportedConstraints: () => ({ displaySurface: true })
			})
		).toBe(true);
		expect(
			supportsSystemAudio({
				...base,
				getSupportedConstraints: () => ({ displaySurface: false })
			})
		).toBe(false);
		expect(supportsSystemAudio({ ...base, getSupportedConstraints: () => ({}) })).toBe(false);
		expect(
			supportsSystemAudio({
				...base,
				getSupportedConstraints: () => {
					throw new Error('blocked');
				}
			})
		).toBe(false);
		expect(supportsSystemAudio({ getSupportedConstraints: () => ({ displaySurface: true }) })).toBe(
			false
		);
	});
});

describe('screen recorder errors', () => {
	test('treats picker cancellation as a silent cancel', () => {
		expect(isScreenRecordCancelError({ name: 'NotAllowedError' })).toBe(true);
		expect(isScreenRecordCancelError({ name: 'AbortError' })).toBe(true);
		expect(isScreenRecordCancelError({ name: 'SecurityError' })).toBe(false);
		expect(isScreenRecordCancelError(null)).toBe(false);
	});

	test('identifies audio constraint errors for video-only fallback', () => {
		expect(isScreenAudioConstraintError({ name: 'TypeError' })).toBe(true);
		expect(isScreenAudioConstraintError({ name: 'NotSupportedError' })).toBe(true);
		expect(isScreenAudioConstraintError({ name: 'OverconstrainedError' })).toBe(true);
		expect(isScreenAudioConstraintError({ name: 'NotAllowedError' })).toBe(false);
	});

	test('maps remaining failures to user-facing keys', () => {
		expect(screenRecordErrorKey({ name: 'SecurityError' })).toBe('screenPermissionDenied');
		expect(screenRecordErrorKey({ name: 'NotSupportedError' })).toBe('screenUnsupported');
		expect(screenRecordErrorKey({ name: 'NotReadableError' })).toBe('screenCaptureFailed');
		expect(screenRecordErrorKey({ name: 'TrackStartError' })).toBe('screenCaptureFailed');
		expect(screenRecordErrorKey({ name: 'NotFoundError' })).toBe('screenCaptureFailed');
		expect(screenRecordErrorKey(new Error('boom'))).toBe('screenStartFailed');
	});
});
