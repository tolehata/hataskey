/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { requestId } from '@/utility/hata-request-id.js';
import { computed, onBeforeUnmount, ref, shallowReactive, shallowRef } from 'vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { advance, finish, startActivity } from '@/ui/chat/activity.js';
import type { Activity } from '@/ui/chat/activity.js';
import { control, copy, mutation, parse, result, talk } from './core.js';
import { attachPrior, correctPrior, execute, needsReview } from './execute.js';
import type { WorkItem } from './execute.js';
import { enrichRequest } from './resolve.js';
import { invalidated, report } from './records.js';
import { recentCancellation } from './ja/commands.js';
import type { Answer, Begin, Intent, Link, Mode, Mutation, Question, Recent, Request, Resolver, Status, TalkState, Turn } from './types.js';

export const consentVersion = '2026-12-16-hatabo';
const labels = i18n.tsx._hata._hatabo;
export type Line = {
	key: string;
	id?: string;
	failedRequest?: { editId?: string; requests: Request[] };
	createdAt: string;
	message: string;
	answers: Answer[];
	activity: Activity;
	saved?: boolean;
	status?: Status;
};
type Waiting = {
	question: Question;
	work: WorkItem[];
	id: string;
	failed?: { line: Line; patch: string; priorIds: string[] };
};
type Review = { change: Mutation; remaining: number; choose: (action: 'approve' | 'skip' | 'cancel') => void };
const visibleTime = 15 * 86400 * 1000;
const registry = { scope: ['client', 'hatabo'], key: 'mode' };

async function readMode(signal?: AbortSignal): Promise<Mode> {
	const saved: unknown = await misskeyApi('i/registry/get', registry, undefined, signal).catch(e => {
		if (e?.code !== 'NO_SUCH_KEY') throw e;
		return 'auto';
	});
	if (saved !== 'approval' && saved !== 'auto') throw new Error('Invalid HATabo mode');
	return saved;
}

function restored(turn: Turn): Line {
	const activity = startActivity(turn.id, 'read', copy.answered);
	const interrupted = turn.status === 'pending' || turn.status === 'review';
	finish(activity, interrupted ? copy.stopped : copy.answered, interrupted || turn.status === 'stopped' ? 'cancelled' : turn.status === 'failed' ? 'failed' : 'done');
	activity.elapsed = turn.elapsedMs;
	return {
		key: turn.id, id: turn.id, createdAt: turn.createdAt, message: turn.message, saved: true,
		activity, answers: [{ text: turn.answer || copy.interrupted }],
	};
}

export function describeError(error: unknown) {
	const { code, info } = (error ?? {}) as { code?: string; info?: { retryAt?: string } };
	if (code === 'HATABO_QUOTA' && info?.retryAt) return labels.limited({ time: new Date(info.retryAt).toLocaleString() });
	if (code === 'RATE_LIMIT_EXCEEDED' || code === 'HATABO_QUOTA') return copy.busy;
	if (code === 'HATABO_WRITE_UNKNOWN') return copy.previousUnknown;
	if (code === 'HATABO_FORBIDDEN') return copy.unavailable;
	if (code === 'HATABO_CONSENT_REQUIRED' || code === 'PERMISSION_DENIED' || code === 'ACCESS_DENIED') return copy.notAllowed;
	if (code && /CONFLICT|STALE|NOT_FOUND|MODERATED|UNAVAILABLE/.test(code)) return copy.stale;
	return window.navigator.onLine ? copy.failed : i18n.ts._hata._uiC.offline;
}

