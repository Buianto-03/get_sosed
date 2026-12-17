import type { Request } from 'express';

// A request whose body is untrusted JSON or multipart fields: services validate
// every value. The body may be missing (Express 5 leaves it undefined when no
// body parser ran), so read it with `?.` or a fallback.
export type ApiRequest = Request<
  Record<string, string>,
  unknown,
  Record<string, unknown> | undefined
>;
