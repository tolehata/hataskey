/* SPDX-License-Identifier: AGPL-3.0-only */
import { HATAGOES_CATALOG } from './hatagoes-catalog.js';
import type { HatagoesApp, HatagoesCatalogEntry } from './hatagoes-catalog.js';

export type HatagoesCommonView = 'home' | 'apps' | 'screens' | 'search' | 'notifications' | 'settings';
export type HatagoesLocation = { view: HatagoesCommonView } | { view: 'app'; path: string; app: HatagoesApp };
const commonViews = new Set(['home', 'apps', 'screens', 'search', 'notifications', 'settings']);
const originPaths = new WeakMap<object, string>();

export function isHatagoesPath(path: string): boolean {
	return path.split(/[?#]/u, 1)[0] === '/hatagoes';
}

export function rememberHatagoesOrigin(router: object, before: string, after: string): void {
	if (!isHatagoesPath(before) && isHatagoesPath(after) && before.startsWith('/') && !before.startsWith('//')) originPaths.set(router, before);
}

export function getHatagoesOrigin(router: object): string {
	return originPaths.get(router) ?? '/';
}

/** Only local, known app routes may be embedded. External URLs never reach a child router. */
export function hatagoesAppForPath(path: string): HatagoesApp | null {
	if (!path.startsWith('/') || path.startsWith('//') || /[\\\u0000-\u001f]/u.test(path)) return null;
	const base = path.split(/[?#]/u, 1)[0];
	// URL dot-segment normalization must not turn an allowed prefix into a
	// different destination, including percent-encoded dot segments.
	if (new URL(path, 'https://hatagoes.invalid').pathname !== base) return null;
	if (/^\/hatady(?:\/|$)/u.test(base)) return 'hatady';
	if (/^\/hatafeed(?:\/|$)/u.test(base) || base === '/settings/hatafeed') return 'hatafeed';
	if (/^\/hatask(?:\/|$)/u.test(base)) return 'hatask';
	const match = HATAGOES_CATALOG.find((screen: HatagoesCatalogEntry) => !screen.standalone && screen.path.split('?')[0] === base);
	if (match) return match.app;
	// Games and tools have their own detail URLs; keep their original semantics.
	if (/^\/(?:reversi|bubble-game|hatakyu-tower|flash|scratchpad|pages|play|gallery)(?:\/|$)/u.test(base)) return 'hatask';
	return null;
}

/**
 * 旗鯖fork: Hatask 統合の段階①b。Hatask の「きょう」（/hatask・/hatask?tab=home）はホームそのもの。
 * 開く元を示す from だけは付いていてもよい。ほかの指定（通知の行き先・記録の選択・設定を開くなど）が付いたものは Hatask の画面のまま。
 */
export function isHataskHomePath(path: string): boolean {
	if (!path.startsWith('/') || path.startsWith('//')) return false;
	const url = new URL(path, 'https://hatagoes.invalid');
	if (url.pathname !== '/hatask') return false;
	if ([...url.searchParams.keys()].some(key => key !== 'tab' && key !== 'from')) return false;
	const tab = url.searchParams.get('tab');
	return tab === null || tab === 'home';
}

export function readHatagoesLocation(fullPath: string): HatagoesLocation {
	if (!isHatagoesPath(fullPath)) return { view: 'home' };
	const query = new URLSearchParams(fullPath.split('?')[1]?.split('#')[0] ?? '');
	const view = query.get('view') ?? 'home';
	if (commonViews.has(view)) return { view: view as HatagoesCommonView };
	const app = hatagoesAppForPath(view);
	if (app === 'hatask' && isHataskHomePath(view)) return { view: 'home' };
	return app ? { view: 'app', path: view, app } : { view: 'home' };
}

export function hatagoesUrl(view: string): string {
	return view === 'home' ? '/hatagoes' : `/hatagoes?${new URLSearchParams({ view })}`;
}

function splitHash(fullPath: string): [string, string] {
	const index = fullPath.indexOf('#');
	return index < 0 ? [fullPath, ''] : [fullPath.slice(0, index), fullPath.slice(index)];
}

/**
 * 旗鯖fork: HataGoes は Hatask にまとめた。アドレスバーに出す住所は /hatask だけにする。
 * HataGoes のペインは自前のルーターで /hatask を「Hatask の画面」として描くので、ルートの定義は変えず、
 * メインのルーターの出入口で /hatask と内側の /hatagoes を読み替える（ルーターの中は今まで通り /hatagoes）。
 *   /hatask・/hatask?tab=home → ホーム（段階①b で Hatask の「きょう」とホームを一つにした）
 *   /hatask?view=…          → 共通の画面（通知・さがす・設定・Apps）か、Hatady・HataFeed などの画面
 *   /hatask?tab=…（ほか）   → Hatask の画面。タブや記録の指定はそのまま
 *   /hatafeed・/hatafeed/…  → HataFeed の画面（2026-11-25 段階7。単独の画面はやめて、Hatask の中の HataFeed で開く）
 *   /hatady                 → Hatady の画面（2026-12-04。単独の画面はやめて、Hatask の中の Hatady で開く。タブ・通知の指定はそのまま）
 * /hatask/emotion-analysis などの下位画面はそれぞれ独立した画面なので対象にしない。
 */
export function hatagoesInternalPath(address: string): string | null {
	const [beforeHash, hash] = splitHash(address);
	const queryIndex = beforeHash.indexOf('?');
	const pathname = queryIndex < 0 ? beforeHash : beforeHash.slice(0, queryIndex);
	// 廃止した旧 UI の入口（/hatafeed/hatacording-ui）は、ルートの定義で「/」へ送る
	if (/^\/hatafeed(?:\/|$)/u.test(pathname) && pathname !== '/hatafeed/hatacording-ui') return hatagoesAppForPath(beforeHash) === 'hatafeed' ? `${hatagoesUrl(beforeHash)}${hash}` : null;
	if (pathname === '/hatady') return `${hatagoesUrl(beforeHash)}${hash}`;
	if (pathname !== '/hatask') return null;
	const search = queryIndex < 0 ? '' : beforeHash.slice(queryIndex + 1);
	const query = new URLSearchParams(search);
	const view = query.get('view');
	if (view !== null) return `${hatagoesUrl(view)}${hash}`;
	if (isHataskHomePath(beforeHash)) return `/hatagoes${hash}`;
	return hatagoesUrl(address);
}

/** 内側の住所を、アドレスバーに出す /hatask の住所にする。読み戻すと同じ場所になる。 */
export function hatagoesAddress(fullPath: string): string {
	if (!isHatagoesPath(fullPath)) return fullPath;
	const [beforeHash, hash] = splitHash(fullPath);
	const view = new URLSearchParams(beforeHash.split('?')[1] ?? '').get('view') ?? 'home';
	if (readHatagoesLocation(fullPath).view === 'home') return `/hatask${hash}`;
	// Hatask の画面は自分の住所で出す（ホームは上で /hatask にした）。
	if (hatagoesAppForPath(view) === 'hatask' && view.split(/[?#]/u, 1)[0] === '/hatask' && !new URL(view, 'https://hatagoes.invalid').searchParams.has('view')) return view;
	return `/hatask?${new URLSearchParams({ view })}${hash}`;
}

/** その住所（アドレスバー・ルーターのどちらでも）で開いているアプリ。サイドメニューの選択中の印に使う */
export function hatagoesCurrentApp(fullPath: string): HatagoesApp | null {
	const location = readHatagoesLocation(hatagoesInternalPath(fullPath) ?? fullPath);
	return location.view === 'app' ? location.app : null;
}

export function hatagoesScreenPath(screen: HatagoesCatalogEntry): string {
	if (!screen.tab) return screen.path;
	const url = new URL(screen.path, 'https://hatagoes.invalid');
	url.searchParams.set('tab', screen.tab);
	return `${url.pathname}${url.search}${url.hash}`;
}

export function hatagoesTab(path: string): string | undefined {
	if (path.split(/[?#]/u, 1)[0] === '/hatafeed/beta') return 'beta';
	const url = new URL(path, 'https://hatagoes.invalid');
	const tab = url.searchParams.get('tab');
	if (tab !== null) return tab;
	if (url.pathname === '/hatask') {
		const notice = url.searchParams.get('notice');
		if (notice === 'calendar') return 'cal';
		if (notice === 'mood') return 'mood';
		if (notice === 'todo') return 'todo';
	}
	return undefined;
}

/** Filters and detail IDs do not change the screen selected in the app capsule. */
export function isHatagoesCurrentScreen(screen: HatagoesCatalogEntry, path: string): boolean {
	if (screen.action || hatagoesAppForPath(path) !== screen.app) return false;
	const targetPath = hatagoesScreenPath(screen);
	const target = new URL(targetPath, 'https://hatagoes.invalid');
	const current = new URL(path, 'https://hatagoes.invalid');
	const appRoot = `/${screen.app}`;
	const rootOrBeta = (pathname: string) => pathname === appRoot || screen.app === 'hatafeed' && pathname === '/hatafeed/beta';
	if (rootOrBeta(target.pathname) && rootOrBeta(current.pathname)) return (hatagoesTab(targetPath) ?? 'home') === (hatagoesTab(path) ?? 'home');
	return target.pathname === current.pathname && [...target.searchParams].every(([key, value]) => current.searchParams.get(key) === value);
}

export function withHatagoesTab(path: string, tab: string): string {
	const url = new URL(path, 'https://hatagoes.invalid');
	url.searchParams.delete('hgKind');
	url.searchParams.delete('hgId');
	if (url.pathname.startsWith('/hatafeed/')) url.pathname = '/hatafeed';
	url.searchParams.set('tab', tab);
	return `${url.pathname}${url.search}${url.hash}`;
}

/** A tab change must not create a second data owner or discard unsaved input. */
export function hatagoesPageKey(path: string): string {
	const url = new URL(path, 'https://hatagoes.invalid');
	if (/^\/hatafeed\/(?:n\/[^/]+|[^/]+)$/u.test(url.pathname)) return '/hatafeed';
	if (url.pathname === '/hatask' || url.pathname === '/hatady' || url.pathname === '/hatafeed') return url.pathname;
	return url.pathname;
}

/** Auxiliary tools get independent routers while each app has one live owner. */
export function hatagoesPaneKey(path: string): string {
	const key = hatagoesPageKey(path);
	return key === '/hatask' || key === '/hatady' || key === '/hatafeed' ? key.slice(1) : `tool:${key}`;
}
