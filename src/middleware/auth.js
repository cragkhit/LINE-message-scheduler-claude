// Simple API-key guard. Set ADMIN_API_KEY in the environment to enable.
// If the variable is absent the app runs open (local / trusted-network use).
function authMiddleware(req, res, next) {
  const apiKey = process.env.ADMIN_API_KEY;
  if (!apiKey) return next();

  const provided =
    req.headers['x-api-key'] ||
    (req.headers['authorization'] || '').replace(/^Bearer\s+/i, '');

  if (!provided || provided !== apiKey) {
    return res.status(401).json({ success: false, error: 'Unauthorized' });
  }
  next();
}

module.exports = authMiddleware;
