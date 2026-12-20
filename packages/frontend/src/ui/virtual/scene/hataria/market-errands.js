/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { MathUtils } from 'three/webgpu';
import { createRng } from '../../logic/rng.js';
import { marketPlots } from './market-layout.js';

const { PI, sin, cos } = Math;
const { smoothstep, lerp } = MathUtils;
const west = 14.32, east = 136.8;
const ground = -70;
const outer = 4.47, inner = 3.018;

// 折れ線の角で歩幅が変わらないよう、経路を生成するときにだけ弧長を測る。
// 本番の各コマは体と左右の靴から同じ表を引く。方位は±πの境を解いておく。
function trace(samples, point) {
	const nodes = new Float32Array((samples+1)*4);
	let distance=0, yaw=0;
	for (let i=0; i<=samples; i++) {
		const j=4*i;
		const [x,z]=point(i/samples);
		if (i) distance+=Math.hypot(x-nodes[j-4],z-nodes[j-3]);
		nodes[j]=x;
		nodes[j+1]=z;
		nodes[j+2]=distance;
	}
	for (let j=0;j<nodes.length;j+=4) {
		const a=Math.max(0,j-4), b=Math.min(nodes.length-4,j+4);
		const angle=Math.atan2(nodes[a+1]-nodes[b+1],nodes[b]-nodes[a]);
		yaw+=Math.atan2(sin(angle-yaw), cos(angle-yaw));
		nodes[j+3]=yaw;
	}
	return { nodes, length:distance, yaw:nodes[3], exit:yaw };
}

export function pavementAt(target, leg, along) {
	const points=leg.nodes;
	let a=0, b=points.length-4;
	while (b-a>4) {
		const h=((a+b)>>3)*4;
		if (along<points[h+2]) b=h;
		else a=h;
	}
	const f=(along-points[a+2])/(points[b+2]-points[a+2]);
	target.x=lerp(points[a],points[b],f);
	target.z=lerp(points[a+1],points[b+1],f);
	target.yaw=lerp(points[a+3],points[b+3],f);
	target.y=ground+0.134*smoothstep(Math.abs(target.z+115),5.033,5.41);
}

// 同じ入口を独占しないよう、乗降場を発つ時刻だけをずらす。三往復分の行き先・
// 滞在時間を組み、帰りは車道沿いを通す。同行者は足並み、視線、立ち位置を別に持つ。
function errands(shops, side, seed, group, companion, period) {
	const random = createRng(seed);
	let duration=0, total=0;
	const legs=[];
	const point=(x,d)=>[x+companion*0.572,-115+side*d];
	function schedule(leg,travel,stay,look,action) {
		const ramp=Math.min(0.78, travel*0.25);
		legs.push({ ...leg, look, stay, travel, ramp, action, start:duration, distance:total, speed:leg.length/(travel-ramp) });
		duration+=travel+stay;
		total+=leg.length;
	}
	function bend(x,sign) {
		// 乗降場にはゆとりを取る。端の一点で踵を返さず、歩道二本を小さな弧でつなぐ。
		return trace(14, t=>point(x+sign*1.03*sin(PI*t),lerp(outer,inner,sign>0?t*t*(3-2*t):1-t*t*(3-2*t))));
	}
	function stroll(a,b,lane) {
		const length=Math.abs(b.x-a.x);
		const phase=random()*2*PI;
		const spread=lane===outer?0.132:0.064;
		const off=lane===outer?companion*0.242:-companion*0.044;
		return trace(Math.ceil(length/0.3),t=>{
			const x=lerp(a.x,b.x,t);
			const start=t*length, end=length-start;
			const walk=smoothstep(Math.min(start,end),0,2.65);
			const drift=sin(x*0.462+phase)*0.716+cos(x*0.917-phase)*0.284;
			let d=lane+(drift*spread+off)*walk;
			// 在店者と植木鉢を避け、最後の数歩でショーウインドーへ斜めに寄る。
			d+=(a.d-lane)*Math.max(0,1-Math.sqrt(start/3.94))**2;
			d+=(b.d-lane)*Math.max(0,1-Math.sqrt(Math.max(0,end)/3.94))**2;
			return point(x,d);
		});
	}
	for (let run=0;run<3;run++) {
		const visits=[{x:west,d:outer}];
		for (const half of [0,1]) {
			const choice=shops[half];
			// 隣り合う組を違う店へ分散する。同じ人の次の便は一軒先から選ぶ。
			const sector = (group + run + half) % 2;
			const stop = choice[sector + 2 * Math.floor(random() * Math.floor((choice.length + 1 - sector)/2))];
			if (random()<(companion?0.12:0.26)) continue;
			const offset = stop.i % 2 ? 2.84 : -3.56;
			const x=stop.x+offset+random()*0.42-0.21;
			const pause=3.62+random()*2.84;
			const look=-side*PI/2 + (random()-0.5)*0.72 - companion*side*0.48;
			const action=companion?'talk':stop.type==='cafe'?'order':stop.type==='theatre'?'sign':'browse';
			visits.push({x,d:Math.min(stop.frontage-3.58,6.88),pause,look,action});
		}
		visits.push({x:east,d:outer,pause:1.83,look:-side*0.65,action:'wait'});
		// 各店の滞在の中央を通過予定時刻に合わせる。買い物が何軒続いても
		// 遅れを積み重ねず、後から来た組が前の組を突き抜けないようにする。
		const outbound = period*0.508;
		let departed = 0;
		for (let i=1; i<visits.length; i++) {
			const next = visits[i];
			const leg = stroll(visits[i-1],next,outer);
			const arrival = i === visits.length-1 ? outbound-next.pause :
				(outbound-1.83)*(next.x-west)/(east-west) - next.pause*0.5;
			schedule(leg,arrival-departed,next.pause,next.look,next.action);
			departed=arrival+next.pause;
		}
		const eastWait=1.47+random()*1.46, westWait=1.63+random()*2.28;
		const turnaround=3.39;
		schedule(bend(east,1),turnaround,eastWait,side*2.38,'wait');
		const back=stroll({x:east,d:inner},{x:west,d:inner},inner);
		schedule(back,period-outbound-2*turnaround-eastWait-westWait-2.09,2.09,side*2.69,'wait');
		schedule(bend(west,-1),turnaround,westWait,-side*0.82,'wait');
	}
	return { duration,total,legs };
}

export function* marketRoutes(side) {
	const plots=[...marketPlots()].filter(p=>p.side===side && p.x>23 && p.x<124);
	const shops=[plots.filter(p=>p.x<72),plots.filter(p=>p.x>=77)];
	const rng=createRng(side>0?7209:1834);
	const period=240-6.81*side;
	const groups=18;
	for(let group=0;group<groups;group++) {
		const seed=Math.floor(rng()*0x7fffffff);
		const slot=(group+0.138*sin(1.965*group)+rng()*0.12+0.35*side+0.42);
		const start=period*slot/groups;
		const pair=group%4===1;
		for(const companion of pair?[-1,1]:[0]) {
			const path=errands(shops,side,seed,group,companion,period);
			yield { start,path,companion,side };
		}
	}
}
