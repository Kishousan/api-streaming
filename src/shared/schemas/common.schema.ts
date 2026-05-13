import { Type, type Static } from '@sinclair/typebox';

export const PaginationQuery = Type.Object({
  page: Type.Number({ minimum: 1, default: 1 }),
  limit: Type.Number({ minimum: 1, maximum: 100, default: 20 }),
});

export type PaginationQueryType = Static<typeof PaginationQuery>;

export const ErrorResponse = Type.Object({
  error: Type.Object({
    code: Type.String(),
    message: Type.String(),
    details: Type.Optional(Type.Any()),
  }),
});

export const UuidParam = Type.Object({
  id: Type.String({ format: 'uuid' }),
});
