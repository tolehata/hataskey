/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-12-19): テーマの見本を、別の文書（同じオリジンの iframe の中）に、本物の部品で描く。
// 親の書式を写し、テーマの変数は枠の中の <html> にだけ書く（親の画面の配色は変えない）。

import { createApp, h, shallowReactive } from 'vue';
import type { App, Component, InjectionKey } from 'vue';
import directives from '@/directives/index.js';
import components from '@/components/index.js';

export type FrameApp = {
	app: App;
	/** 見本の部品に渡す値を替える（部品は作り直さない） */
	setProps(props: Record<string, unknown>): void;
	/** 枠の中の <html> の変数を、vars だけにする（前に書いて vars に無いものは外す） */
	setVars(vars: Record<string, string>, scheme: 'light' | 'dark'): void;
	unmount(): void;
};

const STYLE_NODES = 'style, link[rel="stylesheet"]';
// 写さない <html> の書式（テーマの変数は枠の中で書く）
const isThemeProperty = (name: string) => name.startsWith('--MI_THEME-') || name.startsWith('--hl-') || name === 'color-scheme';

/** 親の <head> の書式を写し、あとから足された・変わった・外されたものも合わせる */
function mirrorStyles(source: Document, target: Document): () => void {
	const copies = new Map<Node, Node>();
	const add = (node: Node) => {
		if (!(node instanceof source.defaultView!.Element) || !node.matches(STYLE_NODES) || copies.has(node)) return;
		const copy = target.importNode(node, true);
		copies.set(node, copy);
		target.head.appendChild(copy);
	};
	for (const node of source.head.querySelectorAll(STYLE_NODES)) add(node);
	const Observer = source.defaultView?.MutationObserver;
	if (Observer == null) return () => undefined;
	const observer = new Observer(records => {
		for (const r of records) {
			for (const node of r.addedNodes) add(node);
			for (const node of r.removedNodes) {
				const copy = copies.get(node);
				copy?.parentNode?.removeChild(copy);
				copies.delete(node);
			}
			// 開発中の書式の差し替え（<style> の中身が変わる）
			const style = r.target.nodeType === 3 ? r.target.parentNode : r.target;
			if (style != null && copies.has(style)) (copies.get(style) as Element).textContent = style.textContent;
		}
	});
	observer.observe(source.head, { childList: true, subtree: true, characterData: true });
	return () => observer.disconnect();
}

/** 親の <html>・<body> の組み（字の大きさ・書体などのクラス）を写す。テーマの変数は写さない */
function mirrorRoot(source: Document, target: Document): void {
	const from = source.documentElement, to = target.documentElement;
	to.className = from.className;
	if (from.lang) to.lang = from.lang;
	for (let i = 0; i < from.style.length; i++) {
		const name = from.style.item(i);
		if (!isThemeProperty(name)) to.style.setProperty(name, from.style.getPropertyValue(name));
	}
	target.body.className = source.body.className;
}

// 見本の中の部品には届けない操作（リンクの移動・ユーザーのポップアップ・リアクションなどを起こさない）
const BLOCKED_EVENTS = ['click', 'dblclick', 'auxclick', 'contextmenu', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'mouseover', 'mouseenter', 'pointerover', 'pointerenter', 'focusin', 'keydown', 'submit', 'dragstart'] as const;

/** 見本の部品を、親の画面と別の Vue アプリとして作る。部品と命令の登録は本物の画面と同じ。描くのは呼んだ側 */
export function createSampleApp(root: Component, props: Record<string, unknown>, provides: [InjectionKey<unknown> | string, unknown][] = []): { app: App; state: Record<string, unknown> } {
	const state = shallowReactive({ ...props });
	const app = createApp({ render: () => h(root, state) });
	directives(app);
	components(app);
	for (const [k, v] of provides) app.provide(k, v);
	return { app, state };
}

/**
 * doc に root を描く。provides は見本の部品が inject するもの。
 * 見本の中の部品には、押す・乗せる・キーの操作を届けない（枠は inert だが、念のため中でも止める）。
 */
export function mountInDocument(
	doc: Document,
	root: Component,
	props: Record<string, unknown>,
	opts: { provides?: [InjectionKey<unknown> | string, unknown][]; source?: Document } = {},
): FrameApp {
	const source = opts.source ?? window.document;
	if (doc.head == null) doc.documentElement.prepend(doc.createElement('head'));
	const stopMirror = mirrorStyles(source, doc);
	mirrorRoot(source, doc);
	const container = doc.createElement('div');
	doc.body.appendChild(container);
	const block = (ev: Event) => {
		ev.preventDefault();
		ev.stopPropagation();
	};
	for (const type of BLOCKED_EVENTS) container.addEventListener(type, block, { capture: true });
	const { app, state } = createSampleApp(root, props, opts.provides);
	app.mount(container);

	let written: string[] = [];
	return {
		app,
		setProps(next) {
			Object.assign(state, next);
		},
		setVars(vars, scheme) {
			const style = doc.documentElement.style;
			for (const k of written) if (!Object.hasOwn(vars, k)) style.removeProperty(k);
			for (const [k, v] of Object.entries(vars)) style.setProperty(k, v);
			written = Object.keys(vars);
			doc.documentElement.dataset.colorScheme = scheme;
			style.setProperty('color-scheme', scheme);
		},
		unmount() {
			stopMirror();
			app.unmount();
			container.remove();
		},
	};
}
