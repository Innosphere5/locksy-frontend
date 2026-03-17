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
import * as FileSystem from "expo-file-system/legacy";
import socketService from "./socketService";
import messageService from "./messageService";
import EnhancedStorageService from "./storageEnhanced";
import Config from "./config";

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

      this.userPhoneNumber = socketService.normalizePhoneNumber(phone);
      console.log("[ConnectionManager] 📱 Initializing with phone:", this.userPhoneNumber);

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
    // Return the server URL from config with fallback
    try {
      if (Config && Config.CLIENT_CONFIG && Config.CLIENT_CONFIG.SOCKET_SERVER_URL) {
        return Config.CLIENT_CONFIG.SOCKET_SERVER_URL;
      }
    } catch (e) {
      console.warn("[ConnectionManager] Error accessing CLIENT_CONFIG:", e);
    }

    // Fallback to hardcoded IP if config is not available
    console.log("[ConnectionManager] Falling back to hardcoded server URL");
    return "http://192.168.1.4:3000";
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

    socketService.on("message_deleted", async (data) => {
      console.log(`[ConnectionManager] 🗑️ Message deleted: ${data.messageId}`);
      try {
        await messageService.deleteMessage(this.userPhoneNumber, data.messageId);
        this.emit("message_deleted", data);
      } catch (error) {
        console.error("[ConnectionManager] Error processing deleted message:", error);
      }
    });

    socketService.on("message_edited", async (data) => {
      console.log(`[ConnectionManager] ✏️ Message edited: ${data.messageId}`);
      try {
        await messageService.updateMessage(this.userPhoneNumber, data.messageId, { text: data.newText });
        this.emit("message_edited", data);
      } catch (error) {
        console.error("[ConnectionManager] Error processing edited message:", error);
      }
    });

    // View-once message opened by receiver (sender receives this)
    socketService.on("view_once_opened", async (data) => {
      console.log(`[ConnectionManager] 👁️ View-once message opened: ${data.messageId}`);
      try {
        await messageService.updateMessage(this.userPhoneNumber, data.messageId, {
          isViewed: true,
        });
        this.emit("view_once_opened", data);
      } catch (error) {
        console.error("[ConnectionManager] Error processing view-once opened:", error);
      }
    });

    // Emoji reaction received from other user
    socketService.on("message_reacted", async (data) => {
      console.log(`[ConnectionManager] 😀 Reaction received: ${data.emoji} on ${data.messageId}`);
      try {
        // Get existing message to merge reactions
        const messages = await messageService.getMessages(data.reactorPhone);
        const existingMsg = messages.find(m => m.id === data.messageId);
        const existingReactions = existingMsg?.reactions || [];

        // Replace existing reaction from same reactor, or add new one
        const reactorIdx = existingReactions.findIndex(r => r.by === data.reactorPhone);
        if (reactorIdx >= 0) {
          existingReactions[reactorIdx] = { emoji: data.emoji, by: data.reactorPhone };
        } else {
          existingReactions.push({ emoji: data.emoji, by: data.reactorPhone });
        }

        await messageService.updateMessage(data.reactorPhone, data.messageId, {
          reactions: existingReactions,
        });
        this.emit("message_reacted", data);
      } catch (error) {
        console.error("[ConnectionManager] Error processing reaction:", error);
      }
    });

    // ─── Group Chat Listeners ──────────────────────────────────────────

    socketService.on("group_added", async (data) => {
      console.log(`[ConnectionManager] 👥 New group added: ${data.group.name}`);
      try {
        await EnhancedStorageService.saveGroup(data.group);
      } catch (err) {
        console.error("[ConnectionManager] Error saving group locally:", err);
      }
      this.emit("group_added", data);
    });

    socketService.on("group_message", async (data) => {
      console.log(`[ConnectionManager] 📨 New group message from: ${data.message.from}`);
      try {
        await EnhancedStorageService.saveMessage(data.message.groupId, data.message);
      } catch (err) {
        console.error("[ConnectionManager] Error saving group message locally:", err);
      }
      this.emit("group_message", data);
    });

    socketService.on("group_updated", async (data) => {
      console.log(`[ConnectionManager] 🔄 Group updated: ${data.group.name}`);
      try {
        await EnhancedStorageService.updateGroup(data.group.id, data.group);
      } catch (err) {
        console.error("[ConnectionManager] Error updating group locally:", err);
      }
      this.emit("group_updated", data);
    });

    socketService.on("group_deleted", async (data) => {
      console.log(`[ConnectionManager] 🗑️ Group deleted: ${data.groupId}`);
      try {
        await EnhancedStorageService.deleteGroup(data.groupId);
      } catch (err) {
        console.error("[ConnectionManager] Error deleting group locally:", err);
      }
      this.emit("group_deleted", data);
    });

    socketService.on("group_message_deleted", async (data) => {
      console.log(`[ConnectionManager] 🗑️ Group message deleted: ${data.messageId}`);
      try {
        await EnhancedStorageService.deleteMessage(data.groupId, data.messageId);
        this.emit("group_message_deleted", data);
      } catch (error) {
        console.error("[ConnectionManager] Error processing deleted group message:", error);
      }
    });

    // Listen for connection established
    socketService.on("connection_established", async (data) => {
      console.log("[ConnectionManager] ✅ Socket connection established");
      this.emit("connection_status", { status: "connected" });

      // Discovery: Process groups returned in registration response
      if (data?.groups && Array.isArray(data.groups)) {
        console.log(`[ConnectionManager] 🔍 Discovered ${data.groups.length} groups from server`);
        for (const group of data.groups) {
          try {
            await EnhancedStorageService.saveGroup(group);
            // Notify listeners (like ChatContext) so UI updates immediately
            this.emit("group_added", { group });
          } catch (e) {
            console.warn(`[ConnectionManager] Failed to save discovered group: ${group.name}`, e);
          }
        }
      }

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

    socketService.on("disconnected", async (data) => {
      console.warn("[ConnectionManager] 🔌 Disconnected:", data.reason);

      // AUTO-DELETE LOGIC: Wipe ephemeral chat data on disconnect
      try {
        console.log("[ConnectionManager] 🛡️ Triggering automatic chat data purge due to disconnection...");
        await EnhancedStorageService.clearAllChatData();

        // Notify UI to clear state
        this.emit("wipe_data");
        this.emit("connection_status", {
          status: "offline",
          reason: data.reason,
          message: "Data purged on disconnect. Reconnect to resume.",
        });
      } catch (err) {
        console.error("[ConnectionManager] Failed to purge data on disconnect:", err);
        // Fallback status emission
        this.emit("connection_status", {
          status: "offline",
          reason: data.reason,
          message: "Offline mode - messages queued for delivery",
        });
      }
    });

    socketService.on("offline_messages_delivered", async (data) => {
      console.log(`[ConnectionManager] 📬 ${data.count} offline messages delivered`);
      if (data.messages && Array.isArray(data.messages)) {
        for (const msg of data.messages) {
          try {
            if (msg.type === "group_added" && msg.group) {
              await EnhancedStorageService.saveGroup(msg.group);
              this.emit("group_added", { group: msg.group });
            } else if (msg.type === "group_updated" && msg.group) {
              await EnhancedStorageService.updateGroup(msg.group.id, msg.group);
              this.emit("group_updated", { group: msg.group });
            } else if (msg.type === "group_message_deleted" && msg.groupId && msg.messageId) {
              this.emit("group_message_deleted", msg);
            } else if (msg.type === "group_deleted" && msg.groupId) {
              await EnhancedStorageService.deleteGroup(msg.groupId);
              this.emit("group_deleted", msg);
            } else if (msg.type === "view_once_opened" && msg.messageId) {
              await messageService.updateMessage(this.userPhoneNumber, msg.messageId, { isViewed: true });
              this.emit("view_once_opened", msg);
            } else if (msg.type === "message_reacted" && msg.messageId) {
              this.emit("message_reacted", msg);
            } else if (msg.isGroupMessage || msg.groupId) {
              await EnhancedStorageService.saveMessage(msg.groupId, msg);
              this.emit("group_message", { message: msg });
            } else {
              await messageService.saveMessage(msg);
              this.emit("new_message", msg);
            }
          } catch (e) {
            console.error("[ConnectionManager] Failed processing offline block:", e);
          }
        }
      }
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
          const socketImages = await Promise.all(
            (msg.images || []).map(async (img) => {
              if (img.url || img.base64) return img;
              if (img.size > 5 && (img.type === "video" || img.type === "document")) return img;
              if (img.localUri || img.uri) {
                try {
                  const b64 = await FileSystem.readAsStringAsync(img.localUri || img.uri, { encoding: FileSystem.EncodingType.Base64 });
                  return { ...img, base64: b64 };
                } catch (e) { console.warn("Failed caching b64 for socket", e); }
              }
              return img;
            })
          );

          // Send with the existing message ID
          await socketService.sendMessage(msg.to, msg.text, msg.id, socketImages);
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
   * @param {string} [messageId]
   * @returns {Promise<object>}
   */
  async sendMessage(recipientPhone, text, images = [], messageId = null, isViewOnce = false) {
    try {
      const finalMessageId = messageId || `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

      const message = {
        id: messageId,
        from: this.userPhoneNumber,
        to: recipientPhone,
        text,
        images,
        isViewOnce: isViewOnce || false,
        timestamp: Date.now(),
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

          // Generate base64 buffers directly in the background thread to prevent UI freezing 
          const socketImages = await Promise.all(
            (message.images || []).map(async (img) => {
              // Create a clean copy without local paths for the receiver
              const { localUri, uri, ...cleanImg } = img;

              // If it already has a URL (uploaded via HTTP) or already has base64, skip
              if (img.url || img.base64) return cleanImg;

              // If it's a large video/file (over 5MB) and has no URL, don't read as base64
              if (img.size > 5 && (img.type === "video" || img.type === "document")) {
                console.log(`[ConnectionManager] ⚠️ Skipping base64 for large ${img.type}: ${img.size.toFixed(2)}MB`);
                return cleanImg;
              }

              if (img.localUri || img.uri) {
                try {
                  const b64 = await FileSystem.readAsStringAsync(img.localUri || img.uri, { encoding: FileSystem.EncodingType.Base64 });
                  return { ...cleanImg, base64: b64 };
                } catch (e) { console.warn("Failed caching b64 for socket", e); }
              }
              return cleanImg;
            })
          );

          await socketService.sendMessage(
            recipientPhone,
            text,
            messageId,
            socketImages,
            isViewOnce,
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
   * Delete a message
   * @param {string} recipientPhone 
   * @param {string} messageId 
   * @returns {Promise<object>}
   */
  async deleteMessage(recipientPhone, messageId) {
    try {
      // ALWAYS delete locally first
      await messageService.deleteMessage(recipientPhone, messageId);
      console.log("[ConnectionManager] 💾 Message deleted locally:", messageId);

      if (socketService.getConnectionStatus()) {
        try {
          await socketService.deleteMessage(recipientPhone, messageId);
          console.log("[ConnectionManager] ✅ Message deletion synced via socket");
          return { success: true };
        } catch (error) {
          console.warn("[ConnectionManager] ⚠️ Socket delete failed:", error.message);
          return { success: false, error: "Queued for sync when online" };
        }
      } else {
        return { success: false, message: "Deleted locally, will sync when online" };
      }
    } catch (error) {
      console.error("[ConnectionManager] Error deleting message:", error);
      throw error;
    }
  }

  /**
   * Edit a message
   * @param {string} recipientPhone 
   * @param {string} messageId 
   * @param {string} newText 
   * @returns {Promise<object>}
   */
  async editMessage(recipientPhone, messageId, newText) {
    try {
      // ALWAYS edit locally first
      await messageService.updateMessage(recipientPhone, messageId, { text: newText });
      console.log("[ConnectionManager] 💾 Message edited locally:", messageId);

      if (socketService.getConnectionStatus()) {
        try {
          await socketService.editMessage(recipientPhone, messageId, newText);
          console.log("[ConnectionManager] ✅ Message edit synced via socket");
          return { success: true };
        } catch (error) {
          console.warn("[ConnectionManager] ⚠️ Socket edit failed:", error.message);
          return { success: false, error: "Queued for sync when online" };
        }
      } else {
        return { success: false, message: "Edited locally, will sync when online" };
      }
    } catch (error) {
      console.error("[ConnectionManager] Error editing message:", error);
      throw error;
    }
  }

  /**
   * Notify that a view-once message was opened
   * @param {string} senderPhone - Original sender's phone
   * @param {string} messageId - The view-once message ID
   * @returns {Promise<object>}
   */
  async notifyViewOnceSeen(senderPhone, messageId) {
    try {
      // Update locally
      await messageService.updateMessage(senderPhone, messageId, { isViewed: true });
      console.log("[ConnectionManager] 🔒 View-once message marked as viewed locally:", messageId);

      if (socketService.getConnectionStatus()) {
        try {
          await socketService.emitViewOnceSeen(senderPhone, messageId);
          console.log("[ConnectionManager] ✅ View-once seen notification sent");
          return { success: true };
        } catch (error) {
          console.warn("[ConnectionManager] ⚠️ View-once seen send failed:", error.message);
          return { success: false, error: error.message };
        }
      } else {
        return { success: false, message: "Offline - viewed locally only" };
      }
    } catch (error) {
      console.error("[ConnectionManager] Error notifying view-once seen:", error);
      throw error;
    }
  }

  /**
   * Send an emoji reaction on a message
   * @param {string} recipientPhone - The other party's phone number
   * @param {string} messageId - Message to react to
   * @param {string} emoji - Emoji string
   * @returns {Promise<object>}
   */
  async reactToMessage(recipientPhone, messageId, emoji) {
    try {
      // Save reaction locally
      const messages = await messageService.getMessages(recipientPhone);
      const existingMsg = messages.find(m => m.id === messageId);
      const existingReactions = existingMsg?.reactions || [];

      const myPhone = this.userPhoneNumber;
      const reactorIdx = existingReactions.findIndex(r => r.by === myPhone);
      if (reactorIdx >= 0) {
        existingReactions[reactorIdx] = { emoji, by: myPhone };
      } else {
        existingReactions.push({ emoji, by: myPhone });
      }

      await messageService.updateMessage(recipientPhone, messageId, {
        reactions: existingReactions,
      });
      console.log("[ConnectionManager] 💾 Reaction saved locally:", emoji, "on", messageId);

      if (socketService.getConnectionStatus()) {
        try {
          await socketService.reactToMessage(recipientPhone, messageId, emoji);
          console.log("[ConnectionManager] ✅ Reaction synced via socket");
          return { success: true };
        } catch (error) {
          console.warn("[ConnectionManager] ⚠️ Reaction socket send failed:", error.message);
          return { success: false, error: error.message };
        }
      } else {
        return { success: false, message: "Offline - reaction saved locally" };
      }
    } catch (error) {
      console.error("[ConnectionManager] Error reacting to message:", error);
      throw error;
    }
  }

  // ─── Group Methods ───────────────────────────────────────────────────

  /**
   * Create a new group on the server
   * @param {object} group 
   * @returns {Promise<object>}
   */
  async createGroup(group) {
    try {
      if (socketService.getConnectionStatus()) {
        const response = await socketService.createGroup(group);
        return response;
      } else {
        console.warn("[ConnectionManager] ⚠️ Socket offline. Cannot broadcast group creation");
        return { success: false, message: "Offline - group created locally only" };
      }
    } catch (error) {
      console.error("[ConnectionManager] Error creating group:", error);
      throw error;
    }
  }

  /**
   * Send a message to a group
   * @param {object} message 
   * @param {Array} members 
   * @returns {Promise<object>}
   */
  async sendGroupMessage(message, members) {
    try {
      if (socketService.getConnectionStatus()) {
        // Background b64 encoding to prevent UI freezing
        const socketImages = await Promise.all(
          (message.images || []).map(async (img) => {
            // Create a clean copy without local paths for the receiver
            const { localUri, uri, ...cleanImg } = img;

            // If it already has a URL (uploaded via HTTP) or already has base64, skip
            if (img.url || img.base64) return cleanImg;

            // If it's a large video/file (over 5MB) and has no URL, don't read as base64
            if (img.size > 5 && (img.type === "video" || img.type === "document")) {
              console.log(`[ConnectionManager] ⚠️ Skipping base64 for large ${img.type}: ${img.size.toFixed(2)}MB`);
              return cleanImg;
            }

            if (img.localUri || img.uri) {
              try {
                const b64 = await FileSystem.readAsStringAsync(img.localUri || img.uri, { encoding: FileSystem.EncodingType.Base64 });
                return { ...cleanImg, base64: b64 };
              } catch (e) { console.warn("Failed caching b64 for socket", e); }
            }
            return cleanImg;
          })
        );

        const updatedMessage = { ...message, images: socketImages };
        const response = await socketService.sendGroupMessage(updatedMessage, members);
        return response;
      } else {
        console.warn("[ConnectionManager] ⚠️ Socket offline. Group message saved locally only");
        return { success: false, message: "Offline - queued locally" };
      }
    } catch (error) {
      console.error("[ConnectionManager] Error sending group message:", error);
      throw error;
    }
  }

  /**
   * Update a group's members on the server
   * @param {object} group 
   * @returns {Promise<object>}
   */
  async updateGroupMembers(group) {
    try {
      if (socketService.getConnectionStatus()) {
        const response = await socketService.updateGroupMembers(group);
        return response;
      } else {
        console.warn("[ConnectionManager] ⚠️ Socket offline. Group update saved locally only");
        return { success: false, message: "Offline - update queued" };
      }
    } catch (error) {
      console.error("[ConnectionManager] Error updating group:", error);
      throw error;
    }
  }

  /**
   * Delete a message in a group
   * @param {string} groupId
   * @param {string} messageId
   * @returns {Promise<object>}
   */
  async deleteGroupMessage(groupId, messageId) {
    try {
      // ALWAYS delete locally first
      await EnhancedStorageService.deleteMessage(groupId, messageId);
      console.log("[ConnectionManager] 💾 Group message deleted locally:", messageId);

      if (socketService.getConnectionStatus()) {
        try {
          await socketService.deleteGroupMessage(groupId, messageId);
          console.log("[ConnectionManager] ✅ Group message deletion synced via socket");
          return { success: true };
        } catch (error) {
          console.warn("[ConnectionManager] ⚠️ Socket delete failed:", error.message);
          return { success: false, error: "Queued for sync when online" };
        }
      } else {
        return { success: false, message: "Deleted locally, will sync when online" };
      }
    } catch (error) {
      console.error("[ConnectionManager] Error deleting group message:", error);
      throw error;
    }
  }

  /**
   * Leave a group
   * @param {string} groupId 
   * @returns {Promise<object>}
   */
  async leaveGroup(groupId) {
    try {
      // 1. Delete locally first
      await EnhancedStorageService.deleteGroup(groupId);
      console.log("[ConnectionManager] 💾 Group deleted locally (Leave):", groupId);

      if (socketService.getConnectionStatus()) {
        try {
          await socketService.leaveGroup(groupId, this.userPhoneNumber);
          console.log("[ConnectionManager] ✅ Leave group request synced via socket");
          return { success: true };
        } catch (error) {
          console.warn("[ConnectionManager] ⚠️ Socket leave group failed:", error.message);
          return { success: false, error: error.message };
        }
      } else {
        return { success: true, message: "Left locally, will sync when online" };
      }
    } catch (error) {
      console.error("[ConnectionManager] Error leaving group:", error);
      throw error;
    }
  }

  /**
   * Delete a group
   * @param {string} groupId 
   * @returns {Promise<object>}
   */
  async deleteGroup(groupId) {
    try {
      // 1. Delete locally first
      await EnhancedStorageService.deleteGroup(groupId);
      console.log("[ConnectionManager] 💾 Group deleted locally (Delete):", groupId);

      if (socketService.getConnectionStatus()) {
        try {
          await socketService.deleteGroup(groupId, this.userPhoneNumber);
          console.log("[ConnectionManager] ✅ Delete group request synced via socket");
          return { success: true };
        } catch (error) {
          console.warn("[ConnectionManager] ⚠️ Socket delete group failed:", error.message);
          return { success: false, error: error.message };
        }
      } else {
        return { success: true, message: "Deleted locally, will sync when online" };
      }
    } catch (error) {
      console.error("[ConnectionManager] Error deleting group:", error);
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
