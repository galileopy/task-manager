import { Controller, Get, Post, Patch, Body, Param, Query } from '@nestjs/common';
import { TaskService } from './task.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';

@Controller('api/v1/tasks')
export class TaskController {
  constructor(private readonly tasks: TaskService) {}

  @Get('inbox')
  getInbox() {
    return this.tasks.getInbox();
  }

  @Get('ready')
  getReady(
    @Query('context') context?: string,
    @Query('max_energy') max_energy?: string,
    @Query('max_minutes') max_minutes?: string,
  ) {
    return this.tasks.getReady({ context, max_energy, max_minutes });
  }

  @Get('today')
  getToday() {
    return this.tasks.getToday();
  }

  @Get()
  findAll(
    @Query('status') status?: string,
    @Query('context') context?: string,
    @Query('project_id') project_id?: string,
    @Query('due_before') due_before?: string,
    @Query('tag') tag?: string | string[],
  ) {
    return this.tasks.findAll({ status, context, project_id, due_before, tag });
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.tasks.findOne(id);
  }

  @Post()
  create(@Body() dto: CreateTaskDto) {
    return this.tasks.create(dto);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateTaskDto) {
    return this.tasks.update(id, dto);
  }

  @Post(':id/complete')
  complete(@Param('id') id: string) {
    return this.tasks.complete(id);
  }

  @Post(':id/drop')
  drop(@Param('id') id: string) {
    return this.tasks.drop(id);
  }

  @Post(':id/clarify')
  clarify(@Param('id') id: string, @Body() dto: UpdateTaskDto & { status: string }) {
    return this.tasks.clarify(id, dto);
  }
}
