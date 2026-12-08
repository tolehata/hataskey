/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ブラウザの戻る（Android の戻るも）の順（use-v-history.ts。設計 6.5.6）を、偽の景色の知らせ・偽の層・手で作ったブラウザの履歴で確かめる。
// 偽の履歴は本物と同じく、戻す・進むは次の流し（setTimeout）で popstate を出し、基より前へ戻ったら「サイトを出た」とする。
// 本体の router.ts と同じく、UI V より先に popstate を聞いて state を {} に書き替える受け手も置ける。
// 読み直し（項目はそのまま、新しい UI V を作る）・ほかのサイトの項目・別の文書の項目（そこへ移ると読み込み直し）も作れる。
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createEmitter } from './world-events.js';
import { V_HISTORY_MARK, useVHistory } from './use-v-history.js';
import type { Mock } from 'vitest';
import type { VEscChange } from './esc.js';
import type { VBoardNav, VHistory } from './use-v-history.js';
import type { VEmitter, VFloor, VRingEntry, VWorldEvents } from './world-types.js';

const RING: VRingEntry[] = [{ uid: 'fire', kind: 'fire' }, { uid: 'cal', kind: 'cal' }, { uid: 'tmp-1', kind: 'app', temp: true, app: '/@alice', from: 'fire' }];
const RING_UPPER: VRingEntry[] = [{ uid: 'study', kind: 'study' }, { uid: 'hatady', kind: 'hatady' }];

/** 履歴の項目。doc は文書（違う文書へ移ると popstate ではなく読み込み直し）、other はほかのサイト */
type Entry = { state: unknown; url: string; doc?: number; other?: boolean };

/** 手で作ったブラウザの履歴（同じ文書の項目だけ。0 番の前はよそのサイト） */
class FakeBrowser {
	public entries: Entry[] = [{ state: null, url: '/' }];
	public index = 0;
	/** 基より前へ戻った・ほかのサイトの項目へ移った（サイトを出た） */
	public left = false;
	/** 別の文書の項目へ移って読み込み直した数 */
	public loads = 0;
	/** 読み込み直したとき（新しい UI V を作るのは試しの側） */
	public onLoad: (() => void) | null = null;
	/** popstate を出す窓（読み直すと作り直す。前の読み込みの UI V はもう聞かない） */
	public win = new EventTarget();
	private nextDoc = 100;
	/** 戻す・進む（使う人の戻るも UI V の戻しも、ここを通る）。本物と同じく次の流しで popstate を出す */
	public readonly go = vi.fn((delta: number) => {
		window.setTimeout(() => this.traverse(delta), 0);
	});
	public readonly api: { readonly state: unknown; pushState: Mock<(state: unknown, unused: string, url?: string | URL | null) => void>; replaceState: Mock<(state: unknown, unused: string, url?: string | URL | null) => void>; go: Mock<(delta: number) => void> };

	constructor() {
		const current = () => this.current;
		this.api = {
			get state() {
				return current().state;
			},
			pushState: vi.fn((state: unknown, _unused: string, url?: string | URL | null) => {
				this.entries.splice(this.index + 1);
				this.entries.push({ state: structuredClone(state), url: url != null ? String(url) : this.current.url, doc: this.current.doc });
				this.index++;
			}),
			replaceState: vi.fn((state: unknown, _unused: string, url?: string | URL | null) => {
				this.entries[this.index] = { ...this.current, state: structuredClone(state), url: url != null ? String(url) : this.current.url };
			}),
			go: this.go,
		};
	}

	public get current(): Entry {
		return this.entries[this.index];
	}

	/** 使う人が押した戻る */
	public back() {
		this.go(-1);
	}

	public forward() {
		this.go(1);
	}

	/**
	 * 読み直す（項目と state はそのまま）。cross なら、読み直した項目だけを新しい文書にする
	 * （Chrome の形。ほかの項目へ戻ると読み込み直しになる）。そうでなければ、同じ文書のまま（ほかの項目へは popstate）
	 */
	public reload(cross = false) {
		if (cross) this.entries[this.index] = { ...this.current, doc: this.nextDoc++ };
		this.win = new EventTarget();
	}

