/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, reactive } from 'vue';

const store = vi.hoisted(() => new Map<string, unknown>());
vi.mock('@/i.js', () => ({ $i: { id: 'me' }, iAmModerator: true }));
vi.mock('@/utility/media-proxy.js', () => ({ getProxiedImageUrl: (url: string) => url }));
const emojis = vi.hoisted(() => new Map<string, { name: string; url: string }>());
vi.mock('@/custom-emojis.js', () => ({ customEmojisMap: emojis }));
vi.mock('@/os.js', () => ({ selectRole: vi.fn(), chooseFileFromPc: vi.fn(async () => []) }));
vi.mock('@/utility/intl-const.js', () => ({ versatileLang: 'ja-JP' }));
vi.mock('@/i18n.js', async importOriginal => (await import('../../../test/i18n-overlay.js')).overlayI18n(await importOriginal(), (() => {
	const text = new Proxy<Record<string, string>>({}, { get: (_target, key) => String(key) });
	return { i18n: { ts: { _hata: { _hatafeed: { _shared: text, _emojiChangeCommon: text, _emojiTerms: text } } }, tsx: { _hata: { _hatafeed: { _shared: {} } } } } };
})().i18n));
vi.mock('@/local-storage.js', () => ({ miLocalStorage: { getItemAsJson: (key: string) => store.get(key), setItemAsJson: (key: string, value: unknown) => { store.set(key, JSON.parse(JSON.stringify(value))); } } }));
const api = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api.call }));
const ui = vi.hoisted(() => ({ notify: vi.fn() }));
vi.mock('@/utility/hatafeed-ui.js', () => ({ hataFeedNotify: ui.notify }));
const pickers = vi.hoisted(() => ({ drive: vi.fn() }));
vi.mock('@/utility/hatagoes-pickers.js', () => ({ useHataGoesPickers: () => ({ selectDriveFiles: pickers.drive }) }));

const surface = vi.hoisted(() => ({ register: vi.fn(), release: vi.fn() }));
vi.mock('@/utility/hatady-ui.js', () => ({ registerHatadySurface: (element: HTMLElement) => { surface.register(element); return surface.release; } }));

import HataFeedEmojiRequestDialog from './HataFeedEmojiRequestDialog.vue';

const driveFile = { id: 'f1', name: 'Neko Nod.png', url: 'https://example.invalid/neko.png', size: 24576, type: 'image/png', properties: { width: 128, height: 128 } };
let cleanup: (() => void) | undefined;
let created: Record<string, unknown>[] = [];
let createError: unknown = null;
let quota: Record<string, unknown>;
let imports: Record<string, unknown>[] = [];
let failNames: string[] = [];
const zipEntry = (name: string, extra: Record<string, unknown> = {}) => ({ path: `${name}.png`, fileName: `${name}.png`, folder: null, image: true, tooLarge: false, type: 'image/png', size: 2048, width: 64, height: 64, animated: false, preview: `data:${name}`, hasMeta: false, name, category: null, aliases: [], license: null, isSensitive: false, localOnly: false, ...extra });
const zip = { token: 'tk', hasMeta: false, entries: [zipEntry('aa', { folder: 'きもち' }), zipEntry('だめ'), zipEntry('used'), zipEntry('memo', { image: false, type: 'text/plain', fileName: 'memo.txt', preview: null })] };

