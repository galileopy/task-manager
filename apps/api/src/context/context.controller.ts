import { Controller, Get, Post, Patch, Body, Param, Query } from '@nestjs/common';
import { ContextService } from './context.service';
import { CreateContextDto, UpdateContextDto } from './dto/context.dto';

@Controller('api/v1/contexts')
export class ContextController {
  constructor(private readonly contexts: ContextService) {}

  @Get()
  findAll(@Query('active_only') activeOnly?: string) {
    return activeOnly === 'true' ? this.contexts.findActive() : this.contexts.findAll();
  }

  @Post()
  create(@Body() dto: CreateContextDto) {
    return this.contexts.create(dto);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateContextDto) {
    return this.contexts.update(id, dto);
  }
}
