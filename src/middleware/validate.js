// Validates part of the request against a zod schema.
//   validate(schema)          -> checks req.body and replaces it with the parsed (trimmed/normalized) data
//   validateQuery(schema)     -> checks req.query and puts the parsed result in req.validatedQuery
//                                (Express 5 doesn't allow replacing req.query)

const formatIssues = (error) =>
  error.issues.map((issue) => ({
    field: issue.path.join('.'),
    message: issue.message,
  }));

const validate = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.body ?? {});

  if (!result.success) {
    return res.status(400).json({ message: 'Validation failed', errors: formatIssues(result.error) });
  }

  req.body = result.data;
  next();
};

const validateQuery = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.query ?? {});

  if (!result.success) {
    return res.status(400).json({ message: 'Validation failed', errors: formatIssues(result.error) });
  }

  req.validatedQuery = result.data;
  next();
};

export { validate, validateQuery };
