import { dbToLinearGain, loudnessGainDb, normalizeLoudnessTargetLufs } from './loudness';

// clip volume is a linear gain in 0..4; normalization keeps the result inside
// that range so the inspector slider stays honest and the export matches.
export const CLIP_VOLUME_MIN = 0;
export const CLIP_VOLUME_MAX = 4;
export const CLIP_GAIN_MIN_DB = -60;
export const CLIP_GAIN_MAX_DB = 20 * Math.log10(CLIP_VOLUME_MAX);

export type ClipLoudnessPlan =
	| {
			status: 'ok';
			measuredLufs: number;
			targetLufs: number;
			gainDb: number;
			volume: number;
	  }
	| { status: 'silent' | 'unmeasurable'; targetLufs: number }
	| { status: 'too-quiet'; measuredLufs: number; targetLufs: number; requiredGainDb: number };

export function planClipLoudnessGain(measuredLufs: number, targetLufs: number): ClipLoudnessPlan {
	const target = normalizeLoudnessTargetLufs(targetLufs);
	if (typeof measuredLufs !== 'number' || Number.isNaN(measuredLufs) || measuredLufs === Infinity) {
		return { status: 'unmeasurable', targetLufs: target };
	}
	if (measuredLufs === -Infinity) return { status: 'silent', targetLufs: target };
	if (!Number.isFinite(measuredLufs)) return { status: 'unmeasurable', targetLufs: target };

	const gainDb = loudnessGainDb(measuredLufs, target);
	if (gainDb > CLIP_GAIN_MAX_DB + 1e-9) {
		return {
			status: 'too-quiet',
			measuredLufs,
			targetLufs: target,
			requiredGainDb: gainDb
		};
	}
	const volume =
		gainDb <= CLIP_GAIN_MIN_DB
			? 0
			: Math.min(CLIP_VOLUME_MAX, Math.max(CLIP_VOLUME_MIN, dbToLinearGain(gainDb)));
	return { status: 'ok', measuredLufs, targetLufs: target, gainDb, volume };
}
