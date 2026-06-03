import { Module } from '@nestjs/common';
import { TaskModule } from '../task/task.module';
import { ProjectModule } from '../project/project.module';
import { ContextModule } from '../context/context.module';
import { ReviewModule } from '../review/review.module';
import { SettingsModule } from '../settings/settings.module';
import { EventModule } from '../event/event.module';
import { McpService } from './mcp.service';
import { McpController } from './mcp.controller';

@Module({
  imports: [TaskModule, ProjectModule, ContextModule, ReviewModule, SettingsModule, EventModule],
  controllers: [McpController],
  providers: [McpService],
})
export class McpModule {}
