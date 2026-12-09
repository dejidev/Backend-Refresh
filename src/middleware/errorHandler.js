// 404 for unmatched routes
const notFound = (req, res) => {
  res.status(404).json({ message: `Not found: ${req.method} ${req.originalUrl}` });
};

// Central error handler. Express 5 forwards errors thrown in async handlers here automatically.
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  // Malformed JSON body
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'Invalid JSON body' });
  }

  // Prisma unique constraint violation (e.g. two registrations racing on the same email)
  if (err.code === 'P2002') {
    return res.status(409).json({ message: 'A record with that value already exists' });
  }

  const status = err.status || err.statusCode || 500;

  // Full details only for real server problems; a 404 is normal and just one line
  if (status >= 500) {
    console.error(err);
  } else {
    console.warn(`${status} ${req.method} ${req.originalUrl}: ${err.message}`);
  }

  res.status(status).json({
    message: status === 500 ? 'Internal server error' : err.message,
    ...(process.env.NODE_ENV === 'development' && status >= 500 && { stack: err.stack }),
  });
};

export { notFound, errorHandler };