	private traverse(delta: number) {
		const to = this.index + delta;
		if (to < 0) {
			this.left = true;
			return;
		}
		if (to >= this.entries.length) return;
		const fromDoc = this.current.doc ?? 0;
		this.index = to;
		if (this.current.other) {
			this.left = true;
			return;
		}
		if ((this.current.doc ?? 0) !== fromDoc) {
			this.loads++;
			this.win = new EventTarget();
			this.onLoad?.();
			return;
		}
		const ev = new Event('popstate') as PopStateEvent;
		Object.defineProperty(ev, 'state', { value: structuredClone(this.current.state) });
		this.win.dispatchEvent(ev);
	}
}

/** 層の積み重ねの偽物（esc.ts の escStack と同じ口）。onEsc は Esc・戻るで呼ばれ、閉じたら drop(id) する（escStack の open・close にあたるのが add・drop） */
function createLayers() {
	const items: Array<{ id: string; onEsc: () => void; history: boolean }> = [];
	const watchers = new Set<(c: VEscChange) => void>();
	const notify = (c: VEscChange) => { for (const fn of [...watchers]) fn(c); };
	const layers = {
		add(id: string, onEsc?: () => void, o: { history?: boolean } = {}) {
			const at = items.findIndex(x => x.id === id);
			if (at >= 0) items.splice(at, 1);
			items.push({ id, onEsc: onEsc ?? (() => layers.drop(id)), history: o.history !== false });
			if (at < 0) notify({ type: 'open', id });
		},
		drop(id: string) {
			const at = items.findIndex(x => x.id === id);
			if (at < 0) return;
			items.splice(at, 1);
			notify({ type: 'close', id });
		},
		handle(o: { editable?: boolean; history?: boolean } = {}) {
			const pick = o.history ? items.filter(x => x.history) : items;
			if (pick.length === 0) return false;
			pick[pick.length - 1].onEsc();
			return true;
		},
		get size() {
			return items.length;
		},
		get historySize() {
			return items.filter(x => x.history).length;
		},
		ids: () => items.map(x => x.id),
		onChange(fn: (c: VEscChange) => void) {
			watchers.add(fn);
			return () => { watchers.delete(fn); };
		},
	};
	return layers;
}

/** 板の口の偽物（steps 回だけ戻れる） */
function fakeBoard(steps = 0): VBoardNav & { steps: number; goBack: Mock<() => void> } {
	const nav = {
		steps,
		canGoBack: () => nav.steps > 0,
		goBack: vi.fn(() => { nav.steps--; }),
	};
	return nav;
}

let browser: FakeBrowser;
let world: { events: VEmitter<VWorldEvents>; goToPage: Mock<(uid: string) => boolean> };
let layers: ReturnType<typeof createLayers>;
let boards: Map<string, VBoardNav>;
let syncAddress: Mock<() => void>;
let made: VHistory[];

function setup() {
	const h = useVHistory({
		world,
		board: uid => boards.get(uid) ?? null,
		syncAddress,
		esc: layers,
		historyApi: browser.api,
		target: browser.win,
	});
	made.push(h);
	return h;
}

/** 新しい読み込みの UI V を作る（景色・層・板も新しくする）。前の読み込みの UI V は聞くのをやめる（印は消さない） */
function restart() {
	const old = made.splice(0);
	world = { events: createEmitter<VWorldEvents>(), goToPage: vi.fn(() => true) };
	layers = createLayers();
	boards = new Map();
	syncAddress = vi.fn();
	const h = setup();
	for (const x of old) x.dispose();
	return h;
}

/** 読み直す（cross は Chrome の形。FakeBrowser.reload） */
function reload(cross = false) {
	browser.reload(cross);
	return restart();
}

