import { animate } from 'animejs';
import { browser } from '$app/environment';

export type Theme = 'light' | 'dark';

const STORAGE_KEY = 'viko:theme';
const THEME_COLORS: Record<Theme, string> = { light: '#f4f5f7', dark: '#080808' };

function isTheme(value: unknown): value is Theme {
	return value === 'light' || value === 'dark';
}

function readStored(): Theme | null {
	if (!browser) return null;
	try {
		const stored = window.localStorage.getItem(STORAGE_KEY);
		return isTheme(stored) ? stored : null;
	} catch {
		return null;
	}
}

function systemTheme(): Theme {
	if (!browser) return 'light';
	return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function readDocumentTheme(): Theme | null {
	if (!browser) return null;
	const attr = document.documentElement.dataset.theme;
	return isTheme(attr) ? attr : null;
}

function applyTheme(theme: Theme) {
	if (!browser) return;
	const root = document.documentElement;
	root.dataset.theme = theme;
	root.classList.toggle('dark', theme === 'dark');
	root.style.colorScheme = theme;
	document
		.querySelector('meta[name="theme-color"]')
		?.setAttribute('content', THEME_COLORS[theme]);
}

// The inline script in app.html resolves the theme before first paint, so the
// stored choice is already on <html> when the client starts rendering.
const initialTheme: Theme = browser
	? (readDocumentTheme() ?? readStored() ?? systemTheme())
	: 'light';
let current = $state<Theme>(initialTheme);
if (browser) applyTheme(initialTheme);

let switching = false;

export const theme = {
	get current(): Theme {
		return current;
	},
	get isDark(): boolean {
		return current === 'dark';
	}
};

export function setTheme(next: Theme) {
	if (next === current) return;
	current = next;
	applyTheme(next);
	try {
		window.localStorage.setItem(STORAGE_KEY, next);
	} catch {
		// private mode: the choice holds for this session only
	}
}

/**
 * Switches between Studio Light and Studio Dark. When an origin element or
 * point is given, the outgoing canvas colour closes into that spot with an
 * anime.js clip-path sweep; reduced-motion users get an instant swap.
 */
export function toggleTheme(origin?: Element | { x: number; y: number }) {
	if (!browser || switching) return;
	const next: Theme = current === 'dark' ? 'light' : 'dark';
	const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	if (!origin || reduced) {
		setTheme(next);
		return;
	}

	const point =
		origin instanceof Element
			? origin.getBoundingClientRect()
			: { left: origin.x, top: origin.y, width: 0, height: 0 };
	const x = point.left + point.width / 2;
	const y = point.top + point.height / 2;
	const accent = next === 'dark' ? '34 211 238' : '14 116 144';

	switching = true;
	setTheme(next);

	const toggle = origin instanceof Element ? origin.closest('[data-theme-toggle]') : null;
	if (toggle) {
		const icon = toggle.querySelector('[data-theme-icon]');
		if (icon) {
			animate(icon, {
				scale: [0.6, 1],
				rotate: [next === 'dark' ? -70 : 70, 0],
				opacity: [0.35, 1],
				duration: 380,
				ease: 'out(3)'
			});
		}

		const halo = document.createElement('span');
		halo.setAttribute('aria-hidden', 'true');
		halo.dataset.themeRipple = '';
		halo.style.cssText = [
			'position:fixed',
			`left:${x}px`,
			`top:${y}px`,
			'width:36px',
			'height:36px',
			'margin:-18px 0 0 -18px',
			'border-radius:9999px',
			'pointer-events:none',
			'z-index:9999',
			`background:radial-gradient(circle, rgb(${accent} / 0.34) 0%, rgb(${accent} / 0.14) 42%, transparent 70%)`,
			'opacity:0',
			'will-change:transform,opacity'
		].join(';');
		document.body.appendChild(halo);
		animate(halo, {
			scale: [0.35, 4.2],
			opacity: [0.55, 0],
			duration: 480,
			ease: 'out(3)',
			onComplete: () => halo.remove()
		});
	}

	window.setTimeout(() => {
		switching = false;
	}, 380);
}
