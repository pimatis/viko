// turn source-time silent ranges into timeline marker times at the start and
// end of each silence, without touching the clip
import type { SilenceRange } from './silence';

export type SilenceMarkerClip = {
	startTime: number;
	duration: number;
	sourceStart?: number;
	speed?: number;
};

export type SilenceMarkerPlan = {
	/** sorted, unique timeline times for markers */
	times: number[];
	/** how many silent ranges contributed at least one boundary */
	rangeCount: number;
	/** number of boundaries that landed on a distinct frame */
	markerCount: number;
};

const EPSILON = 1e-4;

export function planSilenceMarkers(
	ranges: SilenceRange[],
	clip: SilenceMarkerClip,
	fps: number
): SilenceMarkerPlan {
	const safeFps = Number.isFinite(fps) && fps > 0 ? fps : 30;
	const sourceStart = clip.sourceStart ?? 0;
	const speed = clip.speed && clip.speed > 0 ? clip.speed : 1;
	const clipStart = Math.max(0, clip.startTime);
	const clipEnd = Math.max(clipStart, clipStart + Math.max(0, clip.duration));
	const round = (time: number) => Math.round(time * safeFps) / safeFps;
	const times: number[] = [];
	let rangeCount = 0;

	for (const range of ranges) {
		if (!Number.isFinite(range.start) || !Number.isFinite(range.end)) continue;
		const mappedStart = clipStart + (Math.min(range.start, range.end) - sourceStart) / speed;
		const mappedEnd = clipStart + (Math.max(range.start, range.end) - sourceStart) / speed;
		const clampedStart = Math.max(clipStart, Math.min(clipEnd, mappedStart));
		const clampedEnd = Math.max(clipStart, Math.min(clipEnd, mappedEnd));
		if (clampedEnd - clampedStart <= EPSILON) continue;
		const start = Math.max(clipStart, round(clampedStart));
		const end = Math.min(clipEnd, round(clampedEnd));
		if (end - start <= EPSILON) continue;
		rangeCount += 1;
		times.push(start, end);
	}

	times.sort((left, right) => left - right);
	const unique: number[] = [];
	for (const time of times) {
		const previous = unique.at(-1);
		if (previous === undefined || time - previous > EPSILON) unique.push(time);
	}

	return { times: unique, rangeCount, markerCount: unique.length };
}
