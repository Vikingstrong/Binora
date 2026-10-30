import { PublicErrorDto } from '../common/public-error.dto.js';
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
  UseGuards,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
  ApiResponse,
} from '@nestjs/swagger';
import { AuthMutationGuard, RequireRoles } from '../auth/auth.guards.js';
import { OwnerService } from './owner.service.js';
import {
  DeveloperDto,
  DeveloperInputDto,
  ProjectDto,
  ProjectInputDto,
  OwnerUserDto,
} from './owner.dto.js';
@ApiResponse({
  status: 400,
  description: 'Некорректный запрос',
  type: PublicErrorDto,
})
@ApiResponse({
  status: 401,
  description: 'Вход не выполнен',
  type: PublicErrorDto,
})
@ApiResponse({
  status: 403,
  description: 'Доступ только владельцу платформы',
  type: PublicErrorDto,
})
@ApiResponse({
  status: 404,
  description: 'Объект не найден',
  type: PublicErrorDto,
})
@ApiTags('Owner')
@ApiCookieAuth('session')
@Controller('owner')
@UseGuards(AuthMutationGuard)
@RequireRoles('OWNER')
export class OwnerController {
  constructor(@Inject(OwnerService) private readonly owner: OwnerService) {}
  @Header('Cache-Control', 'no-store')
  @Get('users')
  @ApiOkResponse({ type: [OwnerUserDto] })
  users() {
    return this.owner.users();
  }
  @Header('Cache-Control', 'no-store')
  @Get('developers')
  @ApiOkResponse({ type: [DeveloperDto] })
  developers() {
    return this.owner.developers();
  }
  @Header('Cache-Control', 'no-store')
  @Post('developers')
  @ApiBody({ type: DeveloperInputDto })
  @ApiCreatedResponse({ type: DeveloperDto })
  create(@Body() data: unknown) {
    return this.owner.saveDeveloper(data);
  }
  @Header('Cache-Control', 'no-store')
  @Put('developers/:id')
  @ApiBody({ type: DeveloperInputDto })
  @ApiOkResponse({ type: DeveloperDto })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() data: unknown) {
    return this.owner.saveDeveloper(data, id);
  }
  @Header('Cache-Control', 'no-store')
  @Get('developers/:developerId/projects')
  @ApiOkResponse({ type: [ProjectDto] })
  projects(@Param('developerId', ParseUUIDPipe) id: string) {
    return this.owner.projects(id);
  }
  @Header('Cache-Control', 'no-store')
  @Post('developers/:developerId/projects')
  @ApiBody({ type: ProjectInputDto })
  @ApiCreatedResponse({ type: ProjectDto })
  createProject(
    @Param('developerId', ParseUUIDPipe) id: string,
    @Body() data: unknown,
  ) {
    return this.owner.saveProject(id, data);
  }
  @Header('Cache-Control', 'no-store')
  @Put('developers/:developerId/projects/:id')
  @ApiBody({ type: ProjectInputDto })
  @ApiOkResponse({ type: ProjectDto })
  updateProject(
    @Param('developerId', ParseUUIDPipe) company: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() data: unknown,
  ) {
    return this.owner.saveProject(company, data, id);
  }
}
