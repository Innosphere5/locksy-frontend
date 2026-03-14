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
import EnhancedStorageService from "./storageEnhanced";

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
        this.socket.on("connect", async () => {
          console.log(
            "[SocketService] ✅ Socket connected with ID:",
            this.socket.id,
          );

          // Fetch privacy settings to determine invisible mode
          const privacySettings = await EnhancedStorageService.getPrivacySettings();
          const invisibleMode = privacySettings?.invisibleMode || false;

          // Register with server using phone number and invisible flag
          this.socket.emit(
            "register",
            { phoneNumber: normalizedPhone, invisible: invisibleMode },
            (response) => {
              if (response?.success) {
                console.log(
                  "[SocketService] ✅ Registered successfully with server (invisible:", invisibleMode, ")"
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

        // View-once message opened notification (sender receives this)
        this.socket.on("view_once_opened", (data) => {
          console.log("[SocketService] 👁️ View-once message opened:", data.messageId);
          this.emit("view_once_opened", data);
        });

        // Emoji reaction received
        this.socket.on("message_reacted", (data) => {
          console.log("[SocketService] 😀 Reaction received:", data.emoji, "on", data.messageId);
          this.emit("message_reacted", data);
        });

        // --- Group Chat Listeners (New) ---
        this.socket.on("group_added", (data) => {
          console.log("[SocketService] 👥 Group added:", data.group?.name);
          this.emit("group_added", data);
        });

        this.socket.on("group_message", (data) => {
          console.log("[SocketService] 📨 Group message from:", data.message?.from);
          this.emit("group_message", data);
        });

        this.socket.on("group_updated", (data) => {
          console.log("[SocketService] 🔄 Group updated:", data.group?.name);
          this.emit("group_updated", data);
        });

        this.socket.on("group_message_deleted", (data) => {
          console.log("[SocketService] 🗑️ Group message deleted:", data.messageId);
          this.emit("group_message_deleted", data);
        });

        // Receive offline messages (when user comes online)
        this.socket.on("offline_messages", (data) => {
          console.log(
            `[SocketService] 📬 Received ${data.count} offline messages`,
          );
          data.messages.forEach((msg) => {
            console.log(
              "[SocketService] 📨 Delivering offline message/event:",
              msg.from || msg.type,
            );
            if (msg.type === "group_added") {
              this.emit("group_added", { group: msg.group });
            } else if (msg.type === "group_updated") {
              this.emit("group_updated", { group: msg.group });
            } else if (msg.type === "view_once_opened") {
              this.emit("view_once_opened", msg);
            } else if (msg.type === "message_reacted") {
              this.emit("message_reacted", msg);
            } else if (msg.isGroupMessage) {
              this.emit("group_message", { message: msg });
            } else {
              this.emit("new_message", msg);
            }
          });
          this.emit("offline_messages_delivered", data);
        });

        // Group deleted notification
        this.socket.on("group_deleted", (data) => {
          console.log("[SocketService] 🗑️ Group deleted:", data.groupId);
          this.emit("group_deleted", data);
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
  async sendMessage(recipientPhone, text, messageId = null, images = [], isViewOnce = false) {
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
        isViewOnce: isViewOnce || false,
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

      // Timeout after 30 seconds
      setTimeout(() => {
        reject(new Error("Send timeout"));
      }, 30000);
    });
  }

  /**
   * Delete a message
   * @param {string} recipientPhone - Recipient's normalized phone number
   * @param {string} messageId - ID of the message to delete
   * @returns {Promise<object>} Server response
   */
  async deleteMessage(recipientPhone, messageId) {
    return new Promise((resolve, reject) => {
      if (!this.isConnected) {
        reject(new Error("Not connected to server"));
        return;
      }
      if (!recipientPhone || !messageId) {
        reject(new Error("Recipient phone and message ID required"));
        return;
      }

      this.socket.emit("delete_message", { messageId, to: recipientPhone }, (response) => {
        if (response?.success) {
          console.log("[SocketService] ✅ Message deletion sent:", messageId);
          resolve(response);
        } else {
          console.error("[SocketService] ❌ Delete failed:", response);
          reject(new Error(response?.error || "Delete failed"));
        }
      });
      setTimeout(() => reject(new Error("Delete timeout")), 5000);
    });
  }

  /**
   * Edit a message
   * @param {string} recipientPhone - Recipient's normalized phone number
   * @param {string} messageId - ID of the message to edit
   * @param {string} newText - New text content
   * @returns {Promise<object>} Server response
   */
  async editMessage(recipientPhone, messageId, newText) {
    return new Promise((resolve, reject) => {
      if (!this.isConnected) {
        reject(new Error("Not connected to server"));
        return;
      }
      if (!recipientPhone || !messageId || newText === undefined) {
        reject(new Error("Recipient phone, message ID, and new text required"));
        return;
      }

      this.socket.emit("edit_message", { messageId, to: recipientPhone, newText }, (response) => {
        if (response?.success) {
          console.log("[SocketService] ✅ Message edit sent:", messageId);
          resolve(response);
        } else {
          console.error("[SocketService] ❌ Edit failed:", response);
          reject(new Error(response?.error || "Edit failed"));
        }
      });
      setTimeout(() => reject(new Error("Edit timeout")), 5000);
    });
  }

  /**
   * Notify server that a view-once message was opened by the receiver
   * @param {string} senderPhone - The original sender's phone number
   * @param {string} messageId - ID of the view-once message
   * @returns {Promise<object>} Server response
   */
  async emitViewOnceSeen(senderPhone, messageId) {
    return new Promise((resolve, reject) => {
      if (!this.isConnected) {
        reject(new Error("Not connected to server"));
        return;
      }
      if (!senderPhone || !messageId) {
        reject(new Error("Sender phone and message ID required"));
        return;
      }

      let settled = false;
      this.socket.emit("view_once_seen", { senderPhone, messageId }, (response) => {
        if (settled) return;
        settled = true;
        if (response?.success) {
          console.log("[SocketService] ✅ View-once seen notification sent:", messageId);
          resolve(response);
        } else {
          console.error("[SocketService] ❌ View-once seen failed:", response);
          reject(new Error(response?.error || "View-once seen notification failed"));
        }
      });
      setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error("View-once seen timeout"));
        }
      }, 10000);
    });
  }

  /**
   * Send an emoji reaction on a message
   * @param {string} recipientPhone - Recipient's phone number
   * @param {string} messageId - ID of the message to react to
   * @param {string} emoji - The emoji reaction
   * @returns {Promise<object>} Server response
   */
  async reactToMessage(recipientPhone, messageId, emoji) {
    return new Promise((resolve, reject) => {
      if (!this.isConnected) {
        reject(new Error("Not connected to server"));
        return;
      }
      if (!recipientPhone || !messageId || !emoji) {
        reject(new Error("Recipient phone, message ID, and emoji required"));
        return;
      }

      let settled = false;
      this.socket.emit("react_message", {
        to: recipientPhone,
        messageId,
        emoji,
        reactorPhone: this.phoneNumber,
      }, (response) => {
        if (settled) return;
        settled = true;
        if (response?.success) {
          console.log("[SocketService] ✅ Reaction sent:", emoji, "on", messageId);
          resolve(response);
        } else {
          console.error("[SocketService] ❌ Reaction failed:", response);
          reject(new Error(response?.error || "Reaction failed"));
        }
      });
      setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error("Reaction timeout"));
        }
      }, 10000);
    });
  }

  // ─── Group Chat Methods ──────────────────────────────────────────────

  /**
   * Create a new group on the server (which broadcasts to members)
   * @param {object} group - The complete group object with a members array
   * @returns {Promise<object>} Server response
   */
  async createGroup(group) {
    return new Promise((resolve, reject) => {
      if (!this.isConnected) {
        reject(new Error("Not connected to server"));
        return;
      }
      this.socket.emit("create_group", { group }, (response) => {
        if (response?.success) {
          console.log("[SocketService] ✅ Group creation broadcasted:", group.name);
          resolve(response);
        } else {
          console.error("[SocketService] ❌ Group creation failed:", response);
          reject(new Error(response?.error || "Group creation failed"));
        }
      });
      setTimeout(() => reject(new Error("Group creation timeout")), 5000);
    });
  }

  /**
   * Send a message to a group
   * @param {object} message - The message object
   * @param {Array} members - The array of members to broadcast to
   * @returns {Promise<object>} Server response
   */
  async sendGroupMessage(message, members) {
    return new Promise((resolve, reject) => {
      if (!this.isConnected) {
        reject(new Error("Not connected to server"));
        return;
      }
      this.socket.emit("send_group_message", { message, members }, (response) => {
        if (response?.success) {
          console.log("[SocketService] ✅ Group message sent:", message.id);
          resolve(response);
        } else {
          console.error("[SocketService] ❌ Group message failed:", response);
          reject(new Error(response?.error || "Group message failed"));
        }
      });
      setTimeout(() => reject(new Error("Group message timeout")), 30000);
    });
  }

  /**
   * Delete a message in a group
   * @param {string} groupId - ID of the group
   * @param {string} messageId - ID of the message to delete
   * @returns {Promise<object>} Server response
   */
  async deleteGroupMessage(groupId, messageId) {
    return new Promise((resolve, reject) => {
      if (!this.isConnected) {
        reject(new Error("Not connected to server"));
        return;
      }
      if (!groupId || !messageId) {
        reject(new Error("Group ID and Message ID required"));
        return;
      }
      this.socket.emit("delete_group_message", { groupId, messageId }, (response) => {
        if (response?.success) {
          console.log("[SocketService] ✅ Group message deletion sent:", messageId);
          resolve(response);
        } else {
          console.error("[SocketService] ❌ Group message delete failed:", response);
          reject(new Error(response?.error || "Group message delete failed"));
        }
      });
      setTimeout(() => reject(new Error("Group message delete timeout")), 5000);
    });
  }

  /**
   * Update group members and broadcast
   * @param {object} group - The updated group object
   * @returns {Promise<object>} Server response
   */
  async updateGroupMembers(group) {
    return new Promise((resolve, reject) => {
      if (!this.isConnected) {
        reject(new Error("Not connected to server"));
        return;
      }
      this.socket.emit("update_group_members", { group }, (response) => {
        if (response?.success) {
          console.log("[SocketService] ✅ Group members updated:", group.name);
          resolve(response);
        } else {
          console.error("[SocketService] ❌ Group update failed:", response);
          reject(new Error(response?.error || "Group update failed"));
        }
      });
      setTimeout(() => reject(new Error("Group update timeout")), 5000);
    });
  }

  /**
   * Leave a group
   * @param {string} groupId 
   * @param {string} phoneNumber 
   * @returns {Promise<object>}
   */
  async leaveGroup(groupId, phoneNumber) {
    return new Promise((resolve, reject) => {
      if (!this.isConnected) {
        reject(new Error("Not connected to server"));
        return;
      }
      this.socket.emit("leave_group", { groupId, phoneNumber }, (response) => {
        if (response?.success) {
          console.log("[SocketService] ✅ Leave group request sent:", groupId);
          resolve(response);
        } else {
          console.error("[SocketService] ❌ Leave group failed:", response);
          reject(new Error(response?.error || "Leave group failed"));
        }
      });
      setTimeout(() => reject(new Error("Leave group timeout")), 5000);
    });
  }

  /**
   * Delete a group
   * @param {string} groupId 
   * @param {string} adminPhone 
   * @returns {Promise<object>}
   */
  async deleteGroup(groupId, adminPhone) {
    return new Promise((resolve, reject) => {
      if (!this.isConnected) {
        reject(new Error("Not connected to server"));
        return;
      }
      this.socket.emit("delete_group", { groupId, adminPhone }, (response) => {
        if (response?.success) {
          console.log("[SocketService] ✅ Delete group request sent:", groupId);
          resolve(response);
        } else {
          console.error("[SocketService] ❌ Delete group failed:", response);
          reject(new Error(response?.error || "Delete group failed"));
        }
      });
      setTimeout(() => reject(new Error("Delete group timeout")), 5000);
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
