/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 道筋の口（VActions.openRoute）と住所の決まり（設計 4.9・6.5.1・6.5.6）。virtual.vue で 1 つだけ作り、registerActions で口に入れる。
// - openRoute：本物の画面を開く。
//   - よそのサイトは新しいタブで開き、http(s) でないものは開かない。同じサイトの URL は道筋だけにする。
//     既定では本物と同じ外のサイトの警告（utility/warning-external-website.ts）を通す。信頼した住所はそのまま、ほかは警告の窓が開く。
//   - 「/」は焚き火（2F では書斎）へ回る。
//   - アプリの板の住所（PAGE_PATHS）は、輪にその種類の輪のページがあればそこへ回り、なければその種類の臨時のページを開く。
//   - ほかの道筋は、写しのない画面の臨時のページ（kind 'app'。app に住所、名前は読み込み中の字。中の画面の題が来たら rename で替える）。
//   - 回るのは景色（openTemp・goToPage が自分で回る）。ここで重ねて回さない。
//   - 景色が回り出す前（最初の輪が届く前）の頼みは、最後の 1 つを覚えておき、最初の輪が届いたら開く。
//     直接開いたとき（initialPath が「/」でない）もこの形で開く。最初の輪は起動の扉が閉じている間に届くので、扉が開く前に臨時のページが前に出る。
// - 住所：臨時のページで止まっている間だけ、その道筋を出す（replaceState。履歴は積まない。state は保つ。積むのは use-v-history.ts）。
//   - 写しのない画面は中で移った道筋（tempMoved）、写しのあるアプリは種類の住所。
//   - 輪のページで止まったら「/」に戻す。カード・板を開いても住所は変えない（ここは止まったページしか見ない）。
//   - 起動の間（まだどこにも止まっていない）は住所に触らない（直接開いた住所を、開く前に消さない）。
//   - ブラウザの戻るのあとは、use-v-history.ts が syncAddress で合わせ直させる（住所が戻った先の項目のものになるため）。
// - installNavHook：メインのルーターの移り（mainRouter.push）を、道筋の口へ回して取り消す。今と同じ道筋（same）も回す。

import { url as localOrigin } from '@@/js/config.js';
import { ringAnchor } from '../logic/page-ring.js';
import { PAGE_PATHS, pageKindOf } from '../pages.js';
import type { Nirax, RouteDef } from '@/lib/nirax.js';
import type { VFloor, VRingEntry, VWorld } from '../world-types.js';
import { i18n } from '@/i18n.js';
import { hatagoesAddress } from '@/utility/hatagoes-navigation.js';

/** 開く先：同じサイトの道筋（アドレスバーの住所の形）か、よそのサイトの URL */
export type VRouteTarget = { path: string } | { external: string };

/**
 * 頼まれた道筋・URL を、開く先に直す。「/」で始まる道筋はそのまま（ルーターの中の道筋は住所に直す）。
 * 同じサイトの URL は道筋だけにし、よそのサイトの http(s) は外。それ以外（javascript: など）は null
 */
export function normalizeRoute(input: string, origin: string): VRouteTarget | null {
	if (input.startsWith('/') && !input.startsWith('//')) return { path: hatagoesAddress(input) };
	let u: URL;
	try {
		u = new URL(input, origin);
	} catch {
		return null;
	}
	if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
	if (u.origin !== new URL(origin).origin) return { external: u.href };
	return { path: hatagoesAddress(u.pathname + u.search + u.hash) };
}