/** ほかのサイトから UI V へ来た（0 番がほかのサイト、1 番が UI V に着いた項目） */
function fromOtherSite() {
	browser.entries = [{ state: null, url: 'https://other.example/', other: true, doc: -1 }, { state: null, url: '/', doc: 1 }];
	browser.index = 1;
}

/** 景色の知らせ：輪が届いた（起動・階に着いた） */
const ringed = (ring: VRingEntry[] = RING, floor: VFloor = 1, index = 0) => world.events.emit('ringChanged', { floor, ring, index });
/** 景色の知らせ：そのページへ向かい、そこで止まった */
const goTo = (uid: string) => {
	world.events.emit('pageChanged', { uid, index: 0, targetUid: uid, targetIndex: 0 });
	world.events.emit('pageSettled', { uid });
};
/** 景色の知らせ：なぞっている途中で、行き先のページが替わった（まだ止まっていない） */
const swipeTo = (uid: string) => world.events.emit('pageChanged', { uid, index: 0, targetUid: uid, targetIndex: 0 });
/** 偽の履歴の流し（popstate）と microtask を流しきる */
const flush = async () => {
	for (let i = 0; i < 6; i++) await new Promise<void>(r => window.setTimeout(r, 0));
};
/** 今の項目の印の深さ（印がなければ null） */
const depthOf = (entry: Entry) => ((entry.state as Record<string, { d: number } | undefined> | null)?.[V_HISTORY_MARK]?.d ?? null);

beforeEach(() => {
	browser = new FakeBrowser();
	world = { events: createEmitter<VWorldEvents>(), goToPage: vi.fn(() => true) };
	layers = createLayers();
	boards = new Map();
	syncAddress = vi.fn();
	made = [];
});
afterEach(() => {
	for (const h of made.splice(0)) h.dispose();
});

describe('層（escStack）ごとに履歴を積む', () => {
	test('作ったときの項目に深さ 0 の印を付ける（住所はそのまま。ほかの state も残す）', () => {
		browser.entries[0] = { state: { kept: 1 }, url: '/@alice' };
		setup();
		expect(browser.entries).toHaveLength(1);
		expect(browser.current.url).toBe('/@alice');
		expect(depthOf(browser.current)).toBe(0);
		expect((browser.current.state as Record<string, unknown>).kept).toBe(1);
	});

	test('層を開くと 1 つ積み（住所はその時のまま）、戻るでいちばん上を閉じる', async () => {
		setup();
		ringed();
		browser.current.url = '/x';
		layers.add('a');
		await flush();
		expect(browser.entries).toHaveLength(2);
		expect(depthOf(browser.current)).toBe(1);
		expect(browser.current.url).toBe('/x');
		browser.back();
		await flush();
		expect(layers.size).toBe(0);
		expect(browser.index).toBe(0);
		expect(browser.go).toHaveBeenCalledTimes(1);
		expect(browser.left).toBe(false);
	});

	test('×（戻る以外）で閉じたら 1 つ戻し、その popstate では何も閉じない', async () => {
		setup();
		ringed();
		const a = vi.fn(() => layers.drop('a'));
		layers.add('a', a);
		layers.add('b');
		await flush();
		expect(browser.index).toBe(2);
		layers.drop('b');
		await flush();
		expect(browser.go).toHaveBeenCalledExactlyOnceWith(-1);
		expect(browser.index).toBe(1);
		expect(a).not.toHaveBeenCalled();
		expect(layers.ids()).toEqual(['a']);
	});

	test('2 つ開いて、戻る 2 回で上から順に閉じる', async () => {
		setup();
		ringed();
		layers.add('a');
		layers.add('b');
		await flush();
		browser.back();
		await flush();
		expect(layers.ids()).toEqual(['a']);
		browser.back();
		await flush();
		expect(layers.ids()).toEqual([]);
		expect(browser.index).toBe(0);
		expect(browser.left).toBe(false);
	});

	test('同じコマで続けて閉じても、数で合わせて 1 度にまとめて戻す。開け閉め（入れ替え）は積み直さない', async () => {
		setup();
		ringed();
		layers.add('a');
		layers.add('b');
		await flush();
		layers.drop('b');
		layers.drop('a');
		await flush();
		expect(browser.go).toHaveBeenCalledExactlyOnceWith(-2);
		expect(browser.index).toBe(0);
		layers.add('a');
		await flush();
		layers.drop('a');
		layers.add('c');
		await flush();
		expect(browser.index).toBe(1);
		expect(browser.go).toHaveBeenCalledTimes(1);
		expect(browser.api.pushState).toHaveBeenCalledTimes(3);
	});

	test('戻るで閉じなかった層（板の中の 2 段目を閉じただけ）は、開いたまま 1 つ積み直す', async () => {
		setup();
		ringed();
		let inner = true;
		layers.add('sheet', () => {
			if (inner) inner = false;
			else layers.drop('sheet');
		});
		await flush();
		browser.back();
		await flush();
		expect(layers.ids()).toEqual(['sheet']);
		expect(browser.index).toBe(1);
		browser.back();
		await flush();
		expect(layers.ids()).toEqual([]);
		expect(browser.index).toBe(0);
	});
});

