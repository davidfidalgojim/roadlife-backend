import {PublicRouteController} from './public-route.controller.js';
import {Module} from '@nestjs/common';
import {SocialController} from './social.controller.js';

@Module({controllers:[SocialController,PublicRouteController]})
export class SocialModule {}
