// Errors the API means to send: thrown anywhere in a handler, turned into
// { error } JSON with the right status by app.onError (worker/index.ts).
export class HttpError extends Error {
  status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 503
  constructor(status: HttpError["status"], message: string) {
    super(message)
    this.status = status
  }
}

export type AppEnv = { Bindings: Env }
