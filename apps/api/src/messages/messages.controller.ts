import {
  Body,
  Controller,
  Get,
  Header,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiOkResponse,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  AuthMutationGuard,
  SessionGuard,
  type AuthRequest,
} from '../auth/auth.guards.js';
import { PublicErrorDto } from '../common/public-error.dto.js';
import {
  ConversationDto,
  LookupDto,
  ConversationPageDto,
  RecipientDto,
  SendMessageDto,
  ThreadDto,
  TransferDto,
} from './messages.dto.js';
import { MessagesService } from './messages.service.js';
@ApiTags('Messages')
@ApiCookieAuth('session')
@ApiResponse({ status: 401, type: PublicErrorDto })
@ApiResponse({ status: 404, type: PublicErrorDto })
@ApiResponse({ status: 429, type: PublicErrorDto })
@UseGuards(AuthMutationGuard, SessionGuard)
@Controller('messages')
export class MessagesController {
  constructor(
    @Inject(MessagesService) private readonly messages: MessagesService,
  ) {}
  @Get('inbox')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: ConversationPageDto })
  list(@Req() r: AuthRequest, @Query('offset') offset?: string) {
    return this.messages.list(
      r.currentUser.id,
      offset === undefined ? 0 : /^\d+$/.test(offset) ? Number(offset) : -1,
    );
  }
  @Post('apartments/:id')
  @Header('Cache-Control', 'no-store')
  @ApiBody({ type: SendMessageDto })
  @ApiOkResponse({ type: ConversationDto })
  start(
    @Req() r: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: unknown,
  ) {
    return this.messages.start(r.currentUser.id, id, b);
  }
  @Get('apartments/:id')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({
    type: LookupDto,
    description: 'Своя переписка либо null',
  })
  async lookup(@Req() r: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return { conversation: await this.messages.lookup(r.currentUser.id, id) };
  }
  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: ThreadDto })
  get(
    @Req() r: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('before') before?: string,
  ) {
    return this.messages.get(r.currentUser.id, id, before);
  }
  @Post(':id/send')
  @Header('Cache-Control', 'no-store')
  @ApiBody({ type: SendMessageDto })
  @ApiOkResponse({ type: ConversationDto })
  send(
    @Req() r: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: unknown,
  ) {
    return this.messages.send(r.currentUser.id, id, b);
  }
  @Post(':id/claim')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: ConversationDto })
  claim(@Req() r: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.messages.claim(r.currentUser.id, id);
  }
  @Get(':id/recipients')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: [RecipientDto] })
  recipients(@Req() r: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.messages.recipients(r.currentUser.id, id);
  }
  @Post(':id/transfer')
  @Header('Cache-Control', 'no-store')
  @ApiBody({ type: TransferDto })
  @ApiOkResponse({
    schema: {
      type: 'object',
      properties: { transferred: { type: 'boolean' } },
    },
  })
  transfer(
    @Req() r: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() b: unknown,
  ) {
    return this.messages.transfer(r.currentUser.id, id, b);
  }
}
