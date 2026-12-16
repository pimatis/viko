import type { MessageKey } from '$lib/i18n/en';

// font stacks for overlay titles: a short safe list, system fonts plus web-safe
// stacks, so a project opens with the same face on every machine
export const TITLE_FONTS = [
	{ label: 'System Sans', stack: 'system-ui' },
	{ label: 'Helvetica / Arial', stack: 'Helvetica, Arial, sans-serif' },
	{ label: 'Georgia', stack: 'Georgia, serif' },
	{ label: 'Times', stack: '"Times New Roman", Times, serif' },
	{ label: 'Courier', stack: '"Courier New", Courier, monospace' },
	{ label: 'Verdana', stack: 'Verdana, Geneva, sans-serif' },
	{ label: 'Trebuchet', stack: '"Trebuchet MS", Tahoma, sans-serif' },
	{ label: 'Inter', stack: 'Inter Variable' },
	{ label: 'Montserrat', stack: 'Montserrat Variable' },
	{ label: 'Bebas Neue', stack: 'Bebas Neue' },
	{ label: 'Playfair Display', stack: 'Playfair Display' },
	{ label: 'Space Grotesk', stack: 'Space Grotesk' }
] as const;

export type TitleFontStack = (typeof TITLE_FONTS)[number]['stack'];

// a new overlay title runs for three seconds

export const TITLE_DEFAULT_DURATION = 3;

export type TextAnimation = 'lower-third-slide' | 'lower-third-pop';

export type TextStyle = {
	fontFamily: string;
	fontSize: number;
	fontWeight: number;
	color: string;
	backgroundColor: string;
	textAlign: 'left' | 'center' | 'right';
	textTransform: 'none' | 'uppercase';
	// optional text outline; undefined or 0 means no outline
	outlineColor?: string;
	outlineWidth?: number;
	// overlay title controls; all optional so caption presets stay untouched
	italic?: boolean;
	opacity?: number;
	lineHeight?: number;
	letterSpacing?: number;
	// background box toggle; when false the box stays transparent
	backgroundEnabled?: boolean;
	backgroundPadding?: number;
	backgroundRadius?: number;
	shadowEnabled?: boolean;
	shadowColor?: string;
	shadowBlur?: number;
	shadowOffsetX?: number;
	shadowOffsetY?: number;
};

export const DEFAULT_TITLE_TEXT_STYLE: TextStyle = {
	fontFamily: 'system-ui',
	fontSize: 48,
	fontWeight: 700,
	color: '#ffffff',
	backgroundColor: 'transparent',
	textAlign: 'center',
	textTransform: 'none',
	italic: false,
	opacity: 1,
	lineHeight: 1.22,
	letterSpacing: 0,
	backgroundEnabled: false,
	backgroundPadding: 12,
	backgroundRadius: 6,
	shadowEnabled: false,
	shadowColor: '#000000',
	shadowBlur: 0,
	shadowOffsetX: 2,
	shadowOffsetY: 2
};

export type TextPreset = {
	id: string;
	name: MessageKey;
	kind: 'text';
	category: MessageKey;
	textStyle: TextStyle;
	textAnimation?: TextAnimation;
};

export const TEXT_PRESETS: TextPreset[] = [
	{
		id: 'text-clean-title',
		name: 'cleanTitle',
		kind: 'text',
		category: 'title',
		textStyle: {
			fontFamily: 'Inter Variable',
			fontSize: 48,
			fontWeight: 700,
			color: '#ffffff',
			backgroundColor: 'transparent',
			textAlign: 'center',
			textTransform: 'none'
		}
	},
	{
		id: 'text-impact',
		name: 'impact',
		kind: 'text',
		category: 'social',
		textStyle: {
			fontFamily: 'Bebas Neue',
			fontSize: 64,
			fontWeight: 400,
			color: '#ffffff',
			backgroundColor: '#000000',
			textAlign: 'center',
			textTransform: 'uppercase'
		}
	},
	{
		id: 'text-editorial',
		name: 'editorial',
		kind: 'text',
		category: 'title',
		textStyle: {
			fontFamily: 'Playfair Display',
			fontSize: 54,
			fontWeight: 700,
			color: '#ffffff',
			backgroundColor: 'transparent',
			textAlign: 'center',
			textTransform: 'none'
		}
	},
	{
		id: 'text-modern',
		name: 'modern',
		kind: 'text',
		category: 'title',
		textStyle: {
			fontFamily: 'Montserrat Variable',
			fontSize: 46,
			fontWeight: 600,
			color: '#ffffff',
			backgroundColor: 'transparent',
			textAlign: 'center',
			textTransform: 'uppercase'
		}
	},
	{
		id: 'text-tech',
		name: 'tech',
		kind: 'text',
		category: 'lowerThird',
		textAnimation: 'lower-third-slide',
		textStyle: {
			fontFamily: 'Space Grotesk',
			fontSize: 36,
			fontWeight: 600,
			color: '#ffffff',
			backgroundColor: '#111111cc',
			textAlign: 'left',
			textTransform: 'none'
		}
	},
	{
		id: 'text-lower-news',
		name: 'newsLowerThird',
		kind: 'text',
		category: 'lowerThird',
		textAnimation: 'lower-third-slide',
		textStyle: {
			fontFamily: 'Inter Variable',
			fontSize: 32,
			fontWeight: 700,
			color: '#ffffff',
			backgroundColor: '#000000b3',
			textAlign: 'left',
			textTransform: 'uppercase'
		}
	},
	{
		id: 'text-lower-minimal',
		name: 'minimalLowerThird',
		kind: 'text',
		category: 'lowerThird',
		textAnimation: 'lower-third-pop',
		textStyle: {
			fontFamily: 'Montserrat Variable',
			fontSize: 30,
			fontWeight: 600,
			color: '#111111',
			backgroundColor: '#ffffff',
			textAlign: 'left',
			textTransform: 'none'
		}
	}
];
