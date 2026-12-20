/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import * as THREE from 'three/webgpu';
import { Fn, vec2, vec3, vec4, cameraPosition, positionWorld, texture, float, clamp, max, min, mix, floor, fract, smoothstep, abs, hash, sin, pow, dot, normalize, length, fwidth } from 'three/tsl';
import { createRng } from '../../logic/rng.js';
import { aerialPerspective } from './air.js';
import { marketLamps } from './market-layout.js';
import { streetGroves } from './street-groves.js';
import { cityVisibility } from '../city-visibility.js';
import { span,streetLighting } from './light-field.js';
import { BEACON, Facades, fadingDetail, HOME, ENGINE, OFFICE, CABIN, LAMP } from './facades.js';

// 目地と艶の違う玄武岩の敷石。飲食店と街灯に面するところには長い反射を残す。
function paving(u) {
	const mat = new THREE.MeshBasicNodeMaterial({ fog: false });
	mat.colorNode=Fn(()=>{
		const p=positionWorld.xz;
		const v=normalize(cameraPosition.sub(positionWorld));
		const field=texture(u.blocks,p.div(span).add(0.5)).level(0);
		const noise=texture(u.blocks,p.mul(0.00194).add(0.5)).level(0).ba;
		const fine=texture(u.blocks,fract(p.mul(0.0274))).level(0).ba;
		const lane=abs(p.y.add(115));
		const area=smoothstep(-12,10,p.x).mul(float(1).sub(smoothstep(136,156,p.x)));
		const avenue=area.mul(float(1).sub(smoothstep(5.9,10,lane)));
		const grid=p.mul(vec2(1.17,1.94));
		const unit=vec2(grid.x.add(fract(floor(grid.y).mul(0.5))),grid.y);
		const uv=fract(unit);
		const d=min(uv,float(1).sub(uv));
		const groove=smoothstep(0.004,0.031,min(d.x,d.y));
		const alias=float(1).sub(smoothstep(0.09,0.85,max(fwidth(grid.x),fwidth(grid.y))));
		const variation=hash(dot(floor(unit),vec2(1,629)).add(8192));
		const grain=mix(1,groove.mul(0.48).add(0.38).add(variation.mul(0.24)).add(fine.x.mul(0.15)),alias);
		const tone=mix(vec3(0.011,0.022,0.035),vec3(0.23,0.256,0.28),u.day);
		const tint=mix(tone,vec3(0.125,0.109,0.11),u.sunset.mul(0.64));
		const damp=smoothstep(0.11,0.93,noise.x.mul(0.69).add(fine.y.mul(0.17)).add(u.cloud.mul(0.43)));
		const base=tint.mul(grain).mul(float(1).sub(field.g.mul(0.82))).mul(noise.y.mul(0.39).add(0.71));
		const near=streetLighting(positionWorld,vec3(0,1,0),u);
		const sun=vec3(0.44,0.325,0.189).mul(near.sun).mul(u.day).mul(float(1).sub(u.cloud)).mul(grain);
		const promenade=abs(p.x);
		const boulevard=float(1).sub(smoothstep(6.21,9.74,promenade));
		const verge=abs(promenade.sub(4.9));
		const arc=fract(p.y.add(85).div(12)).sub(0.5).mul(12);
		const road=abs(promenade.sub(3.7));
		const lights=float(1).div(arc.mul(arc).mul(0.26).add(verge.mul(verge).mul(0.62)).add(1));
		const dashed=float(1).sub(smoothstep(0.043,0.105,road)).mul(smoothstep(0.8,1.02,abs(arc)));
		const joint=float(1).sub(smoothstep(0.08,0.18,abs(promenade.sub(4.1))));
		const median=vec3(0.19,0.427,0.713).mul(dashed.mul(0.65).add(joint.mul(0.112)));
		const bulbs=vec3(0.77,0.327,0.096).mul(lights.mul(0.83).add(0.014)).add(median).mul(boulevard);
		const bay=p.x.sub(14).div(11.5);
		const segment=fract(bay).sub(0.5);
		// 同じ灯具の下だけに光だまりと足元の陰を置く。列の境では光量を滑らかにゼロへ戻す。
		const lampIndex = floor(bay);
		const side = float(1).sub(fract(lampIndex.mul(0.5)).mul(4));
		const source = abs(p.y.add(115).sub(side.mul(3.6)));
		const spread = float(1).sub(smoothstep(0.263,0.5,abs(segment))).mul(smoothstep(12,17,p.x))
			.mul(float(1).sub(smoothstep(136,141,p.x)));
		const distance2 = segment.mul(segment).mul(132.25).add(source.mul(source));
		const contact = float(1).sub(smoothstep(0.007,0.267,distance2)).mul(spread);
		const lamp = spread.div(distance2.mul(0.543).add(1));
		const wetX=bay.add(v.x.div(max(0.095,abs(v.z))).mul(source).div(11.5)).add(fine.x.sub(0.5).mul(0.048));
		const track=abs(fract(wetX).sub(0.5));
		const shimmer=float(1).sub(smoothstep(0.005,0.198,track)).mul(damp).mul(float(1).sub(abs(v.y)));
		const cool=smoothstep(0.625,0.872,noise.g.mul(0.62).add(0.32)).mul(0.69);
		const wallTint=mix(vec3(1,0.423,0.148),vec3(0.168,0.558,0.789),cool);
		const strip=float(1).sub(smoothstep(0.009,0.039,abs(lane.sub(2.39)))).mul(smoothstep(0.12,0.16,abs(segment)));
		const blue = float(1).sub(smoothstep(0,0.2,abs(fract(lampIndex.mul(0.25)).sub(0.5))));
		const lampTint = mix(vec3(1,0.527,0.207),vec3(0.298,0.696,1),blue);
		const beam = lampTint.mul(lamp.mul(0.39).add(shimmer.mul(0.231).mul(spread).mul(float(1).sub(smoothstep(2,5,source)))));
		const line = beam.add(wallTint.mul(strip.mul(0.441))).mul(grain);
		const district=field.g.mul(field.g).mul(float(1).sub(smoothstep(0.001,0.72,field.r.mul(255))));
		const returnLight=wallTint.mul(field.b.mul(0.078).add(0.035)).mul(district);
		const speedway=bulbs.mul(grain).mul(smoothstep(6.3,14,lane));
		const ao=float(1).sub(field.g.mul(0.59));
		// 住宅棟の間を通るサービス道路。低空で視認できる車線の破線と、側道の誘導灯。
		const cells=p.div(32);
		const tile=abs(fract(cells).sub(0.5)).mul(32);
		const kerb=min(tile.x,tile.y);
		const along=max(tile.x,tile.y);
		const laneMark=float(1).sub(smoothstep(0.041,0.159,abs(kerb.sub(2.46))));
		const post=fract(along.mul(0.16)).sub(0.5);
		const roadside=float(1).div(kerb.sub(2.91).mul(kerb.sub(2.91)).mul(1.74).add(post.mul(post).mul(17)).add(1));
		const secondary=smoothstep(7.8,19,promenade).mul(smoothstep(13,32,lane)).mul(smoothstep(29,69,length(p)));
		const dotted=laneMark.mul(smoothstep(0.19,0.26,abs(post)));
		// 交差点をまたぐ灯りを両側で揃えつつ、街路ごとに舗装・色温度・灯りの間隔を変える。
		const parcel=floor(cells);
		const block=hash(dot(parcel,vec2(1,539)).add(8207));
		const lightRun=smoothstep(0.18,0.85,block.mul(0.79).add(field.b.mul(0.38)));
		const serviceTint=mix(wallTint,vec3(0.24,0.588,0.77),smoothstep(0.56,0.91,block));
		const service=serviceTint.mul(roadside.mul(0.261).add(dotted.mul(0.29))).mul(secondary)
			.mul(lightRun.mul(0.84).add(0.17)).mul(u.lights);
		const sideRoad=float(1).sub(smoothstep(2.12,3.61,kerb));
		const green=smoothstep(0.63,0.87,block).mul(smoothstep(3,6,kerb)).mul(secondary);
		const courtyard=mix(vec3(1),vec3(0.32,0.634,0.469),green).mul(block.mul(0.32).add(0.75));
		const grade=mix(courtyard,vec3(0.596,0.629,0.68),sideRoad);
		const districtFloor=base.mul(mix(vec3(1),grade,secondary));
		// 車道だけ石の目地を消す。車輪が通る二筋と縁石の雨水は、斜めから見ると光を拾う。
		const north = smoothstep(-149,-138,p.y).mul(float(1).sub(smoothstep(-129,-122,p.y))).mul(1.63);
		const quay = smoothstep(-214,-204,p.y).mul(float(1).sub(smoothstep(-188,-178,p.y))).mul(0.98);
		const avenueX = abs(p.x.add(north).add(quay));
		const roadGap = min(max(avenueX.sub(2.82),max(p.y.add(30),p.y.negate().sub(257))),
			min(max(lane.sub(2.42),abs(p.x).sub(158)),max(abs(p.x.sub(153)).sub(2.98),abs(p.y.add(66)).sub(48))));
		const roadway = float(1).sub(smoothstep(-0.068,0.024,roadGap));
		const axle = abs(abs(roadGap.add(1.26)).sub(0.72));
		const tracks = float(1).sub(smoothstep(0.09,0.42,axle)).mul(roadway);
		const gutter = float(1).sub(smoothstep(0.045,0.235,abs(roadGap)));
		const wet = damp.mul(tracks.mul(0.73).add(gutter)).mul(float(1).sub(abs(v.y)));
		const asphalt = mix(0.47,0.305,u.day).add(fine.x.mul(0.112)).sub(tracks.mul(0.085));
		const street = mix(districtFloor,tint.mul(asphalt).mul(ao),roadway).mul(float(1).sub(gutter.mul(0.46)));
		const surface=street.add(service).add(sun.mul(ao).mul(mix(0.52,0.28,max(roadway,secondary.mul(sideRoad)))).mul(float(1).sub(field.g.mul(0.6))))
			.add(wet.mul(wallTint).mul(lamp.mul(avenue).add(lights.mul(boulevard))).mul(0.385))
			.mul(float(1).sub(boulevard.mul(0.32)));
		const lit = surface.add(line.mul(avenue).add(returnLight).add(speedway).mul(u.lights.mul(0.88).add(0.12)))
			.mul(float(1).sub(contact.mul(0.69)));
		return aerialPerspective(u, lit, v, length(cameraPosition.sub(positionWorld)), near.sky);
	})();
	return mat;
}

