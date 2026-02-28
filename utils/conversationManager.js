/**
 * Conversation Manager - Multi-Conversation State Management
 *
 * Handles:
 * - Multiple conversation threads (one per receiverId)
 * - Message buffering and sorting per conversation
 * - Conversation metadata (participants, created date, last activity)
 * - Conversation switching and navigation
 * - Message pagination and history
 */

class ConversationManager {
  constructor() {
    this.conversations = new Map(); // conversationId → conversation object
    this.activeConversationId = null;
    this.listeners = {}; // event → Set of callbacks
  }

  /**
   * Create or get conversation
   * @param {string} conversationId - ID of conversation (userId_receiverId pair)
   * @param {object} participantInfo - Info about the other participant
   * @returns {object} Conversation object
   */
  getOrCreateConversation(conversationId, participantInfo = {}) {
    if (!this.conversations.has(conversationId)) {
      const [senderId, receiverId] = conversationId.split("_");

      this.conversations.set(conversationId, {
        id: conversationId,
        senderId,
        receiverId,
        messages: [],
        isLoading: false,
        hasMore: true,
        lastLoadedIndex: 0,
        createdAt: new Date().toISOString(),
        lastActivityAt: new Date().toISOString(),
        participantInfo: {
          userId: receiverId,
          ...participantInfo,
        },
        metadata: {
          unreadCount: 0,
          typingUsers: new Set(),
          onlineUsers: new Set(),
          deliveryStatus: new Map(), // messageId → status
        },
      });

      console.log(
        `[ConversationManager] Created conversation: ${conversationId}`,
      );
      this.emit("conversation_created", { conversationId });
    }

    return this.conversations.get(conversationId);
  }

  /**
   * Add message to conversation
   * @param {string} conversationId - Conversation ID
   * @param {object} message - Message object
   * @returns {boolean} Success status
   */
  addMessage(conversationId, message) {
    const conversation = this.conversations.get(conversationId);
    if (!conversation) {
      console.warn(
        `[ConversationManager] Conversation not found: ${conversationId}`,
      );
      return false;
    }

    // Check for duplicates
    const exists = conversation.messages.some((m) => m.id === message.id);
    if (exists) {
      console.log(
        `[ConversationManager] Duplicate message ignored: ${message.id}`,
      );
      return false;
    }

    // Add message
    conversation.messages.push(message);

    // Update last activity
    conversation.lastActivityAt = new Date().toISOString();

    // Update delivery status if provided
    if (message.deliveryStatus) {
      conversation.metadata.deliveryStatus.set(
        message.id,
        message.deliveryStatus,
      );
    }

    console.log(
      `[ConversationManager] Added message to ${conversationId}: ${message.id}`,
    );
    this.emit("message_added", { conversationId, message });

    return true;
  }

  /**
   * Update message delivery status
   * @param {string} conversationId - Conversation ID
   * @param {string} messageId - Message ID
   * @param {string} status - new status (sending, sent, delivered, failed, pending)
   */
  updateMessageStatus(conversationId, messageId, status) {
    const conversation = this.conversations.get(conversationId);
    if (!conversation) return;

    const message = conversation.messages.find((m) => m.id === messageId);
    if (message) {
      message.deliveryStatus = status;
      conversation.metadata.deliveryStatus.set(messageId, status);

      console.log(
        `[ConversationManager] Message ${messageId} status updated to: ${status}`,
      );
      this.emit("message_status_updated", {
        conversationId,
        messageId,
        status,
      });
    }
  }

  /**
   * Get all messages in conversation
   * @param {string} conversationId - Conversation ID
   * @returns {Array} Messages sorted by timestamp
   */
  getMessages(conversationId, limit = null) {
    const conversation = this.conversations.get(conversationId);
    if (!conversation) return [];

    let messages = [...conversation.messages];

    // Sort by timestamp
    messages.sort(
      (a, b) =>
        new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
    );

    // Apply limit
    if (limit) {
      messages = messages.slice(-limit);
    }

    return messages;
  }

  /**
   * Get conversations list
   * @param {boolean} onlyActive - Only return active conversations (with messages)
   * @returns {Array} Array of conversation IDs
   */
  getConversations(onlyActive = false) {
    let convs = Array.from(this.conversations.values());

    if (onlyActive) {
      convs = convs.filter((c) => c.messages.length > 0);
    }

    // Sort by last activity
    convs.sort(
      (a, b) =>
        new Date(b.lastActivityAt).getTime() -
        new Date(a.lastActivityAt).getTime(),
    );

    return convs.map((c) => ({
      id: c.id,
      receiverId: c.receiverId,
      participantInfo: c.participantInfo,
      lastActivityAt: c.lastActivityAt,
      messageCount: c.messages.length,
      unreadCount: c.metadata.unreadCount,
    }));
  }

