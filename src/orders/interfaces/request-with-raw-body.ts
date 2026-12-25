import type { Request } from 'express';

/** Express request carrying the unparsed body bytes (captured in main.ts for the webhook route only). */
export interface RequestWithRawBody extends Request {
  rawBody?: Buffer;
}
