/* SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, KeepAlive, nextTick, reactive, ref } from 'vue';
import { compileStyleAsync, parse } from '@vue/compiler-sfc';
import HatagoesHomeWorkspace from './HatagoesHomeWorkspace.vue';
import type { HatagoesHomeData } from '@/utility/hatagoes-home.js';
import { createHatagoesFocusTimer, hatagoesFocusTimerKey, startHatagoesFocusTimer } from '@/utility/hatagoes-focus-timer.js';

const cache = vi.hoisted(() => ({ values: new Map<string, string>(), readBlocked: false, writeBlocked: false, reads: vi.fn(), writes: vi.fn() }));
vi.mock('@/store.js', () => { throw new Error('The ToDo workspace must not access the shared memo store'); });
vi.mock('@/utility/hatasaba-device-prefs.js', () => ({
	readHatagoesDeviceCache(key: string) {
		cache.reads(key);
		if (cache.readBlocked) throw new Error('Storage unavailable');
		return cache.values.get(key) ?? null;
	},
	writeHatagoesDeviceCache(key: string, value: unknown) {
		cache.writes(key, value);
		if (!cache.writeBlocked) cache.values.set(key, JSON.stringify(value));
	},
}));

const cleanups: Array<() => void> = [];
let hidden = false;
type WorkspaceProps = { accountId: string | undefined; active: boolean; visible: boolean; compact: boolean; todoData: HatagoesHomeData; todoStatus: 'loading' | 'ready' | 'error'; busyTodoIds: string[]; todoPath: string };

function element<T extends HTMLElement = HTMLElement>(parent: ParentNode, selector: string): T {
	const found = parent.querySelector<T>(selector);
	if (!found) throw new Error(`Missing workspace element: ${selector}`);
	return found;
}

async function settle() { await Promise.resolve(); await nextTick(); await Promise.resolve(); await nextTick(); }

function mount(initial: Partial<WorkspaceProps> = {}, keepAlive = false) {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const props = reactive<WorkspaceProps>({ accountId: 'user-a', active: true, visible: true, compact: false, todoData: { rows: [] }, todoStatus: 'ready', busyTodoIds: [], todoPath: '/hatask?tab=todo', ...initial });
	const shown = ref(true);
	const toggled: string[] = [], navigated: string[] = [], retried = vi.fn();
	const workspace = () => h(HatagoesHomeWorkspace, { ...props, onToggleTodo: (id: string) => toggled.push(id), onNavigate: (path: string) => navigated.push(path), onRetryTodo: retried });
	const app = createApp({ render: () => keepAlive ? h(KeepAlive, null, { default: () => shown.value ? workspace() : null }) : workspace() });
	app.mount(target);
	let mounted = true;
	const unmount = () => { if (mounted) { app.unmount(); target.remove(); mounted = false; } };
	cleanups.push(unmount);
	return { target, props, shown, unmount, toggled, navigated, retried, time: () => element(target, '[role="timer"]').textContent, todos: () => element(target, '[data-workspace-todos]'), timer: () => element(target, 'section[aria-label="集中タイマー"]') };
}

function button(parent: ParentNode, label: string): HTMLButtonElement {
	const found = [...parent.querySelectorAll<HTMLButtonElement>('button')].find(candidate => candidate.textContent.trim() === label || candidate.getAttribute('aria-label') === label);
	if (!found) throw new Error(`Missing workspace action: ${label}`);
	return found;
}

function enter(input: HTMLInputElement, value: string): void {
	input.value = value;
	input.dispatchEvent(new Event('input', { bubbles: true }));
}

function durationInputs(target: HTMLElement): [HTMLInputElement, HTMLInputElement] {
	return [element(target, 'input[type="number"]:first-of-type'), element(target, 'label:last-child input')];
}

async function editDurations(view: ReturnType<typeof mount>, focus: string, rest: string): Promise<void> {
	button(view.timer(), 'タイマーの時間を設定').click(); await settle();
	const [focusField, breakField] = durationInputs(view.timer());
	enter(focusField, focus); enter(breakField, rest); await settle();
}

beforeEach(() => {
	vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-10T00:00:00Z'));
	hidden = false;
	vi.spyOn(window.document, 'hidden', 'get').mockImplementation(() => hidden);
	cache.values.clear(); cache.readBlocked = false; cache.writeBlocked = false; cache.reads.mockClear(); cache.writes.mockClear();
});
afterEach(() => {
	for (const cleanup of cleanups.splice(0)) cleanup();
	vi.restoreAllMocks(); vi.useRealTimers();
});

describe('HataGoes home workspace ToDo', () => {
	test('shows two tasks with their total and delegates completion and detail navigation', async () => {
		const rows = [1, 2, 3].map(index => ({ id: `todo-${index}`, title: `長いタスク名${index}`, detail: '今日まで', path: `/hatask?tab=todo&hgId=${index}`, priority: 'high' as const }));
		const view = mount({ todoData: { rows, total: 8 } }); await settle();
		expect(view.todos().querySelectorAll('li')).toHaveLength(2);
		expect(view.todos().textContent).toContain('残り 8件');
		expect(view.todos().textContent).not.toContain('長いタスク名3');
		button(view.todos(), '長いタスク名1を完了にする').click();
		expect(view.toggled).toEqual(['todo-1']);
		element<HTMLButtonElement>(view.todos(), 'button[title="長いタスク名2"]').click();
		button(view.todos(), 'ToDoを開く').click();
		expect(view.navigated).toEqual(['/hatask?tab=todo&hgId=2', '/hatask?tab=todo']);
		view.props.busyTodoIds = ['todo-1']; await settle();
		expect(button(view.todos(), '長いタスク名1を完了にする').disabled).toBe(true);
		button(view.todos(), '長いタスク名1を完了にする').click();
		expect(view.toggled).toEqual(['todo-1']);
		view.props.todoData = { rows: rows.slice(1), total: 7 }; await settle();
		expect(view.todos().textContent).not.toContain('長いタスク名1');
		expect(view.todos().textContent).toContain('残り 7件');
	});

	test('keeps stale task actions unavailable during loading or failure and exposes retry', async () => {
		const view = mount({ todoStatus: 'loading', todoData: { rows: [{ id: 'old', title: '古い表示', path: '/old' }] } }); await settle();
		expect(view.todos().getAttribute('aria-busy')).toBe('true');
		expect(view.todos().textContent).toContain('読み込み中');
		expect(view.todos().querySelector('li')).toBeNull();
		view.props.todoStatus = 'error'; await settle();
		button(view.todos(), '再試行').click();
		expect(view.retried).toHaveBeenCalledTimes(1);
		expect(view.todos().querySelector('li')).toBeNull();
		view.props.todoStatus = 'ready'; view.props.todoData = { rows: [] }; await settle();
		expect(view.todos().textContent).toContain('未完了のToDoはありません。');
		view.props.todoData = { rows: [], unavailable: true }; await settle();
		expect(view.todos().textContent).toContain('ToDoを利用できません。');
		expect(view.todos().textContent).not.toContain('残り');
	});

	test('does not access or overwrite former memo drafts on mount, timer actions or unmount', async () => {
		const key = 'hatagoes:state:user-a:memo-draft', draft = JSON.stringify({ base: '共有のメモ', text: '未保存の下書き', pending: true });
		cache.values.set(key, draft);
		const view = mount(); await settle();
		expect(view.target.querySelector('textarea')).toBeNull();
		expect(view.target.textContent).not.toMatch(/付箋メモ|保存中|保存待ち|保存済み/);
		button(view.timer(), '開始').click(); await settle();
		view.props.active = false; await settle(); view.unmount();
		expect(cache.values.get(key)).toBe(draft);
		expect(cache.reads.mock.calls.every(([readKey]) => readKey !== key)).toBe(true);
		expect(cache.writes.mock.calls.every(([writeKey]) => writeKey !== key)).toBe(true);
	});
});

describe('HataGoes home workspace focus timer', () => {
	test('starts, pauses, resumes, resets and switches to a five-minute break without tick writes', async () => {
		const view = mount(); await settle();
		expect(view.time()).toBe('25:00');
		button(view.timer(), '開始').click(); await settle();
		const writes = cache.writes.mock.calls.length;
		await vi.advanceTimersByTimeAsync(1000); expect(view.time()).toBe('24:59');
		expect(cache.writes).toHaveBeenCalledTimes(writes);
		button(view.timer(), '一時停止').click(); await settle();
		await vi.advanceTimersByTimeAsync(5000); expect(view.time()).toBe('24:59');
		button(view.timer(), '再開').click(); await settle();
		await vi.advanceTimersByTimeAsync(1000); expect(view.time()).toBe('24:58');
		button(view.timer(), 'タイマーをリセット').click(); await settle(); expect(view.time()).toBe('25:00');
		button(view.timer(), '休憩').click(); await settle(); expect(view.time()).toBe('05:00');
		button(view.timer(), '開始').click(); await settle();
		await vi.advanceTimersByTimeAsync(300000);
		expect(view.time()).toBe('00:00');
		expect(element(view.timer(), '[role="status"]').textContent).toBe('休憩が終わりました');
		expect(element(view.timer(), '[role="timer"]').getAttribute('aria-live')).toBe('off');
		expect(vi.getTimerCount()).toBe(0);
	});

	test('stops render intervals while hidden or inactive and recalculates elapsed wall-clock time on return', async () => {
		const view = mount(); await settle();
		button(view.timer(), '開始').click(); await settle(); expect(vi.getTimerCount()).toBe(1);
		view.props.visible = false; await settle(); expect(vi.getTimerCount()).toBe(0);
		vi.setSystemTime(Date.now() + 700000);
		view.props.visible = true; await settle(); expect(view.time()).toBe('13:20');
		view.props.active = false; await settle(); expect(vi.getTimerCount()).toBe(0);
		view.props.active = true; await settle(); expect(vi.getTimerCount()).toBe(1);
		hidden = true; window.document.dispatchEvent(new Event('visibilitychange')); await settle(); expect(vi.getTimerCount()).toBe(0);
		vi.setSystemTime(Date.now() + 800000);
		hidden = false; window.document.dispatchEvent(new Event('visibilitychange')); await settle();
		expect(view.time()).toBe('00:00');
		expect(element(view.timer(), '[role="status"]').textContent).toBe('集中が終わりました');
		expect(vi.getTimerCount()).toBe(0);
	});

	test('restores a running deadline after remount and synchronizes only matching account storage events', async () => {
		const first = mount(); await settle(); button(first.timer(), '開始').click(); await settle(); first.unmount();
		vi.setSystemTime(Date.now() + 60000);
		const view = mount(); await settle(); expect(view.time()).toBe('24:00');
		const key = hatagoesFocusTimerKey('user-a');
		if (!key) throw new Error('Missing timer storage key');
		cache.values.set(key, JSON.stringify(createHatagoesFocusTimer('break')));
		window.dispatchEvent(new StorageEvent('storage', { key: 'hatagoes:state:user-b:focus-timer' })); await settle(); expect(view.time()).toBe('24:00');
		window.dispatchEvent(new StorageEvent('storage', { key })); await settle(); expect(view.time()).toBe('05:00');
		expect(vi.getTimerCount()).toBe(0);
	});

	test('keeps running in memory when storage is denied and releases intervals while cached by KeepAlive', async () => {
		cache.writeBlocked = true;
		const view = mount({}, true); await settle();
		button(view.timer(), '開始').click(); await settle();
		await vi.advanceTimersByTimeAsync(1000); expect(view.time()).toBe('24:59');
		view.shown.value = false; await settle(); expect(vi.getTimerCount()).toBe(0);
		vi.setSystemTime(Date.now() + 30000);
		view.shown.value = true; await settle(); expect(view.time()).toBe('24:29');
		view.unmount(); expect(vi.getTimerCount()).toBe(0);
	});

	test('shows a completed deadline immediately on initial mount without starting a new phase', async () => {
		const key = hatagoesFocusTimerKey('user-a');
		if (!key) throw new Error('Missing timer storage key');
		cache.values.set(key, JSON.stringify(startHatagoesFocusTimer(createHatagoesFocusTimer(), Date.now() - 1600000)));
		const view = mount(); await settle();
		expect(view.time()).toBe('00:00');
		expect(element(view.timer(), '[role="status"]').textContent).toBe('集中が終わりました');
		expect(cache.writes).not.toHaveBeenCalled();
	});
});

describe('custom timer durations', () => {
	test('edits both durations, restores keyboard focus and persists them across remount', async () => {
		const view = mount(); await settle();
		await editDurations(view, '50', '10');
		const [focusField, breakField] = durationInputs(view.timer());
		expect(focusField.min).toBe('1'); expect(focusField.max).toBe('1440'); expect(focusField.step).toBe('1');
		expect(breakField.min).toBe('1'); expect(window.document.activeElement).toBe(focusField);
		button(view.timer(), '適用').click(); await settle();
		expect(view.time()).toBe('50:00');
		expect(window.document.activeElement).toBe(button(view.timer(), 'タイマーの時間を設定'));
		button(view.timer(), '休憩').click(); await settle(); expect(view.time()).toBe('10:00');
		view.unmount();
		const restored = mount(); await settle(); expect(restored.time()).toBe('10:00');
		button(restored.timer(), '集中').click(); await settle(); expect(restored.time()).toBe('50:00');
	});

	test.each(['', '0', '1441', '1.5'])('rejects an invalid duration %s without saving or changing the timer', async invalid => {
		const view = mount(); await settle();
		await editDurations(view, invalid, '10');
		expect(button(view.timer(), '適用').disabled).toBe(true);
		element(view.timer(), 'form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await settle();
		expect(cache.writes).not.toHaveBeenCalled();
		button(view.timer(), 'キャンセル').click(); await settle(); expect(view.time()).toBe('25:00');
	});

	test('validates break duration separately and preserves inputs when a hidden workspace returns', async () => {
		const view = mount(); await settle();
		await editDurations(view, '50', '0');
		expect(button(view.timer(), '適用').disabled).toBe(true);
		view.props.visible = false; await settle(); view.props.visible = true; await settle();
		const [focusField, breakField] = durationInputs(view.timer());
		expect(focusField.value).toBe('50'); expect(breakField.value).toBe('0');
		enter(breakField, '10'); await settle(); expect(button(view.timer(), '適用').disabled).toBe(false);
		button(view.timer(), 'キャンセル').click(); await settle();
		expect(cache.writes).not.toHaveBeenCalled(); expect(view.time()).toBe('25:00');
	});

	test.each(['running', 'paused'] as const)('keeps the current %s session while applying new lengths for the next session', async status => {
		const view = mount(); await settle(); button(view.timer(), '開始').click(); await settle();
		await vi.advanceTimersByTimeAsync(60000);
		if (status === 'paused') { button(view.timer(), '一時停止').click(); await settle(); }
		await editDurations(view, '50', '10');
		expect(view.timer().textContent).toContain('次回から');
		await vi.advanceTimersByTimeAsync(1000);
		button(view.timer(), '適用').click(); await settle();
		expect(view.time()).toBe(status === 'paused' ? '24:00' : '23:59');
		if (status === 'paused') expect(button(view.timer(), '再開')).toBeDefined();
		else expect(button(view.timer(), '一時停止')).toBeDefined();
		button(view.timer(), 'タイマーをリセット').click(); await settle(); expect(view.time()).toBe('50:00');
		button(view.timer(), '休憩').click(); await settle(); expect(view.time()).toBe('10:00');
	});

	test('clears an open duration draft when switching accounts', async () => {
		const view = mount(); await settle(); await editDurations(view, '50', '10');
		view.props.accountId = 'user-b'; await settle();
		expect(view.timer().querySelector('form')).toBeNull(); expect(view.time()).toBe('25:00');
		expect(cache.writes).not.toHaveBeenCalled();
	});
});

test('keeps both task rows and timer settings inside the fixed workspace with 44px controls', async () => {
	const filename = resolve(process.cwd(), 'src/components/hatagoes/HatagoesHomeWorkspace.vue');
	const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
	const style = await compileStyleAsync({ filename, source: descriptor.styles[0].content, id: 'home-workspace', preprocessLang: 'scss', modules: true });
	if (style.errors.length || !style.rawResult || !style.modules) throw new Error(`Workspace styles failed: ${style.errors.join(', ')}`);
	const declarations = new Map<string, Record<string, string>>();
	style.rawResult.root.walkRules(rule => {
		if (rule.parent?.type === 'atrule') return;
		for (const part of rule.selector.split(',')) {
			const selector = part.trim().replace(/=(["'])([\w-]+)\1\]/gu, '=$2]');
			const values = declarations.get(selector) ?? {};
			rule.walkDecls(declaration => { values[declaration.prop] = declaration.value; });
			declarations.set(selector, values);
		}
	});
	const classes = style.modules;
	expect(declarations.get(`.${classes.workspace}`)?.['block-size']).toBe('204px');
	expect(declarations.get(`.${classes.workspace}`)?.['grid-template-columns']).toBe('minmax(0, 2fr) minmax(260px, 1fr)');
	expect(declarations.get(`.${classes.workspace}[data-compact=true]`)?.['block-size']).toBe('192px');
	expect(declarations.get(`.${classes.workspace} button`)?.['min-block-size']).toBe('44px');
	expect(declarations.get(`.${classes.durationFields} input`)?.['block-size']).toBe('44px');
	expect(declarations.get(`.${classes.timerForm}`)?.display).toBe('contents');
	expect(declarations.get(`.${classes.timer}`)?.['grid-template-rows']).toBe('44px minmax(65px, 1fr) 44px');
	expect(declarations.get(`.${classes.timerActions} .${classes.primary}:hover:not(:disabled)`)?.background).toContain('88%');
	expect(declarations.get(`.${classes.workspace}`)?.overflow).toBeUndefined();
	expect(44 + 44 * 2 + 6 + 6 + 20 + 2).toBeLessThanOrEqual(192);
	expect(44 + 65 + 44 + 12 + 20 + 2).toBeLessThanOrEqual(192);
});
