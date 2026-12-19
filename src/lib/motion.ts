import { animate, stagger } from 'animejs';

const EASE = 'out(3)';

function reducedMotion(): boolean {
	return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Reveals the hero copy once, in reading order, then lifts the editor mock.
 * Runs only in the browser and only when the user allows motion.
 */
export function heroIntro(scope: HTMLElement) {
	if (reducedMotion()) return;

	const copy = scope.querySelectorAll('[data-hero-item]');
	const mock = scope.querySelector('[data-hero-mock]');

	animate(copy, {
		opacity: [0, 1],
		translateY: [14, 0],
		duration: 620,
		ease: EASE,
		delay: stagger(90)
	});

	if (mock) {
		animate(mock, {
			opacity: [0, 1],
			translateY: [24, 0],
			scale: [0.985, 1],
			duration: 900,
			ease: EASE,
			delay: 260
		});
	}
}

/**
 * Quiet reveal for page sections: they settle in when they first enter the
 * viewport. An IntersectionObserver keeps this cheap on long pages.
 */
export function revealOnScroll(scope: HTMLElement, selector: string): (() => void) | undefined {
	if (reducedMotion()) return;
	if (!('IntersectionObserver' in window)) return;

	const items = [...scope.querySelectorAll<HTMLElement>(selector)];
	if (!items.length) return;

	for (const item of items) item.style.opacity = '0';

	const observer = new IntersectionObserver(
		(entries) => {
			const visible = entries.filter((entry) => entry.isIntersecting).map((entry) => entry.target);
			if (!visible.length) return;

			animate(visible, {
				opacity: [0, 1],
				translateY: [18, 0],
				duration: 640,
				ease: EASE,
				delay: stagger(70)
			});

			for (const entry of visible) observer.unobserve(entry);
		},
		{ rootMargin: '0px 0px -85px 0px', threshold: 0.08 }
	);

	for (const item of items) observer.observe(item);
	return () => observer.disconnect();
}
