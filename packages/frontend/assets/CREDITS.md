# 素材クレジット

## HataFeed・Hatask・Hatady・HataGoes・Hataskey Appのアイコンとモーション

4アプリと、HataIgoを含むHataskey Appの独自アイコン・ロゴの図形、独自のモーション・アニメーション（SVG・CSS・JavaScript）は [AGPL-3.0-only](../../../LICENSE) で配布します。本番の実装は [HataFeatureIcon.vue](../src/components/HataFeatureIcon.vue)、[HataAppLogo.vue](../src/components/HataAppLogo.vue)、[HataAppNavIcon.vue](../src/components/HataAppNavIcon.vue)、[HataAppWordmark.vue](../src/components/HataAppWordmark.vue)、[HatagoesMergeMotion.vue](../src/components/hatagoes/motion/HatagoesMergeMotion.vue)、[HatagoesStoryMotion.vue](../src/components/hatagoes/motion/HatagoesStoryMotion.vue)、[hatagoes-story-artwork.js](../src/components/hatagoes/motion/hatagoes-story-artwork.js) を参照してください。

ロゴ用のRighteousと、モーションで使用するZen Kaku Gothic New・Zen Maru Gothicを含むフォント資産はSIL OFL 1.1です。詳細は[フォントのNOTICE](./fonts/NOTICE.md)を参照してください。Tabler Iconsやその他の第三者素材も、それぞれのライセンス条件に従います。

## LTLパンチの拳

