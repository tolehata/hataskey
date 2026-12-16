/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { miLocalStorage } from '@/local-storage.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { hatalyzeNoticeStorageKey } from '@/utility/hata-emotion-analysis.js';
import type { HataEmotionAnalysisSavePayload } from '@/utility/hata-emotion-analysis.js';
import { copy, result } from './core.js';
import type { Cell, Resolver } from './types.js';

const captions = i18n.ts._hata._emotionAnalysis;
const links = [{ label: 'HATAlyze', path: '/hatask/emotion-analysis' }];
type Analysis = HataEmotionAnalysisSavePayload & { createdAt: string };

async function accepted(account: string, signal: AbortSignal) {
	try {
		if (miLocalStorage.getItem(hatalyzeNoticeStorageKey(account)) === '1') return true;
	} catch { /* 端末側の読み取りができなければ、アカウントの確認状況のみを参照する。 */ }
	try {
		const confirmed: unknown = await misskeyApi('i/registry/get', { scope: ['client', 'hatalyze'], key: 'noticeAcceptedV1' }, undefined, signal);
		return confirmed === true;
	} catch (error) {
		if ((error as { code?: string } | null)?.code === 'NO_SUCH_KEY') return false;
		throw error;
	}
}

// 既存画面と同じ単位と分母を使用し、投稿本文や話題名は会話に持ち込まない。
function fields(record: Analysis): [string, Cell][] {
	const { scope, summary, result: saved } = record;
	const created = new Date(record.createdAt);
	const date = Number.isFinite(created.getTime()) ? created.toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' }) : '—';
	const visibility = scope?.visibility === 'followers' ? captions.visibilityFollowers :
		scope?.visibility === 'all' ? captions.visibilityAll : scope?.visibility === 'publicHome' ? captions.visibilityPublicHome : '—';
	const period = scope?.mode === 'latest' ? captions.latest1000 : Number.isInteger(scope?.periodDays) ? String(scope.periodDays) + captions.days : '—';
	const count = saved?.input?.accepted;
	const score = summary?.averageScore;
	const levels = summary?.levels;
	const ratio = (n: number) => Number.isInteger(count) && count > 0 && Number.isInteger(n) && n >= 0 && n <= count ? Math.round(100 * n / count) + '%' : '—';
	return [
		[copy.date, date],
		[captions.conditionTitle, period + ' / ' + visibility],
		[captions.analyzedPosts, Number.isInteger(count) && count >= 0 ? count : '—'],
		[captions.emotionBalance, Number.isFinite(score) ? (score > 0 ? '+' : '') + (score * 100).toFixed(1) : '—'],
		[captions.positiveRate, ratio(levels?.positive + (levels?.strong_positive ?? 0))],
		[captions.neutralRate, ratio(levels?.neutral)],
		[captions.negativeRate, ratio(levels?.negative + (levels?.strong_negative ?? 0))],
	];
}

export const analysis: Resolver = async (d, ctx) => {
	const account = $i?.id;
	const allowed = () => account && $i?.id === account && ($i.policies.canUseHatalyze || $i.isModerator || $i.isAdmin);
	if (!account || !allowed()) return result(copy.notAllowed);
	if (!await accepted(account, ctx.signal)) return result(copy.analysisNotice, { links });
	if (!allowed()) return result(copy.notAllowed);
	const compare = d.field === 'compare';
	const history = d.field === 'history';
	const saved = await misskeyApi('hata/hatask/emotion-analysis/list', { limit: history ? 10 : compare || d.field === 'previous' ? 2 : 1 }, undefined, ctx.signal) as unknown as Analysis[];
	if (!allowed()) return result(copy.notAllowed);
	const [latest, previous] = saved;
	if (!latest) return result(captions.emptyHistory, { links });
	const summary = 'HATAlyze · ' + (compare ? captions.comparePrevious : captions.history);
	const text = summary + '\n' + captions.nonMedical;
	if (d.field === 'previous' && !previous) return result(copy.needAnalyses, { links });
	const current = fields(d.field === 'previous' ? previous : latest);
	if (history) {
		const columns = current.slice(0, 4).map(row => row[0]);
		return result(text, { links, summary, table: { columns, rows: saved.map(item => fields(item).slice(0, 4).map(row => row[1])) } });
	}
	if (!compare) return result(text, { links, summary, table: { columns: [copy.field, copy.value], rows: current } });
	if (!previous) return result(copy.needAnalyses, { links });
	if (!latest.analysisVersion || !latest.lexiconVersion || latest.result?.formatVersion == null ||
		latest.analysisVersion !== previous.analysisVersion || latest.lexiconVersion !== previous.lexiconVersion ||
		latest.result.formatVersion !== previous.result?.formatVersion) return result(captions.versionWarning, { links });
	const old = fields(previous);
	return result(text, { links, summary, table: {
		columns: [copy.field, captions.compareBase, captions.compareWith],
		rows: current.map(([label, value], i) => [label, old[i][1], value]),
	} });
};
