/**
 * Socket Service - Phone-Number-Based Real-Time Messaging
 *
 * Architecture:
 * - Each device registers with its phone number (normalized: +XXXXXXXXXXX)
 * - Server maintains: phoneNumber → socket.id mapping
 * - Messages routed by phone number
 * - WebSocket transport only (Expo requirement)
 */

import { io } from "socket.io-client";

class SocketService {
  constructor() {
    this.socket = null;
    this.phoneNumber = null;
    this.isConnected = false;
    this.listeners = {}; // event → Set of callbacks
  }

  /**
   * Normalize phone number to +XXXXXXXXXXX format
   * @param {string} phone - Phone number in any format
   * @returns {string} Normalized phone number
   */
  normalizePhoneNumber(phone) {
    if (!phone) return "";

    // Remove all non-digit characters
    const digits = phone.replace(/\D/g, "");

    // If already has country code (11+ digits), use as is
    if (digits.length >= 11) {
      return `+${digits}`;
    }

    // Default to +91 (India) if exactly 10 digits
    // Adjust this based on your region
    if (digits.length === 10) {
      return `+91${digits}`;
    }

    // For other lengths, just add + prefix
    return `+${digits}`;
  }

  /**
   * Connect to Socket.IO server and register with phone number
   * @param {string} serverUrl - Server URL (e.g., http://192.168.1.7:3000)
   * @param {string} phoneNumber - User's phone number
   * @returns {Promise<boolean>} Success status
   */
  async connect(serverUrl, phoneNumber) {
    return new Promise((resolve, reject) => {
      try {
        if (this.socket?.connected) {
          console.log("[SocketService] Already connected, disconnecting...");
          this.socket.disconnect();
        }

        // Normalize phone number
        const normalizedPhone = this.normalizePhoneNumber(phoneNumber);
        if (!normalizedPhone) {
          reject(new Error("Invalid phone number"));
          return;
        }

        this.phoneNumber = normalizedPhone;

        console.log("[SocketService] Connecting to:", serverUrl);
        console.log("[SocketService] Phone:", normalizedPhone);

        // Connect with WebSocket only - WITH BETTER ERROR HANDLING
        this.socket = io(serverUrl, {
          transports: ["websocket"],
          reconnection: true,
          reconnectionDelay: 2000,
          reconnectionDelayMax: 10000,
          reconnectionAttempts: Infinity, // Keep retrying forever
          forceNew: true,
          timeout: 20000, // 20 second timeout
          autoConnect: true,
        });

        let connectionResolved = false;

        // Connection established
        this.socket.on("connect", () => {
          console.log(
            "[SocketService] ✅ Socket connected with ID:",
            this.socket.id,
          );

          // Register with server using phone number
          this.socket.emit(
            "register",
            { phoneNumber: normalizedPhone },
            (response) => {
              if (response?.success) {
                console.log(
                  "[SocketService] ✅ Registered successfully with server",
                );
                this.isConnected = true;
                this.emit("connection_established", response);

                if (!connectionResolved) {
                  connectionResolved = true;
                  resolve(true);
                }
              } else {
                console.error(
                  "[SocketService] ❌ Registration failed:",
                  response?.error,
                );
                this.isConnected = false;
                if (!connectionResolved) {
                  connectionResolved = true;
                  reject(new Error(response?.error || "Registration failed"));
                }
              }
            },
          );
        });

        // Receive messages
        this.socket.on("receive_message", (message) => {
          console.log("[SocketService] 📨 New message received:", message);
          this.emit("new_message", message);
        });

        // Receive offline messages (when user comes online)
        this.socket.on("offline_messages", (data) => {
          console.log(
            `[SocketService] 📬 Received ${data.count} offline messages`,
          );
          data.messages.forEach((msg) => {
            console.log(
              "[SocketService] 📨 Delivering offline message from:",
              msg.from,
            );
            this.emit("new_message", msg);
          });
          this.emit("offline_messages_delivered", data);
        });

        // Error handling - DON'T reject on connect_error, keep retrying
        this.socket.on("error", (error) => {
          console.error("[SocketService] ⚠️ Socket error:", error);
          this.emit("socket_error", error);
        });

        this.socket.on("connect_error", (error) => {
          console.warn(
            "[SocketService] ⚠️ Connection error - will retry:",
            error?.message || error,
          );
          this.isConnected = false;
          this.emit("connection_error", error);
          // DON'T reject - let it keep retrying
        });

        this.socket.on("disconnect", (reason) => {
          console.warn("[SocketService] ℹ️ Disconnected:", reason);
          this.isConnected = false;
          this.emit("disconnected", { reason });
        });

        // Timeout - if can't connect after 15 seconds, still resolve so app works offline
        const timeout = setTimeout(() => {
          if (!connectionResolved) {
            connectionResolved = true;
            console.warn(
              "[SocketService] ⚠️ Connection timeout - app will work offline",
            );
            this.isConnected = false;
            // Resolve with false to indicate offline mode
            resolve(false);
          }
        }, 15000);

        // Clear timeout on successful connection
        const originalResolve = resolve;
        resolve = (val) => {
          clearTimeout(timeout);
          originalResolve(val);
        };
      } catch (error) {
        console.error("[SocketService] Fatal connection error:", error);
        reject(error);
      }
    });
  }

  /**
   * Send a message
   * @param {string} recipientPhone - Recipient's normalized phone number
   * @param {string} text - Message text
   * @param {string} messageId - Optional message ID (if not provided, will be generated)
   * @returns {Promise<object>} Server response
   */
  async sendMessage(recipientPhone, text, messageId = null, images = []) {
    return new Promise((resolve, reject) => {
      if (!this.isConnected) {
        reject(new Error("Not connected to server"));
        return;
      }

      // Must have either text OR images
      if ((!text || !text.trim()) && (!images || images.length === 0)) {
        reject(new Error("Message text or images required"));
        return;
      }

      if (!recipientPhone) {
        reject(new Error("Recipient phone number required"));
        return;
      }

      // Generate unique message ID if not provided
      const finalMessageId =
        messageId ||
        `msg_${this.phoneNumber}_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

      const message = {
        id: finalMessageId,
        from: this.phoneNumber, // Sender's phone number
        to: recipientPhone, // Recipient's phone number
        text: text ? text.trim() : "",
        images: images || [],
        timestamp: new Date().toISOString(),
      };

      console.log(
        "[SocketService] Sending message:",
        message.id,
        "with",
        images?.length || 0,
        "images",
      );

      this.socket.emit("send_message", message, (response) => {
        if (response?.success) {
          console.log("[SocketService] ✅ Message sent, ID:", finalMessageId);
          resolve({
            success: true,
            messageId: finalMessageId,
            ...response,
          });
        } else {
          console.error("[SocketService] ❌ Send failed:", response);
          reject(new Error(response?.error || "Send failed"));
        }
      });

      // Timeout after 5 seconds
      setTimeout(() => {
        reject(new Error("Send timeout"));
      }, 5000);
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
            `[SocketService] Error in listener for ${event}:`,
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
   * Get current phone number
   * @returns {string} Phone number
   */
  getPhoneNumber() {
    return this.phoneNumber;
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
    this.phoneNumber = null;
    this.listeners = {};
    console.log("[SocketService] Disconnected and cleaned up");
  }
}

export default new SocketService();