// 車道の線は路面に沿った片面の四角形。歩道の段差や照明とまとめ、描画を増やさない。
function streetDetails(geo) {
	const paint = 0xe5ddbd, stone = 0x98a2a6, steel = 0x283239, light = 0xffbf72;
	const ground = -70;
	function stripe(x, z, w, d, color = paint, y = 0.017, kind = 0) {
		const a = x - w / 2, b = x + w / 2;
		const lo = z - d / 2, hi = z + d / 2;
		geo.quad([a, ground + y, hi], [b, ground + y, hi], [b, ground + y, lo], [a, ground + y, lo], color, kind);
	}
	// 交差点の四方から見える横断帯と、切り下げた歩道の誘導灯。
	for (const sign of [-1, 1]) {
		const z = -115 + sign * 5.75, x = sign * 5.5;
		for (let i = -4; i <= 4; i++) {
			stripe(i * 0.643, z, 0.33, 2.06);
			stripe(x, -115 + i * 0.581, 1.92, 0.292);
		}
		for (const side of [-1, 1]) {
			stripe(side * 3.07, z, 0.14, 2.44, light, 0.041, LAMP);
			stripe(x, -115 + side * 2.72, 2.11, 0.128, light, 0.04, LAMP);
		}
		stripe(sign * 1.54, z + sign * 1.77, 2.42, 0.24);
		stripe(x + sign * 1.63, -115 - sign * 1.25, 0.21, 2.2);
	}
	// 市場入口と両端の乗降場。通りから店舗へ入るところで縁石と点字ブロックを切る。
	for (let i = 0; i < 12; i++) {
		const x = 15.6 + 11.5 * i;
		const crossing = i === 0 || i === 4 || i === 8 || i === 11;
		if (crossing) {
			for (let j = -3; j <= 3; j++) stripe(x, -115 + 0.69 * j, 1.82, 0.33, 0xbdb6a1);
		}
		for (const s of [-1, 1]) {
			const z = -115 + 2.52 * s;
			const w = crossing ? 8.41 : 11.4;
			const mid = x + (crossing ? 1.47 : 0);
			geo.block(mid, ground, z, w, 0.092, 0.178, stone);
			stripe(mid, z + 0.177 * s, w, 0.11, 0xb39254);
			stripe(mid, z - 0.204 * s, w, 0.153, steel);
			for (let j = 0; j < 2; j++) {
				const grate = mid - 2.75 + 5.69 * j;
				for (let k = 0; k < 6; k++) stripe(grate + 0.091 * k, z - 0.215 * s, 0.037, 0.19, 0x879293, 0.029);
				stripe(grate, z, 0.28, 0.139, s > 0 ? light : 0xc5eaff, 0.097, LAMP);
			}
		}
		for (let j = crossing ? 1 : 0; j < 3; j++) stripe(x + j * 3.83, -115, 1.64, 0.068, 0xc3a981);
	}
	for (const x of [0, 153]) {
		for (let i = 0; i < 12; i++) {
			const z = -102 + i * 6.15;
			stripe(x, z, 0.113, 2.64);
			for (const s of [-1, 1]) {
				geo.block(x + s * 2.796, ground, z, 0.193, 0.083, 6.08, stone);
				stripe(x + s * 2.53, z, 0.091, 5.99, 0xc2b585);
				stripe(x + s * 2.796, z, 0.14, 0.35, 0xffcc8e, 0.092, LAMP);
			}
		}
	}
}

