/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import Matter from 'matter-js';
import { HATA_TOWER_SHAPES } from './shapes.js';
import type { HataTowerPiece, HataTowerPoint, HataTowerShape, HataTowerState } from './types.js';

/** 長さの単位は px */
export const HATA_TOWER = {
	/** 1cm */
	CM: 2.5,
	/** 駒の絵の長い辺 */
	SIZE: 96,
	/** 台の幅 */
	BASE_W: 210,
	/** 落とす位置の端 */
	AIM_MAX: 160,
	/** 塔のてっぺんから、次の駒が現れる所まで */
	DROP_GAP: 190,
	STEP_MS: 1000 / 120,
	/** 動きの記録の間隔（1 秒 15 コマ） */
	FRAME_MS: 1000 / 15,
	/** 一人用で、この数を落とすと終わる */
	SOLO_LIVES: 3,
} as const;

// 落ちる速さの上限と、着地したあとの踏ん張り
const FALL_MAX = 4;
const INERTIA = 4;
const GRIP = 0.06;
const GRIP_SPIN = 0.12;
// 強く踏ん張るのは、落とした駒が着地してからこの歩数だけ。その後は GRIP_REST 倍に弱める。
// 強いままだと倒れるはずの駒まで支え、弱めすぎると落とした衝撃で塔が崩れる（自動の試し遊びで、中央値 9 匹ほど積める強さにした）
const GRIP_STEPS = 60;
const GRIP_REST = 0.35;
const MATERIAL = { friction: 0.95, frictionStatic: 4, frictionAir: 0.008, restitution: 0, density: 0.0012, slop: 0.04 };
const QUEUE = 4;
// この歩数のあいだ、どの駒もほとんど動かなければ落ち着いたとみなす。
// 踏ん張りのせいで、倒れかけの駒はとてもゆっくり傾く。その瞬間の速さでは止まった駒と見分けられないので、ずれた量で見る
const CALM_STEPS = 36;
const CALM_MOVE = 1;
const CALM_TURN = 0.01;
const MAX_STEPS = 720;

type Item = { id: number; shape: HataTowerShape; body: Matter.Body; landed: boolean; out: boolean; rest: HataTowerPiece | null };

const round = (value: number) => Math.round(value * 1000) / 1000;

function createBody(shape: HataTowerShape): Matter.Body {
	const parts = shape.parts.map(part => {
		const vertices = part.map(p => ({ x: p.x * HATA_TOWER.SIZE, y: p.y * HATA_TOWER.SIZE }));
		return Matter.Body.create({ ...MATERIAL, position: Matter.Vertices.centre(vertices), vertices: vertices as Matter.Vertex[] });
	});
	const body = parts.length > 1 ? Matter.Body.create({ ...MATERIAL, parts }) : parts[0];
	Matter.Body.setInertia(body, body.inertia * INERTIA);
	return body;
}

const offsets = new WeakMap<HataTowerShape, HataTowerPoint>();
/** 重心から見た絵の中心（px）。駒を描くときにずらす量 */
export function hataTowerImageOffset(shape: HataTowerShape): HataTowerPoint {
	let offset = offsets.get(shape);
	if (offset == null) {
		const body = createBody(shape);
		offset = { x: -body.position.x, y: -body.position.y };
		offsets.set(shape, offset);
	}
	return offset;
}

export class HataTower {
	public readonly items: Item[] = [];
	public readonly queue: string[];
	public height = 0;
	public best = 0;
	public placed = 0;
	public fallen = 0;

	private readonly engine = Matter.Engine.create({ gravity: { x: 0, y: 1 }, positionIterations: 12, velocityIterations: 10, enableSleeping: false });
	private readonly shapes: ReadonlyMap<string, HataTowerShape>;
	private readonly random: () => number;
	private bag: string[];
	private nextId = 1;
	private falling: Item | null = null;
	private lost = 0;
	private calm = 0;
	private steps = 0;
	private landedAt = 0;

	constructor(opts: { random?: () => number; state?: HataTowerState; shapes?: readonly HataTowerShape[] } = {}) {
		this.random = opts.random ?? Math.random;
		this.shapes = new Map((opts.shapes ?? HATA_TOWER_SHAPES).map(shape => [shape.name, shape]));
		Matter.Composite.add(this.engine.world, Matter.Bodies.rectangle(0, 20, HATA_TOWER.BASE_W, 40, { isStatic: true, friction: 1, frictionStatic: 3 }));

		const state = opts.state;
		this.bag = state?.bag.slice() ?? [];
		this.queue = state?.queue.slice() ?? [];
		if (state != null) {
			for (const name of [...this.bag, ...this.queue]) this.shape(name);
			this.nextId = state.nextId;
			this.height = state.height;
			this.best = state.best;
			this.placed = state.placed;
			this.fallen = state.fallen;
			for (const piece of state.pieces) this.add(piece).landed = true;
		}
		while (this.queue.length < QUEUE) this.queue.push(this.draw());
	}

	/** 次の駒が現れる高さ（絵の中心） */
	get dropY(): number {
		return -this.height * HATA_TOWER.CM - HATA_TOWER.DROP_GAP;
	}

	/** 今の駒の位置（描く側が使う） */
	get pieces(): HataTowerPiece[] {
		return this.items.map(toPiece);
	}

