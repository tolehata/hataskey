/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { dateRange } from './ja/bot-filters.js';
import { plannerChangeTimes, plannerTarget } from './ja/record-requests.js';
import { eventDraft, readInstruction, reminderOffset } from './ja/intents.js';
import type { Intent } from './types.js';

const task = /(?:タスク|todo|やること)/i;
const group = /(?:フォルダー?|タスクリスト|todoリスト)/i;
const part = /(?:サブタスク|子タスク|チェック項目|チェックリスト)/i;
const forbid = /やめ|やらない|しない|しなくて|したくない|不要|いらない|しません|消さない|作らない|取り消さない|変えない|除かない|[?？]|どうや|できますか|出来ますか|するには|やり方|方法/;
const view = /見せ|見たい|表示|一覧|探して|教え|いくつ|何個|残り|調べ/;
const remove = /消して|削除|消去|アーカイブ|取り除いて/;
const add = /(?:作成|登録|追加|作って|作りたい|お願い|つくって|入れて)/;
const edit = /(?:名前を|改名|変更|修正|変えて|直して|色を|にして|移動|一つ上|一つ下|ひとつ上|ひとつ下)/;

function operation(s: string): string {
	if (forbid.test(s) || view.test(s)) return 'list';
	if (/戻して|復元|復活/.test(s) && /削除|アーカイブ|復元|復活/.test(s)) return 'restore';
	if (remove.test(s)) return 'delete';
	if (/未完了|未達成|やり直す|チェックを外|完了を撤回/.test(s)) return 'reopen';
	if (/完了|達成|チェックして|済みに/.test(s)) return 'complete';
	if (edit.test(s)) return 'edit';
	if (add.test(s)) return 'create';
	return 'list';
}

function subtask(s: string, words: string[]): Intent {
	const verb = operation(s);
	if (/全部|すべて|全て|全件|一括/.test(s) && verb !== 'list') return { kind: 'unsupported' };
	const reversed = /^(?:サブタスク|子タスク|チェック項目|チェックリスト)/.test(s) && words.length > 1 && (verb === 'create' || task.test(s.replace(part, '')));
	const hasParent = words.length > 1 && (words.length > 2 || verb !== 'edit' || /(?:タスク|todo|やること)/i.test(s.replace(part, '')));
	const parentTitle = reversed ? words[1] : hasParent || words.length === 1 && /(?:の|に|へ)(?:サブタスク|子タスク|チェック項目|チェックリスト)/.test(s) ? words[0] : undefined;
	const name = reversed || !parentTitle ? words[0] : words[1];
	const title = verb === 'create' ? name : verb === 'edit' ? words[hasParent ? 2 : 1] : undefined;
	return { kind: 'subtask', verb, list: verb === 'list', parentTitle, match: verb === 'create' ? undefined : name, title };
}

function taskNames(input: ReturnType<typeof readInstruction>) {
	const { text, spans, words } = input;
	// 「仕事」のタスクと「仕事」フォルダーのように名前が同じでも、引用の位置で区別する。
	const folders = spans.flatMap(({ start, end, value }, index) => {
		const prefix = /(?:フォルダー?|(?:タスク|todo)リスト)\s*$/i.test(text.slice(0, start));
		const suffix = text.slice(end).trimStart();
		const after = suffix.match(/^(?:フォルダー?|(?:タスク|todo)リスト)(?=に|へ|の|から|内)/i);
		if (!prefix && !after) return [];
		const particle = suffix.slice(after?.[0].length ?? 0).trimStart();
		return [{ index, name: value, to: /^(?:に|へ)/.test(particle) }];
	});
	const names = words.filter((_, index) => !folders.some(f => f.index === index));
	return { folders, names };
}

