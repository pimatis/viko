import { deleteSetting, getSetting, getSettingBlob, setSetting } from '$lib/db';
import {
	cloneBrandKit,
	DEFAULT_BRAND_KIT,
	sanitizeBrandKit,
	type BrandKit
} from '$lib/editor/brand';

const BRAND_KIT_SETTING_KEY = 'viko:brand-kit';
const BRAND_LOGO_SETTING_KEY = 'viko:brand-kit-logo';

class BrandStore {
	kit = $state<BrandKit>(cloneBrandKit(DEFAULT_BRAND_KIT));
	logoBlob = $state<Blob | null>(null);
	loaded = $state(false);
	saved = $state(false);
	private loadPromise: Promise<void> | null = null;

	load(): Promise<void> {
		if (this.loaded) return Promise.resolve();
		if (this.loadPromise) return this.loadPromise;
		this.loadPromise = (async () => {
			try {
				const stored = await getSetting<unknown>(BRAND_KIT_SETTING_KEY);
				const parsed = sanitizeBrandKit(stored);
				if (parsed) {
					const blob = parsed.logo ? await getSettingBlob(BRAND_LOGO_SETTING_KEY) : null;
					if (parsed.logo && !blob) parsed.logo = null;
					this.kit = parsed;
					this.logoBlob = blob;
					this.saved = true;
				}
			} catch {
				// storage unavailable: the dialog still works for this session
			} finally {
				this.loaded = true;
				this.loadPromise = null;
			}
		})();
		return this.loadPromise;
	}

	async save(kit: BrandKit, logoBlob: Blob | null): Promise<BrandKit> {
		const clean = sanitizeBrandKit(kit);
		if (!clean) throw new Error('Invalid brand kit');
		clean.logo = clean.logo && logoBlob ? clean.logo : null;
		clean.updatedAt = Date.now();
		await setSetting(BRAND_KIT_SETTING_KEY, clean);
		if (clean.logo && logoBlob) await setSetting(BRAND_LOGO_SETTING_KEY, logoBlob);
		else await deleteSetting(BRAND_LOGO_SETTING_KEY);
		this.kit = cloneBrandKit(clean);
		this.logoBlob = clean.logo && logoBlob ? logoBlob : null;
		this.saved = true;
		this.loaded = true;
		return cloneBrandKit(clean);
	}
}

export const brand = new BrandStore();
