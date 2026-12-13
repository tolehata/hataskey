/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 投稿フォーム（MkPostForm）のコンカレントへの同時投稿の切り替え。
// 入っているか・送り先・送るかの判定（plan）・「…」のメニューの項目をここに持ち、フォームは呼ぶだけにする。
// 同時投稿そのものの待ちと送り直し・トーストは crosspost-queue.ts が行うので、ここでは出さない。
import { computed, ref, watch } from 'vue';
import type { Ref } from 'vue';
import * as Misskey from 'cherrypick-js';
import { planConcrntCrosspost } from './crosspost.js';
import type { ConcrntCrosspostPlan, ConcrntCrosspostSource } from './crosspost.js';
import { startConcrntCrosspost } from './crosspost-queue.js';
import { concrntListState, concrntSelectedList, refreshConcrntLists } from './composer.js';
import { hasConcrntConsent } from './consent.js';
import { concrntState, updateConcrntPreferences } from './runtime.js';
import type { ConcrntCrosspostTarget } from './types.js';
import type { MenuItem } from '@/types/menu.js';
import { customEmojisMap } from '@/custom-emojis.js';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';
const copy = i18n.ts._hata._concrnt._crosspost;
const copyX = i18n.tsx._hata._concrnt._crosspost;
const composerCopy = i18n.ts._hata._concrnt._composer;
const composerCopyX = i18n.tsx._hata._concrnt._composer;

export type { ConcrntCrosspostTarget };

/** 開いたときの送り先。CTL で開いているリストの既定（無ければ、プロフィールの設定のホームだけ）。 */
export function defaultConcrntCrosspostTarget(): ConcrntCrosspostTarget {
	const list = concrntSelectedList.value;
	const profiles = concrntState.profiles;
	const own = (id: string | undefined) => id != null && (profiles.length === 0 || profiles.some(profile => profile.id === id));
	return {
		profile: list && own(list.defaultProfile) ? list.defaultProfile! : concrntState.settings.profile,
		postHome: list ? list.defaultPostHome !== false : true,
		destinations: list ? [...(list.defaultPostTimelines ?? [])] : [],
	};
}

/** 送り先の字（concrntDestinationLabel と同じ書き方。ただし下書きでなく渡された送り先から作る）。 */
export function concrntCrosspostTargetLabel(target: ConcrntCrosspostTarget): string {
	const count = target.destinations.length;
	if (target.postHome) return count ? composerCopyX.homeAndCount({ count }) : composerCopy.home;
	return count ? composerCopyX.count({ count }) : composerCopy.unselected;
}

const emojiNames = { has: (name: string) => customEmojisMap.has(name) } as ReadonlySet<string>;

export interface ConcrntCrosspostFormOptions {
	/** 今のフォームの内容。plan を作るのに使う。 */
	source: () => ConcrntCrosspostSource;
	/** 編集・外部アカウントでの投稿・見本のフォームでは false（そのときは何も出さず、送らない）。 */
	eligible: () => boolean;
}

