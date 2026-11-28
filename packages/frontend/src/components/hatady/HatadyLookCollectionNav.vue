<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-26 段階8d): Hatady の PC のコレクションのタブの、ナビの2段目（キャンバス HatadyPC の isCollection の hd-ctx）。
左＝コレクションの範囲（メニュー）、まんなか＝作品の種類、右＝状態（種類ごとのチップ。すべてのときは選ぶと種類も切り替わる）・絞り込みと並び順。
状態の名前・並び順の項目・詳細な絞り込みは今の Hatady と同じ（値はページが持つ）。
-->
<template>
<div :class="$style.ctx">
	<div :class="$style.side">
		<button type="button" data-hdl-pop-trigger :class="$style.ctxBtn" :data-on="pop.open.value === 'scope' || scope !== 'mine'" :aria-label="`コレクションの範囲：${scopeDef.label}`" title="コレクションの範囲" aria-haspopup="menu" :aria-expanded="pop.open.value === 'scope'" @click="pop.toggle('scope')"><HatadyIcon :name="scopeDef.icon" :size="20"/><span v-if="scope !== 'mine'" :class="$style.dot" aria-hidden="true"></span></button>
	</div>
	<div role="radiogroup" aria-label="作品の種類" :class="$style.group">
		<button v-for="item in KINDS" :key="item.id" type="button" role="radio" :class="$style.seg" :aria-checked="item.id === kind" :aria-label="item.label" :title="item.label" @click="pop.close(); emit('update:kind', item.id)"><HatadyIcon :name="item.icon" :size="19"/><HataTabLabel :on="item.id === kind" :gap="6">{{ item.label }}</HataTabLabel></button>
	</div>
	<div :class="[$style.side, $style.sideRight]">
		<button type="button" data-hdl-pop-trigger :class="$style.ctxBtn" :data-on="pop.open.value === 'status' || !!status" :aria-label="`状態：${status ? `${kindDef.label} · ${statusName(kind, status)}` : 'すべて'}`" title="状態" aria-haspopup="dialog" :aria-expanded="pop.open.value === 'status'" @click="pop.toggle('status')"><HatadyIcon name="progress" :size="20"/><span v-if="status" :class="$style.dot" aria-hidden="true"></span></button>
		<button type="button" data-hdl-pop-trigger :class="$style.ctxBtn" :data-on="pop.open.value === 'filter' || favorites || recommended" aria-label="絞り込みと並び順" title="絞り込みと並び順" aria-haspopup="dialog" :aria-expanded="pop.open.value === 'filter'" @click="pop.toggle('filter')"><HatadyIcon name="adjust" :size="20"/><span v-if="favorites || recommended" :class="$style.dot" aria-hidden="true"></span></button>
	</div>
