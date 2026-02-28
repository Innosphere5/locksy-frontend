/**
 * Socket Service V2 - Advanced Real-Time Messaging
 *
 * Features:
 * - userId-based private room messaging
 * - Message acknowledgement system
 * - Automatic reconnection with state recovery
 * - Typing indicators
 * - Presence system (online/offline tracking)
 * - Message delivery status tracking
 * - Event-based architecture with standard listeners
 */

import { io } from "socket.io-client";

class SocketServiceV2 {
  constructor() {
    this.socket = null;
    this.userId = null;
    this.isConnected = false;
    this.listeners = {}; // event → Set of callbacks
    this.pendingMessages = new Map(); // messageId → message data
    this.conversationRooms = new Set(); // Track joined conversations
    this.metadata = {}; // User metadata
  }

  /**
   * Connect to Socket.IO server
   * @param {string} serverUrl - Server URL (e.g., http://192.168.1.7:3000)
   * @param {string} userId - Unique user identifier
   * @param {object} metadata - User metadata (optional)
   * @returns {Promise<boolean>} Success status
   */
  async connect(serverUrl, userId, metadata = {}) {
    return new Promise((resolve, reject) => {
      try {
        if (this.socket?.connected) {
          console.log("[SocketServiceV2] Already connected, reconnecting...");
          this.socket.disconnect();
        }

        if (!userId || typeof userId !== "string") {
          reject(new Error("Invalid userId format"));
          return;
        }

        this.userId = userId;
        this.metadata = metadata;

        console.log("[SocketServiceV2] Connecting to:", serverUrl);
        console.log("[SocketServiceV2] userId:", userId);

        // Create socket connection
        this.socket = io(serverUrl, {
          transports: ["websocket"],
          reconnection: true,
          reconnectionDelay: 1000,
          reconnectionDelayMax: 5000,
          reconnectionAttempts: 10,
          forceNew: false,
        });

        // Connection successful
        this.socket.on("connect", () => {
          console.log(
            "[SocketServiceV2] Connected with socketId:",
            this.socket.id,
          );

          // Emit user_join to register with server
          this.socket.emit("user_join", { userId, metadata }, (response) => {
            if (response?.success) {
              console.log("[SocketServiceV2] ✅ User join successful");
              this.isConnected = true;
              this.emit("connection_established", response);
              resolve(true);
            } else {
              this.isConnected = false;
              reject(new Error(response?.error || "User join failed"));
            }
          });
        });

        // Receive private message
        this.socket.on("receive_message", (message) => {
          console.log(
            "[SocketServiceV2] 📨 Message received from:",
            message.senderId,
          );
          this.emit("new_message", message);

          // Auto-acknowledge the message
          this._acknowledgeMessage(message);
        });

        // Receive message acknowledgement
        this.socket.on("message_acked", (data) => {
          console.log(
            "[SocketServiceV2] ✅ Message acknowledged:",
            data.messageId,
          );
          this.emit("message_acknowledgement", data);
          this.pendingMessages.delete(data.messageId);
        });

        // User comes online
        this.socket.on("user_online", (data) => {
          console.log("[SocketServiceV2] 🟢 User online:", data.userId);
          this.emit("user_online", data);
          this._retryPendingMessagesForUser(data.userId);
        });

        // User goes offline
        this.socket.on("user_offline", (data) => {
          console.log("[SocketServiceV2] 🔴 User offline:", data.userId);
          this.emit("user_offline", data);
        });

        // User is typing
        this.socket.on("user_typing", (data) => {
          console.log("[SocketServiceV2] ~ User typing:", data.senderId);
          this.emit("user_typing", data);
        });

        // Error handling
        this.socket.on("error", (error) => {
          console.error("[SocketServiceV2] Socket error:", error);
          this.emit("socket_error", error);
        });

        this.socket.on("connect_error", (error) => {
          console.error("[SocketServiceV2] Connection error:", error);
          this.isConnected = false;
          this.emit("connection_error", error);
          reject(error);
        });

        this.socket.on("disconnect", (reason) => {
          console.log("[SocketServiceV2] Disconnected:", reason);
          this.isConnected = false;
          this.emit("disconnected", { reason });
        });

        // Reconnection successful
        this.socket.on("reconnect", () => {
          console.log("[SocketServiceV2] ✅ Reconnected");
          this.isConnected = true;
          this.emit("reconnected");
        });

        // Timeout after 10 seconds
        const timeout = setTimeout(() => {
          reject(new Error("Connection timeout"));
        }, 10000);

        const originalResolve = resolve;
        resolve = (val) => {
          clearTimeout(timeout);
          originalResolve(val);
        };
      } catch (error) {
        console.error("[SocketServiceV2] Connection error:", error);
        reject(error);
      }
    });
  }

