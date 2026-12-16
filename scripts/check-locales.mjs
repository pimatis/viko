// Fails when the language catalogs drift apart.
// Usage: bun run check:locales
import { en } from '../src/lib/i18n/en.ts';
import { tr } from '../src/lib/i18n/tr.ts';

const enKeys = Object.keys(en);
const trKeys = Object.keys(tr);
const missingInTr = enKeys.filter((key) => !(key in tr));
const extraInTr = trKeys.filter((key) => !(key in en));
const empty = [...enKeys, ...trKeys].filter((key) => !String(en[key] ?? tr[key] ?? '').trim());

if (missingInTr.length || extraInTr.length || empty.length) {
	if (missingInTr.length) console.error(`missing in tr: ${missingInTr.join(', ')}`);
	if (extraInTr.length) console.error(`extra in tr: ${extraInTr.join(', ')}`);
	if (empty.length) console.error(`empty value: ${empty.join(', ')}`);
	process.exit(1);
}

console.log(`locales ok: ${enKeys.length} keys in en and tr`);