</div>
<Teleport v-if="popTarget" :to="popTarget">
	<div v-if="pop.open.value === 'scope'" data-hdl-pop role="menu" aria-label="コレクションの範囲" :class="[$style.pop, $style.popLeft]" style="width: 220px">
		<button v-for="option in scopes" :key="option.value" type="button" role="menuitemradio" :class="$style.menuRow" :aria-checked="option.value === scope" @click="pop.close(); emit('update:scope', option.value)"><HatadyIcon :name="option.icon" :size="17"/>{{ option.label }}<svg :class="$style.check" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg></button>
	</div>
	<section v-if="pop.open.value === 'status'" data-hdl-pop role="dialog" aria-label="状態" :class="[$style.pop, $style.popRight]" style="width: 320px; padding: 14px; gap: 10px">
		<button type="button" role="radio" :class="[$style.chip, $style.chipQuiet]" style="align-self: flex-start" :aria-checked="!status" @click="pop.close(); emit('pickStatus', kind, '')">すべての状態</button>
		<div v-for="group in statusGroups" :key="group.kind" role="radiogroup" :aria-label="`${group.label}の状態`" :class="$style.statusGroup">
			<span aria-hidden="true" :class="$style.statusHead"><HatadyIcon :name="group.icon" :size="15" :stroke="2"/>{{ group.label }}</span>
			<div :class="$style.chips"><button v-for="item in group.items" :key="item.value" type="button" role="radio" :class="[$style.chip, $style.chipQuiet]" :aria-checked="kind === group.kind && status === item.value" @click="pop.close(); emit('pickStatus', group.kind, item.value)">{{ item.label }}</button></div>
		</div>
	</section>
	<section v-if="pop.open.value === 'filter'" data-hdl-pop role="dialog" aria-label="絞り込みと並び順" :class="[$style.pop, $style.popRight]" style="width: 380px; padding: 14px; gap: 10px">
		<label :class="$style.search"><HatadyIcon name="search" :size="18"/><input type="search" aria-label="検索" placeholder="タイトルや制作者を検索" :value="query" @input="emit('update:query', ($event.target as HTMLInputElement).value)"></label>
		<h3 :class="$style.popHead">絞り込み</h3>
		<div :class="$style.switches">
			<button type="button" role="switch" :class="$style.menuRow" :aria-checked="favorites" data-switch @click="emit('update:favorites', !favorites)"><HatadyIcon name="star" :size="17" fill :class="$style.accentIcon"/><span :class="$style.grow">お気に入り</span><span aria-hidden="true" :class="$style.track" :data-on="favorites"><span></span></span></button>
			<button type="button" role="switch" :class="$style.menuRow" :aria-checked="recommended" data-switch @click="emit('update:recommended', !recommended)"><HatadyIcon name="thumbUp" :size="17" :stroke="2" :class="$style.accentIcon"/><span :class="$style.grow">おすすめ</span><span aria-hidden="true" :class="$style.track" :data-on="recommended"><span></span></span></button>
		</div>
		<h3 :class="$style.popHead">並び順</h3>
		<div role="radiogroup" aria-label="並び順" :class="$style.chips"><button v-for="item in sorts" :key="item.value" type="button" role="radio" :class="[$style.chip, $style.chipQuiet]" :aria-checked="item.value === sort" @click="emit('update:sort', item.value)">{{ item.label }}</button></div>
		<div role="radiogroup" aria-label="並びの向き" :class="$style.orders">
			<button v-for="item in ORDERS" :key="item.label" type="button" role="radio" :aria-checked="item.asc === asc" @click="emit('update:asc', item.asc)"><HatadyIcon :name="item.icon" :size="16"/>{{ item.label }}</button>
		</div>
		<template v-if="kind === 'movie' || kind === 'game'">
			<h3 :class="$style.popHead">詳細な絞り込み</h3>
			<div v-if="kind === 'movie'" :class="$style.adv">
				<label>洋画・邦画<select :class="$style.field" :value="filters.origin ?? ''" @change="setFilter('origin', ($event.target as HTMLSelectElement).value)"><option value="">すべて</option><option value="domestic">邦画</option><option value="foreign">洋画</option><option value="co_production">共同製作</option><option value="other">その他</option></select></label>
				<label>鑑賞方法<select :class="$style.field" :value="filters.viewingMode ?? ''" @change="setFilter('viewingMode', ($event.target as HTMLSelectElement).value)"><option value="">すべて</option><option value="original">オリジナル音声</option><option value="subtitled">字幕</option><option value="dubbed">吹替</option></select></label>
				<label>おすすめに表示<select :class="$style.field" :value="filters.isRecommended == null ? '' : String(filters.isRecommended)" @change="setFilter('isRecommended', ($event.target as HTMLSelectElement).value === '' ? null : ($event.target as HTMLSelectElement).value === 'true')"><option value="">すべて</option><option value="true">おすすめのみ</option><option value="false">おすすめ以外</option></select></label>
				<label>おすすめ度の下限<select :class="$style.field" :value="filters.minRecommendation == null ? '' : String(filters.minRecommendation)" @change="setFilter('minRecommendation', ($event.target as HTMLSelectElement).value === '' ? null : Number(($event.target as HTMLSelectElement).value))"><option value="">すべて</option><option v-for="score in 10" :key="score" :value="String(score)">{{ (score / 2).toFixed(1) }} / 5</option></select></label>
			</div>
			<div v-else :class="$style.adv">
				<label>記録の種類<select :class="$style.field" :value="filters.sessionKind ?? ''" @change="setFilter('sessionKind', ($event.target as HTMLSelectElement).value)"><option value="">すべて</option><option v-for="type in sessionKinds" :key="type.value" :value="type.value">{{ type.label }}</option></select></label>
				<label>結果<select :class="$style.field" :value="filters.result ?? ''" @change="setFilter('result', ($event.target as HTMLSelectElement).value)"><option value="">すべて</option><option value="win">勝ち</option><option value="loss">負け</option><option value="draw">引き分け</option><option value="cleared">クリア</option><option value="failed">失敗</option><option value="retired">中断</option></select></label>
				<label>武器・装備<input maxlength="512" :class="$style.field" :value="filters.weapon ?? ''" @input="setFilter('weapon', ($event.target as HTMLInputElement).value)"></label>
				<label>ランク<input maxlength="512" :class="$style.field" :value="filters.rank ?? ''" @input="setFilter('rank', ($event.target as HTMLInputElement).value)"></label>
				<label>ルート<input maxlength="512" :class="$style.field" :value="filters.route ?? ''" @input="setFilter('route', ($event.target as HTMLInputElement).value)"></label>
				<span></span>
				<label>記録日（開始）<input type="date" :class="$style.field" :value="filters.since ?? ''" @input="setFilter('since', ($event.target as HTMLInputElement).value)"></label>
				<label>記録日（終了）<input type="date" :class="$style.field" :value="filters.until ?? ''" @input="setFilter('until', ($event.target as HTMLInputElement).value)"></label>
			</div>
			<div :class="$style.advActions"><button type="button" :class="$style.ghost" @click="emit('resetFilters')">条件を解除</button><button type="button" :class="$style.solid" @click="pop.close(); emit('applyFilters')">条件を適用</button></div>
		</template>
	</section>
