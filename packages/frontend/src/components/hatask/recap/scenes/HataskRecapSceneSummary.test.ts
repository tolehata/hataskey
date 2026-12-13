/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import type { Component } from 'vue';
import HataskRecapSceneSummary from './HataskRecapSceneSummary.vue';
import { HATASK_RECAP_SCENE_COMPONENTS, HATASK_RECAP_SCENE_TONES } from './index.js';
import type { HataskRecapSceneContext } from './index.js';
import { createHataskRecapTimeline } from '@/utility/hatask-recap-timeline.js';
import type { HataskRecapResult } from '@/utility/hatask-recap.js';
import { HATASK_RECAP_SCENE_IDS } from '@/utility/hatask-recap.js';
import type { HataskRecapCardModel } from '@/utility/hatask-recap-card.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';

// 投稿・保存の行き先（ドライブ・投稿欄・知らせ）と、canvas に描く所だけを差しかえる。描く中身（hataskRecapCardModel）は本物
const { upload, post, toast, render, UploadAbortedError } = vi.hoisted(() => ({
	upload: vi.fn(), post: vi.fn(), toast: vi.fn(), render: vi.fn(),
	UploadAbortedError: class UploadAbortedError extends Error {},
}));
vi.mock('@/i18n.js', async () => ({ i18n: (await import('@/utility/hatask-test-i18n.js')).createTestHataskI18n() }));
vi.mock('@/os.js', () => ({ post, toast }));
vi.mock('@/utility/drive.js', () => ({ uploadFile: upload, UploadAbortedError }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { uploadFolder: null } } }));
vi.mock('@/utility/hatask-recap-card.js', async (importOriginal) => ({ ...await importOriginal<typeof import('@/utility/hatask-recap-card.js')>(), renderHataskRecapCard: render }));
// 場面の表を読むと絵文字の部品も読まれるので、ほかの場面の試しと同じく小さな物にする
vi.mock('@/components/MkReactionIcon.vue', async () => {
	const { defineComponent, h: hh } = await import('vue');
	return { default: defineComponent({ props: ['reaction'], setup(props) { return () => hh('img', { 'data-reaction': props.reaction, alt: props.reaction }); } }) };
});

// 数字はどれも 0 でない Recap（ほかの場面の試しと同じ形）
const full: HataskRecapResult = {
	year: 2026,
	createdAt: '2026-12-15T12:04:00.000Z',
	used: 1,
	personal: {
		version: 1,
		year: 2026,
		until: '2026-12-15T12:04:00.000Z',
		registeredAt: '2025-03-01T00:00:00.000Z',
		registeredThisYear: false,
		notes: { total: 1234, renotes: 20, replies: 30, months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 99, 12], hours: Array.from({ length: 24 }, (_, i) => i), weekend: 400 },
		reactions: { given: 50, top: { reaction: ':heart:', count: 9 }, received: 60 },
		utage: { succeeded: 7, failed: 4, blocked: 3 },
		features: [{ key: 'todo', days: 30 }],
		todosDone: 40,
		flowers: { harvested: 7, species: 3, drops: 11, dropsFestival: 2 },
		login: { days: 200, longestStreak: 30, countedDays: 300 },
		hatady: { minutes: 600, booksFinished: 4 },
		together: { issues: 5, issuesSolved: 2, emojiRequests: 3, emojiApproved: 1 },
		title: { id: 'night', value: 23 },
	},
	global: {
		version: 1,
		year: 2026,
		computedAt: '2026-12-15T12:00:00.000Z',
		until: '2026-12-15T12:00:00.000Z',
		notes: { total: 174183, months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], hours: Array.from({ length: 24 }, (_, i) => i) },
		activePeak: { count: 142, at: '2026-08-24T13:00:00.000Z', hours: Array.from({ length: 24 }, (_, i) => i) },
		reactions: [{ reaction: '👍', count: 48210 }],
		utage: { succeeded: 1204, failed: 3377 },
		flowers: { harvested: 12840, drops: 48920, festivalsBloomed: 4 },
		newcomers: 386,
	},
};

type CtxPatch = Partial<Omit<HataskRecapSceneContext, 'recap'>> & { personal?: Partial<HataskRecapResult['personal']> };

