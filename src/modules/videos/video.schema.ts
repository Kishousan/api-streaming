import { Type } from '@sinclair/typebox';

export const VideoResponse = Type.Object({
  id: Type.String(),
  title: Type.String(),
  description: Type.Union([Type.String(), Type.Null()]),
  filename: Type.String(),
  duration: Type.Union([Type.Number(), Type.Null()]),
  thumbnailUrl: Type.Union([Type.String(), Type.Null()]),
  status: Type.Union([
    Type.Literal('PENDING'),
    Type.Literal('PROCESSING'),
    Type.Literal('READY'),
    Type.Literal('ERROR'),
  ]),
  views: Type.Number(),
  userId: Type.String(),
  createdAt: Type.String(),
  updatedAt: Type.String(),
  qualities: Type.Array(
    Type.Object({
      id: Type.String(),
      quality: Type.Number(),
      resolution: Type.String(),
      bitrate: Type.Number(),
    })
  ),
  user: Type.Object({ id: Type.String(), name: Type.String() }),
});

export const UploadVideoBody = Type.Object({
  file: Type.Optional(Type.Unsafe<Blob>({ type: 'string', format: 'binary', description: 'Video file (MP4, MOV, AVI, MKV, WebM)' })),
  title: Type.Optional(Type.String({ description: 'Video title (defaults to filename)' })),
  description: Type.Optional(Type.String({ description: 'Video description' })),
});

export const UpdateVideoBody = Type.Object({
  title: Type.Optional(Type.String({ minLength: 1, maxLength: 200 })),
  description: Type.Optional(Type.String({ maxLength: 2000 })),
});

export const VideoListQuery = Type.Object({
  page: Type.Optional(Type.Number({ minimum: 1, default: 1 })),
  limit: Type.Optional(Type.Number({ minimum: 1, maximum: 100, default: 20 })),
  status: Type.Optional(
    Type.Union([
      Type.Literal('PENDING'),
      Type.Literal('PROCESSING'),
      Type.Literal('READY'),
      Type.Literal('ERROR'),
    ])
  ),
  userId: Type.Optional(Type.String({ format: 'uuid' })),
  categoryId: Type.Optional(Type.String({ format: 'uuid' })),
});
