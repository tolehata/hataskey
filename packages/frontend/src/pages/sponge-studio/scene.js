// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import * as T from 'three';
import { clamp } from './mold.js';
import { makeSurface } from './surface.js';
import { foamMaterial } from './material.js';
import { lens } from './lens.js';
import { bench } from './bench.js';
import { water } from './water.js';
import { threads } from './threads.js';
import { rooms } from './rooms.js';

const point = (p) => new T.Vector3(...p);
// 視点は作業面より下に回さない。最も低くても床と壁の境が見える高さで止める。
const lowest = 0.075;

export class StudioScene {
	constructor(canvas) {
		this.canvas = canvas;
		const context = canvas.getContext('webgl2', { antialias: true, alpha: false });
		if (!context) throw Error('WebGL 2 required');
		this.renderer = new T.WebGLRenderer({ canvas, context, antialias: true });
		this.scene = new T.Scene();
		this.scene.background = new T.Color(0xbfd9de);
		this.camera = new T.PerspectiveCamera(24, 1, 0.07, 130);
		this.ray = new T.Raycaster();
		this.bench = bench();
		this.material = foamMaterial(this.bench);
		this.flare = true;
		this.homePitch = rooms[0].pitch;
		this.lens = lens(this.bench);
		this.scene.add(this.lens.mesh);
		this.scene.add(this.bench.floor, this.bench.surround);
		this.water = water(this.scene, this.bench);
		this.threads = threads(this.scene);
		this.resize();
	}
	setWorld(world) {
		this.world = world;
		this.water.clear();
		this.material.setMold(world.mold);
		this.build();
		this.frame();
	}
	build() {
		if (this.mesh) {
			this.scene.remove(this.mesh);
			this.mesh.geometry.dispose();
		}
		const w = this.world,
			s = (this.surface = w.staticSurface ?? makeSurface(w));
		const geometry = new T.BufferGeometry();
		const attr = (key, data, size) => geometry.setAttribute(key, new T.BufferAttribute(data, size));
		geometry.setIndex(new T.BufferAttribute(s.index, 1));
		attr('axis', s.axis, 3);
		attr('normal', s.normal, 3);
		attr('position', s.position, 3);
		attr('rest', s.rest, 3);
		attr('detail', s.material, 3);
		attr('uv', s.uv, 2);
		attr('condition', s.state, 2);
		this.mesh = new T.Mesh(geometry, this.material);
		this.mesh.frustumCulled = false;
		this.scene.add(this.mesh);
		this.version = w.version;
		this.wasSleeping = false;
		this.lastWet = new Float64Array(w.cols.length);
		this.update();
	}
	update() {
		const g = this.mesh.geometry;
		g.attributes.normal.needsUpdate = true;
		g.attributes.position.needsUpdate = g.attributes.condition.needsUpdate = true;
		g.boundingSphere = null;
		this.dirty = true;
	}
	resize() {
		const r = this.canvas.getBoundingClientRect();
		this.width = Math.max(1, r.width);
		this.height = Math.max(1, r.height);
		this.camera.aspect = this.width / this.height;
		const scale = Math.min(globalThis.devicePixelRatio || 1, 2, Math.sqrt(2500000 / (this.width * this.height)));
		this.scale = scale;
		this.lightweight = false;
		this.slowFrames = 0;
		this.renderer.setDrawingBufferSize(this.width, this.height, scale);
		this.frame();
	}
	get flare() {
		return this.enableFlare;
	}
	set flare(value) {
		this.enableFlare = !!value;
	}
	get view() {
		return { ...this.orientation };
	}
	set view(v) {
		this.orientation = { ...this.orientation, ...v };
		this.orientation.zoom = clamp(this.orientation.zoom, 0.45, 2.3);
		this.orientation.pitch = Math.max(lowest, this.orientation.pitch);
		this.customView = true;
		this.orbit();
	}
	saveView() {
		return {
			view: this.view,
			frameDistance: this.frameDistance,
			customView: this.customView,
			aspect: this.camera.aspect,
		};
	}
	restoreView(snapshot) {
		// 元の World を setWorld で戻した後に呼ぶ。画面比が同じなら、切れ端が
		// 広がっていても撮影距離を求め直さず、離れる直前の構図をそのまま保つ。
		this.orientation = { ...snapshot.view };
		this.customView = snapshot.customView;
		this.frameDistance = snapshot.aspect === this.camera.aspect ? snapshot.frameDistance : this.fitDistance();
		this.orbit();
	}
	// 背景と、その背景での初めの視点。視点は次の resetView から変わる。
	setRoom(index, pitch = rooms[index].pitch) {
		this.bench.room.value = index;
		this.homePitch = pitch;
	}
	// 背景を選ぶ板の絵。いまの工房を背景ごとに描いて、小さなキャンバスに写す。
	portraits(canvases) {
		if (!this.world || this.renderer.getContext().isContextLost()) return;
		const saved = this.saveView(),
			room = this.bench.room.value,
			{ width: w, height: h } = this.canvas;
		const crop = Math.min(w, h * 1.5);
		canvases.forEach((canvas, index) => {
			this.bench.room.value = index;
			this.orientation = { yaw: 0.43, pitch: Math.min(rooms[index].pitch, 0.5), zoom: this.camera.aspect < 0.82 ? 0.5 : 0.95 };
			this.orbit();
			this.renderer.render(this.scene, this.camera);
			canvas
				.getContext('2d')
				?.drawImage(this.canvas, (w - crop) / 2, (h - crop / 1.5) * 0.42, crop, crop / 1.5, 0, 0, canvas.width, canvas.height);
		});
		this.bench.room.value = room;
		this.restoreView(saved);
		this.renderer.render(this.scene, this.camera);
	}
	resetView() {
		this.customView = false;
		this.frame();
	}
	frame() {
		if (!this.customView) this.orientation = { yaw: this.camera.aspect < 0.82 ? 0.54 : 0.43, pitch: this.homePitch ?? rooms[0].pitch, zoom: 1 };
		this.frameDistance = this.fitDistance();
		this.orbit();
	}
	fitDistance() {
		const { aspect, fov } = this.camera;
		const { yaw, pitch } = this.orientation;
		const half = Math.tan((fov * Math.PI) / 360);
		const horizontal = half * Math.min(1.04, aspect * (aspect < 0.82 ? 0.89 : 0.608));
		const vertical = half * 0.69;
		// 各頂点の奥行きも含めて、初期構図の枠に入る最短の撮影距離を求める。
		// 距離は視点リセット、型や画面サイズの変更まで固定し、投げたりちぎったりしてもカメラを動かさない。
		const p = this.surface?.position;
		let distance = 2.62 / horizontal;
		const sy = Math.sin(yaw),
			cy = Math.cos(yaw),
			sp = Math.sin(pitch),
			cp = Math.cos(pitch);
		for (let i = 0; p && i < p.length; i += 3) {
			const x = p[i],
				y = p[i + 1],
				z = p[i + 2] - 0.59,
				front = x * sy - y * cy;
			const depth = front * cp + z * sp;
			distance = Math.max(
				distance,
				depth + Math.abs(x * cy + y * sy) / horizontal,
				depth + Math.abs(z * cp - front * sp) / vertical,
			);
		}
		return distance;
	}
	orbit() {
		const { yaw: y, pitch: p, zoom } = this.orientation,
			c = this.camera;
		const distance = this.frameDistance / zoom;
		const target = new T.Vector3(0, 0, 0.59);
		c.position
			.set(Math.sin(y) * Math.cos(p), -Math.cos(y) * Math.cos(p), Math.sin(p))
			.multiplyScalar(distance)
			.add(target);
		c.up.set(-Math.sin(y) * Math.sin(p), Math.cos(y) * Math.sin(p), Math.cos(p));
		c.lookAt(target);
		// 細いペインで最大まで引いても作業台の奥まで描画する。通常の精度は変えない。
		c.far = Math.max(130, distance + 24);
		c.updateProjectionMatrix();
		c.updateMatrixWorld();
	}
	project(p) {
		const v = point(p).project(this.camera),
			r = this.canvas.getBoundingClientRect();
		return { x: r.left + (v.x + 1) * r.width * 0.5, y: r.top + (1 - v.y) * r.height * 0.5 };
	}
	pointer(x, y) {
		const r = this.canvas.getBoundingClientRect();
		this.ray.setFromCamera(
			new T.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2),
			this.camera,
		);
		return this.ray.ray;
	}
	unproject(x, y, refPoint) {
		const n = this.camera.getWorldDirection(new T.Vector3());
		const plane = new T.Plane().setFromNormalAndCoplanarPoint(n, point(refPoint));
		return this.pointer(x, y).intersectPlane(plane, new T.Vector3()).toArray();
	}
	plane(x, y, z = 0) {
		const ray = this.pointer(x, y);
		if (Math.abs(ray.direction.z) < 1e-5) return null;
		const distance = (z - ray.origin.z) / ray.direction.z;
		if (distance < 0 || !Number.isFinite(distance)) return null;
		return ray.at(distance, new T.Vector3()).toArray();
	}
	pick(x, y) {
		if (!this.mesh || this.world.staticSurface) return null;
		this.pointer(x, y);
		const h = this.ray.intersectObject(this.mesh, false)[0];
		if (!h) return null;
		const { uv, face, point, normal, barycoord } = h,
			s = this.surface,
			w = this.world;
		const part = s.part[face.a];
		const height =
			barycoord.x * s.material[3 * face.a] +
			barycoord.y * s.material[3 * face.b] +
			barycoord.z * s.material[3 * face.c];
		return {
			part,
			id: w.at(uv.x, uv.y, part),
			u: uv.x,
			v: uv.y,
			layer: clamp(Math.round(2 * height), 0, 2),
			point: point.toArray(),
			normal: normal.normalize().toArray(),
		};
	}
	emit(event) {
		// 裂け目の両端の現在位置と寿命は world.fibres から描画時に読む。
		// 水場のある世界の絞りや床への給水は、物理側の飛沫と水面だけを描く。
		if (this.world?.floor && (event.type === 'drop' || event.floor)) return;
		if (event.type !== 'rip') this.water.spray(event);
	}
	get active() {
		return this.water.active || !!this.world?.fibres.length;
	}
	render(dt = 0) {
		if (!this.world) return;
		// 連続してフレームが遅れた場合だけ解像度を下げ、静止時に戻す。
		const idle = this.world.sleeping && !this.active;
		this.slowFrames = dt > 0.03 && !idle ? this.slowFrames + 1 : 0;
		if (this.lightweight ? idle : this.slowFrames >= 7) {
			this.lightweight = !this.lightweight;
			this.renderer.setDrawingBufferSize(this.width, this.height, this.scale * (this.lightweight ? 0.72 : 1));
		}
		if (this.version !== this.world.version) this.build();
		else if (
			!this.world.staticSurface &&
			(!this.world.sleeping || !this.wasSleeping || this.world.cols.some((c) => c.water !== this.lastWet[c.id]))
		) {
			this.surface.update();
			this.update();
		}
		this.wasSleeping = this.world.sleeping;
		if (this.wasSleeping && this.dirty) {
			for (const c of this.world.cols) this.lastWet[c.id] = c.water;
		}
		if (this.dirty) {
			this.bench.shadows(this.renderer, this.mesh.geometry);
			this.dirty = false;
		}
		this.water.render(this.world, clamp(dt, 0, 0.066), this.flare, this.surface);
		this.lens.update(this.camera, this.flare);
		this.threads.render(this.world);
		this.renderer.render(this.scene, this.camera);
	}
	disposeResources() {
		this.lens.dispose();
		this.water.dispose();
		this.threads.dispose();
		this.material.dispose();
		this.mesh?.geometry.dispose();
		this.bench.dispose();
	}
	dispose() {
		this.disposeResources();
		this.renderer.dispose();
	}
}