function folder(input: ReturnType<typeof readInstruction>, s: string, d: Intent, now: Date): Intent | undefined {
	const { text, words } = input;
	const alone = /タスク(?:の)?フォルダー?|todo(?:の)?フォルダー?|タスクリスト|todoリスト|hatask(?:の)?フォルダー?/i.test(s) && !/(?:に|の|へ)(?:タスク|todo)(?:を|が|の|$)/i.test(s);
	const verb = operation(s);
	if (alone) {
		if (verb !== 'list' && /全部|すべて|全て|全件|一括/.test(s)) return { kind: 'unsupported' };
		const color = text.match(/#[\da-f]{6}(?![\da-f])/i)?.[0];
		const step = /上(?:へ|に|げ)|一つ上|ひとつ上/.test(s) ? -1 : /下(?:へ|に|げ)|一つ下|ひとつ下/.test(s) ? 1 : undefined;
		return { kind: 'folder', verb, list: verb === 'list', match: verb === 'create' ? undefined : words[0],
			title: verb === 'create' ? words[0] : color || step ? undefined : words[1], color, step, field: /色/.test(s) ? 'color' : undefined };
	}
	if (!task.test(s)) return;
	const { folders, names } = taskNames(input);
	const denied = { kind: 'unsupported' };
	if (!folders.length || folders.some(f => !f.name) || /以外|どちら|どっち|または|あるいは|いずれか|すべて|全部|全件/.test(s) && verb !== 'list') return denied;
	const move = /移動|移して|振り分け|移す|に入れて/.test(s) && !forbid.test(s) && !view.test(s);
	const action = move ? 'edit' : verb === 'list' || d.list ? 'list' : d.verb ?? verb;
	const destination = action === 'create' ? folders[0] : move ? folders.find(f => f.to) : undefined;
	const source = folders.find(f => f !== destination);
	if (folders.length !== Number(!!destination) + Number(!!source) || (move && (!destination || source?.to)) ||
		(action === 'create' && source) || names.length > (action === 'edit' && !move ? 2 : 1)) return denied;
	const item = { ...(d.kind === 'task' ? d : {}), kind: 'task', verb: action, list: action === 'list',
		filterFolder: source?.name, folder: destination?.name, match: action === 'create' ? undefined : names[0],
		title: action === 'create' ? names[0] : action === 'edit' && !move ? names[1] : undefined };
	// フォルダー名とタスク名を含む複数の引用は、ここで初めて操作が確定する場合がある。
	return d.kind === 'task' && d.verb === action ? item : plannerChangeTimes(item, s, now);
}

export function agendaIntent(raw: string, d: Intent, now: Date): Intent | undefined {
	if (d.recent || !['task', 'event', 'unknown', 'unsupported', 'notifications', 'chooseRecord', 'posts', 'chooseSearch'].includes(d.kind)) return;
	const { plain, words, balanced } = readInstruction(raw);
	const s = plain.replace(/[\s。！!]/gu, '');
	if (!balanced || /ノート|投稿|イシュー|タイムライン|メッセージ|ハッシュタグ|検索範囲|ユーザー|チャットボット/.test(s)) return;
	if (/テンプレート|テンプレ/.test(s) && /タスク|todo|やること|予定|イベント|hatask(?!ey)|カレンダー|メンバー/i.test(s)) {
		if (forbid.test(s) || /全部|すべて|全て|一括|または|以外|消さず|ないで/.test(s)) return { kind: 'unsupported' };
		const type = task.test(s) ? 'todo' : /メンバー/.test(s) ? 'members' : /予定|カレンダー|イベント/.test(s) ? 'event' : undefined;
		const restore = /戻して|復元|削除を取り消/.test(s);
		const use = /テンプレ(?:ート)?(?:を使|で|から|を適用|をもとに|を元に)/.test(s) && !view.test(s);
		const verb = restore ? 'restore' : remove.test(s) ? 'delete' : use ? 'use' : /複製|コピー/.test(s) ? 'duplicate'
			: /名前|リネーム|名称/.test(s) && edit.test(s) ? 'edit' : /保存|登録|作成|追加|作って|にして|テンプレ化/.test(s) ? 'create' : 'list';
		const timing = eventDraft(s, '', now);
		return { kind: 'template', type, verb, list: verb === 'list', match: words[0], title: words[1], date: timing.date, time: timing.time };
	}
	if (!/予定|イベント|カレンダー/.test(s) || /共有|公開|メンバー|出欠|招待/.test(s)) return;
	if (!/通知|知らせ|リマイン|色を|色の変更|絵文字|アイコン/.test(s)) return;
	if (/通知一覧|来てる通知|未読|通知が届|通知設定を(?:探し|開)|全部|すべて|一括|以外|ないで/.test(s)) return { kind: 'unsupported' };
	const create = /予定(?:を)?(?:追加|登録|作|入れ|作成)|追加して|新規|予定にして|予定をお願い/.test(s);
	const notice = /通知|知らせ|リマイン/.test(s);
	const off = /オフ|なし|解除|消す|消して|止め|しない|いらない|無効/.test(s);
	const timing = s.match(/\d+(?:分|時間|日)前/g) ?? [];
	const values = timing.map(reminderOffset);
	const eventText = s.replace(/\d+(?:分|時間|日)前/g, '');
	const time = eventDraft(eventText, '', now);
	if (!create && (view.test(s) || /[?？]/.test(s))) return { kind: 'event', list: true, verb: 'list', match: words[0], field: 'notify', ...dateRange(s, now) };
	if (forbid.test(s) && !(notice && off) || /削除|消して/.test(s) && !/通知(?:だけ)?(?:を)?(?:削除|消して)/.test(s)) return { kind: 'unsupported' };
	const conditions = create ? {} : plannerTarget(eventText, now);
	if (!conditions) return { kind: 'unsupported' };
	const namedColor = Object.entries({ 赤: '#ef4444', 青: '#3b82f6', 緑: '#22c55e', ピンク: '#ec4899', 紫: '#a855f7', オレンジ: '#f97316', 黄: '#eab308' }).find(([key]) => s.includes(key));
	const color = /色|カラー/.test(s) ? s.match(/#[0-9a-f]{6}\b/i)?.[0] || namedColor?.[1] : undefined;
	const emoji = /絵文字|アイコン/.test(s) ? words[1] || s.match(/\p{Extended_Pictographic}\S*?(?=に|へ|を|で|$)/u)?.[0] : undefined;
	return {
		kind: 'event', verb: create ? 'create' : 'edit', match: create ? undefined : words[0],
		title: create ? words[0] || d.title : undefined, color, emoji, notify: notice ? !off : undefined,
		timings: values, date: create ? time.date : undefined, time: create ? time.time : undefined, end: create ? d.end : undefined,
		...conditions, field: notice ? 'notify' : /色|カラー/.test(s) ? 'color' : 'emoji',
	};
}

export function plannerIntent(raw: string, d: Intent, now: Date): Intent | undefined {
	if (d.recent || !['event', 'task', 'chooseRecord', 'chooseSearch', 'posts', 'unknown', 'unsupported'].includes(d.kind)) return;
	const input = readInstruction(raw);
	const { plain, words, balanced } = input;
	const s = plain.replace(/[\s。！!]/gu, '');
	if (!balanced || /投稿|ノート|タイムライン|イシュー|ドライブ|設定|絵文字|メッセージ|メディア|ブックマーク/.test(s)) return;
	if (part.test(s)) {
		const conditions = plannerTarget(s, now);
		const { folders, names } = taskNames(input);
		if (!conditions || group.test(s) && (folders.length !== 1 || !folders[0].name)) return { kind: 'unsupported' };
		return { ...subtask(s, names), ...conditions, filterFolder: folders[0]?.name };
	}
	if (group.test(s)) return folder(input, s, d, now);
	if (d.kind !== 'task' && d.kind !== 'event') return;
	if (d.list || /(?:予定|タスク|todo|やること)(?:は|って|ある|何|なに|どれ|いくつ)*[?？]$/i.test(s) && !/作成|追加|削除|変更|完了して/.test(s)) {
		const dates = dateRange(s, now);
		return { ...dates, ...d, from: d.from || dates.from, to: d.to || dates.to, title: undefined, list: true, verb: 'list' };
	}
	if (forbid.test(s) && !/繰り返し(?:を)?なし/.test(s)) return { kind: 'unsupported' };
	const every = s.match(/(\d{1,4})(日|週(?:間)?|か月|ヶ月|カ月|年)(?:に一度|ごと|おき)/);
	const frequency = every ? /^週/.test(every[2]) ? 'weekly' : /^日$/.test(every[2]) ? 'daily' : /^年$/.test(every[2]) ? 'yearly' : 'monthly' : undefined;
	const interval = every ? Number(every[1]) : /隔週/.test(s) ? 2 : undefined;
	const field = /(?:期限|締切|期日)(?:を)?(?:解除|なしに|外して|消して)/.test(s) ? 'due'
		: /(?:メモ|コメント)(?:を)?(?:削除|消して|解除)/.test(s) ? 'description' : undefined;
	const memo = /メモ|コメント/.test(s) ? words[1] : undefined;
	if (field === 'due' && d.kind !== 'task') return { kind: 'unsupported' };
	if (field || memo && d.verb !== 'create' && /変え|変更|修正|更新|入れて/.test(s)) return { ...d, verb: 'edit', title: undefined, match: words[0], description: field === 'description' ? '' : memo, field };
	if (memo) return { ...d, title: words[0], description: memo };
	if (interval !== undefined) return { ...d, frequency: frequency ?? 'weekly', interval, invalid: !interval || interval > 999 };
	return;
}