beforeEach(() => {
	surface.register.mockReset();
	surface.release.mockReset();
	store.clear();
	emojis.clear();
	created = [];
	imports = [];
	failNames = [];
	createError = null;
	quota = { limit: 3, used: 1, remaining: 2, canRemote: true, resetAt: '2026-11-30T00:00:00.000Z', termsUrl: 'https://example.invalid/terms' };
	ui.notify.mockReset();
	pickers.drive.mockReset().mockResolvedValue([driveFile]);
	window.HTMLElement.prototype.scrollTo = vi.fn() as never;
	api.call.mockReset().mockImplementation(async (endpoint: string, params: Record<string, unknown>) => {
		switch (endpoint) {
			case 'hata/feedback/emoji-quota': return quota;
			case 'hata/feedback/emoji-categories': return ['きもち', 'リアクション'];
			case 'hata/feedback/remote-emojis': return [{ id: 'x1', name: 'Yatta', host: 'social.example', url: 'https://social.example/yatta.png', category: 'リアクション', aliases: ['やった'] }];
			case 'hata/feedback/emoji-requests/create':
				if (createError) throw createError;
				created.push(params);
				return {};
			case 'admin/emoji/add':
				if (createError) throw createError;
				created.push(params);
				return {};
			case 'admin/emoji/list-remote': return [{ id: 'x1', name: 'yatta', host: 'social.example', url: 'https://social.example/yatta.png', category: 'リアクション', aliases: ['やった'], license: 'CC0' }];
			case 'v2/admin/emoji/list': return { emojis: [{ id: 'e1', name: 'used', category: 'リアクション', aliases: [], license: '今の出典', isSensitive: true, localOnly: false, roleIdsThatCanBeUsedThisEmojiAsReaction: [], type: 'image/png', updatedAt: null }], count: 1, allCount: 1, allPages: 1 };
			case 'hata/emoji-portal/zip-open': return zip;
			case 'hata/emoji-portal/import':
				imports.push(params);
				return (params.items as { key: string; name: string }[]).map(item => ({ key: item.key, ok: !failNames.includes(item.name), emojiId: 'n', error: failNames.includes(item.name) ? 'TOO_LARGE' : null }));
			default: return {};
		}
	});
});
afterEach(() => { unmount(); window.document.body.innerHTML = ''; vi.useRealTimers(); });

function unmount() {
	cleanup?.();
	cleanup = undefined;
}

async function flush() { for (let i = 0; i < 12; i++) { await Promise.resolve(); await nextTick(); } }

async function mount(options: { isStaff?: boolean; manage?: boolean; remotes?: Record<string, unknown>[] | null; resubmit?: Record<string, unknown> | null; phone?: boolean } = {}) {
	const host = window.document.createElement('div');
	const target = window.document.createElement('div');
	window.document.body.append(host, target);
	const events: string[] = [];
	const state = reactive({ open: true });
	const app = createApp(defineComponent({ setup: () => () => state.open ? h(HataFeedEmojiRequestDialog, { isStaff: options.isStaff ?? false, manage: options.manage ?? false, remotes: (options.remotes ?? null) as never, resubmit: (options.resubmit ?? null) as never, phone: options.phone ?? false, to: host, onClose: () => { events.push('close'); state.open = false; }, onDone: () => events.push('done'), onOwn: () => events.push('own'), onPortal: () => events.push('portal'), onImported: (remote: Record<string, string>) => events.push(`imported:${JSON.stringify(remote)}`) }) : null }));
	app.component('MkUserName', { props: ['user'], setup: props => () => h('span', (props.user as { name: string }).name) });
	app.component('MkTime', { render: () => h('time') });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); host.remove(); };
	await flush();
	return { host, events, state };
}

