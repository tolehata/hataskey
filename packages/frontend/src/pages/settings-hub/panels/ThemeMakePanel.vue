<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
	テーマのカスタマイズ。もとにするテーマ（?from=、?edit= の自分のテーマ、無ければ今のテーマ）の色を替えて、新しいテーマとして保存する。
	見本は iframe の中に描くので、保存するまで親の画面の配色は変わらない（「画面全体で確認」の間だけ、保存せずに当てる）。
-->
<template>
<div v-if="edit != null" :class="$style.root" data-theme-make>
	<div :class="$style.bar">
		<label :class="$style.name">
			<input type="text" :value="edit.name" maxlength="40" :aria-label="copy.name" data-make-name @input="onName">
			<i class="ti ti-pencil" aria-hidden="true"></i>
		</label>
		<span :class="$style.side"><i :class="light ? 'ti ti-sun' : 'ti ti-moon'" aria-hidden="true"></i>{{ light ? i18n.ts.light : i18n.ts.dark }}</span>
		<button type="button" class="_button" :class="$style.try" :aria-pressed="trying" data-make-try @click="trying = !trying"><i class="ti ti-eye" aria-hidden="true"></i>{{ copy.tryOn }}</button>
		<div :class="$style.capsule" role="group">
			<button type="button" class="_button" :disabled="!history.canUndo.value" :aria-label="copy.undo" :title="copy.undo" data-make-undo @click="undo"><i class="ti ti-arrow-back-up" aria-hidden="true"></i></button>
			<button type="button" class="_button" :disabled="!history.canRedo.value" :aria-label="copy.redo" :title="copy.redo" data-make-redo @click="redo"><i class="ti ti-arrow-forward-up" aria-hidden="true"></i></button>
			<button type="button" class="_button" :aria-pressed="codeOpen" :aria-label="copy.code" :title="copy.code" data-make-code @click="toggleCode"><i class="ti ti-code" aria-hidden="true"></i></button>
			<button type="button" class="_button" :aria-label="copy.copyCode" :title="copy.copyCode" @click="copyCode"><i class="ti ti-copy" aria-hidden="true"></i></button>
			<button type="button" class="_button" :aria-label="copy.download" :title="copy.download" @click="download"><i class="ti ti-download" aria-hidden="true"></i></button>
		</div>
		<button type="button" class="_button" :class="$style.primary" :disabled="saving" data-make-save @click="save">{{ copy.save }}</button>
	</div>

	<div :class="$style.left">
		<div role="radiogroup" :aria-label="copy.scenes" :class="$style.segment" :style="{ '--n': SCENES.length, '--i': SCENES.findIndex(s => s.id === scene) }" @keydown="onRadioKey">
			<span :class="$style.knob" aria-hidden="true"></span>
			<button v-for="s in SCENES" :key="s.id" type="button" class="_button" role="radio" :aria-checked="scene === s.id" :tabindex="scene === s.id ? 0 : -1" @click="scene = s.id">{{ s.label }}</button>
		</div>
		<div v-if="!phone" :class="[$style.capsule, $style.devices]" role="group" :aria-label="copy.devices">
			<button v-for="d in DEVICES" :key="d.id" type="button" class="_button" :aria-pressed="device === d.id" :aria-label="d.label" :title="d.label" @click="device = d.id"><i :class="d.icon" aria-hidden="true"></i></button>
		</div>
		<div :class="$style.sample">
			<ThemeSampleFrame :scene="scene" :device="device" :theme="built" :selected="selected" @pick="choose"/>
		</div>
		<p :class="$style.hint">{{ copy.sampleHint }}</p>
	</div>

	<div :class="$style.right">
		<section v-if="codeOpen" :class="$style.card">
			<h3 :class="$style.heading"><i class="ti ti-code" aria-hidden="true"></i>{{ copy.codeTitle }}</h3>
			<input type="text" :class="$style.field" :value="edit.desc" maxlength="200" :placeholder="copy.desc" :aria-label="copy.desc" @input="onDesc">
			<textarea :class="[$style.field, $style.code]" :value="codeText" rows="12" spellcheck="false" :aria-label="copy.codeTitle" data-make-code-text @input="onCodeText"></textarea>
			<p v-if="codeError != null" :class="$style.error" role="alert"><i class="ti ti-alert-triangle" aria-hidden="true"></i>{{ codeError }}</p>
			<button type="button" class="_button" :class="$style.secondary" data-make-code-use @click="useCode">{{ copy.codeUse }}</button>
		</section>

		<section :class="$style.card">
			<h3 :class="$style.heading"><i class="ti ti-palette" aria-hidden="true"></i>{{ copy.colors }}</h3>
			<div :class="$style.mainChips">
				<button v-for="k in MAIN_KEYS" :key="k" type="button" class="_button" :class="$style.chip" :aria-pressed="selected === k" :data-chip="k" @click="choose(k)">
					<i :class="$style.dot" :style="{ background: valueOf(k) }" aria-hidden="true"></i><span>{{ colorName(k) }}</span>
				</button>
			</div>
			<div data-make-picker>
				<ThemeColorPicker :label="colorName(selected)" :value="valueOf(selected)" :swatches="swatches" :auto="canAuto" @input="onPickerInput" @commit="onPickerCommit" @auto="backToAuto"/>
			</div>
			<button type="button" class="_button" :class="$style.more" :aria-expanded="moreOpen" @click="moreOpen = !moreOpen">{{ copy.more }}<i class="ti ti-chevron-down" aria-hidden="true"></i></button>
			<div v-if="moreOpen" :class="$style.moreChips">
				<button v-for="k in MORE_KEYS" :key="k" type="button" class="_button" :class="[$style.chip, $style.row]" :aria-pressed="selected === k" :data-chip="k" @click="choose(k)">
					<i :class="$style.dot" :style="{ background: valueOf(k) }" aria-hidden="true"></i><span>{{ colorName(k) }}</span>
					<i v-if="isAuto(k)" class="ti ti-wand" :title="copy.auto" aria-hidden="true"></i>
				</button>
			</div>
		</section>

		<section :class="$style.card">
			<h3 :class="$style.heading">
				<i class="ti ti-contrast" aria-hidden="true"></i>{{ copy.readability }}
				<button v-if="checks.some(c => c.ratio < 4.5)" type="button" class="_button" :class="[$style.secondary, $style.fix]" @click="fix"><i class="ti ti-wand" aria-hidden="true"></i>{{ copy.fix }}</button>
			</h3>
			<div :class="$style.checks">
				<button v-for="c in checks" :key="c.key" type="button" class="_button" :data-hard="c.ratio < 4.5" :aria-label="readLabel(c)" @click="choose(c.key)">
					<b :style="{ color: c.key === 'onAccent' ? tokens.onAccent : tokens[c.key], background: c.key === 'onAccent' ? tokens.accent : tokens.panel }" aria-hidden="true">{{ i18n.ts._hata._settingsHub._look._sample.glyph }}</b>
					<span aria-hidden="true">{{ copy._read[c.key] }}</span>
					<i :class="c.ratio < 4.5 ? 'ti ti-alert-triangle' : 'ti ti-check'" aria-hidden="true"></i>
				</button>
			</div>
		</section>

		<section :class="$style.card">
			<h3 :class="$style.heading"><i class="ti ti-grid-dots" aria-hidden="true"></i>{{ copy.pattern }}</h3>
			<div role="radiogroup" :aria-label="copy.pattern" :class="$style.patterns" @keydown="onRadioKey">
				<button v-for="p in patterns" :key="p.id" type="button" class="_button" role="radio" :aria-checked="edit.pattern === p.id" :tabindex="edit.pattern === p.id ? 0 : -1" @click="setPattern(p.id)">
					<span :style="{ background: patternBackground(p.id) }" aria-hidden="true"></span>{{ p.label }}
				</button>
			</div>
		</section>

		<section :class="$style.card">
			<h3 :class="$style.heading"><i class="ti ti-brush" aria-hidden="true"></i>{{ copy.base }}</h3>
			<div :class="$style.bases">
				<button v-for="t in bases" :key="t.id" type="button" class="_button" :aria-pressed="edit.from === t.id" @click="rebase(t)">
					<MkThemePreview :theme="t" :class="$style.thumb"/>
					<span>{{ t.name }}</span>
				</button>
			</div>
		</section>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, inject, onActivated, onBeforeUnmount, onDeactivated, ref, shallowRef, watch } from 'vue';
