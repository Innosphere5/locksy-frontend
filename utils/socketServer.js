/**
 * Socket.IO Server for Group Chat System
 *
 * This is a simple Node.js server that handles real-time group chat events.
 * Install: npm install socket.io
 *
 * Features:
 * - Real-time message relay
 * - Typing indicators
 * - Group creation broadcast
 * - User presence tracking
 *
 * Run: node socketServer.js
 */

const express = require("express");
const http = require("http");
const socketIo = require("socket.io");
const cors = require("cors");

const app = express();
const server = http.createServer(app);

const io = socketIo(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
  transports: ["websocket"],
});

app.use(cors());
app.use(express.json());

// Store connected users
const userSessions = new Map(); // userId -> { socket, userName }
const groupMembers = new Map(); // groupId -> Set of userIds

// REST API endpoint to check server status
app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    connectedUsers: userSessions.size,
  });
});

// Socket.IO Events
io.on("connection", (socket) => {
  console.log("[Socket] New connection:", socket.id);

  /**
   * User Registration
   * Client: socket.emit('user:register', { userId, userName })
   */
  socket.on("user:register", (data) => {
    const { userId, userName } = data;
    console.log(`[Socket] ${userName} (${userId}) registered`);

    // Store user session
    userSessions.set(userId, {
      socket: socket.id,
      userName,
      userId,
    });

    // Broadcast user joined
    io.emit("user:joined", {
      userId,
      userName,
      timestamp: new Date().getTime(),
    });
  });

  /**
   * Group Message Event
   * Client: socket.emit('group:message', { groupId, text, senderId, senderName, createdAt })
   * Server: Broadcasts to all clients
   */
  socket.on("group:message", (data) => {
    const { groupId, text, senderId, senderName, createdAt } = data;

    console.log(
      `[Socket] Group message - Group: ${groupId}, From: ${senderName}`,
    );

    // Broadcast message to all connected clients
    // In production, you'd store this in a database
    io.emit("group:message", {
      id: Date.now().toString(),
      groupId,
      text,
      senderId,
      senderName,
      createdAt: createdAt || new Date().getTime(),
    });
  });

  /**
   * Group Creation Event
   * Client: socket.emit('group:create', { name, members, adminId, adminName, ... })
   * Server: Broadcasts to all clients
   */
  socket.on("group:create", (data) => {
    const { name, members, adminId, adminName, createdAt } = data;

    console.log(`[Socket] Group created: "${name}" by ${adminName}`);

    // Store group members
    if (!groupMembers.has(data.id)) {
      groupMembers.set(data.id, new Set(members || []));
    }

    // Broadcast group creation to all clients
    io.emit("group:created", {
      ...data,
      createdAt: createdAt || new Date().getTime(),
    });
  });

  /**
   * Typing Indicator Event
   * Client: socket.emit('group:typing', { groupId, userId, userName, isTyping })
   */
  socket.on("group:typing", (data) => {
    const { groupId, userId, userName, isTyping } = data;

    // Broadcast typing indicator to all clients
    io.emit("group:typing", {
      groupId,
      userId,
      userName,
      isTyping,
      timestamp: new Date().getTime(),
    });
  });

  /**
   * Join Group Room (optional - for future optimization)
   * Client: socket.emit('group:join', { groupId })
   */
  socket.on("group:join", (data) => {
    const { groupId } = data;
    socket.join(`group_${groupId}`);
    console.log(`[Socket] Joined group room: ${groupId}`);
  });

  /**
   * Leave Group Room
   * Client: socket.emit('group:leave', { groupId })
   */
  socket.on("group:leave", (data) => {
    const { groupId } = data;
    socket.leave(`group_${groupId}`);
    console.log(`[Socket] Left group room: ${groupId}`);
  });

  /**
   * Disconnect Event
   */
  socket.on("disconnect", () => {
    console.log("[Socket] User disconnected:", socket.id);

    // Find and remove user session
    for (const [userId, session] of userSessions.entries()) {
      if (session.socket === socket.id) {
        const userName = session.userName;
        userSessions.delete(userId);

        // Broadcast user left
        io.emit("user:left", {
          userId,
          userName,
          timestamp: new Date().getTime(),
        });

        console.log(`[Socket] ${userName} disconnected`);
        break;
      }
    }
  });

  /**
   * Error Handling
   */
  socket.on("error", (error) => {
    console.error("[Socket] Error:", error);
  });
});

// Start server
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`\n🚀 Socket.IO Server running on port ${PORT}`);
  console.log(`📍 URL: http://localhost:${PORT}`);
  console.log(`\nWaiting for client connections...\n`);
});

// Graceful shutdown
process.on("SIGINT", () => {
  console.log("\n\nShutting down server...");
  server.close(() => {
    console.log("Server closed");
    process.exit(0);
  });
});
