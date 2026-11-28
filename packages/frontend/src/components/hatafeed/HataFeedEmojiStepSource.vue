<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): 絵文字の申請の手順3「出典と公開範囲」（キャンバス HataFeedEmojiRequest の isStep3）。
作者・出典・利用条件（他サーバーのときは注意）／このサーバーのみ・センシティブ／ドライブの画像が消える注意／利用規約（開いてからでないと同意できない）。
-->
<template>
<div :class="$style.step" :data-phone="phone || undefined">
	<a v-if="state.form.source === 'remote' && state.form.remote && !phone" :href="state.form.remote.url" target="_blank" rel="noopener noreferrer" class="hfl-press" :class="$style.origin"><HataFeedIcon name="globe" :size="16" :stroke="2"/><b>:{{ state.form.remote.name }}:</b><span>{{ state.form.remote.host }}</span><HataFeedIcon name="external" :size="14" :stroke="2"/></a>
	<div :class="$style.field">
		<HataFeedEmojiHelpField :state="state" name="license"><label :for="`${uid}-license`">作者・出典・利用条件<span v-if="state.adding" :class="$style.required" aria-label="必須">*</span></label></HataFeedEmojiHelpField>
		<textarea :id="`${uid}-license`" rows="3" maxlength="1024" :class="$style.license" :data-remote="state.form.source === 'remote' || undefined" :value="state.form.license" placeholder="例 自分で描いたもの" @input="state.patch({ license: ($event.target as HTMLTextAreaElement).value })"></textarea>
		<span v-if="state.form.source === 'remote'" :class="$style.warn"><HataFeedIcon name="alertTriangle" :size="14" :stroke="2.2"/>元サーバーの利用条件を確認</span>
	</div>
	<div :class="$style.switches">
		<HataFeedEmojiHelpField :state="state" name="local" row><template v-if="!phone" #before><HataFeedIcon :class="$style.rowIcon" name="homeSmall" :size="18" :stroke="1.9"/></template><span>このサーバーのみで使用</span><template #end><HataFeedEmojiToggle :on="state.form.localOnly" label="このサーバーのみで使用" :phone="phone" @toggle="state.patch({ localOnly: !state.form.localOnly })"/></template></HataFeedEmojiHelpField>
		<HataFeedEmojiHelpField :class="$style.second" :state="state" name="sensitive" row><template v-if="!phone" #before><HataFeedIcon :class="$style.rowIcon" name="eyeOff" :size="18" :stroke="1.9"/></template><span>センシティブ</span><template #end><HataFeedEmojiToggle :on="state.form.isSensitive" label="センシティブ" :phone="phone" @toggle="state.patch({ isSensitive: !state.form.isSensitive })"/></template></HataFeedEmojiHelpField>
		<div v-if="state.adding" :class="[$style.second, $style.role]"><HataFeedIcon v-if="!phone" :class="$style.rowIcon" name="lock" :size="18" :stroke="1.9"/><span :class="$style.roleLabel">リアクションに使えるロール</span><HataFeedEmojiRoleButton :class="$style.roleButton" :roles="state.roles" @change="setRoles"/></div>
	</div>
	<div v-if="state.form.source === 'image'" :class="$style.notice"><HataFeedIcon name="info" :size="17" :stroke="1.9"/><span><span>登録されると、アップロードした画像はドライブから消えます</span><span>絵文字はサーバーに写されるので、表示には影響しません</span></span></div>
	<template v-if="state.adding"></template>
	<div v-else-if="state.quotaError" role="alert" :class="$style.terms"><span>利用規約の設定を読み込めませんでした</span><button type="button" class="hfl-press" :class="$style.termsOpen" @click="state.loadQuota()"><HataFeedIcon name="refresh" :size="15" :stroke="2"/>再読み込み</button></div>
	<div v-else-if="state.termsUrl" :class="$style.terms" :data-accepted="state.termsAccepted || undefined">
		<a :href="state.termsUrl" target="_blank" rel="noopener noreferrer" class="hfl-press" :class="$style.termsOpen" @click="openTerms"><HataFeedIcon name="external" :size="15" :stroke="2"/>利用規約を開く</a>
		<label :class="$style.accept" :data-locked="!state.termsOpened || undefined"><input v-model="accepted" type="checkbox" :disabled="!state.termsOpened">利用規約に同意する</label>
	</div>
