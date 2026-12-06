import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import http from 'http';
import { Server } from 'socket.io';
import v1Router from "./src/api/v1/router";
import { publicApiRouter } from "./src/api/v1/modules/developer/public.routes";
import { errorHandler } from './src/api/v1/middlewares/error.middleware';
import { initTrackingSocket } from './src/api/v1/modules/tracking/tracking.socket';
import './src/api/v1/modules/deliveries/delivery.worker';
import { prisma } from './src/config/prisma';

import path from 'path';

// Load environment variables from .env file (SMTP & Cloudflare R2 enabled)
dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Trust first reverse proxy hop (Caddy / Render / Nginx) so req.ip reflects real client IPs for rate limiting
app.set('trust proxy', 1);

// Standard HTTP security headers (allow cross-origin loading of uploaded POD images)
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));

// Enable CORS for frontend origins.
// Deliberately omit X-API-Key so browsers cannot send merchant secret keys from client-side JS.
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Serve static uploads directory for local POD photo fallback
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Api versioning 
app.use('/api/v1', v1Router);

// Public Developer API (authenticated with API keys, not JWT)
app.use('/api/public/v1', publicApiRouter);

// Root endpoint — friendly healthcheck & API greeting
app.get('/', (req, res) => {
  res.status(200).json({
    status: 'online',
    service: 'Logistel Logistics Platform API',
    version: '1.0.0',
    documentation: '/api/v1',
    ping: '/api/v1/tracking/public/ping'
  });
});

app.use(errorHandler);


// Wrap Express app in an HTTP server for Socket.io support
const server = http.createServer(app);

// Initialize Socket.io
const io = new Server(server, {
  cors: {
    origin: "*", // Allow all origins for development/testing
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE"],
  }
});

// Bootstrap tracking WebSocket logic
initTrackingSocket(io);

// Automated keep-alive heartbeat for Render Free Tier (pings public URL every 10 mins)
const renderUrl = process.env.RENDER_EXTERNAL_URL;
if (renderUrl) {
  console.log(`[Heartbeat] Self-ping keep-alive enabled for Render URL: ${renderUrl}`);
  setInterval(() => {
    const pingEndpoint = `${renderUrl.replace(/\/$/, '')}/api/v1/tracking/public/ping`;
    fetch(pingEndpoint)
      .then((res) => console.log(`[Heartbeat] Container keep-alive ping status: ${res.status}`))
      .catch((err) => console.warn(`[Heartbeat] Keep-alive ping failed: ${err?.message || err}`));
  }, 10 * 60 * 1000); // 10 minutes interval
}

// Listen using the 'server' instance (not 'app')
server.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});

// Daily GPS Breadcrumb Retention Cleanup (prevents Postgres disk bloat on small VPS droplets)
const BREADCRUMB_RETENTION_DAYS = Math.max(7, Number(process.env.BREADCRUMB_RETENTION_DAYS || 45));
const pruneOldBreadcrumbs = async () => {
  try {
    const cutoff = new Date(Date.now() - BREADCRUMB_RETENTION_DAYS * 24 * 60 * 60 * 1000);
    const { count } = await prisma.locationBreadcrumb.deleteMany({
      where: { recordedAt: { lt: cutoff } },
    });
    if (count > 0) {
      console.log(`[Maintenance] Pruned ${count} GPS breadcrumbs older than ${BREADCRUMB_RETENTION_DAYS} days.`);
    }
  } catch (err: any) {
    console.warn(`[Maintenance] Breadcrumb retention cleanup skipped: ${err?.message || err}`);
  }
};
setTimeout(pruneOldBreadcrumbs, 60 * 1000);
setInterval(pruneOldBreadcrumbs, 24 * 60 * 60 * 1000);
