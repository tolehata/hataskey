/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { getScrollContainer } from '@@/js/scroll.js';

/** 上下は画面 2 枚分、左右は 1 枚分手前から「近い」とみなす */
const MARGIN = '200% 100%';
/** 画面外で中身の描画を省く（content-visibility）入れ物。省かれている中身は交差が知らされないので、入れ物ごと見張る */
const SKIPPED = '[data-image-host], [data-content-visibility-auto="true"]';

type Item = { target: Element; callback: () => void; watchers: Set<Watcher> };
type Watcher = { add: (item: Item) => void; remove: (item: Item) => void };

const nearWatchers = new Map<HTMLElement | null, Watcher>();
let visibleWatcher: Watcher | undefined;

function createWatcher(options: IntersectionObserverInit | undefined, onEntry: (isIntersecting: boolean, item: Item) => void, onEmpty: () => void): Watcher {
	const items = new Map<Element, Set<Item>>();
	const observer = new IntersectionObserver(entries => {
		for (const { target, isIntersecting } of entries) {
			for (const item of [...(items.get(target) ?? [])]) onEntry(isIntersecting, item);
		}
	}, options);
	const watcher: Watcher = {
		add(item) {
			const group = items.get(item.target);
			if (group) {
				group.add(item);
				// 同じ入れ物をあとから見張り始めた分にも、今の状態を知らせてもらう
				observer.unobserve(item.target);
			} else {
				items.set(item.target, new Set([item]));
			}
			observer.observe(item.target);
			item.watchers.add(watcher);
		},
		remove(item) {
			const group = items.get(item.target);
			if (!group?.delete(item) || group.size > 0) return;
			items.delete(item.target);
			observer.unobserve(item.target);
			if (items.size > 0) return;
			observer.disconnect();
			onEmpty();
		},
	};
	return watcher;
}

function stop(item: Item): void {
	for (const watcher of [...item.watchers]) watcher.remove(item);
	item.watchers.clear();
}

function finish(item: Item): void {
	stop(item);
	item.callback();
}

function getNearWatcher(root: HTMLElement | null): Watcher {
	let watcher = nearWatchers.get(root);
	if (watcher == null) {
		watcher = createWatcher({ root, rootMargin: MARGIN }, (isIntersecting, item) => {
			if (isIntersecting) finish(item);
		}, () => { nearWatchers.delete(root); });
		nearWatchers.set(root, watcher);
	}
	return watcher;
}

// 余白は、スクロールする要素を root に渡さないと効かない。親を探すと style の計算が要るので、
// 部品を入れた直後ではなく、配置が済んだ後に来る最初の知らせの中で探す。
// 余白なしの見張りも残し、別の入れ物へ移された場合などでも、見えたら必ず呼ぶ
function getVisibleWatcher(): Watcher {
	visibleWatcher ??= createWatcher(undefined, (isIntersecting, item) => {
		if (isIntersecting) finish(item);
		else if (item.watchers.size === 1 && item.target.isConnected) getNearWatcher(getScrollContainer(item.target.parentElement)).add(item);
	}, () => { visibleWatcher = undefined; });
	return visibleWatcher;
}

/** el が画面に近づいたら callback を 1 回だけ呼ぶ。見張りは画像の数によらず共有する。返り値で取りやめる */
export function whenNearViewport(el: Element, callback: () => void): () => void {
	if (typeof IntersectionObserver === 'undefined') {
		callback();
		return () => {};
	}
	let target = el;
	for (let host = el.closest(SKIPPED); host != null; host = host.parentElement?.closest(SKIPPED) ?? null) target = host;
	const item: Item = { target, callback, watchers: new Set() };
	getVisibleWatcher().add(item);
	return () => stop(item);
}
