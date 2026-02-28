/**
 * Socket.IO Server for WhatsApp-Style Group Chat System
 *
 * Phone-number-based group management with real-time synchronization
 *
 * Features:
 * - Phone-number-based user registration
 * - Group creation with member notifications
 * - Real-time message relay
 * - Typing indicators
 * - User presence tracking
 * - Targeted message broadcasting to members
 *
 * Install: npm install express http socket.io cors
 * Run: node socketServerV2.js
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

// Store connected users by phone number
const phoneToSocket = new Map(); // phoneNumber -> { socketId, userId, userName }
const groupMembers = new Map(); // groupId -> Set of phone numbers

// REST API
app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    connectedUsers: phoneToSocket.size,
    groups: groupMembers.size,
  });
});

app.get("/status", (req, res) => {
  const usersArray = Array.from(phoneToSocket.values());
  res.json({
    connectedUsers: usersArray.map((u) => ({
      phone: Array.from(phoneToSocket.entries()).find(([_, v]) => v === u)?.[0],
      name: u.userName,
      userId: u.userId,
    })),
    totalGroups: groupMembers.size,
  });
});

// Socket.IO Events
io.on("connection", (socket) => {
  console.log("\n[🔌 Connection] New socket connection:", socket.id);

  /**
   * USER REGISTRATION BY PHONE NUMBER
   * Identifies users by phone number for group-based messaging
   */
  socket.on("user:register", (data) => {
    const { userId, userName, phoneNumber } = data;

    if (!phoneNumber) {
      console.warn("[⚠️  Warning] User registered without phone number");
      return;
    }

    console.log(
      `[👤 Register] ${userName} (${phoneNumber}) - Socket: ${socket.id}`,
    );

    // Store user by phone number
    phoneToSocket.set(phoneNumber, {
      socketId: socket.id,
      userId: userId,
      userName: userName,
      phoneNumber: phoneNumber,
      connectedAt: new Date().getTime(),
    });

    // Join personal phone room for targeted messages
    socket.join(`phone_${phoneNumber}`);

    // Broadcast user is online
    io.emit("user:online", {
      phoneNumber,
      userName,
      timestamp: new Date().getTime(),
    });

    console.log(`[✅ Status] Total connected users: ${phoneToSocket.size}`);
  });

  /**
   * GROUP CREATION EVENT (WhatsApp-style)
   * Admin creates group with list of members (by phone number)
   * Each member receives notification in their personal room
   */
  socket.on("group:create", (data) => {
    const { id: groupId, name, members, adminPhone, adminName } = data;

    console.log(`\n[📲 Group Created] "${name}" (ID: ${groupId})`);
    console.log(`[👨‍💼 Admin] ${adminName} (${adminPhone})`);

    // Store group members
    if (Array.isArray(members)) {
      const memberPhones = new Set(
        members.map((m) => (typeof m === "string" ? m : m.phoneNumber)),
      );
      groupMembers.set(groupId, memberPhones);

      console.log(
        `[👥 Members] ${members
          .map((m) => (typeof m === "string" ? m : m.phoneNumber))
          .join(", ")}`,
      );

      // Send group creation notification to each member's personal room
      members.forEach((member) => {
        const memberPhone =
          typeof member === "string" ? member : member.phoneNumber;
        const memberRoom = `phone_${memberPhone}`;

        console.log(
          `[📬 Notify] Sending group invite to ${memberPhone} via room ${memberRoom}`,
        );

        io.to(memberRoom).emit("group:created", {
          id: groupId,
          name: name,
          adminPhone: adminPhone,
          adminName: adminName,
          members: members,
          createdAt: data.createdAt || new Date().getTime(),
          description: data.description || "",
        });
      });
    }
  });

  /**
   * GROUP MESSAGES
   * Relay messages to all connected clients
   */
  socket.on("group:message", (data) => {
    const { groupId, text, senderId, senderName, phoneNumber } = data;

    console.log(
      `[💬 Message] Group: ${groupId}, From: ${senderName} (${phoneNumber})`,
    );

    // Broadcast to all clients
    io.emit("group:message", {
      id: Date.now().toString(),
      groupId: groupId,
      text: text,
      senderId: senderId,
      senderName: senderName,
      phoneNumber: phoneNumber,
      createdAt: data.createdAt || new Date().getTime(),
    });
  });

  /**
   * TYPING INDICATORS
   */
  socket.on("group:typing", (data) => {
    const { groupId, userId, userName, isTyping } = data;

    io.emit("group:typing", {
      groupId: groupId,
      userId: userId,
      userName: userName,
      isTyping: isTyping,
      timestamp: new Date().getTime(),
    });
  });

  /**
   * JOIN GROUP ROOM
   */
  socket.on("group:join", (data) => {
    const { groupId } = data;
    socket.join(`group_${groupId}`);
    console.log(`[🚪 Joined] Group room: group_${groupId}`);
  });

  /**
   * LEAVE GROUP ROOM
   */
  socket.on("group:leave", (data) => {
    const { groupId } = data;
    socket.leave(`group_${groupId}`);
    console.log(`[🚪 Left] Group room: group_${groupId}`);
  });

  /**
   * DISCONNECT
   */
  socket.on("disconnect", () => {
    console.log(`\n[❌ Disconnect] Socket: ${socket.id}`);

    // Find and remove user by socket ID
    for (const [phoneNumber, session] of phoneToSocket.entries()) {
      if (session.socketId === socket.id) {
        console.log(
          `[😵 Offline] ${session.userName} (${phoneNumber}) disconnected`,
        );
        phoneToSocket.delete(phoneNumber);

        // Broadcast user is offline
        io.emit("user:offline", {
          phoneNumber: phoneNumber,
          userName: session.userName,
          timestamp: new Date().getTime(),
        });

        console.log(`[✅ Status] Total connected users: ${phoneToSocket.size}`);
        break;
      }
    }
  });

  /**
   * ERROR HANDLING
   */
  socket.on("error", (error) => {
    console.error(`[❌ Error] Socket ${socket.id}:`, error);
  });
});

// Start server
const PORT = process.env.PORT || 3000;
server.listen(PORT, "0.0.0.0", () => {
  console.log("\n" + "=".repeat(60));
  console.log("🚀 WhatsApp-Style Group Chat Server");
  console.log("=".repeat(60));
  console.log(`📍 Running on: http://0.0.0.0:${PORT}`);
  console.log(`📍 Local: http://localhost:${PORT}`);
  console.log(`📊 Health check: http://localhost:${PORT}/health`);
  console.log(`📊 Status: http://localhost:${PORT}/status`);
  console.log("=".repeat(60));
  console.log("⏳ Waiting for client connections...\n");
});

// Graceful shutdown
process.on("SIGINT", () => {
  console.log("\n[🛑 Shutdown] Terminating server...");
  server.close(() => {
    console.log("[✅ Shutdown] Server closed gracefully");
    process.exit(0);
  });
});

process.on("SIGTERM", () => {
  console.log("\n[🛑 Shutdown] SIGTERM received");
  server.close(() => {
    console.log("[✅ Shutdown] Server closed");
    process.exit(0);
  });
});