export function useConcrntCrosspostForm(options: ConcrntCrosspostFormOptions) {
	/** 連携していて、使うことに同意していて、CTL を使う設定のとき。ほかは項目も印も出さない。 */
	const available = computed(() => options.eligible() && concrntState.connection != null && concrntState.settings.enabled && hasConcrntConsent());
	const crosspost = ref(concrntState.settings.crosspostAlways === true);
	const target = ref<ConcrntCrosspostTarget>(defaultConcrntCrosspostTarget());
	let touched = false;

	const on = computed(() => available.value && crosspost.value);
	const plan = computed<ConcrntCrosspostPlan | null>(() => on.value ? planConcrntCrosspost(options.source(), emojiNames) : null);
	const noDestination = computed(() => plan.value?.send === true && !target.value.postHome && target.value.destinations.length === 0);
	const blocked = computed(() => on.value && (plan.value?.send === false || noDestination.value));
	const offline = computed(() => on.value && concrntState.status !== 'connected');
	const label = computed(() => concrntCrosspostTargetLabel(target.value));

	// 送り先を自分で選んでいない間は、リストの一覧が読めた・CTL のリストが変わったときに既定を取り直す。
	watch(() => [concrntListState.ready, concrntListState.uri, concrntState.settings.profile], () => {
		if (!touched) target.value = defaultConcrntCrosspostTarget();
	});
	watch(on, (value) => {
		if (value && !concrntListState.ready && !concrntListState.loading) void refreshConcrntLists();
	}, { immediate: true });

	/** 投稿し終えたあと（フォームを空にするとき）。入れ方も送り先の選びも、開いたときの既定に戻す。 */
	function reset(): void {
		touched = false;
		crosspost.value = concrntState.settings.crosspostAlways === true;
		target.value = defaultConcrntCrosspostTarget();
	}

	function toggle(): void {
		crosspost.value = !crosspost.value;
	}

	function chooseTarget(next: ConcrntCrosspostTarget): void {
		touched = true;
		target.value = { profile: next.profile, postHome: next.postHome, destinations: [...next.destinations] };
	}

	/** 送り先の選び（modelValue 付きなので、CTL の投稿欄の下書きは変わらない）。 */
	async function openPicker(anchorElement?: HTMLElement | null): Promise<void> {
		const { default: ConcrntDestinationPicker } = await import('@/components/concrnt/ConcrntDestinationPicker.vue');
		const { dispose } = os.popup(ConcrntDestinationPicker, {
			modelValue: target,
			anchorElement: anchorElement ?? null,
		}, {
			'update:modelValue': chooseTarget,
			closed: () => dispose(),
		} as never);
	}

	const alwaysRef = computed<boolean>({
		get: () => concrntState.settings.crosspostAlways === true,
		set: (value) => {
			// 接続は止めない軽い保存。失敗したら知らせる（スイッチは保存された値のまま）。
			void updateConcrntPreferences({ crosspostAlways: value }).catch(() => { os.toast(copy.saveFailed); });
		},
	});
	const destinationText = computed(() => copyX.destination({ label: label.value }));

	/** 「…」のメニューの項目（連携していないときは空）。先頭の区切りも含む。 */
	function menuItems(anchor?: () => HTMLElement | null | undefined): MenuItem[] {
		if (!available.value) return [];
		return [{ type: 'divider' }, {
			type: 'switch',
			icon: 'ti ti-send',
			text: copy.switchLabel,
			ref: crosspost,
		}, {
			type: 'button',
			icon: 'ti ti-users',
			text: destinationText,
			action: () => { void openPicker(anchor?.()); },
		}, {
			type: 'switch',
			icon: 'ti ti-pin',
			text: copy.alwaysLabel,
			ref: alwaysRef as unknown as Ref<boolean>,
		}] as MenuItem[];
	}

	/**
	 * 投稿を送る直前の中身（plan）を、送る内容として固める。入っていない・送らない判定・送り先が無いときは null。
	 * 編集・外部アカウント・見本・待ちの無いフォームは eligible が false なので null。
	 */
	function snapshot(source: ConcrntCrosspostSource): { plan: Extract<ConcrntCrosspostPlan, { send: true }>; target: ConcrntCrosspostTarget } | null {
		if (!on.value) return null;
		const decided = planConcrntCrosspost(source, emojiNames);
		if (!decided.send) return null;
		if (!target.value.postHome && target.value.destinations.length === 0) return null;
		return { plan: decided, target: { profile: target.value.profile, postHome: target.value.postHome, destinations: [...target.value.destinations] } };
	}

	/** Hataskey のノートが作れたあとに 1 回だけ呼ぶ。失敗しても投稿の完了は止めない（トーストは待ちの仕組みが出す）。 */
	function start(note: Misskey.entities.Note, prepared: NonNullable<ReturnType<typeof snapshot>>): void {
		void startConcrntCrosspost(note, prepared.plan, prepared.target).catch(() => {});
	}

	return { reset, available, crosspost, target, on, plan, noDestination, blocked, offline, label, toggle, chooseTarget, openPicker, menuItems, snapshot, start };
}