import ThemeSampleFrame from '../sample-frame/ThemeSampleFrame.vue';
import type { SampleDevice, SampleSceneId } from '../sample-frame/scenes/index.js';
import { isThemeMakePath, themeMakeQuery } from './theme-make-route.js';
import { clearThemeMakeDraft, readThemeMakeDraft, writeThemeMakeDraft } from './theme-make-draft.js';
import { useLeaveBlocker } from '../leave-blockers.js';
import { useBeforeUnload } from '../use-before-unload.js';
import type { Theme } from '@/theme.js';
import type { HataLookPattern, HataTheme } from '@/theme/hata-theme.js';
import type { EditKey, ReadabilityCheck, ThemeEdit } from '@/theme/theme-edit.js';
import MkThemePreview from '@/components/MkThemePreview.vue';
import SetLeaveDialog from '@/components/settings-hub/SetLeaveDialog.vue';
import type { LeaveAnswer } from '@/components/settings-hub/SetLeaveDialog.vue';
import ThemeColorPicker from '@/components/settings-hub/ThemeColorPicker.vue';
import { closePanelKey } from '@/components/settings-hub/open-panel.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { prefer } from '@/preferences.js';
import { useRouter } from '@/router.js';
import { store } from '@/store.js';
import { getBuiltinThemes } from '@/theme.js';
import { findHataBuiltinTheme, getHataBuiltinThemes } from '@/theme/hata-builtin-themes.js';
import { hataExtraColors } from '@/theme/hata-misskey.js';
import { hataPatternImage } from '@/theme/hata-pattern.js';
import { isHataTheme } from '@/theme/hata-theme.js';
import { toMovedTheme } from '@/theme/theme-admit.js';
import { effectiveTheme } from '@/theme/theme-defaults.js';
import { buildEditedTheme, createEditHistory, editedTokens, editorSwatches, fixReadability, isLightColor, paint, readabilityChecks, resetToAuto, startEdit } from '@/theme/theme-edit.js';
import { applyCode, editCode, themeAuthor } from '@/theme/theme-edit-code.js';
import { listedThemes, overwriteTheme, saveNewTheme, commitSchemeTheme } from '@/theme/theme-entry.js';
import { themeMoved, themeMovedTrial } from '@/theme/theme-moved.js';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';
import { genId } from '@/utility/id.js';