</Teleport>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import HatadyIcon from '@/components/hatady/HatadyIcon.vue';
import HataTabLabel from '@/components/hatagoes/HataTabLabel.vue';
import type { HatadyIconName } from '@/utility/hatady-look-icons.js';
import type { HatadyMediaAdvancedFilters } from '@/utility/hatady-media.js';
import { HATADY_LOOK_COLLECTION_STATUS, hatadyLookStatusName } from '@/utility/hatady-look.js';
import { useHatadyLookPop } from '@/utility/hatady-look-pop.js';

const props = defineProps<{
	scope: string;
	scopeOptions: readonly { value: string; label: string }[];
	kind: string;
	status: string;
	favorites: boolean;
	recommended: boolean;
	sort: string;
	asc: boolean;
	query: string;
	filters: HatadyMediaAdvancedFilters;
	sessionKinds: readonly { value: string; label: string }[];
	popTarget: HTMLElement | null;
}>();
const emit = defineEmits<{
	'update:scope': [value: string];
	'update:kind': [value: string];
	pickStatus: [kind: string, status: string];
	'update:favorites': [value: boolean];
	'update:recommended': [value: boolean];
	'update:sort': [value: string];
	'update:asc': [value: boolean];
	'update:query': [value: string];
	'update:filters': [value: HatadyMediaAdvancedFilters];
	applyFilters: [];
	resetFilters: [];
}>();

const pop = useHatadyLookPop<'scope' | 'status' | 'filter'>();
/** 作品の種類（ボードの CL_KINDS） */
const KINDS: readonly { id: string; label: string; icon: HatadyIconName }[] = [
	{ id: 'all', label: 'すべて', icon: 'grid' },
	{ id: 'book', label: '本', icon: 'book' },
	{ id: 'movie', label: '映画', icon: 'movie' },
	{ id: 'game', label: 'ゲーム', icon: 'game' },
	{ id: 'work', label: '作業', icon: 'briefcase' },
];
const ORDERS: readonly { asc: boolean; label: string; icon: HatadyIconName }[] = [{ asc: false, label: '降順', icon: 'sortDesc' }, { asc: true, label: '昇順', icon: 'sortAsc' }];
const SCOPE_ICONS: Record<string, HatadyIconName> = { mine: 'profile', recent: 'users', following: 'userCheck', all: 'shield' };
const scopes = computed(() => props.scopeOptions.map(option => ({ ...option, icon: SCOPE_ICONS[option.value] ?? 'records' })));
const scopeDef = computed(() => scopes.value.find(option => option.value === props.scope) ?? scopes.value[0]);
const kindDef = computed(() => KINDS.find(item => item.id === props.kind) ?? KINDS[0]);
const statusName = hatadyLookStatusName;
/** 状態：種類を選んでいるときはその種類だけ。すべてのときは種類ごとに並べる */
const statusGroups = computed(() => (props.kind === 'all' ? ['book', 'movie', 'game', 'work'] : [props.kind]).map(kind => {
	const def = KINDS.find(item => item.id === kind)!;
	return { kind, label: def.label, icon: def.icon, items: HATADY_LOOK_COLLECTION_STATUS[kind] ?? [] };
}));
/** 並び順の項目は今の Hatady と同じ（読了日は本、公開・発売日は映画とゲーム、おすすめ度は映画だけ） */
const sorts = computed(() => [
	{ value: 'updatedAt', label: '最近更新' },
	{ value: 'title', label: 'タイトル' },
	...(props.kind === 'book' ? [{ value: 'finishedAt', label: '読了日' }] : props.kind === 'movie' ? [{ value: 'releaseDate', label: '公開・発売日' }, { value: 'recommendationRating', label: 'おすすめ度' }] : props.kind === 'game' ? [{ value: 'releaseDate', label: '公開・発売日' }] : []),
	{ value: 'status', label: '状態' },
]);

/** 選んだ値は今の Hatady の選択肢の値そのまま（選択欄の値は文字なので、ここで型をそろえる） */
function setFilter(key: keyof HatadyMediaAdvancedFilters, value: string | number | boolean | null): void {
	emit('update:filters', { ...props.filters, [key]: value } as HatadyMediaAdvancedFilters);
}
</script>

<style module src="./hatady-look-nav.module.css"></style>
