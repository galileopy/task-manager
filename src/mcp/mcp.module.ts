import { Module } from '@nestjs/common';
import { TaskModule } from '../task/task.module';
import { ProjectModule } from '../project/project.module';
import { ContextModule } from '../context/context.module';
import { ReviewModule } from '../review/review.module';
import { McpService } from './mcp.service';
import { McpController } from './mcp.controller';

@Module({
  imports: [TaskModule, ProjectModule, ContextModule, ReviewModule],
  controllers: [McpController],
  providers: [McpService],
})
export class McpModule {}
