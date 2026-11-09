import { Body, Controller, Get, Header, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Req, UseGuards } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { AuthMutationGuard, SessionGuard, type AuthRequest } from '../auth/auth.guards.js';
import { ViewerService } from './viewer.service.js';
import { ViewerAccessDto, ViewerGeometryDto, FurnitureLayoutDto, SaveFurnitureDto } from './viewer.dto.js';
@ApiTags('3D Viewer')
@ApiCookieAuth('session')
@Controller('viewer/apartments/:id')
@UseGuards(SessionGuard, AuthMutationGuard)
export class ViewerController {
  constructor(@Inject(ViewerService) private readonly viewer: ViewerService) {}
  @Get('access')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: ViewerAccessDto })
  status(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.viewer.status(req.currentUser.id, id); }
  @Post('unlock')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiBody({ schema: { type: 'object', additionalProperties: false } })
  @ApiOkResponse({ type: ViewerAccessDto })
  unlock(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() input: unknown) { return this.viewer.unlock(req.currentUser.id, id, input); }
  @Get('furniture')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({type:FurnitureLayoutDto})
  furniture(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {return this.viewer.furniture(req.currentUser.id,id);}
  @Put('furniture')
  @Header('Cache-Control', 'no-store')
  @ApiBody({type:SaveFurnitureDto})
  @ApiOkResponse({type:FurnitureLayoutDto})
  saveFurniture(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() input: unknown) {return this.viewer.furniture(req.currentUser.id,id,input);}
  @Get('geometry')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: ViewerGeometryDto })
  geometry(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.viewer.geometry(req.currentUser.id, id); }
}
