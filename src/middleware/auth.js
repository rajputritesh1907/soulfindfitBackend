import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'soulfindfit_editorial_dev_secret_change_in_production';

export function signToken(user) {
  return jwt.sign(
    { userId: user._id.toString(), email: user.email, name: user.name },
    JWT_SECRET,
    { expiresIn: '14d' }
  );
}

export function signAdminToken(adminId) {
  return jwt.sign(
    { role: 'admin', adminId },
    JWT_SECRET,
    { expiresIn: '12h' }
  );
}

export function extractIdentity(req, _res, next) {
  const sessionId = (req.headers['x-session-id'] || '').toString().trim() || 'guest-default';
  req.sessionId = sessionId;
  req.user = null;

  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    try {
      const payload = jwt.verify(token, JWT_SECRET);
      if (payload?.userId) {
        req.user = payload;
      }
    } catch {
      // Expired or invalid token leaves req.user null
    }
  }
  next();
}

export function requireAuth(req, res, next) {
  if (!req.user?.userId) {
    return res.status(401).json({
      error: 'Please log in to use your Wishlist.',
      code: 'AUTH_REQUIRED',
    });
  }
  next();
}

export function requireAdminAuth(req, res, next) {
  const adminHeader = (req.headers['x-admin-token'] || '').toString().trim();
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const token = adminHeader || bearer;

  if (!token) {
    return res.status(401).json({ error: 'Admin login required.', code: 'ADMIN_AUTH_REQUIRED' });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    if (payload?.role !== 'admin') {
      return res.status(403).json({ error: 'Forbidden', code: 'ADMIN_AUTH_REQUIRED' });
    }
    req.admin = payload;
    return next();
  } catch {
    return res.status(401).json({ error: 'Admin session expired. Please log in again.', code: 'ADMIN_AUTH_REQUIRED' });
  }
}
