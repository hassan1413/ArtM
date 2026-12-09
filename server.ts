import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import dotenv from 'dotenv';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

dotenv.config();

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
let firebaseConfig: FirebaseAppletConfig = { projectId: '' };
if (fs.existsSync(configPath)) {
  firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as FirebaseAppletConfig;
}

if (firebaseConfig.projectId && firebaseConfig.projectId !== 'remixed-project-id') {
  if (!getApps().length) {
    initializeApp({ projectId: firebaseConfig.projectId });
  } else {
    getApp();
  }
}

const SERVER_HMAC_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

function getRiyadhParts(now: Date) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Riyadh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(now);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }

  const hour = map.hour === '24' ? '00' : map.hour;
  const date = `${map.year}-${map.month}-${map.day}`;
  const time = `${hour}:${map.minute}`;
  const timeWithSeconds = `${hour}:${map.minute}:${map.second}`;

  return {
    date,
    time,
    timeWithSeconds,
    display: `${date} · ${timeWithSeconds}`,
    iso: now.toISOString(),
    timezone: 'Asia/Riyadh',
  };
}

interface AuthenticatedRequest extends express.Request {
  firebaseUser?: {
    uid: string;
    email: string | null;
    emailVerified: boolean;
  };
}

async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: express.Response,
  next: express.NextFunction
) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'مطلوب رمز مصادقة صالح' });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({ error: 'رمز المصادقة فارغ' });
      return;
    }

    const decoded = await getAuth().verifyIdToken(token);
    req.firebaseUser = {
      uid: decoded.uid,
      email: decoded.email ?? null,
      emailVerified: Boolean(decoded.email_verified),
    };
    next();
  } catch {
    res.status(401).json({ error: 'فشل التحقق من جلسة المستخدم على الخادم' });
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timezone: 'Asia/Riyadh' });
  });

  app.post('/api/auth/verify-session', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    res.json({
      verified: true,
      user: req.firebaseUser,
      serverTime: getRiyadhParts(new Date()),
    });
  });

  app.get('/api/time/riyadh', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    const now = new Date();
    const riyadh = getRiyadhParts(now);
    const uid = req.firebaseUser?.uid ?? 'unknown';
    const signature = crypto
      .createHmac('sha256', SERVER_HMAC_SECRET)
      .update(`${riyadh.date}|${riyadh.timeWithSeconds}|${riyadh.iso}|${uid}`)
      .digest('hex');

    res.json({
      ...riyadh,
      signature,
    });
  });

  app.post('/api/reports/audit-export', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    const reportType = typeof req.body?.reportType === 'string' ? req.body.reportType.slice(0, 80) : '';
    const format = typeof req.body?.format === 'string' ? req.body.format.slice(0, 20) : '';
    if (!reportType || (format !== 'pdf' && format !== 'excel')) {
      res.status(400).json({ error: 'بيانات التصدير غير صالحة' });
      return;
    }

    res.json({
      authorized: true,
      reportType,
      format,
      exportedAt: getRiyadhParts(new Date()),
      exportedByUid: req.firebaseUser?.uid,
    });
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server: httpServer },
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`ART MOMENT server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
