'use strict';

const { badRequest } = require('../utils/httpError');

/**
 * validate({ body, query, params }) parses each part with its Zod schema and stores the
 * result on req.valid. Handlers read req.valid.body, never the raw req.body.
 */
const validate = (schemas) => (req, res, next) => {
  req.valid = {};
  const problems = {};
  for (const part of ['params', 'query', 'body']) {
    if (!schemas[part]) continue;
    const parsed = schemas[part].safeParse(req[part] ?? {});
    if (parsed.success) req.valid[part] = parsed.data;
    else problems[part] = parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
  }
  if (Object.keys(problems).length) throw badRequest('Invalid request', problems);
  next();
};

module.exports = { validate };
