<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
コンカレの本文の記法 CFM を描く（公式アプリが画像の型の本文を描くのと同じ決まり）。
生の HTML は描かず、字は字として出す。絵とリンクの URL は safeConcrntMediaUrl を通し、絵はメディアプロキシで読む。
本文の画像には flag を付けられないので、センシティブとして畳む（Hataskey の「センシティブなメディアの表示」が「常に表示」なら畳まない）。
-->

<script lang="ts">
import { computed, defineComponent, h, reactive, useCssModule, watch } from 'vue';
import type { PropType, VNode, VNodeArrayChildren, VNodeChild } from 'vue';
import type { ConcrntCfmNode } from '@/utility/concrnt/cfm.js';
import { parseConcrntCfm } from '@/utility/concrnt/cfm.js';
import { safeConcrntMediaUrl } from '@/utility/concrnt/content.js';
import { getProxiedImageUrl } from '@/utility/media-proxy.js';
import { concrntEmojiUrl } from '@/utility/concrnt/media.js';
import { prefer } from '@/preferences.js';
import { i18n } from '@/i18n.js';

// eslint-disable-next-line import/no-default-export
export default defineComponent({
	name: 'ConcrntCfm',
	props: {
		body: { type: String, required: true },
		emojis: { type: Object as PropType<Record<string, { imageURL?: string; animURL?: string }>>, required: true },
		oneline: { type: Boolean, default: false },
	},
	setup(props) {
		const $style = useCssModule();
		const copy = i18n.ts._hata._concrnt._note;
		const nodes = computed(() => parseConcrntCfm(props.body));
		// 押して開いたネタバレ・画像。木の中の位置で覚え、本文が変わったら閉じ直す。
		const opened = reactive(new Set<string>());
		watch(() => props.body, () => opened.clear());

		const link = (url: string, children: string | VNode | VNodeArrayChildren): VNode => h('a', { class: $style.link, href: url, target: '_blank', rel: 'noopener noreferrer nofollow', referrerpolicy: 'no-referrer' }, children);

		function list(items: ConcrntCfmNode[], path: string): VNodeChild[] {
			return items.map((item, index) => node(item, `${path}.${index}`));
		}

		function emoji(name: string): VNodeChild {
			const source = props.emojis[name];
			const url = safeConcrntMediaUrl(source?.imageURL ?? '') ?? safeConcrntMediaUrl(source?.animURL ?? '');
			if (!url) return `:${name}:`;
			return h('img', { class: $style.emoji, src: concrntEmojiUrl(url), alt: `:${name}:`, title: `:${name}:`, loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' });
		}

		function image(item: Extract<ConcrntCfmNode, { type: 'Image' }>, path: string): VNodeChild {
			const url = safeConcrntMediaUrl(item.url);
			const alt = item.alt ?? '';
			if (!url) return alt;
			if (props.oneline) return h('span', { class: $style.imageInline }, [h('i', { class: 'ti ti-photo', 'aria-hidden': 'true' }), alt || copy.image]);
			if (!opened.has(path) && prefer.s.nsfw !== 'ignore') {
				return h('button', {
					class: ['_button', $style.imageFold], type: 'button', title: alt || undefined, 'data-concrnt-cfm-image': '',
					onClick: (ev: MouseEvent) => { ev.stopPropagation(); opened.add(path); },
				}, [h('i', { class: 'ti ti-photo', 'aria-hidden': 'true' }), h('span', copy.showImage)]);
			}
			return link(url, h('img', { class: $style.image, src: getProxiedImageUrl(url), alt, title: alt || undefined, loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' }));
		}

		function node(item: ConcrntCfmNode, path: string): VNodeChild {
			switch (item.type) {
				case 'Text': return item.body;
				case 'newline': return props.oneline ? ' ' : h('div', { class: $style.blank }, h('br'));
				case 'Line': return props.oneline ? [...list(item.body, path), ' '] : h('div', { class: $style.line }, list(item.body, path));
				case 'Bold': return h('b', list(item.body, path));
				case 'Italic': return h('i', list(item.body, path));
				case 'Strike': return h('s', list(item.body, path));
				case 'Marquee': return h('span', list(item.body, path));
				case 'Spoiler':
					if (opened.has(path)) return h('span', { class: $style.spoilerOpen }, list(item.body, path));
					return h('button', {
						class: ['_button', $style.spoiler], type: 'button', title: copy.showSpoiler, 'aria-label': copy.showSpoiler, 'data-concrnt-cfm-spoiler': '',
						onClick: (ev: MouseEvent) => { ev.stopPropagation(); opened.add(path); },
					}, h('i', { class: 'ti ti-eye-off', 'aria-hidden': 'true' }));
				case 'Quote': return props.oneline ? h('span', list(item.body, path)) : h('blockquote', { class: $style.quote }, list(item.body, path));
				case 'Heading': {
					if (props.oneline) return [...list(item.body, path), ' '];
					const level = Math.min(Math.max(item.level, 1), 6);
					return h('div', { class: $style.heading, role: 'heading', 'aria-level': level, 'data-level': level }, list(item.body, path));
				}
				case 'InlineCode': return h('code', { class: $style.inlineCode }, item.body);
				case 'CodeBlock': return props.oneline ? h('code', { class: $style.inlineCode }, item.body) : h('pre', { class: $style.codeBlock }, h('code', item.body));
				case 'URL': {
					const url = safeConcrntMediaUrl(item.body);
					const label = item.alt || item.body;
					if (url) return link(url, label);
					return item.alt ? `[${item.alt}](${item.body})` : item.body;
				}
				// タグ・メンション・タイムラインは字だけ（Hataskey の人や検索に結び付けない）。
				case 'Tag': return h('span', { class: $style.tag }, `#${item.body}`);
				case 'Timeline': return h('span', { class: $style.tag }, `#${item.body}`);
				case 'Mention': return h('span', { class: $style.mention }, `@${item.body}`);
				case 'Emoji': return emoji(item.body);
				case 'EmojiPack': {
					const url = safeConcrntMediaUrl(item.body);
					const label = [h('i', { class: 'ti ti-mood-smile', 'aria-hidden': 'true' }), ' ', copy.emojiPack];
					return url ? link(url, label) : h('span', label);
				}
				case 'Image': return image(item, path);
				case 'Details': {
					const summary = item.summary?.body || copy.details;
					if (props.oneline) return [summary, ' '];
					return h('details', { class: $style.details, onClick: (ev: MouseEvent) => ev.stopPropagation() }, [h('summary', summary), h('div', { class: $style.detailsBody }, list(item.body, path))]);
				}
				default: return null;
			}
		}

		return () => h(props.oneline ? 'span' : 'div', { class: props.oneline ? $style.oneline : $style.root, 'data-concrnt-cfm': '' }, list(nodes.value, 'n'));
	},
});
</script>

<style lang="scss" module>
.root {
	line-height: 1.6;
	overflow-wrap: anywhere;
}

.oneline {
	overflow-wrap: anywhere;
}

.line {
	min-height: 1.6em;
	white-space: pre-wrap;
}

.blank {
	line-height: 1.6;
}

.link {
	color: var(--MI_THEME-link);

	&:hover { text-decoration: underline; }
}

.emoji {
	height: 1.5em;
	max-width: 6em;
	object-fit: contain;
	vertical-align: -.35em;
}

.imageFold {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	margin: 4px 0;
	padding: 6px 12px;
	border: 1px solid var(--MI_THEME-divider);
	border-radius: 8px;
	background: var(--MI_THEME-buttonBg);
	font-size: .9em;

	&:hover { background: var(--MI_THEME-buttonHoverBg); }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: 2px; }
}

.imageInline {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	opacity: .7;
}

.image {
	display: block;
	max-width: 100%;
	max-height: 360px;
	margin: 4px 0;
	border-radius: 8px;
	object-fit: contain;
}

.spoiler {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	min-width: 3em;
	padding: 0 6px;
	border-radius: 4px;
	background: var(--MI_THEME-fg);
	color: var(--MI_THEME-bg);
	font-size: .85em;
	line-height: 1.6;
	vertical-align: baseline;

	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: 2px; }
}

.spoilerOpen {
	border-radius: 4px;
	background: color-mix(in srgb, var(--MI_THEME-fg) 10%, transparent);
}

.quote {
	margin: 4px 0;
	padding: 2px 0 2px 12px;
	border-left: 3px solid var(--MI_THEME-divider);
	opacity: .8;
}

.heading {
	margin: 4px 0;
	font-weight: bold;
	line-height: 1.4;
	text-wrap: balance;

	&[data-level='1'] { font-size: 1.3em; }
	&[data-level='2'] { font-size: 1.2em; }
	&[data-level='3'] { font-size: 1.1em; }
}

.inlineCode {
	padding: .1em .35em;
	border-radius: 4px;
	background: var(--MI_THEME-bg);
	font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
	font-size: .9em;
}

.codeBlock {
	margin: 4px 0;
	padding: 8px 10px;
	overflow-x: auto;
	border-radius: 8px;
	background: var(--MI_THEME-bg);
	font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
	font-size: .9em;
	white-space: pre;
}

.tag {
	color: var(--MI_THEME-hashtag);
}

.mention {
	color: var(--MI_THEME-mention);
}

.details {
	margin: 4px 0;

	> summary {
		cursor: pointer;
		font-weight: bold;
	}
}

.detailsBody {
	padding: 4px 0 0 12px;
}
</style>
