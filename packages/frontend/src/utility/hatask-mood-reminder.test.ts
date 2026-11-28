/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { parse } from '@vue/compiler-sfc';
import * as ts from 'typescript';
import { ref } from 'vue';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createHataskMoodReminderPatch, formatHataskTimeZone, getHataskMoodReminderTimeZone, getUnsavedHataskReminderTimeZone, isHataskMoodReminderTimeZone } from '@/utility/hatask-mood-reminder.js';

function deviceTimeZone(timeZone: string): void {
	const options = Intl.DateTimeFormat().resolvedOptions();
	vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ ...options, timeZone });
}

afterEach(() => vi.restoreAllMocks());

describe('Hatask mood reminder preferences', () => {
	test('初めて設定画面で有効にした場合は時刻と端末の地域をまとめて保存できる', () => {
		deviceTimeZone('America/New_York');
		const current = Object.freeze({ theme: 'koke', moodRemind: false });
		const change = Object.freeze({ moodRemind: true });
		expect({ ...current, ...createHataskMoodReminderPatch(current, change) }).toEqual({
			theme: 'koke', moodRemind: true,
			moodRemindTimes: ['昼 12:00', '寝る前 23:00'], moodRemindTimeZone: 'America/New_York',
		});
		expect(current.moodRemind).toBe(false);
	});

	test('既存の時刻選択と明示的な未選択を初期値で置き換えない', () => {
		deviceTimeZone('Asia/Tokyo');
		for (const moodRemindTimes of [[], ['朝 8:00']]) {
			const current = Object.freeze({ moodRemindTimes: Object.freeze(moodRemindTimes) });
			const next = { ...current, ...createHataskMoodReminderPatch(current, { moodRemind: true }) };
			expect(next.moodRemindTimes).toEqual(moodRemindTimes);
		}
	});

	test('保存済みの地域は別の端末(UTCを返すプライバシー保護ブラウザなど)で時刻を変えても変えず、渡された配列を変更しない', () => {
		for (const device of ['Europe/London', 'UTC']) {
			deviceTimeZone(device);
			const current = Object.freeze({ moodRemindTimeZone: 'Asia/Tokyo', moodRemindTimes: ['朝 8:00'] });
			const times = Object.freeze(['夜 20:00']);
			const next = createHataskMoodReminderPatch(current, { moodRemindTimes: times });
			expect(next).toEqual({ moodRemindTimes: ['夜 20:00'] });
			expect(next.moodRemindTimes).not.toBe(times);
			expect(current.moodRemindTimes).toEqual(['朝 8:00']);
			expect(createHataskMoodReminderPatch(current, { moodRemind: false })).toEqual({ moodRemind: false });
			vi.restoreAllMocks();
		}
	});

	test('地域は明示的に選んだ場合だけ変更し、不正な地域は保存しない', () => {
		deviceTimeZone('Asia/Tokyo');
		const current = Object.freeze({ moodRemindTimeZone: 'Asia/Tokyo', moodRemindTimes: ['朝 8:00'] });
		expect(createHataskMoodReminderPatch(current, { moodRemindTimeZone: 'America/New_York' })).toEqual({ moodRemindTimeZone: 'America/New_York' });
		expect(createHataskMoodReminderPatch(current, { moodRemindTimeZone: '+09:00' })).toEqual({});
	});

	test('表示用の地域は保存値、未保存ならサーバーの既定地域を返す', () => {
		expect(getHataskMoodReminderTimeZone({ moodRemindTimeZone: 'Europe/London' })).toBe('Europe/London');
		for (const moodRemindTimeZone of [undefined, '', 'Invalid/Zone']) expect(getHataskMoodReminderTimeZone({ moodRemindTimeZone })).toBe('Asia/Tokyo');
		expect(formatHataskTimeZone('Asia/Tokyo', 'en-US')).toBe('Asia/Tokyo (GMT+9)');
	});

	test('テーマなど他の設定変更では既存の地域も未設定の地域も変えない', () => {
		deviceTimeZone('America/New_York');
		for (const current of [{ moodRemindTimeZone: 'Asia/Tokyo' }, {}]) {
			expect(createHataskMoodReminderPatch(current, { theme: 'suri' })).toEqual({ theme: 'suri' });
		}
	});

	test('端末の地域が欠落・不正・取得失敗の場合は既存サーバーの既定地域に揃える', () => {
		for (const timeZone of ['', 'Invalid/Zone', '+09:00']) {
			deviceTimeZone(timeZone);
			expect(createHataskMoodReminderPatch({}, { moodRemind: true }).moodRemindTimeZone).toBe('Asia/Tokyo');
			vi.restoreAllMocks();
		}
		vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(() => { throw new Error('Unavailable zone'); });
		expect(createHataskMoodReminderPatch({}, { moodRemind: false }).moodRemindTimeZone).toBe('Asia/Tokyo');
	});

	test('設定の持ち運びでは実在する地域名を許可し、不正な地域や非文字列を拒否する', () => {
		for (const value of ['Asia/Tokyo', 'America/New_York', 'Europe/London', 'UTC']) expect(isHataskMoodReminderTimeZone(value)).toBe(true);
		for (const value of ['', 'Invalid/Zone', '+09:00', '-05:00', '+0900', '+9:99', null, {}, 9]) expect(isHataskMoodReminderTimeZone(value)).toBe(false);
	});
});

