'use strict';

/**
 * Strangers IU server
 * -------------------
 * Anonymous, one-to-one, text-only random chat.
 *
 * Privacy model in this starter project:
 * - No accounts, names, profiles or photos.
 * - Chat messages are relayed in memory only. They are not written to a
 *   database or a file by this code.
 * - IP addresses are hashed before being used for temporary report strikes.
 *
 * Important: before a public launch you still need real moderation,
 * abuse handling, legal terms/privacy review, and a plan for reports.
 */

const crypto = require('crypto');
const http = require('http');
const path = require('path');
const express = require('express');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 16 * 1024, // text only; reject large payloads
  pingTimeout: 20000,
  pingInterval: 25000,
});

const PORT = Number(process.env.PORT || 3000);
const IP_HASH_SALT = process.env.IP_HASH_SALT || 'development-only-change-me';
const ALLOW_SAME_IP_MATCH = process.env.ALLOW_SAME_IP_MATCH !== 'false';
const MAX_MESSAGE_LENGTH = 1000;
const REPORT_LIMIT = 3;
const REPORT_BAN_MS = 60 * 60 * 1000; // 1 hour

app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' ws: wss:; base-uri 'self'; form-action 'self'"
  );
  next();
});
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));

app.get('/health', (req, res) => {
  res.json({ ok: true, online: io.engine.clientsCount });
});

// ---------------------------------------------------------------------------
// In-memory state. For a large public site, replace this with Redis so that
// matching works across multiple server instances.
// ---------------------------------------------------------------------------
const waitingQueue = []; // [{ socketId, language, joinedAt }]
const partners = new Map(); // socketId -> partner socketId
const reportStrikes = new Map(); // hashed IP -> { count, bannedUntil }

function hashIp(ip) {
  return crypto
    .createHash('sha256')
    .update(`${IP_HASH_SALT}:${ip || 'unknown'}`)
    .digest('hex');
}

function isBanned(hashedIp) {
  const record = reportStrikes.get(hashedIp);
  if (!record) return false;
  if (record.bannedUntil && record.bannedUntil > Date.now()) return true;
  if (record.bannedUntil && record.bannedUntil <= Date.now()) {
    reportStrikes.delete(hashedIp);
  }
  return false;
}

function addReportStrike(hashedIp) {
  const now = Date.now();
  const record = reportStrikes.get(hashedIp) || { count: 0, bannedUntil: 0 };
  record.count += 1;
  if (record.count >= REPORT_LIMIT) {
    record.bannedUntil = now + REPORT_BAN_MS;
    record.count = 0;
  }
  reportStrikes.set(hashedIp, record);
}

function removeFromQueue(socketId) {
  const index = waitingQueue.findIndex((entry) => entry.socketId === socketId);
  if (index !== -1) waitingQueue.splice(index, 1);
}

function languagesMatch(a, b) {
  return a === 'any' || b === 'any' || a === b;
}

function cleanMessage(raw) {
  if (typeof raw !== 'string') return '';
  let text = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_MESSAGE_LENGTH);

  // Mask common personal/contact details. This is a safety aid, not a
  // guarantee: users must still be warned not to share personal information.
  text = text.replace(/https?:\/\/\S+|www\.\S+/gi, '***');
  text = text.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '***');
  // Bangladeshi and international-looking phone numbers.
  text = text.replace(/(?:\+?880|0)?1[3-9]\d{8}\b/g, '***');
  text = text.replace(/\b\d[\d\s-]{7,}\d\b/g, '***');
  return text;
}

function broadcastOnlineCount() {
  io.emit('online-count', io.engine.clientsCount);
}

function endChat(socket, reason, notifyPartner = true) {
  removeFromQueue(socket.id);
  const partnerId = partners.get(socket.id);
  partners.delete(socket.id);

  if (partnerId) {
    partners.delete(partnerId);
    if (notifyPartner) {
      io.to(partnerId).emit('partner-left', { reason });
    }
  }
  return partnerId;
}

function tryToMatch(socket) {
  if (partners.has(socket.id)) return;
  removeFromQueue(socket.id);

  const myLanguage = socket.data.language || 'any';
  const myHashedIp = socket.data.hashedIp;

  const partnerIndex = waitingQueue.findIndex((entry) => {
    if (entry.socketId === socket.id) return false;
    if (!languagesMatch(myLanguage, entry.language)) return false;

    const candidate = io.sockets.sockets.get(entry.socketId);
    if (!candidate || !candidate.connected) return false;
    if (!ALLOW_SAME_IP_MATCH && candidate.data.hashedIp === myHashedIp) return false;
    return true;
  });

  if (partnerIndex === -1) {
    waitingQueue.push({
      socketId: socket.id,
      language: myLanguage,
      joinedAt: Date.now(),
    });
    socket.emit('waiting');
    return;
  }

  const [partnerEntry] = waitingQueue.splice(partnerIndex, 1);
  const partner = io.sockets.sockets.get(partnerEntry.socketId);

  if (!partner || !partner.connected) {
    tryToMatch(socket);
    return;
  }

  partners.set(socket.id, partner.id);
  partners.set(partner.id, socket.id);

  socket.emit('matched');
  partner.emit('matched');
}

io.on('connection', (socket) => {
  const forwardedFor = socket.handshake.headers['x-forwarded-for'];
  const ip = Array.isArray(forwardedFor)
    ? forwardedFor[0]
    : String(forwardedFor || socket.handshake.address || '').split(',')[0].trim();

  socket.data.hashedIp = hashIp(ip);
  socket.data.language = 'any';
  socket.data.messageTimes = [];

  broadcastOnlineCount();

  socket.on('find-partner', (payload = {}) => {
    if (isBanned(socket.data.hashedIp)) {
      socket.emit('blocked', {
        message: 'You are temporarily blocked after repeated reports. Please try again later.',
      });
      return;
    }

    const language = ['any', 'en', 'bn'].includes(payload.language)
      ? payload.language
      : 'any';
    socket.data.language = language;

    // Finding a new partner always ends any current chat first.
    endChat(socket, 'next');
    tryToMatch(socket);
  });

  socket.on('message', (payload = {}) => {
    const partnerId = partners.get(socket.id);
    if (!partnerId) return;

    const now = Date.now();
    socket.data.messageTimes = socket.data.messageTimes.filter(
      (time) => now - time < 10000
    );
    if (socket.data.messageTimes.length >= 20) {
      socket.emit('system-warning', 'You are sending messages too quickly. Please slow down.');
      return;
    }
    socket.data.messageTimes.push(now);

    const text = cleanMessage(payload.text);
    if (!text) return;

    io.to(partnerId).emit('message', { text, at: now });
    socket.emit('message-sent', { text, at: now });
  });

  socket.on('typing', (isTyping) => {
    const partnerId = partners.get(socket.id);
    if (partnerId) io.to(partnerId).emit('typing', Boolean(isTyping));
  });

  socket.on('leave-chat', () => {
    endChat(socket, 'ended');
    socket.emit('chat-ended');
  });

  socket.on('report-partner', () => {
    const partnerId = partners.get(socket.id);
    if (!partnerId) return;

    const partner = io.sockets.sockets.get(partnerId);
    if (partner) addReportStrike(partner.data.hashedIp);

    endChat(socket, 'reported');
    socket.emit('report-received');
  });

  socket.on('disconnect', () => {
    endChat(socket, 'disconnected');
    broadcastOnlineCount();
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Strangers IU is running on port ${PORT}`);
});