/** fixture の full から場面の ctx を作る。personal は浅く差しかえる。 */
function ctxWith(patch: CtxPatch = {}): HataskRecapSceneContext {
	const { personal, ...rest } = patch;
	const year = rest.year ?? full.year;
	return {
		recap: { ...full, year, personal: { ...full.personal, ...personal } },
		year,
		serverName: 'はたすきー',
		userName: 'test',
		acct: '@test',
		avatarUrl: null,
		host: 'hatasaba.example',
		theme: 'day',
		reduced: false,
		...rest,
	};
}

// happy-dom には Web Animations が無いので、止めた偽物にする
const realAnimate = Element.prototype.animate;
const cleanups: (() => void)[] = [];
// 止めたとき以外の失敗は console.error に残す。試しの出力を汚さないよう、黙らせて数だけ見る
let consoleError: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
	Element.prototype.animate = function () {
		return { currentTime: 0, pause() {}, play() {}, cancel() {} } as unknown as Animation;
	};
	for (const fn of [upload, post, toast, render]) fn.mockReset();
	consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
	cleanups.splice(0).forEach(fn => fn());
	Element.prototype.animate = realAnimate;
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

/** 場面の部品を { ctx, tl } で載せ、根の要素を返す。外すときの関数も返す。 */
function mount(component: Component, ctx: HataskRecapSceneContext, props: Record<string, unknown> = {}): { el: HTMLElement; unmount: () => void } {
	const host = window.document.createElement('div');
	window.document.body.append(host);
	const app = createApp({ render: () => h(component, { ctx, tl: createHataskRecapTimeline(), ...props }) });
	app.mount(host);
	let done = false;
	const unmount = () => {
		if (done) return;
		done = true;
		app.unmount();
		host.remove();
	};
	cleanups.push(unmount);
	return { el: host.firstElementChild as HTMLElement, unmount };
}

function mountScene(component: Component, ctx: HataskRecapSceneContext): HTMLElement {
	return mount(component, ctx).el;
}

/** emits も拾う版。emitted(名前) は、その名前で出された回ごとの引数の並び（出ていなければ undefined） */
function mountSceneWithEmits(component: Component, ctx: HataskRecapSceneContext): { el: HTMLElement; emitted: (name: string) => unknown[][] | undefined } {
	const events: Record<string, unknown[][]> = {};
	const on = (name: string) => (...args: unknown[]) => {
		(events[name] ??= []).push(args);
	};
	const { el } = mount(component, ctx, { onReplay: on('replay'), onRemake: on('remake') });
	return { el, emitted: name => events[name] };
}

/** 押した後の非同期の続き（描く・上げる・押したときに読む道具）が終わるまで待つ */
async function flushPromises(): Promise<void> {
	for (let i = 0; i < 20; i++) await new Promise(resolve => window.setTimeout(resolve, 0));
	await nextTick();
}

/** 読み上げに出る字（aria-hidden="true" の中を除いた字） */
function readableText(node: Node): string {
	if (node.nodeType === 3) return node.textContent ?? '';
	if (node.nodeType === 1 && (node as Element).getAttribute('aria-hidden') === 'true') return '';
	return [...node.childNodes].map(readableText).join('');
}

const button = (el: HTMLElement, act: string) => el.querySelector(`[data-act="${act}"]`) as HTMLButtonElement;

/** 上げ終わるのを外から決める upload の写し。abort は本物と同じく UploadAbortedError で落とす */
function pendingUpload() {
	let resolve!: (file: unknown) => void;
	let reject!: (err: unknown) => void;
	const filePromise = new Promise((res, rej) => { resolve = res; reject = rej; });
	const abort = vi.fn(() => reject(new UploadAbortedError('Upload aborted')));
	upload.mockReturnValue({ filePromise, abort });
	return { resolve, reject, abort };
}

