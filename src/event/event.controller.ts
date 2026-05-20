import { Controller, Get, Query } from '@nestjs/common';
import { EventService } from './event.service';

@Controller('api/v1/events')
export class EventController {
  constructor(private readonly events: EventService) {}

  @Get()
  findAll(@Query('task_id') task_id?: string, @Query('project_id') project_id?: string) {
    return this.events.findAll({ task_id, project_id });
  }
}
