<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModalWindow
	ref="dialog"
	:width="800"
	:height="500"
	:withOkButton="true"
	:okButtonDisabled="selected.length === 0"
	:returnFocusTo="returnFocusTo"
	@click="cancel()"
	@close="cancel()"
	@keydown.esc="returnFocusTo && onKeydown($event)"
	@ok="ok()"
	@closed="emit('closed')"
>
	<template #header>
		{{ multiple ? i18n.ts.selectFiles : i18n.ts.selectFile }}
		<span v-if="selected.length > 0" style="margin-left: 8px; opacity: 0.5;">({{ selected.length }})</span>
	</template>
	<MkDrive :multiple="multiple" select="file" :initialFolder="initialFolder" :excludeSensitive="excludeSensitive" @changeSelectedFiles="onChangeSelection"/>
</MkModalWindow>
</template>

<script lang="ts" setup>
import { ref, useTemplateRef } from 'vue';
import type * as Misskey from 'cherrypick-js';
import MkDrive from '@/components/MkDrive.vue';
import MkModalWindow from '@/components/MkModalWindow.vue';
import { i18n } from '@/i18n.js';
import { makeHotkey } from '@/utility/hotkey.js';

withDefaults(defineProps<{
	initialFolder?: Misskey.entities.DriveFolder['id'] | null;
	multiple?: boolean;
	excludeSensitive?: boolean;
	// 旗鯖fork: 写真選択後もキーボードで編集を続けられるよう、復帰先を指定した画面でのみ Escape でも閉じてフォーカスを戻す。
	returnFocusTo?: HTMLElement;
}>(), {
	multiple: false,
	excludeSensitive: false,
});

const emit = defineEmits<{
	(ev: 'done', r?: Misskey.entities.DriveFile[]): void;
	(ev: 'closed'): void;
}>();

const dialog = useTemplateRef('dialog');

const selected = ref<Misskey.entities.DriveFile[]>([]);

// 旗鯖fork: フォルダー作成など手前のダイアログの Escape で選択を失わないよう、この窓に届いたキーだけを扱う。
const onKeydown = makeHotkey({ esc: cancel });

function ok() {
	emit('done', selected.value);
	dialog.value?.close();
}

function cancel() {
	emit('done');
	dialog.value?.close();
}

function onChangeSelection(v: Misskey.entities.DriveFile[]) {
	selected.value = v;
}
</script>
