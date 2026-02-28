/**
 * Connection Manager - Global Socket Connection Handler
 *
 * Purpose:
 * - Maintains a SINGLE socket connection across the entire app
 * - Handles phone registration on app startup
 * - Manages connection state globally
 * - Handles offline message storage and delivery
 *
 * Architecture:
 * 1. App starts → Load phone from storage
 * 2. PhoneSetupScreen if needed
 * 3. MainTabs → ConnectionManager connects socket
 * 4. Socket stays connected until app close
 * 5. Messages stored locally for offline delivery
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import socketService from "./socketService";
import messageService from "./messageService";

class ConnectionManager {
  constructor() {
    this.isInitialized = false;
    this.isConnecting = false;
    this.userPhoneNumber = null;
    this.listeners = {};
  }

  /**
   * Initialize connection (call once when app loads after phone setup)
   * @param {string} phoneNumber - User's phone number (optional, will load from storage)
   * @returns {Promise<boolean>}
   */
  async initialize(phoneNumber = null) {
    if (this.isInitialized || this.isConnecting) {
      console.log("[ConnectionManager] Already initialized or connecting");
      return this.isInitialized;
    }

    this.isConnecting = true;

    try {
      // Get phone number from parameter or storage
      let phone = phoneNumber;
      if (!phone) {
        phone = await AsyncStorage.getItem("userPhoneNumber");
      }

      if (!phone) {
        throw new Error("No phone number set");
      }

      this.userPhoneNumber = phone;
      console.log("[ConnectionManager] 📱 Initializing with phone:", phone);

      // Determine server URL based on platform
      const serverUrl = this.getServerUrl();

      // Try to connect socket (but don't fail if it doesn't work)
      try {
        await this.connectSocket(serverUrl, phone);
        console.log("[ConnectionManager] ✅ Socket connected successfully");
      } catch (error) {
        // Socket connection failed, but app will work in offline mode
        console.warn(
          "[ConnectionManager] ⚠️ Socket connection failed, app will work in offline mode:",
          error.message,
        );
        console.warn(
          "[ConnectionManager] 📱 Messages will be queued and sent when connection is restored",
        );
        this.emit("connection_status", {
          status: "offline",
          message: "Working offline - messages will be delivered when online",
        });
      }

      // Setup message handlers (will work for socket and offline)
      this.setupMessageHandlers();

      // Load and send any pending offline messages
      await this.processPendingMessages();

      this.isInitialized = true;
      this.emit("initialized", {
        phone,
        isOnline: socketService.getConnectionStatus(),
      });

      console.log("[ConnectionManager] ✅ Connection manager ready");
      return true;
    } catch (error) {
      console.error("[ConnectionManager] Initialization failed:", error);
      this.isConnecting = false;
      this.emit("initialization_failed", { error: error.message });
      throw error;
    } finally {
      this.isConnecting = false;
    }
  }

  /**
   * Get the correct server URL
   * @returns {string}
   */
  getServerUrl() {
    // For development on Windows/Android:
    // Use 10.0.2.2 which Android Emulator maps to host machine
    // For release, change to your actual server IP
    // return "http://10.0.2.2:3000"; // Android Emulator
    return "http://192.168.1.9:3000"; // Real device (your IP)
    // return "http://localhost:3000"; // iOS Simulator
  }

  /**
   * Connect to Socket.IO server
   * @param {string} url
   * @param {string} phone
   * @returns {Promise<void>}
   */
  async connectSocket(url, phone) {
    return new Promise((resolve, reject) => {
      try {
        console.log("[ConnectionManager] 🔌 Connecting to server:", url);

        // Try to connect
        socketService
          .connect(url, phone)
          .then((success) => {
            if (success) {
              console.log(
                "[ConnectionManager] ✅ Socket connected successfully",
              );
              resolve();
            } else {
              reject(new Error("Socket connection failed"));
            }
          })
          .catch((error) => {
            console.error(
              "[ConnectionManager] ❌ Connection error:",
              error.message,
            );
            reject(error);
          });

        // Timeout after 15 seconds
        const timeout = setTimeout(() => {
          reject(new Error("Connection timeout - server not responding"));
        }, 15000);

        // Clear timeout on first successful event
        const handleConnect = () => {
          clearTimeout(timeout);
        };

        // Assume connected if socketService.connect resolves
      } catch (error) {
        reject(error);
      }
    });
  }

  /**
   * Setup global message event handlers
   */
  setupMessageHandlers() {
    // Listen for new incoming messages
    socketService.on("new_message", async (message) => {
      console.log("[ConnectionManager] 📨 New message from:", message.from);

      // Store message locally
      try {
        await messageService.saveMessage(message);
      } catch (error) {
        console.error("[ConnectionManager] Error saving message:", error);
      }

      // Emit to listeners
      this.emit("new_message", message);
    });

    // Listen for connection established
    socketService.on("connection_established", () => {
      console.log("[ConnectionManager] ✅ Socket connection established");
      this.emit("connection_status", { status: "connected" });

      // Try to send pending messages when socket connects
      this.processPendingMessages();
    });

    socketService.on("connection_error", (error) => {
      console.warn("[ConnectionManager] ⚠️ Connection error:", error);
      this.emit("connection_status", {
        status: "offline",
        message: "Working offline - will sync when online",
      });
    });

    socketService.on("disconnected", (data) => {
      console.warn("[ConnectionManager] 🔌 Disconnected:", data.reason);
      this.emit("connection_status", {
        status: "offline",
        reason: data.reason,
        message: "Offline mode - messages queued for delivery",
      });
    });

    socketService.on("offline_messages_delivered", (data) => {
      console.log(
        `[ConnectionManager] 📬 ${data.count} offline messages delivered`,
      );
      this.emit("offline_messages_delivered", data);
    });
  }

  /**
   * Process pending messages (send any queued messages)
   */
  async processPendingMessages() {
    try {
      const pending = await messageService.getPendingMessages();
      console.log(
        `[ConnectionManager] 📤 Processing ${pending.length} pending messages`,
      );

      for (const msg of pending) {
        try {
          // Send with the existing message ID
          await socketService.sendMessage(msg.to, msg.text, msg.id);
          await messageService.markMessageAsSent(msg.id);
          console.log("[ConnectionManager] ✅ Pending message sent:", msg.id);
        } catch (error) {
          console.warn(
            "[ConnectionManager] Failed to send pending message:",
            error,
          );
        }
      }
    } catch (error) {
      console.error("[ConnectionManager] Error processing pending:", error);
    }
  }

  /**
   * Send a message (will queue if socket not connected)
   * @param {string} recipientPhone
   * @param {string} text
   * @returns {Promise<object>}
   */
  async sendMessage(recipientPhone, text, images = []) {
    try {
      const messageId = `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

      const message = {
        id: messageId,
        to: recipientPhone,
        from: this.userPhoneNumber,
        text,
        images: images || [],
        timestamp: new Date().toISOString(),
        status: "pending",
        isSent: true,
      };

      // ALWAYS save message locally first (offline-first approach)
      await messageService.saveMessage(message);
      console.log("[ConnectionManager] 💾 Message saved locally:", messageId);

      // Try to send via socket if connected
      if (socketService.getConnectionStatus()) {
        try {
          console.log(
            "[ConnectionManager] 📤 Attempting to send via socket...",
          );
          await socketService.sendMessage(
            recipientPhone,
            text,
            messageId,
            images,
          );
          await messageService.markMessageAsSent(messageId);
          console.log(
            "[ConnectionManager] ✅ Message sent via socket:",
            messageId,
          );
          return {
            success: true,
            messageId,
            delivered: true,
            method: "socket",
          };
        } catch (error) {
          // Socket send failed, queue for retry
          console.warn(
            "[ConnectionManager] ⚠️ Socket send failed, queuing for offline delivery:",
            error.message,
          );
          await messageService.markMessageAsPending(messageId);
          return {
            success: true,
            messageId,
            delivered: false,
            method: "offline_queue",
            message: "Message queued for delivery when online",
          };
        }
      } else {
        // Socket not connected, queue in offline storage
        console.log(
          "[ConnectionManager] 📱 Socket not connected, queuing message for delivery...",
        );
        await messageService.markMessageAsPending(messageId);
        return {
          success: true,
          messageId,
          delivered: false,
          method: "offline_queue",
          message: "Message saved locally and will be sent when online",
        };
      }
    } catch (error) {
      console.error("[ConnectionManager] Error sending message:", error);
      throw error;
    }
  }

  /**
   * Get user's phone number
   * @returns {string}
   */
  getPhoneNumber() {
    return this.userPhoneNumber;
  }

  /**
   * Check if connection is established
   * @returns {boolean}
   */
  isConnected() {
    return socketService.getConnectionStatus();
  }

  /**
   * Subscribe to connection manager events
   * @param {string} event
   * @param {function} callback
   * @returns {function} Unsubscribe function
   */
  on(event, callback) {
    if (!this.listeners[event]) {
      this.listeners[event] = new Set();
    }
    this.listeners[event].add(callback);

    return () => {
      this.listeners[event]?.delete(callback);
    };
  }

  /**
   * Emit event to listeners
   * @param {string} event
   * @param {any} data
   */
  emit(event, data) {
    if (this.listeners[event]) {
      this.listeners[event].forEach((callback) => {
        try {
          callback(data);
        } catch (error) {
          console.error(
            `[ConnectionManager] Error in listener for ${event}:`,
            error,
          );
        }
      });
    }
  }

  /**
   * Disconnect and cleanup
   */
  disconnect() {
    console.log("[ConnectionManager] Disconnecting...");
    socketService.disconnect();
    this.isInitialized = false;
    this.listeners = {};
  }
}

// Export singleton instance
export default new ConnectionManager();
