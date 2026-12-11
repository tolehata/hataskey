/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Endpoints } from 'cherrypick-js';
import { i18n } from '@/i18n.js';
import { versatileLang } from '@/utility/intl-const.js';

const copy = i18n.ts._hata._hatask._support;
type LocalizedPolicy = { name: string; description: string; unit?: string; unitSingular?: string; enabledLabel?: string; disabledLabel?: string; headingFirst?: string; headingSecond?: string };

function localizedPolicy(key: string): LocalizedPolicy | undefined {
	return (copy._policies as Record<string, LocalizedPolicy>)[key];
}

/** サーバーが既定で保存する感謝バナーの見出し。この値のときだけ、表示する言語の既定の見出し（defaultBannerFirst / Second）に置き換える。 */
export const SUPPORT_DEFAULT_BANNER_TITLE = 'ご支援ありがとうございます！';

/** サーバーが既定で保存する感謝バナーの本文（backend の defaultHataskSupportSettings と同じ）。 */
export const SUPPORT_DEFAULT_BANNER_MESSAGE = 'みなさんのご支援が、\nサーバーの運営を支えています。\nいつもこの場所を大切にしてくださり、\nありがとうございます';

/** 感謝バナーの本文。サーバーの既定のままなら表示する言語の既定の本文にし、運営が書いた本文はそのまま出す。 */
export function supportBannerMessage(message: string): string {
	return message === SUPPORT_DEFAULT_BANNER_MESSAGE ? copy.defaultBannerMessage : message;
}

/** Display metadata only. Effective permissions always come from the server. */
export const SUPPORT_POLICIES = [
	{ key: 'driveCapacityMb', name: 'ドライブ容量', icon: 'cloud', type: 'capacity', description: '画像や動画、ファイルを保存できる容量が増えます' },
	{ key: 'canMakePrivateChannel', name: 'プライベートチャンネル', icon: 'lock', type: 'boolean', enabledLabel: '作成できます', disabledLabel: '作成できません', description: '参加者を限定したチャンネルを作成できます' },
	{ key: 'hataSideStudioProfileLimit', name: 'HataSideStudio', icon: 'layout-sidebar-left-expand', type: 'count', unit: '件', description: '保存できるサイドメニューのレイアウトが増えます' },
	{ key: 'favoriteFolderLimit', name: 'お気に入りフォルダ', icon: 'folders', type: 'count', unit: '個', description: 'お気に入りを整理できるフォルダ数が増えます。\n親フォルダと子フォルダを合わせた上限です' },
	{ key: 'canCreateFavoriteSubfolders', name: 'お気に入りの子フォルダ', icon: 'folder-plus', type: 'boolean', enabledLabel: '作成できます', disabledLabel: '作成できません', description: 'お気に入りフォルダの中に子フォルダを作成できます。\n親・子の最大2階層まで整理できます' },
	{ key: 'avatarDecorationLimit', name: 'アバターデコレーション', icon: 'sparkles', type: 'count', unit: '個', description: 'アバターに同時に付けられる飾りが増えます' },
	{ key: 'emojiRequestLimit', name: '絵文字の申請可能数', icon: 'mood-smile', type: 'count', unit: '件 / 7日', description: '直近7日間のカスタム絵文字申請数の上限が増えます' },
	{ key: 'hatadyBookLimit', name: 'Hatadyの本棚', icon: 'books', type: 'count', unit: '冊', description: '本棚に登録できる本の上限が増えます' },
	{ key: 'canUseHatadySync', name: 'Hatadyの端末間データ同期', icon: 'devices', type: 'boolean', enabledLabel: '同期できます', disabledLabel: '同期できません', description: 'Hatadyの表示設定などを、\n同じアカウントの端末間で共有できます' },
	{ key: 'canUseNoteCharm', name: 'ノートチャーム', icon: 'sparkles', type: 'boolean', enabledLabel: '利用できます', disabledLabel: '利用できません', description: 'ノートの外枠に、自分のキャラクターを1体飾れます。デッキ・UI Sでは利用できません。' },
	{ key: 'canUseMascot', name: 'マスコット機能', icon: 'mood-smile', type: 'boolean', enabledLabel: '利用できます', disabledLabel: '利用できません', description: '好きな画像でマスコットを表示し、\n表情やセリフを設定できます' },
	{ key: 'mascotMaxExpressions', name: 'マスコットの最大表情数', icon: 'mood-smile', type: 'count', unit: '表情 / キャラクター', description: '1キャラクターあたりに登録できる、\n通常の表情の上限が増えます' },
	{ key: 'mascotMaxPhrases', name: 'マスコットの最大文言数', icon: 'message-circle', type: 'count', unit: '件 / キャラクター', description: '1キャラクターあたりに登録できる、\n通常のセリフの上限が増えます。表情ごとの上限ではありません' },
	{ key: 'mascotMaxCharacters', name: 'マスコットの最大キャラクター数', icon: 'users', type: 'count', unit: '体', description: '登録して切り替えられる、\nマスコットキャラクターの総数が増えます' },
	// 2F 書斎の方針。文言は日本語を直書きせず言語ファイル（_hata._hatask._support._policies）から引く
	{ key: 'canUseHatabonfireUpperFloor', get name() { return copy._policies.canUseHatabonfireUpperFloor.name; }, icon: 'elevator', type: 'boolean', get enabledLabel() { return copy._policies.canUseHatabonfireUpperFloor.enabledLabel; }, get disabledLabel() { return copy._policies.canUseHatabonfireUpperFloor.disabledLabel; }, get description() { return copy._policies.canUseHatabonfireUpperFloor.description; } },
	{ key: 'rateLimitFactor', name: 'APIの利用制限', icon: 'gauge', type: 'rate', description: '一般APIの回数上限・最短間隔が緩和されます。機能ごとの専用制限は別に適用されます' },
] as const;

