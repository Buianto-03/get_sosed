import type { Request } from 'express';

// A request whose body is untrusted JSON or multipart fields: services validate
// every value. express.json() in app.ts always sets the body to an object.
export type ApiRequest = Request<
  Record<string, string>,
  unknown,
  Record<string, unknown>
>;
