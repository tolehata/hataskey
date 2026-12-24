/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { conversationSignal, conversationReply, talkIsRequest } from './dialogue.js';
import { crisisWords, everydayIntent, everydayReply } from './everyday.js';

// 発言全体を定型句と照合する。雑談の返事の一部を操作指示として抽出しない。
const conversation = { conversationSignal, conversationReply, talkIsRequest };
const chatPhrases = [
	[
		'morning',
		/^(?:おはよ(?:う|ー+|っ)?(?:ございます)?|おはです|おは|goodmorning)$/,
		['おはようございます。よく眠れましたか？', 'おはようございます。今日はどんな一日にしたいですか？'],
	],
	[
		'hello',
		/^(?:こんにちは|こんにちわ|こんちは|やっほ[ー〜]*|やあ|やぁ|どうも|もしもし|ねえ|ねぇ|hey|hi|hello)$/,
		['こんにちは。今日はどんな一日ですか？', 'こんにちは。ちょっとおしゃべりしませんか？'],
	],
	[
		'evening',
		/^(?:こんばんは|こんばんわ|ばんは|goodevening)$/,
		['こんばんは。今日はどんな一日でしたか？', 'こんばんは。もうひと息つけそうですか？'],
	],
	[
		'welcome',
		/^(?:ただいま|帰ったよ|帰ってきたよ|今帰った)$/,
		['おかえりなさい。まずはひと息つきましょう。', 'おかえりなさい。今日は何かいいこと、ありましたか？'],
	],
	[
		'longtime',
		/^(?:お?久しぶり|お?ひさしぶり|ひさびさ|久々|また来た|またきた)(?:です|だね|だな|だよ|よ|だ|ですね)?$/,
		['いらっしゃい。今日はどんな調子ですか？'],
	],
	[
		'bye',
		/^(?:またね|またあとで|また明日|バイバイ|ばいばい|さようなら|じゃあね|じゃね|行ってきます|いってきます|いってくる|もういいや|もう大丈夫|また今度|雑談はここまで|bye)$/,
		['また声をかけてくださいね。', 'またお話ししましょう。'],
	],
	[
		'night',
		/^(?:おやすみ(?:なさい)?|そろそろ寝る(?:よ)?|もう寝る(?:ね)?|goodnight)$/,
		['おやすみなさい。ゆっくり休んでくださいね。', 'また明日。いい夢を。'],
	],
	[
		'thanks',
		/^(?:(?:本当に|ほんとに|どうも|いつも|めっちゃ|とても)?(?:ありがと(?:う|ー+)?(?:ございます|ございました)?|助かった|助かる|サンキュー|さんきゅー|感謝|thanks|thankyou)(?:ね|よ|です)?){1,2}$/,
		['どういたしまして。', 'お役に立ててよかったです。'],
	],
	[
		'greet',
		/^(?:はじめまして|初めまして|よろしく(?:ね|お願いします|おねがいします)?|初めましてよろしく)$/,
		['こちらこそ、よろしくお願いします。ちょっとした雑談もできますよ。'],
	],
	[
		'well',
		/^(?:(?:そっち|あなた|きみ|君|調子|最近)(?:は|どう)?)?(?:元気|げんき|調子はどう|調子どう|調子は)(?:ですか|なの|かい|かな|してる)?$/,
		['今日もお話しできますよ。そちらはどうですか？', 'いつでもどうぞ。今日はどんな気分ですか？'],
	],
	[
		'tired',
		/^(?:今日(?:は|も)?|仕事(?:で|が)?|学校(?:で|が)?|もう|ちょっと|すごく|めっちゃ|さすがに|だいぶ|とても|なんか)*(?:疲れた|つかれた|疲れちゃった|つかれちゃった|眠れなかった|寝られなかった|へとへと|くたくた|疲れてる|しんどい|大変だった|忙しかった|寝不足|眠い|ねむい)(?:よ|です|なあ|なぁ|な|んだ|ね|かも|んです)?$/,
		['おつかれさまです。少しのんびりしませんか？', 'ひと息つきましょう。気分転換に、なぞなぞでもどうですか？'],
	],
	[
		'good',
		/^(?:今(?:日|朝)(?:は|も)?|とても|めっちゃ|なんか|すごく|わりと)*(?:いい日だった|いい一日だった|いいことがあった|よかった|楽しかった|うれしかった|嬉しかった|うれしい|嬉しい|たのしい|楽しい|最高|絶好調|元気だ|元気です|元気だよ|よく眠れた|よく寝た|すっきりした)(?:よ|です|んだ|な|ね|ぞ)?$/,
		['それはよかったです。何か印象に残ったことはありますか？', 'いいですね。その話、もう少し聞かせてください。'],
	],
	[
		'praise',
		/^(?:今日(?:も|は)?|仕事を?|勉強を?|たくさん|いっぱい|ひとつ|やっと)*(?:頑張った|がんばった|やりきった|やり切った|一つ終わった|終わった|できた|褒めて|ほめて|えらいでしょ|えらい|ほめてほしい|褒めてほしい)(?:よ|ね|んだ|ぞ|ので褒めて|から褒めて|のでほめて|からほめて)?$/,
		['おつかれさまです。今日がんばった自分に、何かごほうびをあげたいですね。', 'がんばりましたね。今日は自分をたっぷり褒めてあげましょう。'],
	],
	[
		'cheer',
		/^(?:ちょっと|少し|明日のために)?(?:応援して|背中を押して|励まして|はげまして|元気をちょうだい|元気づけて|やる気を出したい|やる気が出ない)(?:ください|ほしい)?$/,
		['まずは、いちばん小さなことを一つだけ。応援しています。', '今日はどこまでできたら満足ですか？　そこを目指していきましょう。'],
	],
	[
		'rest',
		/^(?:今日も|今日は|今日も一日|今日一日)?(?:おつかれ(?:さま|様)?|お疲れ(?:さま|様)?|おつ|お疲れさん)(?:でした|です|だね|さまです)?$/,
		['おつかれさまです。ちょうど休憩ですか？', 'おつかれさまです。ゆっくりできるといいですね。'],
	],
	['sorry', /^(?:ごめん(?:ね|なさい)?|すみません|すまん|ごめんなさいね)$/, ['気にしないでください。']],
	[
		'profile',
		/^(?:君|きみ|あなた|そっち|hatabo|ハタボ|はたぼ|チャットボット|ボット)(?:のこと|について)(?:を)?(?:教えて|おしえて|聞かせて|話して|知りたい)(?:ください|よ|ほしい)?$/,
		['はたすきーのチャットボット、HATabo（ハタボ）です。決まった話題でおしゃべりできます。なぞなぞを一問、どうですか？'],
	],
	[
		'identity',
		/^(?:(?:あなた|君|きみ|そっち)(?:は|って|の)?)?(?:誰|だれ|名前|お名前|何て名前|なんて名前|どんなボット|人間|ai|人工知能|hatabo|ハタボ|はたぼ|チャットボット|ボット|ロボット)(?:ですか|なの|なのですか|なのかな|は何|は|って何|を教えて|教えて|です|か)?$/,
		['はたすきーのチャットボット、HATabo（ハタボ）です。AIではありません。決まった言い回しに合わせて返事をします。'],
	],
	[
		'weather',
		/^(?:今日(?:は|も)?|明日(?:の|は)?|今日の|今の)?(?:天気|天気予報|お天気)(?:は|はどう|を教えて|どう|はなに|わかる|を知りたい|教えて)?$/,
		['天気予報は確認できません。そちらは今、晴れていますか？'],
	],
	[
		'sunny',
		/^(?:今日(?:は|も)?|今(?:は)?)?(?:いい天気|良い天気|快晴|晴れてる|晴れ)(?:です|よ|ね|だね|だよ|だな|だ|ですね)?$/,
		['晴れているんですね。こんな日は少し遠回りして帰るのもよさそうです。'],
	],
	[
		'rainy',
		/^(?:今日(?:は|も)?|今(?:は)?)?(?:雨|雪|曇り|雨降り|雨が降ってる|雪が降ってる)(?:だった|だったよ|でした|です|よ|ね|だね|だよ|だな|だ|ですね)?$/,
		['そんな日は、部屋でゆっくり過ごすのもいいですね。映画を観るなら、どんな作品が好きですか？'],
	],
	[
		'ordinary',
		/^(?:今日(?:は|も)?|まあまあ)?(?:普通|ふつう|ぼちぼち|まあまあ|いつも通り|特になし|特にない|とくにない|何もなかった|平和)(?:だよ|でした|だった|です|かな|よ|だね|だな)?$/,
		['いつも通りの日もいいですね。少し遊びませんか？'],
	],
	[
		'listen',
		/^(?:ねえ|ちょっと|少し)?(?:聞いて|聞いてよ|きいて|きいてよ|話を聞いて|話聞いて|お話聞いて|話したい|相談したい|聞いてほしいことがある|相談がある|話し相手になって)(?:ほしい|欲しい|よ|くれる|ください)?$/,
		['うん、聞きますよ。何がありましたか？'],
	],
	[
		'aboutFood',
		/^(?:(?:あなた|きみ|君)(?:は|の|って)?)?(?:好物|好きな食べ物|すきな食べ物|好きなおやつ|好きなごはん|好きな料理|何が好き)(?:って|は|を)?(?:なに|何|ありますか|ある|教えて|なの|ですか|何ですか|なんですか|なんだろう)?$/,
		['食べることはできませんが、名前で選ぶなら「こんぺいとう」です。好きなおやつはありますか？'],
	],
	[
		'color',
		/^(?:(?:あなた|きみ|君)(?:は|の|って)?)?(?:好きな色|すきな色)(?:は|を|って)?(?:何|なに|教えて|何色|何色ですか|何ですか|あるの)?$/,
		['選ぶなら、夕暮れの空みたいな青です。青とオレンジの境目がきれいですよね。'],
	],
	[
		'now',
		/^(?:(?:あなた|きみ|君|そっち)は)?(?:今|いま)?(?:何|なに)してる(?:の|んですか|んだい)?$/,
		['今はあなたとおしゃべりしているところです。そちらは休憩中ですか？'],
	],
	[
		'aboutBot',
		/^(?:(?:あなた|きみ|君|そっち)(?:は|の|って)?)?(?:趣味|趣味は何|好きなこと|好きなもの)(?:は|を?教えて|ってある|ある|何|は何|あるの|ですか|は何ですか|なの|の)?$/,
		['言葉遊びならお任せください。なぞなぞとダジャレ、どちらにしますか？'],
	],
	[
		'hungry',
		/^(?:なんか|そろそろ|もう|めっちゃ)?(?:おなか|お腹|はら|腹)(?:が)?(?:すいた|空いた|ぺこぺこ|減った|へった)(?:な|よ|ね|なあ|なぁ|かも)?$/,
		['今はごはんの気分ですか？　それとも、ちょっとおやつ？'],
	],
	[
		'food',
		/^(?:(?:今日|今夜|明日)(?:の|は)?)?(?:(?:朝|昼|晩|夜)?(?:ご飯|ごはん|飯|おやつ|夕飯|ランチ)(?:は|に)?)?(?:何|なに)(?:を|に)?(?:食べよう|食べよ|食べたい|しよう|がいい)(?:かな|か|かなぁ|か迷う|と思う)?$/,
		[
			'温かいものなら、卵とじうどんはどうですか？　軽めなら、おにぎりとおみそ汁もいいですね。',
			'トマトとチーズのトーストはどうでしょう。こんがり焼くとおいしそうです。',
		],
	],
	['chat', null, ['のんびり話しましょう。今日はどんな一日でしたか？', 'もちろんです。最近、何かにハマっていますか？']],
	[
		'relax',
		/^(?:のんびり|まったり|ゆっくり)(?:雑談|おしゃべり|お話|話そ(?:う)?|したい|休みたい|する|しよ(?:う)?|雑談しよ(?:う)?)?$/,
		['のんびりいきましょう。最近、何かにハマっていますか？', 'お茶を飲むなら、今日はコーヒーと紅茶のどちらがいいですか？'],
	],
	[
		'joke',
		/^(?:(?:なにか|何か|なんか|面白い|おもしろい|楽しい|笑える|くだらない|おもしろいもの))*(?:話|はなし|こと|事|冗談|ダジャレ|だじゃれ|小話|ジョーク)(?:を|が)?(?:聞きたい|ある|聞かせて|言って|いって|して|話して|ちょうだい|教えて|お願い|ない)?$/,
		[
			'カレーをひと晩寝かせたら、朝になっても起きてくれません。',
			'「このイス、いくらですか？」「座ってみて、いいっすねって言ってくれたら半額です」',
		],
	],
	['riddle', /^(?:なぞなぞ|ナゾナゾ|謎々|クイズ)(?:で遊ぼう|がいい|にする|を?出して|を?お願い|を?やりたい|しよう|やろう|して|ください)?$/, []],
	[
		'game',
		/^(?:じゃんけん|ジャンケン)(?:ぽん|しよ(?:う)?|やろ(?:う)?|しない|したい|で遊ぼう|しませんか|して)?$/,
		['じゃんけん、ぽん！　グー、チョキ、パー、どれを出しますか？'],
	],
];
const chatRiddles = [
	['削って使うたびに短くなる文房具は何でしょう？', '鉛筆', /^(?:えんぴつ|鉛筆|エンピツ)$/, '芯を削って使います。'],
	['上から読んでも下から読んでも同じ、赤い野菜は何でしょう？', 'トマト', /^(?:トマト|とまと)$/, 'ケチャップの材料です。'],
	['穴がたくさん開いているのに、水を吸えるものは何でしょう？', 'スポンジ', /^(?:スポンジ|すぽんじ)$/, 'お皿を洗うときに使います。'],
];
const chatInterests = [
	['ゲーム', 'ゲームに夢中なんですね。じっくり一人で遊ぶのと、みんなで遊ぶのはどちらが好きですか？'],
	['読書|本', '本の世界に入り込むと、時間を忘れますよね。'],
	['音楽|歌', 'お気に入りの曲があると、いつもの道も少し違って感じられそうです。'],
	['映画|アニメ|ドラマ', '映像作品って、見終わったあとも余韻が残るのがいいですよね。'],
	['絵|イラスト|お絵描き|お絵かき|写真', '同じ景色でも、人によって切り取るところが違うのが面白いですよね。'],
	['散歩|旅行', 'ふらっと寄り道して、いいお店に出会えたりすると嬉しいですよね。'],
	['猫|ねこ|ネコ', '猫がのびをしている姿、見ているだけで和みますね。'],
	['犬|いぬ|イヌ', '犬がしっぽを振って駆け寄ってくるところ、想像するだけで和みますね。'],
	[
		'カレー|ラーメン|お寿司|寿司|おにぎり|うどん|そば|パスタ|パン|チョコ|チョコレート|プリン|アイス|クッキー|ケーキ|たい焼き|コーヒー|紅茶|お茶',
		null,
	],
].map(([words, reply]) => [
	new RegExp(
		'^(?:最近|いま|今|私は|僕は)?(' +
			words +
			')(が好き|好き|がすき|すき|が大好き|大好き|にはまってる|にハマってる|に夢中|にハマった|派|かな|です|だよ)?(?:だよ|なんだ|です|だね|かな|がいい)?$',
	),
	reply,
]);
const chatText = (text) =>
	text
		.normalize('NFKC')
		.toLowerCase()
		.trim()
		.replace(/[\s。、,.!！?？…♪〜~♡]|\uFE0F/gu, '')
		.replace(/(?:\p{Extended_Pictographic}|\p{Emoji_Modifier})+$/gu, (emotes) => (/^[✊✋✌]/u.test(emotes) ? emotes[0] : ''))
		.replace(/([よわぞすかねた])ー+$/u, '$1');

