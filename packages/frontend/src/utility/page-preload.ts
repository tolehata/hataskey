/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ページの部品を、開く前に読み始める。
// - 押した時点（preloadPage）: 行き先の部品と、その中で遅れて読む 2 段目の部品を並べて読む。
// - 手すきのとき（schedulePagePreload）: 軽いページだけを 1 つずつ読む。
// ルートの表（router.definition.ts）はここから読まず、あちらから登録してもらう。MkA がこのファイルを読むので、循環させない。

import { Nirax } from '@/lib/nirax.js';
import type { Component } from 'vue';
import type { PathResolvedResult, RouteDef } from '@/lib/nirax.js';

type PageLoader = () => Promise<unknown>;

const pageLoaders = new WeakMap<Component, PageLoader>();
/** 読み始めた loader。失敗した物は外し、次に押したときにもう一度試す */
const started = new WeakSet<PageLoader>();
let routes: RouteDef[] = [];
let resolver: Nirax<RouteDef[]> | null = null;

/** router.definition.ts の page() が、部品と loader の対応を登録する */
export function registerPageLoader(component: Component, loader: PageLoader): void {
	pageLoaders.set(component, loader);
}

/** router.definition.ts が、ルートの表を登録する */
export function registerPageRoutes(definition: RouteDef[]): void {
	routes = definition;
	resolver = null;
}

const loadSettingsHub: PageLoader = () => import('@/pages/settings-hub/entry.vue');
const loadUserHome: PageLoader = () => import('@/pages/user/home.vue');
const loadUserTimeline: PageLoader = () => import('@/pages/user/index.timeline.vue');

/** ページの部品の中で、遅れて読まれる 2 段目の部品（鍵はルートの path） */
const secondStage = new Map<string, (props: PathResolvedResult['props']) => PageLoader[]>([
	['/settings', () => [loadSettingsHub]],
	['/@:acct/:page?', props => ['home', 'events', undefined].includes(props.get('page') as string | undefined) ? [loadUserHome, loadUserTimeline] : []],
]);

function resolvePage(path: string, redirects = 0): PathResolvedResult | null {
	if (routes.length === 0) return null;
	resolver ??= new Nirax<RouteDef[]>(routes, '/', true, {});
	const found = resolver.resolve(path);
	for (let current = found ?? undefined; current != null; current = current.child) {
		if (!('redirect' in current.route)) continue;
		if (redirects >= 5) return null;
		const { redirect } = current.route;
		return resolvePage(typeof redirect === 'function' ? redirect(current.props) : redirect, redirects + 1);
	}
	return found;
}

/**
 * Hatask・Hatady・HataFeed は、メインのルーターでは Hatask の殻（/hatagoes）で開き、中の画面は殻の中の別のルーターが読む（hatagoes-navigation.ts の hatagoesInternalPath）。
 * 殻と中の画面の両方の道筋を返す
 */
function pagesOf(path: string): string[] {
	const [, base, search] = /^([^?#]*)(?:\?([^#]*))?/u.exec(path) ?? [];
	if (!/^\/(?:hatagoes|hatask|hatady|hatafeed(?:\/.*)?)$/u.test(base)) return [path];
	const view = base === '/hatask' || base === '/hatagoes' ? new URLSearchParams(search).get('view') : null;
	if (view != null && view !== 'home') return view.startsWith('/') && !view.startsWith('//') ? ['/hatagoes', view] : ['/hatagoes'];
	return ['/hatagoes', base === '/hatagoes' ? '/hatask' : path];
}

function loadersFor(path: string): PageLoader[] {
	const loaders: PageLoader[] = [];
	for (const page of pagesOf(path)) {
		const found = resolvePage(page);
		// 見つからない道筋（最後の受け皿）は、アプリの外へ移るので読まない
		if (found == null || found.route.path === '/:(*)') continue;
		// 新しい設定画面は、子のページの部品を使わない
		for (let current: PathResolvedResult | undefined = found; current != null; current = found.route.path === '/settings' ? undefined : current.child) {
			const loader = 'component' in current.route ? pageLoaders.get(current.route.component) : undefined;
			if (loader != null) loaders.push(loader);
		}
		loaders.push(...secondStage.get(found.route.path)?.(found.props) ?? []);
	}
	return loaders;
}

async function loadPage(path: string): Promise<void> {
	await Promise.all(loadersFor(path).filter(loader => !started.has(loader)).map(async loader => {
		started.add(loader);
		try {
			await loader();
		} catch {
			// 本当に開いたときに、そちらの経路でエラーを出す
			started.delete(loader);
		}
	}));
}

/** その道筋のページの部品を読み始める。2 回目は何もしない。例外も、未処理の失敗も出さない */
export function preloadPage(path: string): void {
	void loadPage(path).catch(() => { /* 先読みの失敗は、開くときの動きに影響させない */ });
}

//#region 手すきの先読み
/** 手すきに読むのは軽いページだけ。設定と Hatask は大きく、読んだ時点の評価が重いので、押したときだけにする */
const IDLE_PAGES = ['/my/notifications', '/notes/_', '/@_'];
const SETTLE_MS = 5000;
/** 最後の操作から、これだけ経つまでは読まない */
const QUIET_MS = 1500;
const ACTIVITY_EVENTS = ['scroll', 'wheel', 'touchmove', 'pointerdown', 'keydown', 'input', 'compositionupdate'] as const;

function savesData(): boolean {
	const { connection } = window.navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } };
	return connection?.saveData === true || ['slow-2g', '2g', '3g'].includes(connection?.effectiveType ?? '');
}

/** 起動が落ち着いたあと、よく開く軽いページを手すきに 1 つずつ読む。回線の節約時は何もしない。戻り値は取り消し */
export function schedulePagePreload(): () => void {
	if (savesData()) return () => {};
	const queue = [...IDLE_PAGES];
	let stopped = false;
	let timer: number | null = null;
	let idle: number | null = null;
	let lastActiveAt = Date.now();
	const markActive = () => { lastActiveAt = Date.now(); };
	for (const type of ACTIVITY_EVENTS) window.addEventListener(type, markActive, { capture: true, passive: true });

	function stop(): void {
		if (stopped) return;
		stopped = true;
		if (timer != null) window.clearTimeout(timer);
		// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- Safari には無い
		if (idle != null) window.cancelIdleCallback?.(idle);
		for (const type of ACTIVITY_EVENTS) window.removeEventListener(type, markActive, { capture: true });
	}

	function wait(ms: number): void {
		timer = window.setTimeout(check, ms);
	}

	function check(): void {
		timer = null;
		if (savesData()) { // 途中で回線が変わることもある
			stop();
		} else if (window.document.hidden || window.document.readyState !== 'complete' || !window.navigator.onLine) {
			wait(SETTLE_MS);
		} else if (Date.now() - lastActiveAt < QUIET_MS) {
			wait(QUIET_MS);
		// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- Safari には無い
		} else if (window.requestIdleCallback == null) {
			void loadNext();
		} else {
			idle = window.requestIdleCallback(() => {
				idle = null;
				void loadNext();
			});
		}
	}

	async function loadNext(): Promise<void> {
		if (stopped) return;
		if (Date.now() - lastActiveAt < QUIET_MS) {
			wait(QUIET_MS);
			return;
		}
		const path = queue.shift();
		if (path != null) await loadPage(path).catch(() => {});
		// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- 読んでいる間に取り消されることがある
		if (stopped) return;
		if (queue.length === 0) stop();
		else wait(QUIET_MS);
	}

	wait(SETTLE_MS);
	return stop;
}
//#endregion
