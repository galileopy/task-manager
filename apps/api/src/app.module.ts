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
    // Serve the built React SPA (apps/web/dist) from this one process. At
    // runtime __dirname is apps/api/dist, so ../../web/dist is apps/web/dist.
    // API/MCP/health namespaces are excluded so their controllers handle them
    // instead of the SPA index fallback. Unknown GETs fall back to index.html
    // for client-side deep links. Express 4 → path-to-regexp 0.x exclude syntax.
    // No serveRoot: '/' here — with it, serve-static builds the fallback route
    // as '//*' (serveRoot + '/*') which matches nothing, breaking SPA deep links.
    // Omitting it registers app.get('*') → index.html for any unmatched GET.
    ServeStaticModule.forRoot({
      rootPath: join(__dirname, '..', '..', 'web', 'dist'),
      exclude: ['/api/(.*)', '/health', '/mcp'],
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
