import {
  EnvironmentDto,
  EnvironmentPreviewInputDto,
  EnvironmentSaveInputDto,
} from './environment.dto.js';
import {
  Body,
  Controller,
  Get,
  Header,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  AuthMutationGuard,
  RequireRoles,
  type AuthRequest,
} from '../auth/auth.guards.js';
import {
  DeveloperDto,
  DeveloperInputDto,
  ProjectDto,
  ConstructionInputDto,
} from '../owner/owner.dto.js';
import { PublicErrorDto } from '../common/public-error.dto.js';
import { AdminService } from './admin.service.js';
import { BuildingDto, BuildingInputDto } from './admin.dto.js';
@ApiTags('Admin')
@ApiCookieAuth('session')
@ApiResponse({
  status: 400,
  type: PublicErrorDto,
  description: 'Некорректный запрос или этажность ниже существующих этажей',
})
@ApiResponse({
  status: 401,
  type: PublicErrorDto,
  description: 'Вход не выполнен',
})
@ApiResponse({
  status: 403,
  type: PublicErrorDto,
  description: 'Требуется роль Admin',
})
@ApiResponse({
  status: 404,
  type: PublicErrorDto,
  description: 'Объект не найден в своей компании',
})
@ApiResponse({
  status: 409,
  type: PublicErrorDto,
  description: 'Название корпуса уже занято в ЖК',
})
@Controller('admin')
@UseGuards(AuthMutationGuard)
@RequireRoles('ADMIN')
export class AdminController {
  constructor(@Inject(AdminService) private readonly admin: AdminService) {}
  @Get('company')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: DeveloperDto })
  company(@Req() req: AuthRequest) {
    return this.admin.company(req.currentUser.id);
  }
  @Put('company')
  @Header('Cache-Control', 'no-store')
  @ApiBody({ type: DeveloperInputDto })
  @ApiOkResponse({ type: DeveloperDto })
  saveCompany(@Req() req: AuthRequest, @Body() data: unknown) {
    return this.admin.saveCompany(req.currentUser.id, data);
  }
  @Get('projects')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: [ProjectDto] })
  projects(@Req() req: AuthRequest) {
    return this.admin.projects(req.currentUser.id);
  }
  @Put('projects/:projectId/construction')
  @Header('Cache-Control', 'no-store')
  @ApiBody({ type: ConstructionInputDto })
  @ApiOkResponse({ type: ProjectDto })
  saveConstruction(
    @Req() req: AuthRequest,
    @Param('projectId', ParseUUIDPipe) project: string,
    @Body() data: unknown,
  ) {
    return this.admin.saveConstruction(req.currentUser.id, project, data);
  }
  @RequireRoles('ADMIN', 'OWNER')
  @Get('projects/:projectId/environment')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: EnvironmentDto })
  environment(
    @Req() req: AuthRequest,
    @Param('projectId', ParseUUIDPipe) project: string,
  ) {
    return this.admin.environment(req.currentUser.id, project);
  }
  @RequireRoles('ADMIN', 'OWNER')
  @Post('projects/:projectId/environment/preview')
  @Header('Cache-Control', 'no-store')
  @ApiBody({ type: EnvironmentPreviewInputDto })
  @ApiCreatedResponse({ type: EnvironmentDto })
  environmentPreview(
    @Req() req: AuthRequest,
    @Param('projectId', ParseUUIDPipe) project: string,
    @Body() body: unknown,
  ) {
    return this.admin.environment(req.currentUser.id, project, body, true);
  }
  @RequireRoles('ADMIN', 'OWNER')
  @Put('projects/:projectId/environment')
  @Header('Cache-Control', 'no-store')
  @ApiBody({ type: EnvironmentSaveInputDto })
  @ApiOkResponse({ type: EnvironmentDto })
  environmentSave(
    @Req() req: AuthRequest,
    @Param('projectId', ParseUUIDPipe) project: string,
    @Body() body: unknown,
  ) {
    return this.admin.environment(req.currentUser.id, project, body);
  }
  @RequireRoles('ADMIN', 'OWNER')
  @Get('projects/:projectId/buildings')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: [BuildingDto] })
  buildings(
    @Req() req: AuthRequest,
    @Param('projectId', ParseUUIDPipe) project: string,
  ) {
    return this.admin.buildings(req.currentUser.id, project);
  }
  @RequireRoles('ADMIN', 'OWNER')
  @Post('projects/:projectId/buildings')
  @Header('Cache-Control', 'no-store')
  @ApiBody({ type: BuildingInputDto })
  @ApiCreatedResponse({ type: BuildingDto })
  create(
    @Req() req: AuthRequest,
    @Param('projectId', ParseUUIDPipe) project: string,
    @Body() data: unknown,
  ) {
    return this.admin.saveBuilding(req.currentUser.id, project, data);
  }
  @RequireRoles('ADMIN', 'OWNER')
  @Put('projects/:projectId/buildings/:id')
  @Header('Cache-Control', 'no-store')
  @ApiBody({ type: BuildingInputDto })
  @ApiOkResponse({ type: BuildingDto })
  update(
    @Req() req: AuthRequest,
    @Param('projectId', ParseUUIDPipe) project: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() data: unknown,
  ) {
    return this.admin.saveBuilding(req.currentUser.id, project, data, id);
  }
}
