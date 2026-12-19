import type { IconName } from '$lib/icons/Icon.svelte';
import type { EditorTool } from '$lib/editor/toolbar';
import type { MessageKey } from '$lib/i18n/en';

export type PaletteCommand = {
	id: string;
	label: string;
	keywords?: string;
	group: string;
	hint?: string;
	/** Solar icon name; preset maps fall back to a plain string. */
	icon?: IconName | (string & {});
	disabled?: () => boolean;
	run: () => void;
};

export const paletteToolOptions: { id: EditorTool; label: MessageKey; icon: IconName }[] = [
	{ id: 'select', label: 'selectionTool', icon: 'MousePointer2' },
	{ id: 'razor', label: 'razorTool', icon: 'Scissors' },
	{ id: 'hand', label: 'handTool', icon: 'Hand' },
	{ id: 'text', label: 'textTool', icon: 'Type' },
	{ id: 'slip', label: 'slipTool', icon: 'AlignHorizontalDistributeCenter' },
	{ id: 'rolling', label: 'rollingEditTool', icon: 'BetweenHorizontalStart' },
	{ id: 'slide', label: 'slideTool', icon: 'ArrowLeftRight' }
];

export const stickerIconById: Record<string, IconName> = {
	'sticker-arrow-right': 'ArrowRight',
	'sticker-arrow-up': 'ArrowRight',
	'sticker-arrow-down': 'ArrowRight',
	'sticker-pointer': 'ArrowRight',
	'sticker-speech': 'MessageCircle',
	'sticker-star': 'Star',
	'sticker-sparkle': 'Sparkles',
	'sticker-heart': 'Heart',
	'sticker-circle': 'Circle',
	'sticker-ring': 'Circle',
	'sticker-tick': 'Check',
	'sticker-new': 'Sparkles',
	'sticker-wow': 'Sparkles',
	'sticker-caution': 'TriangleAlert',
	'sticker-like': 'Heart',
	'sticker-subscribe': 'Heart'
};

export const effectIconByPresetId: Record<string, IconName> = {
	'effect-shake': 'Vibrate',
	'effect-glitch': 'Zap',
	'effect-zoom-pulse': 'Focus',
	'effect-soft-blur': 'Droplet',
	'effect-flicker': 'SunMedium',
	'effect-drift': 'Clapperboard',
	'transition-fade': 'TimerReset',
	'transition-dissolve': 'Sparkles',
	'transition-slide': 'MoveRight',
	'transition-zoom': 'Scan',
	'clip-transition-cross-dissolve': 'Square',
	'clip-transition-wipe': 'Eraser',
	'clip-transition-push': 'SkipForward',
	'filter-vintage': 'Film',
	'filter-monochrome': 'Contrast',
	'filter-warm': 'ThermometerSun',
	'filter-cool': 'ThermometerSnowflake',
	'filter-high-contrast': 'Aperture'
};
