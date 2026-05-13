import { FastifyError, FastifyRequest, FastifyReply } from 'fastify';
import { AppError } from './app-error';

export function errorHandler(
  error: FastifyError | AppError | Error,
  request: FastifyRequest,
  reply: FastifyReply
) {
  request.log.error(error);

  if (error instanceof AppError) {
    return reply.status(error.statusCode).send(error.toJSON());
  }

  if ('validation' in error && error.validation) {
    return reply.status(400).send({
      error: {
        code: 'VALIDATION_ERROR',
        message: error.message,
        details: error.validation,
      },
    });
  }

  if ('statusCode' in error && error.statusCode === 413) {
    return reply.status(413).send({
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'File size exceeds the maximum allowed limit' },
    });
  }

  return reply.status(500).send({
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
  });
}