type Scheme = 'light' | 'dark';

const copy = i18n.ts._hata._settingsHub._theme._make;
const copyX = i18n.tsx._hata._settingsHub._theme._make;

const MAIN_KEYS = ['bg', 'panel', 'text', 'accent'] as const satisfies readonly EditKey[];
const MORE_KEYS = ['panel2', 'line', 'line2', 'sub', 'muted', 'onAccent', 'accentSoft', 'link', 'mention', 'hashtag', 'renote', 'success', 'warn', 'error'] as const satisfies readonly EditKey[];
const SCENES: { id: SampleSceneId; label: string }[] = [
	{ id: 'timeline', label: copy.sceneTimeline },
	{ id: 'misskey', label: copy.sceneMisskey },
	{ id: 'hatask', label: copy.sceneHatask },
];
const DEVICES: { id: SampleDevice; icon: string; label: string }[] = [
	{ id: 'pc', icon: 'ti ti-device-desktop', label: copy.devicePc },
	{ id: 'phone', icon: 'ti ti-device-mobile', label: copy.devicePhone },
];
const PATTERNS = ['none', 'blend', 'grid', 'rule', 'dots', 'snow'] as const;

const closePanel = inject(closePanelKey, () => {});
const router = useRouter();
/** スマホで開いたときは、見本もスマホの形だけにする */
const phone = window.matchMedia?.('(max-width: 699px)').matches ?? false;

const edit = shallowRef<ThemeEdit | null>(null);
/** 保存した・開いたときの中身。これと違えば、未保存の変更がある */
const clean = ref<string | null>(null);
/** 下書きを、どこから始めた編集かで分ける（?edit= の自分のテーマか、もとにしたテーマ） */
const draftUserId = $i?.id;
let entry = '';
const snap = (e: ThemeEdit) => JSON.stringify(e);
const dirty = computed(() => edit.value != null && clean.value != null && snap(edit.value) !== clean.value);
/** もとにしたテーマ（もとにするテーマの並びの先頭に出す） */
const origin = shallowRef<Theme | null>(null);
const history = createEditHistory();
const selected = ref<EditKey>('accent');
const scene = ref<SampleSceneId>('timeline');
const device = ref<SampleDevice>(phone ? 'phone' : 'pc');
const moreOpen = ref(false);
const codeOpen = ref(false);
const codeError = ref<string | null>(null);
const trying = ref(false);
const saving = ref(false);
/** 新しく保存するときの id。コードのコピーとファイルにも同じ id を書く。保存したら作り直す */
let newId = genId();

function displayScheme(): Scheme {
	return store.s.darkMode ? 'dark' : 'light';
}

/** その明暗で今当てているテーマ */
function currentOf(scheme: Scheme): Theme {
	return effectiveTheme(scheme, { safeMode: false, moved: themeMoved.value, own: prefer.s[scheme === 'dark' ? 'darkTheme' : 'lightTheme'], fix: prefer.s.themeReadableFix });
}

function hataOf(theme: Theme): HataTheme {
	return isHataTheme(theme) ? theme : toMovedTheme(theme, { fix: prefer.s.themeReadableFix });
}

function customNameOf(theme: Theme): string {
	return copyX.customName({ name: theme.name });
}

