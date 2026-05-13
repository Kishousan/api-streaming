import { Type, type Static } from '@sinclair/typebox';

export const RegisterBody = Type.Object({
  email: Type.String({ format: 'email', description: 'User email' }),
  password: Type.String({ minLength: 8, maxLength: 128, description: 'Password (min 8 chars)' }),
  name: Type.String({ minLength: 1, maxLength: 100 }),
});

export type RegisterBodyType = Static<typeof RegisterBody>;

export const LoginBody = Type.Object({
  email: Type.String({ format: 'email' }),
  password: Type.String(),
});

export type LoginBodyType = Static<typeof LoginBody>;

export const RefreshBody = Type.Object({
  refreshToken: Type.String(),
});

export const LogoutBody = Type.Object({
  refreshToken: Type.String(),
});

export const AuthResponse = Type.Object({
  accessToken: Type.String(),
  refreshToken: Type.String(),
  user: Type.Object({
    id: Type.String(),
    email: Type.String(),
    name: Type.String(),
    role: Type.Union([Type.Literal('ADMIN'), Type.Literal('USER')]),
  }),
});
