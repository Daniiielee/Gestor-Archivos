import { Request, Response, NextFunction } from 'express';
import { auth } from '../firebase';

export interface AuthRequest extends Request {
  uid: string;
  isAdmin: boolean;
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.header('Authorization');
  const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';

  if (!token) {
    res.status(401).json({ error: 'Token requerido' });
    return;
  }

  try {
    const decoded = await auth.verifyIdToken(token, true);
    if (decoded.email_verified !== true) {
      res.status(403).json({ error: 'Email no verificado' });
      return;
    }

    const authorized = req as AuthRequest;
    authorized.uid = decoded.uid;
    authorized.isAdmin = decoded.admin === true;
    next();
  } catch {
    res.status(401).json({ error: 'Token inválido' });
  }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!(req as AuthRequest).isAdmin) {
    res.status(403).json({ error: 'Se requiere rol de administrador' });
    return;
  }
  next();
}