async function findTheme(id: string): Promise<Theme | null> {
	// 自動統合後は変換済みの lightTheme / darkTheme が themes に無いことがあるため、こちらも探索する
	const active = [prefer.s.lightTheme, prefer.s.darkTheme].filter((t): t is Theme => t != null);
	return findHataBuiltinTheme(id) ?? listedThemes(prefer.s.themes).find(t => t.id === id) ?? active.find(t => t.id === id) ?? (await getBuiltinThemes()).find(t => t.id === id) ?? null;
}

async function begin(): Promise<void> {
	const q = themeMakeQuery(router.getCurrentFullPath());
	const own = q.edit != null ? listedThemes(prefer.s.themes).find(t => t.id === q.edit) ?? null : null;
	const source = own ?? (q.from != null ? await findTheme(q.from) : null) ?? currentOf(displayScheme());
	origin.value = source;
	const start = startEdit(source, { own: own != null, fix: prefer.s.themeReadableFix, customName: customNameOf(source) });
	clean.value = snap(start);
	entry = q.edit != null ? `edit:${q.edit}` : `from:${source.id}`;
	// 同じアカウントで、同じテーマから始めた下書きがあれば、続きから始める
	const draft = draftUserId != null ? readThemeMakeDraft(draftUserId) : null;
	if (draft != null && draft.entry === entry && snap(draft.edit) !== clean.value) {
		edit.value = draft.edit;
		os.toast(copy.restored);
		return;
	}
	edit.value = start;
}

void begin();

const meta = () => ({ id: edit.value?.id ?? newId, author: themeAuthor() });
const named = (e: ThemeEdit): ThemeEdit => (e.name.trim() === '' ? { ...e, name: copy.defaultName } : e);
/** 見本と「画面全体で確認」に当てる、編集中のテーマ */
const built = computed(() => buildEditedTheme(named(edit.value!), meta()));
const tokens = computed(() => editedTokens(edit.value!).tokens);
const extra = computed(() => editedTokens(edit.value!).extra);
const light = computed(() => isLightColor(tokens.value.bg));
const checks = computed(() => readabilityChecks(tokens.value));

// #region 色
const isExtraKey = (k: EditKey): k is keyof ReturnType<typeof hataExtraColors> => Object.hasOwn(extra.value, k);

function valueOf(k: EditKey): string {
	return isExtraKey(k) ? extra.value[k] : tokens.value[k as keyof typeof tokens.value];
}

function colorName(k: EditKey): string {
	return copy._colors[k as keyof typeof copy._colors];
}

/** 4 色のほかで、自分で決めていない（自動の）色 */
function isAuto(k: EditKey): boolean {
	return !(MAIN_KEYS as readonly string[]).includes(k) && !Object.hasOwn(edit.value!.manual, k);
}

const canAuto = computed(() => !(MAIN_KEYS as readonly string[]).includes(selected.value) && Object.hasOwn(edit.value!.manual, selected.value));
const swatches = computed(() => editorSwatches(selected.value, light.value));

function apply(next: ThemeEdit): void {
	history.push(edit.value!);
	edit.value = next;
}

function choose(k: EditKey): void {
	selected.value = k;
	if ((MORE_KEYS as readonly string[]).includes(k)) moreOpen.value = true;
}

let live = false;

/** 色の選び手を動かしている間は、元に戻す単位を 1 つにまとめる */
function onPickerInput(color: string): void {
	if (!live) {
		live = true;
		history.begin();
	}
	apply(paint(edit.value!, selected.value, color));
}

function onPickerCommit(): void {
	live = false;
	history.end();
}

function backToAuto(): void {
	apply(resetToAuto(edit.value!, selected.value));
}

function fix(): void {
	apply(fixReadability(edit.value!));
}

function undo(): void {
	const prev = history.undo(edit.value!);
	if (prev != null) edit.value = prev;
}

function redo(): void {
	const next = history.redo(edit.value!);
	if (next != null) edit.value = next;
}

function readLabel(c: ReadabilityCheck): string {
	const args = { name: copy._read[c.key], ratio: c.ratio.toFixed(1) };
	return c.ratio < 4.5 ? copyX.hard(args) : copyX.readable(args);
}
// #endregion

// #region 名前・模様・もとにするテーマ
function onName(ev: Event): void {
	edit.value = { ...edit.value!, name: (ev.target as HTMLInputElement).value };
}

function onDesc(ev: Event): void {
	edit.value = { ...edit.value!, desc: (ev.target as HTMLInputElement).value };
}

const patterns = computed(() => {
	const own = edit.value!.source.hataLook.pattern;
	const list: { id: HataLookPattern; label: string }[] = [];
	if (own != null && own.startsWith('hatask:')) list.push({ id: own, label: edit.value!.source.name });
	for (const p of PATTERNS) list.push({ id: p, label: copy._patterns[p] });
	return list;
});

function patternBackground(p: HataLookPattern): string {
	const image = hataPatternImage(p, tokens.value, light.value);
	return image === 'none' ? tokens.value.bg : `${image}, ${tokens.value.bg}`;
}

