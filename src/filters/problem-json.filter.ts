import { ExceptionFilter, Catch, ArgumentsHost, HttpException, HttpStatus, Logger } from '@nestjs/common';

@Catch()
export class ProblemJsonFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemJsonFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<any>();
    const request = ctx.getRequest<any>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let title = 'Internal Server Error';
    let detail: string | undefined;
    let errors: any[] | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const exceptionResponse = exception.getResponse();
      if (typeof exceptionResponse === 'object') {
        const r = exceptionResponse as any;
        title = r.error || exception.message;
        detail = Array.isArray(r.message) ? r.message.join('; ') : r.message;
        if (Array.isArray(r.message)) errors = r.message;
      } else {
        title = exceptionResponse as string;
      }
    } else if (exception instanceof Error) {
      detail = exception.message;
      this.logger.error(exception.message, exception.stack);
    }

    response
      .status(status)
      .set('Content-Type', 'application/problem+json')
      .json({
        type: `https://httpstatuses.com/${status}`,
        title,
        status,
        detail,
        instance: request.url,
        ...(errors ? { errors } : {}),
      });
  }
}
