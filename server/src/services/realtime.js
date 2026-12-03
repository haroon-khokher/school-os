'use strict';

const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');
const { env } = require('../config/env');
const User = require('../models/User');

let io = null;

function readCookie(header = '', name) {
  const part = header.split(';').map((c) => c.trim()).find((c) => c.startsWith(`${name}=`));
  return part ? decodeURIComponent(part.slice(name.length + 1)) : null;
}

/** Attach Socket.IO to the HTTP server. Sockets authenticate with the same httpOnly JWT cookie as the API. */
function initRealtime(httpServer) {
  io = new Server(httpServer, {
    cors: { origin: env.isProduction ? env.clientOrigins : true, credentials: true },
  });

  io.use(async (socket, next) => {
    try {
      const token = readCookie(socket.handshake.headers.cookie, 'token');
      if (!token) return next(new Error('unauthorized'));
      const payload = jwt.verify(token, env.JWT_SECRET);
      const user = await User.findById(payload.sub).select('role active studentIds studentId').lean();
      if (!user || !user.active) return next(new Error('unauthorized'));
      socket.join(`role:${user.role}`);
      [...(user.studentIds || []), user.studentId].filter(Boolean).forEach((id) => socket.join(`student:${id}`));
      return next();
    } catch {
      return next(new Error('unauthorized'));
    }
  });
  return io;
}

/**
 * Tell connected screens that data changed. Payloads carry ids only (never money or names),
 * so clients refetch through the normal role-checked API.
 */
function broadcast(event, { studentIds = [], ...payload } = {}) {
  if (!io) return;
  let target = io.to('role:admin').to('role:teacher');
  studentIds.forEach((id) => { target = target.to(`student:${id}`); });
  target.emit(event, payload);
}

module.exports = { initRealtime, broadcast };
