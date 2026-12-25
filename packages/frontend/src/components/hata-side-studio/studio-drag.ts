/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: HataSideStudio のプレビューの中での移動。どこをつかんでも動かせる。
// マウスは 5px 動かしたら、指は長押し（握りからはすぐ）で持ち上がる。入れる所の決まりは utility/hata-side-studio-drag.ts。
// 動かしている間は並びの写し（shown）だけを変え、離したときに 1 回だけ保存前の並びへ書く。

import { computed, nextTick, onScopeDispose, ref, shallowRef, watch } from 'vue';
import type { Ref } from 'vue';
import type { HataSideGroup, HataSideNode } from '@/utility/hata-side-studio.js';
import type { StudioDragSource, StudioDropContainer, StudioSpot } from '@/utility/hata-side-studio-drag.js';
import { canPlaceHataSideNode, findStudioDrop, findStudioSpot, insideStudioRect, moveHataSideNode } from '@/utility/hata-side-studio-drag.js';

const HOLD_MS = 300;
const MOUSE_DISTANCE = 5;
const TOUCH_SLIP = 9;
const EDGE = 44;
const FLIP_MS = 170;
const SETTLE_MS = FLIP_MS + 10;
const CLICK_GUARD_MS = 80;

type DragOrigin = 'preview' | 'list';
type Dragging = { id: string; origin: DragOrigin; source: StudioDragSource; home: StudioSpot; height: number };
type DropTarget = { remove: true } | { remove: false; spot: StudioSpot; gap: string };
type Press = {
	id: string; origin: DragOrigin; pointerId: number; x: number; y: number;
	/** 長押しを待たずに持ち上げる */
	instant: boolean;
	hold: number; retry: number; frame: number;
	busyUntil: number; ready: boolean; warned: boolean;
	grabX: number; grabY: number; lift: HTMLElement | null;
	/** 触れた要素。並びが変わって画面から外れても、touchmove はここに届く */
	from: Element;
};

export function studioGapKey(containerId: string, index: number): string {
	return `${containerId}:${index}`;
}

