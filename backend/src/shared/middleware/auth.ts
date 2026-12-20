import { Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '@shared/config';
import { JwtPayload, AuthenticatedRequest, UserRole } from '@shared/types';
import { UnauthorizedError, ForbiddenError } from '@shared/utils/errors';
import prisma from '@shared/database/prisma';

function extractToken(req: AuthenticatedRequest): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.substring(7);
  }
  if (req.cookies?.accessToken) {
    return req.cookies.accessToken;
  }
  return null;
}

export function authenticate(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (!token) {
    throw new UnauthorizedError('No authentication token provided');
  }

  try {
    const decoded = jwt.verify(token, config.jwt.accessSecret) as JwtPayload;
    req.user = decoded;
    next();
  } catch (error) {
    throw new UnauthorizedError('Invalid or expired token');
  }
}

export function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (!token) {
    next();
    return;
  }

  try {
    const decoded = jwt.verify(token, config.jwt.accessSecret) as JwtPayload;
    req.user = decoded;
  } catch {
    // Token invalid, continue without user
  }
  next();
}

export function authorize(...roles: UserRole[]) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      throw new UnauthorizedError('Authentication required');
    }
    if (roles.includes(req.user.role as UserRole)) return next();
    void (async () => {
      const role = await prisma.adminRole.findUnique({ where: { slug: req.user!.role } });
      const path = req.originalUrl.split('?')[0].toLowerCase();
      const method = req.method.toUpperCase();
      let permission: string | undefined;
      if (path.includes('/admin/users') || path.includes('/admin/roles') || path.includes('/admin/staff')) permission = 'users.manage';
      else if (path.includes('/admin/doctors') || path.includes('/doctors/admin')) permission = method === 'GET' ? 'doctors.read' : 'doctors.manage';
      else if (path.includes('/patients')) permission = method === 'GET' ? 'patients.read' : 'patients.manage';
      else if (path.includes('/institutions')) permission = 'institutions.manage';
      else if (path.includes('/appointments')) permission = method === 'GET' ? 'appointments.read' : 'appointments.manage';
      else if (path.includes('/audit-logs') || path.includes('/tracking')) permission = 'audit.read';
      else if (path.includes('/dashboard') || path.includes('/stats')) permission = 'dashboard.read';
      if (!role || !permission || !role.permissions.includes(permission)) throw new ForbiddenError('Insufficient permissions');
      next();
    })().catch(next);
  };
}