function pageScript(filename: string): ts.SourceFile {
	const descriptor = parse(readFileSync(resolve(process.cwd(), filename), 'utf8'), { filename }).descriptor;
	if (!descriptor.scriptSetup) throw new Error(`Missing script setup: ${filename}`);
	return ts.createSourceFile(filename + '.ts', descriptor.scriptSetup.content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

const journalPage = pageScript('src/pages/hatask.vue');
const settingsPage = pageScript('src/pages/HataskSettings.vue');

function saveFixture(saved: Record<string, unknown> = { moodRemind: false, theme: 'koke' }) {
	const page = settingsPage;
	const name = 'saveSettings';
	const declaration = page.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name);
	if (!declaration) throw new Error(`Missing save handler: ${name}`);
	const settings = ref({ ...saved });
	const saving = ref(false);
	const loaded = ref(true);
	const loadedKeys = new Set(['settings']);
	const write = vi.fn(async (_value: unknown): Promise<void> => undefined);
	const emit = vi.fn();
	const error = ref('');
	const alert = vi.fn();
	const compiled = ts.transpileModule(`${declaration.getText(page)}\n${name};`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } });
	const save = runInNewContext(compiled.outputText, {
		settings, settingsSaving: saving, journalReminderSaving: saving, settingsLoaded: loaded, loadedKeys,
		createHataskMoodReminderPatch, settingsError: error, emit, SCOPE: ['client', 'hatask'],
		copy: { saveFailure: 'save failed' }, i18n: { ts: { _hata: { _hatask: { _journal: { saveFailure: 'save failed' } } } } }, os: { alert },
		registrySet: (key: string, value: unknown) => { expect(key).toBe('settings'); return write(value); },
		misskeyApi: (endpoint: string, params: { key: string; value: unknown; scope: string[] }) => {
			expect(endpoint).toBe('i/registry/set');
			expect(params.key).toBe('settings');
			expect(params.scope).toEqual(['client', 'hatask']);
			return write(params.value);
		},
	}) as (patch: Record<string, unknown>) => Promise<void>;
	return { save, settings, saving, loaded, loadedKeys, write, emit, error, alert };
}

describe('予定とToDoの通知の設定', () => {
	test('ToDoの通知を変えると地域だけを記録し、きもちの時刻は増やさない', () => {
		deviceTimeZone('America/New_York');
		expect(createHataskMoodReminderPatch({}, { todoRemind: true })).toEqual({ todoRemind: true, moodRemindTimeZone: 'America/New_York' });
		expect(createHataskMoodReminderPatch({ moodRemindTimeZone: 'Asia/Tokyo' }, { todoRemind: false })).toEqual({ todoRemind: false });
		// 陽性対照: きもちの設定では時刻も補う
		expect(createHataskMoodReminderPatch({}, { moodRemind: true })).toHaveProperty('moodRemindTimes');
	});

	test('通知のある予定を持ち、地域が未保存のときだけ端末の地域を記録する', () => {
		const event = { notify: true, notifyTimings: ['15分前'], visibility: 'private', archivedAt: null };
		deviceTimeZone('America/New_York');
		expect(getUnsavedHataskReminderTimeZone({}, [event])).toBe('America/New_York');
		expect(getUnsavedHataskReminderTimeZone({ moodRemindTimeZone: 'Invalid/Zone' }, [event])).toBe('America/New_York');
		expect(getUnsavedHataskReminderTimeZone({ moodRemindTimeZone: 'Asia/Tokyo' }, [event])).toBeNull();
		// 共有予定は、自分への通知がなくても参加者への通知の基準になる
		for (const visibility of ['public', 'specified']) expect(getUnsavedHataskReminderTimeZone({}, [{ ...event, notify: false, visibility }])).toBe('America/New_York');
		for (const events of [[], [{ ...event, visibility: 'public', archivedAt: '2026-11-01T00:00:00Z' }], [{ ...event, notify: false }], [{ ...event, notifyTimings: [] }], [{ ...event, archivedAt: '2026-11-01T00:00:00Z' }]]) {
			expect(getUnsavedHataskReminderTimeZone({}, events)).toBeNull();
		}
	});

	test('地域を隠すブラウザの UTC は自動で記録しない', () => {
		for (const zone of ['UTC', 'GMT', 'Etc/UTC', 'Etc/GMT+5']) {
			vi.restoreAllMocks();
			deviceTimeZone(zone);
			expect(getUnsavedHataskReminderTimeZone({}, [{ notify: true, notifyTimings: ['15分前'], visibility: 'public', archivedAt: null }])).toBeNull();
		}
	});
});

