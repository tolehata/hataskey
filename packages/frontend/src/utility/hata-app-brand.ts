/* SPDX-License-Identifier: AGPL-3.0-only */

export type HataApp = 'hatagoes' | 'hatask' | 'hatady' | 'hatafeed' | 'hataigo' | 'hatabo';

export const hataAppNames: Record<HataApp, { head: string; tail: string }> = {
	hatagoes: { head: 'Hata', tail: 'Goes' },
	hatask: { head: 'Ha', tail: 'task' },
	hatady: { head: 'Ha', tail: 'tady' },
	hatafeed: { head: 'Hata', tail: 'Feed' },
	hataigo: { head: 'Hata', tail: 'Igo' },
	hatabo: { head: 'HATa', tail: 'bo' },
};

/** アプリに加え、Hataskey そのものと HATabo。ロゴと名前の字にだけ使い、メニューのアプリには入れない */
export type HataBrand = HataApp | 'hataskey' | 'hatabo';

export const hataBrandNames: Record<HataBrand, { head: string; tail: string }> = {
	...hataAppNames,
	hataskey: { head: 'Hatas', tail: 'key' },
	hatabo: { head: 'HATa', tail: 'bo' },
};

const legacyMenuIcons: Record<HataApp, readonly string[]> = {
	hatagoes: ['ti ti-sparkles'],
	hatask: ['ti ti-eye', 'ti ti-layout-dashboard', 'ti ti-checklist'],
	hatady: ['ti ti-book-2'],
	hatafeed: ['ti ti-message-report'],
	hataigo: ['ti ti-circles'],
	hatabo: ['ti ti-message-chatbot'],
};

// 旗鯖fork(2026-11-19): HataGoes は Hatask に統合した。メニューの id 'hatagoes'（保存済みのナビ・HataSideStudio の配置）は、Hatask のロゴと名前で出す
const menuDisplayApp: Partial<Record<HataApp, HataApp>> = { hatagoes: 'hatask' };

/** Match only the app menu IDs. A custom Studio icon remains the user's choice. */
export function hataAppForMenuIcon(id: string, savedIcon?: string): HataApp | null {
	if (!Object.hasOwn(legacyMenuIcons, id)) return null;
	const app = id as HataApp;
	return savedIcon == null || legacyMenuIcons[app].includes(savedIcon) ? menuDisplayApp[app] ?? app : null;
}

export function hataAppForSettingsBrand(brand?: string): HataApp | null {
	switch (brand) {
		case 'Hatask': return 'hatask';
		case 'Hatady': return 'hatady';
		case 'HataFeed': return 'hatafeed';
		case 'HataIgo': return 'hataigo';
		case 'HataGoes': return 'hatagoes';
		case 'HATabo': return 'hatabo';
		default: return null;
	}
}

export function hataAppForMenuLabel(id: string, label: string, savedIcon?: string): HataApp | null {
	const app = hataAppForMenuIcon(id, savedIcon);
	if (app == null) return null;
	// 保存済みの名前が元のアプリ名（例：HataGoes）のままでも、今の名前（Hatask）のロゴの文字で出す
	const names = [app, id as HataApp].filter(item => Object.hasOwn(hataAppNames, item)).map(item => hataAppNames[item].head + hataAppNames[item].tail);
	return names.includes(label) ? app : null;
}