// 「お話」「お話し」のどちらも受け付ける。誘いの文全体に一致する場合に限り、引用されたノートやタスクと区別する。
function chatInvitation(phrase) {
	const s = phrase
		.replace(
			/^(?:(?:私|僕|ぼく|俺|わたし|自分|君|あなた)と|ちょっとだけ|ちょっと|ちょいと|少しだけ|少し|すこし|気軽に|一緒に|いっしょに|何か|なんか|今から|今|いま|暇だから|ひまだから|楽しく|のんびり|まったり|ゆっくり|気分転換に)+/,
			'',
		)
		.replace(/(?:ー+|(?<!し)よ[ーぉ]*|ね|なあ|なぁ|っ|ぜ|です[〜~]*)$/, '');
	if (
		/^(?:何を?|なにを?)?(?:話|はな|喋|しゃべ)(?:そう?|ろう?|さない|らない|したい|りたい|しませんか|りませんか|して|って|しかけて)(?:か|っか|ほしい|ください|くれる|くれない|みよう)?$/.test(
			s,
		)
	) return true;
	if (
		/^(?:お話し?|おはなし|話|雑談|ざつだん|おしゃべり|お喋り|おしゃべり相手|世間話|会話|おしゃべりタイム|お喋り相手|話し相手)(?:を|が|でも|に)?(?:しよ(?:う|っか)?|しましょう|して|しません|しない|しないです|してほしい|したい|したいんだ|したいんです|したくなった|してみたい|してくれる|してください|しようぜ|いい|できる|できます|しよっか|いかが|もいい|なって|お願い|付き合って|しようよ)?(?:か|かな|ください|ですか|ほしい|くれない)?$/.test(
			s,
		)
	) return true;
	return /^(?:遊ぼう?|遊んで|かまって|暇|ひま|退屈|ひまつぶし|暇つぶし|話しかけて|おしゃべりして|しゃべって)(?:だ|だな|なの|かい|か|ですか|しよう|したい|して|しない|ください|ほしい)?$/.test(
		s,
	);
}

