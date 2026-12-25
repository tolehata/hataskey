/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { shallowReactive, shallowRef, computed, markRaw, watch } from 'vue';
import * as Misskey from 'cherrypick-js';
import type { CustomEmojiFolderTree } from '@@/js/emojilist.js';
import { misskeyApi, misskeyApiGet } from '@/utility/misskey-api.js';
import { get, set, exist } from '@/utility/idb-proxy.js';

const storageCache = await get('emojis');
export const customEmojis = shallowRef<Misskey.entities.EmojiSimple[]>(Array.isArray(storageCache) ? storageCache : []);
export const customEmojiCategories = computed<[ ...string[], null ]>(() => {
	const categories = new Set<string>();
	for (const emoji of customEmojis.value) {
		if (emoji.category && emoji.category !== 'null') {
			categories.add(emoji.category);
		}
	}
	return markRaw([...Array.from(categories), null]);
});

// 旗鯖fork: 絵文字ピッカーがカテゴリーごとに全件を調べ直さないよう、1 回だけなめて「カテゴリー → :名前: の並び」を作る。並びは customEmojis の順
const customEmojiKeysByCategory = computed(() => {
	const keys = new Map<string, string[]>();
	const add = (category: string, key: string) => {
		const list = keys.get(category);
		if (list == null) keys.set(category, [key]);
		else list.push(key);
	};
	for (const emoji of customEmojis.value) {
		const key = `:${emoji.name}:`;
		// カテゴリー無しと 'null' は、どちらも '' から引ける
		if (!emoji.category || emoji.category === 'null') add('', key);
		if (emoji.category) add(emoji.category, key);
	}
	return keys;
});
const noEmojiKeys: string[] = [];

/** 旗鯖fork: そのカテゴリーの絵文字（:名前:）。空文字はカテゴリー無し。配列は共有なので書き換えない */
export function customEmojiKeysOf(category: string): string[] {
	return customEmojiKeysByCategory.value.get(category) ?? noEmojiKeys;
}

function parseAndMergeCategories(input: string, root: CustomEmojiFolderTree) {
	const parts = input.split('/').map(p => p.trim());
	let currentNode: CustomEmojiFolderTree = root;

	for (const part of parts) {
		let existingNode = currentNode.children.find((node) => node.value === part);

		if (!existingNode) {
			const newNode: CustomEmojiFolderTree = { value: part, category: input, children: [] };
			currentNode.children.push(newNode);
			existingNode = newNode;
		}

		currentNode = existingNode;
	}
}

/** 旗鯖fork: MkEmojiPicker.vue から移した。ピッカーを開くたびに作り直さない */
export const customEmojiFolderRoot = computed(() => {
	const root: CustomEmojiFolderTree = { value: '', category: '', children: [] };
	for (const category of customEmojiCategories.value) {
		if (category !== null) parseAndMergeCategories(category, root);
	}
	parseAndMergeCategories('', root);
	return root;
});

export const customEmojisMap = shallowReactive(new Map<string, Misskey.entities.EmojiSimple>());
watch(customEmojis, emojis => {
	customEmojisMap.clear();
	for (const emoji of emojis) {
		customEmojisMap.set(emoji.name, emoji);
	}
}, { immediate: true, flush: 'sync' });

export function addCustomEmoji(emoji: Misskey.entities.EmojiSimple) {
	customEmojis.value = [emoji, ...customEmojis.value];
	set('emojis', customEmojis.value);
}

export function updateCustomEmojis(emojis: Misskey.entities.EmojiSimple[]) {
	customEmojis.value = customEmojis.value.map(item => emojis.find(search => search.name === item.name) ?? item);
	set('emojis', customEmojis.value);
}

export function removeCustomEmojis(emojis: Misskey.entities.EmojiSimple[]) {
	customEmojis.value = customEmojis.value.filter(item => !emojis.some(search => search.name === item.name));
	set('emojis', customEmojis.value);
}

export async function fetchCustomEmojis(force = false) {
	const now = Date.now();

	let res;
	if (force) {
		res = await misskeyApi('emojis', {});
	} else {
		const emojiCacheExist = await exist('emojis');
		const lastFetchedAt = await get('lastEmojisFetchedAt');
		if (lastFetchedAt && (now - lastFetchedAt) < 1000 * 60 * 60 && emojiCacheExist) return;
		res = await misskeyApiGet('emojis', {});
	}

	customEmojis.value = res.emojis;
	set('emojis', res.emojis);
	set('lastEmojisFetchedAt', now);
}

// 旗鯖fork: 起動のときの取得。控え（IndexedDB）があれば通信を待たずに戻り、一覧は裏で更新する。
// 届いたら customEmojis の差し替えで画面が追従する（stream の emojiAdded と同じ経路）。
// 待つのは控えが空のとき（初回・キャッシュを消した直後）だけ。
export async function fetchCustomEmojisOnBoot(): Promise<void> {
	if (customEmojis.value.length === 0) {
		await fetchCustomEmojis();
		return;
	}
	void fetchCustomEmojis().catch(() => { /* 次の起動でまた取りに行く */ });
}
