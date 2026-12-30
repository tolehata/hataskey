/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Module } from '@nestjs/common';
import { CoreModule } from '@/core/CoreModule.js';
import { ApiCallService } from './api/ApiCallService.js';
import { FileServerService } from './FileServerService.js';
import { HealthServerService } from './HealthServerService.js';
import { NodeinfoServerService } from './NodeinfoServerService.js';
import { ServerService } from './ServerService.js';
import { WellKnownServerService } from './WellKnownServerService.js';
import { GetterService } from './api/GetterService.js';
import { ChannelsService } from './api/stream/ChannelsService.js';
import { ActivityPubServerService } from './ActivityPubServerService.js';
import { ApiLoggerService } from './api/ApiLoggerService.js';
import { ApiServerService } from './api/ApiServerService.js';
import { AuthenticateService } from './api/AuthenticateService.js';
import { RateLimiterService } from './api/RateLimiterService.js';
import { ServerStatsService } from '@/daemons/ServerStatsService.js';
import { SigninApiService } from './api/SigninApiService.js';
import { SigninService } from './api/SigninService.js';
import { SignupApiService } from './api/SignupApiService.js';
import { StreamingApiServerService } from './api/StreamingApiServerService.js';
import { OpenApiServerService } from './api/openapi/OpenApiServerService.js';
import { ClientServerService } from './web/ClientServerService.js';
import { FeedService } from './web/FeedService.js';
import { HtmlTemplateService } from './web/HtmlTemplateService.js';
import { UrlPreviewService } from './web/UrlPreviewService.js';
import { ClientLoggerService } from './web/ClientLoggerService.js';
import { OAuth2ProviderService } from './oauth/OAuth2ProviderService.js';

import { MainChannelService } from './api/stream/channels/main.js';
import { AdminChannelService } from './api/stream/channels/admin.js';
import { AntennaChannelService } from './api/stream/channels/antenna.js';
import { ChannelChannelService } from './api/stream/channels/channel.js';
import { ClipChannelService } from './api/stream/channels/clip.js';
import { DriveChannelService } from './api/stream/channels/drive.js';
import { GlobalTimelineChannelService } from './api/stream/channels/global-timeline.js';
import { HashtagChannelService } from './api/stream/channels/hashtag.js';
import { HomeTimelineChannelService } from './api/stream/channels/home-timeline.js';
import { HybridTimelineChannelService } from './api/stream/channels/hybrid-timeline.js';
import { LocalTimelineChannelService } from './api/stream/channels/local-timeline.js';
import { QueueStatsChannelService } from './api/stream/channels/queue-stats.js';
import { ServerStatsChannelService } from './api/stream/channels/server-stats.js';
import { UserListChannelService } from './api/stream/channels/user-list.js';
import { RoleTimelineChannelService } from './api/stream/channels/role-timeline.js';
import { ChatUserChannelService } from './api/stream/channels/chat-user.js';
import { ChatRoomChannelService } from './api/stream/channels/chat-room.js';
import { ReversiChannelService } from './api/stream/channels/reversi.js';
import { ReversiGameChannelService } from './api/stream/channels/reversi-game.js';
import { HataUiVPresenceChannelService } from './api/stream/channels/hata-ui-v-presence.js';
import { HataTowerRoomChannelService } from './api/stream/channels/hata-tower-room.js';
import { SigninWithPasskeyApiService } from './api/SigninWithPasskeyApiService.js';
// 旗鯖fork: コンカレントでのログインの API と、アプリからの受け口
import { SigninWithConcrntApiService } from './api/SigninWithConcrntApiService.js';
import { HataConcrntCallbackService } from './HataConcrntCallbackService.js';
import { BubbleTimelineChannelService } from './api/stream/channels/bubble-timeline.js';
import { HatadyTimelineChannelService } from './api/stream/channels/hatady-timeline.js';

@Module({
	imports: [
		CoreModule,
	],
	providers: [
		ClientServerService,
		ClientLoggerService,
		FeedService,
		HtmlTemplateService,
		HealthServerService,
		UrlPreviewService,
		ActivityPubServerService,
		FileServerService,
		NodeinfoServerService,
		ServerService,
		WellKnownServerService,
		GetterService,
		ChannelsService,
		ApiCallService,
		ApiLoggerService,
		ApiServerService,
		AuthenticateService,
		RateLimiterService,
		ServerStatsService, // 旗鯖fork: エンドポイント（admin/update-meta）が使う。endpoint はこの module の中で作られる
		SigninApiService,
		SigninWithPasskeyApiService,
		// 旗鯖fork: コンカレントでのログイン
		SigninWithConcrntApiService,
		HataConcrntCallbackService,
		SigninService,
		SignupApiService,
		StreamingApiServerService,
		MainChannelService,
		AdminChannelService,
		AntennaChannelService,
		ChannelChannelService,
		ClipChannelService,
		DriveChannelService,
		GlobalTimelineChannelService,
		HashtagChannelService,
		RoleTimelineChannelService,
		ChatUserChannelService,
		ChatRoomChannelService,
		ReversiChannelService,
		ReversiGameChannelService,
		HataUiVPresenceChannelService,
		HataTowerRoomChannelService,
		HomeTimelineChannelService,
		HybridTimelineChannelService,
		LocalTimelineChannelService,
		QueueStatsChannelService,
		ServerStatsChannelService,
		UserListChannelService,
		OpenApiServerService,
		OAuth2ProviderService,
		BubbleTimelineChannelService,
		HatadyTimelineChannelService,
	],
	exports: [
		ServerService,
	],
})
export class ServerModule {}