	get busy(): boolean {
		return this.falling != null;
	}

	public drop(x: number, angle: number): HataTowerPiece | null {
		if (this.falling != null) return null;
		const name = this.queue.shift()!;
		this.queue.push(this.draw());
		const offset = hataTowerImageOffset(this.shape(name));
		const cos = Math.cos(angle);
		const sin = Math.sin(angle);
		// 絵の中心が、狙った位置に来るように置く
		const item = this.add({
			id: this.nextId++, shape: name, angle,
			x: x - (offset.x * cos - offset.y * sin),
			y: this.dropY - (offset.x * sin + offset.y * cos),
		});
		Matter.Body.setVelocity(item.body, { x: 0, y: 3 });
		this.falling = item;
		this.calm = 0;
		this.steps = 0;
		this.landedAt = Infinity;
		return toPiece(item);
	}

	/** 1/120 秒進める。落とした駒と塔が落ち着いたら、この 1 手の結果を返す */
	public step(): { lost: number; height: number } | null {
		const grip = this.falling != null && this.steps < this.landedAt + GRIP_STEPS ? 1 : GRIP_REST;
		for (const { body, landed } of this.items) {
			const { x: vx, y: vy } = body.velocity;
			const y = body.position.y;
			if (!landed && vy > FALL_MAX && y < -10) Matter.Body.setVelocity(body, { x: vx, y: FALL_MAX });
			if (landed && y < 0) {
				Matter.Body.setAngularVelocity(body, body.angularVelocity * (1 - GRIP_SPIN * grip));
				Matter.Body.setVelocity(body, { x: vx * (1 - GRIP * grip), y: Math.min(vy, FALL_MAX * 2) });
			}
		}
		Matter.Engine.update(this.engine, HATA_TOWER.STEP_MS);

		let moving = false;
		for (const item of this.items.slice()) {
			const { body } = item;
			if (!item.landed && (Math.abs(body.velocity.y) < 1.5 || this.steps > 240)) {
				item.landed = true;
				if (item === this.falling) this.landedAt = this.steps;
			}
			// 重心が台の上面より下がったら落ちたとみなし、何にも引っかからずに落とす
			if (body.position.y > 8 && !item.out) {
				item.out = true;
				for (const part of body.parts) part.collisionFilter = { category: 1, mask: 0, group: -1 };
				Matter.Body.setVelocity(body, { x: body.velocity.x, y: 3 });
			}
			if (body.position.y > 130) this.remove(item);
			else if (hasMoved(item)) moving = true;
		}

		if (this.falling == null) {
			this.fallen += this.lost;
			this.lost = 0;
			return null;
		}
		this.steps++;
		this.calm = moving ? 0 : this.calm + 1;
		if (moving) for (const item of this.items) item.rest = toPiece(item);
		if (this.calm < CALM_STEPS && this.steps < MAX_STEPS) return null;

		// 時間切れで終わるとき、落ちている途中の駒を残さない
		for (const item of this.items.filter(i => i.out)) this.remove(item);
		const lost = this.lost;
		this.fallen += lost;
		this.lost = 0;
		this.falling = null;
		this.placed++;
		this.height = this.items.reduce((max, { body }) => Math.max(max, -body.bounds.min.y / HATA_TOWER.CM), 0);
		this.best = Math.max(this.best, this.height);
		return { lost, height: this.height };
	}

	public serialize(): HataTowerState {
		if (this.falling != null) throw new Error('The tower is moving');
		return {
			pieces: this.items.map(toPiece),
			bag: this.bag.slice(),
			queue: this.queue.slice(),
			nextId: this.nextId,
			height: this.height,
			best: this.best,
			placed: this.placed,
			fallen: this.fallen,
		};
	}

	private shape(name: string): HataTowerShape {
		const shape = this.shapes.get(name);
		if (shape == null) throw new Error(`Unknown shape: ${name}`);
		return shape;
	}

	/** よく混ぜた袋から引く。全種類が出るまで同じ駒は出ない */
	private draw(): string {
		if (this.bag.length === 0) {
			this.bag = [...this.shapes.keys()];
			for (let i = this.bag.length - 1; i > 0; i--) {
				const j = Math.floor(this.random() * (i + 1));
				[this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]];
			}
		}
		return this.bag.pop()!;
	}

	private add(piece: HataTowerPiece): Item {
		const shape = this.shape(piece.shape);
		const body = createBody(shape);
		Matter.Body.setAngle(body, piece.angle);
		Matter.Body.setPosition(body, { x: piece.x, y: piece.y });
		Matter.Composite.add(this.engine.world, body);
		const item = { id: piece.id, shape, body, landed: false, out: false, rest: null };
		this.items.push(item);
		return item;
	}

	private remove(item: Item) {
		Matter.Composite.remove(this.engine.world, item.body);
		this.items.splice(this.items.indexOf(item), 1);
		this.lost++;
	}
}

function hasMoved({ body, rest }: Item): boolean {
	return rest == null || Math.hypot(body.position.x - rest.x, body.position.y - rest.y) > CALM_MOVE || Math.abs(body.angle - rest.angle) > CALM_TURN;
}

function toPiece({ id, shape, body }: Item): HataTowerPiece {
	return { id, shape: shape.name, x: round(body.position.x), y: round(body.position.y), angle: round(body.angle) };
}