  /**
   * Set active conversation
   * @param {string} conversationId - Conversation ID
   */
  setActiveConversation(conversationId) {
    if (this.activeConversationId === conversationId) {
      return;
    }

    this.activeConversationId = conversationId;
    console.log(
      `[ConversationManager] Active conversation set: ${conversationId}`,
    );
    this.emit("active_conversation_changed", { conversationId });
  }

  /**
   * Get active conversation
   * @returns {string|null} Active conversation ID or null
   */
  getActiveConversation() {
    return this.activeConversationId;
  }

  /**
   * Mark conversation messages as read
   * @param {string} conversationId - Conversation ID
   */
  markAsRead(conversationId) {
    const conversation = this.conversations.get(conversationId);
    if (conversation) {
      conversation.metadata.unreadCount = 0;
      this.emit("conversation_read", { conversationId });
    }
  }

  /**
   * Update user typing status in conversation
   * @param {string} conversationId - Conversation ID
   * @param {string} userId - User who is typing
   * @param {boolean} isTyping - Whether user is typing
   */
  setUserTyping(conversationId, userId, isTyping = true) {
    const conversation = this.conversations.get(conversationId);
    if (!conversation) return;

    if (isTyping) {
      conversation.metadata.typingUsers.add(userId);
    } else {
      conversation.metadata.typingUsers.delete(userId);
    }

    this.emit("user_typing_updated", { conversationId, userId, isTyping });
  }

  /**
   * Update user online status in conversation
   * @param {string} conversationId - Conversation ID
   * @param {string} userId - User ID
   * @param {boolean} isOnline - Whether user is online
   */
  setUserOnlineStatus(conversationId, userId, isOnline = true) {
    const conversation = this.conversations.get(conversationId);
    if (!conversation) return;

    if (isOnline) {
      conversation.metadata.onlineUsers.add(userId);
    } else {
      conversation.metadata.onlineUsers.delete(userId);
    }

    this.emit("user_online_status_updated", {
      conversationId,
      userId,
      isOnline,
    });
  }

  /**
   * Get unread message count
   * @param {string|null} conversationId - Specific conversation or all
   * @returns {number} Unread message count
   */
  getUnreadCount(conversationId = null) {
    if (conversationId) {
      const conversation = this.conversations.get(conversationId);
      return conversation?.metadata.unreadCount || 0;
    }

    // Total across all conversations
    let total = 0;
    this.conversations.forEach((conv) => {
      total += conv.metadata.unreadCount;
    });
    return total;
  }

  /**
   * Check if user is typing in conversation
   * @param {string} conversationId - Conversation ID
   * @returns {boolean} True if any user is typing
   */
  hasUserTyping(conversationId) {
    const conversation = this.conversations.get(conversationId);
    return conversation && conversation.metadata.typingUsers.size > 0;
  }

  /**
   * Get typing users in conversation
   * @param {string} conversationId - Conversation ID
   * @returns {Array} List of typing user IDs
   */
  getTypingUsers(conversationId) {
    const conversation = this.conversations.get(conversationId);
    if (!conversation) return [];
    return Array.from(conversation.metadata.typingUsers);
  }

  /**
   * Delete conversation
   * @param {string} conversationId - Conversation ID
   */
  deleteConversation(conversationId) {
    this.conversations.delete(conversationId);
    if (this.activeConversationId === conversationId) {
      this.activeConversationId = null;
    }
    console.log(
      `[ConversationManager] Conversation deleted: ${conversationId}`,
    );
    this.emit("conversation_deleted", { conversationId });
  }

  /**
   * Clear all conversations
   */
  clearAll() {
    this.conversations.clear();
    this.activeConversationId = null;
    console.log("[ConversationManager] All conversations cleared");
    this.emit("all_cleared");
  }

  /**
   * Subscribe to event
   * @param {string} event - Event name
   * @param {function} callback - Callback function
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
            `[ConversationManager] Listener error for ${event}:`,
            error,
          );
        }
      });
    }
  }

  /**
   * Get conversation statistics
   * @returns {object} Stats object
   */
  getStats() {
    let totalMessages = 0;
    let totalUnread = 0;

    this.conversations.forEach((conv) => {
      totalMessages += conv.messages.length;
      totalUnread += conv.metadata.unreadCount;
    });

    return {
      conversationCount: this.conversations.size,
      totalMessages,
      totalUnread,
      activeConversation: this.activeConversationId,
    };
  }
}

export default new ConversationManager();
