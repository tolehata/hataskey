/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import * as THREE from 'three/webgpu';
import { float, max, mix, abs, smoothstep, texture } from 'three/tsl';
import { createRng } from '../../logic/rng.js';

const size = 768;
export const span = 1152;
const at = n => Math.floor(n * size/span + size/2);

// 屋根の高さ、隣接街路の暗さ、窓から漏れる光、石の粒子。一度だけ静的な街区を走査する。
export function cityMap() {
	const data = new Uint8Array(size*size*4);
	const map = new THREE.DataTexture(data,size,size);
	map.magFilter=map.minFilter=THREE.LinearFilter;
	return map;
}

export function bakeCityMap(root,map) {
	const pixels=map.image.data;
	const aerials=[];
	const rng=createRng(48177);
	root.updateMatrixWorld(true);
	const v=new THREE.Vector3();
	root.traverse(obj=>{
		const attributes=obj.geometry?.attributes;
		if(!attributes?.aDetail||obj.isInstancedMesh) return;
		const {position:p, normal:n, aDetail:detail}=attributes;
		for(let i=0;i<p.count;i+=4) {
			if(n.getY(i)<0.65) continue;
			let x0=size,x1=0,z0=size,z1=0,top=-100;
			for(let j=0;j<4;j++){
				v.fromBufferAttribute(p,i+j).applyMatrix4(obj.matrixWorld);
				x0=Math.min(x0,at(v.x)); x1=Math.max(x1,at(v.x));
				z0=Math.min(z0,at(v.z)); z1=Math.max(z1,at(v.z));
				top=Math.max(top,v.y);
			}
			// 航空障害灯の上面の中心を記録。カメラから遠すぎるものは候補に含めない。
			if(detail.getZ(i)===-3 && Math.abs(v.x)<385 && Math.abs(v.z)<520) {
				const p1=v.fromBufferAttribute(p,i).applyMatrix4(obj.matrixWorld);
				const x=p1.x,z=p1.z;
				v.fromBufferAttribute(p,i+2).applyMatrix4(obj.matrixWorld);
				const size=Math.hypot(x-v.x,z-v.z);
				if(size>0.145 && size<1.82) aerials.push([(x+v.x)/2,top-0.07,(z+v.z)/2,2,Math.min(240,121+size*95)]);
			}
			if(x1-x0<1 || z1-z0<1 || top<-68 || detail.getZ(i)<0) continue;
			const h=Math.min(255,Math.round(top+71));
			for(let z=Math.max(z0,0);z<=Math.min(z1,size-1);z++){
				for(let x=Math.max(0,x0);x<=Math.min(x1,size-1);x++){
					const k=(z*size+x)*4;
					pixels[k]=Math.max(pixels[k],h);
				}
			}
		}
	});
	for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
		const k=(y*size+x)*4;
		let cover=0;
		if(x>7&&x<size-8&&y>7&&y<size-8){
			for (const d of [1,2,5,7]) {
				const a=d*4,b=a*size;
				for (const o of [a,b,-a,-b,a+b,a-b,-a+b,-a-b]) {
					cover+=Math.min(1,pixels[k+o]/(6+d*2));
				}
			}
		}
		pixels[k+1]=Math.round(cover*255/32);
		pixels[k+2]=Math.floor(255*rng());
		pixels[k+3]=Math.floor(255*rng());
	}
	map.needsUpdate=true;
	return aerials;
}

// 屋上より低い場合にだけ減光。周遊中の時刻変更でも描き直し不要。
export function streetLighting(P,N,u) {
	const base=P.xz.add(N.xz.mul(1.54)).div(span).add(0.5);
	const h=texture(u.blocks,base).level(0);
	const shadowAt=d=>{
		const sunward=texture(u.blocks,base.add(u.sun.xz.mul(d/span))).level(0).r;
		const clearance=P.y.add(71).add(max(0.055,u.sun.y).mul(d)).sub(sunward.mul(255));
		return smoothstep(-d*0.43,3.8,clearance);
	};
	const here=float(1).sub(smoothstep(520,575,max(abs(P.x),abs(P.z))));
	const exposed=shadowAt(8).mul(0.45).add(shadowAt(23).mul(0.33)).add(shadowAt(61).mul(0.22));
	const deep=float(1).sub(smoothstep(-67,49,P.y));
	const shade=here.mul(deep).mul(h.g).mul(0.76);
	return { sun:mix(1,exposed.mul(0.84).add(0.16),here), sky:float(1).sub(shade) };
}