// 街区の中心が空いている所だけに低層の工房や中庭住宅を置く。
// 高さマップは1画素1.5m。道路・運河・高架の下と、夜市の動線は空ける。
function cityBlocks(geo, map) {
	const { width, height, data } = map.image;
	const step = span / width;
	const random = createRng(95183);
	const finishes = [0x75574e, 0x586779, 0xbcaa91, 0x846b55, 0x718c8a, 0x5e5357];
	const vacant = (x, z) => {
		const i = Math.floor(x / step + width / 2), j = Math.floor(z / step + height / 2);
		for (let row = j - 8; row <= j + 8; row++) {
			for (let col = i - 8; col <= i + 8; col++) {
				if (data[4 * (row * width + col)]) return false;
			}
		}
		return true;
	};
	for (let x = -448; x <= 448; x += 32) for (let z = -448; z <= 384; z += 32) {
		if (x === 0 || Math.abs(z + 115) < 18 || (Math.abs(x - 153) < 17 && z < 0 && z > -142)) continue;
		if (z < -248 && z > -428 && x > -94 && x < 282) continue;
		if (!vacant(x, z) || random() < 0.168) continue;
		const seed = Math.floor(random() * 3071);
		const tint = finishes[seed % finishes.length];
		const floors = 2 + Math.floor(4 * random() + 3 * random());
		const h = floors * 3.27;
		const w = 12 + 9 * random(), d = 13 + 8 * random();
		const side = seed % 2 ? 1 : -1;
		const roof = seed % 4 === 2 ? 0x42605a : 0x777a80;
		const kind = seed % 5;
		if (kind === 0 || kind === 1) {
			// 中庭を囲む二棟と、路面側に灯りを落とす低い渡り廊下。
			geo.block(x - side * 6.1, -70, z, 8.3, h, 20, tint, HOME, seed);
			geo.block(x + side * 7, -70, z, 6, h * 0.66, d, tint, HOME, seed + 1);
			geo.block(x, -70, z - 4, 9, 5.6, 4, 0x475965, OFFICE, seed + 2);
			geo.block(x - side * 6.1, h - 70, z, 8.64, 0.5, 20.46, roof);
		} else {
			geo.block(x, -70, z, w, h * 0.61, d, tint, OFFICE, seed, kind === 4 ? 3.6 : 0);
			geo.block(x + side * 2.3, -70 + h * 0.61, z - 1.4, w * 0.56, h * 0.39, d * 0.69, 0x596675, HOME, seed + 7);
			geo.block(x + side * 2.3, -70 + h, z - 1.4, w * 0.61, 0.6, d * 0.741, roof);
			geo.block(x + side * 2.3, -69.4 + h, z - 3.5, 3.8, 1.74, 3.32, 0x48505b);
		}
	}
}

