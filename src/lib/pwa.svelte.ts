// Install + offline shell plumbing for the editor.
//
// - registers the SvelteKit service worker (the SvelteKit runtime only calls
//   getRegistration()/update(), never register, so we do it ourselves)
// - exposes the deferred `beforeinstallprompt` event so the navbar can offer a
//   discreet Install button, hidden once the app runs standalone
// - shows a one-time iOS Safari hint, since that browser has no prompt
// - reports a waiting worker so the page can offer Reload instead of silently
//   swapping the shell under the user

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

const IOS_HINT_KEY = 'viko:ios-install-hint-shown';

function isIosSafari(): boolean {
	if (typeof navigator === 'undefined') return false;
	const ua = navigator.userAgent;
	// iPadOS 13+ reports Macintosh; the touch points give it away
	const isIpad = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
	const isIos = /iPad|iPhone|iPod/.test(ua) || isIpad;
	if (!isIos) return false;
	// Chrome/Firefox/Edge on iOS are WebKit shells and cannot install either, but
	// the Share sheet works the same way, so only exclude the in-app browsers
	return !/CriOS|FxiOS|EdgiOS/.test(ua);
}

export class PwaState {
	updateReady = $state(false);
	installable = $state(false);
	installed = $state(false);
	iosHint = $state(false);
	private promptEvent: InstallPrompt | null = null;
	private registration: ServiceWorkerRegistration | null = null;
	private started = false;

	async start(): Promise<void> {
		if (this.started || typeof window === 'undefined') return;
		this.started = true;
		this.installed =
			window.matchMedia?.('(display-mode: standalone)').matches === true ||
			(navigator as Navigator & { standalone?: boolean }).standalone === true;

		window.addEventListener('beforeinstallprompt', (event) => {
			// keep the event so the button can replay it later
			event.preventDefault();
			this.promptEvent = event as InstallPrompt;
			this.installable = true;
		});
		window.addEventListener('appinstalled', () => {
			this.promptEvent = null;
			this.installable = false;
			this.installed = true;
		});
		window.addEventListener('online', () => void this.recheckUpdate());

		if (isIosSafari() && !this.installed) {
			let seen = false;
			try {
				seen = localStorage.getItem(IOS_HINT_KEY) === '1';
			} catch {
				seen = true;
			}
			if (!seen) {
				this.iosHint = true;
				try {
					localStorage.setItem(IOS_HINT_KEY, '1');
				} catch {
					// private mode: show it, it just may come back next visit
				}
			}
		}

		await this.register();
	}

	private async register(): Promise<void> {
		if (!('serviceWorker' in navigator)) return;
		try {
			// dev serves the SW as a module that re-imports the TS source, so it
			// must be registered as a module worker
			const registration = await navigator.serviceWorker.register('/service-worker.js', {
				type: 'module'
			});
			this.registration = registration;
			if (registration.waiting && navigator.serviceWorker.controller) this.updateReady = true;
			registration.addEventListener('updatefound', () => {
				const worker = registration.installing;
				if (!worker) return;
				worker.addEventListener('statechange', () => {
					// a worker installed while another one controls the page is an update
					if (worker.state === 'installed' && navigator.serviceWorker.controller) {
						this.updateReady = true;
					}
				});
			});
			navigator.serviceWorker.addEventListener('controllerchange', () => {
				this.updateReady = false;
			});
			void registration.update().catch(() => {});
		} catch {
			// no service worker (private mode, unsupported browser): the app still
			// runs online, just without the offline shell
		}
	}

	private async recheckUpdate(): Promise<void> {
		try {
			await this.registration?.update();
		} catch {
			// offline again
		}
	}

	async install(): Promise<void> {
		const event = this.promptEvent;
		if (!event) return;
		this.promptEvent = null;
		this.installable = false;
		await event.prompt();
		const choice = await event.userChoice;
		if (choice.outcome === 'accepted') this.installed = true;
	}

	reloadForUpdate(): void {
		const worker = this.registration?.waiting;
		if (!worker) {
			window.location.reload();
			return;
		}
		navigator.serviceWorker.addEventListener(
			'controllerchange',
			() => window.location.reload(),
			{ once: true }
		);
		worker.postMessage('SKIP_WAITING');
	}

	dismissUpdate(): void {
		this.updateReady = false;
	}

	dismissIosHint(): void {
		this.iosHint = false;
	}
}

export const pwa = new PwaState();