function setPattern(p: HataLookPattern): void {
	if (edit.value!.pattern !== p) apply({ ...edit.value!, pattern: p });
}

const bases = computed(() => {
	const seen = new Set<string>();
	return [...(origin.value != null ? [origin.value] : []), ...getHataBuiltinThemes(), ...listedThemes(prefer.r.themes.value)].filter(t => !seen.has(t.id) && seen.add(t.id));
});

/** もとにするテーマを替える。名前を自分で替えていなければ、新しいテーマの名前にする。上書きする先はそのまま */
function rebase(theme: Theme): void {
	const e = edit.value!;
	if (e.from === theme.id) return;
	const before = bases.value.find(t => t.id === e.from);
	const next = startEdit(theme, { own: false, fix: prefer.s.themeReadableFix, customName: customNameOf(theme) });
	const keepName = before != null && e.name !== customNameOf(before) && e.name !== before.name;
	apply({ ...next, id: e.id, name: keepName ? e.name : next.name, desc: e.desc });
}
// #endregion

// #region テーマコード
const codeText = computed(() => edit.value!.codeDraft ?? editCode(named(edit.value!), meta()));

function toggleCode(): void {
	codeOpen.value = !codeOpen.value;
	codeError.value = null;
	// 閉じると、反映していない中身は捨てる
	if (!codeOpen.value && edit.value!.codeDraft != null) edit.value = { ...edit.value!, codeDraft: null };
}

function onCodeText(ev: Event): void {
	edit.value = { ...edit.value!, codeDraft: (ev.target as HTMLTextAreaElement).value };
}

/** 書いた中身を反映する。読めなければ誤りを出し、何も変えない */
function useCode(): boolean {
	const result = applyCode(edit.value!, codeText.value, { fix: prefer.s.themeReadableFix });
	if (!result.ok) {
		codeError.value = result.reason === 'syntax' ? copyX.errSyntax({ line: result.line }) : result.reason === 'tooLarge' ? copy.errTooLarge : copy.errFormat;
		return false;
	}
	codeError.value = null;
	apply({ ...result.edit, codeDraft: null });
	return true;
}

function copyCode(): void {
	copyToClipboard(editCode(named(edit.value!), meta()));
}