export type SupportPolicyKey = typeof SUPPORT_POLICIES[number]['key'];
export type SupportPolicyDefinition = typeof SUPPORT_POLICIES[number];

/** Narrow, generated display-only API projection; never grants permissions. */
export type SupportSnapshot = Endpoints['hatask/support/show']['res']['benefits'][number]['current'];

export function supportPolicyDefinition(key: string): SupportPolicyDefinition | undefined {
	return SUPPORT_POLICIES.find(policy => policy.key === key);
}

/** Translate only known server defaults; preserve administrator-authored copy. */
export function supportPolicyDisplay(key: string, title: string, description: string): { title: string; description: string } {
	const definition = supportPolicyDefinition(key);
	const localized = localizedPolicy(key);
	return {
		title: definition && localized && title === definition.name ? localized.name : title,
		description: definition && localized && description === definition.description ? localized.description : description,
	};
}

export function formatSupportSnapshot(key: string, snapshot: SupportSnapshot | null | undefined, _baseline?: SupportSnapshot | null): string {
	const parts = supportSnapshotParts(key, snapshot);
	return parts.unit ? `${parts.value} ${parts.unit}` : parts.value;
}

/** 数の値を数字と単位に分ける（カードで数字を大きく、単位を小さく出すため）。字の値は unit を持たない。 */
export type SupportSnapshotParts = { value: string; unit: string | null };

export function supportSnapshotParts(key: string, snapshot: SupportSnapshot | null | undefined): SupportSnapshotParts {
	const text = (value: string): SupportSnapshotParts => ({ value, unit: null });
	const policy = supportPolicyDefinition(key);
	if (!policy || !snapshot) return text(copy.unset);
	if (snapshot.unlimited && policy.type === 'rate') return text(copy.rateExempt);
	const value = snapshot.value;
	if (policy.type === 'boolean') return text(typeof value !== 'boolean' ? copy.unset : value ? (localizedPolicy(key)?.enabledLabel ?? policy.enabledLabel) : (localizedPolicy(key)?.disabledLabel ?? policy.disabledLabel));
	if (typeof value !== 'number' || !Number.isFinite(value)) return text(copy.unset);
	if (policy.type === 'capacity') return value >= 1024 ? { value: number(value / 1024), unit: 'GB' } : { value: number(value), unit: 'MB' };
	if (policy.type === 'rate') {
		if (value <= 0) return text(copy.rateExempt);
		const multiplier = snapshot.rateMultiplier;
		if (multiplier == null || !Number.isFinite(multiplier) || multiplier <= 0) return text(i18n.tsx._hata._hatask._support.configuredValue({ value: number(value) }));
		return text(multiplier === 1 ? copy.standardLimit : i18n.tsx._hata._hatask._support.rateMultiplier({ value: number(multiplier) }));
	}
	const localized = localizedPolicy(key);
	return { value: number(value), unit: value === 1 ? (localized?.unitSingular ?? localized?.unit ?? policy.unit) : (localized?.unit ?? policy.unit) };
}

function number(value: number): string {
	return value.toLocaleString(versatileLang, { maximumFractionDigits: 2 });
}

export function supportSnapshotCondition(snapshot: SupportSnapshot | null | undefined): string | null {
	return snapshot?.condition === 'mascotUnavailable' ? copy.mascotUnavailable : null;
}

export function supportBenefitHeading(key: string, title: string): readonly string[] {
	const breaks: Partial<Record<SupportPolicyKey, readonly string[]>> = {
		canMakePrivateChannel: ['プライベート', 'チャンネル'],
		favoriteFolderLimit: ['お気に入り', 'フォルダ'],
		canCreateFavoriteSubfolders: ['お気に入りの', '子フォルダ'],
		avatarDecorationLimit: ['アバター', 'デコレーション'],
		mascotMaxPhrases: ['マスコットの', '最大文言数'],
		mascotMaxCharacters: ['マスコットの', '最大キャラクター数'],
	};
	if (title !== supportPolicyDefinition(key)?.name) return [title];
	const localized = localizedPolicy(key);
	if (localized?.headingFirst && localized.headingSecond) return [localized.headingFirst, localized.headingSecond];
	return localized ? [localized.name] : (breaks[key as SupportPolicyKey] ?? [title]);
}

/** Conservative sizing budget for the existing Japanese and Latin fonts. */
export function supportTextWidthBudget(text: string): number {
	return Array.from(text).reduce((width, char) => width + (/\s/u.test(char) ? 0.45 : char.charCodeAt(0) < 128 ? 0.85 : 1.2), 0.5);
}

export function supportHttpsUrl(value: string | null | undefined): string | null {
	if (!value?.trim()) return null;
	try {
		const parsed = new URL(value);
		return parsed.protocol === 'https:' && !parsed.username && !parsed.password ? parsed.href : null;
	} catch {
		return null;
	}
}

/** Only reveal the tail after three complete cards; retain shadow gutters. */
export function supportDisclosureHeights(gridHeight: number, thirdCardBottom: number, gutter = 32): { expanded: number; collapsed: number } {
	const expanded = Math.max(0, Math.ceil(gridHeight + gutter));
	return { expanded, collapsed: Math.min(expanded, Math.max(0, Math.ceil(thirdCardBottom + gutter)) + 12 + 64) };
}