describe('settings reminder save integration', () => {
	test('サーバーで保存が完了するまで変更を確定せず、保存後に時刻と地域を反映する', async () => {
		deviceTimeZone('America/New_York');
		const state = saveFixture();
		let finish!: () => void;
		state.write.mockImplementation(() => new Promise<void>(resolveValue => { finish = resolveValue; }));
		const saving = state.save({ moodRemind: true });
		expect(state.settings.value).toEqual({ moodRemind: false, theme: 'koke' });
		expect(state.saving.value).toBe(true);
		expect(state.emit).not.toHaveBeenCalled();
		await state.save({ moodRemind: false });
		expect(state.write).toHaveBeenCalledTimes(1);
		finish();
		await saving;
		expect(state.settings.value).toEqual({ moodRemind: true, theme: 'koke', moodRemindTimes: ['昼 12:00', '寝る前 23:00'], moodRemindTimeZone: 'America/New_York' });
		expect(state.saving.value).toBe(false);
		expect(state.emit).toHaveBeenCalledWith('changed', state.settings.value);
	});

	test('保存失敗時は有効状態・時刻・地域と他の設定を保持する', async () => {
		deviceTimeZone('Europe/London');
		const before = { moodRemind: true, moodRemindTimes: ['夜 20:00'], moodRemindTimeZone: 'Asia/Tokyo', theme: 'suri' };
		const state = saveFixture(before);
		state.write.mockRejectedValue(new Error('Network failure'));
		await state.save({ moodRemind: false });
		expect(state.settings.value).toEqual(before);
		expect(state.saving.value).toBe(false);
		expect(state.emit).not.toHaveBeenCalled();
		expect(state.error.value).toBe('save failed');
	});

	test('設定を取得できていない場合は保存しない', async () => {
		const state = saveFixture();
		state.loaded.value = false;
		state.loadedKeys.clear();
		await state.save({ moodRemind: true });
		expect(state.write).not.toHaveBeenCalled();
		expect(state.settings.value).toEqual({ moodRemind: false, theme: 'koke' });
	});
});

function clientNotificationDestinations(page: ts.SourceFile): string[] {
	const destinations: string[] = [];
	const visit = (node: ts.Node): void => {
		if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'sendNotification') {
			const link = node.arguments[3];
			destinations.push(link && ts.isStringLiteral(link) ? link.text : 'unknown');
		}
		ts.forEachChild(node, visit);
	};
	visit(page);
	return destinations;
}

test('きもち画面は独自のリマインド保存を持たず、Hatask設定のきもち記録を開く', () => {
	const names = journalPage.statements.filter(ts.isFunctionDeclaration).map(node => node.name?.text);
	expect(names).not.toContain('saveJournalReminder');
	const template = readFileSync(resolve(process.cwd(), 'src/pages/hatask.vue'), 'utf8');
	expect(template).toContain(`@reminders="openHataskSettings('moodReminder')"`);
	expect(template).not.toContain('#reminders');
});

test('クライアントからは通知を作らず、サーバーの予定・ToDo・気持ち通知と二重に送らない', () => {
	expect(clientNotificationDestinations(journalPage)).toEqual([]);
	expect(journalPage.text).not.toContain('notifications/create');
	const broken = ts.createSourceFile('old-client.ts', journalPage.text + '\nsendNotification("title", "body", undefined, "/hatask?notice=mood");', ts.ScriptTarget.Latest, true);
	expect(clientNotificationDestinations(broken)).toContain('/hatask?notice=mood');
});
