/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { $i } from '@/i.js';
import { openAppSettings } from '@/utility/open-app-settings.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { commitSharedMascotDisplaySettings, defaultDisplaySettings, readSharedMascotDisplaySettings } from '@/utility/mascot-store.js';
import type { MascotDisplaySettings } from '@/utility/mascot-store.js';
import { ask, copy, detail, mutation, result } from './core.js';
import { invalidated, report } from './records.js';
import type { Resolution, Resolver } from './types.js';

const labels = i18n.ts._hata._mascotSettings;
const links = [{
	label: labels.settingsTitle,
	open: async () => {
		if ($i?.policies.canUseMascot !== true) return;
		// 新しい設定画面の端末では、設定画面のマスコットのページへ移る
		await openAppSettings('mascot', undefined, async () => {
			const [os, modal] = await Promise.all([import('@/os.js'), import('@/pages/MkMascotSettings.vue')]);
			const { dispose } = os.popup(modal.default, {}, { closed: () => dispose() });
		});
	},
}];

type Item = { key: keyof MascotDisplaySettings; label: string; group?: string; device?: string; max?: number };
const items: Item[] = [
	{ key: 'floatingEnabledMobile', group: 'float', device: 'mobile', label: labels.floatingMobile },
	{ key: 'floatingEnabledDesktop', group: 'float', device: 'desktop', label: labels.floatingDesktop },
	{ key: 'eyeFollowMobile', group: 'eye', device: 'mobile', label: labels.eyeFollowMobile },
	{ key: 'eyeFollowDesktop', group: 'eye', device: 'desktop', label: labels.eyeFollowDesktop },
	{ key: 'postFormDecoMobile', group: 'deco', device: 'mobile', label: labels.postFormDeco + ' · ' + labels.postFormDecoMobile },
	{ key: 'postFormDecoDesktop', group: 'deco', device: 'desktop', label: labels.postFormDeco + ' · ' + labels.postFormDecoDesktop },
	{ key: 'tellBirthday', label: labels.tellBirthday },
	{ key: 'tellNotifications', label: labels.tellNotifications },
	{ key: 'tellRandomPhrases', label: labels.tellRandomPhrases },
	{ key: 'tellUnreadOnLogin', label: labels.tellUnreadOnLogin },
	{ key: 'tellHataskNotifications', label: labels.tellHataskNotifications },
	{ key: 'notifyDurationSec', label: labels.notificationDuration, max: 60 },
	{ key: 'eyeReturnSec', label: labels.eyeReturn, max: 30 },
];

type Value = number | boolean;

function valid(v: unknown, item: Item): v is Value {
	return item.max ? typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= item.max : typeof v === 'boolean';
}

const format = (v: Value) => typeof v === 'boolean' ? v ? copy.on : copy.off : String(v) + labels.seconds;

export const mascot: Resolver = async (d, ctx) => {
	const account = $i?.id;
	const permitted = () => !!account && $i?.id === account && $i.policies.canUseMascot === true;
	if (!permitted()) return result(copy.notAllowed);
	const access = await misskeyApi('hata/mascot/get', {}, undefined, ctx.signal);
	if (!permitted() || !access.canUseMascot) return result(copy.notAllowed);
	if (d.action === 'open' || !access.consented) return result(access.consented ? labels.settingsTitle : labels.consentTitle, { links, autoOpen: d.action === 'open' });
	const targets = items.filter(t => (!d.key || (t.group ?? t.key) === d.key) && (!d.field || !t.device || d.field === t.device));
	if (!targets.length) return result(copy.invalidValue, { links });
	if (!d.list && d.key && targets.length > 1) {
		return ask(copy.chooseTarget, undefined, targets.map(t => ({ label: t.label, patch: { field: t.device } })));
	}
	const stored = { ...defaultDisplaySettings, ...await readSharedMascotDisplaySettings(ctx.signal) };
	if (!permitted()) return result(copy.notAllowed);
	if (d.list) return result(labels.settingsTitle, {
		links,
		table: detail(targets.map(t => {
			const v = stored[t.key];
			return [t.label, valid(v, t) ? format(v) : '—'];
		})),
	});
	const item = targets[0];
	const { key, label } = item;
	const before = stored[key];
	const after = item.max ? d.amount : d.on;
	if (targets.length !== 1 || d.verb !== 'configure' || !valid(before, item) || !valid(after, item)) return result(copy.invalidValue, { links });
	if (before === after) return result(copy.noChanges, { links });

	async function readIfCurrent(expected: Value) {
		if (!permitted()) return;
		const check = await misskeyApi('hata/mascot/get', {});
		if (!permitted() || !check.consented || !check.canUseMascot) return;
		const fresh = await readSharedMascotDisplaySettings();
		if (permitted() && { ...defaultDisplaySettings, ...fresh }[key] === expected) return fresh;
		return;
	}

	async function change(from: Value, to: Value, undo = false): Promise<Resolution> {
		if (undo && !await readIfCurrent(from)) return result(copy.stale, { links });
		const verb = undo ? 'undo' : 'configure';
		const views = report(labels.settingsTitle, verb, label, [[label, format(from), format(to)]], links);
		return mutation('mascot.' + verb, { key, from, to }, views.preview, async () => {
			const fresh = await readIfCurrent(from);
			if (!fresh || !permitted()) throw invalidated();
			await commitSharedMascotDisplaySettings({ ...fresh, [key]: to });
			return { id: key, answer: views.answer, undo: undo ? undefined : () => change(to, from, true) };
		}, { confirm: true });
	}

	return change(before, after);
};
