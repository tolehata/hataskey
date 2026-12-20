/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 新しい設定画面の項目を、HATabo から探して変える。設定の一覧は重いので、resolve.ts から動的に読む

import { lang } from '@@/js/config.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { canChangeSetting, isSettingShown, settingDefs, settingPlaces } from '@/settings/catalog.js';
import { finishSetting } from '@/settings/finish.js';
import { recordRecent } from '@/settings/recent.js';
import { isSame } from '@/settings/same.js';
import { prepareSettingSearch, rankSettings } from '@/settings/search.js';
import type { SettingDef } from '@/settings/types.js';
import { themeMoved } from '@/theme/theme-moved.js';
import { normalizeString } from '@/utility/intl-string.js';
import { ask, copy, detail, mutation, result } from './core.js';
import { invalidated, report } from './records.js';
import { settingUndo } from './setting-undo.js';
import type { Intent, Link, Resolution, ResolveContext, SettingHost } from './types.js';

/** その場で値を変えられる種類。ほかは場所のリンクだけを返す */
const changeable = new Set(['switch', 'segment', 'select', 'range']);
/** 迷ったときに出す候補の数 */
const CHOICES = 5;
const onWords = /^(?:オン|on|有効|表示)$/i;
const offWords = /^(?:オフ|off|無効|非表示)$/i;

const format = i18n.tsx._hata._hatabo;
const plain = (text: string): string => normalizeString(text).replace(/\s+/gu, '');

function linkOf(def: SettingDef): Link {
	return { label: def.label, path: `/settings/${def.page}?focusSetting=${encodeURIComponent(def.key)}` };
}

const searchLink = (): Link => ({ label: i18n.ts.settings, path: '/settings' });

function nameOf(def: SettingDef, value: unknown): string {
	const option = def.options?.find(o => isSame(o.value, value));
	if (option != null) return option.label;
	if (typeof value === 'boolean') return value ? copy.on : copy.off;
	if (typeof value === 'number' && def.range?.format != null) return def.range.format(value);
	return value == null ? copy.unset : String(value);
}

function placeOf(def: SettingDef): string {
	return settingPlaces.get(def.key)?.page.label ?? '';
}

/** 「動きを減らす」のような言い方。逆向きの別名ならオフ、名前か別名ならオン */
function byPhrase(phrase: string): { def: SettingDef; on: boolean } | undefined {
	const said = plain(phrase);
	const shown = [...settingDefs.values()].filter(def => isSettingShown(def));
	const inverted = shown.find(def => def.invertedAliases?.some(alias => plain(alias) === said));
	if (inverted != null) return { def: inverted, on: false };
	const direct = shown.find(def => plain(def.label) === said || def.aliases?.some(alias => plain(alias) === said));
	return direct == null ? undefined : { def: direct, on: true };
}

const takesOnOff = (def: SettingDef): boolean => def.kind === 'switch' || def.quick != null;
const takesValue = (def: SettingDef): boolean => def.options != null || def.kind === 'range' || def.kind === 'text' || def.kind === 'area';

/**
 * 名前で探す。1 位が 2 位より 1 段以上強い当たり方（名前の一致・前方一致・部分一致・別名・場所の名前）のときだけ決める。
 * 同じ強さが並べば、候補を出して聞く。言い方の向き（オン・オフか値か）に合う項目を先に見る
 */
function find(d: Intent): SettingDef | SettingDef[] | null {
	if (d.key != null) {
		const def = settingDefs.get(d.key);
		return def != null && isSettingShown(def) ? def : null;
	}
	let ranked = rankSettings(d.query ?? '', 24);
	const fits = d.on != null ? ranked.filter(r => takesOnOff(r.hit.def)) : d.value != null ? ranked.filter(r => takesValue(r.hit.def)) : ranked;
	if (fits.length > 0) ranked = fits;
	if (ranked.length === 0) return null;
	if (ranked.length === 1 || ranked[0].rank < ranked[1].rank) return ranked[0].hit.def;
	return ranked.filter(r => r.rank === ranked[0].rank).slice(0, CHOICES).map(r => r.hit.def);
}

type Wanted = { value: unknown } | { error: string };

function rangeError(def: SettingDef): Wanted {
	const { min, max, format: show = String } = def.range!;
	return { error: format.settingRange({ min: show(min), max: show(max) }) };
}

function noChoice(def: SettingDef): Wanted {
	const labels = def.options?.map(o => o.label) ?? [copy.on, copy.off];
	return { error: format.settingNoChoice({ choices: new Intl.ListFormat(lang, { type: 'disjunction' }).format(labels) }) };
}