</div>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import type { PortalRole } from '@/utility/hatafeed-emoji-portal.js';
import type { HataFeedEmojiRequestState } from '@/utility/use-hatafeed-emoji-request.js';
import HataFeedEmojiHelpField from '@/components/hatafeed/HataFeedEmojiHelpField.vue';
import HataFeedEmojiRoleButton from '@/components/hatafeed/HataFeedEmojiRoleButton.vue';
import HataFeedEmojiToggle from '@/components/hatafeed/HataFeedEmojiToggle.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';

const props = withDefaults(defineProps<{ state: HataFeedEmojiRequestState; phone?: boolean }>(), { phone: false });

const uid = useId();
// state はウィザードで1つの共有の状態（reactive）。値は持ち主の中で変わる
const accepted = computed({ get: () => props.state.termsAccepted, set: value => { props.state.termsAccepted = value; } });

function openTerms(): void { props.state.termsOpened = true; }

function setRoles(roles: PortalRole[]): void { props.state.roles = roles; }
</script>

<style module>
.step { display: flex; flex-direction: column; gap: 16px; }

.step[data-phone='true'] { gap: 14px; }

.origin { align-self: flex-start; max-width: 100%; box-sizing: border-box; height: 36px; padding: 0 14px 0 10px; display: flex; align-items: center; gap: 8px; border-radius: 999px; background: var(--hl-panel2); color: var(--hl-text); font-size: 13px; text-decoration: none; }

.origin > span { color: var(--hl-muted); }

.field { display: flex; flex-direction: column; gap: 6px; }

.license { box-sizing: border-box; width: 100%; padding: 12px 14px; border: 1.5px solid var(--hl-line2); border-radius: 14px; outline: none; background: var(--hl-panel2); color: var(--hl-text); font: inherit; font-size: 14px; line-height: 1.6; resize: none; }

.license[data-remote='true'], .license:focus { border-color: var(--hl-accent); }

.step[data-phone='true'] .license { background: var(--hl-panel); font-size: 15px; }

.warn { display: flex; align-items: center; gap: 5px; font-size: 12px; font-weight: 700; color: var(--hl-accent); }

.switches { display: flex; flex-direction: column; border: 1px solid var(--hl-line); border-radius: 16px; }

.step[data-phone='true'] .switches { background: var(--hl-panel); }

.second { border-top: 1px solid var(--hl-line); }

.rowIcon { flex: none; color: var(--hl-muted); }

.required { margin-left: 4px; color: var(--hl-accent); }

.role { min-height: 52px; padding: 6px 12px; display: flex; align-items: center; gap: 10px; box-sizing: border-box; font-size: 14px; }

.roleLabel { flex: 1; min-width: 0; }

.roleButton { max-width: 46%; }

.notice { padding: 12px 14px; display: flex; gap: 10px; border-radius: 14px; background: var(--hl-panel2); color: var(--hl-sub); font-size: 13px; line-height: 1.7; }

.step[data-phone='true'] .notice { background: var(--hl-panel); }

.notice > svg { flex: none; margin-top: 3px; }

.notice > span > span { display: block; }

.terms { padding: 12px 14px; display: flex; align-items: center; gap: 12px; flex-wrap: wrap; border: 1px solid var(--hl-line2); border-radius: 16px; font-size: 13px; }

.terms[data-accepted='true'] { border-color: var(--hl-accent); }

.step[data-phone='true'] .terms { padding: 14px; flex-direction: column; align-items: stretch; gap: 10px; background: var(--hl-panel); }

.termsOpen { height: 40px; padding: 0 14px; display: flex; align-items: center; justify-content: center; gap: 6px; border: 1px solid var(--hl-line2); border-radius: 999px; background: var(--hl-panel2); color: var(--hl-text); font: inherit; font-size: 13px; font-weight: 700; text-decoration: none; cursor: pointer; }

.step[data-phone='true'] .termsOpen { height: 46px; font-size: 14px; }

.accept { display: flex; align-items: center; gap: 8px; font-size: 14px; cursor: pointer; }

.accept[data-locked='true'] { color: var(--hl-muted); cursor: default; }

.accept > input { width: 18px; height: 18px; margin: 0; accent-color: var(--hl-accent); }

.step[data-phone='true'] .accept > input { width: 22px; height: 22px; }

:is(.origin, .termsOpen, .accept > input):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
</style>
