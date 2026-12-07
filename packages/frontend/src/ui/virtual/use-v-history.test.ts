/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ブラウザの戻る（Android の戻るも）の順（use-v-history.ts。設計 6.5.6）を、偽の景色の知らせ・偽の層・手で作ったブラウザの履歴で確かめる。
// 偽の履歴は本物と同じく、戻す・進むは次の流し（setTimeout）で popstate を出し、基より前へ戻ったら「サイトを出た」とする。
// 本体の router.ts と同じく、UI V より先に popstate を聞いて state を {} に書き替える受け手も置ける。
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createEmitter } from './world-events.js';
import { V_HISTORY_MARK, useVHistory } from './use-v-history.js';
import type { Mock } from 'vitest';
import type { VEscChange } from './esc.js';
import type { VBoardNav, VHistory } from './use-v-history.js';
import type { VEmitter, VFloor, VRingEntry, VWorldEvents } from './world-types.js';

const RING: VRingEntry[] = [{ uid: 'fire', kind: 'fire' }, { uid: 'cal', kind: 'cal' }, { uid: 'tmp-1', kind: 'app', temp: true, app: '/@alice', from: 'fire' }];
const RING_UPPER: VRingEntry[] = [{ uid: 'study', kind: 'study' }, { uid: 'hatady', kind: 'hatady' }];

type Entry = { state: unknown; url: string };

/** 手で作ったブラウザの履歴（同じ文書の項目だけ。0 番の前はよそのサイト） */
class FakeBrowser {
	public entries: Entry[] = [{ state: null, url: '/' }];
	public index = 0;
	/** 基より前へ戻った（サイトを出た） */
	public left = false;
	public readonly win = new EventTarget();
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
				this.entries.push({ state: structuredClone(state), url: url != null ? String(url) : this.current.url });
				this.index++;
			}),
			replaceState: vi.fn((state: unknown, _unused: string, url?: string | URL | null) => {
				this.entries[this.index] = { state: structuredClone(state), url: url != null ? String(url) : this.current.url };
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

	private traverse(delta: number) {
		const to = this.index + delta;
		if (to < 0) {
			this.left = true;
			return;
		}
		if (to >= this.entries.length) return;
		this.index = to;
		const ev = new Event('popstate') as PopStateEvent;
		Object.defineProperty(ev, 'state', { value: structuredClone(this.current.state) });
		this.win.dispatchEvent(ev);
	}
}

/** 層の積み重ねの偽物（esc.ts の escStack と同じ口）。onEsc は Esc・戻るで呼ばれ、閉じたら drop(id) する（escStack の open・close にあたるのが add・drop） */
function createLayers() {
	const items: Array<{ id: string; onEsc: () => void }> = [];
	const watchers = new Set<(c: VEscChange) => void>();
	const notify = (c: VEscChange) => { for (const fn of [...watchers]) fn(c); };
	const layers = {
		add(id: string, onEsc?: () => void) {
			const at = items.findIndex(x => x.id === id);
			if (at >= 0) items.splice(at, 1);
			items.push({ id, onEsc: onEsc ?? (() => layers.drop(id)) });
			if (at < 0) notify({ type: 'open', id });
		},
		drop(id: string) {
			const at = items.findIndex(x => x.id === id);
			if (at < 0) return;
			items.splice(at, 1);
			notify({ type: 'close', id });
		},
		handle() {
			if (items.length === 0) return false;
			items[items.length - 1].onEsc();
			return true;
		},
		get size() {
			return items.length;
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

/** 景色の知らせ：輪が届いた（起動・階に着いた） */
const ringed = (ring: VRingEntry[] = RING, floor: VFloor = 1, index = 0) => world.events.emit('ringChanged', { floor, ring, index });
/** 景色の知らせ：そのページへ向かった（止まったも同じページ） */
const goTo = (uid: string) => world.events.emit('pageChanged', { uid, index: 0, targetUid: uid, targetIndex: 0 });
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