/** 言われた値を、保存する値にする。値を言っていなければ undefined（今の値を答える） */
function wantedOf(def: SettingDef, on: boolean | undefined, said: Intent['value']): Wanted | undefined {
	if (on != null) {
		if (def.kind === 'switch') return { value: on };
		if (def.quick != null) return { value: on ? def.quick.on : def.quick.off };
		return def.kind === 'range' ? rangeError(def) : noChoice(def);
	}
	if (said == null) return undefined;
	const text = plain(String(said));
	if (def.kind === 'switch') return onWords.test(text) ? { value: true } : offWords.test(text) ? { value: false } : noChoice(def);
	if (def.options != null) {
		const exact = def.options.find(o => plain(o.label) === text);
		const near = def.options.filter(o => plain(o.label).includes(text) || text.includes(plain(o.label)));
		const option = exact ?? (near.length === 1 ? near[0] : undefined);
		return option == null ? noChoice(def) : { value: option.value };
	}
	if (def.kind === 'range' && def.range != null) {
		const match = text.match(/^(-?\d+(?:\.\d+)?)(%)?/u);
		if (match == null) return rangeError(def);
		const { min, max, step } = def.range;
		// 0〜1 の割合は「50%」で言われることが多い
		const value = Number(match[1]) / (match[2] != null && max <= 1 ? 100 : 1);
		if (!(value >= min && value <= max)) return rangeError(def);
		return { value: Number((Math.round((value - min) / step) * step + min).toFixed(6)) };
	}
	return undefined;
}

async function save(def: SettingDef, value: unknown, host: SettingHost): Promise<void> {
	if (host.changer != null) return host.changer.change(def, value);
	await def.store!.set(value);
	finishSetting(def, value);
}

/** 名前で探した項目の、場所つきのリンク（「…の設定を探して」）。出していない項目は入れない */
export async function settingLinks(query: string, limit: number): Promise<Link[]> {
	await prepareSettingSearch().catch(() => undefined);
	return rankSettings(query, limit).map(({ hit: { def } }) => ({ ...linkOf(def), label: [def.label, placeOf(def)].filter(Boolean).join(' · ') }));
}

export async function resolveSetting(d: Intent, ctx: ResolveContext, host: SettingHost = ctx.settingHost ?? {}): Promise<Resolution> {
	if (d.misskeyTheme) {
		if (themeMoved.value) return result(copy.settingMisskeyTheme, { links: [{ label: settingDefs.get('themeInstall')?.label ?? i18n.ts.settings, path: '/settings/look/theme?open=themeInstall' }] });
		const source = settingDefs.get('themeSource');
		return result(copy.settingOpenHere, { links: source == null ? [searchLink()] : [linkOf(source)] });
	}
	if (d.key == null && !d.query?.trim()) return ask(copy.whatSetting, 'query');
	// かなの読み替えが無くても、元の字で探せる
	await prepareSettingSearch().catch(() => undefined);

	let def: SettingDef;
	let on = d.on;
	// 別名に当たる言い方（「動きを減らす」など）は、その項目と向きで決める。当たらなければ、言い方の向きで名前を探す
	const phrased = d.phrase != null && d.key == null ? byPhrase(d.phrase) : undefined;
	if (phrased != null) {
		({ def, on } = phrased);
	} else {
		const found = find(d);
		if (found == null) return result(copy.noMatch, { links: [searchLink()] });
		if (Array.isArray(found)) {
			return ask(copy.settingWhich, undefined, found.map(item => ({ label: [item.label, placeOf(item)].filter(Boolean).join(' · '), patch: { key: item.key } })));
		}
		def = found;
	}

	const links = [linkOf(def)];
	if (!isSettingShown(def)) return result(copy.settingUnavailable, { links });
	// 確かめの画面を出す項目（caution の物を除く）と、値を書かない項目は、設定画面で
	if (def.store == null || (!changeable.has(def.kind) && def.quick == null) || (def.confirm != null && def.caution == null)) return result(copy.settingOpenHere, { links });
	if (def.federated != null && !(host.changer != null && host.staged)) return result(copy.settingFederated, { links });
	if (!canChangeSetting(def)) return result(def.reason?.() ?? copy.settingLocked, { links });

	const store = def.store;
	const read = (): unknown => host.changer != null ? host.changer.valueOf(def) : store.get();
	const current = read();
	const wanted = d.list ? undefined : wantedOf(def, on, d.value);
	if (wanted == null) return result(i18n.ts.settings, { links, table: detail([[def.label, nameOf(def, current)]]) });
	if ('error' in wanted) return result(wanted.error, { links });
	const next = wanted.value;
	const locked = def.locked?.(next);
	if (locked != null) return result(locked, { links });
	if (isSame(current, next)) return result(copy.noChanges, { links });

	const owner = $i?.id;
	const fields: [string, string, string][] = [[def.label, nameOf(def, current), nameOf(def, next)]];
	const views = report(i18n.ts.settings, 'configure', def.label, fields, links);
	const caution = def.caution != null && next !== false;
	if (caution) views.preview.text += '\n' + def.caution!.join('\n');
	// ほかのサーバーに送る項目は「反映」の帯にためるだけなので、「変更しました」とは言わない
	if (def.federated != null) views.answer.text = copy.settingStaged;
	return mutation('setting.configure', { key: def.key, value: next }, views.preview, async () => {
		if ($i?.id !== owner || !isSame(read(), current)) throw invalidated();
		const restore = def.federated == null && host.changer == null ? store.snapshot() : null;
		await save(def, next, host);
		// 変更の受け口は失敗を知らせに出して値を戻すので、値で確かめる
		if (!isSame(read(), next)) throw new Error('Setting was not saved');
		recordRecent(def.key);
		const undo = settingUndo(def.key, def.label, fields, () => isSame(read(), next), async () => {
			if (restore == null) return save(def, current, host);
			await restore();
			finishSetting(def, current);
		}, links);
		return { id: def.key, answer: views.answer, undo };
	}, { confirm: caution });
}
