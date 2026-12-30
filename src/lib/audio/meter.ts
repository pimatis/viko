// Pure helpers for the live master level meter. Levels are measured from the
// master AnalyserNode output in linear amplitude and displayed on a dBFS scale.

export const METER_FLOOR_DB = -60;
export const METER_CLIP_DB = 0;

export type MeterReading = {
	rmsDb: number;
	peakDb: number;
	rmsFraction: number;
	peakFraction: number;
	clipping: boolean;
};

/** linear amplitude -> dBFS; silence is -Infinity and values above unity stay positive */
export function amplitudeToDb(amplitude: number): number {
	if (!Number.isFinite(amplitude)) return -Infinity;
	const magnitude = Math.abs(amplitude);
	if (magnitude <= 0) return -Infinity;
	return 20 * Math.log10(magnitude);
}

/** dBFS -> 0..1 meter bar fraction with a -60 dB floor and 0 dB ceiling */
export function dbToFraction(db: number, floorDb = METER_FLOOR_DB): number {
	if (!Number.isFinite(db) || db <= floorDb) return 0;
	if (db >= METER_CLIP_DB) return 1;
	return (db - floorDb) / (METER_CLIP_DB - floorDb);
}

/**
 * Measure RMS and peak across one or more sample channels. RMS averages the
 * squared samples over every channel, while peak takes the largest absolute
 * sample. Peak at or above full scale (1.0, 0 dBFS) reports clipping.
 */
export function measureMeterChannels(
	channels: readonly Float32Array[],
	floorDb = METER_FLOOR_DB
): MeterReading {
	let sumSquares = 0;
	let sampleCount = 0;
	let peak = 0;
	for (const channel of channels) {
		for (let index = 0; index < channel.length; index += 1) {
			const sample = channel[index];
			const magnitude = Math.abs(sample);
			if (magnitude > peak) peak = magnitude;
			sumSquares += sample * sample;
		}
		sampleCount += channel.length;
	}
	const rms = sampleCount > 0 ? Math.sqrt(sumSquares / sampleCount) : 0;
	const rmsDb = amplitudeToDb(rms);
	const peakDb = amplitudeToDb(peak);
	return {
		rmsDb,
		peakDb,
		rmsFraction: dbToFraction(rmsDb, floorDb),
		peakFraction: dbToFraction(peakDb, floorDb),
		clipping: peak >= 1
	};
}

/** compact dBFS label for tooltips: "-∞", "-6.0", "0.0", "+1.2" */
export function formatMeterDb(db: number, digits = 1): string {
	if (!Number.isFinite(db)) return '-\u221e';
	const scale = 10 ** digits;
	const rounded = Math.round(db * scale) / scale;
	if (rounded === 0) return (0).toFixed(digits);
	return `${rounded > 0 ? '+' : ''}${rounded.toFixed(digits)}`;
}