function smallTalkIntent(raw, state = {}) {
	// つらい気持ちは、長い文や改行のある文でも受け取る。引用した本文（「」の中）の検索や投稿とは区別する。
	if (!/[「『"“]/u.test(raw) && crisisWords.test(raw) && !conversation.talkIsRequest(raw)) return { kind: 'chat', topic: 'crisis', settled: true };
	if (raw.length > 100 || /[「『"“\n]/u.test(raw)) return;
	const greeting = chatText(raw);
	const phrase = greeting.replace(/^(?:こんにちは|こんばんは|おはよう(?:ございます)?|やっほー|ねえ|ねぇ)/, '') || greeting;
	if (!phrase) return;
	const choose = (name, other = {}) => ({ kind: 'chat', topic: name, ...other });
	if (state.topic === 'riddle' && state.index != null) {
		const q = chatRiddles[state.index];
		const guess = phrase.replace(/(?:かな|ですか|だよ|でしょ|だ|です)$/, '');
		if (q?.[2].test(guess)) return choose('solved', { index: state.index });
		if (/^(?:もう少し|もうちょっと)?(?:ヒント|ひんと)(?:ちょうだい|ください|を?教えて)?$/.test(phrase)) return choose('hint', { index: state.index });
		if (
			/^(?:答え|こたえ|正解|降参|ギブアップ|わからない|わかりません|分からない|わかんない|分かんない)(?:は|を?教えて|です|なに)?$/.test(phrase)
		) return choose('solution', { index: state.index });
	}
	if (state.topic === 'game' && /^(?:ぐー|グー|チョキ|ちょき|パー|ぱー|✊|✌|✋)$/.test(phrase)) return choose('hand', { hand: phrase });
	if (
		/^(?:もう一回|もう一問|もうひとつ|もう1回|もう1問|もう1つ|ほかには|もう一つ)(?:やろう|お願い|出して)?$/.test(phrase) &&
		['game', 'riddle', 'joke', 'food'].includes(state.topic)
	) return choose(state.topic);
	if (state.topic === 'hungry' && /^(?:おやつ|ごはん|ご飯|甘いもの)(?:かな|がいい|の気分)?$/.test(phrase)) return choose(/ご/.test(phrase) ? 'food' : 'snack');
	if (state.topic === 'snack' && /^(?:あんこ|餡子|カスタード)(?:かな|がいい|が好き)?$/.test(phrase)) return choose('filling', { custard: /カスタード/.test(phrase) });
	if (state.topic === 'morning' && /^(?:あまり|全然|よく|あんまり)?(?:眠れなかった|寝てない|ねてない|寝られなかった)(?:よ|です)?$/.test(phrase)) return choose('tired');
	if (state.topic === 'weather' && /^(?:晴れ|曇り|雨|雪|晴れてる|降ってる|雨だ|晴れだ)(?:よ|です|だね)?$/.test(phrase)) return choose('sky', { sun: /晴/.test(phrase) });
	if (chatInvitation(phrase) && phrase !== 'のんびり雑談') return choose('chat');
	const everyday = everydayIntent(raw, greeting, state) ?? (phrase === greeting ? undefined : everydayIntent(raw, phrase, state));
	const known = !everyday && chatPhrases.some(([, pattern]) => pattern?.test(phrase));
	if (everyday && !known) return choose(everyday.topic, { ...everyday, settled: true });
	const interests = phrase.match(
		/^(?:あなた|君|きみ|そっち)?(?:の)?(?:好きな|すきな)(音楽|ゲーム|映画|アニメ|小説|本|漫画|動物|飲み物)(?:を)?(?:教えて|おしえて)(?:よ|ください)?$/,
	);
	const signal = interests ? 'yourTurn' : !conversation.talkIsRequest(phrase) && conversation.conversationSignal(phrase, state);
	const dialogue = (turn) =>
		choose('dialogue', {
			turn,
			speech: raw
				.normalize('NFKC')
				.replace(/[\s。、,.!?…♪〜~♡]+/gu, '')
				.slice(0, 240),
			asked: /[?？]\s*$/.test(raw),
		});
	if (signal && (state.story || signal !== 'continue')) return dialogue(signal);
	for (const [name, pattern] of chatPhrases) if (pattern?.test(phrase)) return choose(name);
	if (signal) return dialogue(signal);
	if (
		/^(?:うん|はい|そうだね|そうです|そうだよ|いいね|いいよ|ぜひ|もちろん|お願い|そうしよう|いや|いいえ|ううん|まあね)$/.test(phrase) &&
		state.topic
	) {
		const yes = !/^(?:いや|いいえ|ううん)$/.test(phrase);
		if (state.topic === 'riddle' && state.index != null) return choose(yes ? 'hint' : 'solution', { index: state.index });
		if (state.topic === 'weather') return choose('sky', { sun: yes });
		if (['morning', 'well'].includes(state.topic)) return choose(yes ? 'good' : 'tired');
		if (!yes) return choose('rest');
		if (state.topic === 'tired' && state.counts?.tired % 2 === 0) return choose('riddle');
		return choose('relax');
	}
	for (const [i, [pattern]] of chatInterests.entries()) {
		const match = phrase.match(pattern);
		if (match && (match[2] || ['relax', 'chat', 'good', 'aboutFood', 'listen'].includes(state.topic))) {
			return choose('interest', { index: i, subject: match[1] });
		}
	}
	if (
		state.topic === 'interest' &&
		/^(?:一人|ひとり|みんな|皆|友達)(?:で|が|と)?(?:遊ぶ|遊ぶの|遊ぶのが)?(?:好き|派|かな|だよ|です|がいい)?$/.test(phrase)
	) {
		return choose('playStyle', { single: /一人|ひとり/.test(phrase) });
	}
}

// なぞなぞ・じゃんけんなど、下で返事を組み立てる話題。それ以外の話題は everyday.js が受け持つ。
const gameTopics = new Set(['miss', 'interest', 'playStyle', 'riddle', 'hint', 'solved', 'solution', 'hand', 'snack', 'filling', 'sky']);

function smallTalkReply(d, state = {}) {
	const topic = d.topic,
		n = state.counts?.[topic] || 0;
	const response = (text, next = topic, choices = [], index) => ({
		text,
		choices,
		next: { topic: next, index, counts: { ...state.counts, [topic]: n + 1 } },
	});
	if (topic === 'dialogue') return conversation.conversationReply(d, state, response);
	if (!chatPhrases.some((it) => it[0] === topic) && !gameTopics.has(topic)) return everydayReply(d, state, (text, next, choices) => response(text, next, choices));
	if (topic === 'miss') return response('惜しい！　もう一度考えてみますか？', 'riddle', ['ヒント', '答えを教えて'], d.index);
	if (topic === 'interest') return response(chatInterests[d.index][1] || d.subject + '、いいですね。おいしいものの話をしていると、おなかがすいてきそうです。');
	if (topic === 'playStyle') return response(d.single ? '自分のペースで、じっくり遊べるのがいいですね。' : '一緒に遊ぶと、ちょっとした失敗も笑い話になったりしますね。');
	if (topic === 'riddle') {
		const i = n % chatRiddles.length;
		return response(chatRiddles[i][0], topic, ['ヒント', '答えを教えて'], i);
	}
	if (topic === 'hint') return response(chatRiddles[d.index][3], 'riddle', ['答えを教えて'], d.index);
	if (topic === 'solved' || topic === 'solution') return response((topic === 'solved' ? '正解！　' : '答えは') + '「' + chatRiddles[d.index][1] + '」です。', 'riddle', ['もう一問']);
	if (topic === 'hand') {
		const mine = n % 3,
			other = /グー|ぐー|✊/.test(d.hand) ? 0 : /チョキ|ちょき|✌/.test(d.hand) ? 1 : 2;
		const result = mine === other ? 'あいこです。' : (mine + 1) % 3 === other ? '今回は私の勝ちです。' : 'あなたの勝ちです！';
		return response('私は' + ['グー', 'チョキ', 'パー'][mine] + '。' + result, 'game', ['もう一回']);
	}
	if (topic === 'snack') return response('焼きたてのたい焼き、どうですか？　あんことカスタード、どちらが好きですか？');
	if (topic === 'filling') return response(
			d.custard
				? 'カスタード派なんですね。パリッとした皮にとろっとしたクリーム、いい組み合わせですね。'
				: 'あんこ派なんですね。しっぽまでぎっしり詰まっているとうれしいですよね。',
		);
	if (topic === 'sky') return response(d.sun ? '晴れているんですね。外でひと息つくのもよさそうです。' : 'そんな日は、部屋でゆっくり過ごすのもいいですね。');
	const replies = chatPhrases.find((it) => it[0] === topic)?.[2];
	const examples = {
		chat: ['話題を出して', 'なぞなぞ', 'じゃんけん'],
		profile: ['なぞなぞ', '話題を出して'],
		aboutBot: ['なぞなぞ', 'ダジャレを言って'],
		ordinary: ['じゃんけん', 'なぞなぞ'],
		joke: ['もう一つ'],
		food: ['ほかには'],
		game: ['グー', 'チョキ', 'パー'],
		hungry: ['ごはん', 'おやつ'],
	}[topic];
	return response(replies[n % replies.length], topic, examples);
}

export { smallTalkIntent, smallTalkReply };
