import { Module } from '@nestjs/common';
import { ServeStaticModule } from '@nestjs/serve-static';
import { join } from 'path';
import { DatabaseModule } from './database/database.module';
import { TaskModule } from './task/task.module';
import { ProjectModule } from './project/project.module';
import { ContextModule } from './context/context.module';
import { EventModule } from './event/event.module';
import { ReviewModule } from './review/review.module';
import { SettingsModule } from './settings/settings.module';
import { McpModule } from './mcp/mcp.module';
import { HealthModule } from './health/health.module';

@Module({
  imports: [
    ServeStaticModule.forRoot({
      rootPath: join(__dirname, '..', 'public'),
      serveRoot: '/',
    }),
    DatabaseModule,
    TaskModule,
    ProjectModule,
    ContextModule,
    EventModule,
    ReviewModule,
    SettingsModule,
    McpModule,
    HealthModule,
  ],
})
export class AppModule {}