LTLパンチの拳のSVG画像は [Twemoji](https://github.com/discord/twemoji) に由来します。Twemoji graphics © Twitter, Inc. and other contributors（Jason Sofonia & Justine De Cairesを含む）。画像は [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)（[法文・免責事項](https://creativecommons.org/licenses/by/4.0/legalcode.en)）、TwemojiのプログラムコードはMITライセンスです。

拳の表示にはCSSで拡大・回転・移動・透過・影を適用しています。SVG原本は変更していません。この使用は制作者や管理者がHataskeyを公認・推奨することを意味しません。対象は🤛（`1f91b.svg`）、👊（`1f44a.svg`）、🤜（`1f91c.svg`）の3画像です。既存依存`@discordapp/twemoji 16.0.1`の`dist/svg/`に含まれる原本を使用しています。

## HataIgo

HataIgo の独自アイコン・ロゴ、盤・石の図形と質感（SVG・CSS・JavaScript）は、既存の独自アイコンと同じ [AGPL-3.0-only](../../../LICENSE) で配布します。Copyright Tolehata and hatasaba-project。HataGoesの一覧アイコンは、上記の共通コンポーネント `HataFeatureIcon.vue` に実装しています。写真のテクスチャや他の囲碁ソフトの素材は使用していません。利用者のアバター画像の権利は、それぞれの権利者に帰属します。この表記によってアバターを AGPL に変更するものではありません。

操作ボタンなどのアイコンには既存依存 `@tabler/icons-webfont 3.35.0` の [Tabler Icons](https://github.com/tabler/tabler-icons)（MIT License, Copyright (c) 2020-2025 Paweł Kuna）を使用しています。HataIgo 自身は Lucide / Feather のアイコンを取り込んでいません。同梱フォントは [フォントの NOTICE](./fonts/NOTICE.md) を参照してください。

絵文字表示は利用者の共通設定に従います。Twemoji を選ぶときは上記の Twemoji graphics（CC BY 4.0）を、Fluent Emoji を選ぶときは既存の `fluent-emojis` サブモジュール（[Microsoft Fluent Emoji](https://github.com/misskey-dev/emojis)、MIT License、Copyright Microsoft Corporation）を使います。どちらも自己ホストです。Fluent Emoji の同梱ライセンスは [`fluent-emojis/LICENSE`](../../../fluent-emojis/LICENSE) にあります。native 設定、または画像が見つからない場合はシステムフォント表示へフォールバックします。

リアクションの 👏（`1f44f.svg`）・😮（`1f62e.svg`）・🤔（`1f914.svg`）・😂（`1f602.svg`）・🔥（`1f525.svg`）・🙏（`1f64f.svg`）は、既存依存 `@discordapp/twemoji 16.0.1` の `dist/svg/` に含まれる [Twemoji](https://github.com/discord/twemoji) の原本です。Twemoji graphics © Twitter, Inc. and other contributors（Jason Sofonia & Justine De Caires を含む）。画像は [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)（[法文・免責事項](https://creativecommons.org/licenses/by/4.0/legalcode.en)）、プログラムコードは MIT ライセンスです。SVG 原本は変更せず、表示サイズのみ CSS で調整します。制作者や管理者による Hataskey の公認・推奨を意味しません。

## つみつみハタキュの音

効果音と BGM「わたぐものワルツ」は、このゲームのために作りました。効果音は Python による合成、BGM は OpenAI Sound で生成した演奏に、合成した旋律を加えたものです。作り方とライセンスは [音の README](./sounds/hatakyu-tower/README.md) を参照してください。

## スポンジ工房

Hataskey Games の `sponge-studio/banner-wide.webp` と `sponge-studio/banner-compact.webp` は、[スポンジ工房](../src/pages/sponge-studio/scene.js)で水を含ませたスポンジを絞り、左右に引き離した瞬間を、画面の幅に合わせて別々の構図で書き出したものです。タイトルは画面上で表示します。

効果音は Web Audio API で生成しています。

## 設定画面の UI の縮図

設定画面で UI を選ぶときに表示する `settings/ui-*.jpg` の 9 枚は、Hataskey の各 UI の画面を撮影して縮小したものです。写っているユーザーとノートは撮影用の見本で、第三者の素材は使用していません。ハタキュの絵の権利は [ハタキュの NOTICE](./hatakyu/NOTICE.md)、Hataskey の画面は [AGPL-3.0-only](../../../LICENSE) に従います。

## Hataskey UI V の環境音

Hataskey UI V の基本の環境音（`ui-v/sounds/` の `.m4a` 38 点）は、次の 21 点の録音から切り出し、圧縮したものです。どれも [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/deed.ja)（権利を放棄した素材）で、配布前に元のページで CC0 のままであることを確かめています。

- Park ambiences: birds（Thimras（Adelaide の公園、冬））、CC0 1.0、[https://opengameart.org/content/park-ambiences](https://opengameart.org/content/park-ambiences)
- Grillos Capilla Sant Jordi（Albert Murillo）、CC0 1.0、[https://archive.org/details/grillos-capilla-sant-jordi](https://archive.org/details/grillos-capilla-sant-jordi)
- Rainforest by Night（Anon6116（グアテマラ・El Tintal））、CC0 1.0、[https://archive.org/details/RainforestNight](https://archive.org/details/RainforestNight)
- Big branching fire #2（Joseph Sardin）、CC0 1.0、[https://bigsoundbank.com/big-branching-fire-2-s0988.html](https://bigsoundbank.com/big-branching-fire-2-s0988.html)
- Fireplace #4（Joseph Sardin）、CC0 1.0、[https://bigsoundbank.com/fireplace-4-s2856.html](https://bigsoundbank.com/fireplace-4-s2856.html)
- Big Branching Fire #1（Joseph Sardin）、CC0 1.0、[https://bigsoundbank.com/big-branching-fire-1-s0987.html](https://bigsoundbank.com/big-branching-fire-1-s0987.html)
- Fire, Foley（Joseph Sardin、Axeline T.）、CC0 1.0、[https://bigsoundbank.com/fire-foley-s3322.html](https://bigsoundbank.com/fire-foley-s3322.html)
- Pontoon, marina（Joseph Sardin）、CC0 1.0、[https://bigsoundbank.com/pontoon-marina-s1444.html](https://bigsoundbank.com/pontoon-marina-s1444.html)
- Rain Under an Umbrella（Joseph Sardin）、CC0 1.0、[https://bigsoundbank.com/rain-under-an-umbrella-s2679.html](https://bigsoundbank.com/rain-under-an-umbrella-s2679.html)
- Summer Rain on Terrace（Joseph Sardin）、CC0 1.0、[https://bigsoundbank.com/summer-rain-on-terrace-s1019.html](https://bigsoundbank.com/summer-rain-on-terrace-s1019.html)
- Wind in the Trees（Joseph Sardin）、CC0 1.0、[https://bigsoundbank.com/forest-wind-in-the-trees-s0904.html](https://bigsoundbank.com/forest-wind-in-the-trees-s0904.html)
- Sea Waves with Tern Calls（Joseph Sardin）、CC0 1.0、[https://bigsoundbank.com/sea-waves-and-seagulls-s0267.html](https://bigsoundbank.com/sea-waves-and-seagulls-s0267.html)
- Gulls on the Harbor（Joseph Sardin）、CC0 1.0、[https://bigsoundbank.com/gulls-on-the-harbor-s2573.html](https://bigsoundbank.com/gulls-on-the-harbor-s2573.html)
- Ocean Liner Horn #1（Joseph Sardin）、CC0 1.0、[https://bigsoundbank.com/horn-of-a-ship-1-s0261.html](https://bigsoundbank.com/horn-of-a-ship-1-s0261.html)
- Birds Waking #1（Joseph Sardin）、CC0 1.0、[https://bigsoundbank.com/awakening-birds-s0222.html](https://bigsoundbank.com/awakening-birds-s0222.html)
- Campaign Morning（Joseph Sardin）、CC0 1.0、[https://bigsoundbank.com/campaign-morning-s0912.html](https://bigsoundbank.com/campaign-morning-s0912.html)
- Cherry blossom and Goats（Joseph Sardin）、CC0 1.0、[https://bigsoundbank.com/cherry-blossom-and-goats-s1353.html](https://bigsoundbank.com/cherry-blossom-and-goats-s1353.html)
- Campaign at Night #4（Joseph Sardin）、CC0 1.0、[https://bigsoundbank.com/campaign-at-night-4-s1880.html](https://bigsoundbank.com/campaign-at-night-4-s1880.html)
- One frog（Joseph Sardin）、CC0 1.0、[https://bigsoundbank.com/one-frog-s0819.html](https://bigsoundbank.com/one-frog-s0819.html)
- Nocturnal insect #2（Joseph Sardin）、CC0 1.0、[https://bigsoundbank.com/song-of-nocturnal-insect-2-s0425.html](https://bigsoundbank.com/song-of-nocturnal-insect-2-s0425.html)
- Insect song #4（Joseph Sardin）、CC0 1.0、[https://bigsoundbank.com/insect-song-4-s3187.html](https://bigsoundbank.com/insect-song-4-s3187.html)

### UI V の生活音

`ui-v/sounds/life-ac70a4cd.m4a` は、2026年12月16日に BigSoundBank の各配布ページから手動でダウンロードした以下の WAV 9 件から作成しました。各 WAV の著作権欄には「[CC0](https://creativecommons.org/publicdomain/zero/1.0/deed.ja) / WTFPL / Public domain」と記載されています。

[生活音の定義](../src/ui/virtual/logic/life-sounds.ts)に記録した 14 区間を切り出し、帯域・音量・フェードを調整して、1 ファイルにまとめました（モノラル AAC、24 kHz）。

- [Footsteps, Shoe on Concrete](https://bigsoundbank.com/footsteps-shoe-on-concrete-s0514.html)（Joseph Sardin）
- [Man Footsteps on the Wooden Floor](https://bigsoundbank.com/man-footsteps-on-the-wooden-floor-s0165.html)（DavidGreck）
- [Synthetic Coat Rubbed](https://bigsoundbank.com/synthetic-coat-rubbed-s1104.html)（Joseph Sardin）
- [Dogs Breathing](https://bigsoundbank.com/dogs-breathing-s1547.html)（Joseph Sardin）
- [Barking of a Spitz](https://bigsoundbank.com/barking-of-a-spitz-s0682.html)（Joseph Sardin）
- [Spoon into a Mug of Coffee](https://bigsoundbank.com/spoon-into-a-mug-of-coffee-s0410.html)（Joseph Sardin）
- [Children in the Street](https://bigsoundbank.com/children-in-the-street-s0370.html)（Joseph Sardin）
- [Turned Page](https://bigsoundbank.com/turned-page-s0164.html)（DavidGreck）
- [Splash, Small #1](https://bigsoundbank.com/splash-small-1-s1529.html)（Joseph Sardin）
