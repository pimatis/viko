import type { MessageKey } from '$lib/i18n/en';

// Quick white-balance presets shown in the Properties colour section. Each
// writes the temperature and tint sliders in one step, so a shot lit by
// daylight or tungsten can be corrected without tuning two sliders by hand.
export type WhiteBalancePresetId = 'daylight' | 'cloudy' | 'tungsten' | 'fluorescent' | 'shade';

export type WhiteBalanceValues = {
	temperature: number;
	tint: number;
};

export type WhiteBalancePreset = WhiteBalanceValues & {
	id: WhiteBalancePresetId;
	labelKey: MessageKey;
};

// Slider values step by 1, so half a step separates an exact preset from a
// slight hand adjustment while tolerating saved float noise.
export const WHITE_BALANCE_PRESET_TOLERANCE = 0.5;

const PRESET_DEFINITIONS: readonly WhiteBalancePreset[] = [
	{ id: 'daylight', labelKey: 'whiteBalanceDaylight', temperature: 0, tint: 0 },
	{ id: 'cloudy', labelKey: 'whiteBalanceCloudy', temperature: 18, tint: 4 },
	{ id: 'tungsten', labelKey: 'whiteBalanceTungsten', temperature: -38, tint: 2 },
	// Fluorescent light has a green cast, so it needs a stronger magenta tint.
	{ id: 'fluorescent', labelKey: 'whiteBalanceFluorescent', temperature: -14, tint: 22 },
	{ id: 'shade', labelKey: 'whiteBalanceShade', temperature: 30, tint: 8 }
];

export function clampWhiteBalanceValue(value: number | undefined): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
	return Math.min(100, Math.max(-100, value));
}

export const WHITE_BALANCE_PRESETS: readonly WhiteBalancePreset[] = PRESET_DEFINITIONS.map(
	(preset) => ({
		...preset,
		temperature: clampWhiteBalanceValue(preset.temperature),
		tint: clampWhiteBalanceValue(preset.tint)
	})
);

export function getWhiteBalancePreset(id: string): WhiteBalancePreset | null {
	return WHITE_BALANCE_PRESETS.find((preset) => preset.id === id) ?? null;
}

export function whiteBalancePresetMatches(
	preset: WhiteBalanceValues,
	values: Partial<WhiteBalanceValues> | undefined,
	tolerance = WHITE_BALANCE_PRESET_TOLERANCE
): boolean {
	const temperature = clampWhiteBalanceValue(values?.temperature);
	const tint = clampWhiteBalanceValue(values?.tint);
	return (
		Math.abs(temperature - preset.temperature) <= tolerance &&
		Math.abs(tint - preset.tint) <= tolerance
	);
}

export function getActiveWhiteBalancePresetId(
	values: Partial<WhiteBalanceValues> | undefined
): WhiteBalancePresetId | null {
	return (
		WHITE_BALANCE_PRESETS.find((preset) => whiteBalancePresetMatches(preset, values))?.id ?? null
	);
}
