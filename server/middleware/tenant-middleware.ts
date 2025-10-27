/**
 * Express Middleware for Multi-Tenant Support
 * Handles tenant resolution, authentication, and context management
 */

import { Request, Response, NextFunction } from 'express';
import { TenantConfig, TenantRegistry, TenantResolver } from '../../multi-tenant-config';
import jwt from 'jsonwebtoken';

/**
 * Extended Express Request with tenant context
 */
export interface TenantRequest extends Request {
  tenant?: TenantConfig;
  tenantId?: string;
  userId?: string;
  userIdentity?: string;
}

/**
 * Tenant Resolution Middleware
 * Identifies tenant from request and attaches to req.tenant
 */
export const tenantResolutionMiddleware = async (
  req: TenantRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const hostname = req.hostname;
    const path = req.path;
    const search = req.url.split('?')[1] || '';

    // Resolve tenant configuration
    const tenant = await TenantResolver.resolve(hostname, path, search);

    if (!tenant) {
      res.status(404).json({
        error: 'Tenant not found',
        message: 'No tenant configuration found for this request',
      });
      return;
    }

    // Check tenant status
    if (tenant.status !== 'active') {
      res.status(403).json({
        error: 'Tenant inactive',
        message: `This tenant is currently ${tenant.status}`,
      });
      return;
    }

    // Attach tenant to request
    req.tenant = tenant;
    req.tenantId = tenant.tenantId;

    next();
  } catch (error) {
    console.error('Tenant resolution error:', error);
    res.status(500).json({
      error: 'Tenant resolution failed',
      message: 'Unable to resolve tenant configuration',
    });
  }
};

/**
 * Tenant Authentication Middleware
 * Validates JWT token with tenant context
 */
export const tenantAuthMiddleware = (
  req: TenantRequest,
  res: Response,
  next: NextFunction
): void => {
  try {
    // Get token from header
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'Authentication required',
        message: 'No valid authentication token provided',
      });
      return;
    }

    const token = authHeader.substring(7);

    // Verify tenant is set
    if (!req.tenant) {
      res.status(400).json({
        error: 'Tenant context missing',
        message: 'Tenant must be resolved before authentication',
      });
      return;
    }

    // Verify JWT token
    // In production, use tenant-specific secrets
    const secret = `${req.tenant.twilioApiSecret}_jwt_secret`;

    try {
      const decoded = jwt.verify(token, secret) as {
        identity: string;
        tenantId: string;
        userId: string;
      };

      // Verify tenant matches
      if (decoded.tenantId !== req.tenant.tenantId) {
        res.status(403).json({
          error: 'Tenant mismatch',
          message: 'Token does not belong to this tenant',
        });
        return;
      }

      // Attach user info to request
      req.userId = decoded.userId;
      req.userIdentity = decoded.identity;

      next();
    } catch (jwtError) {
      res.status(401).json({
        error: 'Invalid token',
        message: 'Authentication token is invalid or expired',
      });
      return;
    }
  } catch (error) {
    console.error('Authentication error:', error);
    res.status(500).json({
      error: 'Authentication failed',
      message: 'Unable to authenticate request',
    });
  }
};

/**
 * CORS Middleware with Tenant-Specific Origins
 */
export const tenantCorsMiddleware = (
  req: TenantRequest,
  res: Response,
  next: NextFunction
): void => {
  const origin = req.headers.origin;

  if (!req.tenant) {
    next();
    return;
  }

  // Check if origin is allowed for this tenant
  const isAllowed = req.tenant.allowedDomains.some((domain) => {
    if (domain.startsWith('*')) {
      const pattern = domain.substring(2); // Remove '*.'
      return origin?.endsWith(pattern);
    }
    return origin === `https://${domain}` || origin === `http://${domain}`;
  });

  if (isAllowed || !origin) {
    res.setHeader('Access-Control-Allow-Origin', origin || '*');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader(
      'Access-Control-Allow-Methods',
      'GET, POST, PUT, DELETE, OPTIONS, PATCH'
    );
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Tenant-Id'
    );
  }

  // Handle preflight
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }

  next();
};

/**
 * Rate Limiting Middleware per Tenant
 */
const rateLimitStore = new Map<string, { count: number; resetTime: number }>();

export const tenantRateLimitMiddleware = (
  maxRequests: number = 100,
  windowMs: number = 60000 // 1 minute
) => {
  return (req: TenantRequest, res: Response, next: NextFunction): void => {
    if (!req.tenant || !req.userId) {
      next();
      return;
    }

    const key = `${req.tenant.tenantId}:${req.userId}`;
    const now = Date.now();
    const record = rateLimitStore.get(key);

    if (!record || now > record.resetTime) {
      // New window
      rateLimitStore.set(key, {
        count: 1,
        resetTime: now + windowMs,
      });
      next();
      return;
    }

    if (record.count >= maxRequests) {
      res.status(429).json({
        error: 'Rate limit exceeded',
        message: 'Too many requests, please try again later',
        retryAfter: Math.ceil((record.resetTime - now) / 1000),
      });
      return;
    }

    record.count++;
    rateLimitStore.set(key, record);
    next();
  };
};

/**
 * Feature Flag Middleware
 * Checks if tenant has access to specific features
 */
export const requireFeature = (feature: keyof TenantConfig['features']) => {
  return (req: TenantRequest, res: Response, next: NextFunction): void => {
    if (!req.tenant) {
      res.status(400).json({
        error: 'Tenant context missing',
      });
      return;
    }

    const featureValue = req.tenant.features[feature];

    if (!featureValue || featureValue === false) {
      res.status(403).json({
        error: 'Feature not available',
        message: `The feature '${feature}' is not enabled for this tenant`,
      });
      return;
    }

    next();
  };
};

/**
 * Audit Logging Middleware
 * Logs all tenant actions for compliance
 */
export const auditLogMiddleware = (
  req: TenantRequest,
  res: Response,
  next: NextFunction
): void => {
  const startTime = Date.now();

  // Log request
  const logEntry = {
    timestamp: new Date().toISOString(),
    tenantId: req.tenant?.tenantId,
    userId: req.userId,
    method: req.method,
    path: req.path,
    ip: req.ip,
    userAgent: req.headers['user-agent'],
  };

  // Capture response
  const originalSend = res.send;
  res.send = function (data) {
    res.send = originalSend;

    // Log response
    const responseLog = {
      ...logEntry,
      statusCode: res.statusCode,
      duration: Date.now() - startTime,
    };

    // In production, send to logging service
    console.log('[AUDIT]', JSON.stringify(responseLog));

    return res.send(data);
  };

  next();
};

/**
 * Tenant Context Provider for React App
 * Returns tenant configuration to frontend
 */
export const getTenantContext = (
  req: TenantRequest,
  res: Response
): void => {
  if (!req.tenant) {
    res.status(400).json({ error: 'Tenant not found' });
    return;
  }

  // Return sanitized tenant info (without secrets)
  res.json({
    tenantId: req.tenant.tenantId,
    tenantName: req.tenant.tenantName,
    subdomain: req.tenant.subdomain,
    branding: req.tenant.branding,
    features: req.tenant.features,
    maxUsers: req.tenant.maxUsers,
  });
};