export function domain(d: Intent) {
	switch (d.kind) {
		case 'template': case 'folder': case 'subtask': case 'gardens': case 'ranking': case 'sharedEvent': case 'recipe': case 'cooking':
		case 'schedule': case 'event': case 'task': case 'meal': case 'flower': case 'mood': return 'Hatask';
		case 'appNotification': return d.app || i18n.ts.notifications;
		case 'activityReport': case 'hatadyComment': case 'hatadyStats': case 'hatadyFollow': case 'hatadySearch':
		case 'book': case 'session': case 'log': case 'media': case 'memo': case 'bookmark': case 'subject': case 'goal': case 'study': return 'Hatady';
		case 'issueQuery': case 'issueStats': case 'issue': case 'request': case 'project': case 'feedback': return 'HataFeed';
		case 'displayOption': case 'setting': case 'settings': case 'order': case 'look': case 'timelineOption': return i18n.ts.settings;
		case 'driveUsage': return i18n.ts.drive;
		case 'notifications': return i18n.ts.notifications;
		default: return 'Hataskey';
	}
}

function safeSummary(answers: Answer[]) {
	return answers.map(a => a.summary ?? a.text).join('\n\n').slice(0, 12000);
}

export function useConversation(resolve: Resolver, redraw: () => void, navigate?: (link: Link) => void) {
	const userId = $i?.id;
	const lines = shallowRef<Line[]>([]);
	const consent = ref(false);
	const loading = ref(false);
	const clearing = ref(false);
	const savingMode = ref(false);
	const error = ref('');
	// 同意の有無と動作モードの確定は別。取得失敗を自動モードとして扱わない。
	const mode = ref<Mode | null>(null);
	const allowed = computed(() => !!userId && $i?.id === userId && $i.policies.canUseHatabo);
	const active = shallowRef<Line | null>(null);
	const waiting = shallowRef<Waiting | null>(null);
	const review = shallowRef<Review | null>(null);
	const writing = ref(false);
	const stopped = ref(false);
	const more = ref(false);
	const quota = shallowRef<Begin['usage'] | null>(null);
	let chat: TalkState = {};
	let last: Intent | null = null;
	let recent: Recent[] = [];
	let recentEvents: Recent[] = [];
	let before: string | undefined;
	let controller: AbortController | undefined;
	let queued = '';
	let disposed = false;
	let epoch = 0;
	const expired = window.setInterval(() => {
		const cutoff = Date.now() - visibleTime;
		lines.value = lines.value.filter(t => Date.parse(t.createdAt) > cutoff || t === active.value);
		if (waiting.value && !lines.value.some(line => line.id === waiting.value?.id)) waiting.value = null;
		if (!lines.value.length) resetContext();
		if (quota.value?.retryAt && Date.parse(quota.value.retryAt) <= Date.now()) quota.value = null;
	}, 60_000);

	function resetContext() {
		chat = {};
		last = null;
		recent = [];
		recentEvents = [];
		waiting.value = null;
		queued = '';
	}

	async function history(reset = false) {
		if (!allowed.value || !consent.value || !reset && !more.value) return;
		const generation = epoch;
		const data = await misskeyApi('hata/hatabo/history', { untilId: reset ? undefined : before, limit: 40 });
		if (generation !== epoch || disposed) return;
		const keep = reset ? [] : lines.value;
		lines.value = [...data.filter(t => !keep.some(line => t.id === line.id)).reverse().map(restored), ...keep];
		before = data.at(-1)?.id;
		more.value = data.length === 40;
		if (reset) redraw();
	}

	async function initialize() {
		if (!allowed.value || loading.value || active.value || clearing.value || savingMode.value) return;
		loading.value = true;
		mode.value = null;
		error.value = '';
		try {
			const response = await misskeyApi('hata/consent/get', { type: 'hatabo' });
			consent.value = response.agreed && response.version === consentVersion;
			if (!consent.value) return;
			mode.value = await readMode();
			await history(true);
		} catch (e) {
			error.value = describeError(e);
		} finally {
			loading.value = false;
		}
	}

	async function accept() {
		if (consent.value || !allowed.value || loading.value) return;
		loading.value = true;
		try {
			await misskeyApi('hata/consent/update', { type: 'hatabo', agree: true, version: consentVersion });
		} catch (e) {
			error.value = describeError(e);
			return;
		} finally {
			loading.value = false;
		}
		await initialize();
	}

	async function saveMode(next: Mode) {
		try {
			await misskeyApi('i/registry/set', { ...registry, value: next });
			mode.value = next;
			error.value = '';
		} catch (e) {
			// 保存後に応答だけ失った場合も、明示的な再設定・再取得までは確認を省略しない。
			mode.value = 'approval';
			throw e;
		}
	}

	// 他の画面の変更を一件ごとに確認する。この画面での承認を自動に緩めない。
	async function currentMode(signal: AbortSignal): Promise<Mode> {
		if (mode.value === 'auto' && await readMode(signal) === 'approval') mode.value = 'approval';
		return mode.value ?? 'approval';
	}

	function modeAnswer(intent: Intent, current: Mode) {
		const next = intent.mode;
		if (next !== 'auto' && next !== 'approval') return result(copy.mode + ' · ' + copy[current]);
		if (current === next) return result(copy.noChanges);
		const view = report('HATabo', 'configure', copy.mode, [[copy.mode, copy[current], copy[next]]]);
		return mutation('botMode.configure', { next }, view.preview, async () => {
			await saveMode(next);
			return { answer: view.answer };
		}, { confirm: true });
	}

	async function setMode(next: Mode) {
		if (!allowed.value || !consent.value || !mode.value || loading.value || savingMode.value || active.value) return;
		savingMode.value = true;
		try {
			await saveMode(next);
			return true;
		} catch (e) {
			error.value = describeError(e);
			return false;
		} finally {
			savingMode.value = false;
		}
	}

	async function clear(onCleared?: () => void) {
		if (!allowed.value || !consent.value || active.value || clearing.value || loading.value || savingMode.value) return false;
		clearing.value = true;
		try {
			await misskeyApi('hata/hatabo/clear', {});
			epoch++;
			// 補足待ちを解除すると入力欄が予約を送信する。消去成功時だけ、先に予約と編集先を破棄する。
			onCleared?.();
			resetContext();
			lines.value = [];
			more.value = false;
			before = undefined;
			error.value = '';
			return true;
		} catch (e) {
			error.value = describeError(e);
			return false;
		} finally {
			clearing.value = false;
		}
	}

	function append(line: Line, answer: Answer) {
		line.answers = [...line.answers, answer];
		redraw();
	}

	// 回答を受け付けるまでは補足欄を保つ。過去の処理時間には回答を待った時間を加えない。
	function closeQuestion(reason: 'answered' | 'skipped' | 'stopped') {
		const current = waiting.value;
		if (!current) return;
		waiting.value = null;
		const line = lines.value.find(t => t.id === current.id);
		if (line?.status !== 'question') return;
		line.status = reason === 'stopped' ? 'stopped' : 'done';
		line.activity.phase = copy[reason];
		if (reason === 'stopped') line.activity.state = 'cancelled';
	}

	function stop() {
		closeQuestion('stopped');
		if (!active.value || stopped.value) return;
		stopped.value = true;
		if (writing.value) append(active.value, { text: copy.stopping });
		controller?.abort();
		review.value?.choose('cancel');
	}

	function confirm(change: Mutation, remaining: number) {
		return new Promise<'approve' | 'skip' | 'cancel'>(done => {
			review.value = {
				change, remaining, choose(action) {
					if (review.value?.change !== change) return;
					review.value = null;
					done(action);
				},
			};
			redraw();
		});
	}

	// 変更なし・スキップ・確認の取消しでも、どの行がどの対象だったかは保持する。
	// 行が履歴から消えれば対応付けも破棄される。補足の回答には同じ binding を渡す。
	const edits = new WeakMap<Line, WorkItem[]>();

	function prepare(requests: Request[], previous: Begin['previous'], edit?: Line) {
		if (!edit) return attachPrior(requests, previous, []);
		const then = new Date(edit.createdAt);
		return attachPrior(requests, previous, edits.get(edit) ?? parse(edit.message, null, then).map(t => enrichRequest(t, then)));
	}

	type SendOptions = { edit?: Line; patch?: Partial<Intent>; skip?: boolean; interrupted?: boolean; intents?: Request[]; accepted?: () => void };

	async function send(input: string, options: SendOptions = {}) {
		try {
			return await run(input, options);
		} catch (e) {
			// 解釈・識別子生成など、会話に追加する前の失敗でも入力を捨てない。
			error.value = describeError(e);
			return false;
		}
	}

	async function run(input: string, options: SendOptions) {
		const raw = input.trim();
		if (disposed || !raw || raw.length > 3000 || !allowed.value || !consent.value || !mode.value || loading.value || clearing.value || savingMode.value) return false;
		const cancel = recentCancellation(raw);
		const stopPending = cancel && (active.value || waiting.value) &&
			(cancel === 'last' || review.value?.change.kind.startsWith('event.') || waiting.value?.work[0]?.intent.kind === 'event');
		const interruption = stopPending || (cancel && options.interrupted) ? 'stop' : control(raw, chat);
		if (active.value) {
			if (!interruption) return false;
			queued = raw;
			options.accepted?.();
			stop();
			return true;
		}
		const current = waiting.value;
		// 鉛筆からの再送は失敗した行と元の編集先を区別する。期限切れの編集を新規依頼にしない。
		const source = options.edit;
		const failed = source?.failedRequest ? source : undefined;
		const editId = source?.id ?? failed?.failedRequest?.editId;
		const edit = editId ? lines.value.find(t => t.id === editId) : undefined;
		if ((source && !lines.value.includes(source)) || (editId && !edit) || (source && !failed && !edit) ||
			((options.patch || options.skip) && !current)) {
			error.value = copy.previousUnknown;
			return false;
		}
		const answering = current && (options.patch || options.skip) && !interruption ? current : null;
		const interrupted = !!current || !!options.interrupted || interruption === 'batchStop';
		// 同じ行の同じ文面にだけ受付番号を引き継ぐ。新しく入力した同文は別の依頼。
		const attempt = answering?.failed;
		const patch = answering ? JSON.stringify(options.patch ?? null) : '';
		const retry = answering
			? attempt?.line.message === raw && attempt.patch === patch ? attempt.line : undefined
			: failed?.message === raw ? failed : undefined;
		// 同じ質問で内容を直したときだけ、未実行の回答をサーバー側で照合して差し替える。
		const priorIds = attempt && !retry ? [...attempt.priorIds, attempt.line.key].slice(-16) : attempt?.priorIds ?? [];
		const now = retry ? new Date(retry.createdAt) : new Date();
		const requests = retry?.failedRequest?.requests ?? (answering ? [] : options.intents ?? parse(raw, last, now, chat).map(t => enrichRequest(t, now)));
		const privateInput = requests.some(r => r.intent.kind === 'noDM');
		const message = privateInput ? '[DM]' : raw;
		const key = retry?.key ?? requestId();
		const activity = startActivity(key, 'read', copy.checking);
		const abort = new AbortController();
		const line = shallowReactive<Line>({ key, message, createdAt: now.toISOString(), answers: [], activity });
		const replaced = attempt?.line ?? retry;
		lines.value = [...(replaced ? lines.value.filter(t => t !== replaced) : lines.value), line];
		active.value = line;
		stopped.value = false;
		error.value = '';
		controller = abort;
		options.accepted?.();
		const check = () => {
			if (disposed || abort.signal.aborted || !allowed.value || !consent.value) throw new DOMException('Stopped', 'AbortError');
		};
		const phase = (text: string, search = false) => {
			check();
			advance(activity, search ? 'search' : 'read', text);
		};
		redraw();
		let status: Status = 'done';
		let work: WorkItem[] = [];
		const performed: Recent[] = [];
		let pending: Question | undefined;
		const started = performance.now();
		let excluded = 0;
		try {
			const accepted = await misskeyApi('hata/hatabo/begin', {
				requestId: key, message, editId, replyId: answering?.id,
				priorReplyRequestIds: priorIds.length ? priorIds : undefined,
			});
			quota.value = accepted.usage;
			closeQuestion(!answering ? 'stopped' : options.skip ? 'skipped' : 'answered');
			// 旧サーバーは再送時に編集元の控えを返さないため、再開の可否が分からない編集は止める。
			const canResume = retry && accepted.status === 'pending' && (accepted.resumable ?? (!edit && !accepted.previous.length));
			if (accepted.replay && !canResume) {
				if (accepted.status === 'done') {
					line.id = accepted.id;
					line.saved = true;
				} else status = 'stopped';
				append(line, { text: accepted.answer || copy.previousUnknown });
				return true;
			}
			line.id = accepted.id;
			check();
			if (accepted.message === '[DM]' || privateInput) {
				line.message = '[DM]';
				append(line, { text: copy.noDM });
			} else if (interruption === 'wrong' || interruption === 'stop' || interruption === 'batchStop') {
				append(line, { text: interrupted ? interruption === 'wrong' ? copy.wrong : copy.stopped : copy.noPending });
				status = 'stopped';
				chat = {};
			} else if (answering) {
				work = answering.work.map(t => ({ ...t }));
				if (options.skip) {
					work.shift();
					append(line, { text: copy.skipped });
				} else if (work[0].intent.kind === 'taskNames') {
					const names = options.patch?.input?.split(/\r?\n/).map(row => row.trim()).filter(Boolean) || [];
					const entry = work[0];
					if (names.length === entry.intent.count) {
						work.splice(0, 1, ...names.map((title, index) => ({
							raw: title, slot: entry.slot + index, binding: {},
							intent: { kind: 'task', verb: 'create', priority: entry.intent.priority, title },
						})));
					}
				} else work[0].intent = { ...work[0].intent, ...options.patch };
			} else {
				work = await prepare(requests, accepted.previous, edit);
			}
			if (work.length) edits.set(line, work.slice());
			for (; work.length; work.shift()) {
				check();
				const item = work[0];
				const prior = correctPrior(item.intent, item);
				if ('type' in prior && prior.type === 'result' && 'answer' in prior) {
					append(line, prior.answer);
					continue;
				}
				const d = prior as Intent;
				phase(labels.reading({ name: domain(d) }));
				const response = d.kind === 'botMode' ? modeAnswer(d, await currentMode(abort.signal)) : d.kind === 'chat' ? reply(d) : await resolve(d, {
					raw: item.raw, turnId: accepted.id, now, signal: abort.signal, previous: item.previous, recent: d.recent === 'event' ? recentEvents : recent, phase,
				});
				check();
				if (response.type === 'result') {
					append(line, response.answer);
					if (response.context) last = response.context;
					else if (!['chat', 'blocked', 'noDM', 'unknown', 'unsupported', 'help', 'cancelRecent'].includes(d.kind)) last = d;
					continue;
				}
				if (response.type === 'question') {
					pending = response;
					item.intent = d;
					append(line, response.answer);
					status = 'question';
					break;
				}
				const reviewing = needsReview(response, mode.value, !!item.previous) || await currentMode(abort.signal) !== 'auto';
				if (reviewing) {
					phase(copy.paused);
					const start = performance.now();
					const choice = await confirm(response, work.length - 1);
					const elapsed = performance.now() - start;
					excluded += elapsed;
					activity.start += elapsed;
					activity.lastStep += elapsed;
					if (choice === 'cancel') {
						append(line, { text: copy.cancelled });
						status = 'stopped';
						break;
					}
					if (choice === 'skip') {
						append(line, { text: copy.skipped });
						continue;
					}
				}
				check();
				advance(activity, 'write', labels.writing({ name: domain(d) }));
				const outcome = await execute(accepted.id, item, response, {
					check,
					checkAutomatic: reviewing ? undefined : async () => {
						if (await currentMode(abort.signal) !== 'auto') throw invalidated();
					},
					writing: value => { writing.value = value; },
					warning: answer => append(line, answer),
				});
				if (outcome) {
					if (item.binding && outcome.id) item.binding.target = outcome.id;
					append(line, outcome.answer);
					const kind = response.kind.split('.')[0];
					last = { ...d, kind, committed: true, id: outcome.id };
					performed.push({ intent: last, effect: outcome, kind: response.kind });
					recent = performed;
					if (last.kind === 'event') recentEvents = performed.filter(t => t.intent.kind === 'event');
				}
				if (abort.signal.aborted) {
					status = 'stopped';
					break;
				}
			}
		} catch (e) {
			const code = (e as { code?: string })?.code;
			if (code === 'HATABO_CONSENT_REQUIRED') consent.value = false;
			if (code === 'HATABO_QUOTA') quota.value = (e as { info: Begin['usage'] }).info;
			const cancelled = abort.signal.aborted && code !== 'HATABO_WRITE_UNKNOWN';
			status = cancelled ? 'stopped' : 'failed';
			const staleReply = !line.id && !!answering && code === 'HATABO_CONFLICT';
			if (staleReply) closeQuestion('stopped');
			else if (!line.id && !cancelled && !privateInput) {
				if (answering) answering.failed = { line, patch, priorIds };
				else line.failedRequest = { editId, requests };
			}
			append(line, { text: cancelled ? copy.stopped : staleReply ? copy.previousUnknown : describeError(e) });
		} finally {
			const ms = Math.round(Math.max(0, performance.now() - started - excluded));
			if (status === 'done') advance(activity, 'read', copy.answering);
			if (line.id && !line.saved) {
				try {
					await misskeyApi('hata/hatabo/finish', { id: line.id, elapsedMs: Math.min(86400000, ms), status, answer: safeSummary(line.answers) });
					line.saved = true;
					if (pending && !abort.signal.aborted && !disposed) waiting.value = { question: pending, work, id: line.id };
				} catch {
					append(line, { text: copy.historyFailed });
				}
			}
			if (status === 'question' && !waiting.value) status = abort.signal.aborted ? 'stopped' : 'failed';
			line.status = status;
			finish(activity, status === 'stopped' ? copy.stopped : status === 'failed' ? copy.failed : status === 'question' ? copy.awaiting : copy.answered,
				status === 'stopped' ? 'cancelled' : status === 'failed' ? 'failed' : 'done');
			activity.elapsed = ms;
			active.value = null;
			controller = undefined;
			stopped.value = false;
			redraw();
			// 複数の依頼・停止・別の画面への移動時には、応答のリンクを選んでもらう。
			const first = line.answers[0];
			if (status === 'done' && !disposed && !queued && !abort.signal.aborted && line.answers.length === 1 && first.autoOpen && first.links?.length === 1) {
				navigate?.(first.links[0]);
			}
			if (queued && !disposed) {
				const again = queued;
				queued = '';
				void send(again, { interrupted: true });
			}
		}
		return true;
	}

	function reply(intent: Intent) {
		const response = talk(intent, chat);
		chat = response.next;
		return result(response.text, { suggestions: response.choices });
	}

	onBeforeUnmount(() => {
		disposed = true;
		epoch++;
		stop();
		resetContext();
		window.clearInterval(expired);
	});

	return { lines, loading, allowed, consent, error, mode, savingMode, active, waiting, review, writing, stopped, more, quota, clearing,
		initialize, accept, history, clear, send, stop, setMode };
}