describe('Hatask Recap のまとめ', () => {
	test('まとめのカードにはノートとログインと称号だけ', () => {
		const el = mountScene(HataskRecapSceneSummary, ctxWith({}));
		expect([...el.querySelectorAll('.rc-mini-grid > div small')].map(s => s.textContent)).toEqual(['ノート', 'ログイン']);
		expect(el.querySelector('.rc-mini')!.textContent).not.toContain('ToDo');
		expect([...el.querySelectorAll('.rc-mini-grid > div b')].map(b => b.textContent)).toEqual(['1,234件', '200日']);
		// 英数字で終わる名前の後ろには空白を 1 つ入れる（見える字だけ。読み上げの一文には入れない）
		expect(el.querySelector('.rc-mini-title small')!.textContent).toBe('test さんの称号');
		expect(el.querySelector('.rc-mini-title b')!.textContent).toBe('夜ふかし投稿家');
		expect(el.querySelector('.rc-mini-art')!.getAttribute('src')).toBe(hatakyuAssetUrl('heartHands'));
		// よく使った絵文字・機能の項目・花は出さない
		expect(el.querySelector('.rc-mini [data-reaction], .rc-mini .rc-ficon')).toBeNull();
	});

	test('最初から・作り直すを伝え、投稿に失敗したらボタンを戻す', async () => {
		const { el, emitted } = mountSceneWithEmits(HataskRecapSceneSummary, ctxWith({}));
		(el.querySelector('[data-act="replay"]') as HTMLButtonElement).click();
		(el.querySelector('[data-act="remake"]') as HTMLButtonElement).click();
		expect([emitted('replay'), emitted('remake')].map(e => e?.length)).toEqual([1, 1]);
		render.mockRejectedValue(new Error('x'));
		(el.querySelector('[data-act="post"]') as HTMLButtonElement).click();
		await flushPromises();
		expect(toast).toHaveBeenCalled();
		expect((el.querySelector('[data-act="post"]') as HTMLButtonElement).disabled).toBe(false);
		// 知らせるのは描けなかったときだけで、何が起きたかは console.error に残す
		expect(toast).toHaveBeenCalledWith('画像を作れませんでした');
		expect(consoleError).toHaveBeenCalledTimes(1);
		expect(upload).not.toHaveBeenCalled();
	});

	test('投稿は、作る間ボタンを止めて「作っています」を出し、描いた画像を上げて投稿欄を開く', async () => {
		const blob = new Blob(['png'], { type: 'image/png' });
		let finish!: (b: Blob) => void;
		render.mockReturnValue(new Promise<Blob>((resolve) => { finish = resolve; }));
		const file = { id: 'f1' };
		upload.mockReturnValue({ filePromise: Promise.resolve(file), abort: () => {} });
		const el = mountScene(HataskRecapSceneSummary, ctxWith({ avatarUrl: 'https://hatasaba.example/avatar.png' }));
		button(el, 'post').click();
		await nextTick();
		expect(button(el, 'post').disabled).toBe(true);
		expect(button(el, 'post').textContent).toBe('画像を作っています…');
		expect(button(el, 'post').querySelector('.ti-loader-2')).not.toBeNull();
		// 作っている間にもう一度押しても、もう 1 枚は作らない
		button(el, 'post').click();
		expect(render).toHaveBeenCalledTimes(1);

		const [model, palette, sources] = render.mock.calls[0] as [HataskRecapCardModel, unknown, unknown];
		expect(model.cells.map(c => [c.label, c.value, c.unit])).toEqual([['ノート', '1,234', '件'], ['ログイン', '200', '日']]);
		expect([model.userName, model.acct, model.year, model.titleLabel, model.titleName, model.host]).toEqual(['test', '@test', 2026, '称号', '夜ふかし投稿家', 'hatasaba.example']);
		expect(palette).toEqual(expect.objectContaining({ bg: expect.any(String), accent: expect.any(String) }));
		expect(sources).toEqual({ avatarUrl: 'https://hatasaba.example/avatar.png', artUrl: hatakyuAssetUrl('heartHands') });

		finish(blob);
		await flushPromises();
		expect(upload).toHaveBeenCalledWith(blob, expect.objectContaining({ name: 'recap-2026.png' }));
		expect(post).toHaveBeenCalledWith({ initialText: 'Recapを行いました！ #はたすきーRecap', initialFiles: [file], instant: true });
		expect(toast).not.toHaveBeenCalled();
		expect(button(el, 'post').disabled).toBe(false);
		expect(button(el, 'post').textContent).toBe('画像にして投稿');
		expect(button(el, 'post').querySelector('.ti-photo')).not.toBeNull();
	});

	test('上げるのに失敗したら、投稿欄は開かず、toast も出さず（知らせは drive が出す）、ボタンを戻す', async () => {
		render.mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
		upload.mockReturnValue({ filePromise: Promise.reject(new Error('upload failed')), abort: () => {} });
		const el = mountScene(HataskRecapSceneSummary, ctxWith());
		button(el, 'post').click();
		await flushPromises();
		expect(post).not.toHaveBeenCalled();
		expect(toast).not.toHaveBeenCalled();
		expect(consoleError).toHaveBeenCalledTimes(1);
		expect(button(el, 'post').disabled).toBe(false);
		expect(button(el, 'post').textContent).toBe('画像にして投稿');
	});

	test('上げている途中で場面を外したら、上げるのを止め、投稿欄も知らせも出さない', async () => {
		render.mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
		const { abort } = pendingUpload();
		const first = mount(HataskRecapSceneSummary, ctxWith());
		button(first.el, 'post').click();
		await vi.waitFor(() => expect(upload).toHaveBeenCalledTimes(1));
		first.unmount();
		expect(abort).toHaveBeenCalledTimes(1);
		await flushPromises();
		expect(post).not.toHaveBeenCalled();
		expect(toast).not.toHaveBeenCalled();
		expect(consoleError).not.toHaveBeenCalled();
	});

	test('描いている途中で場面を外したら、描き終わっても上げない', async () => {
		let finish!: (b: Blob) => void;
		render.mockReturnValue(new Promise<Blob>((resolve) => { finish = resolve; }));
		const first = mount(HataskRecapSceneSummary, ctxWith());
		button(first.el, 'post').click();
		await nextTick();
		first.unmount();
		finish(new Blob(['png'], { type: 'image/png' }));
		await flushPromises();
		expect(upload).not.toHaveBeenCalled();
		expect(post).not.toHaveBeenCalled();
		expect(toast).not.toHaveBeenCalled();
		expect(consoleError).not.toHaveBeenCalled();
	});

	test('上げるのが止められた（UploadAbortedError）ときは何も出さず、ボタンを戻す', async () => {
		render.mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
		upload.mockReturnValue({ filePromise: Promise.reject(new UploadAbortedError('Upload aborted')), abort: () => {} });
		const el = mountScene(HataskRecapSceneSummary, ctxWith());
		button(el, 'post').click();
		await flushPromises();
		expect(post).not.toHaveBeenCalled();
		expect(toast).not.toHaveBeenCalled();
		expect(consoleError).not.toHaveBeenCalled();
		expect(button(el, 'post').disabled).toBe(false);
	});

	test('作る途中で場面を外しても、次に開いたまとめのボタンは止まっていない', async () => {
		render.mockReturnValue(new Promise(() => {}));
		const first = mount(HataskRecapSceneSummary, ctxWith());
		button(first.el, 'post').click();
		await nextTick();
		expect(button(first.el, 'post').disabled).toBe(true);
		first.unmount();
		const el = mountScene(HataskRecapSceneSummary, ctxWith());
		expect(button(el, 'post').disabled).toBe(false);
		expect(button(el, 'post').textContent).toBe('画像にして投稿');
	});

	test('保存は同じ画像を recap-{年}.png で端末に落とし、保存したと知らせる', async () => {
		const blob = new Blob(['png'], { type: 'image/png' });
		render.mockResolvedValue(blob);
		vi.stubGlobal('URL', { ...URL, createObjectURL: vi.fn(() => 'blob:recap'), revokeObjectURL: vi.fn() });
		const downloads: string[] = [];
		vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
			downloads.push(this.download);
		});
		const el = mountScene(HataskRecapSceneSummary, ctxWith({ year: 2031 }));
		button(el, 'save').click();
		await flushPromises();
		expect(render).toHaveBeenCalledTimes(1);
		expect((render.mock.calls[0][0] as HataskRecapCardModel).year).toBe(2031);
		expect(downloads).toEqual(['recap-2031.png']);
		expect(toast).toHaveBeenCalledWith('画像を保存しました');
		expect(upload).not.toHaveBeenCalled();
	});

	test('保存の画像を作れなければ、作れなかったと知らせる', async () => {
		render.mockRejectedValue(new Error('tainted'));
		const el = mountScene(HataskRecapSceneSummary, ctxWith());
		button(el, 'save').click();
		await flushPromises();
		expect(toast).toHaveBeenCalledWith('画像を作れませんでした');
		expect(toast).toHaveBeenCalledTimes(1);
		expect(consoleError).toHaveBeenCalledTimes(1);
	});

	test('知らない称号（新しい版のサーバー）は、カードも画像もマイペースな旅人', async () => {
		render.mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
		const unknown = { id: 'stargazer', value: 3 } as unknown as HataskRecapResult['personal']['title'];
		const el = mountScene(HataskRecapSceneSummary, ctxWith({ personal: { title: unknown } }));
		expect(el.querySelector('.rc-mini-title b')!.textContent).toBe('マイペースな旅人');
		button(el, 'save').click();
		await flushPromises();
		expect((render.mock.calls[0][0] as HataskRecapCardModel).titleName).toBe('マイペースな旅人');
		expect(el.textContent).not.toMatch(/NaN|undefined|stargazer/);
	});

	test('読み上げは見出しとカードの一文で、見える字は 2 度読ませない。絵だけのボタンは字を持つ', () => {
		const el = mountScene(HataskRecapSceneSummary, ctxWith({ avatarUrl: 'https://hatasaba.example/avatar.png' }));
		expect(el.classList.contains('rc-scene')).toBe(true);
		expect(el.getAttribute('data-tone')).toBe(HATASK_RECAP_SCENE_TONES.summary);
		const heading = el.querySelectorAll('[data-recap-heading]');
		expect(heading).toHaveLength(1);
		expect(heading[0].closest('[aria-hidden="true"]')).toBeNull();
		expect(heading[0].textContent).toContain('2026 年、おつかれさまでした');
		expect(readableText(heading[0])).toBe('2026 年のまとめ。おつかれさまでした。');
		// カードの見える字は隠し、一文が名前・acct・ノート・ログイン・称号を読む
		expect(el.querySelector('.rc-mini')!.getAttribute('aria-hidden')).toBe('true');
		expect(readableText(el.querySelector('.rc-mini')!)).toBe('');
		expect([...el.querySelectorAll('.rc-sr')].map(s => s.textContent)).toEqual([
			'2026 年のまとめ。おつかれさまでした。',
			'testさん（@test）のノートは 1,234 件、ログインした日は 200 日。称号は 夜ふかし投稿家。',
		]);
		expect(el.querySelector('.rc-mini-head img')!.getAttribute('alt')).toBe('');
		expect(el.querySelector('.rc-mini-head img')!.getAttribute('src')).toBe('https://hatasaba.example/avatar.png');
		expect(el.querySelector('.rc-mini-art')!.getAttribute('alt')).toBe('');
		const labels = ['save', 'replay', 'remake'].map(act => [button(el, act).getAttribute('aria-label'), button(el, act).getAttribute('title')]);
		expect(labels).toEqual([['画像を保存', '画像を保存'], ['最初から見る', '最初から見る'], ['作り直す', '作り直す']]);
		expect(button(el, 'save').querySelector('.ti-download')).not.toBeNull();
		expect(button(el, 'replay').querySelector('.ti-arrow-back-up')).not.toBeNull();
		expect(button(el, 'remake').querySelector('.ti-refresh')).not.toBeNull();
		expect(button(el, 'post').textContent).toBe('画像にして投稿');
		// 場面全体で、見出しの一文もカードの一文も 1 度だけ読まれる
		const all = readableText(el);
		expect(all.split('おつかれさまでした').length - 1).toBe(1);
		expect(all.split('1,234').length - 1).toBe(1);
	});

	test('年は Recap の年を出し、アバターが無ければ ti-user の丸', () => {
		const el = mountScene(HataskRecapSceneSummary, ctxWith({ year: 2031 }));
		expect(el.querySelector('.rc-mini-year')!.textContent).toBe('2031');
		expect(el.querySelector('[data-recap-heading]')!.textContent).toContain('2031 年、');
		expect(el.querySelector('.rc-mini-head img')).toBeNull();
		expect(el.querySelector('.rc-mini-head .rc-nopic .ti-user')).not.toBeNull();
	});

	test('場面の表の 20 の id はどれも部品を指し、まとめはこの部品', () => {
		expect(Object.keys(HATASK_RECAP_SCENE_COMPONENTS).sort()).toEqual([...HATASK_RECAP_SCENE_IDS].sort());
		for (const id of HATASK_RECAP_SCENE_IDS) expect(HATASK_RECAP_SCENE_COMPONENTS[id], id).toBeTruthy();
		expect(HATASK_RECAP_SCENE_COMPONENTS.summary).toBe(HataskRecapSceneSummary);
	});
});
