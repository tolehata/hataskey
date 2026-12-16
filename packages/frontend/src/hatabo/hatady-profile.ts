/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { hatadyTzOffset, loadHatadyDisplay } from '@/utility/hatady-prefs.js';
import { hatadyDuration } from '@/utility/hatady-ui.js';
import { copy, detail, difference, digest, result } from './core.js';
import { invalidated } from './records.js';
import type { FormLauncher, Resolver } from './types.js';

const hatady = i18n.ts._hata._hatady;
const view = hatady._profileView;
const design = hatady._profileDesign;
const links = [{ label: 'Hatady · ' + i18n.ts.profile, path: '/hatady?tab=profile' }];
type Profile = { user: { id: string }; isMe: boolean; design?: Record<string, unknown>; logCount: number; recordedDays: number; totalSeconds: number };
type Option = [string, string, RegExp];
const options: [string, string, Option[]][] = [
	['palette', design.palette, [
		['theme', design.paletteTheme, /テーマ(?:色|カラー|に|へ|と同じ)/], ['leaf', design.paletteLeaf, /若葉|わかば/],
		['violet', design.paletteViolet, /すみれ|スミレ|紫|バイオレット/], ['clay', design.paletteClay, /土色|クレイ/],
	]],
	['layout', design.layout, [
		['bento', design.layoutBalanced, /バランス|弁当/], ['journal', design.layoutJournal, /日記|ジャーナル/],
		['gallery', design.layoutBookshelf, /本棚|ギャラリー/],
	]],
	['spacing', design.spacing, [
		['relaxed', design.spacingRelaxed, /ゆったり|余白を?広/], ['compact', design.spacingCompact, /コンパクト|余白を?狭|余白を?詰め/],
	]],
	['corners', design.corners, [
		['soft', design.cornerSoft, /丸く|まるく|角丸/], ['neat', design.cornerNeat, /すっきり|スッキリ|角張/],
	]],
];
const sections: Option[] = [
	['stats', view.statsSection, /積み重ね|集計|統計/],
	['traits', view.traitsSection, /ジャンル|タグ/],
	['shelf', hatady._media.collection, /コレクション/],
	['recent', view.recentSection, /最近の記録|直近の記録/],
	['work', view.workSection, /作業の記録|作業記録/],
];

const list = (v: unknown) => Array.isArray(v) ? v.filter((t): t is string => typeof t === 'string') : [];

async function mine(accountId: string, signal?: AbortSignal) {
	const data = await misskeyApi('hata/hatady/users/show', { tzOffset: hatadyTzOffset() }, undefined, signal) as unknown as Profile;
	return $i?.id === accountId && data.isMe && data.user?.id === accountId ? data : null;
}

// 会話から開くまでプロフィール全体を保持しない。編集・下書きの復元と保存は通常の画面が担当する。
function editor(account: string, version: string, patch: Record<string, unknown>): FormLauncher {
	return async (done, closed) => {
		if ($i?.id !== account) throw invalidated();
		const [os, modal] = await Promise.all([import('@/os.js'), import('@/components/HatadyProfileDesign.vue'), loadHatadyDisplay()]);
		const profile = await mine(account);
		if (!profile || await digest(profile.design ?? {}) !== version || $i?.id !== account) throw invalidated();
		const { dispose } = os.popup(modal.default, { profile, design: { ...profile.design, ...patch } }, {
			saved: done, closed: () => { dispose(); closed(); },
		});
	};
}

export const hatadyProfile: Resolver = async (d, ctx) => {
	const account = $i?.id;
	if (!account) return result(copy.notAllowed);
	const profile = await mine(account, ctx.signal);
	if (!profile) return result(copy.notAllowed);
	const current = profile.design ?? {};
	const requested = d.list ? '' : d.input ?? '';
	const patch: Record<string, unknown> = {};
	const rows: [string, string, string][] = [];
	for (const [key, name, values] of options) {
		const prior = values.find(([value]) => current[key] === value) ?? values[0];
		const choices = values.filter(([, , match]) => match.test(requested));
		if (choices.length > 1) return result(copy.chooseProfileDesign, { links });
		const next = choices[0] ?? prior;
		if (choices.length && next[0] !== prior[0]) patch[key] = next[0];
		rows.push([name, prior[1], next[1]]);
	}
	const shown = (order: string[], hidden: string[]) => order.map(key => hidden.includes(key) ? '' : sections.find(t => t[0] === key)?.[1]).filter(Boolean).join(' → ') || '—';
	const order = [...new Set([...list(current.order), ...sections.map(t => t[0])])];
	const hidden = list(current.hidden);
	const selected = sections.filter(([, , match]) => match.test(requested));
	const first = /一番上|先頭/.test(requested);
	const hide = /非表示|隠して/.test(requested);
	if (selected.length && (first || hide || /表示して|表示にして/.test(requested))) {
		if (selected.length !== 1 || first && hide) return result(copy.chooseProfileDesign, { links });
		const key = selected[0][0];
		if (first) patch.order = [key, ...order.filter(t => t !== key)];
		if (hide !== hidden.includes(key)) patch.hidden = hide ? [...hidden, key] : hidden.filter(t => t !== key);
	}
	rows.push([design.visibleSections, shown(order, hidden), shown(patch.order ? list(patch.order) : order, patch.hidden ? list(patch.hidden) : hidden)]);
	if (d.list) return result(links[0].label, { links, table: detail([
		[view.allRecords, profile.logCount], [view.recordedDays, profile.recordedDays], [view.totalTime, hatadyDuration(profile.totalSeconds)],
		...rows.map(([key, before]): [string, string] => [key, before]),
	]) });
	const changes = difference(rows);
	if (!changes.rows.length && !/デザイン|編集|整え|カスタマイズ/.test(requested)) {
		return result(selected.length || options.some(([, , values]) => values.some(([, , match]) => match.test(requested))) ? copy.noChanges : copy.chooseProfileDesign, { links });
	}
	return result(copy.previewProfile, {
		table: changes.rows.length ? changes : undefined,
		form: { label: design.title, open: editor(account, await digest(current), patch) },
	});
};
