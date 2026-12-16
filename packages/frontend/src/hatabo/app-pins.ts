/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { misskeyApi } from '@/utility/misskey-api.js';
import { getHatagoesScreen, HATAGOES_CATALOG, HATAGOES_PIN_LIMIT, isHatagoesVisibleScreen, normalizeHatagoesPins } from '@/utility/hatagoes-catalog.js';
import { getHatagoesAppPinCandidates, HATAGOES_APP_PIN_LIMIT, normalizeHatagoesAppPins } from '@/utility/hatagoes-app-pins.js';
import { HATAGOES_HATASK_DESKTOP_PIN_LIMIT, HATAGOES_HATASK_PIN_CANDIDATES, HATAGOES_HATASK_PIN_LIMIT, normalizeHatagoesHataskPins, normalizeHatagoesHataskPinsDesktop } from '@/utility/hatagoes-hatask-pins.js';
import { screenId, visible } from './apps.js';
import { ask, copy, mutation, result } from './core.js';
import { invalidated, listing, report } from './records.js';
import type { Resolver } from './types.js';

type PinKey = 'pins' | 'hataskPins' | 'hataskPinsDesktop' | 'appPins';
const limits = { pins: HATAGOES_PIN_LIMIT, hataskPins: HATAGOES_HATASK_PIN_LIMIT, hataskPinsDesktop: HATAGOES_HATASK_DESKTOP_PIN_LIMIT, appPins: HATAGOES_APP_PIN_LIMIT };
const titles = { pins: 'HataGoes', hataskPins: copy.mobilePins, hataskPinsDesktop: copy.desktopPins, appPins: copy.appPins };
const links = [{ label: 'Hatask', path: '/hatask?view=settings' }];
const scope = ['client', 'hatagoes'];

function available(id: string) {
	const screen = getHatagoesScreen(id);
	return !!screen && isHatagoesVisibleScreen(screen) && !!visible(screen);
}

function label(id: string) {
	const screen = getHatagoesScreen(id);
	return screen && available(id) ? screen.label : '—';
}

function candidates(key: PinKey): string[] {
	if (key === 'appPins') return getHatagoesAppPinCandidates().map(t => t.id).filter(available);
	if (key === 'pins') return HATAGOES_CATALOG.map(t => t.id).filter(available);
	return HATAGOES_HATASK_PIN_CANDIDATES.filter(available);
}

async function read(key: PinKey, signal?: AbortSignal): Promise<string[]> {
	const data = await misskeyApi('i/registry/get-all', { scope }, undefined, signal) as Record<string, unknown>;
	if (key === 'appPins') return normalizeHatagoesAppPins(data.appPins);
	if (key === 'pins') return normalizeHatagoesPins(data.pins);
	return key === 'hataskPinsDesktop' ? normalizeHatagoesHataskPinsDesktop(data.hataskPinsDesktop, data.hataskPins) : normalizeHatagoesHataskPins(data.hataskPins);
}

export const appPins: Resolver = async (d, ctx) => {
	const key = d.section;
	if (key !== 'pins' && key !== 'hataskPins' && key !== 'hataskPinsDesktop' && key !== 'appPins') {
		return ask(copy.pinDevice, undefined, [
			{ label: copy.mobilePins, patch: { section: 'hataskPins' } }, { label: copy.desktopPins, patch: { section: 'hataskPinsDesktop' } },
		]);
	}
	const before = await read(key, ctx.signal);
	const name = titles[key];
	if (d.list) return listing(name, ['#', copy.name], before.map((t, i) => [i + 1, label(t)]), links);
	const fixed = key === 'hataskPins' || key === 'hataskPinsDesktop';
	const target = d.item ?? (d.query ? screenId(d.query) : undefined);
	if (!target) {
		if (d.query) return result(copy.noMatch, { links });
		const choices = candidates(key).filter(t => (!fixed || t !== 'hatask.today') && (d.on || before.includes(t)));
		if (!choices.length) return result(copy.noMatch, { links });
		return ask(copy.chooseTarget, undefined, choices.map(t => ({ label: label(t), patch: { item: t } })), 'text', { links });
	}
	if (!candidates(key).includes(target)) return result(copy.unavailable, { links });
	if (fixed && target === 'hatask.today') return result(copy.todayFixed, { links });
	if (d.position != null && (d.position <= (fixed ? 1 : 0) || d.position > Math.min(limits[key], before.length + Number(!before.includes(target))))) {
		return result(fixed && d.position === 1 ? copy.todayFixed : copy.invalidValue, { links });
	}
	const next = before.filter(t => t !== target);
	if (d.on) {
		if (before.includes(target) && d.position == null) return result(copy.noChanges, { links });
		if (next.length >= limits[key]) {
			const replaceable = next.filter(t => (!fixed || t !== 'hatask.today') && available(t));
			if (!replaceable.length) return result(copy.unavailable, { links });
			if (!d.reference || !replaceable.includes(d.reference)) {
				return ask(copy.replacePin, undefined, replaceable.map(t => ({ label: label(t), patch: { reference: t } })), 'text', { links });
			}
			const index = next.indexOf(d.reference);
			next.splice(index, 1);
			next.splice(d.position ? d.position - 1 : index, 0, target);
		} else next.splice(d.position ? d.position - 1 : next.length, 0, target);
	}
	if (before.join() === next.join()) return result(copy.noChanges, { links });
	const view = report(copy.pinned, 'configure', name, Array.from({ length: Math.max(before.length, next.length) }, (_, i) =>
		['#' + (i + 1), before[i] && label(before[i]), next[i] && label(next[i])]), links);
	return mutation('appPins.configure', { key, next }, view.preview, async () => {
		if (!available(target) || (await read(key)).join() !== before.join()) throw invalidated();
		await misskeyApi('i/registry/set', { scope, key, value: next });
		return { id: key, answer: view.answer };
	}, { confirm: true });
};