describe('本体の popstate の受け手（router.ts）との合わせ方', () => {
	test('先に走った受け手が state を {} にしても、印は event.state から読み、処理のあとで印を書き戻して住所を合わせ直す', async () => {
		// router.ts と同じく、UI V より先に popstate を聞き、メインのルーターの replace で state を空にする
		browser.win.addEventListener('popstate', () => browser.api.replaceState({}, '', browser.current.url));
		setup();
		ringed();
		layers.add('a');
		layers.add('b');
		await flush();
		browser.back();
		await flush();
		expect(layers.ids()).toEqual(['a']);
		expect(depthOf(browser.current)).toBe(1);
		expect(syncAddress).toHaveBeenCalledTimes(1);
		browser.back();
		await flush();
		expect(layers.ids()).toEqual([]);
		expect(depthOf(browser.current)).toBe(0);
	});
});

describe('層がなければ、前の板の中で 1 つ前へ', () => {
	test('板の中で移るたびに 1 つ積み、戻るでその板の goBack。戻りきったら焚き火へ', async () => {
		const board = fakeBoard();
		boards.set('tmp-1', board);
		setup();
		ringed();
		goTo('tmp-1');
		await flush();
		expect(browser.index).toBe(1);
		board.steps = 2;
		made[0].moved('tmp-1');
		made[0].moved('tmp-1');
		expect(browser.index).toBe(3);
		browser.back();
		await flush();
		expect(board.goBack).toHaveBeenCalledTimes(1);
		expect(world.goToPage).not.toHaveBeenCalled();
		browser.back();
		await flush();
		expect(board.goBack).toHaveBeenCalledTimes(2);
		expect(browser.index).toBe(1);
		browser.back();
		await flush();
		expect(board.goBack).toHaveBeenCalledTimes(2);
		expect(world.goToPage).toHaveBeenCalledExactlyOnceWith('fire');
		expect(browser.index).toBe(0);
	});

	test('前でない板の移りは積まない', async () => {
		setup();
		ringed();
		goTo('cal');
		await flush();
		made[0].moved('tmp-1');
		expect(browser.index).toBe(1);
	});

	test('焚き火に戻ったら積んだ分を下ろし、また離れて戻れる板へ来たら、戻れる間は戻るが届く', async () => {
		const board = fakeBoard();
		boards.set('tmp-1', board);
		setup();
		ringed();
		goTo('tmp-1');
		await flush();
		board.steps = 2;
		made[0].moved('tmp-1');
		made[0].moved('tmp-1');
		goTo('fire');
		await flush();
		expect(browser.index).toBe(0);
		goTo('tmp-1');
		await flush();
		expect(browser.index).toBe(1);
		browser.back();
		await flush();
		browser.back();
		await flush();
		expect(board.goBack).toHaveBeenCalledTimes(2);
		expect(world.goToPage).not.toHaveBeenCalled();
		expect(browser.index).toBe(1);
		browser.back();
		await flush();
		expect(world.goToPage).toHaveBeenCalledExactlyOnceWith('fire');
		expect(browser.left).toBe(false);
	});

	test('層があれば、板より先に層を閉じる', async () => {
		const board = fakeBoard(1);
		boards.set('tmp-1', board);
		setup();
		ringed();
		goTo('tmp-1');
		layers.add('a');
		await flush();
		browser.back();
		await flush();
		expect(layers.size).toBe(0);
		expect(board.goBack).not.toHaveBeenCalled();
	});
});