export function useStudioDrag(options: {
	/** プレビュー全体。中の [data-node-id]・[data-studio-scroll]・[data-studio-list]・[data-studio-layer] を使う */
	stage: Ref<HTMLElement | null>;
	nodes: () => readonly HataSideNode[];
	collapsed: () => boolean;
	rootColumns: () => 1 | 2 | 3;
	/** メイソンリーを描くか（UI S では描かない） */
	masonry: boolean;
	/** スマホの並び（持ち上げた物は、プレビューの外でもそのまま出す） */
	phone: () => boolean;
	/** 設定の板が下から重なっているか。重なる間は、選んだ物を上端へ寄せる */
	covered: () => boolean;
	enabled: () => boolean;
	calm: () => boolean;
	onStart: (id: string) => void;
	onBlocked: () => void;
	onDrop: (id: string, spot: StudioSpot) => void;
	onRemove: (id: string) => void;
}) {
	const dragging = shallowRef<Dragging | null>(null);
	const spot = shallowRef<StudioSpot | null>(null);
	const target = shallowRef<DropTarget | null>(null);
	const blockedId = ref<string | null>(null);
	/** 指がプレビューの上にあるか */
	const over = ref(true);
	/** プレビューの外で指に付いて動く札の位置 */
	const chip = shallowRef({ x: 0, y: 0 });
	const shown = computed<readonly HataSideNode[]>(() => dragging.value && spot.value ? moveHataSideNode(options.nodes(), dragging.value.id, spot.value) : options.nodes());
	const movingGroup = computed(() => dragging.value?.source.type === 'group');

	let press: Press | null = null;
	let lastDrop = -Infinity;

	const topId = () => options.collapsed() ? 'collapsed' : 'root';
	const part = (name: string) => options.stage.value?.querySelector<HTMLElement>(`[data-studio-${name}]`) ?? null;
	const elements = () => new Map([...options.stage.value?.querySelectorAll<HTMLElement>('[data-node-id]') ?? []].map(element => [element.dataset.nodeId!, element]));
	const now = () => performance.now();

	function columnsOf(containerId: string): 1 | 2 | 3 {
		if (containerId === 'collapsed') return 1;
		if (containerId === 'root') return options.rootColumns();
		return options.nodes().find((node): node is HataSideGroup => node.type === 'group' && node.id === containerId)?.columns ?? 1;
	}

	function canDropInto(containerId: string): boolean {
		return dragging.value != null && canPlaceHataSideNode(dragging.value.source, { id: containerId, columns: columnsOf(containerId) });
	}

	function sameSpot(a: StudioSpot | null, b: StudioSpot | null): boolean {
		return a?.containerId === b?.containerId && a?.index === b?.index;
	}

	/** 並びが変わる前後の位置の差を、短く動かして見せる */
	async function setSpot(next: StudioSpot) {
		const current = press;
		if (!current || sameSpot(spot.value, next)) return;
		const calm = options.calm();
		const before = calm ? null : new Map([...elements()].map(([id, element]) => [id, element.getBoundingClientRect()]));
		current.busyUntil = now() + SETTLE_MS;
		spot.value = next;
		window.clearTimeout(current.retry);
		current.retry = window.setTimeout(track, SETTLE_MS + 10);
		await nextTick();
		if (!before || press !== current) return;
		const moved = new Map<Element, { x: number; y: number }>();
		for (const [id, element] of elements()) {
			const old = before.get(id);
			const rect = element.getBoundingClientRect();
			moved.set(element, old ? { x: old.left - rect.left, y: old.top - rect.top } : { x: 0, y: 0 });
		}
		for (const [element, delta] of moved) {
			// グループごと動いた分は、中の項目では引く
			const outer = moved.get(element.parentElement?.closest('[data-node-id]') ?? element);
			const x = delta.x - (outer === delta ? 0 : outer?.x ?? 0);
			const y = delta.y - (outer === delta ? 0 : outer?.y ?? 0);
			if (Math.abs(x) + Math.abs(y) > 1) element.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { duration: FLIP_MS, easing: 'cubic-bezier(.2,.75,.2,1)', composite: 'add' });
		}
	}

	function createLift(current: Press, element: HTMLElement, group: boolean): HTMLElement {
		const rect = element.getBoundingClientRect();
		const height = group ? (element.querySelector<HTMLElement>('[data-studio-head]')?.offsetHeight ?? 26) + 20 : rect.height;
		const clone = element.cloneNode(true) as HTMLElement;
		if (group) clone.querySelector('[data-studio-list]')?.remove();
		clone.querySelectorAll('iframe').forEach(frame => frame.remove());
		for (const item of [clone, ...clone.querySelectorAll<HTMLElement>('[data-node-id]')]) {
			delete item.dataset.nodeId;
			delete item.dataset.groupId;
			delete item.dataset.selected;
		}
		const lift = window.document.createElement('div');
		lift.dataset.studioLift = '';
		lift.style.width = `${rect.width}px`;
		lift.style.height = `${height}px`;
		lift.append(clone);
		current.grabX = Math.min(Math.max(current.x - rect.left, 0), rect.width);
		current.grabY = group ? Math.min(Math.max(current.y - rect.top, 8), height - 8) : Math.min(Math.max(current.y - rect.top, 0), height);
		part('layer')?.append(lift);
		return lift;
	}

	async function begin() {
		const current = press;
		if (!current || dragging.value) return;
		window.clearTimeout(current.hold);
		const element = elements().get(current.id);
		const home = findStudioSpot(options.nodes(), current.id, topId());
		const group = home?.containerId === 'root' || home?.containerId === 'collapsed' ? null : options.nodes().find(node => node.id === home?.containerId);
		const node = home == null ? undefined : group?.type === 'group' ? group.children[home.index] : options.nodes()[home.index];
		if (!element || !home || !node) {
			release();
			return;
		}
		const rect = element.getBoundingClientRect();
		current.lift = createLift(current, element, node.type === 'group');
		delete element.dataset.hold;
		spot.value = home;
		over.value = current.origin === 'preview';
		dragging.value = {
			id: current.id, origin: current.origin, home, height: rect.height,
			source: { type: node.type, large: node.type !== 'group' && node.size === 'large', containerId: home.containerId },
		};
		try {
			// 触れた項目は、入れ物が変わると作り直される。指の動きを受け続けられるように、残る要素に移す
			options.stage.value?.setPointerCapture(current.pointerId);
		} catch { /* もう離れている */ }
		options.onStart(current.id);
		await nextTick();
		if (press !== current) return;
		const area = part('scroll');
		const list = part('list');
		const placed = elements().get(current.id);
		if (area && list && placed && current.origin === 'preview') {
			const top = placed.getBoundingClientRect().top;
			if (node.type === 'group') {
				// グループを動かす間は、どのグループも見出しだけに縮む。つかんだ所を指の下に残す
				let scroll = area.scrollTop + top - (current.y - placed.offsetHeight / 2);
				if (scroll < 0) {
					list.style.paddingTop = `${-scroll}px`;
					scroll = 0;
				}
				const lack = scroll + area.clientHeight - area.scrollHeight;
				if (lack > 0) list.style.paddingBottom = `${lack}px`;
				area.scrollTop = scroll;
			} else if (Math.abs(top - rect.top) > 1) area.scrollTop += top - rect.top;
		}
		current.ready = true;
		track();
		loop();
	}

	function measure(moving: string) {
		const found = elements();
		const boxes = (items: readonly HataSideNode[]) => items.flatMap(item => {
			const element = item.id === moving ? null : found.get(item.id);
			return element ? [{ rect: element.getBoundingClientRect(), group: item.type === 'group' }] : [];
		});
		const top: StudioDropContainer = { id: topId(), columns: columnsOf(topId()), width: part('list')?.clientWidth ?? 0, items: boxes(shown.value) };
		const groups = shown.value.flatMap(node => {
			const element = node.type === 'group' ? found.get(node.id) : null;
			if (node.type !== 'group' || !element) return [];
			return [{
				frame: element.getBoundingClientRect(),
				container: { id: node.id, columns: node.columns, masonry: options.masonry && node.masonry, width: element.querySelector('[data-studio-list]')?.clientWidth ?? 0, items: boxes(node.children) } satisfies StudioDropContainer,
			}];
		});
		return { top, groups, placed: found.get(moving)?.getBoundingClientRect() };
	}

	function warn(current: Press) {
		if (current.warned) return;
		current.warned = true;
		options.onBlocked();
	}

	/** 指の位置に、持ち上げた物と入れ先を合わせる */
	function track() {
		const current = press;
		const drag = dragging.value;
		const area = part('scroll')?.getBoundingClientRect();
		if (!current?.ready || !drag || !area) return;
		const point = { x: current.x, y: current.y };
		const under = window.document.elementFromPoint(point.x, point.y)?.closest<HTMLElement>('[data-studio-gap], [data-studio-trash]') ?? null;
		const onTrash = under?.dataset.studioTrash != null;
		over.value = !onTrash && insideStudioRect({ left: area.left - 24, right: area.right + 24, top: area.top - 10, bottom: area.bottom + 10 }, point);

		// 親に contain があると position: fixed の原点がずれるので、層の位置を引く
		const origin = part('layer')?.getBoundingClientRect() ?? { left: 0, top: 0 };
		if (current.lift) {
			current.lift.style.transform = `translate(${point.x - current.grabX - origin.left}px, ${point.y - current.grabY - origin.top}px)`;
			current.lift.hidden = !over.value && !options.phone();
		}
		chip.value = { x: point.x - origin.left, y: point.y - origin.top };

		target.value = null;
		if (!over.value) {
			blockedId.value = null;
			if (onTrash) target.value = { remove: true };
			else if (under) {
				const containerId = under.dataset.studioGap!;
				const index = Number(under.dataset.index);
				// 一覧の番号は、いま描いている並び（動かす項目を spot に置いたもの）での位置
				const at = spot.value ?? drag.home;
				if (canDropInto(containerId)) target.value = { remove: false, gap: studioGapKey(containerId, index), spot: { containerId, index: containerId === at.containerId && index > at.index ? index - 1 : index } };
				else warn(current);
			}
			if (now() >= current.busyUntil) void setSpot(drag.home);
			return;
		}
		if (now() < current.busyUntil) return;
		const { top, groups, placed } = measure(drag.id);
		if (placed && insideStudioRect(placed, point)) {
			blockedId.value = null;
			return;
		}
		const drop = findStudioDrop(point, drag.source, top, groups);
		blockedId.value = drop.blocked ? drop.containerId : null;
		if (drop.blocked) warn(current);
		else void setSpot({ containerId: drop.containerId, index: drop.index });
	}

	/** 端に寄せるとスクロールする */
	function loop() {
		const current = press;
		const area = part('scroll');
		if (!current?.ready || !area) return;
		const rect = area.getBoundingClientRect();
		if (current.x > rect.left - 24 && current.x < rect.right + 24 && current.y > rect.top - 30 && current.y < rect.bottom + 30) {
			const distance = current.y < rect.top + EDGE ? current.y - rect.top - EDGE : current.y > rect.bottom - EDGE ? current.y - rect.bottom + EDGE : 0;
			if (distance) {
				const before = area.scrollTop;
				area.scrollTop += Math.max(-9, Math.min(9, distance / 4));
				if (area.scrollTop !== before) track();
			}
		}
		current.frame = window.requestAnimationFrame(loop);
	}

	/** 画面の外へ出た項目を、プレビューの中だけを動かして見せる */
	function reveal(id: string) {
		const area = part('scroll');
		const element = elements().get(id);
		if (!area || !element) return;
		const outer = area.getBoundingClientRect();
		const inner = element.getBoundingClientRect();
		if (options.covered() || inner.top < outer.top + 8) area.scrollTop += inner.top - outer.top - 8;
		else if (inner.bottom > outer.bottom - 8) area.scrollTop += Math.min(inner.bottom - outer.bottom + 8, inner.top - outer.top - 8);
	}

	function release() {
		const current = press;
		press = null;
		window.removeEventListener('pointermove', onMove);
		window.removeEventListener('pointerup', onUp);
		window.removeEventListener('pointercancel', onPointerCancel);
		window.removeEventListener('blur', cancel);
		window.removeEventListener('keydown', onKeydown, true);
		if (!current) return;
		window.clearTimeout(current.hold);
		window.clearTimeout(current.retry);
		window.cancelAnimationFrame(current.frame);
		current.from.removeEventListener('touchmove', blockScroll as EventListener);
		current.lift?.remove();
		const held = elements().get(current.id);
		if (held) delete held.dataset.hold;
		if (!dragging.value) return;
		lastDrop = now();
		const { id } = dragging.value;
		const list = part('list');
		if (list) list.style.paddingTop = list.style.paddingBottom = '';
		dragging.value = null;
		spot.value = null;
		target.value = null;
		blockedId.value = null;
		over.value = true;
		void nextTick(() => reveal(id));
	}

	function cancel() {
		release();
	}

	function onMove(event: PointerEvent) {
		if (!press || event.pointerId !== press.pointerId) return;
		if (event.pointerType === 'mouse' && event.buttons === 0) {
			cancel(); // Ctrl＋クリックのメニューなどで、離した知らせが来なかった
			return;
		}
		if (!dragging.value) {
			const distance = Math.hypot(event.clientX - press.x, event.clientY - press.y);
			if (press.instant) {
				if (distance >= MOUSE_DISTANCE) void begin();
			} else if (distance > TOUCH_SLIP) release(); // 長押しの前に動いたら、スクロールに任せる
			return;
		}
		press.x = event.clientX;
		press.y = event.clientY;
		track();
	}

	function onUp(event: PointerEvent) {
		if (!press || event.pointerId !== press.pointerId) return;
		const drag = dragging.value;
		if (!drag || !press.ready) {
			release();
			return;
		}
		press.x = event.clientX;
		press.y = event.clientY;
		press.busyUntil = 0;
		track();
		const dropped = target.value;
		const place = dropped == null ? spot.value : dropped.remove ? null : dropped.spot;
		// 並びを書くのと、写しをやめるのを同じ回に行う（元の並びが一瞬見えない）
		release();
		if (dropped?.remove) options.onRemove(drag.id);
		else if (place && !sameSpot(place, drag.home)) options.onDrop(drag.id, place);
	}

	function onPointerCancel(event: PointerEvent) {
		if (event.pointerId === press?.pointerId) cancel();
	}

	function onKeydown(event: KeyboardEvent) {
		if (event.key !== 'Escape' || !dragging.value) return;
		event.preventDefault();
		event.stopImmediatePropagation();
		cancel();
	}

	function grab(event: PointerEvent, id: string, origin: DragOrigin) {
		const from = event.target as Element;
		if (press || event.button !== 0 || event.ctrlKey || !event.isPrimary || !options.enabled()) return;
		if (from.closest('input, textarea, select, [contenteditable="true"], [data-studio-tool]')) return;
		const instant = origin === 'list' || event.pointerType !== 'touch' || from.closest('[data-studio-grip]') != null;
		press = {
			id, origin, instant, pointerId: event.pointerId, x: event.clientX, y: event.clientY,
			hold: 0, retry: 0, frame: 0, busyUntil: 0, ready: false, warned: false, grabX: 0, grabY: 0, lift: null, from,
		};
		from.addEventListener('touchmove', blockScroll as EventListener, { passive: false });
		if (!instant) {
			const element = elements().get(id);
			if (element) element.dataset.hold = '';
			press.hold = window.setTimeout(() => {
				void begin();
				window.navigator.vibrate?.(12);
			}, HOLD_MS);
		}
		window.addEventListener('pointermove', onMove);
		window.addEventListener('pointerup', onUp);
		window.addEventListener('pointercancel', onPointerCancel);
		window.addEventListener('blur', cancel);
		window.addEventListener('keydown', onKeydown, true);
	}

	function blockScroll(event: TouchEvent) {
		if (dragging.value && event.cancelable) event.preventDefault();
	}

	// 長押しの選択・メニュー、画像やリンクの持ち出しと重ねない
	function blockWhilePressed(event: Event) {
		if (press && (event.type === 'dragstart' || !press.instant || dragging.value)) event.preventDefault();
	}

	/** 離した直後の click で、項目の選択などが動かないようにする */
	function guardClick(event: MouseEvent) {
		if (now() - lastDrop >= CLICK_GUARD_MS) return;
		event.stopPropagation();
		event.preventDefault();
	}

	watch(options.stage, (element, _old, onCleanup) => {
		if (!element) return;
		// touchmove は、指が触れる前から passive: false で聞いていないと止められない
		element.addEventListener('touchmove', blockScroll, { passive: false });
		element.addEventListener('contextmenu', blockWhilePressed);
		element.addEventListener('dragstart', blockWhilePressed);
		onCleanup(() => {
			element.removeEventListener('touchmove', blockScroll);
			element.removeEventListener('contextmenu', blockWhilePressed);
			element.removeEventListener('dragstart', blockWhilePressed);
		});
	}, { flush: 'post', immediate: true });
	window.addEventListener('click', guardClick, true);
	onScopeDispose(() => {
		release();
		window.removeEventListener('click', guardClick, true);
	});

	return { dragging, movingGroup, spot, target, blockedId, over, chip, shown, canDropInto, grab, cancel, reveal };
}
