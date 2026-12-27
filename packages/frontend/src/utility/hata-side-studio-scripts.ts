/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * HataSideStudio のウィジェットに入っている AiScript を探す・取り除く。
 * 設定ファイルの読み込みだけで使う。起動時の読み直しと窓の間の同期では本人の設定を消さないよう、
 * sanitizeHataSideStudioStore には入れない。
 */

import { HATA_SIDE_WIDGET_REGISTRY, HATA_SIDE_WIDGET_SIZES } from '@/utility/hata-side-studio-widgets.js';
import type { HataSideStudioStore, HataSideWidget } from '@/utility/hata-side-studio.js';
import type { HataSideWidgetData, HataSideWidgetKind } from '@/utility/hata-side-studio-widgets.js';

export type HataSideStudioScript = {
	kind: HataSideWidgetKind;
	/** ファイルに書かれていたウィジェットの名前 */
	label: string;
	script: string;
};

/** 本人の権限で AiScript を動かすウィジェットと、置いた直後のスクリプト（見本なので警告しない） */
const DEFAULT_SCRIPTS: Partial<Record<HataSideWidgetKind, unknown>> = {
	button: HATA_SIDE_WIDGET_REGISTRY.button.defaultData.script,
	aiscript: '(1 + 1)',
	aiscriptApp: '',
};

function hasCustomScript(kind: HataSideWidgetKind, data: HataSideWidgetData): boolean {
	if (!Object.hasOwn(DEFAULT_SCRIPTS, kind) || data.script == null || data.script === DEFAULT_SCRIPTS[kind]) return false;
	return typeof data.script !== 'string' || data.script.trim() !== '';
}

/** 中身の同じものは 1 つにまとめる（両方の UI に同じ構成が入っていることが多い） */
export function findHataSideStudioScripts(stores: readonly HataSideStudioStore[]): HataSideStudioScript[] {
	const found = new Map<string, HataSideStudioScript>();
	const nodes = stores.flatMap(store => store.profiles).flatMap(profile => profile.expanded.nodes);
	for (const node of nodes.flatMap(item => item.type === 'group' ? item.children : [item])) {
		if (node.type !== 'widget') continue;
		for (const data of [node.data, ...HATA_SIDE_WIDGET_SIZES.map(size => node.sizeSettings[size].data)]) {
			if (!hasCustomScript(node.kind, data)) continue;
			const item: HataSideStudioScript = {
				kind: node.kind,
				label: node.label,
				script: typeof data.script === 'string' ? data.script : JSON.stringify(data.script),
			};
			found.set(JSON.stringify([item.kind, item.label, item.script]), item);
		}
	}
	return [...found.values()];
}

function clearWidget(widget: HataSideWidget): HataSideWidget {
	const clear = (data: HataSideWidgetData) => hasCustomScript(widget.kind, data) ? { ...data, script: '' } : data;
	const { small, normal, large } = widget.sizeSettings;
	return {
		...widget,
		data: clear(widget.data),
		sizeSettings: {
			small: { ...small, data: clear(small.data) },
			normal: { ...normal, data: clear(normal.data) },
			large: { ...large, data: clear(large.data) },
		},
	};
}

/** ウィジェットの配置と見た目は残し、スクリプトだけを空にする */
export function clearHataSideStudioScripts(store: HataSideStudioStore): HataSideStudioStore {
	return {
		...store,
		profiles: store.profiles.map(profile => ({
			...profile,
			expanded: {
				...profile.expanded,
				nodes: profile.expanded.nodes.map(node => {
					if (node.type === 'widget') return clearWidget(node);
					if (node.type === 'group') return { ...node, children: node.children.map(child => child.type === 'widget' ? clearWidget(child) : child) };
					return node;
				}),
			},
		})),
	};
}