describe('積む数を減らす（B-I1・台帳 553・555 行）', () => {
	test('pushState が投げても深さを数えず（少なめに数える）、あとの戻しで基を越えない', async () => {
		setup();
		ringed();
		layers.add('a');
		await flush();
		expect(browser.index).toBe(1);
		browser.api.pushState.mockImplementationOnce(() => {
			throw new DOMException('Attempt to use history.pushState() more than 100 times per 10 seconds', 'SecurityError');
		});
		layers.add('b');
		await flush();
		expect(browser.index).toBe(1);
		layers.drop('b');
		layers.drop('a');
		await flush();
		expect(browser.go).toHaveBeenCalledExactlyOnceWith(-1);
		expect(browser.index).toBe(0);
		expect(browser.left).toBe(false);
	});

	test('焚き火のまわりをなぞる間（止まる前）は、ページが替わっても積まず戻さない。離れて止まったら 1 つ積む', async () => {
		setup();
		ringed();
		for (const uid of ['cal', 'fire', 'tmp-1', 'fire', 'cal']) swipeTo(uid);
		await flush();
		expect(browser.api.pushState).not.toHaveBeenCalled();
		expect(browser.go).not.toHaveBeenCalled();
		world.events.emit('pageSettled', { uid: 'cal' });
		await flush();
		expect(browser.api.pushState).toHaveBeenCalledTimes(1);
		expect(browser.index).toBe(1);
		// 焚き火を通らずにほかのページへ移っても、積み直さない
		swipeTo('tmp-1');
		world.events.emit('pageSettled', { uid: 'tmp-1' });
		await flush();
		expect(browser.api.pushState).toHaveBeenCalledTimes(1);
		// 焚き火へ向かったら下ろす
		swipeTo('fire');
		await flush();
		expect(browser.go).toHaveBeenCalledExactlyOnceWith(-1);
		expect(browser.index).toBe(0);
	});

	test('数えない層（乗せて広げたカプセル）は積まず、戻るでも閉じない', async () => {
		setup();
		ringed();
		layers.add('hover', undefined, { history: false });
		await flush();
		expect(browser.api.pushState).not.toHaveBeenCalled();
		goTo('cal');
		await flush();
		expect(browser.index).toBe(1);
		browser.back();
		await flush();
		// 戻るは焚き火へ（乗せて広げた層は、離れれば自分で閉じる）
		expect(world.goToPage).toHaveBeenCalledExactlyOnceWith('fire');
		expect(layers.ids()).toEqual(['hover']);
		layers.drop('hover');
		await flush();
		// go は使う人の戻る（browser.back）の 1 回だけ。閉じても下ろさない
		expect(browser.go).toHaveBeenCalledTimes(1);
		expect(browser.index).toBe(0);
		expect(browser.api.pushState).toHaveBeenCalledTimes(1);
	});

	test('数えない層が上に重なっていても、戻るは数える層（そのうちいちばん新しいもの）を閉じる', async () => {
		setup();
		ringed();
		layers.add('sheet');
		await flush();
		expect(browser.index).toBe(1);
		layers.add('hover', undefined, { history: false });
		await flush();
		browser.back();
		await flush();
		expect(layers.ids()).toEqual(['hover']);
		expect(browser.index).toBe(0);
		expect(browser.api.pushState).toHaveBeenCalledTimes(1);
		expect(browser.left).toBe(false);
	});
});

