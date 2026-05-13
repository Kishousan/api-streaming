import { AppError } from './app-error';

export { AppError };

export class NotFoundError extends AppError {
  constructor(resource: string, id: string) {
    super(404, 'NOT_FOUND', `${resource} with id '${id}' not found`);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required') {
    super(401, 'UNAUTHORIZED', message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Insufficient permissions') {
    super(403, 'FORBIDDEN', message);
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(400, 'VALIDATION_ERROR', message, details);
  }
}

export class ConflictError extends AppError {
  constructor(resource: string) {
    super(409, 'CONFLICT', `${resource} already exists`);
  }
}

export class ProcessingError extends AppError {
  constructor(videoId: string, message: string) {
    super(500, 'PROCESSING_ERROR', `Failed to process video ${videoId}: ${message}`);
  }
}