const pathnameOf = (path: string): string => path.split(/[?#]/u, 1)[0];

/**
 * 本物と同じ外のサイトの警告を通して開く。信頼した住所は警告が何もしない（既定の動きを止めない）ので、ここで新しいタブで開く。
 * 警告の窓を出したときは、開くのは窓の側（断られたら開かない）。警告の部品（窓・設定を読む）は、開くときに読み込む
 */
function openExternalWithWarning(href: string) {
	const ev = new MouseEvent('click', { cancelable: true });
	void import('@/utility/warning-external-website.js')
		.then(({ warningExternalWebsite }) => warningExternalWebsite(ev, href))
		.then(ok => {
			if (ok && !ev.defaultPrevented) window.open(href, '_blank', 'noopener');
		})
		.catch(err => {
			console.error('Failed to open an external link', err);
		});
}

export type VRouteFlow = {
	/** 本物の画面を開く（VActions.openRoute） */
	openRoute(path: string): void;
	/** 臨時のページ（写しのない画面）の名前を、中の画面の題にする */
	rename(uid: string, name: string): void;
	/** 臨時のページの中で道筋が移った（住所の形）。前にあれば住所も移す */
	tempMoved(uid: string, path: string): void;
	/** 住所を今の決まりに合わせ直す（ブラウザの戻るで、住所が前の項目のものに戻ったときなど。use-v-history.ts が呼ぶ） */
	syncAddress(): void;
	dispose(): void;
};

export function createRouteFlow(o: {
	world: Pick<VWorld, 'events' | 'goToPage' | 'openTemp' | 'setRing'>;
	/** 開いたときの道筋（メインのルーターの道筋）。「/」でなければ、景色の最初の輪が届いたあとに開く */
	initialPath?: string | null;
	/** 同じサイトとみなす元（既定は、このサーバーの URL） */
	origin?: string;
	/** 住所を置き換える所（既定は window.history） */
	historyApi?: Pick<History, 'replaceState' | 'state'>;
	/** 今の住所（既定は window.location） */
	locationApi?: Pick<Location, 'pathname' | 'search' | 'hash'>;
	/** よそのサイトを開く（既定は本物と同じ外のサイトの警告を通して、新しいタブ） */
	openExternal?(url: string): void;
}): VRouteFlow {
	const { world } = o;
	const origin = o.origin ?? localOrigin;
	const hist = o.historyApi ?? window.history;
	const loc = o.locationApi ?? window.location;
	const openExternal = o.openExternal ?? openExternalWithWarning;

	let ring: VRingEntry[] = [];
	let floor: VFloor = 1;
	/** 最初の輪が届いたか（景色が回り出したか） */
	let live = false;
	/** 回り出す前に頼まれた、最後の道筋（直接開いた道筋が「/」でなければ、それ） */
	const initial = o.initialPath != null ? normalizeRoute(o.initialPath, origin) : null;
	let pending: string | null = initial != null && 'path' in initial && pathnameOf(initial.path) !== '/' ? initial.path : null;
	/** 止まっているページ（まだどこにも止まっていなければ null） */
	let front: string | null = null;
	/** 臨時のページ（写しのない画面）の中で移った道筋 */
	const tempPaths = new Map<string, string>();
	let disposed = false;

	function openTarget(path: string) {
		if (pathnameOf(path) === '/') {
			world.goToPage(ringAnchor(floor));
			return;
		}
		const kind = pageKindOf(path);
		if (kind != null) {
			const page = ring.find(x => x.kind === kind && !x.temp);
			if (page) world.goToPage(page.uid);
			else world.openTemp({ kind });
			return;
		}
		world.openTemp({ kind: 'app', app: path, name: i18n.ts._hata._uiV.temp.loading });
	}

	function openRoute(input: string) {
		if (disposed) return;
		const target = normalizeRoute(input, origin);
		if (target == null) return;
		if ('external' in target) {
			openExternal(target.external);
			return;
		}
		if (!live) {
			pending = target.path;
			return;
		}
		openTarget(target.path);
	}

	/** 前に出しているページの住所。臨時のページでなければ null */
	function addressOf(uid: string): string | null {
		const entry = ring.find(x => x.uid === uid);
		if (!entry?.temp) return null;
		if (entry.kind === 'app') return tempPaths.get(uid) ?? entry.app ?? null;
		return Object.hasOwn(PAGE_PATHS, entry.kind) ? PAGE_PATHS[entry.kind] : null;
	}

	function syncAddress() {
		if (front == null) return;
		const want = addressOf(front);
		if (want != null) {
			if (want !== loc.pathname + loc.search + loc.hash) hist.replaceState(hist.state, '', want);
		} else if (loc.pathname !== '/') {
			hist.replaceState(hist.state, '', '/');
		}
	}

	const offs = [
		world.events.on('ringChanged', p => {
			ring = p.ring;
			floor = p.floor;
			for (const uid of [...tempPaths.keys()]) if (!ring.some(x => x.uid === uid)) tempPaths.delete(uid);
			if (!live) {
				live = true;
				// 景色の知らせの最中には輪を変えない（ほかの受け手がこの輪を受け取り終えてから開く）
				if (pending != null) {
					queueMicrotask(() => {
						const path = pending;
						pending = null;
						if (!disposed && path != null) openTarget(path);
					});
				}
			}
			syncAddress();
		}),
		world.events.on('pageSettled', ({ uid }) => {
			front = uid;
			syncAddress();
		}),
	];

	return {
		openRoute,
		rename(uid, name) {
			if (disposed || !name) return;
			const entry = ring.find(x => x.uid === uid);
			if (!entry?.temp || entry.kind !== 'app' || entry.name === name) return;
			world.setRing(floor, ring.map(x => (x.uid === uid ? { ...x, name } : { ...x })));
		},
		tempMoved(uid, path) {
			if (disposed) return;
			tempPaths.set(uid, path);
			if (uid === front) syncAddress();
		},
		syncAddress() {
			if (!disposed) syncAddress();
		},
		dispose() {
			disposed = true;
			pending = null;
			for (const off of offs) off();
		},
	};
}

type HookedRouter = Pick<Nirax<RouteDef[]>, 'navHook' | 'getCurrentFullPath' | 'addListener' | 'removeListener'>;

/**
 * メインのルーターの移り（push）を、道筋の口へ回して取り消す（ルーターは動かさない）。
 * 今と同じ道筋への移りはルーターが navHook を呼ばずに same を出すので、それも回す（直接開いた /@someone を閉じたあと、同じ人をもう一度開くなど）。
 * 返す関数で、前の navHook に戻す（hatasaba-deck.vue と同じ形）
 */
export function installNavHook(router: HookedRouter, onRoute: (path: string) => void): () => void {
	const prev = router.navHook;
	router.navHook = path => {
		onRoute(hatagoesAddress(path));
		return true;
	};
	const onSame = () => onRoute(hatagoesAddress(router.getCurrentFullPath()));
	router.addListener('same', onSame);
	return () => {
		router.navHook = prev;
		router.removeListener('same', onSame);
	};
}