describe('層がなく、板も最初の道筋なら、焚き火へ回る', () => {
	test('焚き火から離れたら 1 つ積み、戻るで焚き火へ（板は戻れない）', async () => {
		boards.set('cal', fakeBoard());
		setup();
		ringed();
		goTo('cal');
		await flush();
		expect(browser.index).toBe(1);
		browser.back();
		await flush();
		expect(world.goToPage).toHaveBeenCalledExactlyOnceWith('fire');
		expect(browser.index).toBe(0);
		// 景色が焚き火へ回り始めても、積み直さない
		goTo('fire');
		await flush();
		expect(browser.api.pushState).toHaveBeenCalledTimes(1);
	});

	test('2F では書斎へ', async () => {
		setup();
		ringed(RING_UPPER, 2);
		goTo('hatady');
		await flush();
		browser.back();
		await flush();
		expect(world.goToPage).toHaveBeenCalledExactlyOnceWith('study');
	});

	test('自分で焚き火へ戻ったら（焚き火へ戻るのカプセル・なぞり）、積んだ分を下ろす', async () => {
		setup();
		ringed();
		goTo('cal');
		await flush();
		goTo('fire');
		await flush();
		expect(browser.go).toHaveBeenCalledExactlyOnceWith(-1);
		expect(browser.index).toBe(0);
		expect(world.goToPage).not.toHaveBeenCalled();
	});

	test('焚き火で戻ると、UI V は何もしない（焚き火へも回さず、そのままサイトを出られる）', async () => {
		setup();
		ringed();
		browser.back();
		await flush();
		expect(browser.left).toBe(true);
		expect(world.goToPage).not.toHaveBeenCalled();
		expect(browser.api.pushState).not.toHaveBeenCalled();
	});

	test('焚き火で戻って同じ文書の前の項目（前の読み込みの履歴など。印がない）へ来ても、何もせず、そこを基にする', async () => {
		browser.entries = [{ state: { [V_HISTORY_MARK]: { s: 'old', d: 1 } }, url: '/@old' }, { state: null, url: '/' }];
		browser.index = 1;
		setup();
		ringed();
		browser.back();
		await flush();
		expect(world.goToPage).not.toHaveBeenCalled();
		expect(depthOf(browser.current)).toBe(0);
		expect(syncAddress).toHaveBeenCalledTimes(1);
		// 基にしたので、層を開いて戻っても、そこまでしか戻らない
		layers.add('a');
		await flush();
		layers.drop('a');
		await flush();
		expect(browser.index).toBe(0);
		expect(browser.left).toBe(false);
	});

	test('起動の扉の向こうで開いた臨時のページ（直接開いたとき）も、離れたので 1 つ積み、戻るで焚き火へ', async () => {
		boards.set('tmp-1', fakeBoard());
		browser.entries[0] = { state: {}, url: '/@alice' };
		setup();
		world.events.emit('rideStarted', { to: 1, boot: true });
		ringed();
		goTo('tmp-1');
		world.events.emit('rideEnded', {});
		await flush();
		expect(browser.index).toBe(1);
		expect(browser.current.url).toBe('/@alice');
		browser.back();
		await flush();
		expect(world.goToPage).toHaveBeenCalledExactlyOnceWith('fire');
	});
});

describe('階の移動中（扉の間）', () => {
	test('層だけ閉じ、板の中も焚き火へも回さない。着いた階の先頭で止まったら、積んだ分を下ろす', async () => {
		const board = fakeBoard(1);
		boards.set('tmp-1', board);
		setup();
		ringed();
		goTo('tmp-1');
		layers.add('a');
		await flush();
		world.events.emit('rideStarted', { to: 2, boot: false });
		browser.back();
		await flush();
		expect(layers.size).toBe(0);
		browser.back();
		await flush();
		expect(board.goBack).not.toHaveBeenCalled();
		expect(world.goToPage).not.toHaveBeenCalled();
		// 輪が作り直され、書斎へ
		ringed(RING_UPPER, 2, 0);
		goTo('study');
		world.events.emit('rideEnded', {});
		await flush();
		expect(browser.index).toBe(0);
		expect(browser.left).toBe(false);
	});
});