export function buildStreets(parent,u,mat,passes=null) {
	const floor=paving(u);
	const blocks=new THREE.Group();
	parent.add(blocks);
	for(const [a,b] of [[-265,920],[-938,-414]]){
		const plate=new THREE.Mesh(new THREE.BoxGeometry(1900,10,b-a),floor);
		plate.position.set(0,-75,(a+b)/2);
		blocks.add(plate);
	}
	// 運河両端の敷地をつなぎ、遠景の建物を支える陸地を桟橋より高い位置まで延ばす。
	for(const [x,w] of [[-511,878],[604,692]]){
		const bank=new THREE.Mesh(new THREE.BoxGeometry(w,10,149),floor);
		bank.position.set(x,-75,-339.5);
		blocks.add(bank);
	}
	const geo=new Facades();
	const sources=[];
	streetDetails(geo);
	// アーケード側と海岸の角に小さいガラス入りの街灯。光芯の位置をレンズにも渡す。
	// 下から順に台座、胴、真鍮の継ぎ輪、乳白ガラス、笠。隠れる円柱の蓋を省き、
	// 一つの輪郭を回転させる。明暗は金属の溝とガラスの上下に焼いておく。
	function post(x, z, h, blue = false, arcade = false) {
		const bronze = blue ? 0x979a95 : 0xc49259;
		const metal = blue ? 0x465359 : 0x574c44;
		const collar = blue ? 0x536570 : 0x493a2e;
		const milk = blue ? 0xa8d8ed : 0xffc37b;
		const foot = 0x3d4143;
		const n = arcade ? 10 : 6;
		const profile = [
			[0,0.139], [0.08,0.139,foot,0,0.45,1.3], [0.119,0.106,bronze,0,1.08,1.49],
			[0.516,0.093,metal,0,0.64,1.2], [0.568,0.093,bronze,0,0.86,1.67],
			[0.652,0.058,collar], [h-0.275,0.037,metal,0,0.82,1.97],
			[h-0.229,0.069,bronze,0,0.68,1.9], [h-0.134,0.079,collar],
			[h-0.055,0.154,bronze,0,0.73,1.5], [h-0.012,0.154,metal],
			[h+0.077,0.158,milk,BEACON,0.16,0.58], [h+0.232,0.172,milk,BEACON,0.58,0.61],
			[h+0.339,0.178,milk,BEACON,0.61,0.19], [h+0.34,0.238,bronze,0,1.51,0.93],
			[h+0.379,0.236,collar], [h+0.464,0.077,metal,0,1.26,0.81],
			[h+0.502,0.044,bronze], [h+0.506,0,metal],
		];
		const ring = (y,r) => Array.from({ length:n }, (_,i) => {
			const a = Math.PI*2*i/n;
			return [x+Math.sin(a)*r, y-70, z+Math.cos(a)*r];
		});
		let low = ring(...profile[0]);
		for (let k = 1; k < profile.length; k++) {
			if (!arcade && (k===2 || k===4 || k===7 || k===8 || k===17)) continue;
			const [y,r,hue,kind=0,bottom=0.84,top=1.2] = profile[k];
			const high = ring(y,r);
			for (let i = 0; i < n; i++) {
				const j = (i+1)%n;
				const groove = 0.86 + 0.226*Math.cos(1.74*i + x*0.27);
				const glint = 0.92 + 0.26*Math.cos(Math.PI*2*i/n);
				geo.wash(low[i], low[j], high[j], high[i], hue, kind,
					bottom*groove, bottom*glint, top*glint, top*groove);
			}
			low = high;
		}
		if (arcade) {
			// 灯室の縦桟と通気環、路面から開閉できる小さな点検口。
			for (const side of [-1,1]) {
				geo.block(x+0.158*side,h-70.014,z,0.016,0.356,0.047,collar);
				geo.block(x,h-70.014,z+0.169*side,0.037,0.356,0.017,collar);
			}
			const door = z + (z < -115 ? 0.095 : -0.095);
			geo.block(x,-69.816,door,0.106,0.239,0.021,0x373839);
			geo.block(x,-69.784,door,0.084,0.17,0.025,0x76695b);
			for (const y of [0.21,0.37]) geo.block(x,y-70,door,0.034,0.011,0.033,bronze);
			geo.drum(x,h-69.734,z,0.183,0.017,bronze,0,0,10);
		}
		sources.push([x,h-69.84,z,blue ? 1 : 0]);
	}
	for (const { x, z, height, blue } of marketLamps()) post(x, z, height, blue, true);
	for(const s of [-1,1]) for(let i=0;i<15;i++){
		const z=-79-i*12;
		if(Math.abs(z+115)>9) post(s*4.9,z,4.6,i%3===1);
	}
	for(let i=0;i<14;i++) post(-58+i*21,-263.18,5.23,true);
	// 埠頭の鋼製の縁と路面の配管。
	for(const dir of [-1,1]){
		const z=dir<0?-265:-414;
		geo.block(0,-78,z,1899,7.8,1.2,0x516171);
		geo.block(0,-71,z,1899,0.65,1.4,0x282e3a);
		for(let i=-31;i<=31;i++){
			geo.block(i*15,-70.63,z-dir*0.32,6.5,0.063,0.89,0xe29850,ENGINE);
			geo.block(i*15,-76,z+dir*0.62,0.9,6.44,0.75,0x697579);
		}
	}
	// 運河の突き当たりには泊地の防波堤と格納庫。水面ぎりぎりに係留灯を通す。
	for(const side of [1,-1]){
		const x=side>0?258:-72;
		for(let i=0;i<9;i++){
			const z=-273.1-i*16.45;
			const h=4.79+Math.sin(i*4.7)*2.13;
			geo.block(x,-77,z,6.7,7.3,16.5,0x526173);
			geo.block(x,-70,z,7.9,0.61,16.45,0x626572);
			geo.block(x-3.35*side,-71.41,z,0.29,0.23,16.13,0xffb965,ENGINE);
			geo.block(x+3*side,-69.41,z,8.61,h,15,0x717c83,OFFICE,i+87,1.9);
			geo.block(x+3*side,-69.44+h,z,9.37,0.53,15.73,0x636774,0,0,2.25);
			geo.block(x-1.48*side,-69.63+h,z,0.26,0.21,12.66,i%3?0xffad66:0x98d8ff,ENGINE);
			geo.block(x-2.97*side,-69.41,z,0.2,5.83,0.2,0x546479);
			geo.block(x-2.97*side,-63.6,z,0.44,0.57,0.44,0xffc397,BEACON);
		}
	}
	// 対岸の車寄せと水上回廊。水際から塔へ向かって階数を上げる。
	const quay=new Facades();
	for(let j=-12;j<=17;j++){
		const x=j*21;
		const k=j+12;
		const deep=9+Math.sin(k*13.73)*1.93;
		const w=16.5+Math.sin(j*3.24)*2;
		const h=5.65+3.44*Math.cos(k*2.14);
		const tone=[0xfdb868,0x6ebcd6,0xffd7a1,0xff884a][k%4];
		quay.block(x,-77,-409,21,7.2,11,0x445059);
		quay.block(x,-69.87,-407.45,21,0.37,9.56,0x7f7b74);
		quay.block(x,-72.04,-403.39,20.7,0.22,0.26,tone,ENGINE);
		quay.block(x,-69.5,-414.25,w,h,deep,0x5e767d,OFFICE,785+k,2.1);
		quay.block(x,-69.5+h,-414.25,w+1.75,0.64,deep+1.71,0x89989d,0,0,2.36);
		quay.block(x,-69.66+h,-414.25,w+1.56,0.16,deep+1.56,tone,LAMP,0,2.31);
		quay.block(x,-66.35,-405.7,21.0,0.51,3.9,0x50575b);
		quay.block(x,-66.43,-403.76,19.61,0.18,0.08,tone,ENGINE);
		if(k%4>0) {
			quay.block(x,-68.84+h,-416.1,w*0.68,3.71,deep*0.61,0x66727a,CABIN,453+k,0.8);
			quay.block(x,-65.12+h,-416.1,w*0.74,0.46,deep*0.65,0x757980,0,0,1.1);
		}
		for(let i=0;i<5;i++){
			const u=x-8.4+i*4.2;
			quay.block(u,-76.45,-403.13,0.42,6.87,1.24,0x61605e);
			quay.block(u,-69.51,-404.31,0.34,3.32,0.34,0x6e797f);
			quay.block(u,-69.51,-403.59,0.09,1.07,0.09,0xaea99f);
			quay.block(u,-68.44,-403.59,4.2,0.08,0.096,0xada98d);
			quay.block(u,-68.59,-403.44,0.108,0.16,0.19,tone,BEACON);
		}
		if(k%3===1){
			quay.block(x,-69.5,-404.8,0.331,10.2,0.35,0x5d6975);
			quay.block(x,-59.3,-404.8,0.48,0.68,0.5,0xbbeeff,BEACON);
			sources.push([x,-59,-404.8,1,158]);
		}
	}
	const embankment=quay.mesh(blocks,mat);
	const lamps=geo.mesh(blocks,mat);
	const infill = new Facades();
	cityBlocks(infill, u.blocks);
	const trees = streetGroves(infill, u.blocks, blocks, u);
	const lowRise = infill.mesh(blocks, mat);
	lowRise.name = 'HATARIA / courtyards';
	const lightsAt = fadingDetail(lamps);
	const quayAt = fadingDetail(embankment);
	const cull=cityVisibility([lamps,embankment,lowRise,trees],24,true,passes);
	return {sources,update(camera){
		lightsAt(camera.position.y, 208, 290);
		quayAt(camera.position.y, 350, 470);
		cull(camera);
	}};
}
