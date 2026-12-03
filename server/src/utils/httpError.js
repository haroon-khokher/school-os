'use strict';

class HttpError extends Error {
  constructor(status, message, details = null) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

module.exports = {
  HttpError,
  badRequest: (msg, details) => new HttpError(400, msg, details),
  unauthorized: (msg = 'Authentication required') => new HttpError(401, msg),
  forbidden: (msg = 'You do not have access to this resource') => new HttpError(403, msg),
  notFound: (msg = 'Not found') => new HttpError(404, msg),
  conflict: (msg, details) => new HttpError(409, msg, details),
};