function download(): void {
	const name = named(edit.value!).name.replace(/[\\/:*?"<>|]/g, '_');
	const a = window.document.createElement('a');
	a.href = URL.createObjectURL(new Blob([editCode(named(edit.value!), meta())], { type: 'application/json5' }));
	a.download = `${name}.json5`;
	a.click();
	window.setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
// #endregion

// #region 画面全体で確認。保存せず、編集中のテーマをその明暗の側に当てる（boot/common.ts が当て直す）
watch(() => (trying.value && edit.value != null ? built.value : null), theme => {
	if (theme == null) {
		themeMovedTrial.value = null;
		return;
	}
	const side: Scheme = theme.base === 'dark' ? 'dark' : 'light';
	const other: Scheme = side === 'dark' ? 'light' : 'dark';
	themeMovedTrial.value = { [side]: theme, [other]: hataOf(currentOf(other)) } as { light: HataTheme; dark: HataTheme };
});

function stopTrying(): void {
	trying.value = false;
	themeMovedTrial.value = null;
}

// 設定のページは KeepAlive に残るので、外すときだけでなく隠れるときも、試すのをやめる
onDeactivated(stopTrying);
onBeforeUnmount(stopTrying);
// #endregion

// #region 下書きと、離れる前の確認
let draftTimer: number | null = null;

function cancelDraft(): void {
	if (draftTimer != null) window.clearTimeout(draftTimer);
	draftTimer = null;
}

/** まとめて書くのを待っている下書きを、今すぐ書く（元に戻していたら消す） */
function flushDraft(): void {
	if (draftTimer != null && edit.value != null && draftUserId != null) {
		if (dirty.value) writeThemeMakeDraft(draftUserId, entry, edit.value);
		else if (readThemeMakeDraft(draftUserId)?.entry === entry) clearThemeMakeDraft(draftUserId);
	}
	cancelDraft();
}

// 変更のたびに 0.5 秒まとめて、端末に控える。最初と同じ中身に戻したら消す
watch(edit, () => {
	cancelDraft();
	draftTimer = window.setTimeout(() => {
		draftTimer = null;
		if (edit.value == null || draftUserId == null) return;
		if (dirty.value) writeThemeMakeDraft(draftUserId, entry, edit.value);
		else if (readThemeMakeDraft(draftUserId)?.entry === entry) clearThemeMakeDraft(draftUserId);
	}, 500);
}, { flush: 'sync' });

/** 保存したか、保存せずに離れると決めた。もう聞かず、下書きも消す */
function settle(): void {
	cancelDraft();
	if (draftUserId != null && readThemeMakeDraft(draftUserId)?.entry === entry) clearThemeMakeDraft(draftUserId);
	if (edit.value != null) clean.value = snap(edit.value);
}

function askLeave(): Promise<LeaveAnswer> {
	return new Promise(resolve => {
		const { dispose } = os.popup(SetLeaveDialog, {
			title: copy.leaveTitle,
			text: copy.leaveText,
			theme: built.value,
			saveText: copy.save,
			discardText: copy.leaveDiscard,
			keepText: copy.leaveKeep,
		}, {
			done: resolve,
			closed: () => dispose(),
		});
	});
}

// 未保存の変更があるまま、カスタマイズのパネルの外へ移るときに聞く
useLeaveBlocker({
	pending: () => dirty.value,
	// ページの窓を「ページで表示」などで移すときは聞かず、移った先で下書きから続ける
	handOff: flushDraft,
	leaves: (fullPath: string) => dirty.value && !isThemeMakePath(fullPath),
	confirm: async () => {
		const answer = await askLeave();
		if (answer === 'save') return persist();
		if (answer === 'discard') {
			settle();
			stopTrying();
			return true;
		}
		return false;
	},
});

useBeforeUnload(() => dirty.value);

// 再読み込みやタブ閉じの直前（0.5 秒以内）の変更も下書きに残す
window.addEventListener('pagehide', flushDraft);
onActivated(() => {
	window.addEventListener('pagehide', flushDraft);
});
onDeactivated(() => {
	flushDraft();
	window.removeEventListener('pagehide', flushDraft);
});
onBeforeUnmount(() => {
	// 書きかけの下書きは、外す前に書いておく
	flushDraft();
	window.removeEventListener('pagehide', flushDraft);
});
// #endregion

// #region 保存
async function save(): Promise<void> {
	if (await persist()) closePanel();
}

/** 保存して使う。保存しなかった（コードが読めない・キャンセル）ときは false */
async function persist(): Promise<boolean> {
	if (saving.value || edit.value == null) return false;
	if (edit.value.codeDraft != null && !useCode()) {
		codeOpen.value = true;
		return false;
	}
	const e = named(edit.value);
	let target: 'new' | 'overwrite' = 'new';
	if (e.id != null) {
		const { canceled, result } = await os.actions({
			type: 'question',
			title: copyX.overwriteTitle({ name: origin.value?.name ?? e.name }),
			actions: [
				{ value: 'overwrite', text: copy.overwrite, primary: true },
				{ value: 'saveAs', text: copy.saveAs },
				{ value: 'cancel', text: i18n.ts.cancel },
			],
		});
		if (canceled || result === 'cancel') return false;
		if (result === 'overwrite') target = 'overwrite';
	}
	saving.value = true;
	try {
		const theme = buildEditedTheme(e, { id: target === 'overwrite' ? e.id! : newId, author: themeAuthor() });
		const side: Scheme = theme.base === 'dark' ? 'dark' : 'light';
		let saved: Theme;
		if (target === 'overwrite') {
			saved = await overwriteTheme(theme);
			commitSchemeTheme(side, saved);
		} else {
			saved = await saveNewTheme(theme, side);
			newId = genId();
		}
		// 同じパネルで続けて保存すると、今保存したテーマを上書きするか聞くようにする
		edit.value = { ...edit.value!, id: saved.id };
		origin.value = saved;
		stopTrying();
		settle();
		os.toast(target === 'overwrite' || side === displayScheme() ? copy.saved : copy.added);
		return true;
	} catch (err) {
		console.error(err);
		os.alert({ type: 'error', text: i18n.ts.somethingHappened });
		return false;
	} finally {
		saving.value = false;
	}
}
// #endregion

function onRadioKey(ev: KeyboardEvent): void {
	const step = ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' ? -1 : ev.key === 'ArrowRight' || ev.key === 'ArrowDown' ? 1 : 0;
	if (step === 0 || ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
	const radios = [...(ev.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role="radio"]')];
	const from = radios.indexOf(ev.target as HTMLElement);
	if (from < 0) return;
	ev.preventDefault();
	const to = radios[(from + step + radios.length) % radios.length];
	to.click();
	to.focus();
}
</script>

<style lang="scss" module>
@use '../settings-hub.scss' as hub;

.root {
	display: grid;
	grid-template-columns: minmax(0, 1fr) 372px;
	gap: 14px;
	align-items: start;
	word-break: auto-phrase;
	line-break: strict;

	@include hub.narrow {
		grid-template-columns: minmax(0, 1fr);
	}
}

.bar {
	grid-column: 1 / -1;
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 10px 12px;

	// 「保存して使用」は、折り返しても右の端に置く
	> [data-make-save] {
		margin-inline-start: auto;
	}
}

.name {
	flex: 1 1 200px;
	min-width: 0;
	position: relative;

	> input {
		box-sizing: border-box;
		width: 100%;
		height: 42px;
		padding: 0 40px 0 16px;
		border: 1px solid var(--hl-line2);
		border-radius: 14px;
		background: var(--hl-panel);
		color: var(--hl-text);
		font-size: 15px;
		font-weight: 700;

		&:focus-visible {
			outline: 2.5px solid var(--hl-accent);
			outline-offset: 2px;
		}
	}

	> i {
		position: absolute;
		right: 14px;
		top: 13px;
		color: var(--hl-muted);
		pointer-events: none;
	}
}

.side {
	flex: none;
	display: flex;
	align-items: center;
	gap: 6px;
	font-size: 12.5px;
	font-weight: 600;
	color: var(--hl-sub);

	> i {
		font-size: 17px;
	}
}

.try {
	@include hub.control;

	flex: none;
	display: flex;
	align-items: center;
	gap: 7px;
	height: 42px;
	padding: 0 14px;
	border: 1px solid var(--hl-line2);
	border-radius: 21px;
	background: var(--hl-panel);
	font-size: 12.5px;
	font-weight: 600;
	white-space: nowrap;

	> i {
		font-size: 18px;
	}

	&[aria-pressed="true"] {
		border-color: var(--hl-accent);
		background: var(--hl-accent);
		color: var(--hl-on-accent);
	}
}

.capsule {
	flex: none;
	display: flex;
	overflow: clip;
	border: 1px solid var(--hl-line2);
	border-radius: 20px;
	background: var(--hl-panel);

	> button {
		@include hub.control;

		display: grid;
		place-items: center;
		width: 40px;
		height: 38px;
		font-size: 17px;
		color: var(--hl-sub);

		&:focus-visible {
			outline-offset: -2.5px;
		}

		&[aria-pressed="true"] {
			background: var(--hl-accent);
			color: var(--hl-on-accent);
		}
	}

	> button + button {
		border-left: 1px solid var(--hl-line);
	}
}

.devices > button[aria-pressed="true"] {
	background: var(--hl-accent-soft);
	color: var(--hl-accent);
}

.primary,
.secondary {
	@include hub.control;

	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	min-height: 40px;
	padding: 0 18px;
	border-radius: 20px;
	font-size: 13px;
	font-weight: 700;
}

.primary {
	flex: none;
	min-height: 42px;
	background: var(--hl-accent);
	color: var(--hl-on-accent);
}

.secondary {
	background: var(--hl-panel2);
}

.left {
	position: sticky;
	top: 16px;
	z-index: 1;
	// 画面の切り替えは字の幅のまま。並ばないときは、端末の切り替えを次の行へ回す
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	align-self: start;
	min-width: 0;
	gap: 10px;

	@include hub.narrow {
		position: static;
	}
}

.devices {
	margin-inline-start: auto;
}

.segment {
	position: relative;
	flex: none;
	display: grid;
	grid-template-columns: repeat(var(--n), 1fr);
	padding: 3px;
	border-radius: 21px;
	background: var(--hl-panel2);

	> button {
		@include hub.control;

		position: relative;
		min-height: 36px;
		padding: 0 12px;
		font-size: 12.5px;
		font-weight: 700;
		color: var(--hl-sub);
		white-space: nowrap;

		&[aria-checked="true"] {
			color: var(--hl-on-accent);
		}
	}
}

.knob {
	position: absolute;
	inset: 3px auto 3px 3px;
	width: calc((100% - 6px) / var(--n));
	border-radius: 18px;
	background: var(--hl-accent);
	transform: translateX(calc(var(--i) * 100%));
	transition: transform 0.25s cubic-bezier(0.3, 0.7, 0.2, 1);
}

.sample {
	flex: 1 0 100%;
	// 見本の枠は中身の幅を持つので、0 まで縮めてよいことにしないと列からはみ出す
	min-width: 0;
	overflow: clip;
	border-radius: 18px;
	border: 1px solid var(--hl-line2);
}

.hint {
	flex: 1 0 100%;
	margin: 0;
	font-size: 12px;
	color: var(--hl-sub);
	text-wrap: pretty;
}

.right {
	display: grid;
	gap: 12px;
	min-width: 0;
}

.card {
	@include hub.card;

	display: grid;
	gap: 12px;
	min-width: 0;
	padding: 16px;
}

.heading {
	display: flex;
	align-items: center;
	gap: 7px;
	min-height: 22px;
	margin: 0;
	font-size: 13px;
	font-weight: 700;

	> i {
		font-size: 17px;
		color: var(--hl-muted);
	}
}

.fix {
	margin: -8px 0 -8px auto;
	min-height: 34px;
	padding: 0 14px;
	font-size: 12px;
}

.field {
	box-sizing: border-box;
	width: 100%;
	padding: 10px 14px;
	border: 1px solid var(--hl-line2);
	border-radius: 12px;
	background: var(--hl-panel2);
	color: var(--hl-text);
	font-size: 13px;

	&:focus-visible {
		outline: 2.5px solid var(--hl-accent);
		outline-offset: 2px;
	}
}

.code {
	resize: vertical;
	font: 12.5px / 1.5 ui-monospace, monospace;
	tab-size: 2;
}

.error {
	display: flex;
	align-items: center;
	gap: 6px;
	margin: 0;
	font-size: 12.5px;
	font-weight: 600;
	color: var(--hl-error, #d0452b);
}

.mainChips {
	display: grid;
	grid-template-columns: repeat(4, minmax(0, 1fr));
	gap: 8px;
}

.chip {
	@include hub.control;

	position: relative;
	min-width: 0;
	display: grid;
	justify-items: center;
	gap: 6px;
	padding: 10px 2px 8px;
	border-radius: 14px;
	font-size: 12px;
	font-weight: 600;
	text-align: center;

	&[aria-pressed="true"] {
		background: var(--hl-panel2);
		box-shadow: inset 0 0 0 2px var(--hl-accent);
	}

	&.row {
		grid-template-columns: 24px 1fr auto;
		justify-items: start;
		align-items: center;
		min-height: 42px;
		gap: 9px;
		padding: 6px 10px;
		text-align: start;

		> .dot {
			width: 24px;
			height: 24px;
		}

		> :global(.ti) {
			font-size: 14px;
			color: var(--hl-muted);
		}
	}
}

.dot {
	width: 38px;
	height: 38px;
	border-radius: 50%;
	box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--hl-text) 22%, transparent);
}

.more {
	@include hub.control;

	display: flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	width: 100%;
	min-height: 40px;
	font-size: 12.5px;
	font-weight: 600;
	color: var(--hl-sub);

	> i {
		transition: rotate 0.25s;
	}

	&[aria-expanded="true"] > i {
		rotate: 180deg;
	}
}

.moreChips {
	display: grid;
	grid-template-columns: 1fr 1fr;
	gap: 6px;
}

.checks {
	display: grid;
	grid-template-columns: repeat(5, minmax(0, 1fr));
	gap: 6px;

	> button {
		@include hub.control;

		display: grid;
		justify-items: center;
		gap: 6px;
		font-size: 11px;
		font-weight: 600;
		text-align: center;

		> b {
			width: 100%;
			height: 44px;
			display: grid;
			place-items: center;
			border: 1px solid var(--hl-line2);
			border-radius: 12px;
			font-size: 19px;
		}

		> i {
			font-size: 15px;
			color: var(--hl-accent);
		}

		&[data-hard="true"] > i {
			color: var(--hl-error, #d0452b);
		}
	}
}

.patterns {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(48px, 1fr));
	gap: 8px;

	> button {
		@include hub.control;

		display: grid;
		justify-items: center;
		gap: 6px;
		font-size: 11.5px;
		font-weight: 600;
		text-align: center;

		> span {
			width: 100%;
			height: 48px;
			border: 1px solid var(--hl-line2);
			border-radius: 12px;
		}

		&[aria-checked="true"] > span {
			box-shadow: 0 0 0 3px var(--hl-panel), 0 0 0 5px var(--hl-accent);
		}
	}
}

.bases {
	display: grid;
	grid-auto-flow: column;
	grid-auto-columns: 72px;
	gap: 10px;
	overflow-x: auto;
	margin: -5px;
	padding: 5px 5px 8px;
	scrollbar-width: thin;

	> button {
		@include hub.control;

		display: grid;
		gap: 5px;
		justify-items: center;
		min-width: 0;
		font-size: 11px;
		font-weight: 600;
		text-align: center;

		> span {
			max-width: 72px;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		&[aria-pressed="true"] > .thumb {
			box-shadow: 0 0 0 2px var(--hl-panel), 0 0 0 4px var(--hl-accent);
		}
	}
}

.thumb {
	display: block;
	width: 72px;
	height: 46px;
	border-radius: 11px;
}

@include hub.phone {
	.bar {
		gap: 10px;
	}

	.name {
		flex: 1 1 60%;
	}

	.try {
		flex: 1 0 auto;
		justify-content: center;
		padding: 0 10px;
	}

	.primary {
		flex: 1;
	}

	.left {
		position: sticky;
		top: 0;
		margin: 0 -14px;
		padding: 8px 14px 10px;
		background: var(--hl-bg);
		grid-template-columns: minmax(0, 1fr);
	}

	.sample {
		max-height: 40vh;
	}
}
</style>
