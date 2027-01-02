/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { webcrypto } from 'node:crypto';
import type { Locale } from '../../../../locales/index.js';
import { i18n } from '@/i18n.js';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { createApp } from 'vue';
import { $i } from '@/i.js';
import { HATAGOES_CATALOG } from '@/utility/hatagoes-catalog.js';
import { featureLink, visible } from '@/utility/hata-feature-link.js';
import { hataskRecapScreenVisible } from '@/utility/hatask-recap-status.js';
import { copy, day, digest, parse } from './core.js';
import { launchExample } from './apps.js';
import { consentVersion, useConversation } from './conversation.js';
import { resolveRequest, enrichRequest } from './resolve.js';
import { takeAgenda } from './agenda-draft.js';
import { readPlanner } from './planner.js';
import type { Receipt, Resolver } from './types.js';

const { api, account } = vi.hoisted(() => ({
	api: vi.fn(),
	account: { id: 'me', username: 'me', policies: { canEditNote: true, canUseHatabo: true, canUseUiC: true, canAccessHataFeed: true } },
}));
vi.mock('@/i18n.js', async () => {
	const { readFileSync } = await import('node:fs');
	const { resolve } = await import('node:path');
	const { load } = await import('js-yaml');
	const { I18n } = await import('@@/js/i18n.js');
	return { i18n: new I18n(load(readFileSync(resolve(process.cwd(), '../../locales/ja-JP.yml'), 'utf8')) as Locale, true) };
});
vi.mock('@@/js/config.js', () => ({ host: 'hataskey.example', lang: 'ja-JP', instanceName: 'test' }));
vi.mock('@/i.js', async () => ({ $i: (await import('vue')).reactive(account), iAmAdmin: false }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { defaultNoteVisibility: 'home', defaultNoteLocalOnly: true } } }));
vi.mock('@/store.js', () => ({ store: { s: {} } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/utility/hatask-recap-status.js', () => ({ hataskRecapScreenVisible: vi.fn(() => false), loadHataskRecapStatus: vi.fn(async () => null) }));
vi.mock('@/utility/hatask-flower-image.js', () => ({ getHataskFlowerImageSource: () => '' }));
vi.mock('@/utility/hataskey-timeline-availability.js', () => ({ isHataskeyTimelineAllowed: () => true }));
const form = vi.hoisted(() => vi.fn(() => ({ dispose: vi.fn() })));
vi.mock('@/navbar.js', () => ({ navbarItemDef: {
	drive: { title: 'ドライブ', to: '/my/drive' }, channels: { title: 'チャンネル', to: '/channels' },
	lists: { title: 'リスト', to: '/my/lists', show: false },
} }));
vi.mock('@/custom-emojis.js', () => ({ customEmojis: { value: [] }, fetchCustomEmojis: vi.fn() }));
vi.mock('@/utility/use-hatafeed-emoji-request.js', () => ({ isEmojiName: (name: string) => /^[a-z0-9_]{1,128}$/.test(name) }));
vi.mock('@/os.js', () => ({ popup: form }));
vi.mock('@/utility/hatady-prefs.js', () => ({ loadHatadyDisplay: vi.fn(), hatadyTzOffset: () => new Date().getTimezoneOffset() }));
vi.mock('@/components/HatadyComposer.vue', () => ({ default: { name: 'HatadyComposer' } }));
vi.mock('@/components/HatadyBookForm.vue', () => ({ default: { name: 'HatadyBookForm' } }));
vi.mock('@/components/HatadyMediaSessionForm.vue', () => ({ default: { name: 'HatadyMediaSessionForm' } }));
vi.mock('@/components/HatadyMediaWorkForm.vue', () => ({ default: { name: 'HatadyMediaWorkForm' } }));
vi.mock('@/components/HataFeedRoadmapWizard.vue', () => ({ default: { name: 'HataFeedRoadmapWizard' } }));
vi.mock('@/components/HatadyProfileDesign.vue', () => ({ default: { name: 'HatadyProfileDesign' } }));
vi.mock('@/components/HataFeedIssueWizard.vue', () => ({ default: { name: 'HataFeedIssueWizard' } }));
vi.mock('./settings.js', () => ({}));

type Data = Record<string, unknown>;
type Conversation = ReturnType<typeof useConversation>;
const dispose: Array<() => void> = [];
const event = '明日15時に「読書会」の予定を追加';
const task = '「買い物」のタスクを作成';
let events: Data[];
let todos: Data[];
let folders: Data[];
let templates: Data[];
let shadow: unknown;
let missing: boolean;
let failures: string[];
let receipts: Map<string, Receipt[]>;
let serial: number;
let details: Map<string, { value: unknown; updatedAt: string }>;
let consent: boolean;
let other: ((path: string, data: Data) => unknown) | undefined;

const calls = (name: string) => api.mock.calls.filter(([path]) => path === name).map(([, params]) => params);

function current(vm: Conversation) {
	return vm.lines.value.at(-1)!;
}

async function openDraft(vm: Conversation) {
	const draft = current(vm).answers.at(-1)?.form;
	expect(draft, lastText(vm)).toBeDefined();
	await draft!.open(vi.fn(), vi.fn());
}

function lastText(vm: Conversation) {
	return current(vm).answers.map(a => a.text).join('\n');
}

function mount(resolve: Resolver = resolveRequest) {
	let vm!: Conversation;
	const app = createApp({ setup() {
		vm = useConversation(resolve, vi.fn());
		return () => null;
	} });
	app.mount(window.document.createElement('div'));
	dispose.push(() => app.unmount());
	vm.consent.value = true;
	vm.mode.value = 'auto';
	return vm;
}

async function until(vm: Conversation, type: 'review' | 'writing') {
	await vi.waitFor(() => {
		if (!vm.active.value) throw Error(lastText(vm) + ' / ' + failures.join(', '));
		expect(vm[type].value).toBeTruthy();
	}, { interval: 5, timeout: 2500 });
}

beforeEach(async () => {
	vi.stubGlobal('crypto', webcrypto);
	events = [];
	todos = [];
	details = new Map();
	folders = [];
	templates = [];
	shadow = undefined;
	missing = false;
	serial = 0;
	failures = [];
	consent = true;
	receipts = new Map();
	other = undefined;
	$i!.policies.canUseHatabo = true;
	$i!.policies.canEditNote = true;
	api.mockReset().mockImplementation(async (path: string, data: Data) => {
		switch (path) {
			case 'hata/consent/get': return { agreed: consent, version: consent ? consentVersion : null };
			case 'hata/consent/update': consent = true; return;
			case 'hata/hatabo/history': return [];
			case 'hata/hatabo/begin': {
				const id = String(++serial);
				return { id, message: data.message, previous: receipts.get(String(data.editId ?? data.replyId)) ?? [], usage: {} };
			}
			case 'hata/hatabo/receipt': {
				const row = data as Receipt;
				const id = String(data.id);
				const prior = receipts.get(id) ?? [];
				receipts.set(id, [row, ...prior.filter(r => r.slot !== row.slot)]);
				return { granted: true };
			}
			case 'hata/hatabo/finish':
			case 'hata/hatabo/clear': return;
			case 'hatask/planner/get': {
				const snapshot = (value: Data[]) => ({ exists: !missing, value: structuredClone(value), revision: missing ? null : 'v2' });
				return { version: 2, collections: { events: snapshot(events), todos: snapshot(todos), folders: snapshot(folders), templates: snapshot(templates) } };
			}
			case 'hatask/planner/create-shadow':
				shadow = (await readPlanner()).plan.shadowWrite;
				return { revision: 'shadow' };
			case 'hatask/planner/commit':
				if (data.collection === 'todos') todos = structuredClone(data.value as Data[]);
				if (data.collection === 'events') events = structuredClone(data.value as Data[]);
				if (data.collection === 'folders') folders = structuredClone(data.value as Data[]);
				if (data.collection === 'templates') templates = structuredClone(data.value as Data[]);
				missing = false;
				return { revision: 'v2' };
			case 'i/registry/get':
			case 'i/registry/get-detail': {
				if (data.key === 'plannerMigrationShadowV2' && shadow) return { value: shadow, updatedAt: 'shadow' };
				const record = details.get(String(data.key));
				if (record) return path.endsWith('detail') ? record : record.value;
				throw Object.assign(Error('missing'), { code: 'NO_SUCH_KEY' });
			}
			case 'i/registry/set':
				details.set(String(data.key), { updatedAt: new Date().toISOString(), value: structuredClone(data.value) });
				return;
			default:
				if (other) return await other(path, data);
				failures.push(path);
				throw Error(path);
		}
	});
	shadow = (await readPlanner()).plan.shadowWrite;
	api.mockClear();
});

afterEach(() => {
	for (const cleanup of dispose.splice(0)) cleanup();
	vi.unstubAllGlobals();
	expect(failures).toEqual([]);
});

describe('HATabo • 実際の日本語と操作の流れ', () => {
	it('初回同意前と利用権限のない場合には依頼を受け付けない', async () => {
		const vm = mount();
		consent = false;
		await vm.initialize();
		expect(await vm.send(event)).toBe(false);
		await vm.accept();
		expect(vm.consent.value).toBe(true);
		expect(vm.mode.value).toBe('auto');
		expect(calls('hata/consent/update')).toEqual([{ type: 'hatabo', agree: true, version: consentVersion }]);
		$i!.policies.canUseHatabo = false;
		expect(await vm.send(event)).toBe(false);
		expect(calls('hata/hatabo/begin')).toHaveLength(0);
	});

	it('承認モードを読み込めないときは確定するまで依頼も設定変更も受け付けない', async () => {
		const vm = mount();
		vm.consent.value = false;
		details.set('mode', { updatedAt: new Date().toISOString(), value: 'approval' });
		const original = api.getMockImplementation()!;
		let offline = true;
		api.mockImplementation(async (path: string, data: Data) => {
			if (offline && path === 'i/registry/get' && data.key === 'mode') throw new TypeError('Failed to fetch');
			return original(path, data);
		});
		await vm.initialize();
		expect(vm.error.value).toBeTruthy();
		const accepted = vi.fn();
		await vm.send(event, { accepted });
		expect(calls('hatask/planner/commit')).toHaveLength(0);
		expect(calls('hata/hatabo/begin')).toHaveLength(0);
		expect(accepted).not.toHaveBeenCalled();
		await vm.setMode('auto');
		expect(calls('i/registry/set')).toHaveLength(0);
		offline = false;
		await vm.initialize();
		expect(vm.mode.value).toBe('approval');
		const sending = vm.send(event);
		await until(vm, 'review');
		expect(events).toHaveLength(0);
		const pending = vm.review.value!;
		pending.choose('approve');
		pending.choose('approve');
		await sending;
		expect(calls('hatask/planner/commit')).toHaveLength(1);
	});

	it('保存されたモードが不正な場合も自動モードで変更しない', async () => {
		const vm = mount();
		details.set('mode', { updatedAt: new Date().toISOString(), value: 'unknown' });
		await vm.initialize();
		expect(vm.error.value).toBeTruthy();
		expect(await vm.send(event)).toBe(false);
		expect(events).toHaveLength(0);
	});

	it('作成の応答が失われた場合も再送で作り直さない', async () => {
		const vm = mount();
		const original = api.getMockImplementation()!;
		api.mockImplementation(async (path: string, data: Data) => {
			const out = await original(path, data);
			if (path === 'hatask/planner/commit') throw new TypeError('Failed to fetch');
			return out;
		});
		await vm.send(event);
		expect(events).toHaveLength(1);
		expect(lastText(vm)).toContain(copy.previousUnknown);
		await vm.send(event, { edit: current(vm) });
		expect(calls('hatask/planner/commit')).toHaveLength(1);
	});

	it('HTTP環境でも予定を作成し、送信の照合値はWeb Cryptoと一致する', async () => {
		const expected = await digest({ event, items: [1, '件'] });
		vi.stubGlobal('crypto', { getRandomValues: webcrypto.getRandomValues.bind(webcrypto) });
		expect(await digest({ event, items: [1, '件'] })).toBe(expected);
		const vm = mount();
		await vm.send(event);
		expect(events, lastText(vm)).toHaveLength(1);
		expect(calls('hatask/planner/commit')).toHaveLength(1);
		expect(calls('hata/hatabo/begin')).toHaveLength(1);
	});

	it('初めてのHataskで、空のコレクションにも最初の予定を登録できる', async () => {
		shadow = undefined;
		missing = true;
		const vm = mount();
		await vm.send(event);
		expect(events, lastText(vm)).toHaveLength(1);
		expect(calls('hatask/planner/commit')[0].expectedRevision).toBeNull();
	});

	it('直前の予定を曖昧に取り消し、確認後にその操作だけを戻す', async () => {
		const vm = mount();
		await vm.send(event);
		expect(events, lastText(vm)).toMatchObject([{ title: '読書会', timeStart: '15:00' }]);
		const run = vm.send('いまのを取り消し');
		await until(vm, 'review');
		expect(vm.review.value?.change.kind).toBe('event.undo');
		expect(vm.review.value?.change.answer.text).toContain('を取り消します。');
		expect(events).toHaveLength(1);
		vm.review.value?.choose('approve');
		await run;
		expect(events).toHaveLength(0);
		expect(lastText(vm)).toContain('を取り消しました。');
		await vm.send('今の予定を取り消して');
		expect(lastText(vm)).toBe(copy.noUndo);
	});

	it('予定を二件作ったら選択し、別の予定を消さない', async () => {
		const vm = mount();
		await vm.send('「読書会」と「散歩」の予定を明日作成');
		expect(events, lastText(vm)).toHaveLength(2);
		await vm.send('今の予定のを取り消し');
		const choices = vm.waiting.value?.question.choices;
		expect(choices, lastText(vm)).toHaveLength(2);
		const choice = choices!.find(c => c.label.includes('読書会'))!;
		const run = vm.send(choice.label, { patch: choice.patch });
		await until(vm, 'review');
		vm.review.value!.choose('approve');
		await run;
		expect(events).toMatchObject([{ title: '散歩' }]);
	});

	it('タスクの追加後も予定と指定されたら最後の予定を選ぶ', async () => {
		const vm = mount();
		await vm.send(event);
		await vm.send(task);
		const run = vm.send('さっきの予定を取り消して');
		await until(vm, 'review');
		expect(vm.review.value!.change.kind).toBe('event.undo');
		vm.review.value!.choose('approve');
		await run;
		expect(events).toHaveLength(0);
		expect(todos).toHaveLength(1);
	});

	it('承認待ちの取り消しを以前の予定に適用しない', async () => {
		const vm = mount();
		await vm.send(event);
		await vm.setMode('approval');
		const run = vm.send('明日の「遠足」の予定を追加');
		await until(vm, 'review');
		expect(await vm.send('いまの予定を取り消し')).toBe(true);
		await run;
		await vi.waitFor(() => expect(vm.active.value).toBeNull());
		expect(vm.review.value).toBeNull();
		expect(events).toMatchObject([{ title: '読書会' }]);
	});

	it('他画面で変更された予定は古い内容で上書きしない', async () => {
		const vm = mount();
		await vm.send(event);
		events[0].title = '別の変更';
		await vm.send('今の予定を取り消して');
		expect(lastText(vm)).toBe(copy.stale);
		expect(events[0].title).toBe('別の変更');
	});

	it('やっぱり16時半は時刻だけを変える', async () => {
		const vm = mount();
		await vm.send(event);
		const id = events[0].id;
		await vm.send('やっぱり16時半に変更して');
		expect(events, lastText(vm)).toMatchObject([{ id, timeStart: '16:30', title: '読書会' }]);
	});

	it('送信済み依頼の編集は新規作成と区別して確認する', async () => {
		const vm = mount();
		await vm.send(task);
		expect(todos, lastText(vm)).toHaveLength(1);
		const original = current(vm);
		const run = vm.send('「パンを買う」のタスクを作成', { edit: original });
		await until(vm, 'review');
		expect(vm.review.value?.change.kind).toBe('task.edit');
		vm.review.value?.choose('approve');
		await run;
		expect(todos, lastText(vm)).toMatchObject([{ text: 'パンを買う' }]);
	});

	describe('一括依頼を複数回編集する', () => {
		const second = '「掃除」のタスクを作成';
		const rename = '「床掃除」のタスクを作成';

		beforeEach(() => {
			const original = api.getMockImplementation()!;
			const chain = new Map<string, string>();
			api.mockImplementation(async (path: string, data: Data) => {
				const out = await original(path, data);
				if (path !== 'hata/hatabo/begin') return out;
				const parent = String(data.editId ?? data.replyId);
				const root = chain.get(parent) ?? out.id;
				chain.set(out.id, root);
				// HataboService.related は同じ依頼に連なる控えを新しい相談から順に返す。
				const previous = [...chain].reverse().filter(([, group]) => group === root)
					.flatMap(([id]) => (receipts.get(id) ?? []).filter(r => r.state !== 'failed'));
				return { ...out, previous };
			});
		});

		async function edit(vm: Conversation, text: string, choice: 'approve' | 'cancel' = 'approve') {
			const sending = vm.send(text, { edit: current(vm) });
			await vi.waitFor(() => expect(vm.review.value || !vm.active.value).toBeTruthy(), { interval: 5 });
			const target = (vm.review.value?.change.payload as Data | undefined)?.targetId;
			vm.review.value?.choose(choice);
			await vi.waitFor(() => expect(vm.review.value || !vm.active.value).toBeTruthy(), { interval: 5 });
			if (vm.review.value) {
				vm.review.value.choose('cancel');
				throw Error('変えていない行の承認が求められました');
			}
			await sending;
			return target;
		}

		it.each([
			['1行に減らす', second, rename, 'approve'],
			['並べ替える', second + '\n' + task, rename + '\n' + task, 'approve'],
			['途中で取り消す', '「窓掃除」のタスクを作成\n' + task, rename + '\n' + task, 'cancel'],
			['編集を実行する', '「窓掃除」のタスクを作成\n' + task, rename + '\n' + task, 'approve'],
		] as const)('%s場合も照合先が変わらない', async (_, intermediate, final, choice) => {
			const vm = mount();
			await vm.send(task + '\n' + second);
			const correct = todos.find(t => t.text === '掃除')!.id;
			const otherId = todos.find(t => t.text === '買い物')!.id;
			await edit(vm, intermediate, choice);
			expect(todos.find(t => t.id === otherId)?.text).toBe('買い物');
			const id = await edit(vm, final);
			expect(id).toBe(correct);
			expect(todos.find(t => t.id === correct)?.text).toBe('床掃除');
			expect(todos.find(t => t.id === otherId)?.text).toBe('買い物');
			expect(todos).toHaveLength(2);
		});

		it('同じ対象への編集を繰り返し以前の名前に戻すときは直前の控えごとに区別する', async () => {
			const vm = mount();
			await vm.send(task);
			const id = todos[0].id;
			const digests = new Set<string>();
			for (const title of ['掃除', '洗濯', '掃除', '洗濯', '掃除']) {
				expect(await edit(vm, '「' + title + '」のタスクを作成')).toBe(id);
				const last = receipts.get(current(vm).id!)![0];
				expect(last).toMatchObject({ kind: 'task.edit', state: 'committed', target: id });
				expect(digests.has(last.digest)).toBe(false);
				digests.add(last.digest);
				expect(todos).toMatchObject([{ id, text: title }]);
			}
			await edit(vm, '「掃除」のタスクを作成');
			expect(calls('hatask/planner/commit')).toHaveLength(6);
		});

		it('履歴の再読み込み後は作成内容の照合値から元のタスクを特定する', async () => {
			const vm = mount();
			await vm.send(task + '\n' + second);
			const correct = todos.find(t => t.text === '掃除')!.id;
			await edit(vm, second);
			const line = current(vm);
			const original = api.getMockImplementation()!;
			api.mockImplementation(async (path: string, data: Data) => path === 'hata/hatabo/history' ? [
				{ id: line.id, message: line.message, answer: copy.noChanges, createdAt: line.createdAt, elapsedMs: 50, status: 'done' },
			] : original(path, data));
			const reopened = mount();
			await reopened.initialize();
			expect(await edit(reopened, rename)).toBe(correct);
			expect(todos.find(t => t.id === correct)?.text).toBe('床掃除');
			expect(todos.find(t => t.id !== correct)?.text).toBe('買い物');
		});

		it('補足で名前が決まっても、元の依頼を編集して再作成しない', async () => {
			const vm = mount();
			await vm.send('急ぎでタスクを作成');
			const original = current(vm);
			await vm.send('掃除', { patch: { title: '掃除' } });
			const id = todos[0].id;
			const sending = vm.send(rename, { edit: original });
			await until(vm, 'review');
			expect(vm.review.value?.change.payload).toMatchObject({ targetId: id });
			vm.review.value?.choose('approve');
			await sending;
			expect(todos).toMatchObject([{ id, text: '床掃除' }]);
		});

		it('複数の候補から一意に選べなかった行をさらに編集しても書き込まない', async () => {
			const vm = mount();
			await vm.send(task + '\n' + second);
			await edit(vm, '「窓掃除」のタスクを作成');
			await edit(vm, rename);
			expect(calls('hatask/planner/commit')).toHaveLength(2);
			expect(lastText(vm)).toContain(copy.previousUnknown);
		});
	});

	it('未指定のタスク名だけを補足し、最初の優先度は保つ', async () => {
		const vm = mount();
		await vm.send('急ぎでタスクを作成');
		expect(vm.waiting.value?.question.field, lastText(vm)).toBe('title');
		const id = current(vm).id;
		await vm.send('返信を書く', { patch: { title: '返信を書く' } });
		expect(calls('hata/hatabo/begin').at(-1)?.replyId).toBe(id);
		expect(todos, lastText(vm)).toMatchObject([{ text: '返信を書く', priority: 'high' }]);
	});

	it('食事の発話をそのまま昼食として記録し、重複は確認する', async () => {
		const vm = mount();
		await vm.send('昼にカレーを食べた');
		expect(details.get('meals')?.value, lastText(vm)).toMatchObject([{ slot: 'lunch', note: 'カレー' }]);
		await vm.send('昼にカレーを食べた');
		expect(vm.waiting.value?.question.choices?.length).toBeGreaterThan(1);
		expect(calls('i/registry/set')).toHaveLength(1);
	});

	it('投稿確認では入力した文面と公開範囲を表示し、キャンセル時は投稿しない', async () => {
		const vm = mount();
		const run = vm.send('今日はいい天気だね、と投稿');
		await until(vm, 'review');
		expect(vm.review.value?.change.answer.notes).toMatchObject([{ text: '今日はいい天気だね', visibility: 'home', localOnly: true }]);
		vm.review.value?.choose('cancel');
		await run;
		expect(calls('notes/create')).toHaveLength(0);
	});

	it('一括処理の承認待ちでは「やめて」と「何ができる？」で残りも停止する', async () => {
		const vm = mount();
		await vm.setMode('approval');
		for (const word of ['やめて', '何ができる？']) {
			const run = vm.send(event + '\n' + task);
			await until(vm, 'review');
			expect(vm.review.value?.remaining).toBe(1);
			await vm.send(word);
			await run;
			await vi.waitFor(() => expect(vm.active.value).toBeNull());
			expect(vm.review.value).toBeNull();
			expect(events).toEqual([]);
			expect(todos).toEqual([]);
		}
		expect(current(vm).answers[0].table?.rows.length).toBeGreaterThan(3);
	});

	it('雑談に連続で応答し、その後は通常の依頼を受け付ける', async () => {
		const vm = mount();
		for (const message of ['お話ししよう。', 'ゲームが好きなんだ', '一人で遊ぶよ', '昨日はよく寝たよ']) {
			await vm.send(message);
			expect(lastText(vm)).not.toBe(copy.unknown);
			expect(lastText(vm)).not.toBe(copy.unsupported);
			expect(lastText(vm)).toBeTruthy();
		}
		await vm.send(task);
		expect(todos, lastText(vm)).toHaveLength(1);
	});

	it('DMの本文を保存せず、外部タイムラインの閲覧も行わない', async () => {
		const vm = mount();
		await vm.send('DMで「秘密」を送って');
		expect(calls('hata/hatabo/begin')[0].message).toBe('[DM]');
		expect(lastText(vm)).toBe(copy.noDM);
		for (const message of ['グローバルタイムラインで猫を検索', 'トレンドの投稿を見せて']) {
			await vm.send(message);
			expect(lastText(vm)).toBe(copy.restricted);
		}
	});

	it('書き込みを送った後の停止は結果を待ち、次の依頼を実行しない', async () => {
		let resume!: () => void;
		const pending = new Promise<void>(done => { resume = done; });
		const resolve = vi.fn<Resolver>(async () => ({
			type: 'mutation', kind: 'task.create', payload: {}, answer: { text: '確認' },
			apply: async () => {
				await pending;
				return { answer: { text: '登録済み' } };
			},
		}));
		const vm = mount(resolve);
		const run = vm.send(task + '\n' + event);
		await until(vm, 'writing');
		vm.stop();
		expect(lastText(vm)).toContain(copy.stopping);
		resume();
		await run;
		expect(resolve).toHaveBeenCalledOnce();
		expect(lastText(vm)).toContain('登録済み');
		expect(current(vm).status).toBe('stopped');
	});

	it('消去後は前の依頼を取り消せない', async () => {
		const vm = mount();
		await vm.send(event);
		await vm.clear();
		expect(vm.lines.value).toEqual([]);
		await vm.send('今のを取り消し');
		expect(lastText(vm)).toBe(copy.noUndo);
	});

	it.each([
		['お花の様子を見せて', 'flower'], ['ホームでお花を見せて', 'posts'], ['作業「原稿」を20分記録', 'session'], ['お花に水をあげて', 'flower'],
		['「花」の投稿を検索', 'posts'], ['花を検索', 'chooseSearch'],
		['花の写真を撮ったよ、と投稿', 'note'], ['サイドスタジオを開いて', 'launch'],
		['今来てる通知をみせて', 'notifications'], ['通知設定を検索', 'settings'],
	])('操作の分類を混同しない %s', (message, kind) => {
		const now = new Date();
		const item = enrichRequest(parse(message, null, now)[0], now);
		expect(item.intent.kind).toBe(kind);
	});
});

async function approve(vm: Conversation, input: string, kind: string) {
	const sent = vm.send(input);
	await until(vm, 'review');
	expect(vm.review.value!.change.kind).toBe(kind);
	vm.review.value!.choose('approve');
	await sent;
}

describe('一括登録で複数行に展開する補足', () => {
	const request = 'タスクを2件作成';
	const slots = () => calls('hata/hatabo/receipt').filter(r => r.state === 'claimed').map(r => r.slot);
	it.each([0, 1, 2, 3])('先行するタスクが%d件のとき補足と後続の予定に重複しない番号を使う', async count => {
		const vm = mount();
		const titles = ['買い物', '掃除', '昼食'].slice(0, count);
		await vm.send([...titles.map(t => '「' + t + '」をタスクに追加'), request, event].join('\n'));
		const input = '洗濯物を干す\n机を拭く';
		await vm.send(input, { patch: { input } });
		expect(slots()).toEqual(Array.from({ length: count + 3 }, (_, i) => i));
		expect(todos.map(t => t.text).sort()).toEqual(titles.concat(input.split('\n')).sort());
		expect(events).toHaveLength(1);
	});
	it('複数回の補足を順に処理しても確定した番号は再利用しない', async () => {
		const vm = mount();
		await vm.send([request, request].join('\n'));
		for (const input of ['料理\n洗濯', '読書\n散歩']) await vm.send(input, { patch: { input } });
		expect(slots()).toEqual([0, 1, 2, 3]);
		expect(todos).toHaveLength(4);
	});
	it('補足を展開した合計が上限を超えれば先頭の依頼も実行しない', async () => {
		const vm = mount();
		await vm.send([task, 'タスクを11件作成', event].join('\n'));
		expect(lastText(vm)).toBe(copy.tooMany);
		expect(vm.waiting.value).toBeNull();
		expect(slots()).toEqual([]);
	});
	it('補足後の合計がちょうど上限なら12件を一度ずつ実行する', async () => {
		const vm = mount();
		await vm.send([task, 'タスクを10件作成', event].join('\n'));
		const input = ['料理', '洗濯', '掃除', '読書', '支度', '散歩', '連絡', '宿題', '昼食', '会議'].join('\n');
		await vm.send(input, { patch: { input } });
		expect(slots()).toEqual(Array.from({ length: 12 }, (_, i) => i));
		expect(todos).toHaveLength(11);
		expect(events).toHaveLength(1);
	});
});

describe('Hataskの詳細操作', () => {
	const curry = {
		id: 'recipe1', title: 'カレー', user: { username: 'me' }, isMine: true, updatedAt: '2026-12-12',
		ingredients: [{ name: 'にんじん', amount: '2本' }], steps: [{ text: '煮込む', timerSeconds: 600, timerLabel: '煮込み' }],
		tags: ['定番'], servings: 2, scalable: true, category: 'main', isDraft: false, visibility: 'specified',
		visibleUserIds: ['friend'], photo: { id: 'photo' }, referenceLinks: [{ title: '参照元', url: 'https://example.com/' }],
	};
	const shared = {
		id: 'party', title: '忘年会', userId: 'alice', username: 'alice', date: '2026-12-28', rsvp: true, rsvpClosed: false, rsvpResponses: [], revision: 'original',
	};

	function allowRecipes() {
		details.set('settings', { value: { recipeConsentShown: true }, updatedAt: 'version' });
	}

	it.each([
		['カレーのレシピを探して', 'recipe', 'list'], ['昨日カレーを作った', 'cooking', 'create'],
		['昨日「カレー」を作ったと記録', 'cooking', 'create'], ['料理記録を見せて', 'cooking', 'list'],
		['Hataskの今週のお花ランキングを見せて', 'ranking', 'list'], ['みんなのお花を見せて', 'gardens', 'list'],
		['共有予定「忘年会」に参加する', 'sharedEvent', 'rsvp'], ['共有予定の一覧', 'sharedEvent', 'list'],
		['レシピ「カレー」に材料「トマト 1個」を追加', 'recipe', 'edit'],
		['レシピ「カレー」を削除しないで', 'recipe', 'list'],
	])('%s を対象に合わせて判定する', (input, kind, verb) => {
		const now = new Date(2026, 11, 15, 7);
		const parts = parse(input, null, now).map(t => enrichRequest(t, now).intent);
		expect(parts).toMatchObject([{ kind, verb }]);
	});

	it('未回答の共有予定を聞いたら、回答済み・締切済み・受付のないものを除く', async () => {
		other = () => [
			shared, { ...shared, id: 'done', title: '回答済み', rsvpResponses: [{ userId: 'me', status: 'maybe' }] },
			{ ...shared, id: 'closed', title: '終了', rsvpClosed: true }, { ...shared, id: 'other', title: '連絡', rsvp: false },
		];
		const vm = mount();
		await vm.send('まだ返事してない共有予定はある？');
		expect(current(vm).answers[0]?.table?.rows.map(t => t[0]), lastText(vm)).toEqual(['忘年会']);
		expect(calls('hatask/events/rsvp')).toHaveLength(0);
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
	});
	it('出欠の内訳は締切後も参加・検討・辞退に分け、個人の名前は出さない', async () => {
		other = () => [{ ...shared, rsvpClosed: true, rsvpResponses: ['going', 'maybe', 'going', 'declined'].map((status, index) => ({
			userId: 'u' + index, username: 'secret' + index, status,
		})) }];
		const vm = mount();
		await vm.send('共有予定「忘年会」の出欠の内訳を見せて');
		const answer = current(vm).answers[0];
		expect(answer.table?.rows[0]?.slice(-3), lastText(vm)).toEqual([2, 1, 1]);
		expect(JSON.stringify(answer)).not.toContain('secret');
		expect(calls('hatask/events/close')).toHaveLength(0);
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
	});
	it('自分が参加予定のイベントを聞いても、ほかの人の回答で選別しない', async () => {
		other = () => [
			{ ...shared, rsvpResponses: [{ userId: 'me', status: 'going' }] },
			{ ...shared, id: 'x', title: '旅行', rsvpResponses: [{ userId: 'alice', status: 'going' }] },
		];
		const vm = mount();
		await vm.send('自分が参加すると回答した共有予定の一覧');
		expect(current(vm).answers[0]?.table?.rows.map(t => t[0]), lastText(vm)).toEqual(['忘年会']);
		expect(calls('hatask/events/rsvp')).toHaveLength(0);
	});

	it.each([
		'共有予定「忘年会」に参加できません', '共有予定「忘年会」に参加できない', '共有予定「忘年会」に出席できない',
		'共有予定「忘年会」は欠席できません', '共有予定「忘年会」に参加できますか', '共有予定「忘年会」に参加できそうですか',
		'共有予定「忘年会」に参加できますか？', '共有予定「忘年会」の出欠を教えて', '共有予定「忘年会」に参加か欠席で回答',
		'共有予定「忘年会」を欠席から参加に変更', '2027年3月6日15時の共有予定「忘年会」に参加する',
		'2027年3月5日16時の共有予定「忘年会」に参加する', '@bobの共有予定「忘年会」に参加する',
		'@alice@remote.exampleの共有予定「忘年会」に参加する', '田中さん主催の共有予定「忘年会」に参加する',
		'@aliceと@bobの共有予定「忘年会」に参加する', '2027年3月5日25時の共有予定「忘年会」に参加する',
	])('出欠が不明確・主催者や開始時刻や変更前の返答が違う場合は送信しない %s', async raw => {
		other = path => path === 'hatask/events/list' ? [{ ...shared, date: '2027-03-05', timeStart: '15:00', rsvpResponses: [{ userId: 'me', status: 'maybe' }] }] : {};
		const vm = mount();
		const run = vm.send(raw);
		await vi.waitFor(() => expect(vm.review.value || !vm.active.value).toBeTruthy(), { interval: 5 });
		expect(vm.review.value).toBeNull();
		await run;
		expect(calls('hatask/events/rsvp')).toHaveLength(0);
		expect(calls('hatask/planner/commit')).toHaveLength(0);
	});
	it.each([
		['共有予定「忘年会」は参加でお願いします', '', 'going'],
		['共有予定「忘年会」に欠席で回答', '', 'declined'],
		['共有予定「忘年会」を欠席から参加に変更して', 'declined', 'going'],
		['共有予定「忘年会」を参加から欠席に変更して', 'going', 'declined'],
		['共有予定「忘年会」を未定から出席に変更', 'maybe', 'going'],
		['共有予定「忘年会」を不参加から参加に変更', 'declined', 'going'],
		['共有予定「忘年会」を出席から未定に変更', 'going', 'maybe'],
		['@aliceの共有予定「忘年会」に参加する', '', 'going'],
		['2027年3月5日15時の共有予定「忘年会」に参加する', '', 'going'],
	])('現在の出欠を照合して変更後の回答だけを送る %s', async (raw, from, status) => {
		other = path => path === 'hatask/events/list' ? [{ ...shared, date: '2027-03-05', timeStart: '15:00', rsvpResponses: from ? [{ userId: 'me', status: from }] : [] }] : {};
		const vm = mount();
		await approve(vm, raw, 'sharedEvent.rsvp');
		expect(calls('hatask/events/rsvp')).toEqual([{ eventId: 'party', status }]);
	});
	it('同名の主催者・開始時刻を組み合わせて選び、確認中の対象のすり替わりを拒否する', async () => {
		const row = { ...shared, date: '2027-03-05', timeStart: '15:00' };
		other = () => [structuredClone(row), { ...row, id: 'bob', userId: 'bob', username: 'bob' }, { ...row, id: 'later', timeStart: '16:00' }];
		const vm = mount();
		const run = vm.send('2027年3月5日15時の@aliceの共有予定「忘年会」に参加する');
		await until(vm, 'review');
		expect(vm.review.value?.change.payload).toMatchObject({ eventId: 'party' });
		row.timeStart = '14:00';
		vm.review.value!.choose('approve');
		await run;
		expect(calls('hatask/events/rsvp')).toHaveLength(0);
		expect(lastText(vm)).toContain(copy.stale);
	});

	it('共有予定の出欠を確定しても新しい個人予定を作らない', async () => {
		other = path => path === 'hatask/events/list' ? [shared] : {};
		const vm = mount();
		await approve(vm, '共有予定「忘年会」に参加する', 'sharedEvent.rsvp');
		expect(calls('hatask/events/rsvp')).toEqual([{ eventId: 'party', status: 'going' }]);
		expect(calls('hatask/planner/commit')).toHaveLength(0);
	});
	it('共有予定が確認中に変更されたら回答しない', async () => {
		other = () => [{ ...shared, revision: String(calls('hatask/events/list').length) }];
		const vm = mount();
		await approve(vm, '共有予定「忘年会」に欠席で回答', 'sharedEvent.rsvp');
		expect(calls('hatask/events/rsvp')).toHaveLength(0);
		expect(lastText(vm)).toContain(copy.stale);
	});
	it('同意を代行せず、レシピ画面を案内する', async () => {
		const vm = mount();
		await vm.send('カレーのレシピを探して');
		expect(lastText(vm)).toContain(copy.recipeConsent);
		expect(calls('hatask/recipes/list')).toHaveLength(0);
		expect(calls('i/registry/set')).toHaveLength(0);
	});
	it('4人分に換算した材料を返すとき、元のレシピを書き換えない', async () => {
		allowRecipes();
		other = () => ({ items: [curry] });
		const vm = mount();
		await vm.send('「カレー」のレシピを４人分で見せて');
		expect(JSON.stringify(current(vm).answers)).toContain('4本');
		expect(calls('hatask/recipes/update')).toHaveLength(0);
	});
	it('名前だけ変えても写真・公開先・タイマー・参考サイトは残る', async () => {
		allowRecipes();
		other = path => path === 'hatask/recipes/list' ? { items: [curry] } : curry;
		const vm = mount();
		await approve(vm, 'レシピ「カレー」の名前を「野菜カレー」に変更', 'recipe.edit');
		expect(calls('hatask/recipes/update')).toMatchObject([{
			recipeId: curry.id, title: '野菜カレー', fileId: 'photo', visibility: 'specified',
			visibleUserIds: ['friend'], steps: curry.steps, referenceLinks: curry.referenceLinks, ingredients: curry.ingredients,
		}]);
	});
	it('調理の報告を食事や投稿にせず、Hatadyへの連携を明示的に選んだ時だけ行う', async () => {
		allowRecipes();
		other = () => ({ id: 'cooked1' });
		const vm = mount();
		await approve(vm, '昨日オムライスを作った', 'cooking.create');
		expect(calls('hatask/recipes/cooked/create')).toMatchObject([{ title: 'オムライス', recordToHatady: false, visibility: 'private' }]);
		expect(calls('i/registry/set')).toHaveLength(0);
		expect(calls('notes/create')).toHaveLength(0);
	});
});

describe('Hataskのフォルダーと子項目', () => {
	it('フォルダー名とタスク名を分けて作成し、移動で改名しない', async () => {
		const vm = mount();
		await vm.send('タスクフォルダー「家事」を追加');
		await vm.send('フォルダー「家事」にタスク「料理」を追加');
		expect(folders).toMatchObject([{ name: '家事' }]);
		expect(todos).toMatchObject([{ text: '料理', folder: folders[0].id }]);
		await vm.send('タスクフォルダー「休日」を追加');
		await vm.send('タスク「料理」をフォルダー「休日」に移動');
		expect(todos).toMatchObject([{ text: '料理', folder: folders[1].id }]);
		await vm.send('フォルダー「家事」のタスクを見せて');
		expect(lastText(vm)).toContain(copy.noMatch);
		await vm.send('フォルダー「休日」のタスクを見せて');
		expect(current(vm).answers[0].table?.rows[0][0]).toBe('料理');
	});
	it('サブタスクの作成、完了、削除で親を変更しない', async () => {
		const vm = mount();
		await vm.send('タスク「料理」を作成');
		await vm.send('タスク「料理」にサブタスク「買い物」を追加');
		expect(todos).toMatchObject([{ text: '料理', done: false, subtasks: [{ text: '買い物', done: false }] }]);
		await vm.send('タスク「料理」のサブタスク「買い物」を完了');
		expect(todos).toMatchObject([{ text: '料理', done: false, subtasks: [{ text: '買い物', done: true }] }]);
		await approve(vm, 'タスク「料理」のサブタスク「買い物」を削除', 'subtask.delete');
		expect(todos).toMatchObject([{ text: '料理', archivedAt: null, subtasks: [] }]);
	});
	it('期限やメモだけを消し、タスクはアーカイブしない', async () => {
		const vm = mount();
		await vm.send('タスク「掃除」を作成');
		Object.assign(todos[0], { due: '2027-03-05', time: '08:30', comment: '掃除機の充電' });
		await vm.send('タスク「掃除」の期限を消して');
		expect(todos[0].due).toBeUndefined();
		expect(todos[0].comment).toBe('掃除機の充電');
		await vm.send('タスク「掃除」のメモを消して');
		expect(todos).toMatchObject([{ text: '掃除', comment: '', archivedAt: null }]);
	});
	it('間隔も尊重し、自然な日付の質問に繰り返し予定を含めて答える', async () => {
		const vm = mount();
		await vm.send('2週間ごとに「ゴミ出し」をタスクに追加');
		expect(todos).toMatchObject([{ text: 'ゴミ出し', recurrence: { frequency: 'weekly', interval: 2 } }]);
		await vm.send(event);
		const tomorrow = String(events[0].date);
		const earlier = new Date(Date.parse(tomorrow) - 14 * 86400000).toISOString().slice(0, 10);
		Object.assign(events[0], { date: earlier, recurrence: { frequency: 'weekly', interval: 2 } });
		await vm.send('明日の予定は？');
		expect(current(vm).answers[0].table?.rows).toEqual([[tomorrow, '15:00', '', '読書会']]);
		expect(events).toHaveLength(1);
	});
});

describe('アプリを開く依頼', () => {
	it.each([
		['カレンダーを開いて', '/hatask?tab=cal'], ['「お花」を起動して', '/hatask?tab=garden'],
		['ドライブに移動して', '/my/drive'], ['カレンダーに移動して', '/hatask?tab=cal'],
		['チャンネルをひらいて', '/channels'], ['ドライブを開いてください', '/my/drive'],
		['HataSideStudioを開いて', '/hata-side-studio'], ['リバーシを開いて', '/reversi'],
		['つみつみハタキュを開いて', '/hatakyu-tower'], ['ハタキュタワーを起動して', '/hatakyu-tower'],
	])('一意に特定できた画面だけを開く %s', async (message, path) => {
		const vm = mount();
		await vm.send(message);
		expect(current(vm).answers.at(-1), lastText(vm)).toMatchObject({ autoOpen: true, links: [{ path }] });
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
	});
	it.each(['プロフィール共有用の二次元コードを見せて', 'プロフのQRを出して', '自分のQRコード', 'マイプロフィールの2次元コードを表示して'])('本人のプロフィール共有だけを表示する %s', async message => {
		const vm = mount();
		await vm.send(message);
		expect(current(vm).answers.at(-1), lastText(vm)).toMatchObject({ text: 'プロフィールの二次元コード', profileQr: true, links: [{ path: '/qr' }] });
	});
	it.each(['トレンドを開いて', 'グローバルの投稿を開いて', 'DMを開いて', 'https://example.comを開いて', 'ドライブは開かないで', 'リストを開いて'])('制限対象・任意のURL・否定では起動しない %s', async message => {
		const vm = mount();
		await vm.send(message);
		expect(current(vm).answers.some(t => t.autoOpen)).toBe(false);
	});
});

describe('アプリを指定した依頼', () => {
	const now = new Date().toISOString();
	const notifications = [
		{ id: 'n1', createdAt: now, type: 'reaction', user: { username: 'alice' }, isRead: false },
		{ id: 'n2', createdAt: now, type: 'follow', user: { username: 'bob' }, isRead: true },
	];
	beforeEach(() => {
		$i!.policies.canAccessHataFeed = true;
		other = path => {
			switch (path) {
				case 'hata/hatady/notifications': return notifications;
				case 'hata/hatady/notifications/unread-count': return { count: 6 };
				case 'hata/feedback/notifications': return { unreadCount: 1, notifications: [{ id: 'feed1', createdAt: now, type: 'newComment', message: 'フィードのコメント', isRead: false }] };
				case 'hata/feedback/issues/status-counts': return { total: 3, open: 2, planned: 1 };
				case 'hata/hatady/search': return { bookmarks: [{ name: 'しおりの目印', userId: 'me' }, { name: '他の人の記録', userId: 'someone' }], logs: [{ title: '範囲外' }] };
				case 'hata/hatady/stats': return { daily: [{ date: '2020-01-05', count: 10, seconds: 1800 }, { date: now.slice(0, 10), count: 2, seconds: 4500 }] };
				case 'hata/hatady/streaks': return { current: 5, best: 11, periods: [{ start: '2026-01-01', end: '2026-01-11', days: 11 }] };
				case 'hata/hatady/following/list': return [];
				case 'users/search': return [{ id: 'remote', username: 'alice', host: 'elsewhere.example' }, { id: 'aliceId', username: 'alice' }];
				default: return {};
			}
		};
	});
	it('通常通知は未読のまま内容とリンクを表示し、履歴には要約だけを残す', async () => {
		other = path => path === 'hata/hatabo/notifications' ? [
			{ type: 'reaction', createdAt: now, account: '@example', noteId: 'note1', reaction: ':star:', body: '通知対象の本文', isRead: false },
			{ type: 'reply', createdAt: now, account: '@someone', noteId: 'note2', body: '返信の本文', isRead: true },
		] : [];
		const vm = mount();
		await vm.send('未読の通知の内容を見せて');
		expect(current(vm).answers[0].notices).toMatchObject([{ body: '通知対象の本文', reaction: ':star:', path: '/notes/note1', read: false }]);
		expect(calls('hata/hatabo/finish').at(-1)?.answer).toBe(copy.checkedNotifications);
		await vm.send('通知は何件？');
		expect(current(vm).answers[0].notices).toBeUndefined();
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
	});
	it('通知を表示する依頼で未読数や返信の表示設定を変更しない', async () => {
		other = path => path === 'hata/hatabo/notifications' ? [
			{ type: 'reaction', createdAt: now, noteId: 'note1', body: 'リアクション本文', isRead: false },
			{ type: 'reply', createdAt: now, noteId: 'note2', body: '返信の本文', isRead: true },
		] : [];
		const vm = mount();
		for (const query of ['未読通知の数を表示して', '通知の未読数を教えて']) {
			await vm.send(query);
			const answer = current(vm).answers[0];
			expect(answer.text, query).toContain('1');
			expect(answer.notices).toBeUndefined();
		}
		await vm.send('通知内の返信を表示して');
		expect(current(vm).answers[0].notices?.map(t => t.body)).toEqual(['返信の本文']);
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
	});
	it('実績と書き出しは翻訳し、未知の内部名を表示しない', async () => {
		other = path => path === 'hata/hatabo/notifications' ? [
			{ type: 'achievementEarned', createdAt: now, body: 'welcomeToHatask', isRead: false },
			{ type: 'achievementEarned', createdAt: now, body: 'unknownAchievement', isRead: true },
			{ type: 'exportCompleted', createdAt: now, body: 'note', isRead: false },
			{ type: 'exportCompleted', createdAt: now, body: 'constructor', isRead: true },
		] : [];
		const vm = mount();
		await vm.send('今来てる通知をみせて');
		expect(current(vm).answers[0].notices).toMatchObject([
			{ body: 'Hataskへようこそ', path: '/my/achievements' },
			{ body: undefined }, { body: 'ノート' }, { body: undefined },
		]);
	});
	it('HatadyとHataFeedを別々に照会し、通常の通知にも既読にも影響しない', async () => {
		const vm = mount();
		await vm.send('Hatadyの未読通知を見せて');
		const rows = current(vm).answers[0].notices;
		expect(rows).toHaveLength(1);
		expect(rows![0].actor).toBe('@alice');
		await vm.send('HataFeedの通知を見せて');
		expect(JSON.stringify(current(vm).answers)).toContain('フィードのコメント');
		await vm.send('Hatadyの未読の通知は何件？');
		expect(current(vm).answers[0].table?.rows[0][1]).toBe(6);
		for (const endpoint of ['hata/hatabo/notifications', 'hata/hatady/notifications/mark-all-read', 'hata/feedback/notifications/read', 'hata/hatabo/receipt']) {
			expect(calls(endpoint)).toHaveLength(0);
		}
	});
	it.each([
		'Hatadyのリアクション通知を全部既読にして', 'Hatadyの@aliceからの通知を全部既読にして',
		'Hatadyの「旅行」の通知をすべて既読にして', 'HataFeedのコメント通知だけを全て既読にして',
		'HataFeedの先週の通知を全部既読にして', 'Hatadyの通知を0件まとめて既読にして',
		'HataFeedの通知を全て既読にしないで', 'Hatadyの通知を２件だけ全部既読にして',
		'Hatadyの通知を１件以外全部既読にして', 'HatadyとHataFeedの通知をまとめて既読にして',
	])('条件付きの既読操作をアプリ全体に広げない %s', async raw => {
		const vm = mount();
		const run = vm.send(raw);
		await vi.waitFor(() => expect(vm.review.value || !vm.active.value).toBeTruthy(), { interval: 5 });
		expect(vm.review.value).toBeNull();
		await run;
		expect(calls('hata/hatady/notifications/mark-all-read')).toHaveLength(0);
		expect(calls('hata/feedback/notifications/read')).toHaveLength(0);
	});
	it('明示的な全件既読と、選択した一件の既読は別の操作として確認する', async () => {
		const vm = mount();
		await vm.send('Hatadyの通知を既読にして');
		const choice = vm.waiting.value!.question.choices![0];
		const run = vm.send(choice.label, { patch: choice.patch });
		await until(vm, 'review');
		expect(vm.review.value!.change.payload).toMatchObject({ id: 'n1' });
		vm.review.value!.choose('approve');
		await run;
		expect(calls('hata/hatady/notifications/mark-as-read')).toEqual([{ notificationIds: ['n1'] }]);
		expect(calls('hata/hatady/notifications/mark-all-read')).toHaveLength(0);
		await approve(vm, 'Hatadyの通知をすべて既読にして', 'appNotification.read');
		await approve(vm, 'HataFeedの未読通知を全て既読にして', 'appNotification.read');
		expect(calls('hata/hatady/notifications/mark-all-read')).toEqual([{}]);
		expect(calls('hata/feedback/notifications/read')).toEqual([{}]);
	});
	it('アプリ指定かつ明示的な一括既読は承認してから実行する', async () => {
		const vm = mount();
		await approve(vm, 'HataFeedの通知を全て既読にして', 'appNotification.read');
		expect(calls('hata/feedback/notifications/read')).toEqual([{}]);
		expect(calls('hata/hatady/notifications/mark-all-read')).toHaveLength(0);
	});
	it('Hatadyで対象を絞り込んだ横断検索を行う', async () => {
		const vm = mount();
		await vm.send('Hatadyのしおりから「目印」を検索して');
		expect(calls('hata/hatady/search')).toMatchObject([{ types: ['bookmarks'], query: '目印' }]);
		const rows = current(vm).answers[0].table?.rows;
		expect(rows).toHaveLength(1);
		expect(rows![0]).toContain('しおりの目印');
	});
	it('集計の質問で記録やイシューを作成しない', async () => {
		const vm = mount();
		await vm.send('Hatadyで今月の合計時間は？');
		expect(current(vm).answers[0].table?.rows).toContainEqual([copy.minutes, 75]);
		await vm.send('Hatadyは何日連続？');
		expect(lastText(vm)).toContain('11日');
		await vm.send('HataFeedの自分のイシューの件数は？');
		expect(current(vm).answers[0].table?.rows).toContainEqual([copy.totalLabel, 3]);
		expect(calls('hata/feedback/issues/status-counts')).toMatchObject([{ createdById: 'me' }]);
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
	});
	it('HataFeedの利用ロールがなければ通知も集計も取得しない', async () => {
		$i!.policies.canAccessHataFeed = false;
		const vm = mount();
		await vm.send('HataFeedの通知一覧');
		expect(lastText(vm)).toContain(copy.notAllowed);
		await vm.send('HataFeedのイシュー件数を教えて');
		expect(lastText(vm)).toContain(copy.notAllowed);
		expect(calls('hata/feedback/notifications')).toHaveLength(0);
		expect(calls('hata/feedback/issues/status-counts')).toHaveLength(0);
	});
	it('Hatadyのフォローを通常のフォローや同名の外部アカウントと区別する', async () => {
		const vm = mount();
		await approve(vm, 'Hatadyで@aliceをフォローして', 'hatadyFollow.create');
		expect(calls('hata/hatady/following/create')).toEqual([{ userId: 'aliceId' }]);
		expect(calls('following/create')).toHaveLength(0);
	});
});

describe('ノートを操作する会話', () => {
	let note: Data;
	let deleted: boolean;
	beforeEach(() => {
		deleted = false;
		note = {
			id: 'n1', user: { id: 'me', host: null, username: 'me' }, userId: 'me', text: '旅行', cw: null, visibility: 'home',
			localOnly: true, fileIds: ['f1'], createdAt: new Date().toISOString(),
		};
		other = (path, data) => {
			switch (path) {
				case 'notes/show': return structuredClone(note);
				case 'notes/search': case 'notes/timeline': case 'users/notes': return [structuredClone(note)];
				case 'notes/create':
					note = { ...note, ...data };
					return { createdNote: structuredClone(note) };
				case 'notes/update': note.text = data.text; return {};
				case 'notes/delete': deleted = true; return {};
				default: throw Error(path);
			}
		};
	});
	it.each([
		'「雨」を非公開で投稿して', '非公開で「雨」と投稿して', '「雨」を自分だけに見えるように投稿して',
		'「雨」を自分のみに投稿して', '「雨」を指名で投稿して', '「雨」を本人限定で投稿', '私だけに「雨」と投稿',
		'「旅行」を非公開でリノートして', '「旅行」を自分だけにリノートして', '「旅行」を公開しないで投稿',
		'「雨」をプライベートで投稿して', '「雨」を自分以外には見えないように投稿して',
		'「雨」を本人に限って公開して投稿', '自分にしか見えないように「雨」と投稿',
		'「雨」を限定公開で投稿して', '「雨」を他の人に見せないように投稿して',
	])('対応できない範囲を既定値や公開に置き換えない %s', async raw => {
		const vm = mount();
		const run = vm.send(raw);
		await vi.waitFor(() => expect(vm.review.value || !vm.active.value).toBeTruthy(), { interval: 5 });
		expect(vm.review.value).toBeNull();
		await run;
		expect(calls('notes/create')).toHaveLength(0);
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
		expect(lastText(vm)).toBeTruthy();
	});
	it.each([
		['「非公開で投稿」を公開で投稿して', '非公開で投稿', 'public'],
		['「雨」をフォロワー限定で投稿して', '雨', 'followers'],
		['「雨」をフォロワー限定公開で投稿して', '雨', 'followers'],
		['フォロワー限定公開で「雨」と投稿して', '雨', 'followers'],
		['「お知らせ」をローカル限定公開で投稿して', 'お知らせ', 'public'],
		['「他の人に見せないで」をホームに投稿して', '他の人に見せないで', 'home'],
		['ホームで「明日」と投稿して', '明日', 'home'],
		['「自分だけの時間」を投稿', '自分だけの時間', 'home'],
	])('本文に含まれる語を公開範囲にせず、指定した範囲で承認後だけ投稿する %s', async (raw, text, visibility) => {
		const vm = mount();
		await approve(vm, raw, 'note.create');
		expect(calls('notes/create')).toMatchObject([{ text, visibility }]);
	});

	it('依頼を編集して再送してもノートを増やさず、添付ファイルを維持する', async () => {
		const vm = mount();
		await approve(vm, '今日はいい天気だね、と投稿', 'note.create');
		const edit = current(vm);
		const run = vm.send('「やっぱり晴れた！」と投稿', { edit });
		await until(vm, 'review');
		const change = vm.review.value!.change;
		expect(change.kind).toBe('note.edit');
		expect(change.answer.notes).toMatchObject([{ text: 'やっぱり晴れた！', previous: '今日はいい天気だね', visibility: 'home', localOnly: true }]);
		vm.review.value!.choose('approve');
		await run;
		expect(calls('notes/create')).toHaveLength(1);
		expect(calls('notes/update')).toMatchObject([{ noteId: 'n1', text: 'やっぱり晴れた！', fileIds: ['f1'] }]);
		expect(current(vm).answers.at(-1)?.notes?.[0].note?.text).toBe('やっぱり晴れた！');
	});
	it('確認中に元の本文が変わったら削除しない', async () => {
		const vm = mount();
		const run = vm.send('「旅行」という投稿を削除');
		await until(vm, 'review');
		expect(vm.review.value!.change.answer.notes?.[0].note?.text).toBe('旅行');
		note.text = '変更後の文章';
		vm.review.value!.choose('approve');
		await run;
		expect(lastText(vm)).toContain(copy.stale);
		expect(deleted).toBe(false);
	});
	it('ノートの編集権限がなければ編集を実行しない', async () => {
		$i!.policies.canEditNote = false;
		const vm = mount();
		await vm.send('「旅行」のノートを「出張」に編集');
		expect(lastText(vm)).toContain(copy.notAllowed);
		expect(calls('notes/update')).toHaveLength(0);
	});
	it('ローカル限定を保ったリノートは明示的な確認後に実行する', async () => {
		const vm = mount();
		await approve(vm, '「旅行」をフォロワー限定でリノート', 'note.renote');
		expect(calls('notes/create')).toEqual([{ renoteId: 'n1', visibility: 'followers', localOnly: true }]);
	});
	it('ホーム公開のノートを全体へリノートする指示では範囲を聞き返す', async () => {
		const vm = mount();
		await vm.send('「旅行」を公開でリノート');
		expect(lastText(vm)).toContain(copy.chooseAudience);
		expect(calls('notes/create')).toHaveLength(0);
	});
	it('投稿者・検索範囲・期間・語句を同時に適用して外部・非表示・指名投稿を除外する', async () => {
		const vm = mount();
		const date = new Date();
		date.setDate(date.getDate() - 7);
		const alice = { ...note, userId: 'a1', user: { username: 'alice', id: 'a1' }, createdAt: date.toISOString() };
		other = path => path === 'users/search' ? [alice.user] : [
			alice, { ...alice, id: 'hidden', isHidden: true }, { ...alice, id: 'dm', visibility: 'specified' },
			{ ...alice, id: 'quote', renote: { ...note, user: { host: 'other.example' } } },
			{ ...alice, id: 'other', userId: 'a2' }, { ...alice, id: 'earlier', createdAt: '2001-02-03' },
		];
		await vm.send('先週のローカルで@aliceの「旅行」を検索');
		const params = calls('notes/local-timeline')[0];
		expect(params.sinceDate).toBeLessThan(+date);
		expect(params.untilDate).toBeGreaterThan(+date);
		expect(current(vm).answers[0].notes?.map(r => r.note?.id)).toEqual(['n1']);
	});
	it('アカウントに外部ホストが付いている検索はAPIを呼ばない', async () => {
		const vm = mount();
		await vm.send('@alice@example.comの投稿を検索');
		expect(lastText(vm)).toContain(copy.restricted);
		expect(calls('users/search')).toEqual([]);
		expect(calls('notes/search')).toEqual([]);
	});
	it('昨日と指定された削除で今日の投稿を提案しない', async () => {
		const vm = mount();
		await vm.send('昨日の投稿を削除して再編集');
		expect(lastText(vm)).toContain(copy.noMatch);
		expect(deleted).toBe(false);
		expect(calls('users/notes')[0].untilDate).toBeLessThanOrEqual(Date.now());
	});
});

describe('HataFeedの操作対象', () => {
	const issue = {
		id: 'issue18', number: 18, title: '端末の表示', description: '画像のずれ', status: 'open', closed: false, createdAt: '2026-12-01',
		updatedAt: '2026-12-03', projectId: 'project1', category: 'bug', priority: 'normal', isAgreed: false, pinned: false,
	};
	const comment = {
		id: 'comment1', feedbackId: 'issue18', user: { id: 'me', username: 'me' }, text: '手順です',
		createdAt: '2026-12-02', updatedAt: null, myReaction: null, mark: null,
	};
	const another = { ...comment, id: 'comment2', user: { id: 'someone', username: 'someone' }, text: 'ありがとう' };
	let items: Data[];
	let allowManage: boolean;
	let isClosed: boolean;
	beforeEach(() => {
		$i!.policies.canAccessHataFeed = true;
		items = [comment, another];
		allowManage = false;
		isClosed = false;
		other = (path, data) => {
			switch (path) {
				case 'hata/feedback/available': return { available: true, isStaff: false };
				case 'hata/feedback/issues/show': return { issue: { ...issue, closed: isClosed }, canManage: allowManage };
				case 'hata/feedback/projects': return [{ id: 'project1', name: 'Hataskey', isOfficial: true }];
				case 'hata/feedback/issues': return [issue];
				case 'hata/feedback/emoji-quota': return { remaining: 2, limit: 3 };
				case 'hata/feedback/issues/create': return issue;
				case 'hata/feedback/comments': return items;
				case 'hata/feedback/comments/delete': return;
				case 'hata/feedback/comments/create': return { ...comment, text: data.text, id: 'new' };
				case 'hata/feedback/comments/react': return { reacted: true };
				case 'hata/feedback/comments/mark': return { ...comment, mark: data.mark };
				case 'hata/feedback/agree': return { isAgreed: true };
			}
			throw Error(path);
		};
	});
	it('イシューは依頼が具体的でも通常のウィザードを経て作成する', async () => {
		const vm = mount();
		await vm.send('「表示が崩れる」のイシューを作成');
		await openDraft(vm);
		expect(form).toHaveBeenLastCalledWith({ name: 'HataFeedIssueWizard' }, expect.objectContaining({
			initialTitle: '表示が崩れる', projectId: 'project1',
		}), expect.anything());
		expect(calls('hata/feedback/issues/create')).toHaveLength(0);
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
	});
	it('カテゴリ・優先度・説明を通常のウィザードへ渡す', async () => {
		const vm = mount();
		await vm.send('不具合のイシュー「表示が崩れる」を作成、優先度は高、説明「開くと重なる」');
		await openDraft(vm);
		expect(form).toHaveBeenLastCalledWith({ name: 'HataFeedIssueWizard' }, expect.objectContaining({
			initialTitle: '表示が崩れる', initialCategory: 'bug', initialPriority: 'high', initialDescription: '開くと重なる',
		}), expect.anything());
		expect(calls('hata/feedback/issues/create')).toHaveLength(0);
	});
	it.each([
		['カスタム絵文字「hana_01」を申請して', false],
		['カスタム絵文字「hana_01」を追加して', false],
		['カスタム絵文字「hana_01」を追加して', true],
	] as const)('通常の申請・追加に案内し、代理で送信や同意をしない (%s / 追加権限 %s)', async (message, manage) => {
		const vm = mount();
		$i!.policies.canManageCustomEmojis = manage;
		try {
			await vm.send(message);
			expect(current(vm).answers.at(-1)?.links?.[0]?.path, lastText(vm)).toBe('/hatafeed?tab=emoji&newEmoji=hana_01');
			expect(calls('hata/feedback/emoji-quota')).toHaveLength(manage ? 0 : 1);
			expect(calls('hata/feedback/emoji-requests/create')).toHaveLength(0);
			expect(calls('admin/emoji/add')).toHaveLength(0);
			expect(calls('hata/hatabo/receipt')).toHaveLength(0);
		} finally {
			$i!.policies.canManageCustomEmojis = false;
		}
	});
	it('番号からコメントを照会し、引用した文を新たに投稿する', async () => {
		const vm = mount();
		await vm.send('イシュー #18 のコメントを見せて');
		expect(current(vm).answers.at(-1)?.table?.rows).toHaveLength(2);
		expect(calls('hata/feedback/issues/show')[0]).toEqual({ number: 18 });
		await approve(vm, 'HataFeedのイシュー #18 に「追加で報告します」とコメント', 'issue.comment');
		expect(calls('hata/feedback/comments/create')).toEqual([{ issueId: 'issue18', text: '追加で報告します' }]);
	});
	it('コメントの削除は対象が未指定なら選択を待ち、本体を削除しない', async () => {
		const vm = mount();
		await vm.send('イシュー #18 のコメントを削除');
		const choices = vm.waiting.value?.question.choices;
		expect(choices, lastText(vm)).toHaveLength(2);
		const choice = choices!.find(t => t.patch.parentId === 'comment1')!;
		const run = vm.send(choice.label, { patch: choice.patch });
		await until(vm, 'review');
		expect(vm.review.value?.change.danger).toBe(true);
		vm.review.value!.choose('approve');
		await run;
		expect(calls('hata/feedback/comments/delete')).toEqual([{ commentId: 'comment1' }]);
		expect(calls('hata/feedback/issues/delete')).toHaveLength(0);
	});
	it('権限のない他人のコメントや否定された操作には手を加えない', async () => {
		const vm = mount();
		await vm.send('HataFeedの#18のコメント「ありがとう」を削除');
		expect(lastText(vm)).toContain(copy.notAllowed);
		await vm.send('イシュー#18のコメント「手順です」を削除しないで');
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
	});
	it('承認待ちの変更や管理権限の喪失を検出する', async () => {
		const vm = mount();
		allowManage = true;
		const run = vm.send('イシュー#18のコメント「ありがとう」を削除');
		await until(vm, 'review');
		allowManage = false;
		vm.review.value!.choose('approve');
		await run;
		expect(calls('hata/feedback/comments/delete')).toHaveLength(0);
		const second = vm.send('イシュー#18のコメント「手順です」に重要マークを付けて');
		await until(vm, 'review');
		items = [{ ...comment, text: '別の投稿' }];
		vm.review.value!.choose('approve');
		await second;
		expect(calls('hata/feedback/comments/mark')).toHaveLength(0);
	});
	it('マークとリアクションは別々に扱い、同じ絵文字を再指定しても解除しない', async () => {
		const vm = mount();
		await approve(vm, 'イシュー#18のコメント「手順です」に重要マークを付けて', 'issue.markComment');
		expect(calls('hata/feedback/comments/mark')).toEqual([{ commentId: 'comment1', mark: 'important' }]);
		await approve(vm, 'イシュー#18のコメント「ありがとう」に「:hello:」でリアクション', 'issue.reactComment');
		items = [{ ...another, myReaction: ':hello:' }];
		await vm.send('イシュー#18のコメント「ありがとう」に「:hello:」でリアクション');
		expect(calls('hata/feedback/comments/react')).toEqual([{ commentId: 'comment2', reaction: ':hello:' }]);
		expect(lastText(vm)).toContain(copy.noChanges);
	});
	it('「質問」の印は、自分のコメントでもイシューを管理できる人だけが付けられる', async () => {
		const vm = mount();
		await vm.send('イシュー#18のコメント「手順です」に質問マークを付けて');
		expect(lastText(vm)).toContain(copy.notAllowed);
		allowManage = true;
		const run = vm.send('イシュー#18のコメント「手順です」に質問マークを付けて');
		await until(vm, 'review');
		allowManage = false;
		vm.review.value!.choose('approve');
		await run;
		expect(calls('hata/feedback/comments/mark')).toHaveLength(0);
		allowManage = true;
		await approve(vm, 'イシュー#18のコメント「手順です」に質問マークを付けて', 'issue.markComment');
		expect(calls('hata/feedback/comments/mark')).toEqual([{ commentId: 'comment1', mark: 'question' }]);
	});
	it('返信先を付け、終了済みなら新しい返信は送らない', async () => {
		const vm = mount();
		await approve(vm, 'イシュー#18のコメント「ありがとう」に「こちらこそ」と返信', 'issue.replyComment');
		isClosed = true;
		await vm.send('イシュー#18のコメント「ありがとう」に「またね」と返信');
		expect(lastText(vm)).toContain(copy.closed);
		expect(calls('hata/feedback/comments/create')).toEqual([{ issueId: 'issue18', replyToId: 'comment2', text: 'こちらこそ' }]);
	});
	it('イシューへの賛同は明示承認し、同名の起票は候補を出す', async () => {
		const vm = mount();
		await approve(vm, 'イシュー#18に賛同して', 'issue.agree');
		expect(calls('hata/feedback/agree')).toEqual([{ issueId: 'issue18' }]);
		await vm.send('イシュー「端末の表示」を作成');
		expect(vm.waiting.value?.question.choices, lastText(vm)).toHaveLength(2);
		expect(calls('hata/feedback/issues/create')).toHaveLength(0);
	});
});

describe('お花のお世話と図鑑', () => {
	const harvested = { id: 'old', speciesId: 'rose', name: 'バラ', nickname: 'よぞら', season: 'winter', hanakotoba: '愛', harvestedAt: '2026-10-10', memory: ['本を読んだ'], rare: true };
	const growing = { id: 'plant', name: 'スミレ', season: 'spring', progress: 50, hanakotoba: '誠実', totalMinutes: 600, targetMinutes: 1200, memory: ['読書'] };
	let flower = growing;
	let drops: number;
	let visibility: string;
	beforeEach(() => {
		flower = growing;
		drops = 5;
		visibility = 'private';
		const state = () => ({
			flower, drops, store: 20, today: { todo: 2, hatady: 1, login: 1 }, caps: { todo: 5, hatady: 5, login: 1 },
			rules: { todoMinAgeMinutes: 20, todoMinLength: 3, hatadyGapSeconds: 125 },
			zukan: { catalog: [{ id: 'rose', season: 'winter' }], entries: [harvested], seedAvailable: ['winter'], rareSeeds: [], seedClaimed: [], unlockedSeasons: ['spring'] },
			festival: { id: 'festival23', rewardFlower: '雪の花', total: 27, goal: 50, bloomedAt: null, endsAt: '2026-12-31', season: 'winter', participated: true, recentParticipants: [] },
		});
		other = (path, data) => {
			switch (path) {
				case 'hatask/flowers/list': return { myVisibility: visibility };
				case 'hatask/flowers/visibility/update': visibility = String(data.visibility); return;
				case 'hatask/flowers/drops/pour': drops--; return state();
				case 'hatask/flowers/harvest': return { ...state(), entry: { nickname: data.nickname } };
				case 'hatask/flowers/zukan/claim-seed':
				case 'hatask/flowers/rename':
				case 'hatask/flowers/state': return state();
				default: throw Error(path);
			}
		};
	});
	it.each(['みんなの花壇に雫をいれる', '花壇にしずくを入れて', 'みんなのかだんにしずくを足して', 'みんなの花壇へ水をあげて'])('花壇に1粒だけ注ぐ %s', async message => {
		const vm = mount();
		await approve(vm, message, 'flower.pour');
		expect(calls('hatask/flowers/drops/pour')).toMatchObject([{ target: 'festival', festivalId: 'festival23' }]);
	});
	it('注ぎ先が不明なら選んで承認するまで雫を使わない', async () => {
		const vm = mount();
		await vm.send('雫を入れて');
		expect(vm.waiting.value?.question.choices?.map(c => c.patch.target)).toEqual(['self', 'festival']);
		expect(calls('hatask/flowers/drops/pour')).toHaveLength(0);
	});
	it('Hataskを明示した依頼を予定作成と取り違えず、自分の花と花壇で注ぎ先を分ける', async () => {
		const vm = mount();
		await approve(vm, 'Hataskのお花に雫を注いで', 'flower.pour');
		await approve(vm, 'みんなのお花に水をあげて', 'flower.pour');
		expect(calls('hatask/flowers/drops/pour')).toMatchObject([{ target: 'self' }, { target: 'festival', festivalId: 'festival23' }]);
		expect(events).toHaveLength(0);
		expect(drops).toBe(3);
	});
	it('否定・過去形・方法の質問や複数回の指定は一度も注がない', async () => {
		const vm = mount();
		for (const message of ['花には水をあげないで', 'お花に水をあげた', 'お花の水やりの方法を教えて', '花に雫を二つ注いで', 'お花に雫を注いだらどうなる？', 'みんなの花壇に雫を入れないで', '雫を花壇に入れたよ', '花壇に雫を2個入れて']) await vm.send(message);
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
		expect(calls('hatask/flowers/drops/pour')).toHaveLength(0);
	});
	it('残りの雫がないときと、承認前に次の花になったときは消費しない', async () => {
		const vm = mount();
		const run = vm.send('お花に水やりして');
		await until(vm, 'review');
		flower = { ...growing, id: 'newPlant' };
		vm.review.value!.choose('approve');
		await run;
		drops = 0;
		await vm.send('花壇に雫を注いで');
		expect(lastText(vm)).toContain(copy.noDrops);
		expect(calls('hatask/flowers/drops/pour')).toHaveLength(0);
	});
	it('収穫の可否と指定した名前を確認し、収穫済みの花の名前も変更する', async () => {
		const vm = mount();
		await vm.send('お花を収穫して');
		expect(lastText(vm)).toContain(copy.notReady);
		flower = { ...growing, progress: 100 };
		await approve(vm, 'お花を収穫して「こすもす」にして', 'flower.harvest');
		expect(calls('hatask/flowers/harvest')[0]).toMatchObject({ flowerId: 'plant', nickname: 'こすもす' });
		await approve(vm, '図鑑の「よぞら」の名前を「ほし」に変更', 'flower.rename');
		expect(calls('hatask/flowers/rename')[0]).toMatchObject({ flowerId: 'old', nickname: 'ほし' });
	});
	it('種の季節が違うときは別の種で代用しない', async () => {
		const vm = mount();
		await vm.send('夏の種を受け取って');
		expect(lastText(vm)).toContain(copy.noSeed);
		await approve(vm, '冬の種を受け取って', 'flower.seed');
		expect(calls('hatask/flowers/zukan/claim-seed')).toMatchObject([{ season: 'winter' }]);
	});
	it('公開範囲の指定と承認中の変更を検出する', async () => {
		const vm = mount();
		await approve(vm, 'お花の公開範囲をフォロワーにして', 'flower.visibility');
		expect(visibility).toBe('followers');
		const run = vm.send('お花を非公開にして');
		await until(vm, 'review');
		visibility = 'public';
		vm.review.value!.choose('approve');
		await run;
		expect(visibility).toBe('public');
		expect(calls('hatask/flowers/visibility/update')).toHaveLength(1);
	});
	it.each([
		['今の雫の数は？', 'ToDo'], ['花まつりの状況をみせて', '雪の花'], ['お花図鑑の達成率は？', '1 / 1'],
		['花図鑑を見せて', 'よぞら'], ['図鑑の「よぞら」の思い出を教えて', '本を読んだ'], ['雫の獲得条件を教えて', '125秒'],
	])('記録とサーバーの規則から回答する %s', async (message, expected) => {
		const vm = mount();
		await vm.send(message);
		expect(JSON.stringify(current(vm).answers.at(-1)?.table ?? null), lastText(vm)).toContain(expected);
	});
});

describe('アプリ一覧の表示名からの起動', () => {
	beforeEach(() => {
		$i!.policies.canAccessHataFeed = true;
		$i!.policies.canUseMascot = true;
		$i!.policies.canUseHatalyze = true;
		$i!.isModerator = true;
		vi.mocked(hataskRecapScreenVisible).mockReturnValue(true);
	});
	afterEach(() => {
		Reflect.deleteProperty($i!.policies, 'canUseMascot');
		Reflect.deleteProperty($i!.policies, 'canUseHatalyze');
		Reflect.deleteProperty($i!, 'isModerator');
		vi.mocked(hataskRecapScreenVisible).mockReturnValue(false);
	});
	it.each(HATAGOES_CATALOG)('$id の表示名で利用可能な画面だけを起動確認につなぐ', async screen => {
		const vm = mount();
		const initialForms = form.mock.calls.length;
		const expected = await featureLink(screen);
		for (const message of new Set([screen.label + 'を開いて', launchExample(screen)])) {
			await vm.send(message);
			const answer = current(vm).answers[0];
			if (expected) {
				expect(answer?.autoOpen, message + ' · ' + lastText(vm)).toBe(true);
				expect(answer.links).toHaveLength(1);
				expect(answer.links?.[0].label).toBe(expected.label);
				expect(answer.links?.[0].path).toBe(expected.path);
				expect(!!answer.links?.[0].open).toBe(!!expected.open);
			} else {
				expect(answer?.links?.some(link => link.path === screen.path)).toBeFalsy();
			}
		}
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
		expect(form).toHaveBeenCalledTimes(initialForms);
	});
	it.each([
		['ページを開いてもらえますか？', '/pages'],
		['Hatadyのじぶんを開いてください', '/hatady?tab=profile'],
		['HataFeedのイシューを開いてくれますか？', '/hatafeed?tab=issues'],
		['リバーシを起動してほしいです', '/reversi'],
	])('ていねいな言い方でも起動前に確認する %s', async (message, path) => {
		const vm = mount();
		await vm.send(message);
		expect(current(vm).answers[0], lastText(vm)).toMatchObject({ autoOpen: true, links: [{ path }] });
	});
	it.each(['HataFeedのロードマップを開きたい', 'ロードマップをひらいて', '次のロードマップを表示して'] as const)('%s は起動時だけ内容を先読みしない', async raw => {
		other = name => name === 'hata/feedback/available' ? { available: true } : [];
		const vm = mount();
		await vm.send(raw);
		const inspect = raw.includes('表示して');
		expect(calls('hata/feedback/available')).toHaveLength(inspect ? 1 : 0);
		if (!inspect) expect(current(vm).answers[0], lastText(vm)).toMatchObject({ autoOpen: true, links: [{ path: '/hatafeed?tab=roadmap' }] });
	});
	it('権限を失った項目を候補に残さない', async () => {
		$i!.isModerator = false;
		$i!.policies.canAccessHataFeed = false;
		$i!.policies.canUseMascot = false;
		vi.mocked(hataskRecapScreenVisible).mockReturnValue(false);
		const vm = mount();
		for (const screen of HATAGOES_CATALOG.filter(entry => !visible(entry))) {
			await vm.send(screen.label + 'を開いて');
			const answer = current(vm).answers[0];
			expect(answer?.autoOpen, screen.label).toBeFalsy();
			expect(answer?.links?.some(link => link.path === screen.path)).toBeFalsy();
		}
	});
});

describe('アプリの呼び出しと設定', () => {
	it('アプリの依頼に当たらない「…をオンにして」だけを、設定の名前として探す', () => {
		const now = new Date();
		const intentOf = (raw: string) => enrichRequest(parse(raw, null, now)[0], now).intent;
		expect(intentOf('すりガラス効果をオンにして')).toMatchObject({ kind: 'setting', query: 'すりガラス効果', on: true });
		expect(intentOf('フォントをZen 角ゴシック Antiqueにして')).toMatchObject({ kind: 'setting', query: 'フォント', value: 'Zen 角ゴシック Antique' });
		expect(intentOf('動きを減らして')).toMatchObject({ kind: 'setting', phrase: '動きを減らす' });
		expect(intentOf('Misskey のテーマにして')).toMatchObject({ kind: 'setting', misskeyTheme: true });
		expect(intentOf('お花の公開範囲をフォロワーにして').kind).toBe('flower');
		expect(intentOf('返信ボタンを非表示にして').kind).toBe('displayOption');
		expect(intentOf('ダークモードをオンにして').kind).toBe('look');
		expect(intentOf('通知の設定を探して')).toMatchObject({ kind: 'settings', query: '通知' });
	});
	it('以前の設定画面を選んだ端末でも、設定の項目を変える道を使う（新しい道筋は新しい画面で開くため）', () => {
		window.localStorage.setItem('settingsPrevious', 'true');
		onTestFinished(() => window.localStorage.removeItem('settingsPrevious'));
		const now = new Date();
		const intentOf = (raw: string) => enrichRequest(parse(raw, null, now)[0], now).intent;
		expect(intentOf('すりガラス効果をオンにして')).toMatchObject({ kind: 'setting', on: true });
		expect(intentOf('動きを減らして')).toMatchObject({ kind: 'setting', phrase: '動きを減らす' });
	});
	const pins = ['hatask.today', 'hatask.cal', 'hatask.todo', 'hatask.mood', 'hatask.meal'];
	beforeEach(() => {
		$i!.policies.canAccessHataFeed = true;
		other = path => {
			if (path === 'i/registry/get-all') return Object.fromEntries([...details].map(([key, entry]) => [key, entry.value]));
			throw Error(path);
		};
	});
	it.each([
		['Hatask Appを開いて', '/hatask?tab=hataskapps'], ['Hatask Appのカレンダーを開いて', '/hatask?tab=cal'],
		['Hataskのサポートを開いて', '/hatask?tab=support'], ['Hataskの設定を開いて', '/settings/apps/hatask'],
		['ゲームを開いて', '/games'], ['QRコードを表示して', '/qr'], ['HATAlyzeで分析して', '/hatask/emotion-analysis'],
		['Hatadyの記録を開いて', '/hatady?tab=records'], ['HataFeedのロードマップを開いて', '/hatafeed?tab=roadmap'],
		['気持ちを記録したい', '/hatask?tab=mood'], ['Hataskey AppのHataSideStudioを開いて', '/hata-side-studio'],
	])('実在する画面へ案内して記録を作らない %s', async (message, path) => {
		const vm = mount();
		await vm.send(message);
		expect(current(vm).answers.at(-1)?.links?.[0].path, lastText(vm)).toBe(path);
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
	});
	it('Hataskey Appの一覧に利用できないHataFeedを表示しない', async () => {
		const vm = mount();
		$i!.policies.canAccessHataFeed = false;
		await vm.send('Hataskey Appに何がある？');
		const links = current(vm).answers.at(-1)?.links;
		expect(links?.some(t => t.path === '/hatady?tab=home')).toBe(true);
		expect(links?.some(t => t.path?.includes('hatafeed'))).toBe(false);
		expect(links?.some(t => t.open)).toBe(true);
	});
	it('設定は設定画面のアプリのページへ移る', async () => {
		const vm = mount();
		for (const [name, path] of [['Hatady', '/settings/apps/hatady'], ['HataFeed', '/settings/apps/hatafeed']]) {
			await vm.send(name + 'の設定を開いて');
			expect(current(vm).answers.at(-1)?.links?.[0].path).toBe(path);
		}
	});
	it('機種が未指定なら機種だけ聞き、デスクトップの独立した6枠に保存する', async () => {
		const vm = mount();
		await vm.send('Hataskのタブにお花をピン留めして');
		const choice = vm.waiting.value?.question.choices?.find(c => c.patch.section === 'hataskPinsDesktop');
		expect(choice, lastText(vm)).toBeDefined();
		const run = vm.send(choice!.label, { patch: choice!.patch });
		await until(vm, 'review');
		vm.review.value!.choose('approve');
		await run;
		expect(details.get('hataskPinsDesktop')?.value).toEqual([...pins, 'hatask.garden']);
		expect(details.has('hataskPins')).toBe(false);
		expect(events).toHaveLength(0);
	});
	it('スマホの枠が満杯なら置き換え先を選び、「きょう」を固定したまま保存する', async () => {
		const vm = mount();
		await vm.send('スマホのHataskのタブにお花をピン留めして');
		const choices = vm.waiting.value?.question.choices;
		expect(choices, lastText(vm)).toHaveLength(4);
		expect(choices!.some(t => t.patch.reference === 'hatask.today')).toBe(false);
		const choice = choices!.find(t => t.patch.reference === 'hatask.mood')!;
		const run = vm.send(choice.label, { patch: choice.patch });
		await until(vm, 'review');
		vm.review.value!.choose('approve');
		await run;
		expect(details.get('hataskPins')?.value).toEqual([...pins.slice(0, 3), 'hatask.garden', 'hatask.meal']);
		await approve(vm, 'Hataskのモバイルのお花のピン留めを解除して', 'appPins.configure');
		expect(details.get('hataskPins')?.value).toEqual([...pins.slice(0, 3), 'hatask.meal']);
	});
	it('アプリのピン留めとタブのピン留めは別に扱い、承認前に変わった情報を上書きしない', async () => {
		const vm = mount();
		await approve(vm, 'HataGoesのアプリのピン留めにレシピを追加して', 'appPins.configure');
		expect(details.get('appPins')?.value).toEqual(['hatask.recipe']);
		const run = vm.send('HataskのPCのタブに「お花」をピン留めして');
		await until(vm, 'review');
		details.set('hataskPinsDesktop', { value: ['hatask.today', 'hatask.cal'], updatedAt: 'v2' });
		vm.review.value!.choose('approve');
		await run;
		expect(details.get('hataskPinsDesktop')?.value).toEqual(['hatask.today', 'hatask.cal']);
	});
	it('会話からのモード変更はどちら向きでも承認を求める', async () => {
		const vm = mount();
		await approve(vm, 'HATaboのモードを承認に変更', 'botMode.configure');
		expect(vm.mode.value).toBe('approval');
		const run = vm.send('自動モードに切り替えて');
		await until(vm, 'review');
		vm.review.value!.choose('cancel');
		await run;
		expect(vm.mode.value).toBe('approval');
		expect(details.get('mode')?.value).toBe('approval');
	});
});

describe('Hatadyの学習・運動・読書・コレクション', () => {
	const log = { id: 'l1', userId: 'me', kind: 'study', subject: '英語', title: '長文', durationMinutes: 20, durationSeconds: 1200, tags: ['試験'], visibility: 'private', studiedAt: '2026-12-01T12:00:00Z', body: '過去問' };
	const book = { id: 'b1', userId: 'me', title: '猫', author: '著者', status: 'reading', totalPages: 100, currentPage: 10, visibility: 'private', isFavorite: false, isRecommended: false };
	const movie = { id: 'm1', userId: 'me', title: '海', kind: 'movie', status: 'planned', visibility: 'private', synopsis: '大陸', rating: 7 };
	const game = { ...movie, id: 'g1', title: '日の出', kind: 'game', developer: '小さな会社' };
	const session = { id: 's1', userId: 'me', kind: 'movie_viewing', workId: 'm1', visibility: 'private', durationMinutes: 20, occurredAt: '2026-12-01T12:00:00Z' };
	let marks: Data[];
	let books: Data[];
	let currentLog: Data;
	beforeEach(() => {
		marks = [];
		books = [book];
		currentLog = log;
		other = (path, data) => {
			switch (path) {
				case 'hata/hatady/logs': return [log, { ...log, id: 'l2', userId: 'other' }];
				case 'hata/hatady/logs/show': return currentLog;
				case 'hata/hatady/logs/update': return { ...log, ...data };
				case 'hata/hatady/logs/create': return { ...data, id: 'l3' };
				case 'hata/hatady/logs/delete': return;
				case 'hata/hatady/subjects': return [{ name: '英語', logCount: 1 }, { name: '数学', logCount: 0 }];
				case 'hata/hatady/subjects/delete': return;
				case 'hata/hatady/books': return books;
				case 'hata/hatady/books/show': return { book, isMine: true, memos: marks, bookmarks: [] };
				case 'hata/hatady/books/update': return { ...book, ...data };
				case 'hata/hatady/books/delete': return;
				case 'hata/hatady/memos/create': marks.push({ ...data, id: 'memo1' }); return marks[0];
				case 'hata/hatady/media/works/list': return [movie, game];
				case 'hata/hatady/media/works/show': return { ...(data.workId === movie.id ? movie : game), isMine: true };
				case 'hata/hatady/media/works/update': return movie;
				case 'hata/hatady/media/sessions/list': return [session];
				case 'hata/hatady/media/sessions/create': return { id: 'created' };
				case 'hata/hatady/media/sessions/show': return { isMine: true, session };
				case 'hata/hatady/media/sessions/update': return session;
				case 'hata/hatady/comments': return [
					{ id: 'byme', logId: 'l1', userId: 'me', text: '好き', createdAt: '2026-12-01T15:00:00Z' },
					{ id: 'friend', logId: 'l1', userId: 'another', text: '応援', createdAt: '2026-12-01T16:00:00Z' },
				];
				case 'hata/hatady/media/comments/list': return [{ id: 'mc1', workId: 'm1', userId: 'me', text: '秘密の結末', spoiler: true, createdAt: '2026-12-01T16:00:00Z' }];
				case 'hata/hatady/reactions/list':
				case 'hata/hatady/media/reactions/list': return [':star:', '🎉', ':star:'].map((reaction, index) => ({
					id: 'r' + index, user: { id: 'u' + index, username: ['hana', 'maru', 'ame'][index] }, reaction, createdAt: '2026-12-02T10:05:00Z',
				}));
				case 'hata/hatady/comments/create':
				case 'hata/hatady/reactions/create':
				case 'hata/hatady/comments/update':
				case 'hata/hatady/media/comments/create': return {};
				default: throw Error(path);
			}
		};
	});
	it.each([
		['Hatadyの学習記録「長文」のリアクションを見せて', 'hata/hatady/reactions/list', { logId: 'l1' }],
		['学習記録「長文」のコメント「応援」のリアクションを教えて', 'hata/hatady/reactions/list', { commentId: 'friend' }],
		['Hatadyの映画「海」のリアクション一覧', 'hata/hatady/media/reactions/list', { targetId: 'm1', targetType: 'work' }],
		['映画「海」の視聴記録のリアクションを見せて', 'hata/hatady/media/reactions/list', { targetId: 's1', targetType: 'session' }],
	] as const)('コメント本文と区別してリアクションの内容を返す %s', async (message, endpoint, args) => {
		const vm = mount();
		await vm.send(message);
		expect(calls(endpoint)[0], lastText(vm)).toMatchObject(args);
		expect(current(vm).answers[0].table?.rows[0]).toEqual([':star:', '@hana', expect.any(String)]);
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
	});
	it('Hatadyのリアクションの件数を種類別に返し、他人の記録に変わったら取得しない', async () => {
		const vm = mount();
		await vm.send('学習記録「長文」へのリアクションは何件？');
		expect(current(vm).answers[0]?.table?.rows, lastText(vm)).toEqual([[copy.totalLabel, 3], [':star:', 2], ['🎉', 1]]);
		currentLog = { ...log, userId: 'other' };
		await vm.send('学習記録「長文」へのリアクションを見せて');
		expect(calls('hata/hatady/reactions/list')).toHaveLength(1);
		expect(current(vm).answers[0]?.table).toBeUndefined();
	});
	it('学習記録のコメントを編集しても本人の記録や他の人のコメントを書き換えない', async () => {
		const vm = mount();
		await approve(vm, 'Hatadyの学習記録「長文」のコメント「好き」を「いつもありがとう」に変更', 'hatadyComment.edit');
		expect(calls('hata/hatady/comments/update')).toEqual([{ commentId: 'byme', text: 'いつもありがとう' }]);
		await vm.send('Hatadyの学習記録「長文」のコメント「応援」を削除');
		await vm.send('Hatadyのコメントを全部削除して');
		expect(calls('hata/hatady/logs/update')).toHaveLength(0);
		expect(calls('hata/hatady/logs/delete')).toHaveLength(0);
		expect(calls('hata/hatady/comments/delete')).toHaveLength(0);
	});
	it('記録のコメントへの返信とリアクションの対象を取り違えない', async () => {
		const vm = mount();
		await approve(vm, 'Hatadyの学習記録「長文」のコメント「応援」に「頑張るよ」と返信', 'hatadyComment.reply');
		await approve(vm, 'Hatadyの学習記録「長文」のコメント「応援」に「:thanks:」でリアクション', 'hatadyComment.react');
		expect(calls('hata/hatady/comments/create')).toEqual([{ logId: 'l1', text: '頑張るよ', replyId: 'friend' }]);
		expect(calls('hata/hatady/reactions/create')).toEqual([{ commentId: 'friend', reaction: ':thanks:' }]);
		expect(calls('hata/hatady/logs/create')).toHaveLength(0);
	});
	it('作品へのコメント、視聴記録へのコメント、ネタバレの有無を区別する', async () => {
		const vm = mount();
		await approve(vm, 'Hatadyの映画「海」に「記念」とコメントして', 'hatadyComment.create');
		await approve(vm, 'Hatadyの視聴記録「海」に「週末」とネタバレありでコメントして', 'hatadyComment.create');
		expect(calls('hata/hatady/media/comments/create')).toEqual([
			{ workId: 'm1', text: '記念', spoiler: false },
			{ sessionId: 's1', text: '週末', spoiler: true },
		]);
		await vm.send('Hatadyの映画「海」のコメントを見せて');
		expect(JSON.stringify(current(vm).answers)).toContain(copy.spoiler);
		expect(JSON.stringify(current(vm).answers)).not.toContain('秘密の結末');
	});
	it('記録の指定された時間だけを変更し、メモ・タグ・添付は保持する', async () => {
		const vm = mount();
		await vm.send('Hatadyの勉強記録「長文」を45分に編集して');
		expect(calls('hata/hatady/logs/update'), lastText(vm)).toMatchObject([{ logId: 'l1', durationMinutes: 45, subject: '英語', title: '長文' }]);
		expect(JSON.parse(JSON.stringify(calls('hata/hatady/logs/update')[0]))).not.toHaveProperty('tags');
		expect(JSON.parse(JSON.stringify(calls('hata/hatady/logs/update')[0]))).not.toHaveProperty('body');
		expect(calls('hata/hatady/logs/create')).toHaveLength(0);
	});
	it.each([
		['「数学」を30分勉強した', 'study', '数学', 30],
		['30分ランニングした', 'exercise', 'ランニング', 30],
		['筋トレを1時間半した', 'exercise', '筋トレ', 90],
	])('日常的な報告から種別と時間を記録する %s', async (message, kind, title, durationMinutes) => {
		const vm = mount();
		await vm.send(message);
		await openDraft(vm);
		expect(form).toHaveBeenLastCalledWith({ name: 'HatadyComposer' }, expect.objectContaining({
			kind, initialValues: expect.objectContaining({ title, durationSeconds: durationMinutes * 60, visibility: 'private' }),
		}), expect.anything());
		expect(calls('hata/hatady/logs/create')).toHaveLength(0);
	});
	it('学習時間のほかに一言を明示したら本文欄に引き継ぎ、通常の操作で確定する', async () => {
		const vm = mount();
		await vm.send('英語を30分勉強した 一言「単語を覚えた」');
		await openDraft(vm);
		expect(form).toHaveBeenLastCalledWith({ name: 'HatadyComposer' }, expect.objectContaining({
			kind: 'study', initialValues: expect.objectContaining({ title: '英語', subject: '英語', durationSeconds: 1800, body: '単語を覚えた' }),
		}), expect.anything());
		expect(calls('hata/hatady/logs/create')).toHaveLength(0);
	});
	it('運動記録の一言をタイトルに混ぜずに本文へ渡す', async () => {
		const vm = mount();
		await vm.send('ランニングを30分した 一言「川沿いを走った」');
		await openDraft(vm);
		expect(form).toHaveBeenLastCalledWith({ name: 'HatadyComposer' }, expect.objectContaining({
			kind: 'exercise', initialValues: expect.objectContaining({ title: 'ランニング', durationSeconds: 1800, body: '川沿いを走った' }),
		}), expect.anything());
		expect(calls('hata/hatady/logs/create')).toHaveLength(0);
	});
	it('学習記録の削除前に本人の同一記録であることを再確認する', async () => {
		const vm = mount();
		const run = vm.send('学習記録「長文」を削除して');
		await until(vm, 'review');
		currentLog = { ...log, body: '別の文章' };
		vm.review.value!.choose('approve');
		await run;
		expect(calls('hata/hatady/logs/delete')).toHaveLength(0);
	});
	it('記録のある科目は移動先を指定するまで消さない', async () => {
		const vm = mount();
		await vm.send('科目「英語」を削除して');
		const choice = vm.waiting.value?.question.choices?.find(t => t.patch.reference === '数学');
		expect(choice, lastText(vm)).toBeDefined();
		const run = vm.send(choice!.label, { patch: choice!.patch });
		await until(vm, 'review');
		vm.review.value!.choose('approve');
		await run;
		expect(calls('hata/hatady/subjects/delete')).toEqual([{ name: '英語', reassignTo: '数学' }]);
	});
	it.each([
		['「猫」を30ページまで読んだ', { currentPage: 30 }],
		['「猫」を読み終えた', { status: 'finished' }],
		['本「猫」をお気に入りにして', { isFavorite: true }],
		['本「猫」の著者を「別人」に修正', { author: '別人' }],
	])('本の再作成を避ける %s', async (message, data) => {
		const vm = mount();
		await vm.send(message);
		expect(calls('hata/hatady/books/update'), lastText(vm)).toMatchObject([{ bookId: 'b1', title: '猫', ...data }]);
		expect(calls('hata/hatady/books/create')).toHaveLength(0);
	});
	it('本に紐づくメモと、承認後に増えたメモを保護する', async () => {
		const vm = mount();
		await vm.send('本「猫」の30ページに「好きな言葉」とメモ');
		await openDraft(vm);
		expect(form).toHaveBeenLastCalledWith({ name: 'HatadyBookForm' }, expect.objectContaining({
			editBook: expect.objectContaining({ id: 'b1' }),
			initialValues: expect.objectContaining({ memos: [expect.objectContaining({ page: 30, text: '好きな言葉' })] }),
		}), expect.anything());
		expect(calls('hata/hatady/memos/create')).toHaveLength(0);
		marks.push({ bookId: 'b1', id: 'memo1', page: 30, text: '好きな言葉' });
		const run = vm.send('本「猫」を削除');
		await until(vm, 'review');
		expect(vm.review.value?.change.answer.text).toContain(copy.children);
		marks = [...marks, { id: 'new', text: '追加' }];
		vm.review.value!.choose('approve');
		await run;
		expect(calls('hata/hatady/books/delete')).toHaveLength(0);
	});
	it('同名の本は著者情報つきで選び直す', async () => {
		books = [book, { ...book, id: 'b2', author: '同名の別著者' }];
		const vm = mount();
		await vm.send('「猫」を20ページまで読んだ');
		expect(vm.waiting.value?.question.choices?.some(t => t.label.includes('同名の別著者'))).toBe(true);
		expect(calls('hata/hatady/books/update')).toHaveLength(0);
	});
	it.each([
		['映画「海」を120分視聴した', 'movie_viewing', 'm1', 120],
		['ゲーム「日の出」を90分プレイした', 'game_play', 'g1', 90],
	])('作品の追加と視聴・プレイ記録を区別する %s', async (message, kind, workId, durationMinutes) => {
		const vm = mount();
		await vm.send(message);
		await openDraft(vm);
		expect(form).toHaveBeenLastCalledWith({ name: 'HatadyMediaSessionForm' }, expect.objectContaining({
			work: expect.objectContaining({ id: workId }), initialValues: expect.objectContaining({ sessionKind: kind, durationSeconds: durationMinutes * 60 }),
		}), expect.anything());
		expect(calls('hata/hatady/media/sessions/create')).toHaveLength(0);
		expect(calls('hata/hatady/media/works/create')).toHaveLength(0);
	});
	it.each([
		['映画「海」の上映時間を130分に編集して', { workId: 'm1', runtimeMinutes: 130, title: '海' }],
		['映画「海」の主言語を「英語」、鑑賞方法を字幕に変更', { workId: 'm1', primaryLanguage: '英語', viewingMode: 'subtitled', title: '海' }],
		['映画「海」の評価を星4.5に変更', { workId: 'm1', recommendationRating: 9 }],
		['ゲーム「日の出」の開発元を「日の出製作所」に変更', { workId: 'g1', developer: '日の出製作所', title: '日の出' }],
	])('作品本体の編集と記録の作成を区別する %s', async (message, changes) => {
		const vm = mount();
		await vm.send(message);
		expect(calls('hata/hatady/media/works/update'), lastText(vm)).toMatchObject([changes]);
		expect(calls('hata/hatady/media/sessions/create')).toHaveLength(0);
	});
});

describe('予定の通知とHataskのテンプレート', () => {
	it('通知と色だけ変更し、通知を消しても予定は残す', async () => {
		const vm = mount();
		await vm.send(event);
		await vm.send('明日の「読書会」の予定を30分前に通知して');
		expect(events, lastText(vm)).toMatchObject([{ title: '読書会', timeStart: '15:00', notify: true, notifyTimings: ['30分前'] }]);
		await vm.send('予定「読書会」の色を青に変更');
		expect(events[0].color).toBe('#3b82f6');
		await vm.send('予定「読書会」の通知を消して');
		expect(events, lastText(vm)).toMatchObject([{ title: '読書会', notify: false, notifyTimings: [], archivedAt: null }]);
	});
	it('通知タイミングは既存画面の選択肢に限定し、通知時刻は開始時刻と区別する', async () => {
		const vm = mount();
		await vm.send('明日14時に「会議」の予定を入れて1時間前にお知らせして');
		expect(events, lastText(vm)).toMatchObject([{ title: '会議', timeStart: '14:00', notify: true, notifyTimings: ['1時間前'] }]);
		await vm.send('予定「会議」の通知を10分前に変更');
		expect(vm.waiting.value?.question.choices, lastText(vm)).toHaveLength(4);
		expect(events[0].notifyTimings).toEqual(['1時間前']);
	});
	it('タスクをテンプレートにしても元のタスクは増えない。日付指定で新しいIDを作る', async () => {
		const vm = mount();
		await vm.send('「読書」のタスクを追加');
		await approve(vm, 'タスク「読書」を「朝活」というテンプレートにして', 'template.create');
		expect(templates).toMatchObject([{ name: '朝活', payload: { text: '読書' } }]);
		expect(todos).toHaveLength(1);
		await vm.send('「朝活」のテンプレートで明日のタスクを作成');
		const choice = vm.waiting.value?.question.choices?.find(c => c.patch.separate);
		expect(choice, lastText(vm)).toBeDefined();
		await vm.send(choice!.label, { patch: choice!.patch });
		expect(todos).toHaveLength(2);
		expect(new Set(todos.map(t => t.id))).toHaveLength(2);
		expect(todos.find(t => t.due)?.text).toBe('読書');
	});
	it('テンプレートの改名と削除は保存した予定に影響しない', async () => {
		const vm = mount();
		await vm.send(event);
		await approve(vm, '予定「読書会」をテンプレートとして保存', 'template.create');
		await approve(vm, '予定テンプレート「読書会」の名前を「定例」に変更', 'template.edit');
		await approve(vm, '予定テンプレート「定例」を削除して', 'template.delete');
		expect(templates[0].archivedAt).toBeTruthy();
		expect(events).toMatchObject([{ title: '読書会', archivedAt: null }]);
		await approve(vm, '予定テンプレート「定例」を復元', 'template.restore');
		expect(templates[0].archivedAt).toBeNull();
	});
	it('壊れた行があれば保存済みのテンプレートを上書きしない', async () => {
		const vm = mount();
		await vm.send(task);
		templates = [{ id: 'old' }];
		await vm.send('タスク「買い物」をテンプレートにして');
		expect(templates).toEqual([{ id: 'old' }]);
		expect(calls('hatask/planner/commit').some(data => data.collection === 'templates')).toBe(false);
	});
});

describe('共有予定の下書き', () => {
	it.each([
		['明日15時に「読書会」の共有予定を追加', 'specified'],
		['明日の15時に公開予定「読書会」を登録', 'public'],
		['明日15時に「読書会」をメンバー限定の予定として追加', 'specified'],
		['明日15時に「読書会」の予定を@aliceだけに公開して作成', 'specified'],
	])('%s は保存前に本人の編集画面に一度だけ渡す', async (input, visibility) => {
		const vm = mount();
		await vm.send(input);
		expect(lastText(vm)).toBe(copy.finishEvent);
		expect(events).toHaveLength(0);
		expect(calls('hatask/events/create')).toEqual([]);
		const link = current(vm).answers[0].links?.[0];
		const path = link!.preparePath!();
		expect(path).toMatch(/^\/hatask\?tab=cal&action=hatabo-[\da-f-]+$/);
		const action = path.split('action=')[1];
		expect(takeAgenda('other', action)).toBeUndefined();
		expect(takeAgenda('me', action)).toMatchObject({ title: '読書会', time: '15:00', visibility });
		expect(takeAgenda('me', action)).toBeUndefined();
	});
	it.each(['「読書会」の予定を公開して', '「読書会」の予定を@aliceに共有して', '共有予定「読書会」を削除して'])('%s で新規の個人予定を作らない', async input => {
		const vm = mount();
		await vm.send(input);
		expect(lastText(vm)).toBe(copy.shared);
		expect(events).toHaveLength(0);
		expect(current(vm).answers[0].links?.[0].path).toBe('/hatask?tab=cal');
	});
	it('非公開の予定は共有扱いにしない', () => {
		const now = new Date(2026, 11, 15, 7);
		const request = parse('明日15時に非公開予定「通院」を追加', null, now)[0];
		expect(enrichRequest(request, now).intent).toMatchObject({ kind: 'event', title: '通院' });
	});
});

describe('Hatask の予定とタスクをまとめて確認する', () => {
	const recurrence = { frequency: 'none', interval: 1 };
	const date = '2027-03-05';
	const meeting = { id: 'ev1', visibility: 'private', rsvp: false, notify: false, notifyTimings: [], archivedAt: null,
		title: '会議', date, allDay: false, recurrence, timeStart: '10:00', timeEnd: '11:00' };
	const todo = { id: 'td1', text: '資料を送る', done: false, due: date, time: '09:45', subtasks: [], position: 0, priority: 'high', archivedAt: null, recurrence };

	beforeEach(() => {
		events = [meeting, { ...meeting, id: 'ev2', title: '面談', date: '2027-02-26', recurrence: { frequency: 'weekly', interval: 1 }, timeStart: '10:30', timeEnd: '11:30' },
			{ ...meeting, id: 'ev3', title: '移動', timeStart: '11:30', timeEnd: '12:00' },
			{ ...meeting, id: 'ev4', title: '削除済み', timeStart: '09:00', timeEnd: '14:00', archivedAt: '2026-12-14T00:00:00Z' }];
		todos = [todo, { ...todo, id: 'td2', text: '提出済み', done: true }, { ...todo, id: 'td3', text: '先送り', due: '2027-03-06' }];
	});

	it('同日に該当する繰り返し予定と未完了タスクを時刻順で一緒に返す', async () => {
		const vm = mount();
		await vm.send('2027年3月5日の予定とタスクをまとめて教えて');
		const rows = current(vm).answers[0]?.table?.rows;
		expect(rows?.map(r => r.at(-1)), lastText(vm)).toEqual(['資料を送る', '会議', '面談', '移動']);
		expect(calls('hatask/planner/commit')).toHaveLength(0);
	});

	it('重なる部分だけを示し、開始が直前の終了と同じ予定は含めない', async () => {
		const vm = mount();
		await vm.send('2027/3/5に予定かぶってない？');
		const rows = current(vm).answers[0]?.table?.rows;
		expect(rows, lastText(vm)).toEqual([[date, '10:30 – 11:00', '会議', '面談']]);
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
	});

	it('指定時刻の範囲で重複をまとめ、要求した長さに満たない空き枠は除く', async () => {
		const vm = mount();
		await vm.send('2027/3/5の9時から14時で90分以上空いてる時間ある？');
		expect(current(vm).answers[0]?.table?.rows, lastText(vm)).toEqual([[date, '12:00', '14:00', 120]]);
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
	});

	it('複数日と午後の時刻を組み合わせても各日を同じ時間帯で調べる', async () => {
		const now = new Date(2026, 11, 15, 7);
		for (const [q, from, to] of [
			['今日から明日までの午後2時から5時の空き時間', '2026-12-15', '2026-12-16'],
			['来週の月曜から金曜までの午後2時から5時の空き時間', '2026-12-21', '2026-12-25'],
			['明日から明後日まで午後2時から午後5時の空き時間', '2026-12-16', '2026-12-17'],
		]) {
			const intent = enrichRequest(parse(q, null, now)[0], now).intent;
			expect(intent, q).toMatchObject({ kind: 'schedule', from, to, time: '14:00', end: '17:00', invalid: false });
		}
	});

	it('日をまたぐ予定の最終日と終日予定も空き時間から除く', async () => {
		const vm = mount();
		events = [{ ...meeting, date: '2027-03-04', dateEnd: date, timeStart: '21:00', timeEnd: '11:00' }];
		await vm.send('2027/3/5の午前中の空き時間を見せて');
		expect(current(vm).answers[0]?.table?.rows, lastText(vm)).toEqual([[date, '11:00', '12:00', 60]]);
		events = [{ ...meeting, allDay: true, timeStart: undefined, timeEnd: undefined }];
		await vm.send('2027/3/5はいつ空いてる？');
		expect(lastText(vm)).toContain('空き時間がありません');
		expect(current(vm).answers[0]?.table).toBeUndefined();
	});

	it('終了未定の予定がある時間帯は空いていると断言しない', async () => {
		const vm = mount();
		events = [{ ...meeting, timeEnd: undefined }];
		await vm.send('2027/3/5の9時から15時までの空き時間は？');
		expect(current(vm).answers[0]?.table?.rows, lastText(vm)).toEqual([[date, '09:00', '10:00', 60]]);
		expect(lastText(vm)).toContain('終了時刻');
	});

	it('日付が不正なときは今日に置き換えず、日付の補足を求める', async () => {
		const vm = mount();
		await vm.send('2027年2月30日の空き時間は？');
		expect(vm.waiting.value?.question.field, lastText(vm)).toBe('date');
		expect(calls('hatask/planner/get')).toHaveLength(0);
	});

	it('優先度と期限で絞り、完了済みを期限切れ扱いしない', async () => {
		const vm = mount();
		todos = [{ ...todo, due: '2020-01-01' }, { ...todo, id: 'td2', text: 'あとで', priority: 'low', due: '2020-01-01' },
			{ ...todo, id: 'td3', text: '済', due: '2020-01-01', done: true }, { ...todo, id: 'td4', text: '保留', due: undefined, time: undefined }];
		await vm.send('期限切れで優先度の高いタスクだけ見せて');
		expect(current(vm).answers[0]?.table?.rows.map(r => r[0]), lastText(vm)).toEqual(['資料を送る']);
		await vm.send('期限なしのタスクは？');
		expect(current(vm).answers[0]?.table?.rows.map(r => r[0]), lastText(vm)).toEqual(['保留']);
		expect(calls('hatask/planner/commit')).toHaveLength(0);
	});
});

describe('Hatady の内訳と期間比較', () => {
	const sample = { id: 'a', userId: 'me', kind: 'study', subject: '数学', title: '演習', studiedAt: '2026-12-03T12:00:00', durationSeconds: 1815, durationMinutes: 30 };
	beforeEach(() => {
		other = (path) => {
			if (path === 'hata/hatady/logs') return [
				sample, { ...sample, id: 'b', durationSeconds: 1215, studiedAt: '2026-12-04T12:00:00' },
				{ ...sample, id: 'c', subject: '英語', durationSeconds: undefined, durationMinutes: 15 },
				{ ...sample, id: 'd', kind: 'exercise', subject: 'ランニング', durationSeconds: 2400 },
				{ ...sample, id: 'e', userId: 'another', subject: '秘密' }, { ...sample, id: 'f', studiedAt: '2026-11-30T12:00:00' },
			];
			if (path === 'hata/hatady/stats-detail') return {
				monthlyTotals: [{ month: '2026-11', count: 3, seconds: 5400 }, { month: '2026-12', count: 1, seconds: 1200 }],
				monthlyFinished: [{ month: '2026-11', books: 1, pages: 50 }, { month: '2026-12', books: 2, pages: 150 }],
			};
			throw Error(path);
		};
	});
	it('本人の指定期間の教科別時間は秒を合算してから分に換算する', async () => {
		const vm = mount();
		await vm.send('2026/12/1から2026/12/7までの教科別の学習時間を見せて');
		expect(current(vm).answers[0]?.table?.rows, lastText(vm)).toEqual([['数学', 2, 50.5], ['英語', 1, 15]]);
		expect(calls('hata/hatady/logs')[0]).toMatchObject({ sinceDate: Date.parse('2026-12-01T00:00:00'), untilDate: Date.parse('2026-12-07T23:59:59.999') });
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
	});
	it('教科名を指定したら他教科を混ぜず日ごとに表示する', async () => {
		const vm = mount();
		await vm.send('2026年12月3日から2026年12月4日まで「数学」を日別で何分勉強した？');
		expect(current(vm).answers[0]?.table?.rows, lastText(vm)).toEqual([['2026-12-03', 1, 30.3], ['2026-12-04', 1, 20.3]]);
		expect(calls('hata/hatady/logs')[0]?.subject).toBe('数学');
	});
	it('引用符なしで尋ねた英語の勉強時間に数学の記録を混ぜない', async () => {
		const vm = mount();
		await vm.send('2026年12月3日って英語を何分勉強した？');
		expect(current(vm).answers[0]?.table?.rows, lastText(vm)).toEqual([['英語', 1, 15]]);
		expect(calls('hata/hatady/logs')[0]?.subject).toBe('英語');
	});
	it('教科別に先週と今週を比較し、片方にしかない教科も残す', async () => {
		const vm = mount();
		const lastWeek = new Date();
		lastWeek.setDate(lastWeek.getDate() - 7);
		other = path => path === 'hata/hatady/logs' ? [
			{ ...sample, studiedAt: new Date().toISOString(), durationSeconds: 4500 },
			{ ...sample, id: 'y', subject: '英語', studiedAt: lastWeek.toISOString(), durationSeconds: 2100 },
		] : [];
		await vm.send('先週と今週の学習時間を教科別に比べて');
		const rows = current(vm).answers[0]?.table?.rows;
		expect(rows, lastText(vm)).toEqual(expect.arrayContaining([['数学', 0, 75], ['英語', 35, 0]]));
		expect(calls('hata/hatady/logs')).toHaveLength(1);
	});

	it('曖昧な聞き方でも作成扱いせず運動だけを集計する', async () => {
		const vm = mount();
		await vm.send('2026年12月3日ってどのくらい運動した？');
		expect(current(vm).answers[0]?.table?.rows, lastText(vm)).toEqual([['運動', 1, 40]]);
		expect(calls('hata/hatady/logs/create')).toHaveLength(0);
		expect(form).not.toHaveBeenCalled();
	});
	it('今週と先週を同じ基準で比較し、記録のない週はゼロを示す', async () => {
		const vm = mount();
		other = path => path === 'hata/hatady/logs' ? [{ ...sample, studiedAt: new Date().toISOString(), durationSeconds: 4500 }] : [];
		await vm.send('先週と今週の勉強時間を比べて');
		expect(current(vm).answers[0]?.table?.rows.map(r => r.slice(1)), lastText(vm)).toEqual([[0, 0], [1, 75]]);
		expect(calls('hata/hatady/logs')).toHaveLength(1);
	});
	it('月ごとの時間と読了冊数・ページ数を既存の統計から取り出す', async () => {
		const vm = mount();
		await vm.send('直近2か月の月別の作業時間を教えて');
		expect(current(vm).answers[0]?.table?.rows, lastText(vm)).toEqual([['2026-11', 3, 90], ['2026-12', 1, 20]]);
		expect(calls('hata/hatady/stats-detail')[0]).toMatchObject({ kind: 'work', months: 2, tzOffset: new Date().getTimezoneOffset() });
		await vm.send('直近2ヶ月の読了冊数と読んだページ数を見せて');
		expect(current(vm).answers[0]?.table?.rows, lastText(vm)).toEqual([['2026-11', 1, 50], ['2026-12', 2, 150]]);
	});
	it('指定した月数を勝手に切り詰めず上限を案内する', async () => {
		const vm = mount();
		await vm.send('過去30か月の月別の学習時間を出して');
		expect(lastText(vm)).toContain('24');
		expect(calls('hata/hatady/stats-detail')).toHaveLength(0);
	});
});

describe('HataFeed の絞り込みと申請の照会', () => {
	const issue = { number: 25, id: 'i25', title: '表示の乱れ', description: '添付あり', closed: false, status: 'inProgress',
		category: 'bug', priority: 'normal', commentsCount: 2, agreementsCount: 4 };
	beforeEach(() => {
		$i!.policies.canAccessHataFeed = true;
		other = path => {
			switch (path) {
				case 'hata/feedback/available': return { available: true, isStaff: false };
				case 'hata/feedback/projects': return [{ id: 'p1', name: 'Hataskey', isOfficial: true }, { id: 'p2', name: '手帳' }];
				case 'hata/feedback/issues': return [issue];
				case 'hata/feedback/issues/status-counts': return { total: 20, open: 6, inProgress: 2, monitoring: 1, nextFixConfirmed: 2, resolved: 9 };
				case 'hata/feedback/emoji-quota': return { limit: 3, used: 3, remaining: 0, resetAt: '2026-12-08T16:00:00Z' };
				case 'hata/feedback/emoji-categories': return ['リアクション', '季節'];
				case 'hata/feedback/emoji-change-requests': return [
					{ id: 'a', name: 'june', kind: 'updateImage', status: 'pending', requestedBy: { id: 'me' }, createdAt: '2026-11-30T12:00:00Z' },
					{ id: 'b', name: 'outside', kind: 'withdraw', status: 'approved', requestedBy: { id: 'other' } },
				];
				default: throw Error(path);
			}
		};
	});
	afterEach(() => {
		$i!.policies.canAccessHataFeed = true;
	});
	it('担当と報告者とカテゴリと並べ替えを組み合わせる', async () => {
		const vm = mount();
		await vm.send('HataFeedで自分が報告した担当未定の不具合を更新順に見せて');
		expect(calls('hata/feedback/issues')[0], lastText(vm)).toMatchObject({ createdById: 'me', category: 'bug', assignment: 'unassigned', sort: 'updated' });
		expect(current(vm).answers[0].table?.rows[0][1]).toBe(issue.title);
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
	});
	it('プロジェクトを解決して、コメント本文だけに一致した検索結果も保持する', async () => {
		const vm = mount();
		await vm.send('プロジェクト「手帳」の対応中のイシューから「Android」を賛同が多い順に検索して');
		expect(calls('hata/feedback/issues')[0], lastText(vm)).toMatchObject({
			projectId: 'p2', statuses: ['inProgress', 'nextFixConfirmed', 'nextFixPlanned', 'monitoring'], query: 'Android', sort: 'agreements',
		});
		expect(current(vm).answers[0].table?.rows[0][1]).toBe(issue.title);
		expect(current(vm).answers[0].links?.[0]?.path).toBe('/hatafeed/i25');
	});
	it.each([
		['Androidを含む未解決のイシューを検索して', 'Android'],
		['HataFeedでイシューをキーワード：読み込みで探して', '読み込み'],
		['イシューからバックアップを検索して', 'バックアップ'],
	])('引用符がない検索語も落とさない %s', async (message, query) => {
		const vm = mount();
		await vm.send(message);
		expect(calls('hata/feedback/issues')[0], lastText(vm)).toMatchObject({ query });
	});

	it('次・前のページでもプロジェクト、検索語、並び順と件数をそのまま引き継ぐ', async () => {
		const vm = mount();
		const mock = other!;
		const rows = [issue, { ...issue, id: 'i26', number: 26 }, { ...issue, id: 'i27', number: 27 }];
		other = (path, data) => path === 'hata/feedback/issues' ? rows.slice(Number(data.offset || 0)) : mock(path, data);
		await vm.send('プロジェクト「手帳」のイシューから「Android」を2件ずつ賛同順で検索して');
		const first = current(vm).answers[0];
		expect(first.table?.rows.map(r => r[0]), lastText(vm)).toEqual([25, 26]);
		await vm.send('次のページを見せて');
		expect(current(vm).answers[0]?.table?.rows.map(r => r[0]), lastText(vm)).toEqual([27]);
		await vm.send('前のページ');
		expect(current(vm).answers[0]?.table?.rows.map(r => r[0])).toEqual([25, 26]);
		expect(calls('hata/feedback/issues')).toMatchObject([0, 2, 0].map(offset => ({ projectId: 'p2', query: 'Android', sort: 'agreements', offset, limit: 3 })));
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
	});
	it('取得時にHataFeedが利用不可なら一覧も件数も要求しない', async () => {
		other = path => path === 'hata/feedback/available' ? { available: false } : [];
		const vm = mount();
		await vm.send('対応中のイシューを検索して');
		expect(lastText(vm)).toContain(copy.notAllowed);
		await vm.send('対応中のイシューの件数は？');
		expect(calls('hata/feedback/issues')).toHaveLength(0);
		expect(calls('hata/feedback/issues/status-counts')).toHaveLength(0);
	});
	it('範囲外のページを指定してもサーバーの上限を超えた検索はしない', async () => {
		const vm = mount();
		await vm.send('対応中のイシューの999999ページ目を見せて');
		expect(calls('hata/feedback/issues')).toHaveLength(0);
		expect(lastText(vm)).toBe(copy.invalidValue);
	});

	it('件数は取得上限で切らず対応中に含まれる全状態を合計する', async () => {
		const vm = mount();
		await vm.send('HataFeedで回答ありの対応中の不具合は何件？');
		expect(calls('hata/feedback/issues/status-counts')[0], lastText(vm)).toMatchObject({ category: 'bug', answered: true });
		expect(current(vm).answers[0].table?.rows[0]).toEqual([copy.totalLabel, 5]);
		expect(calls('hata/feedback/issues')).toHaveLength(0);
	});
	it('プロジェクトの名前を誤ったら既定プロジェクトで検索しない', async () => {
		const vm = mount();
		await vm.send('プロジェクト「手帖」の未解決のイシューを古い順に見せて');
		expect(vm.waiting.value?.question.choices?.map(c => c.label), lastText(vm)).toContain('手帳');
		expect(calls('hata/feedback/issues')).toHaveLength(0);
		const choice = vm.waiting.value!.question.choices!.find(c => c.label === '手帳')!;
		await vm.send(choice.label, { patch: choice.patch });
		expect(calls('hata/feedback/issues')[0]).toMatchObject({ projectId: 'p2', sort: 'old' });
	});
	it('絵文字申請の残り枠と復活時刻だけを尋ねた場合、申請は始めない', async () => {
		const vm = mount();
		await vm.send('絵文字申請あと何個できる？いつリセット？');
		const answer = current(vm).answers[0];
		expect(answer.table?.rows, lastText(vm)).toContainEqual([copy.emojiLeft, '0 / 3']);
		expect(answer.table?.rows.some(r => r[0] === copy.emojiReset && !!r[1])).toBe(true);
		expect(answer.links?.some(t => t.path?.includes('newEmoji='))).toBe(false);
		expect(answer.form).toBeUndefined();
	});
	it('申請カテゴリと自分の変更申請の状況を別々に取得する', async () => {
		const vm = mount();
		await vm.send('絵文字申請に使えるカテゴリーを見せて');
		expect(current(vm).answers[0].table?.rows, lastText(vm)).toEqual([['リアクション'], ['季節']]);
		await vm.send('自分のカスタム絵文字の変更申請の状況は？');
		expect(calls('hata/feedback/emoji-change-requests')[0], lastText(vm)).toMatchObject({ mine: true });
		expect(current(vm).answers[0].table?.rows.map(r => r[0])).toEqual(['june']);
		expect(current(vm).answers[0].links?.[0].path).toContain('emojiChangeRequestId=a');
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
	});
	it('利用ロールがなければ検索も申請の照会もしない', async () => {
		$i!.policies.canAccessHataFeed = false;
		const vm = mount();
		await vm.send('HataFeedの未解決のイシューを新着順に見せて');
		expect(lastText(vm)).toContain(copy.notAllowed);
		await vm.send('絵文字の申請枠あといくつ？');
		expect(lastText(vm)).toContain(copy.notAllowed);
		expect(calls('hata/feedback/emoji-quota')).toHaveLength(0);
		expect(calls('hata/feedback/issues')).toHaveLength(0);
	});
});

describe('お気に入りフォルダの整理', () => {
	const root = { id: 'f0', name: '旅行', parentId: null as string | null, position: 0, color: 'rose', count: 2 };
	let items: (typeof root)[];
	let nested = true;
	const path = 'notes/favorites/folders/';
	beforeEach(() => {
		nested = true;
		items = [root, { ...root, id: 'f1', name: '写真', parentId: 'f0', count: 1 }, { ...root, id: 'f2', name: '資料', position: 1 }];
		other = (endpoint, data) => {
			switch (endpoint) {
				case path + 'list': return { folders: structuredClone(items), totalCount: 6, unfiledCount: 1, folderLimit: 10, canCreateSubfolders: nested };
				case path + 'create': {
					const t = { ...root, ...data, id: 'new', count: 0 };
					items.push(t);
					return { ...t };
				}
				case path + 'update': {
					const i = items.findIndex(t => t.id === data.folderId);
					items[i] = { ...items[i], ...data };
					return { ...items[i] };
				}
				case path + 'delete': return { movedCount: 3 };
				default: throw Error(endpoint);
			}
		};
	});
	it('フォルダの親子関係と件数はノートの本文を読むことなく案内する', async () => {
		const vm = mount();
		await vm.send('お気に入りのフォルダー一覧を見せて');
		expect(current(vm).answers[0]?.table?.rows.map(t => t[0]), lastText(vm)).toEqual(['旅行', '旅行 / 写真', '資料', '未分類']);
		expect(calls('i/favorites')).toHaveLength(0);
		expect(calls('notes/show')).toHaveLength(0);
	});
	it('自動モードで色と保存先を指定して子フォルダを作り、同名の再作成を防ぐ', async () => {
		const vm = mount();
		const message = 'お気に入りの「旅行」に青い子フォルダ「京都」を作って';
		await vm.send(message);
		expect(calls(path + 'create'), lastText(vm)).toEqual([{ parentId: 'f0', name: '京都', color: 'blue' }]);
		expect(lastText(vm)).toContain('京都');
		await vm.send(message);
		expect(calls(path + 'create')).toHaveLength(1);
		expect(calls('hatask/planner/commit')).toHaveLength(0);
	});
	it('子フォルダ名を指定済みなら親だけ選んで作成する', async () => {
		const vm = mount();
		await vm.send('お気に入りに子フォルダ「地図」を作って');
		const choose = vm.waiting.value?.question.choices?.find(c => c.label === '旅行');
		expect(choose, lastText(vm)).toBeDefined();
		await vm.send(choose!.label, { patch: choose!.patch });
		expect(calls(path + 'create'), lastText(vm)).toEqual([{ parentId: 'f0', name: '地図', color: 'rose' }]);
	});
	it('フォルダの削除では未分類に移動したノートの件数を報告する', async () => {
		const vm = mount();
		await approve(vm, 'お気に入りフォルダ「旅行」を削除して', 'favoriteFolder.delete');
		expect(calls(path + 'delete')).toEqual([{ folderId: 'f0' }]);
		expect(lastText(vm)).toContain('3件');
		expect(lastText(vm)).toContain('未分類');
		expect(calls('notes/delete')).toHaveLength(0);
	});

	it('子フォルダ作成権限がない場合は作成しない', async () => {
		const vm = mount();
		nested = false;
		await vm.send('お気に入りの「旅行」に子フォルダ「地図」を作って');
		expect(lastText(vm)).toContain('ロール');
		expect(calls(path + 'create')).toHaveLength(0);
	});
	it('承認モードで改名と色だけ変更し、その後は保存先だけ変更する', async () => {
		const vm = mount();
		vm.mode.value = 'approval';
		await approve(vm, 'お気に入りフォルダ「写真」の名前を「風景」に変更して、色は紫にして', 'favoriteFolder.edit');
		expect(calls(path + 'update')[0]).toEqual({ folderId: 'f1', name: '風景', color: 'violet' });
		await approve(vm, 'お気に入りフォルダ「風景」を「資料」の中に移して', 'favoriteFolder.edit');
		expect(calls(path + 'update')[1]).toEqual({ folderId: 'f1', parentId: 'f2' });
	});
	it('並びを変えても他の設定を上書きしない', async () => {
		const vm = mount();
		await vm.send('お気に入りのフォルダ「資料」を先頭に移動して');
		expect(calls(path + 'update'), lastText(vm)).toEqual([{ folderId: 'f2', position: 0 }]);
	});
	it('同名は親フォルダごとに選べるようにして、否定は変更しない', async () => {
		const vm = mount();
		items.push({ ...root, parentId: 'f2', id: 'f3', name: '写真' });
		await vm.send('お気に入りフォルダ「写真」を緑色にして');
		expect(vm.waiting.value?.question.choices?.map(c => c.label), lastText(vm)).toEqual(['旅行 / 写真', '資料 / 写真']);
		await vm.send('お気に入りフォルダ「旅行」を削除しないで');
		expect(calls(path + 'update')).toHaveLength(0);
		expect(calls(path + 'delete')).toHaveLength(0);
		expect(calls('hatask/planner/commit')).toHaveLength(0);
	});
	it('子フォルダを持つ親を下位には移動できない', async () => {
		const vm = mount();
		await vm.send('お気に入りフォルダ「旅行」を「資料」に移動して');
		expect(lastText(vm)).toContain('移動できません');
		expect(calls(path + 'update')).toHaveLength(0);
	});
	it('削除の影響を確認し、確認中に入ったノートがあれば削除を中止する', async () => {
		const vm = mount();
		const run = vm.send('お気に入りフォルダ「旅行」を削除');
		await until(vm, 'review');
		expect(vm.review.value!.change.answer.text).toContain('3件');
		expect(vm.review.value!.change.answer.text).toContain('未分類');
		expect(vm.review.value!.change.danger).toBe(true);
		items[0] = { ...root, count: 4 };
		vm.review.value!.choose('approve');
		await run;
		expect(calls(path + 'delete')).toHaveLength(0);
		expect(lastText(vm)).toContain(copy.stale);
	});
});

describe('お花の成長予測と振り返り', () => {
	const species = { id: 'b', name: 'ヒマワリ', hanakotoba: '憧れ', rare: false, season: 'summer' };
	const entry = { ...species, id: 'h1', speciesId: 'b', nickname: 'たいよう', harvestedAt: '2026-08-03T12:00:00', memory: [] };
	let boost: { multiplier: number; startsAt: string; endsAt: string } | null;
	beforeEach(() => {
		boost = null;
		other = path => {
			if (path !== 'hatask/flowers/state') throw Error(path);
			return {
				drops: 3, store: 20, flower: { ...species, totalMinutes: 650.5, targetMinutes: 720, progress: 90, lastGrowthAt: Date.now() },
				rules: { pourMinutes: 15 }, today: { todo: 2, login: 1, hatady: 1 }, caps: { todo: 5, login: 1, hatady: 4 },
				zukan: {
					catalog: [species, { ...species, id: 'c', name: 'アサガオ', hanakotoba: '絆' }, { ...species, id: 'd', season: 'winter', name: 'スイセン', hanakotoba: '神秘' }],
					unlockedSeasons: ['summer'], seedAvailable: [], seedClaimed: [], rareSeeds: [],
					entries: [entry, { ...entry, id: 'h2', harvestedAt: '2026-08-06T12:00:00' }, { ...entry, id: 'h3', harvestedAt: '2025-08-04T12:00:00' }],
				}, festival: { id: 'fest', total: 29, goal: 40, season: 'winter', boost, endsAt: '2030-12-31T00:00:00Z', recentParticipants: [] },
			};
		};
	});
	it('自分の花が咲くまでの時間と必要な雫を実際の設定で計算し、消費はしない', async () => {
		const vm = mount();
		await vm.send('今のお花が咲くまであと何分？雫は何粒必要？');
		expect(current(vm).answers[0].table?.rows, lastText(vm)).toEqual(expect.arrayContaining([['開花まで（分）', 70], ['今すぐ咲かせるのに必要な雫', 5], ['手持ちの雫', 3]]));
		expect(calls('hatask/flowers/drops/pour')).toHaveLength(0);
	});
	it('みんなの花壇は開催中の倍率だけを現在必要な雫に反映する', async () => {
		const vm = mount();
		const prompt = 'みんなの花壇、開花まで雫あと何粒？';
		boost = { multiplier: 3, startsAt: new Date(Date.now() + 60000).toISOString(), endsAt: new Date(Date.now() + 90000).toISOString() };
		await vm.send(prompt);
		expect(current(vm).answers[0].table?.rows, lastText(vm)).toContainEqual(['今の倍率で必要な雫', 11]);
		boost.startsAt = new Date(Date.now() - 60000).toISOString();
		await vm.send(prompt);
		expect(current(vm).answers[0].table?.rows).toContainEqual(['今の倍率で必要な雫', 4]);
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
	});
	it('未発見の名前と画像、種待ちの花言葉は伏せる', async () => {
		const vm = mount();
		await vm.send('お花図鑑でまだ見つけていない花のヒントを教えて');
		const answer = current(vm).answers[0];
		expect(answer.table?.rows, lastText(vm)).toEqual([['夏', '絆'], ['冬', '種待ち']]);
		expect(JSON.stringify(answer)).not.toMatch(/アサガオ|スイセン|神秘/);
		expect(answer.images).toBeUndefined();
	});
	it('期間を指定して、咲かせた種類ごとの数と一番最近の収穫日を確認する', async () => {
		const vm = mount();
		await vm.send('2026年8月に収穫したお花を種類ごとに数えて');
		expect(current(vm).answers[0].table?.rows, lastText(vm)).toEqual([['ヒマワリ', 2, '2026-08-06']]);
		expect(calls('hatask/flowers/harvest')).toHaveLength(0);
	});
	it('雫の受け取り上限までの残りを取得元ごとに案内する', async () => {
		const vm = mount();
		await vm.send('今日はあとどれだけ雫をもらえる？');
		expect(current(vm).answers[0].table?.rows.map(row => row.at(-1)), lastText(vm)).toEqual([3, 3, 0]);
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
	});
});

describe('アプリ別の依頼の例', () => {
	it.each([
		['Hataskでは何ができる？', copy.sampleFree],
		['お花のお世話はどこまで頼める？', copy.sampleHints],
		['Hatadyでできることを教えて', copy.sampleSubjects],
		['HataFeedでどんな操作ができる？', copy.sampleIssueSort],
		['絵文字申請では何ができる？', copy.sampleQuota],
		['お気に入りでやれることは？', copy.sampleNewFolder],
		['ドライブで何ができる？', copy.sampleDriveUsage],
		['HataGoesでは何ができる？', '「資料」を全アプリで探して'],
		['チャンネルで何ができる？', 'フォロー中のチャンネルを見せて'],
		['ギャラリーの使い方', 'いいねしたギャラリーを教えて'],
		['アンテナでできること', 'アンテナの一覧を見せて'],
		['設定では何ができる？', copy.sampleCopyButton],
	])('質問された機能に合わせてその場で例文を選べる %s', async (raw, example) => {
		$i!.policies.canAccessHataFeed = true;
		const vm = mount();
		await vm.send(raw);
		const answer = current(vm).answers[0];
		expect(answer.suggestions, lastText(vm)).toContain(example);
		expect(answer.table?.rows.flat()).toContain(example);
		expect(answer.autoOpen).toBeFalsy();
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
	});

	it('マスコットの機能案内もロールに従う', async () => {
		const vm = mount();
		await vm.send('マスコットで何ができる？');
		expect(lastText(vm)).toContain(copy.notAllowed);
		$i!.policies.canUseMascot = true;
		try {
			await vm.send('マスコットで何ができる？');
			expect(current(vm).answers[0].suggestions).toContain('マスコットの表示設定を見せて');
		} finally {
			Reflect.deleteProperty($i!.policies, 'canUseMascot');
		}
	});

	it('HataFeedを利用できない場合は例文や申請ボタンを出さない', async () => {
		$i!.policies.canAccessHataFeed = false;
		try {
			const vm = mount();
			await vm.send('HataFeedで何ができる？');
			expect(lastText(vm)).toContain(copy.notAllowed);
			expect(current(vm).answers[0].suggestions).toBeUndefined();
			expect(calls('hata/feedback/available')).toHaveLength(0);
		} finally {
			$i!.policies.canAccessHataFeed = true;
		}
	});

	it.each([
		...[copy.sampleAcross, copy.sampleChannel, copy.sampleChannelSearch,
			copy.sampleAntenna, copy.sampleList, copy.sampleClip, copy.samplePage, copy.samplePlay, copy.sampleGallery].map(text => [text, 'contentList']),
		[copy.sampleDriveUsage, 'driveUsage'], [copy.sampleMascot, 'mascot'], [copy.sampleMascotMobile, 'mascot'], [copy.sampleMascotTime, 'mascot'],
		[copy.sampleFindApp, 'launch'],
		[copy.sampleMealTemplates, 'meal'],
		[copy.sampleRsvp, 'sharedEvent'], [copy.sampleRecordReactions, 'hatadyComment'],
		[copy.samplePlan, 'schedule'], [copy.sampleFree, 'schedule'], [copy.sampleClash, 'schedule'], [copy.sampleOverdue, 'task'],
		[copy.sampleSubjects, 'activityReport'], [copy.sampleBooks, 'activityReport'], [copy.sampleCompare, 'activityReport'],
		[copy.sampleIssueSort, 'issueQuery'], [copy.sampleIssueCount, 'issueQuery'], [copy.sampleQuota, 'request'], [copy.sampleChanges, 'request'],
		[copy.sampleFavoriteFolders, 'favoriteFolder'], [copy.sampleNewFolder, 'favoriteFolder'],
		[copy.sampleBloom, 'flower'], [copy.sampleHints, 'flower'], [copy.sampleFestival, 'flower'],
		[copy.sampleCopyButton, 'displayOption'], [copy.sampleVisibility, 'displayOption'], [copy.sampleDecorations, 'displayOption'],
	])('案内するコマンドを実際に判別できる %s', (raw, expected) => {
		const now = new Date();
		expect(parse(raw).map(t => enrichRequest(t, now).intent.kind)).toEqual([expected]);
	});
});

describe('Hatask のごはんの定番と振り返り', () => {
	const key = 'mealTemplatesV1';
	const sample = { id: 'light', name: '軽い朝', slot: 'breakfast', level: 'little', note: 'バナナ', reasons: ['忙しくて時間がなかった'] };
	const journal = { ...sample, date: '2026-12-01', time: '08:00' };
	beforeEach(() => {
		details.set(key, { updatedAt: 'v1', value: [sample, { invalid: true }, { ...sample, id: 'lunch', slot: 'lunch', name: '昼定食' }] });
	});
	it('保存済みの定番の一覧ではテンプレート名、食事の種類、内容を確認できる', async () => {
		const vm = mount();
		await vm.send('ごはんの定番テンプレートを見せて');
		const rows = current(vm).answers[0]?.table?.rows;
		expect(rows?.map(t => t[0]), lastText(vm)).toEqual(['軽い朝', '昼定食']);
		expect(rows?.[0]).toContain('バナナ');
		expect(calls('i/registry/set')).toHaveLength(0);
	});
	it('時刻指定と食事量・理由を引き継ぎ、同じ朝食の重複は確認する', async () => {
		const vm = mount();
		const query = '2026年12月3日8時半にごはんの定番「軽い朝」で記録して';
		await approve(vm, query, 'meal.create');
		expect(details.get('meals')?.value, lastText(vm)).toMatchObject([{
			date: '2026-12-03', time: '08:30', slot: 'breakfast', note: 'バナナ', level: 'little', reasons: sample.reasons,
		}]);
		expect(calls('i/registry/set')[0]).toMatchObject({ key: 'meals', expectedJournalRevision: null });
		await vm.send(query);
		expect(vm.waiting.value?.question.choices?.length).toBeGreaterThan(1);
		expect(calls('i/registry/set')).toHaveLength(1);
	});
	it('いつもの朝食が複数ある時は名前を選んでから記録する', async () => {
		const vm = mount();
		details.set(key, { updatedAt: 'v2', value: [sample, { ...sample, id: 'b', name: 'パンの日', note: 'トースト' }] });
		await vm.send('いつもの朝食を記録して');
		const choices = vm.waiting.value?.question.choices;
		expect(choices?.length, lastText(vm)).toBe(2);
		expect(calls('i/registry/set')).toHaveLength(0);
		const selected = choices!.find(t => t.label.includes('パンの日'))!;
		const send = vm.send(selected.label, { patch: selected.patch });
		await until(vm, 'review');
		expect(vm.review.value!.change.answer.table?.rows.flat()).toContain('トースト');
		vm.review.value!.choose('approve');
		await send;
		expect(details.get('meals')?.value).toMatchObject([{ note: 'トースト' }]);
	});
	it('承認中に定番の内容が変わったら古い内容で食事を記録しない', async () => {
		const vm = mount();
		vm.mode.value = 'approval';
		const run = vm.send('食事テンプレート「軽い朝」で朝食を記録して');
		await until(vm, 'review');
		expect(vm.review.value!.change.kind).toBe('meal.create');
		details.set(key, { updatedAt: 'v3', value: [{ ...sample, note: '牛乳' }] });
		vm.review.value!.choose('approve');
		await run;
		expect(calls('i/registry/set')).toHaveLength(0);
		expect(lastText(vm)).toContain(copy.stale);
	});
	it('自動モードでも定番の中身を見せ、やめたときは保存しない', async () => {
		const vm = mount();
		const run = vm.send('いつもの朝食を記録して');
		await until(vm, 'review');
		expect(vm.review.value!.change.answer.table?.rows.flat()).toContain('忙しくて時間がなかった');
		vm.review.value!.choose('cancel');
		await run;
		expect(calls('i/registry/set')).toHaveLength(0);
	});
	it.each(['いつもの朝食を記録しないで', 'ごはんの定番「朝定食」を使って記録', '食事テンプレートを全部削除して'])('%s で勝手な保存をしない', async message => {
		const vm = mount();
		await vm.send(message);
		expect(calls('i/registry/set')).toHaveLength(0);
		expect(calls('hatask/planner/commit')).toHaveLength(0);
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
	});
	it('記録がない日を抜いた日と見なさず、日付・食事・食事量で絞り込む', async () => {
		details.set('meals', { updatedAt: 't1', value: [
			journal, { ...journal, date: '2026-12-02', id: 'skipped', note: '', level: 'none' },
			{ ...journal, id: 'snack', level: 'none', slot: 'snack' }, { ...journal, date: '2026-11-30', id: 'older', level: 'none' },
		] });
		const vm = mount();
		await vm.send('2026/12/1から2026/12/3まで朝食を抜いた日を教えて');
		const rows = current(vm).answers[0]?.table?.rows;
		expect(rows?.map(t => t[0]), lastText(vm)).toEqual(['2026-12-02']);
		expect(calls('i/registry/set')).toHaveLength(0);
	});
});

describe('用途からアプリを探す', () => {
	it.each([
		['サイドメニューを整理できるアプリを探して', '/hata-side-studio', 'サイドメニュー'],
		['ゲームを記録できるアプリってどれ？', '/hatady?tab=home', 'ゲーム'],
		['ゲームのプレイ時間を記録できるアプリを教えて', '/hatady?tab=home', 'ゲーム'],
		['ゲームで遊べるアプリを探して', '/games', 'リバーシ'],
		['本を読んだ時間を記録できるアプリはある？', '/hatady?tab=home', '本棚'],
		['映画を記録できるアプリはどれ？', '/hatady?tab=home', '映画'],
		['お花を育てられるアプリを教えて', '/hatask?tab=garden', '花'],
		['出欠を管理できるアプリってある？', '/hatask?tab=cal', '出欠'],
	])('%s で既存のアプリ説明とリンクを見せ、勝手に起動しない', async (message, path, phrase) => {
		const vm = mount();
		await vm.send(message);
		const answer = current(vm).answers.at(-1)!;
		expect(answer.links?.map(t => t.path), lastText(vm)).toEqual([path]);
		expect(answer.table?.rows[0][1]).toContain(phrase);
		expect(answer.autoOpen).toBeFalsy();
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
	});
	it('用途で特定した起動依頼も確認対象にし、候補が複数なら一覧を返す', async () => {
		const vm = mount();
		await vm.send('サイドバーを並べ替えられるアプリを開いて');
		expect(current(vm).answers[0], lastText(vm)).toMatchObject({ autoOpen: true, links: [{ path: '/hata-side-studio' }] });
		await vm.send('予定とタスクを管理できるアプリを開いて');
		const answer = current(vm).answers[0];
		expect(answer.links?.map(t => t.path), lastText(vm)).toEqual(['/hatask?tab=cal', '/hatask?tab=todo']);
		expect(answer.autoOpen).toBeFalsy();
		expect(calls('hatask/planner/commit')).toHaveLength(0);
	});
	it('利用不可の機能やDMは候補の説明にも出さない', async () => {
		const vm = mount();
		$i!.policies.canAccessHataFeed = false;
		for (const message of ['不具合を報告できるアプリを探して', 'DMを読めるアプリを探して']) {
			await vm.send(message);
			const answer = current(vm).answers[0];
			expect(answer.autoOpen).toBeFalsy();
			expect(JSON.stringify(answer)).not.toMatch(/hatafeed|messaging|\/chat\b/i);
		}
		expect(calls('hata/feedback/issues')).toHaveLength(0);
	});
	it('Hatask Appの一覧はHataskの説明を使い、アプリ名と開く先を対応させる', async () => {
		const vm = mount();
		await vm.send('Hatask Appの一覧');
		const answer = current(vm).answers[0];
		expect(answer.table?.rows).toHaveLength(9);
		expect(answer.table?.rows[0][1]).toContain('出欠');
		expect(answer.links?.[0]?.path).toBe('/hatask?tab=cal');
		expect(answer.table?.rows.map(r => r[0])).toEqual(answer.links?.slice(0, 9).map(t => t.label));
	});
});

describe('自分のコンテンツを探して開く', () => {
	const sample = { id: 'a1', name: '読書', title: '読書', userId: 'me', user: { username: 'me' }, createdAt: '2026-12-01T10:10:00Z', updatedAt: '2026-12-01T10:10:00Z' };
	it.each([
		['フォロー中のチャンネルを見せて', 'channels/followed', '/channels/a1'],
		['自分のチャンネルの一覧', 'channels/owned', '/channels/a1'],
		['お気に入りのチャンネルを教えて', 'channels/my-favorites', '/channels/a1'],
		['自分のリスト一覧を見せて', 'users/lists/list', '/my/lists/a1'],
		['アンテナの一覧を見せて', 'antennas/list', '/my/antennas/a1'],
		['自分のクリップを見せて', 'clips/list', '/clips/a1'],
		['お気に入りのクリップ一覧', 'clips/my-favorites', '/clips/a1'],
		['自分のページを一覧で見せて', 'i/pages', '/@me/pages/読書'],
		['作ったPlayを見せて', 'flash/my', '/play/a1'],
		['自分のギャラリーの作品を見せて', 'i/gallery/posts', '/gallery/a1'],
		['いいねしたページを見せて', 'i/page-likes', '/@me/pages/読書'],
		['いいねしたPlayの一覧', 'flash/my-likes', '/play/a1'],
		['いいねしたギャラリーを教えて', 'i/gallery/likes', '/gallery/a1'],
	])('%s で本文を出さずに実際の詳細画面へ案内する', async (message, path, target) => {
		const data = { ...sample, script: '実行しない', description: 'ダミー本文', pinnedNotes: [{ text: 'ダミー本文' }] };
		other = route => route !== path ? [] : [{ ...data, id: 'a1', page: data, post: data, flash: data }];
		const vm = mount();
		await vm.send(message);
		const answer = current(vm).answers[0];
		expect(calls(path), lastText(vm)).toHaveLength(1);
		expect(decodeURI(answer.links?.[0]?.path || '')).toBe(target);
		expect(answer.table?.rows[0][0]).toBe('読書');
		expect(answer.linkedRows).toBe(true);
		expect(answer.autoOpen).toBeFalsy();
		expect(JSON.stringify(answer)).not.toMatch(/ダミー本文|実行しない/);
		expect(calls('hata/hatabo/finish').at(-1)?.answer).not.toContain('読書');
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
	});
	it.each([
		['旅行のチャンネルを探して', '旅行'],
		['チャンネルで読書を検索して', '読書'],
		['「読書」ってチャンネルを探して', '読書'],
		['カフェのチャンネルを開いて', 'カフェ'],
	])('かぎ括弧を省いたチャンネル名が別の検索に流れない %s', async (raw, name) => {
		other = () => [];
		const vm = mount();
		await vm.send(raw);
		expect(calls('channels/search')[0], lastText(vm)).toMatchObject({ query: name, type: 'nameOnly' });
		expect(calls('notes/search')).toHaveLength(0);
		expect(calls('channels/owned')).toHaveLength(0);
	});

	it('検索語とページの位置を引き継ぎ、番号での指定では一覧の更新による誤選択を防ぐ', async () => {
		const items = Array.from({ length: 16 }, (_, i) => ({ ...sample, id: 'c' + i, name: '読書' + i }));
		other = (path, data) => path === 'channels/search' ? items.slice(0, Number(data.limit)) : [];
		const vm = mount();
		await vm.send('「読書」のチャンネルを探して');
		expect(calls('channels/search')[0], lastText(vm)).toMatchObject({ query: '読書' });
		const first = current(vm).answers[0];
		expect(first.table?.rows.length).toBe(10);
		await vm.send('次のページ');
		expect(calls('channels/search').at(-1)).toMatchObject({ query: '読書' });
		expect(current(vm).answers[0].links?.[0]?.path).toBe('/channels/c10');
		await vm.send('2番目を開いて');
		expect(current(vm).answers[0]).toMatchObject({ autoOpen: true, links: [{ path: '/channels/c11' }] });
		await vm.send('チャンネルで「読書」を検索して');
		items.unshift({ ...sample, id: 'new' });
		await vm.send('一番目を開いて');
		expect(current(vm).answers[0].autoOpen).toBeFalsy();
		expect(lastText(vm)).toContain(copy.stale);
	});
	it('同名は一覧、それ以外は明示された場合にだけ起動確認へ進む', async () => {
		let rows = [sample, { ...sample, id: 'a2' }];
		other = route => route === 'clips/list' ? rows : [];
		const vm = mount();
		await vm.send('クリップ「読書」を開いて');
		expect(current(vm).answers[0].table?.rows).toHaveLength(2);
		expect(current(vm).answers[0].autoOpen).toBeFalsy();
		rows = [sample];
		await vm.send('クリップ「読書」を開いて');
		expect(current(vm).answers[0]).toMatchObject({ autoOpen: true, links: [{ path: '/clips/a1' }] });
	});
	it.each([
		['新しいチャンネルを作りたい', '/channels/new'], ['新しいアンテナを作成して', '/my/antennas/create'],
		['ギャラリーに作品を追加したい', '/gallery/new'], ['新規ページを作りたい', '/pages/new'], ['新しいPlayを作りたい', '/play/new'],
	])('%s は既存の作成画面に案内し、代わりに作らない', async (raw, path) => {
		const vm = mount();
		await vm.send(raw);
		expect(current(vm).answers[0].links?.[0]?.path, lastText(vm)).toBe(path);
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
	});
	it('自分のギャラリーだけ編集画面を案内し、他人の作品や削除・投稿の指示を流用しない', async () => {
		other = path => path === 'i/gallery/posts' ? [sample] : [];
		const vm = mount();
		await vm.send('自分のギャラリー「読書」を編集したい');
		expect(current(vm).answers[0].links?.[0]?.path).toBe('/gallery/a1/edit');
		for (const text of ['いいねしたギャラリー「読書」を編集して', 'アンテナ「読書」を削除しないで', 'グローバルタイムラインでチャンネルの投稿を検索して', 'メッセージのチャンネル一覧を見せて']) {
			await vm.send(text);
			expect(current(vm).answers[0].autoOpen).toBeFalsy();
		}
		expect(api.mock.calls.map(([p]) => p).filter(p => /^(?:gallery|i\/gallery\/likes|antennas|channels|notes\/global-timeline|chat)\//.test(p))).toEqual([]);
	});
});

describe('ドライブの内容は扱わず容量だけ確認する', () => {
	it('空き容量を単位付きで示す。使用量が上限を超えても負の数を出さない', async () => {
		let size = 2048;
		other = path => path === 'drive' ? { usage: size, capacity: 8192 } : [];
		const vm = mount();
		await vm.send('ドライブあとどのくらい空いてる？');
		expect(current(vm).answers[0].table?.rows.at(-1)?.[1], lastText(vm)).toBe('6KB');
		size = 9000;
		await vm.send('ドライブの使用量を教えて');
		expect(String(current(vm).answers[0].table?.rows.at(-1)?.[1])).toMatch(/^0/);
	});
	it.each([
		'ドライブ内の投稿に使った画像を見せて', 'ドライブにある投稿用画像の一覧を表示して',
		'「ドライブ」にある画像を検索して', '「ドライブ」のファイル一覧を見せて', 'ドライブにあるノートの画像を検索して',
		'ドライブ内の設定ファイルを検索して', 'ドライブの設定ファイルをダウンロードして',
		'ドライブの中の投稿用動画を見せて', 'ドライブの写真を全アプリで検索して', 'ドライブから写真を探して',
		'「ドライブ」内の投稿用画像を見せて', 'ノートで使った動画を「ドライブ」から探して',
		'ドライブでねこの画像を探して', 'ドライブで「ねこ」を含む画像を探して', 'ドライブの中身を見せて',
		'ドライブでFileA.pdfを開いて', 'ドライブのファイル一覧を見せて', 'マイドライブに何件ある？',
		'ドライブの「旅行」フォルダに入っている画像を見せて', 'ドライブの動画の容量を教えて',
		'ドライブのファイル「ねこ.png」の名前を変更して', 'ドライブのファイル「ねこ.png」を「旅行」に移動して',
		'ドライブに「旅行」フォルダーを作成して', 'ドライブのフォルダーを開いて', 'ドライブのフォルダー「旅行」を消して',
		'画像をドライブから検索して', 'どらいぶで写真を探して', 'Driveの中を見たい', 'ドライブを含めて「旅行」を全アプリで探して',
	])('ファイル名の取得、照合、別の検索先への置き換えを行わない %s', async raw => {
		const vm = mount();
		other = () => [];
		await vm.send(raw);
		const answer = current(vm).answers[0];
		expect(api.mock.calls.map(([path]) => path).filter(path => !path.startsWith('hata/hatabo/'))).toEqual([]);
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
		expect(answer.text).toBe(copy.driveLimited);
		expect(answer.autoOpen).toBeFalsy();
		expect(answer.links).toBeUndefined();
		expect(answer.table).toBeUndefined();
		expect(vm.waiting.value).toBeNull();
	});
	it('容量確認は集計値だけを受け取り、ファイルやフォルダーの取得や画面の起動をしない', async () => {
		const vm = mount();
		other = () => ({ usage: 2048, capacity: 8192 });
		await vm.send('ドライブの空き容量は？');
		expect(api.mock.calls.map(([p]) => p).filter(p => !p.startsWith('hata/hatabo/'))).toEqual(['drive']);
		expect(current(vm).answers[0].table?.rows).toHaveLength(3);
		expect(current(vm).answers[0].links).toBeUndefined();
	});
	it.each([
		'ドライブのファイルを書き出して', 'ドライブ内をバックアップ', 'ドライブからダウンロード',
		'ドライブを開いて中の画像を表示して', 'ドライブを開いてファイルを探して', 'ドライブ内の「資料」を探して',
		'「ドライブ」から画像を検索して', 'ドライブの「資料」を書き出して', 'ドライブで「日記」をエクスポートして',
	])('別アプリの書き出しや暗黙の画面遷移にしない %s', raw => {
		const now = new Date();
		expect(parse(raw).map(t => enrichRequest(t, now).intent)).toEqual([{ kind: 'unsupported', app: 'drive' }]);
	});
	it('引用した本文を「を投稿」で頼んだときも公開範囲と送信確認を維持する', async () => {
		const vm = mount();
		const sent = vm.send('「ドライブの写真を整理した」をフォロワー限定で投稿');
		await until(vm, 'review');
		expect(calls('notes/create')).toHaveLength(0);
		expect(vm.review.value!.change.answer.notes?.[0]).toMatchObject({ text: 'ドライブの写真を整理した', visibility: 'followers' });
		vm.review.value!.choose('cancel');
		await sent;
		expect(calls('notes/create')).toHaveLength(0);
	});
	it.each(['「ドライブの写真を整理した」を投稿', '「ドライブ」をタスクに追加'])('本文中の単語をドライブへの依頼と間違えない %s', raw => {
		const now = new Date();
		expect(parse(raw).map(t => enrichRequest(t, now).intent.kind)).toEqual([raw.includes('タスク') ? 'task' : 'note']);
	});
	it('案内するドライブの依頼は容量確認に限る', async () => {
		const vm = mount();
		await vm.send('ドライブで何ができる？');
		expect(current(vm).answers[0].suggestions).toEqual([copy.sampleDriveUsage]);
	});
});

describe('Hatask・Hatady・HataFeedをまとめて探す', () => {
	const data = [
		{ app: 'hatask', kind: 'todo', title: '資料の校正', text: '内緒のメモ', id: 'registry:todo:11', targetId: '11', url: '/hatask?tab=todo' },
		{ app: 'hatady', kind: 'book', title: '資料の本', id: 'book:22', targetId: '22', url: '/hatady?tab=collection' },
		{ app: 'hatafeed', kind: 'issue', title: '資料を修正', id: 'issue:33', targetId: '33', url: '/hatafeed/33' },
	];
	beforeEach(() => { $i!.policies.canAccessHataFeed = true; });
	afterEach(() => { $i!.policies.canAccessHataFeed = true; });
	const apiPath = 'hata/hatagoes/search';

	function serve(rows = data) {
		other = (path, req) => {
			if (path !== apiPath) return [];
			const offset = Number(req.offset);
			const all = req.app === 'all' ? rows : rows.filter(r => r.app === req.app);
			return { items: all.slice(offset, offset + 10), counts: { hatask: 1, hatady: 1, hatafeed: 1 }, total: all.length, hasMore: all.length > offset + 10 };
		};
	}

	it.each(['全アプリから「資料」を探して', '「資料」を横断検索して', 'HataGoesで資料を検索して', 'どのアプリか忘れたけど「資料」を探して'])('%s は権限を確認する既存の横断検索を使う', async raw => {
		serve();
		const vm = mount();
		await vm.send(raw);
		expect(calls(apiPath)[0], lastText(vm)).toEqual({ app: 'all', query: '資料', offset: 0, limit: 10 });
		const answer = current(vm).answers[0];
		expect(answer.table?.rows.map(t => t[0])).toEqual(data.map(r => r.title));
		expect(decodeURIComponent(answer.links![0].path!)).toMatch(/hgId=11/);
		expect(decodeURIComponent(answer.links![1].path!)).toContain('hgId=22');
		expect(decodeURIComponent(answer.links![2].path!)).toContain('/hatafeed/33');
		expect(JSON.stringify(answer)).not.toContain('内緒');
		expect(answer.autoOpen).toBeFalsy();
		expect(calls('hata/hatabo/finish').at(-1)?.answer).not.toContain('資料');
	});
	it('次のページとアプリ指定の絞り込みは検索語を保つ。全体に戻る操作では1ページ目に戻す', async () => {
		serve(Array.from({ length: 12 }, (_, n) => ({ ...data[n % 3], id: String(n) })));
		const vm = mount();
		await vm.send('「資料」を全アプリで検索');
		await vm.send('次のページを見せて');
		expect(calls(apiPath).at(-1), lastText(vm)).toMatchObject({ app: 'all', query: '資料', offset: 10 });
		expect(current(vm).answers[0].table?.rows).toHaveLength(2);
		await vm.send('Hatadyだけに絞って');
		expect(calls(apiPath).at(-1)).toMatchObject({ app: 'hatady', query: '資料', offset: 0 });
		await vm.send('全アプリに戻して');
		expect(calls(apiPath).at(-1)).toMatchObject({ app: 'all', query: '資料', offset: 0 });
	});
	it('気持ちの本文やURLは見せず、アプリに対応しない行や権限を失ったHataFeedは除く', async () => {
		const vm = mount();
		$i!.policies.canAccessHataFeed = false;
		serve([...data, { ...data[0], id: 'm', title: '気持ちの内容', kind: 'mood', url: '/hatask?tab=mood' },
			{ ...data[0], id: 'bad', title: '別の場所', url: '/settings' }]);
		await vm.send('「資料」を全アプリで探して');
		const answer = current(vm).answers[0];
		expect(answer.table?.rows.length, lastText(vm)).toBe(3);
		expect(JSON.stringify(answer)).not.toMatch(/気持ちの内容|別の場所|資料を修正|hatafeed/i);
		await vm.send('HataFeedだけ');
		expect(calls(apiPath)).toHaveLength(1);
		expect(lastText(vm)).toContain(copy.notAllowed);
	});
	it('検索語だけ補足する。DMや外部投稿には検索を使わない', async () => {
		serve();
		const vm = mount();
		await vm.send('アプリを横断検索して');
		expect(vm.waiting.value?.question.field).toBe('query');
		await vm.send('資料', { patch: { query: '資料' } });
		for (const raw of ['DMを横断検索して', 'グローバルとトレンドの投稿で「資料」を横断検索して']) await vm.send(raw);
		expect(calls(apiPath)).toHaveLength(1);
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
	});
});

describe('マスコットの表示と通知', () => {
	const path = 'hata/mascot/get';
	let allowed = true;
	let agreed = true;
	beforeEach(() => {
		$i!.policies.canUseMascot = true;
		agreed = true;
		allowed = true;
		other = route => route === path ? { canUseMascot: allowed, consented: agreed, data: { characters: [{ name: 'マスコットの設定データ' }] } } : [];
		details.set('displaySettings', { value: { floatingEnabledMobile: false, notifyDurationSec: 3, floatingX: 10, floatingY: 20, keep: 7 }, updatedAt: 'v1' });
	});
	afterEach(() => { Reflect.deleteProperty($i!.policies, 'canUseMascot'); });
	it.each([
		['スマホでマスコットを表示して', 'floatingEnabledMobile', true],
		['パソコンのマスコットを非表示にして', 'floatingEnabledDesktop', false],
		['マスコットの誕生日のお祝いをオフにして', 'tellBirthday', false],
		['マスコットのランダムなセリフをオフにして', 'tellRandomPhrases', false],
		['マスコットの通知の表示時間を8秒にして', 'notifyDurationSec', 8],
		['マスコットの目の追従をPCでオフにして', 'eyeFollowDesktop', false],
		['スマホのマスコットの投稿フォームの装飾をオンにして', 'postFormDecoMobile', true],
	] as const)('%s で対象の設定だけ変更し、端末内の位置は同期しない', async (raw, key, value) => {
		const vm = mount();
		await approve(vm, raw, 'mascot.configure');
		const write = calls('i/registry/set').at(-1);
		expect(write).toMatchObject({ scope: ['client', 'hataMascot'], key: 'displaySettings', value: { [key]: value, keep: 7 } });
		expect(write.value).not.toHaveProperty('floatingX');
		expect(write.value).not.toHaveProperty('floatingY');
		expect(lastText(vm)).not.toContain(copy.failed);
		expect(calls('hata/mascot/update')).toHaveLength(0);
	});
	it('端末の指定がなければ端末だけ尋ねる。取り消しは変更した項目だけを戻す', async () => {
		const vm = mount();
		await vm.send('マスコットを表示して');
		const choice = vm.waiting.value?.question.choices?.find(t => t.patch.field === 'mobile');
		expect(choice, lastText(vm)).toBeDefined();
		const sent = vm.send(choice!.label, { patch: choice!.patch });
		await until(vm, 'review');
		vm.review.value!.choose('approve');
		await sent;
		const settings = details.get('displaySettings')!.value as Data;
		expect(settings.floatingEnabledMobile).toBe(true);
		settings.notifyDurationSec = 6;
		await approve(vm, '今のを取り消して', 'mascot.undo');
		expect(details.get('displaySettings')!.value).toMatchObject({ floatingEnabledMobile: false, notifyDurationSec: 6 });
	});
	it('同意前は既存の設定画面に案内する。ロールがない場合はデータを出さない', async () => {
		agreed = false;
		const vm = mount();
		await vm.send('スマホでマスコットを表示して');
		expect(current(vm).answers[0].links?.[0]?.open).toBeTypeOf('function');
		expect(calls('hata/consent/update')).toHaveLength(0);
		expect(calls('i/registry/get')).toHaveLength(0);
		$i!.policies.canUseMascot = false;
		await vm.send('マスコットの表示設定を見せて');
		expect(lastText(vm)).toContain(copy.notAllowed);
		expect(calls(path)).toHaveLength(1);
		expect(calls('i/registry/set')).toHaveLength(0);
	});
	it('状態の質問、否定や秒数の範囲外では変更しない', async () => {
		const vm = mount();
		await vm.send('スマホのマスコットって今オン？');
		expect(current(vm).answers[0].table?.rows[0]?.[1], lastText(vm)).toBe(copy.off);
		for (const raw of ['マスコットの通知を61秒にして', 'マスコットの通知をオフにしないで', 'マスコットの目の追従をオフにしたらどうなる？']) await vm.send(raw);
		expect(calls('i/registry/set')).toHaveLength(0);
	});
	it('同じ設定を別端末で変更したら承認しても上書きしない', async () => {
		const vm = mount();
		const sent = vm.send('マスコットの通知を8秒にして');
		await until(vm, 'review');
		details.set('displaySettings', { value: { notifyDurationSec: 5 }, updatedAt: 'v2' });
		vm.review.value!.choose('approve');
		await sent;
		expect(lastText(vm)).toContain(copy.stale);
		expect(calls('i/registry/set')).toHaveLength(0);
	});
	it('未設定なら既定値を表示し、通常の通知だけをオフにできる', async () => {
		details.delete('displaySettings');
		const vm = mount();
		await vm.send('マスコットの通知は今オン？');
		expect(current(vm).answers[0].table?.rows[0]?.[1]).toBe(copy.on);
		await approve(vm, 'マスコットの通知をオフにして', 'mascot.configure');
		expect(calls('i/registry/set').at(-1)?.value).toEqual({ tellNotifications: false });
	});
	it('承認中にロールを失ったら変更しない', async () => {
		const vm = mount();
		const sent = vm.send('スマホでマスコットを表示して');
		await until(vm, 'review');
		allowed = false;
		vm.review.value!.choose('approve');
		await sent;
		expect(calls('i/registry/set')).toHaveLength(0);
		expect(lastText(vm)).toContain(copy.stale);
	});
	it('設定の読み込み失敗や保存失敗を成功扱いにしない', async () => {
		const vm = mount();
		const base = api.getMockImplementation()!;
		let fail = 'i/registry/get';
		api.mockImplementation(async (route, data) => {
			if (route === fail) throw Error('offline');
			return base(route, data);
		});
		await vm.send('スマホでマスコットを表示して');
		expect(calls('i/registry/set')).toHaveLength(0);
		fail = 'i/registry/set';
		await approve(vm, 'スマホでマスコットを表示して', 'mascot.configure');
		expect(lastText(vm)).toContain(copy.previousUnknown);
		expect(details.get('displaySettings')!.value).toMatchObject({ floatingEnabledMobile: false });
	});
});

describe('HATAlyzeの保存済み結果', () => {
	const path = 'hata/hatask/emotion-analysis/list';
	const notice = 'noticeAcceptedV1';
	const record = {
		id: 'first', createdAt: '2026-12-16T00:00:00Z', scope: { mode: 'period', periodDays: 30, visibility: 'all' },
		analysisVersion: 'v1', lexiconVersion: 'v2', result: { formatVersion: 1, input: { accepted: 20 }, topics: ['取り出さない単語'] },
		summary: { averageScore: 0.15, levels: { strong_positive: 2, positive: 3, negative: 1, neutral: 14 } },
	};
	const old = { ...record, id: 'previous', createdAt: '2026-12-10T00:00:00Z', summary: { ...record.summary, averageScore: -0.2 } };
	beforeEach(() => {
		$i!.policies.canUseHatalyze = true;
		details.set(notice, { value: true, updatedAt: 'v1' });
		other = route => route === path ? [record, old] : [];
	});
	afterEach(() => { Reflect.deleteProperty($i!.policies, 'canUseHatalyze'); });
	it.each(['HATAlyzeの最新の結果を教えて', '感情分析の直近の結果を見せて'])('%s で保存してある数値だけを返す', async raw => {
		const vm = mount();
		await vm.send(raw);
		const answer = current(vm).answers[0];
		expect(answer.table?.rows.flat(), lastText(vm)).toEqual(expect.arrayContaining(['+15.0', '25%', '5%', '70%']));
		expect(answer.links?.[0].path).toBe('/hatask/emotion-analysis');
		expect(answer.autoOpen).toBeFalsy();
		expect(JSON.stringify(answer)).not.toContain('取り出さない単語');
		expect(JSON.stringify(calls('hata/hatabo/finish'))).not.toContain('25%');
		expect(calls('hata/hatask/emotion-analysis/create')).toHaveLength(0);
		expect(calls('users/notes')).toHaveLength(0);
	});
	it('前回だけを見たいときは最新分を混ぜず、分析開始の依頼は既存画面で行う', async () => {
		const vm = mount();
		await vm.send('HATAlyzeの前回の結果を見せて');
		const rows = current(vm).answers[0].table?.rows.flat();
		expect(rows).toContain('-20.0');
		expect(rows).not.toContain('+15.0');
		await vm.send('HATAlyzeで分析して');
		expect(calls(path)).toHaveLength(1);
		expect(current(vm).answers[0].links?.[0].path).toBe('/hatask/emotion-analysis');
	});

	it('前回と最新を同じ指標で比較する。前回分がない場合は差を捏造しない', async () => {
		const vm = mount();
		await vm.send('HATAlyzeで前回と比べて');
		expect(current(vm).answers[0].table?.rows).toContainEqual([i18n.ts._hata._emotionAnalysis.emotionBalance, '-20.0', '+15.0']);
		other = () => [record];
		await vm.send('HATAlyzeで前回と比べて');
		expect(current(vm).answers[0].table).toBeUndefined();
		expect(lastText(vm)).toContain('2件');
	});
	it('版が違えば比較表を作らず、履歴はまとめて日付順に返す', async () => {
		other = () => [record, { ...old, lexiconVersion: 'v0' }];
		const vm = mount();
		await vm.send('HATAlyzeの履歴を見せて');
		expect(current(vm).answers[0].table?.rows).toHaveLength(2);
		await vm.send('感情分析の最新と前回を比較して');
		expect(lastText(vm)).toContain(i18n.ts._hata._emotionAnalysis.versionWarning);
		expect(current(vm).answers[0].table).toBeUndefined();
	});
	it('端末に保存した説明の確認はアカウントを区別する', async () => {
		const { miLocalStorage } = await import('@/local-storage.js');
		const { hatalyzeNoticeStorageKey } = await import('@/utility/hata-emotion-analysis.js');
		const mine = hatalyzeNoticeStorageKey($i!.id);
		const another = hatalyzeNoticeStorageKey('separate-account');
		details.delete(notice);
		const vm = mount();
		try {
			miLocalStorage.setItem(another, '1');
			await vm.send('HATAlyzeの結果を見せて');
			expect(calls(path)).toHaveLength(0);
			miLocalStorage.setItem(mine, '1');
			await vm.send('HATAlyzeの結果を見せて');
			expect(calls(path)).toHaveLength(1);
			expect(calls('i/registry/set')).toHaveLength(0);
		} finally {
			miLocalStorage.removeItem(mine);
			miLocalStorage.removeItem(another);
		}
	});
	it('説明を確認していない場合は本人がアプリで確認する。権限がなければ履歴を取得しない', async () => {
		details.delete(notice);
		const vm = mount();
		await vm.send('HATAlyzeの結果を見せて');
		expect(calls('i/registry/get')).toContainEqual({ key: notice, scope: ['client', 'hatalyze'] });
		expect(current(vm).answers[0].links?.[0].path).toBe('/hatask/emotion-analysis');
		expect(calls('i/registry/set')).toHaveLength(0);
		$i!.policies.canUseHatalyze = false;
		await vm.send('HATAlyzeの履歴を見せて');
		expect(lastText(vm)).toContain(copy.notAllowed);
		expect(calls(path)).toHaveLength(0);
	});
	it('新規分析、削除、外部ノート読み取りには保存結果を流用しない', async () => {
		const vm = mount();
		for (const raw of ['HATAlyzeの履歴を全て削除して', 'グローバルタイムラインの投稿で感情分析して', 'HATAlyzeの新しい分析を始めて']) await vm.send(raw);
		expect(calls(path)).toHaveLength(0);
		expect(calls('hata/hatask/emotion-analysis/delete')).toHaveLength(0);
		expect(calls('hata/hatask/emotion-analysis/create')).toHaveLength(0);
	});
});

describe('Hatadyの通知整理', () => {
	const path = 'hata/hatady/notifications';
	const deleted = path + '/delete';
	const restored = path + '/restore';
	const now = new Date().toISOString();
	const row = (id: string, isRead: boolean) => ({ id, createdAt: now, type: 'follow', user: { username: id }, isRead });
	let data: ReturnType<typeof row>[];
	beforeEach(() => {
		data = [row('alice', false), row('bob', true), row('carol', true)];
		other = (route, params) => {
			if (route === path) return data;
			if (route === deleted) data = data.filter(n => !(params.notificationIds as string[]).includes(n.id));
			return [];
		};
	});
	it('既読だけを表で確認してから削除し、取り消しも同じIDだけにする', async () => {
		const vm = mount();
		const sent = vm.send('Hatadyの既読の通知を全部消して');
		await until(vm, 'review');
		const review = vm.review.value!;
		expect(review.change.danger).toBe(true);
		expect(review.change.confirmLabel).toBe(i18n.ts._hata._hatady._notificationsView.deleteAction);
		expect(JSON.stringify(review.change)).toContain('bob');
		expect(JSON.stringify(review.change)).not.toContain('alice');
		expect(calls(deleted)).toHaveLength(0);
		data.unshift(row('new', true));
		review.choose('approve');
		await sent;
		expect(calls(deleted)).toEqual([{ notificationIds: ['bob', 'carol'] }]);
		expect(JSON.stringify(calls('hata/hatabo/finish'))).not.toContain('bob');
		await approve(vm, 'いまのを取り消して', 'appNotification.undo');
		expect(calls(restored)).toEqual([{ notificationIds: ['bob', 'carol'] }]);
		expect(calls('hata/feedback/notifications/read')).toHaveLength(0);
		expect(calls(path + '/mark-all-read')).toHaveLength(0);
	});
	it('対象未指定なら選ぶ。選択と実行の間に消えたIDを他のIDに置き換えない', async () => {
		const vm = mount();
		await vm.send('Hatadyの通知を削除したい');
		const choice = vm.waiting.value?.question.choices?.find(n => n.patch.targetId === 'bob');
		expect(choice, lastText(vm)).toBeDefined();
		const sent = vm.send(choice!.label, { patch: choice!.patch });
		await until(vm, 'review');
		data = data.filter(n => n.id !== 'bob');
		vm.review.value!.choose('approve');
		await sent;
		expect(calls(deleted)).toHaveLength(0);
		expect(lastText(vm)).toContain(copy.stale);
	});
	it('通知の取得上限に達したら全件削除とはみなさず対象を絞るように案内する', async () => {
		data = Array.from({ length: 100 }, (_, i) => row(String(i), true));
		const vm = mount();
		await vm.send('Hatadyの既読の通知を全部消して');
		expect(lastText(vm)).toContain(copy.noticeLimit);
		expect(calls(deleted)).toHaveLength(0);
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
	});
	it('最新2件の削除を指定したときはその範囲だけを確認する', async () => {
		const vm = mount();
		await approve(vm, 'Hatadyの通知を最新2件だけ削除して', 'appNotification.delete');
		expect(calls(deleted)).toEqual([{ notificationIds: ['alice', 'bob'] }]);
	});
	it('既読と未読を分けて表示し、否定や別サービスや未対応の条件で通知を消さない', async () => {
		const vm = mount();
		await vm.send('Hatadyの既読の通知を見せて');
		expect(current(vm).answers[0].notices?.map(n => n.actor)).toEqual(['@bob', '@carol']);
		for (const s of ['Hatadyの通知を全部削除しないで', 'Hatadyの通知を削除したらどうなる？', 'HataFeedの通知を消して', 'Hatadyの通知を101件消して', 'Hatadyで古い通知だけ消して', 'Hatadyの通知を消してから全部既読にして']) await vm.send(s);
		expect(calls(deleted)).toHaveLength(0);
		expect(calls(path + '/mark-all-read')).toHaveLength(0);
	});
});

describe('HataFeedのロードマップ', () => {
	const issues = 'hata/feedback/issues';
	const available = 'hata/feedback/available';
	let staff = false;
	const phases = ['open', 'planned', 'resolved', 'monitoring', 'inProgress', 'nextFixConfirmed', 'nextFixPlanned', 'wontfix'];
	beforeEach(() => {
		$i!.policies.canAccessHataFeed = true;
		staff = false;
		other = path => {
			if (path === available) return { available: true, isStaff: staff };
			if (path === 'hata/feedback/projects') return [{ id: 'p1', name: 'Hataskey', isOfficial: true }, { id: 'p2', name: '青空', isOfficial: false }];
			if (path === issues) return phases.map((status, i) => ({
				id: 'i' + i, title: '予定' + i, number: i + 1, status, category: 'improvement', description: '本文は履歴に残さない',
			}));
			throw Error(path);
		};
	});
	it('既存画面と同じ段で改善案だけを並べ、番号で開ける', async () => {
		const vm = mount();
		await vm.send('HataFeedのロードマップを見せて');
		const answer = current(vm).answers[0];
		expect(calls(issues), lastText(vm)).toEqual([expect.objectContaining({ projectId: 'p1', category: 'improvement', sort: 'updated', includeClosed: true, limit: 100 })]);
		expect(answer.table?.rows.map(t => t[0])).toEqual([5, 6, 3, 4, 0, 1, 2].map(i => '#' + (i + 1) + ' 予定' + i));
		expect(JSON.stringify(answer)).not.toContain('本文は履歴に残さない');
		await vm.send('2番目を開いて');
		expect(current(vm).answers[0].links?.[0].path).toBe('/hatafeed/i6');
		expect(current(vm).answers[0].autoOpen).toBe(true);
	});
	it('プロジェクトや検索語と次のアップデートを指定できる', async () => {
		const vm = mount();
		await vm.send('プロジェクト「青空」のロードマップで「予定」を検索して');
		expect(calls(issues)[0], lastText(vm)).toMatchObject({ projectId: 'p2', query: '予定' });
		await vm.send('ロードマップの次のアップデートは何件？');
		expect(current(vm).answers[0].table?.rows.flat()).toContain(2);
	});
	it('ロードマップへの追加を個人の予定と混同しない。スタッフだけ既存ウィザードに案内する', async () => {
		const vm = mount();
		const raw = 'HataFeedのロードマップに予定を追加して';
		await vm.send(raw);
		expect(lastText(vm)).toContain(copy.notAllowed);
		staff = true;
		await vm.send(raw);
		await openDraft(vm);
		expect(form).toHaveBeenLastCalledWith({ name: 'HataFeedRoadmapWizard' }, { projectId: 'p1', isInitialProject: true }, expect.anything());
		expect(calls(issues + '/create')).toHaveLength(0);
		expect(calls('hatask/planner/commit')).toHaveLength(0);
	});
	it('権限や対象を失ったらウィザードを開かない', async () => {
		staff = true;
		const vm = mount();
		await vm.send('ロードマップに予定を追加して');
		const draft = current(vm).answers[0].form;
		expect(draft).toBeDefined();
		staff = false;
		const before = form.mock.calls.length;
		await expect(draft!.open(vi.fn(), vi.fn())).rejects.toBeDefined();
		expect(form.mock.calls.length).toBe(before);
		$i!.policies.canAccessHataFeed = false;
		try {
			await vm.send('HataFeedのロードマップで対応中の予定は？');
			expect(lastText(vm)).toContain(copy.notAllowed);
			expect(calls(issues)).toHaveLength(0);
		} finally {
			$i!.policies.canAccessHataFeed = true;
		}
	});
});

describe('Hataskの買い物リスト', () => {
	const curry = {
		id: 'c', title: 'カレー', isMine: true, scalable: true, servings: 2, updatedAt: '2026-12-10T08:00:00Z',
		ingredients: [{ name: 'にんじん', amount: '2本' }, { name: '塩', amount: '少々' }],
	};
	const salad = {
		...curry, id: 's', title: 'サラダ', scalable: false,
		ingredients: [{ name: 'にんじん', amount: '50g' }, { name: 'レタス', amount: '1玉' }],
	};
	beforeEach(() => {
		details.set('settings', { value: { recipeConsentShown: true }, updatedAt: 'v1' });
		other = (path, p) => {
			if (path === 'hatask/recipes/list') return { items: [curry, salad].filter(t => t.title === p.query) };
			if (path === 'hatask/recipes/show') return p.recipeId === 'c' ? curry : salad;
			throw Error(path);
		};
	});
	it.each(['「カレー」と「サラダ」の買い物リストを4人分で作って', 'カレーとサラダの買い物リストを４人分で', 'レシピ「カレー」「サラダ」の材料を4人分でまとめて'])('同じ食材でも単位は勝手に合算せず分量固定を守る %s', async raw => {
		const vm = mount();
		await vm.send(raw);
		const answer = current(vm).answers[0];
		expect(answer.table?.rows, lastText(vm)).toHaveLength(3);
		expect(answer.table?.rows[0]).toEqual(['にんじん', '4本 + 50g', 'カレー / サラダ']);
		expect(answer.table?.rows.flat()).toContain('少々');
		expect(answer.table?.rows.flat()).toContain('1玉');
		expect(answer.text).toContain('サラダ');
		expect(answer.text).toContain('2人分');
		await vm.send('やっぱり2人分にして');
		expect(current(vm).answers[0].table?.rows[0], lastText(vm)).toEqual(['にんじん', '2本 + 50g', 'カレー / サラダ']);
		expect(calls('hatask/recipes/update')).toHaveLength(0);
		expect(calls('hatask/planner/commit')).toHaveLength(0);
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
	});
	it.each([
		['「カレー」とサラダ', ['カレー', 'サラダ']],
		['とんかつと「サラダ」', ['とんかつ', 'サラダ']],
		['カレーととんかつ', ['カレー', 'とんかつ']],
		['「肉と野菜の炒め物」ととんかつ', ['肉と野菜の炒め物', 'とんかつ']],
	])('かぎかっこの有無を混ぜても献立を落とさない %s', async (menu, names) => {
		other = (path, p) => ({ items: [{ ...curry, title: p.query }] });
		const vm = mount();
		await vm.send(menu + 'の買い物リストを作って');
		expect(calls('hatask/recipes/list').map(t => t.query), lastText(vm)).toEqual(names);
	});
	it('献立を一行ずつ補ったときは料理名の「と」を区切りに使わない', async () => {
		other = (path, p) => ({ items: [{ ...curry, title: p.query }] });
		const vm = mount();
		await vm.send('買い物リストを作って');
		const input = '肉と野菜の炒め物\nとんかつ';
		await vm.send(input, { patch: { input } });
		expect(calls('hatask/recipes/list').map(t => t.query)).toEqual(['肉と野菜の炒め物', 'とんかつ']);
	});
	it('足りない献立名だけを質問し、見つからないレシピがあれば不完全な一覧を出さない', async () => {
		const vm = mount();
		await vm.send('4人分の買い物リストを作って');
		expect(vm.waiting.value?.question.field, lastText(vm)).toBe('input');
		await vm.send('カレーとサラダ', { patch: { input: 'カレーとサラダ' } });
		expect(current(vm).answers[0].table?.rows[0]?.[1]).toBe('4本 + 50g');
		await vm.send('「カレー」と「うどん」の買い物リストを見せて');
		expect(lastText(vm)).toContain('うどん');
		expect(current(vm).answers[0].table).toBeUndefined();
	});
	it('同名のレシピは選択してから表示する', async () => {
		const vm = mount();
		other = (path, p) => {
			if (path === 'hatask/recipes/list') return { items: [curry, { ...curry, id: 'c2', servings: 8 }] };
			if (path === 'hatask/recipes/show' && p.recipeId === 'c2') return { ...curry, id: 'c2', servings: 8 };
			throw Error(path);
		};
		await vm.send('「カレー」の買い物リストを4人分で見せて');
		const choices = vm.waiting.value?.question.choices;
		expect(choices, lastText(vm)).toHaveLength(2);
		const choice = choices!.find(t => t.label.includes('8人分'))!;
		await vm.send(choice.label, { patch: choice.patch });
		expect(current(vm).answers[0].table?.rows[0]?.[1]).toBe('1本');
	});
	it('レシピの説明未確認・分量範囲外・重複・否定時には何も作らない', async () => {
		const vm = mount();
		details.delete('settings');
		await vm.send('カレーの買い物リストを作って');
		expect(lastText(vm)).toBe(copy.recipeConsent);
		details.set('settings', { value: { recipeConsentShown: true }, updatedAt: 'v2' });
		for (const text of ['「カレー」の買い物リストを0人分で', 'カレーの買い物リストを作らないで', '「カレー」と「カレー」の買い物リストを4人分で']) await vm.send(text);
		expect(calls('hatask/recipes/list')).toHaveLength(0);
		expect(calls('hatask/recipes/create')).toHaveLength(0);
		expect(calls('hatask/planner/commit')).toHaveLength(0);
	});
});

describe('Hatadyのプロフィール', () => {
	const endpoint = 'hata/hatady/users/show';
	const design = { corners: 'neat', layout: 'bento', spacing: 'relaxed', palette: 'leaf', hidden: ['recent'],
		order: ['stats', 'shelf', 'traits', 'recent', 'work'], keep: 9 };
	const profile = { isMe: true, user: { id: 'me' }, design, logCount: 18, recordedDays: 12, totalSeconds: 7500,
		followingCount: 1, followersCount: 2, logs: [{ text: '個別のログ本文' }], books: [{ memo: 'しおりに書いた内容' }] };
	beforeEach(() => { other = path => path === endpoint ? profile : []; });
	it.each(['Hatadyのプロフィールを見せて', 'はたでぃのプロフィールのこれまでの記録を教えて'])('本人の集計と見た目を表示し、個別の本文は含めない %s', async raw => {
		const vm = mount();
		await vm.send(raw);
		const answer = current(vm).answers[0];
		expect(calls(endpoint), lastText(vm)).toEqual([{ tzOffset: new Date().getTimezoneOffset() }]);
		expect(answer.table?.rows.flat()).toEqual(expect.arrayContaining([18, 12, '2時間5分', '若葉', 'すっきり']));
		expect(JSON.stringify(answer)).not.toMatch(/個別のログ本文|しおりに書いた内容/);
		expect(answer.links?.[0].path).toBe('/hatady?tab=profile');
		expect(answer.autoOpen).toBeFalsy();
	});
	it.each([
		['Hatadyのプロフィールをすみれ色にして余白をコンパクトにして', { palette: 'violet', spacing: 'compact' }],
		['Hatadyのプロフィールを日記風にして', { layout: 'journal' }],
		['Hatadyのプロフィールのカードを丸くしたい', { corners: 'soft' }],
		['Hatadyのプロフィールでジャンルとタグを非表示にして', { hidden: ['recent', 'traits'] }],
		['Hatadyのプロフィールの最近の記録を表示して', { hidden: [] }],
		['Hatadyのプロフィールのコレクションを一番上にして', { order: ['shelf', 'stats', 'traits', 'recent', 'work'] }],
	])('細かい指定を既存の編集・プレビューに渡し保存は代行しない %s', async (raw, patch) => {
		const vm = mount();
		await vm.send(raw);
		await openDraft(vm);
		expect(form).toHaveBeenLastCalledWith({ name: 'HatadyProfileDesign' }, expect.objectContaining({
			profile, design: { ...design, ...patch },
		}), expect.objectContaining({ saved: expect.any(Function), closed: expect.any(Function) }));
		expect(calls('hata/hatady/profile/update')).toHaveLength(0);
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
		expect(JSON.stringify(calls('hata/hatabo/finish'))).not.toContain('個別のログ本文');
	});
	it('選択前にデザインが変わったら古い案を適用しない', async () => {
		const vm = mount();
		await vm.send('Hatadyのプロフィールを土色にして');
		other = () => ({ ...profile, design: { ...design, palette: 'theme' } });
		const draft = current(vm).answers[0].form;
		expect(draft).toBeDefined();
		await expect(draft!.open(vi.fn(), vi.fn())).rejects.toBeDefined();
		expect(calls('hata/hatady/profile/update')).toHaveLength(0);
	});
	it('他人のデータ、否定、あいまいな色は決めつけて変更しない', async () => {
		const vm = mount();
		for (const raw of ['Hatadyのプロフィールをすみれ色にしないで', 'Hatadyのプロフィールを若葉か土色に変更して', 'Hatadyの@aliceのプロフィールを日記風にして']) {
			await vm.send(raw);
			expect(current(vm).answers[0].form, raw).toBeUndefined();
		}
		other = () => ({ ...profile, isMe: false });
		await vm.send('Hatadyのプロフィールを見せて');
		expect(lastText(vm)).toContain(copy.notAllowed);
		expect(calls('hata/hatady/profile/update')).toHaveLength(0);
	});
});

describe('HataSideStudioの保存レイアウトの確認', () => {
	beforeEach(async () => {
		const { createButton, createDefaultProfile, createGroup, createWidget, HATA_SIDE_STUDIO_FORMAT_VERSION } = await import('@/utility/hata-side-studio.js');
		const { miLocalStorage } = await import('@/local-storage.js');
		const button = createButton({ id: 'drive', label: 'ドライブ', icon: 'ti ti-cloud' });
		button.label = '資料置き場';
		const group = createGroup('発信ツール');
		group.children = [button];
		const custom = createDefaultProfile([], '仕事用');
		custom.expanded.nodes = [group, createWidget('clock')];
		custom.collapsed.buttons = [button];
		const compact = createDefaultProfile([], 'モバイル');
		const study = createDefaultProfile([], '勉強用');
		const version = HATA_SIDE_STUDIO_FORMAT_VERSION;
		miLocalStorage.setItem('hataSideStudio', JSON.stringify({ version, activeProfileId: custom.id, profiles: [custom, study] }));
		miLocalStorage.setItem('hataSideStudioUiS', JSON.stringify({ version, activeProfileId: compact.id, profiles: [compact] }));
	});
	afterEach(async () => {
		const { miLocalStorage } = await import('@/local-storage.js');
		miLocalStorage.removeItem('hataSideStudio');
		miLocalStorage.removeItem('hataSideStudioUiS');
	});
	it('通常UIとUI Sの保存済みプロファイルを区別し、相談履歴に端末内のレイアウト名を入れない', async () => {
		const vm = mount();
		await vm.send('HataSideStudioの保存済みレイアウトを見せて');
		const answer = current(vm).answers[0];
		expect(answer.table?.rows.flat(), lastText(vm)).toEqual(expect.arrayContaining(['仕事用', '勉強用', i18n.ts.inUse]));
		expect(answer.table?.rows.flat()).not.toContain('モバイル');
		await vm.send('UI SのHataSideStudioのプロファイル一覧');
		expect(current(vm).answers[0].table?.rows.flat()).toContain('モバイル');
		expect(JSON.stringify(calls('hata/hatabo/finish'))).not.toMatch(/モバイル|仕事用|勉強用/);
	});
	it('通常名で検索してもカスタム名とグループ位置が分かる。縮小版も区別する', async () => {
		const vm = mount();
		await vm.send('HataSideStudioでドライブはどこ？');
		const rows = current(vm).answers[0].table?.rows;
		expect(rows, lastText(vm)).toHaveLength(2);
		expect(JSON.stringify(rows)).toMatch(/資料置き場/);
		expect(JSON.stringify(rows)).toMatch(/発信ツール/);
		await vm.send('HataSideStudioの縮小メニューの「資料置き場」を探して');
		expect(current(vm).answers[0].table?.rows).toHaveLength(1);
		expect(current(vm).answers[0].links?.[0].path).toBe('/hata-side-studio');
		expect(calls('hata/ui-c/save')).toHaveLength(0);
		expect(calls('i/registry/set')).toHaveLength(0);
	});
	it.each(['HataSideStudioでサイドメニューを並べ替えたい', 'HataSideStudioのレイアウトを変えたい'])('編集は端末上のエディターの起動確認に引き継ぐ %s', async raw => {
		const vm = mount();
		await vm.send(raw);
		expect(current(vm).answers[0], lastText(vm)).toMatchObject({ autoOpen: true, links: [{ path: '/hata-side-studio' }] });
		expect(calls('hata/ui-c/save')).toHaveLength(0);
		expect(calls('i/registry/set')).toHaveLength(0);
	});
	it('再インポートやプロファイル削除を勝手に実行しない', async () => {
		const { miLocalStorage } = await import('@/local-storage.js');
		const initial = miLocalStorage.getItem('hataSideStudio');
		const vm = mount();
		for (const raw of ['HataSideStudioの保存プロファイルを全部削除して', 'UI CにHataSideStudioを再インポートして']) await vm.send(raw);
		expect(miLocalStorage.getItem('hataSideStudio')).toBe(initial);
		expect(calls('hata/ui-c/save')).toHaveLength(0);
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
	});
});

describe('書き込み直前の動作モード', () => {
	async function expectApproval(vm: Conversation, input = event) {
		const run = vm.send(input);
		await until(vm, 'review');
		expect(vm.mode.value).toBe('approval');
		expect(vm.review.value!.change.kind).toBe('event.create');
		expect(events).toHaveLength(0);
		vm.review.value!.choose('cancel');
		await run;
		expect(events).toHaveLength(0);
	}

	it('別画面で承認に切り替わったら確認し、キャンセルまで実行権を取得しない', async () => {
		const vm = mount();
		await vm.initialize();
		await mount().setMode('approval');
		await expectApproval(vm);
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
	});

	it('一括依頼の途中で別画面から承認に切り替えると2件目を確認する', async () => {
		const vm = mount();
		const otherTab = mount();
		const original = api.getMockImplementation()!;
		api.mockImplementation(async (path: string, data: Data) => {
			const result = await original(path, data);
			if (path === 'hatask/planner/commit') await otherTab.setMode('approval');
			return result;
		});
		await expectApproval(vm, task + '\n' + event);
		expect(todos).toHaveLength(1);
		expect(calls('hatask/planner/commit')).toHaveLength(1);
	});

	it.each(['メニュー', '会話'])('%sから承認に変更して保存の応答だけを失っても自動実行しない', async origin => {
		const vm = mount();
		const original = api.getMockImplementation()!;
		api.mockImplementation(async (path: string, data: Data) => {
			const result = await original(path, data);
			if (path === 'i/registry/set' && data.key === 'mode') throw new TypeError('lost response');
			return result;
		});
		if (origin === 'メニュー') await vm.setMode('approval');
		else await approve(vm, 'HATaboのモードを承認に変更', 'botMode.configure');
		expect(details.get('mode')?.value).toBe('approval');
		expect(vm.mode.value).toBe('approval');
		await expectApproval(vm);
		expect(calls('i/registry/set')).toHaveLength(1);
	});

	it.each(['通信失敗', '不正な値'])('初期化後にモードの取得が%sなら書き込みを保留する', async cause => {
		const vm = mount();
		await vm.initialize();
		const original = api.getMockImplementation()!;
		api.mockImplementation(async (path: string, data: Data) => {
			if (path !== 'i/registry/get' || data.key !== 'mode') return original(path, data);
			if (cause === '通信失敗') throw new TypeError('offline');
			return 'invalid';
		});
		await vm.send(event);
		expect(current(vm).status).toBe('failed');
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
		expect(events).toHaveLength(0);
		api.mockImplementation(original);
		await vm.send(event);
		expect(events).toHaveLength(1);
	});

	it('実行権の取得中に承認になった場合も未実行のまま控えを閉じる', async () => {
		const vm = mount();
		const otherTab = mount();
		const original = api.getMockImplementation()!;
		api.mockImplementation(async (path: string, data: Data) => {
			const result = await original(path, data);
			if (path === 'hata/hatabo/receipt' && data.state === 'claimed') await otherTab.setMode('approval');
			return result;
		});
		await vm.send(event);
		expect(events).toHaveLength(0);
		expect(current(vm).status).toBe('failed');
		expect(calls('hata/hatabo/receipt').map(r => r.state)).toEqual(['claimed', 'failed']);
		await expectApproval(vm);
	});

	it('承認表示を別画面の自動に合わせて緩めず、明示的に戻したら自動で実行する', async () => {
		const vm = mount();
		await vm.setMode('approval');
		await mount().setMode('auto');
		await expectApproval(vm);
		await vm.setMode('auto');
		await vm.send(event);
		expect(events).toHaveLength(1);
	});

	it('保存成否が不明なときはサーバーに自動が残っていても確認する', async () => {
		const vm = mount();
		await vm.setMode('auto');
		api.mockRejectedValueOnce(new TypeError('offline'));
		expect(await vm.setMode('approval')).toBe(false);
		expect(details.get('mode')?.value).toBe('auto');
		await expectApproval(vm);
	});
});

describe('予定・タスクの否定と報告', () => {
	it.each([
		'「明日のこと」をタスクに入れないで', '予定「読書会」を明日に入れないで',
		'タスク「整理」を追加したいわけではない', '「宿題」をタスクに登録したよ',
		'「宿題」をタスクに登録しました。', '予定「読書会」を明日に入れたよ',
		'「買い物」と「掃除」をタスクに追加しないで', '明日の予定「散歩」を作らないでください',
		'「宿題」をタスクに入れたくない', '「宿題」をタスクに追加したくありません',
		'フォルダー「家事」にタスク「洗濯」を追加したわけじゃない',
		'タスク「買い物」は完了していません', 'タスク「買い物」はまだ終わってない',
		'タスク「買い物」は未完了です', 'タスク「買い物」を完了にしないで',
	])('%s は後段でも操作に読み替えない', async raw => {
		const vm = mount();
		const now = new Date();
		for (const r of parse(raw, null, now)) expect(enrichRequest(r, now).intent.kind).toBe('unsupported');
		await vm.send(raw);
		expect(vm.waiting.value).toBeNull();
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
		expect(calls('hatask/planner/commit')).toHaveLength(0);
	});

	it.each(['入れないで', 'やっぱりキャンセル', '宿題を登録したよ', 'まだ終わってない', '追加して。やっぱりやめて'])('引用された「%s」は名前として扱う', async name => {
		const vm = mount();
		await vm.send('「' + name + '」をタスクに追加してください');
		expect(todos).toMatchObject([{ text: name }]);
	});

	it('肯定の希望と本文の完了報告を区別する', async () => {
		const vm = mount();
		await vm.send('「宿題」をタスクに追加したい');
		expect(todos).toMatchObject([{ text: '宿題' }]);
		const run = vm.send('タスクを追加したよ、と投稿');
		await until(vm, 'review');
		expect(vm.review.value?.change.kind).toBe('note.create');
		vm.review.value!.choose('cancel');
		await run;
	});
});

describe('同じ送信内での取り消し', () => {
	it.each([
		'「宿題」をタスクに追加して。やっぱりやめて',
		'「買い物」のタスクを作成して、やっぱりキャンセル',
		'「買い物」をタスクに入れて\nストップ\n' + event,
		task + '。今のを取り消して',
		task + '、やっぱり、やめてください！',
		event + '  やっぱりやめて',
		task + '。やっぱり追加しないで',
		task + '。違う',
	])('%s は一件目の処理前に止め、別の履歴を取り消さない', async raw => {
		const vm = mount();
		await vm.send('明日14時に「会議」の予定を作成');
		const snapshot = structuredClone(events);
		api.mockClear();
		const run = vm.send(raw);
		await vi.waitFor(() => expect(vm.review.value || !vm.active.value).toBeTruthy(), { interval: 5 });
		vm.review.value?.choose('cancel');
		await run;
		expect(current(vm).status).toBe('stopped');
		expect(calls('hata/hatabo/receipt')).toHaveLength(0);
		expect(calls('hatask/planner/get')).toHaveLength(0);
		expect(events).toEqual(snapshot);
		expect(todos).toHaveLength(0);
		await approve(vm, '今のを取り消して', 'event.undo');
		expect(events).toHaveLength(0);
	});

	it('通常の連続依頼と引用符内の句読点・停止語は維持する', async () => {
		const vm = mount();
		await vm.send('「買い物」のタスクを作成して、続いて「掃除。やっぱりやめて」のタスクを作成');
		expect(todos.map(t => t.text).sort()).toEqual(['掃除。やっぱりやめて', '買い物']);
	});
});

describe('フォルダーを指定したタスクの絞り込みと移動', () => {
	async function setup() {
		const vm = mount();
		await vm.send('タスクフォルダー「家事」を追加');
		await vm.send('タスクフォルダー「仕事」を追加');
		await vm.send('フォルダー「仕事」にタスク「買い物」を追加');
		const office = folders.find(f => f.name === '仕事')!.id;
		const home = folders.find(f => f.name === '家事')!.id;
		expect(todos).toMatchObject([{ text: '買い物', folder: office }]);
		api.mockClear();
		return { vm, home, office };
	}

	it.each(['を完了', 'を削除して', 'の優先度を高に変更して', 'の名前を「夕飯」に変更', 'を見せて', 'をフォルダー「仕事」に移動'])('他のフォルダーの同名のタスク%s と指示しても候補に含めない', async suffix => {
		const { vm } = await setup();
		const before = structuredClone(todos);
		const run = vm.send('フォルダー「家事」のタスク「買い物」' + suffix);
		await vi.waitFor(() => expect(vm.review.value || !vm.active.value).toBeTruthy(), { interval: 5 });
		vm.review.value?.choose('approve');
		await run;
		expect(lastText(vm)).toContain(copy.noMatch);
		expect(todos).toEqual(before);
		expect(calls('hatask/planner/commit')).toHaveLength(0);
	});

	it('同名のタスクがあれば、指定フォルダー内だけで編集・完了・削除する', async () => {
		const { vm, home, office } = await setup();
		todos.push({ ...todos[0], id: 'home1', folder: home });
		const target = 'フォルダー「家事」のタスク「買い物」';
		await vm.send(target + 'の優先度を高に変更');
		expect(todos).toMatchObject([{ folder: office, priority: 'none' }, { folder: home, priority: 'high' }]);
		await vm.send(target + 'を完了');
		expect(todos.map(t => t.done)).toEqual([false, true]);
		await approve(vm, target + 'を削除して', 'task.delete');
		expect(todos[0].archivedAt).toBeNull();
		expect(todos[1].archivedAt).toBeTruthy();
	});

	it('移動元と移動先を同時に指定しても名前と同名の別タスクは維持する', async () => {
		const { vm, home } = await setup();
		todos.push({ ...todos[0], id: 'outside', folder: undefined });
		await vm.send('フォルダー「仕事」のタスク「買い物」をフォルダー「家事」に移動して');
		expect(todos[0]).toMatchObject({ folder: home, text: '買い物' });
		expect(todos[1].folder).toBeUndefined();
	});

	it('フォルダー名とタスク名が同じでも位置で区別する', async () => {
		const { vm, office } = await setup();
		await vm.send('フォルダー「仕事」にタスク「仕事」を作成');
		await vm.send('「仕事」フォルダーのタスク「仕事」を完了');
		expect(todos.find(t => t.text === '仕事')).toMatchObject({ done: true, folder: office });
		expect(todos.find(t => t.text === '買い物')?.done).toBe(false);
	});
});

describe('タスクの期限と予定の開始日時の照合', () => {
	const at = '2027年3月5日15時';
	const next = '2027年3月6日16時';
	const meeting = at + 'に「読書会」の予定を追加';
	const due = at + 'までに「買い物」をタスクに追加';

	it.each(['2027年3月6日', '2027年3月5日16時', '14時', '昨日', '2027年2月30日', '25時'])('%s に該当しないタスクは完了しない', async when => {
		const vm = mount();
		await vm.send(due);
		const before = structuredClone(todos);
		expect(before).toMatchObject([{ due: '2027-03-05', time: '15:00', done: false }]);
		api.mockClear();
		await vm.send(when + 'のタスク「買い物」を完了して');
		expect(todos).toEqual(before);
		expect(calls('hatask/planner/commit')).toHaveLength(0);
	});

	it.each(['を完了して', 'の優先度を高に変更', 'の名前を「夕飯」に変更'])('期限なしのタスクを明日のタスクと見なさない %s', async suffix => {
		const vm = mount();
		await vm.send(task);
		api.mockClear();
		await vm.send('明日のタスク「買い物」' + suffix);
		expect(calls('hatask/planner/commit')).toHaveLength(0);
	});

	it('同名のタスクを期限と時刻で絞り、完了・再開で期限を維持する', async () => {
		const vm = mount();
		await vm.send(due);
		todos.push({ ...todos[0], id: 'other', time: '18:00' });
		await vm.send(at + 'のタスク「買い物」を完了して');
		expect(todos.map(t => t.done)).toEqual([true, false]);
		await vm.send('2027年3月5日14時のタスク「買い物」を未完了に戻して');
		expect(todos[0].done).toBe(true);
		await vm.send(at + 'のタスク「買い物」を未完了に戻して');
		expect(todos[0]).toMatchObject({ due: '2027-03-05', time: '15:00', done: false });
	});

	it('同一フォルダーでも指定した期限を満たさないタスクを変更しない', async () => {
		const vm = mount();
		await vm.send('タスクフォルダー「仕事」を追加');
		await vm.send('フォルダー「仕事」にタスク「買い物」を追加');
		api.mockClear();
		await vm.send('フォルダー「仕事」の明日のタスク「買い物」を完了');
		expect(calls('hatask/planner/commit')).toHaveLength(0);
	});

	it('期限の変更では元の期限を条件として新しい日時を設定する', async () => {
		const vm = mount();
		await vm.send(due);
		await vm.send(at + 'のタスク「買い物」の期限を' + next + 'に変更');
		expect(todos[0]).toMatchObject({ text: '買い物', due: '2027-03-06', time: '16:00' });
	});

	it.each([
		'2027年3月6日15時の予定「読書会」を16時に変更',
		'2027年3月6日15時の予定「読書会」のタイトルを「読書」に変更',
		'2027年3月5日14時の予定「読書会」のタイトルを「読書」に変更',
		'昨日の「読書会」の予定を明日に変更して',
		'2027年3月6日の予定「読書会」を16時に変更',
		'2027年3月5日の予定「読書会」を14時から16時に変更して',
		'2027年3月5日14時の予定「読書会」の終了時刻を16時に変更',
		'2027年3月5日25時の予定「読書会」を16時に変更',
		'2027年3月5日15時の予定「読書会」を16時か17時に変更',
		'2027年3月5日15時の予定「読書会」を2027年2月30日16時に変更',
	])('条件不一致・曖昧な指示では元の予定を保持する %s', async raw => {
		const vm = mount();
		await vm.send(meeting);
		const before = structuredClone(events);
		api.mockClear();
		await vm.send(raw);
		expect(calls('hatask/planner/commit')).toHaveLength(0);
		expect(events).toEqual(before);
	});

	it.each([
		[at + 'の予定「読書会」を16時に変更して', '2027-03-05', '16:00', '読書会'],
		[at + 'の予定「読書会」を' + next + 'に変更して', '2027-03-06', '16:00', '読書会'],
		['2027年3月5日の予定「読書会」を15時から16時に変更して', '2027-03-05', '16:00', '読書会'],
		['2027年3月5日の予定「読書会」を2027年3月6日に変更して', '2027-03-06', '15:00', '読書会'],
		[at + 'の予定「読書会」のタイトルを「読書」に変更', '2027-03-05', '15:00', '読書'],
		['15時の予定「読書会」を午後4時半に変更', '2027-03-05', '16:30', '読書会'],
	])('指定した項目だけを変えて終了時刻は追加しない %s', async (raw, date, timeStart, title) => {
		const vm = mount();
		await vm.send(meeting);
		const id = events[0].id;
		api.mockClear();
		await vm.send(raw);
		expect(calls('hatask/planner/commit')).toHaveLength(1);
		expect(events).toMatchObject([{ id, date, timeStart, title }]);
		expect(events[0].timeEnd).toBeUndefined();
	});

	it('終了の指定があれば開始は維持し、開始だけの変更では既存の終了を維持する', async () => {
		const vm = mount();
		await vm.send(meeting);
		await vm.send(at + 'の予定「読書会」の終了時刻を17時に変更');
		expect(events).toMatchObject([{ timeStart: '15:00', timeEnd: '17:00' }]);
		await vm.send(at + 'の予定「読書会」を16時に変更');
		expect(events).toMatchObject([{ timeStart: '16:00', timeEnd: '17:00' }]);
	});

	it('相対日付を移動元と移動先に分けて照合する', async () => {
		const vm = mount();
		await vm.send(meeting);
		const now = new Date();
		const yesterday = new Date(now);
		yesterday.setDate(now.getDate() - 1);
		events[0].date = day(yesterday);
		await vm.send('昨日の「読書会」の予定を明日に変更');
		now.setDate(now.getDate() + 1);
		expect(events[0]).toMatchObject({ date: day(now), timeStart: '15:00' });
	});
});

describe('予定の属性とサブタスクの対象条件', () => {
	it.each([
		['2027年3月5日16時の', 'の色を青に変更', false],
		['2027年3月5日16時の', 'を30分前に通知して', false],
		['2027年3月6日15時の', 'を1時間前に通知して', false],
		['2027年3月5日15時の', 'の色を青に変更', true],
		['2027年3月5日15時の', 'を30分前に通知して', true],
		['', 'を1時間前に通知して', true],
		['2027年3月5日25時の', 'の色を青に変更', false],
	])('%s予定の開始時刻と通知のタイミングを区別する %s', async (prefix, action, write) => {
		const vm = mount();
		await vm.send('2027年3月5日15時に「読書会」の予定を追加');
		const before = structuredClone(events);
		api.mockClear();
		await vm.send(prefix + '予定「読書会」' + action);
		expect(calls('hatask/planner/commit')).toHaveLength(write ? 1 : 0);
		expect(events[0].timeStart).toBe('15:00');
		if (!write) expect(events).toEqual(before);
		else if (action.includes('青')) expect(events[0].color).toBe('#3b82f6');
		else expect(events[0].notifyTimings).toEqual([action.includes('30分') ? '30分前' : '1時間前']);
	});

	it.each([
		['2027年3月6日', 'のサブタスク「買い物」を完了', false],
		['2027年3月5日16時', 'のサブタスク「買い物」を完了', false],
		['2027年3月6日', 'にサブタスク「調理」を追加', false],
		['2027年3月6日', 'のサブタスク「買い物」を削除', false],
		['2027年3月5日', 'のサブタスク「買い物」を完了', true],
		['2027年3月5日15時', 'のサブタスク「買い物」を完了', true],
	])('%sの親タスクの期限に合う場合だけ変更する %s', async (when, suffix, write) => {
		const vm = mount();
		await vm.send('2027年3月5日15時までに「料理」をタスクに追加');
		await vm.send('タスク「料理」にサブタスク「買い物」を追加');
		const before = structuredClone(todos);
		api.mockClear();
		const run = vm.send(when + 'のタスク「料理」' + suffix);
		await vi.waitFor(() => expect(vm.review.value || !vm.active.value).toBeTruthy(), { interval: 5 });
		vm.review.value?.choose('approve');
		await run;
		expect(calls('hatask/planner/commit')).toHaveLength(write ? 1 : 0);
		if (!write) expect(todos).toEqual(before);
		else expect(todos).toMatchObject([{ done: false, subtasks: [{ done: true }] }]);
	});
});

describe('並べ替えと画面移動の区別', () => {
	it.each([
		[copy.sampleOrder, 'timelines', 'local', 'first'],
		['ローカルを先頭に移動してください', 'timelines', 'local', 'first'],
		['メディアを一番上に移動して', 'timelines', 'media', 'first'],
		['ホームを最後に移動して', 'timelines', 'home', 'last'],
		['ローカルを上に移動して', 'timelines', 'local', 'offset'],
		['左メニューの通知を一番上に移動して', 'menu', 'notifications', 'first'],
		['左メニューのドライブを一番上に移動して', 'menu', 'drive', 'first'],
		['左メニューのメッセージを一番上に移動して', 'menu', 'chat', 'first'],
	])('会話で指定した位置を設定に渡す %s', async (raw, section, item, how) => {
		const resolve = vi.fn<Resolver>(async () => ({ type: 'result', answer: { text: copy.answered } }));
		const vm = mount(resolve);
		await vm.send(raw);
		expect(resolve).toHaveBeenCalledOnce();
		expect(resolve.mock.calls[0][0]).toMatchObject({ kind: 'order', verb: 'configure', section, item, how });
	});
	it.each(['HataFeedを開いて', '通知を開いて'])('ページの起動依頼として渡す %s', async raw => {
		const resolve = vi.fn<Resolver>(async () => ({ type: 'result', answer: { text: copy.answered } }));
		await mount(resolve).send(raw);
		expect(resolve.mock.calls[0][0]).toMatchObject({ kind: 'launch', action: 'open' });
	});
});

describe('補足と編集の再試行', () => {
	it.each(['再試行', '履歴の期限切れ'])('受付エラーの後で元のタスクだけを編集する %s', async outcome => {
		const vm = mount();
		await vm.send('タスク「買い物」を作成');
		const original = current(vm);
		const id = todos[0].id;
		api.mockRejectedValueOnce(new TypeError('offline'));
		await vm.send('タスク「掃除」を作成', { edit: original });
		const failed = current(vm);
		expect(failed.id).toBeUndefined();
		expect(todos).toMatchObject([{ id, text: '買い物' }]);
		if (outcome === '履歴の期限切れ') vm.lines.value = [failed];
		const retry = vm.send(failed.message, { edit: failed });
		await vi.waitFor(() => expect(vm.review.value || !vm.active.value).toBeTruthy(), { interval: 5 });
		if (outcome === '履歴の期限切れ') {
			expect(await retry).toBe(false);
			expect(vm.error.value).toBe(copy.previousUnknown);
			expect(calls('hata/hatabo/begin')).toHaveLength(2);
			expect(todos).toMatchObject([{ id, text: '買い物' }]);
		} else {
			expect(calls('hata/hatabo/begin').at(-1)?.editId).toBe(original.id);
			expect(vm.review.value?.change.kind).toBe('task.edit');
			vm.review.value!.choose('approve');
			await retry;
			expect(todos).toMatchObject([{ id, text: '掃除' }]);
		}
	});
	it('複数の補足で待機を表示するのは現在の質問だけ。所要時間には回答待ちを含めない', async () => {
		const vm = mount();
		await vm.send('タスクを2件作成\nタスクを2件作成');
		const first = current(vm);
		const elapsed = first.activity.elapsed;
		const input = '料理\n洗濯';
		await vm.send(input, { patch: { input } });
		expect(first.activity.phase).toBe(copy.answered);
		expect(first.activity.elapsed).toBe(elapsed);
		expect(vm.lines.value.filter(t => t.activity.phase === copy.awaiting).map(t => t.id)).toEqual([vm.waiting.value!.id]);
		vm.stop();
		expect(current(vm).activity.phase).toBe(copy.stopped);
		expect(vm.waiting.value).toBeNull();
	});

	it('質問を保存できず入力欄を出せないときは補足待ちと表示しない', async () => {
		const original = api.getMockImplementation()!;
		api.mockImplementation(async (path: string, data: Data) => {
			if (path === 'hata/hatabo/finish') throw new TypeError('offline');
			return original(path, data);
		});
		const vm = mount();
		await vm.send('タスクを2件作成');
		expect(vm.waiting.value).toBeNull();
		expect(lastText(vm)).toContain(copy.historyFailed);
		expect(current(vm).activity.state).toBe('failed');
	});
	it.each(['pending', 'done', 'claimed'])('回答の受付後に応答だけを失った場合、未実行の回答だけを再開する %s', async state => {
		const vm = mount();
		await vm.send('タスクを2件作成');
		const original = api.getMockImplementation()!;
		let key: unknown;
		api.mockImplementation(async (path: string, data: Data) => {
			if (path !== 'hata/hatabo/begin') return original(path, data);
			if (!key) {
				key = data.requestId;
				throw new TypeError('offline');
			}
			if (key !== data.requestId) throw Object.assign(Error('used'), { code: 'HATABO_CONFLICT' });
			return {
				id: '2', message: data.message, replay: true, usage: {}, status: state === 'done' ? 'done' : 'pending',
				previous: state === 'claimed' ? [{ slot: 0, kind: 'task.create', state: 'claimed' }] : [],
			};
		});
		const input = '料理\n洗濯';
		await vm.send(input, { patch: { input } });
		expect(vm.waiting.value?.id).toBe('1');
		await vm.send(input, { patch: { input } });
		expect(calls('hata/hatabo/begin').at(-1)).toMatchObject({ requestId: key, replyId: '1' });
		expect(todos.map(t => t.text).sort()).toEqual(state === 'pending' ? ['料理', '洗濯'] : []);
		expect(calls('hata/hatabo/finish').filter(t => t.id === '2')).toHaveLength(state === 'pending' ? 1 : 0);
	});
});

describe('未実行の補足の訂正', () => {
	it('受付後と受付前の通信失敗が続いても同じ質問だけにひも付け、最後の回答だけ実行する', async () => {
		const vm = mount();
		await vm.send('タスクを2件作成');
		const replyId = current(vm).id;
		for (const input of ['料理\n洗濯', '料理\n読書']) {
			api.mockRejectedValueOnce(new TypeError('offline'));
			await vm.send(input, { patch: { input } });
			expect(vm.waiting.value?.id).toBe(replyId);
			expect(todos).toHaveLength(0);
		}
		const input = '料理\n買い物';
		await vm.send(input, { patch: { input } });
		const [, a, b, c] = calls('hata/hatabo/begin');
		expect(b).toMatchObject({ replyId, priorReplyRequestIds: [a.requestId] });
		expect(c).toMatchObject({ replyId, priorReplyRequestIds: [a.requestId, b.requestId] });
		expect(vm.waiting.value).toBeNull();
		expect(vm.lines.value).toHaveLength(2);
		expect(todos.map(t => t.text).sort()).toEqual(['料理', '買い物']);
	});

	it('補足が他の画面で受け付け済みなら古い質問を閉じ、次の依頼や補足欄に引き継がない', async () => {
		const vm = mount();
		await vm.send('タスクを2件作成');
		const input = '料理\n洗濯';
		api.mockRejectedValueOnce(Object.assign(Error('conflict'), { code: 'HATABO_CONFLICT' }));
		await vm.send(input, { patch: { input } });
		expect(vm.waiting.value).toBeNull();
		expect(lastText(vm)).toContain(copy.previousUnknown);
		expect(await vm.send(input, { patch: { input } })).toBe(false);
		expect(calls('hata/hatabo/begin')).toHaveLength(2);
		await vm.send('タスクを2件作成');
		const replyId = current(vm).id;
		await vm.send(input, { patch: { input } });
		expect(calls('hata/hatabo/begin').at(-1)?.replyId).toBe(replyId);
		expect(calls('hata/hatabo/begin').at(-1)?.priorReplyRequestIds).toBeUndefined();
	});
});

describe('相談枠を重複して使わない', () => {
	const first = 'タスク「買い物」を作成';
	const next = 'タスク「掃除」を作成';
	it.each(['新規', '編集', '再度失敗', '別の新規', '本文を変更', '編集文を変更'])('同じ失敗行の再送と別の依頼を区別する %s', async scenario => {
		const vm = mount();
		const editing = scenario.startsWith('編集');
		if (editing) await vm.send(first);
		const source = editing ? current(vm) : undefined;
		const id = todos[0]?.id;
		api.mockRejectedValueOnce(new TypeError('offline'));
		await vm.send(next, { edit: source });
		const failed = current(vm);
		const sent = calls('hata/hatabo/begin').at(-1)!;
		if (scenario === '再度失敗') {
			api.mockRejectedValueOnce(new TypeError('offline'));
			await vm.send(next, { edit: failed });
			expect(calls('hata/hatabo/begin').at(-1)).toEqual(sent);
		}
		const changed = scenario.endsWith('を変更');
		const run = vm.send(changed ? 'タスク「洗濯」を作成' : next, { edit: scenario === '別の新規' ? undefined : current(vm) });
		await vi.waitFor(() => expect(vm.review.value || !vm.active.value).toBeTruthy(), { interval: 5 });
		expect(!!vm.review.value).toBe(editing);
		vm.review.value?.choose('approve');
		expect(await run).toBe(true);
		const retried = calls('hata/hatabo/begin').at(-1)!;
		expect(retried.editId).toBe(source?.id);
		if (scenario === '別の新規' || changed) expect(retried.requestId).not.toBe(sent.requestId);
		else {
			expect(retried.requestId).toBe(sent.requestId);
			expect(vm.lines.value.some(t => t.status === 'failed')).toBe(false);
		}
		expect(todos).toMatchObject([{ ...(editing ? { id } : {}), text: changed ? '洗濯' : '掃除' }]);
	});

	it.each(['編集中', '確定済み', '実行権取得済み', '再開可否不明'])('未実行の編集だけ、元の控えと承認を経て再開する %s', async state => {
		const vm = mount();
		await vm.send(first);
		const source = current(vm);
		const id = todos[0].id;
		api.mockRejectedValueOnce(new TypeError('offline'));
		await vm.send(next, { edit: source });
		const failed = current(vm);
		const resume = state === '編集中';
		const prior = receipts.get(source.id!)!;
		api.mockResolvedValueOnce({ id: '2', usage: {}, replay: true, message: next,
			status: state === '確定済み' ? 'done' : 'pending', resumable: state === '再開可否不明' ? undefined : resume,
			previous: resume ? prior : state === '実行権取得済み' ? [{ ...prior[0], state: 'claimed' }] : [] });
		const run = vm.send(next, { edit: failed });
		await vi.waitFor(() => expect(vm.review.value || !vm.active.value).toBeTruthy(), { interval: 5 });
		expect(!!vm.review.value).toBe(resume);
		vm.review.value?.choose('approve');
		await run;
		expect(todos).toMatchObject([{ id, text: resume ? '掃除' : '買い物' }]);
		expect(calls('hatask/planner/commit')).toHaveLength(resume ? 2 : 1);
		expect(calls('hata/hatabo/finish')).toHaveLength(resume ? 2 : 1);
	});
});