const button = (root: ParentNode, text: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find(el => el.textContent?.trim() === text || el.getAttribute('aria-label') === text)!;
const input = (root: ParentNode, selector: string) => root.querySelector<HTMLInputElement>(selector)!;

async function type(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
	element.value = value;
	element.dispatchEvent(new Event('input', { bubbles: true }));
	await flush();
}

async function click(element: HTMLElement) { element.click(); await flush(); }

async function acceptTerms(host: HTMLElement) {
	const link = host.querySelector<HTMLAnchorElement>('a[href="https://example.invalid/terms"]')!;
	link.addEventListener('click', event => event.preventDefault(), { once: true });
	await click(link);
	const box = [...host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].at(-1)!;
	box.checked = true;
	box.dispatchEvent(new Event('change', { bubbles: true }));
	await flush();
}

describe('絵文字の申請（新しいデザイン）', () => {
	test('お知らせは札の中に出す。閉じたら返す', async () => {
		const { host } = await mount();
		expect(surface.register).toHaveBeenCalledTimes(1);
		expect(host.querySelector('[role="dialog"]')!.contains(surface.register.mock.calls[0][0] as HTMLElement)).toBe(true);
		expect((surface.register.mock.calls[0][0] as HTMLElement).parentElement?.hasAttribute('data-notice-outline')).toBe(true);
		expect(surface.release).not.toHaveBeenCalled();
		unmount();
		expect(surface.release).toHaveBeenCalledTimes(1);
	});

	test('4手順を進んで申請。進めない条件と、送る内容', async () => {
		const { host, events } = await mount();
		expect(host.querySelector('[role="dialog"] h1')?.textContent).toBe('絵文字を申請');
		expect([...host.querySelectorAll('[aria-label="申請の手順"] button')].map(el => el.textContent)).toEqual(['1選択', '2名前と分類', '3出典', '4最終確認']);
		// 申請枠は左の説明の下に
		expect(host.textContent).toContain('今週の申請枠');
		expect(button(host, '次へ').disabled).toBe(true);
		await click([...host.querySelectorAll<HTMLButtonElement>('button')].find(el => el.textContent?.includes('ドライブ'))!);
		expect(button(host, '次へ').disabled).toBe(false);
		await click(button(host, '次へ'));
		// 名前はファイル名から（英小文字・数字・_）
		const name = input(host, 'input[placeholder="hata_wave"]');
		expect(name.value).toBe('neko_nod');
		await type(name, 'Neko');
		expect(host.textContent).toContain('半角英小文字・数字・_ のみ');
		expect(button(host, '次へ').disabled).toBe(true);
		await type(name, 'neko_yes');
		expect(button(host, '次へ').disabled).toBe(false);
		// 新しいカテゴリ：名前が空のあいだは進めない
		const select = host.querySelector('select')!;
		select.value = '__hatafeed_new_category__';
		select.dispatchEvent(new Event('change', { bubbles: true }));
		await flush();
		expect(button(host, '次へ').disabled).toBe(true);
		await type(input(host, '[aria-label="新しいカテゴリの名前"]'), 'どうぶつ');
		const tag = input(host, '[aria-label="タグを追加"]');
		await type(tag, 'ねこ うなずき');
		tag.closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
		await flush();
		expect(host.textContent).toContain('2 / 10');
		await click(button(host, '次へ'));
		// 規約は、開くまで同意できない
		expect(button(host, '次へ').disabled).toBe(true);
		expect([...host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].at(-1)!.disabled).toBe(true);
		await type(host.querySelector('textarea')!, '自分で描いたもの');
		await acceptTerms(host);
		expect(button(host, '次へ').disabled).toBe(false);
		await click(button(host, '次へ'));
		expect([...host.querySelectorAll('dd')].map(el => el.textContent)).toEqual(['Neko Nod.png', ':neko_yes:', 'どうぶつ（新規）・ねこ うなずき', '自分で描いたもの', '連合あり', '同意済み']);
		await click(button(host, '申請する'));
		expect(created).toEqual([{ name: 'neko_yes', category: 'どうぶつ', aliases: ['ねこ', 'うなずき'], license: '自分で描いたもの', localOnly: false, isSensitive: false, sourceType: 'image', fileId: 'f1', originalUrl: null, remoteHost: null, termsAccepted: true, termsUrl: 'https://example.invalid/terms' }]);
		expect(events).toEqual(['done']);
		expect(host.textContent).toContain(':neko_yes: を申請しました');
		await click(button(host, '申請の状況を確認する'));
		expect(events).toEqual(['done', 'own']);
	});

	test('申請枠を使い切っていると、画像を選べない。モデレーターは枠なし', async () => {
		quota = { ...quota, remaining: 0, used: 3 };
		const member = await mount();
		expect([...member.host.querySelectorAll<HTMLButtonElement>('button')].find(el => el.textContent?.includes('ドライブ'))?.disabled ?? true).toBe(true);
		unmount();
		const staff = await mount({ isStaff: true });
		expect(staff.host.textContent).toContain('モデレーターは枠なし');
		expect(staff.host.textContent).not.toContain('今週の申請枠');
	});

	test('書きかけは端末に残り、次に開くと続きから再開できる。破棄もできる', async () => {
		vi.useFakeTimers();
		const first = await mount();
		await click([...first.host.querySelectorAll<HTMLButtonElement>('button')].find(el => el.textContent?.includes('ドライブ'))!);
		await click(button(first.host, '次へ'));
		await vi.advanceTimersByTimeAsync(500);
		expect(JSON.stringify(store.get('hataFormDrafts:me'))).toContain('neko_nod');
		await click(button(first.host, '閉じる'));
		expect(first.events).toEqual(['close']);
		// 知らせは1回だけ（閉じるボタンと片付けの両方で出さない）
		expect(ui.notify.mock.calls).toEqual([['書きかけをこの端末に保存しました']]);
		unmount();

		const second = await mount();
		expect(second.host.textContent).toContain('書きかけの申請があります');
		expect(second.host.textContent).toContain('名前と分類まで入力済み（手順 2/4）');
		await click(button(second.host, '続きから再開'));
		expect(input(second.host, 'input[placeholder="hata_wave"]').value).toBe('neko_nod');
		unmount();

		const third = await mount();
		await click(button(third.host, '破棄して新しく申請'));
		expect(third.host.textContent).toContain('画像を選択');
		expect(JSON.stringify(store.get('hataFormDrafts:me'))).not.toContain('neko_nod');
	});

	test('修正して再申請：前回の内容と理由を引き継ぎ、申請枠を使わずに送る', async () => {
		const resubmit = { id: 'r1', status: 'rejected', name: 'gununu', aliases: ['ぐぬぬ'], category: 'きもち', license: '自分で描いたもの', localOnly: true, isSensitive: false, sourceType: 'image', fileId: 'f9', imageUrl: 'https://example.invalid/g.png', resolvedComment: '同じ用途の :kuyashii: がすでにあるため', resolvedAt: '2026-11-18T12:10:00.000Z', resolvedBy: { id: 'm', name: 'しのぶ' } };
		quota = { ...quota, remaining: 0, used: 3 };
		const { host, events } = await mount({ resubmit });
		expect(host.querySelector('[role="dialog"] h1')?.textContent).toBe('絵文字を再申請');
		expect(host.querySelector('[role="note"]')?.textContent).toContain('見送りの理由');
		expect(host.querySelector('[role="note"]')?.textContent).toContain('同じ用途の :kuyashii: がすでにあるため');
		expect(host.textContent).toContain('申請枠を使いません');
		expect(host.textContent).not.toContain('今週の申請枠');
		await click(button(host, '次へ'));
		await type(input(host, 'input[placeholder="hata_wave"]'), 'gununu_hata');
		await click(button(host, '次へ'));
		await acceptTerms(host);
		await click(button(host, '次へ'));
		// 再申請では「続けて追加」を出さない
		expect(button(host, '申請して次を追加')).toBeUndefined();
		await click(button(host, '再申請する'));
		expect(created).toHaveLength(1);
		expect(created[0]).toMatchObject({ name: 'gununu_hata', fileId: 'f9', localOnly: true, resubmitOf: 'r1' });
		expect(events).toEqual(['done']);
		expect(host.textContent).toContain(':gununu_hata: を再申請しました');
	});

	test('申請して次を追加：取得元・カテゴリ・規約の同意はそのまま、画像と名前は空に', async () => {
		const { host } = await mount({ isStaff: true });
		await click([...host.querySelectorAll<HTMLButtonElement>('button')].find(el => el.textContent?.includes('ドライブ'))!);
		await click(button(host, '次へ'));
		const select = host.querySelector('select')!;
		select.value = 'リアクション';
		select.dispatchEvent(new Event('change', { bubbles: true }));
		await flush();
		await click(button(host, '次へ'));
		await acceptTerms(host);
		await click(button(host, '次へ'));
		await click(button(host, '申請して次を追加'));
		expect(created).toHaveLength(1);
		expect(ui.notify).toHaveBeenCalledWith(':neko_nod: を申請しました');
		expect(host.textContent).toContain('画像を選択');
		expect(button(host, '次へ').disabled).toBe(true);
		await click([...host.querySelectorAll<HTMLButtonElement>('button')].find(el => el.textContent?.includes('ドライブ'))!);
		await click(button(host, '次へ'));
		expect(host.querySelector('select')!.value).toBe('リアクション');
		await click(button(host, '次へ'));
		// 規約の同意は残っている
		expect(button(host, '次へ').disabled).toBe(false);
	});

	test('規約が変わっていたら、出典の手順へ戻って同意し直す', async () => {
		const { host } = await mount();
		await click([...host.querySelectorAll<HTMLButtonElement>('button')].find(el => el.textContent?.includes('ドライブ'))!);
		await click(button(host, '次へ'));
		await click(button(host, '次へ'));
		await acceptTerms(host);
		await click(button(host, '次へ'));
		createError = { code: 'EMOJI_REQUEST_TERMS_REQUIRED' };
		await click(button(host, '申請する'));
		expect(host.querySelector('[role="alert"]')?.textContent).toContain('changed');
		expect(host.textContent).toContain('出典と公開範囲');
		expect(button(host, '次へ').disabled).toBe(true);
		// 陽性対照：ほかの失敗は手順を動かさない
		createError = null;
		await acceptTerms(host);
		await click(button(host, '次へ'));
		createError = { code: 'HATAFEED_EMOJI_QUOTA_EXCEEDED' };
		await click(button(host, '申請する'));
		expect(host.textContent).toContain('申請の最終確認');
		expect(host.querySelector('[role="alert"]')?.textContent).toContain('今週の申請枠を使い切りました');
	});

	test('スマホ：見出しに手順の数、進捗の棒。戻るは丸いボタン', async () => {
		const { host } = await mount({ phone: true });
		expect(host.querySelector('header')?.textContent).toContain('1 / 4');
		expect(host.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('1');
		expect(button(host, '戻る')).toBeUndefined();
		await click([...host.querySelectorAll<HTMLButtonElement>('button')].find(el => el.textContent?.includes('ドライブ'))!);
		await click(button(host, '次へ'));
		expect(host.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('2');
		await click(button(host, '戻る'));
		expect(host.querySelector('header')?.textContent).toContain('1 / 4');
	});
});

describe('絵文字を追加（カスタム絵文字の管理の権限がある人）', () => {
	test('審査なしで追加。申請枠と規約は読まず、出典は必ず書く', async () => {
		const { host, events } = await mount({ manage: true });
		expect(host.querySelector('[role="dialog"] h1')?.textContent).toBe('絵文字を追加');
		expect([...host.querySelectorAll('[aria-label="追加の手順"] button')].map(el => el.textContent)).toEqual(['1画像', '2名前と分類', '3出典と公開範囲', '4最終確認']);
		expect([...host.querySelectorAll('[role="radio"] b')].map(el => el.textContent)).toEqual(['自分の画像', '他サーバー', 'ZIP でまとめて']);
		expect(host.textContent).toContain('審査なしで追加');
		expect(host.textContent).not.toContain('申請枠');
		expect(api.call.mock.calls.some(([endpoint]) => endpoint === 'hata/feedback/emoji-quota')).toBe(false);
		emojis.set('neko_nod', { name: 'neko_nod', url: '' });
		await click([...host.querySelectorAll<HTMLButtonElement>('button')].find(el => el.textContent?.includes('ドライブ'))!);
		await click(button(host, '次へ'));
		const name = input(host, 'input[placeholder="hata_wave"]');
		// 同じ名前があるので、番号を付けた名前から始まる
		expect(name.value).toBe('neko_nod_2');
		await type(name, 'neko_nod');
		expect(host.textContent).toContain('同じ名前の絵文字があります');
		expect(button(host, '次へ').disabled).toBe(true);
		// 大文字も使える（サーバーの決まり）
		await type(name, 'Neko');
		await click(button(host, '次へ'));
		expect(host.querySelector('input[type="checkbox"]')).toBeNull();
		expect(button(host, '次へ').disabled).toBe(true);
		await type(host.querySelector('textarea')!, ' 自分で描いたもの ');
		await click(button(host, '次へ'));
		expect(host.textContent).toContain('追加の最終確認');
		expect(host.textContent).toContain('使えるロール');
		await click(button(host, '追加する'));
		expect(created).toEqual([{ name: 'Neko', category: null, aliases: [], license: '自分で描いたもの', isSensitive: false, localOnly: false, roleIdsThatCanBeUsedThisEmojiAsReaction: [], fileId: 'f1' }]);
		expect(host.textContent).toContain(':Neko: を追加しました');
		expect(host.textContent).not.toContain('審査をお待ちください');
		expect(events).toEqual(['done']);
		await click(button(host, 'カスタム絵文字で見る'));
		expect(events).toEqual(['done', 'portal']);
	});

	test('名前が重なったと言われたら、名前の手順に戻る', async () => {
		const { host } = await mount({ manage: true });
		await click([...host.querySelectorAll<HTMLButtonElement>('button')].find(el => el.textContent?.includes('ドライブ'))!);
		await click(button(host, '次へ'));
		await click(button(host, '次へ'));
		await type(host.querySelector('textarea')!, '自作');
		await click(button(host, '次へ'));
		createError = { code: 'DUPLICATE_NAME' };
		await click(button(host, '追加する'));
		expect(host.querySelector('[role="alert"]')?.textContent).toContain('同じ名前の絵文字があります');
		expect(input(host, 'input[placeholder="hata_wave"]')).not.toBeNull();
	});

	test('リモート：元のサーバーの出典とカテゴリを引き継いで、取り込みの API で追加する', async () => {
		const { host } = await mount({ manage: true });
		await click([...host.querySelectorAll<HTMLButtonElement>('[role="radio"]')][1]);
		await click(host.querySelector<HTMLButtonElement>('[role="option"]')!);
		await click(button(host, '次へ'));
		expect(input(host, 'input[placeholder="hata_wave"]').value).toBe('yatta');
		await click(button(host, '次へ'));
		expect(host.querySelector('textarea')!.value).toBe('CC0（social.example より）');
		await click(button(host, '次へ'));
		await click(button(host, '追加して次へ'));
		expect(imports).toEqual([{ token: null, items: [expect.objectContaining({ remoteEmojiId: 'x1', name: 'yatta', category: 'リアクション', aliases: ['やった'], overwrite: false })] }]);
		expect(ui.notify).toHaveBeenLastCalledWith(':yatta: を追加しました');
		expect(host.textContent).toContain('画像を選択');
	});

	test('自分の画像を2枚以上選ぶと、表になる。戻ると選び直せる', async () => {
		const { host } = await mount({ manage: true });
		pickers.drive.mockResolvedValue([driveFile, { ...driveFile, id: 'f2', name: 'two.png' }]);
		await click([...host.querySelectorAll<HTMLButtonElement>('button')].find(el => el.textContent?.includes('ドライブ'))!);
		expect(pickers.drive).toHaveBeenCalledWith({ multiple: true });
		expect(host.querySelector('[role="dialog"] h1')?.textContent).toBe('追加する内容を確認');
		expect(host.querySelectorAll('[role="table"] [role="row"]').length).toBe(3);
		expect(host.querySelector('[role="dialog"]')?.getAttribute('data-wide')).toBe('true');
		await click(button(host, '戻る'));
		expect(host.textContent).toContain('画像を選択');
	});

	test('申請する人は、画像を1枚だけ選ぶ（陽性対照）。ZIP も出さない', async () => {
		const { host } = await mount();
		await click([...host.querySelectorAll<HTMLButtonElement>('button')].find(el => el.textContent?.includes('ドライブ'))!);
		expect(pickers.drive).toHaveBeenCalledWith({ multiple: false });
		expect([...host.querySelectorAll('[role="radio"] b')].map(el => el.textContent)).toEqual(['自分の画像', '他サーバーの絵文字']);
	});

	test('再申請は、権限がある人でも申請のまま', async () => {
		const { host } = await mount({ manage: true, resubmit: { id: 'o1', name: 'hmm', status: 'held', sourceType: 'image', fileId: 'f1', imageUrl: 'https://example.invalid/a.png', aliases: [], category: null, license: null, localOnly: false, isSensitive: false, resolvedComment: null, resolvedAt: null, resolvedBy: null } });
		expect(host.querySelector('[role="dialog"] h1')?.textContent).toBe('絵文字を再申請');
	});

	async function openZip(options: { phone?: boolean } = {}) {
		emojis.set('used', { name: 'used', url: 'https://example.invalid/used.png' });
		const view = await mount({ manage: true, ...options });
		await click([...view.host.querySelectorAll<HTMLButtonElement>('[role="radio"]')][2]);
		pickers.drive.mockResolvedValue([{ id: 'z1', name: 'set.zip', type: 'application/zip', size: 4096 }]);
		expect(button(view.host, '表で確認').disabled).toBe(true);
		await click(button(view.host, 'ドライブから選択'));
		return view;
	}

	test('ZIP：件数を見て、表で確かめ、直してから取り込む。失敗した分は表に戻せる', async () => {
		const { host, events } = await openZip();
		expect([...host.querySelectorAll('[aria-label="追加の手順"] button')].map(el => el.textContent)).toEqual(['1ZIP を選択', '2表で確認', '3取り込み']);
		expect(host.textContent).toContain('set.zip');
		expect(host.textContent).toContain('1新規');
		await click(button(host, '表で確認'));
		expect(host.querySelector('[role="dialog"] h1')?.textContent).toBe('ZIP の内容を確認');
		expect(host.querySelectorAll('[role="table"] [role="row"]').length).toBe(5);
		expect(button(host, '1件を取り込む').disabled).toBe(true);
		await click([...host.querySelectorAll<HTMLButtonElement>('[role="table"] button')].find(el => el.textContent === ':emoji: にする')!);
		// 同じ名前のものは、選ぶまで取り込まない。上書きを選ぶ
		const act = [...host.querySelectorAll<HTMLSelectElement>('select[aria-label="同じ名前の絵文字をどうするか"]')][0];
		expect(act.value).toBe('skip');
		act.value = 'over';
		act.dispatchEvent(new Event('change', { bubbles: true }));
		await flush();
		// 書かれていない項目は今の値のまま。残す項目は右に出す
		await click([...host.querySelectorAll<HTMLElement>('[role="table"] [role="row"]')].find(el => el.querySelector<HTMLInputElement>('input[aria-label="名前"]')?.value === 'used')!);
		expect(host.querySelector('aside[aria-label="選んだ行"]')?.textContent).toContain('今の値のまま：カテゴリ・出典・センシティブ');
		// 出典の列をまとめて設定
		await click(button(host, '出典をまとめて設定'));
		const pop = host.querySelector<HTMLElement>('[role="dialog"][aria-label="まとめて設定"]')!;
		await type(pop.querySelector('input')!, '自分で描いたもの');
		await click(button(pop, '3件に設定'));
		expect(host.querySelector('[role="dialog"][aria-label="まとめて設定"]')).toBeNull();
		failNames = ['emoji'];
		await click(button(host, '3件を取り込む'));
		await flush();
		expect((imports[0].items as Record<string, unknown>[]).map(item => [item.name, item.license, item.overwrite, item.category])).toEqual([['aa', '自分で描いたもの', false, 'きもち'], ['emoji', '自分で描いたもの', false, null], ['used', '自分で描いたもの', true, 'リアクション']]);
		expect(host.textContent).toContain('2 件を追加しました');
		expect(host.textContent).toContain('画像が大きすぎます');
		expect(events).toEqual(['done', 'imported:{}']);
		failNames = [];
		await click(button(host, '表に戻す'));
		await click(button(host, '1件を取り込む'));
		await flush();
		expect((imports[1].items as Record<string, unknown>[]).map(item => item.name)).toEqual(['emoji']);
		await click(button(host, 'カスタム絵文字で見る'));
		expect(events.at(-1)).toBe('portal');
	});

	test('取り込みの途中は閉じられない', async () => {
		const { host, events } = await openZip();
		await click(button(host, '表で確認'));
		await click([...host.querySelectorAll<HTMLButtonElement>('[role="table"] button')].find(el => el.textContent === ':emoji: にする')!);
		let release = () => {};
		const gate = new Promise<void>(resolve => { release = resolve; });
		const before = api.call.getMockImplementation()!;
		api.call.mockImplementation(async (endpoint: string, params: unknown) => { if (endpoint === 'hata/emoji-portal/import') await gate; return before(endpoint, params); });
		await click(button(host, '2件を取り込む'));
		expect(host.textContent).toContain('取り込み中');
		expect(button(host, '閉じる').disabled).toBe(true);
		host.querySelector('[role="dialog"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		await flush();
		expect(events).not.toContain('close');
		release();
		await flush();
		await click(button(host, '閉じる'));
		expect(events).toContain('close');
	});

	test('スマホ：名前の列を固定した表。行を押すとシートで直す', async () => {
		const { host } = await openZip({ phone: true });
		await click(button(host, '表で確認'));
		expect(host.querySelector('header')?.textContent).toContain('2 / 3');
		await click([...host.querySelectorAll<HTMLButtonElement>('[role="table"] button')].find(el => el.textContent === 'だめ')!);
		const sheet = () => host.querySelector<HTMLElement>('[data-open="true"]');
		expect(sheet()?.textContent).toContain('半角の英数字と _ だけ使えます');
		await type(sheet()!.querySelector<HTMLInputElement>('.hfp-name input')!, 'ok_name');
		await click(button(sheet()!, '決定'));
		expect(sheet()).toBeNull();
		await click(button(host, '2件を取り込む'));
		await flush();
		expect((imports[0].items as Record<string, unknown>[]).map(item => item.name)).toEqual(['aa', 'ok_name']);
	});

	test('ポータルで選んだリモートの絵文字：表から始まり、戻ると閉じる。追加した名前を返す', async () => {
		const remotes = [{ id: 'r1', name: 'yatta', host: 'social.example', url: 'https://social.example/y.png', category: null, aliases: [], license: 'CC0' }];
		const { host, events } = await mount({ manage: true, remotes });
		expect(host.querySelector('[role="dialog"] h1')?.textContent).toBe('追加する内容を確認');
		await click(button(host, '1件を取り込む'));
		await flush();
		expect(events).toEqual(['done', 'imported:{"r1":"yatta"}']);
		unmount();
		const other = await mount({ manage: true, remotes });
		await click(button(other.host, '戻る'));
		expect(other.events).toEqual(['close']);
	});
});