  /**
   * Send a message to another user
   * @param {string} receiverId - ID of message recipient
   * @param {string} text - Message text
   * @param {string} conversationId - Conversation identifier (optional)
   * @returns {Promise<object>} Server response with message details
   */
  async sendMessage(receiverId, text, conversationId = null) {
    return new Promise((resolve, reject) => {
      if (!this.isConnected) {
        reject(new Error("Not connected to server"));
        return;
      }

      if (!receiverId) {
        reject(new Error("receiverId is required"));
        return;
      }

      if (!text || !text.trim()) {
        reject(new Error("Message text is empty"));
        return;
      }

      const messageId = this._generateMessageId();
      const timestamp = new Date().toISOString();
      const convId = conversationId || `${this.userId}_${receiverId}`;

      const message = {
        id: messageId,
        receiverId,
        text: text.trim(),
        conversationId: convId,
        timestamp,
        deliveryStatus: "sending",
      };

      console.log("[SocketServiceV2] Sending message:", messageId);

      // Store pending message
      this.pendingMessages.set(messageId, message);

      // Emit to server
      this.socket.emit("send_message", message, (response) => {
        if (response?.success) {
          console.log("[SocketServiceV2] ✅ Message sent:", messageId);

          // Update delivery status
          message.deliveryStatus = response.delivered ? "sent" : "pending";
          this.emit("message_sent", {
            messageId,
            delivered: response.delivered,
          });

          resolve({
            success: true,
            messageId,
            delivered: response.delivered,
          });
        } else {
          console.error("[SocketServiceV2] ❌ Send failed:", response);
          message.deliveryStatus = "failed";
          this.emit("message_failed", { messageId, error: response?.error });
          reject(new Error(response?.error || "Send failed"));
        }
      });

      // Timeout after 5 seconds
      const timeout = setTimeout(() => {
        if (this.pendingMessages.has(messageId)) {
          this.pendingMessages.delete(messageId);
          reject(new Error("Send timeout"));
        }
      }, 5000);
    });
  }

  /**
   * Notify typing status
   * @param {string} receiverId - Recipient's user ID
   * @param {boolean} isTyping - Whether user is typing
   * @param {string} conversationId - Conversation ID (optional)
   */
  sendTypingIndicator(receiverId, isTyping = true, conversationId = null) {
    if (!this.isConnected) {
      console.warn("[SocketServiceV2] Not connected, cannot send typing");
      return;
    }

    this.socket.emit("typing", {
      receiverId,
      conversationId: conversationId || `${this.userId}_${receiverId}`,
      isTyping,
    });
  }

  /**
   * Request list of online users
   * @returns {Promise<Array>} List of online users
   */
  async getOnlineUsers() {
    return new Promise((resolve, reject) => {
      if (!this.isConnected) {
        reject(new Error("Not connected"));
        return;
      }

      this.socket.emit("request_online_users", {}, (response) => {
        if (response?.success) {
          resolve(response.onlineUsers || []);
        } else {
          reject(new Error(response?.error || "Request failed"));
        }
      });
    });
  }

  /**
   * Subscribe to an event
   * @param {string} event - Event name
   * @param {function} callback - Callback function
   * @returns {function} Unsubscribe function
   */
  on(event, callback) {
    if (!this.listeners[event]) {
      this.listeners[event] = new Set();
    }
    this.listeners[event].add(callback);

    // Return unsubscribe function
    return () => {
      this.listeners[event]?.delete(callback);
    };
  }

  /**
   * Emit event to listeners
   * @param {string} event - Event name
   * @param {any} data - Event data
   */
  emit(event, data) {
    if (this.listeners[event]) {
      this.listeners[event].forEach((callback) => {
        try {
          callback(data);
        } catch (error) {
          console.error(
            `[SocketServiceV2] Listener error for ${event}:`,
            error,
          );
        }
      });
    }
  }

  /**
   * Get connection status
   * @returns {boolean} Is connected
   */
  getConnectionStatus() {
    return this.isConnected;
  }

  /**
   * Get current user ID
   * @returns {string} User ID
   */
  getUserId() {
    return this.userId;
  }

  /**
   * Get pending messages
   * @returns {Array} List of pending messages
   */
  getPendingMessages() {
    return Array.from(this.pendingMessages.values());
  }

  /**
   * Disconnect from server
   */
  disconnect() {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    this.isConnected = false;
    this.userId = null;
    this.listeners = {};
    this.pendingMessages.clear();
    this.conversationRooms.clear();
    console.log("[SocketServiceV2] Disconnected and cleaned up");
  }

  // ─── Private Helper Methods ────────────────────────────────────────────

  /**
   * Generate unique message ID
   * @returns {string} Message ID in format: msg_timestamp_random
   */
  _generateMessageId() {
    return `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Auto-acknowledge received message
   * @param {object} message - Received message
   */
  _acknowledgeMessage(message) {
    if (!this.isConnected) return;

    this.socket.emit("message_ack", {
      messageId: message.id,
      senderId: message.senderId,
      acknowledgedAt: new Date().toISOString(),
    });
  }

  /**
   * Retry pending messages to a specific user (when they come online)
   * @param {string} userId - User ID
   */
  _retryPendingMessagesForUser(userId) {
    const messagesToRetry = Array.from(this.pendingMessages.values()).filter(
      (msg) => msg.receiverId === userId && msg.deliveryStatus === "pending",
    );

    console.log(
      `[SocketServiceV2] Retrying ${messagesToRetry.length} pending messages for ${userId}`,
    );

    messagesToRetry.forEach((msg) => {
      // Re-send the message
      this.socket.emit("send_message", msg, (response) => {
        if (response?.success && response.delivered) {
          msg.deliveryStatus = "sent";
          this.emit("message_sent", {
            messageId: msg.id,
            delivered: true,
          });
        }
      });
    });
  }
}

export default new SocketServiceV2();
