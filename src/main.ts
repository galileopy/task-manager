import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import { ProblemJsonFilter } from './filters/problem-json.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { cors: false });
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: false,
  }));
  app.useGlobalFilters(new ProblemJsonFilter());

  const port = Number(process.env.PORT) || 10000;
  await app.listen(port, '127.0.0.1');
  const url = `http://localhost:${port}`;
  console.log(`Task Manager running at ${url}`);
}
bootstrap();