describe('進む・印のない項目', () => {
	test('戻ったあとに進んでも、やり直せるものはないので、そこまで戻す', async () => {
		setup();
		ringed();
		layers.add('a');
		await flush();
		browser.back();
		await flush();
		browser.forward();
		await flush();
		expect(layers.size).toBe(0);
		expect(browser.index).toBe(0);
	});

	test('印の消えた項目へ戻ったら、1 つ戻ったとみなす（多く数えてサイトを出ないように）', async () => {
		setup();
		ringed();
		goTo('cal');
		layers.add('a');
		await flush();
		// 深さ 1 の項目の印が、ほかの何かに消された
		browser.entries[1].state = {};
		browser.back();
		await flush();
		expect(layers.size).toBe(0);
		expect(depthOf(browser.current)).toBe(1);
		browser.back();
		await flush();
		expect(world.goToPage).toHaveBeenCalledExactlyOnceWith('fire');
		expect(browser.index).toBe(0);
		expect(browser.left).toBe(false);
	});
});

describe('読み直したあと（前の読み込みが積んだ項目）', () => {
	test('焚き火以外で読み直すと、焚き火での戻る 1 回で、前の読み込みの項目をまとめて飛ばし、UI V の前の項目へ出る（それより前へは出ない）', async () => {
		fromOtherSite();
		setup();
		ringed();
		goTo('cal');
		await flush();
		expect(browser.index).toBe(2);
		reload();
		ringed();
		await flush();
		// 基の上に受けの項目を 1 つ積む（焚き火での戻るを UI V で受けるため）
		expect(browser.index).toBe(3);
		expect(browser.go).not.toHaveBeenCalled();
		browser.back();
		await flush();
		expect(browser.go).toHaveBeenLastCalledWith(-2);
		expect(browser.index).toBe(0);
		expect(browser.left).toBe(true);
		expect(world.goToPage).not.toHaveBeenCalled();
		// 出るときは住所を合わせ直さない（前の項目の住所を一瞬出さない）
		expect(syncAddress).not.toHaveBeenCalled();
	});

	test('続けて読み直しても（層・板の中の移りの分も）、鎖ごと 1 回で飛ばす', async () => {
		fromOtherSite();
		setup();
		ringed();
		goTo('cal');
		await flush();
		reload();
		ringed();
		goTo('cal');
		layers.add('a');
		await flush();
		expect(browser.index).toBe(5);
		reload();
		ringed();
		await flush();
		expect(browser.index).toBe(6);
		browser.back();
		await flush();
		expect(browser.go).toHaveBeenLastCalledWith(-5);
		expect(browser.index).toBe(0);
		expect(browser.left).toBe(true);
	});

	test('読み直しのあとも、層・板・焚き火への戻るの順は同じで、焚き火まで来てから出る', async () => {
		fromOtherSite();
		setup();
		ringed();
		goTo('cal');
		await flush();
		reload();
		ringed();
		goTo('cal');
		layers.add('a');
		await flush();
		browser.back();
		await flush();
		expect(layers.size).toBe(0);
		browser.back();
		await flush();
		expect(world.goToPage).toHaveBeenCalledExactlyOnceWith('fire');
		expect(browser.index).toBe(3);
		expect(browser.left).toBe(false);
		browser.back();
		await flush();
		expect(browser.index).toBe(0);
		expect(browser.left).toBe(true);
	});

	test('読み直した項目だけが新しい文書になるブラウザ（前の項目へは読み込み直し）でも、前の読み込みの項目を読み込まずに出る', async () => {
		fromOtherSite();
		setup();
		ringed();
		goTo('cal');
		await flush();
		reload(true);
		ringed();
		await flush();
		browser.back();
		await flush();
		expect(browser.loads).toBe(0);
		expect(browser.index).toBe(0);
		expect(browser.left).toBe(true);
	});

	test('戻ってから読み直し、進むで前の読み込みの項目へ来ても、外へは出さず、進むと同じくそこまで戻す', async () => {
		fromOtherSite();
		setup();
		ringed();
		goTo('cal');
		await flush();
		browser.back();
		await flush();
		expect(browser.index).toBe(1);
		reload();
		ringed();
		await flush();
		// 基の下に前の読み込みの項目はないので、受けの項目は積まない
		expect(browser.index).toBe(1);
		browser.forward();
		await flush();
		expect(browser.index).toBe(1);
		expect(browser.left).toBe(false);
		expect(world.goToPage).not.toHaveBeenCalled();
		// 焚き火での戻るは、今までどおりブラウザへ（UI V の前の項目へ）
		browser.back();
		await flush();
		expect(browser.index).toBe(0);
		expect(browser.left).toBe(true);
	});

	test('読み込み直しになるブラウザで、進むで前の読み込みの項目へ来たら、そこを基にして留まる（続けて動かさない）', async () => {
		fromOtherSite();
		setup();
		ringed();
		goTo('cal');
		await flush();
		browser.back();
		await flush();
		reload(true);
		ringed();
		await flush();
		browser.onLoad = () => {
			restart();
			ringed();
		};
		browser.forward();
		await flush();
		expect(browser.loads).toBe(1);
		expect(browser.left).toBe(false);
		// 使う人の戻る・進むのほかに、UI V は戻しも進めもしない（受けの項目を積むだけ）
		expect(browser.go).toHaveBeenCalledTimes(2);
		expect(browser.index).toBe(3);
		expect(depthOf(browser.current)).toBe(1);
	});

	test('履歴の一覧から前の読み込みの項目へ飛んだら（基より下）、まとめて飛ばして UI V の前の項目へ出る', async () => {
		fromOtherSite();
		setup();
		ringed();
		goTo('cal');
		await flush();
		reload();
		ringed();
		await flush();
		browser.go(-2);
		await flush();
		expect(browser.go).toHaveBeenLastCalledWith(-1);
		expect(browser.index).toBe(0);
		expect(browser.left).toBe(true);
	});

	test('出た先が同じ文書の項目（UI V の前の、印のない項目）なら、そこでは何もしない。進んで基へ戻ったら、また受けの項目を積む', async () => {
		browser.entries = [{ state: null, url: '/before' }, { state: null, url: '/' }];
		browser.index = 1;
		setup();
		ringed();
		goTo('cal');
		await flush();
		reload();
		ringed();
		await flush();
		browser.back();
		await flush();
		expect(browser.index).toBe(0);
		expect(browser.entries[0].state).toBeNull();
		expect(syncAddress).not.toHaveBeenCalled();
		const pushes = browser.api.pushState.mock.calls.length;
		layers.add('a');
		await flush();
		layers.drop('a');
		await flush();
		expect(browser.api.pushState).toHaveBeenCalledTimes(pushes);
		// 前の読み込みの項目へ進んでも、まだ外
		browser.forward();
		await flush();
		expect(browser.index).toBe(1);
		expect(browser.api.pushState).toHaveBeenCalledTimes(pushes);
		browser.forward();
		await flush();
		expect(syncAddress).toHaveBeenCalledTimes(1);
		expect(browser.index).toBe(3);
		expect(depthOf(browser.current)).toBe(1);
		expect(browser.left).toBe(false);
	});
});

describe('外したら', () => {
	test('popstate を聞かず、層・景色の知らせも見ない。今の項目の印を消す', async () => {
		const h = setup();
		ringed();
		layers.add('a');
		await flush();
		h.dispose();
		expect(browser.current.state).toEqual({});
		browser.back();
		await flush();
		expect(layers.size).toBe(1);
		layers.drop('a');
		goTo('cal');
		await flush();
		expect(browser.go).toHaveBeenCalledTimes(1);
		expect(browser.api.pushState).toHaveBeenCalledTimes(1);
	});
});
