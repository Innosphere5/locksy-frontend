/**
 * Message Service V2 - Conversation-Based Message Storage
 *
 * Uses AsyncStorage to persist:
 * - Messages per conversation (conversationId → messages[])
 * - Pending messages (messages awaiting delivery)
 * - Conversation metadata (participants, dates, etc)
 * - Message read status
 *
 * Storage Keys:
 * - chat:conversation:{conversationId} → messages
 * - chat:pending → pending messages
 * - chat:conversations → conversation list
 * - chat:meta:{conversationId} → conversation metadata
 */

import AsyncStorage from "@react-native-async-storage/async-storage";

const STORAGE_KEYS = {
  conversation: (conversationId) => `chat:conversation:${conversationId}`,
  conversationMeta: (conversationId) => `chat:meta:${conversationId}`,
  allConversations: "@chat:conversations",
  pendingMessages: "@chat:pending",
  readMessages: (conversationId) => `chat:read:${conversationId}`,
};

class MessageServiceV2 {
  constructor() {
    this.messageCache = new Map(); // conversationId → messages[]
    this.cacheVersion = new Map(); // conversationId → version
    this.maxMessagesPerConversation = 500; // Limit messages stored
  }

  // ─── Message Persistence ────────────────────────────────────────────────

  /**
   * Save a message to local storage
   * @param {object} message - Message object with id, text, senderId, receiverId, etc
   * @param {string} conversationId - Conversation ID
   * @returns {Promise<boolean>} Success
   */
  async saveMessage(message, conversationId) {
    try {
      if (!message?.id || !conversationId) {
        console.warn("[MessageServiceV2] Missing message id or conversationId");
        return false;
      }

      // Load existing messages
      const messages = await this._loadConversationMessages(conversationId);

      // Deduplicate by message ID
      const existingIndex = messages.findIndex((m) => m.id === message.id);
      if (existingIndex >= 0) {
        messages[existingIndex] = { ...messages[existingIndex], ...message };
      } else {
        messages.push(message);
      }

      // Trim if too many messages
      const trimmed = messages.slice(-this.maxMessagesPerConversation);

      // Save to storage
      const key = STORAGE_KEYS.conversation(conversationId);
      await AsyncStorage.setItem(key, JSON.stringify(trimmed));

      // Update cache
      this.messageCache.set(conversationId, trimmed);
      this._incrementCacheVersion(conversationId);

      // Add to conversation list
      await this._addToConversationList(conversationId);

      console.log(
        `[MessageServiceV2] Saved message to ${conversationId}: ${message.id}`,
      );
      return true;
    } catch (err) {
      console.error("[MessageServiceV2] saveMessage error:", err);
      return false;
    }
  }

  /**
   * Save multiple messages atomically
   * @param {Array} messages - Array of messages
   * @param {string} conversationId - Conversation ID
   * @returns {Promise<number>} Number of messages saved
   */
  async saveMessages(messages, conversationId) {
    try {
      if (!Array.isArray(messages) || messages.length === 0) {
        return 0;
      }

      // Load existing
      const existing = await this._loadConversationMessages(conversationId);

      // Merge and deduplicate
      const merged = [...existing];
      let addedCount = 0;

      messages.forEach((msg) => {
        const index = merged.findIndex((m) => m.id === msg.id);
        if (index >= 0) {
          merged[index] = { ...merged[index], ...msg };
        } else {
          merged.push(msg);
          addedCount++;
        }
      });

      // Trim
      const trimmed = merged.slice(-this.maxMessagesPerConversation);

      // Save
      const key = STORAGE_KEYS.conversation(conversationId);
      await AsyncStorage.setItem(key, JSON.stringify(trimmed));

      this.messageCache.set(conversationId, trimmed);
      this._incrementCacheVersion(conversationId);

      await this._addToConversationList(conversationId);

      console.log(
        `[MessageServiceV2] Saved ${addedCount} messages to ${conversationId}`,
      );
      return addedCount;
    } catch (err) {
      console.error("[MessageServiceV2] saveMessages error:", err);
      return 0;
    }
  }

  /**
   * Get all messages in a conversation
   * @param {string} conversationId - Conversation ID
   * @param {number} limit - Max messages to return
   * @returns {Promise<Array>} Messages array
   */
  async getMessages(conversationId, limit = null) {
    try {
      const messages = await this._loadConversationMessages(conversationId);

      if (limit && limit > 0) {
        return messages.slice(-limit);
      }

      return messages;
    } catch (err) {
      console.error("[MessageServiceV2] getMessages error:", err);
      return [];
    }
  }

  /**
   * Get message by ID
   * @param {string} messageId - Message ID
   * @param {string} conversationId - Conversation ID
   * @returns {Promise<object|null>} Message or null
   */
  async getMessage(messageId, conversationId) {
    try {
      const messages = await this._loadConversationMessages(conversationId);
      return messages.find((m) => m.id === messageId) || null;
    } catch (err) {
      console.error("[MessageServiceV2] getMessage error:", err);
      return null;
    }
  }

  /**
   * Update message (e.g., update delivery status)
   * @param {string} messageId - Message ID
   * @param {string} conversationId - Conversation ID
   * @param {object} updates - Fields to update
   * @returns {Promise<boolean>} Success
   */
  async updateMessage(messageId, conversationId, updates) {
    try {
      const messages = await this._loadConversationMessages(conversationId);
      const message = messages.find((m) => m.id === messageId);

      if (!message) {
        console.warn(`[MessageServiceV2] Message not found: ${messageId}`);
        return false;
      }

      Object.assign(message, updates);

      const key = STORAGE_KEYS.conversation(conversationId);
      await AsyncStorage.setItem(key, JSON.stringify(messages));

      this.messageCache.set(conversationId, messages);
      this._incrementCacheVersion(conversationId);

      console.log(`[MessageServiceV2] Updated message: ${messageId}`);
      return true;
    } catch (err) {
      console.error("[MessageServiceV2] updateMessage error:", err);
      return false;
    }
  }

  /**
   * Delete a message
   * @param {string} messageId - Message ID
   * @param {string} conversationId - Conversation ID
   * @returns {Promise<boolean>} Success
   */
  async deleteMessage(messageId, conversationId) {
    try {
      const messages = await this._loadConversationMessages(conversationId);
      const filtered = messages.filter((m) => m.id !== messageId);

      if (filtered.length === messages.length) {
        console.warn(
          `[MessageServiceV2] Message not found for deletion: ${messageId}`,
        );
        return false;
      }

      const key = STORAGE_KEYS.conversation(conversationId);
      await AsyncStorage.setItem(key, JSON.stringify(filtered));

      this.messageCache.set(conversationId, filtered);
      this._incrementCacheVersion(conversationId);

      console.log(`[MessageServiceV2] Deleted message: ${messageId}`);
      return true;
    } catch (err) {
      console.error("[MessageServiceV2] deleteMessage error:", err);
      return false;
    }
  }

  // ─── Pending Messages (Offline Queue) ──────────────────────────────────

  /**
   * Add message to pending queue
   * @param {object} message - Message object
   * @returns {Promise<boolean>} Success
   */
  async addPendingMessage(message) {
    try {
      if (!message?.id) {
        console.warn("[MessageServiceV2] Message missing ID");
        return false;
      }

      const pending = await this._loadPendingMessages();

      // Deduplicate
      const index = pending.findIndex((m) => m.id === message.id);
      if (index >= 0) {
        pending[index] = { ...pending[index], ...message };
      } else {
        pending.push({
          ...message,
          addedToPendingAt: new Date().toISOString(),
        });
      }

      await AsyncStorage.setItem(
        STORAGE_KEYS.pendingMessages,
        JSON.stringify(pending),
      );

      console.log(`[MessageServiceV2] Added to pending queue: ${message.id}`);
      return true;
    } catch (err) {
      console.error("[MessageServiceV2] addPendingMessage error:", err);
      return false;
    }
  }

  /**
   * Get all pending messages
   * @returns {Promise<Array>} Pending messages
   */
  async getPendingMessages() {
    try {
      return await this._loadPendingMessages();
    } catch (err) {
      console.error("[MessageServiceV2] getPendingMessages error:", err);
      return [];
    }
  }

  /**
   * Remove message from pending queue
   * @param {string} messageId - Message ID
   * @returns {Promise<boolean>} Success
   */
  async removePendingMessage(messageId) {
    try {
      const pending = await this._loadPendingMessages();
      const filtered = pending.filter((m) => m.id !== messageId);

      if (filtered.length === pending.length) {
        return false;
      }

      await AsyncStorage.setItem(
        STORAGE_KEYS.pendingMessages,
        JSON.stringify(filtered),
      );

      console.log(`[MessageServiceV2] Removed from pending: ${messageId}`);
      return true;
    } catch (err) {
      console.error("[MessageServiceV2] removePendingMessage error:", err);
      return false;
    }
  }

  /**
   * Clear all pending messages
   * @returns {Promise<boolean>} Success
   */
  async clearPendingMessages() {
    try {
      await AsyncStorage.removeItem(STORAGE_KEYS.pendingMessages);
      console.log("[MessageServiceV2] Cleared all pending messages");
      return true;
    } catch (err) {
      console.error("[MessageServiceV2] clearPendingMessages error:", err);
      return false;
    }
  }

  // ─── Conversation Management ───────────────────────────────────────────

  /**
   * Get list of all conversations
   * @returns {Promise<Array>} Conversation IDs
   */
  async getConversations() {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.allConversations);
      if (!raw) return [];

      const convs = JSON.parse(raw);
      return Array.isArray(convs) ? convs : [];
    } catch (err) {
      console.error("[MessageServiceV2] getConversations error:", err);
      return [];
    }
  }

  /**
   * Save conversation metadata
   * @param {string} conversationId - Conversation ID
   * @param {object} metadata - Metadata object
   * @returns {Promise<boolean>} Success
   */
  async saveConversationMetadata(conversationId, metadata) {
    try {
      const key = STORAGE_KEYS.conversationMeta(conversationId);
      await AsyncStorage.setItem(
        key,
        JSON.stringify({
          ...metadata,
          updatedAt: new Date().toISOString(),
        }),
      );

      await this._addToConversationList(conversationId);

      console.log(`[MessageServiceV2] Saved metadata for: ${conversationId}`);
      return true;
    } catch (err) {
      console.error("[MessageServiceV2] saveConversationMetadata error:", err);
      return false;
    }
  }

  /**
   * Delete entire conversation
   * @param {string} conversationId - Conversation ID
   * @returns {Promise<boolean>} Success
   */
  async deleteConversation(conversationId) {
    try {
      // Delete messages
      await AsyncStorage.removeItem(STORAGE_KEYS.conversation(conversationId));

      // Delete metadata
      await AsyncStorage.removeItem(
        STORAGE_KEYS.conversationMeta(conversationId),
      );

      // Delete read status
      await AsyncStorage.removeItem(STORAGE_KEYS.readMessages(conversationId));

      // Remove from list
      const convs = await this.getConversations();
      const filtered = convs.filter((c) => c !== conversationId);

      await AsyncStorage.setItem(
        STORAGE_KEYS.allConversations,
        JSON.stringify(filtered),
      );

      this.messageCache.delete(conversationId);
      this.cacheVersion.delete(conversationId);

      console.log(`[MessageServiceV2] Deleted conversation: ${conversationId}`);
      return true;
    } catch (err) {
      console.error("[MessageServiceV2] deleteConversation error:", err);
      return false;
    }
  }

  /**
   * Clear all data
   * @returns {Promise<boolean>} Success
   */
  async clearAll() {
    try {
      const convs = await this.getConversations();

      // Delete all conversations
      await Promise.all(
        convs.map((convId) =>
          AsyncStorage.removeItem(STORAGE_KEYS.conversation(convId)),
        ),
      );

      // Delete all metadata
      await Promise.all(
        convs.map((convId) =>
          AsyncStorage.removeItem(STORAGE_KEYS.conversationMeta(convId)),
        ),
      );

      // Delete pending and conversation list
      await AsyncStorage.removeItem(STORAGE_KEYS.pendingMessages);
      await AsyncStorage.removeItem(STORAGE_KEYS.allConversations);

      this.messageCache.clear();
      this.cacheVersion.clear();

      console.log("[MessageServiceV2] Cleared all message data");
      return true;
    } catch (err) {
      console.error("[MessageServiceV2] clearAll error:", err);
      return false;
    }
  }

  // ─── Private Helper Methods ────────────────────────────────────────────

  /**
   * Load messages for a conversation
   * @private
   */
  async _loadConversationMessages(conversationId) {
    try {
      // Check cache first
      if (this.messageCache.has(conversationId)) {
        return this.messageCache.get(conversationId);
      }

      // Load from storage
      const key = STORAGE_KEYS.conversation(conversationId);
      const raw = await AsyncStorage.getItem(key);

      if (!raw) {
        const empty = [];
        this.messageCache.set(conversationId, empty);
        this.cacheVersion.set(conversationId, 0);
        return empty;
      }

      const messages = JSON.parse(raw);
      this.messageCache.set(conversationId, messages);
      this.cacheVersion.set(conversationId, 0);

      return messages;
    } catch (err) {
      console.error("[MessageServiceV2] _loadConversationMessages error:", err);
      return [];
    }
  }

  /**
   * Load pending messages
   * @private
   */
  async _loadPendingMessages() {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.pendingMessages);
      if (!raw) return [];

      return JSON.parse(raw);
    } catch (err) {
      console.error("[MessageServiceV2] _loadPendingMessages error:", err);
      return [];
    }
  }

  /**
   * Add conversation to list
   * @private
   */
  async _addToConversationList(conversationId) {
    try {
      let convs = await this.getConversations();

      if (!convs.includes(conversationId)) {
        convs.push(conversationId);
        await AsyncStorage.setItem(
          STORAGE_KEYS.allConversations,
          JSON.stringify(convs),
        );
      }
    } catch (err) {
      console.error("[MessageServiceV2] _addToConversationList error:", err);
    }
  }

  /**
   * Increment cache version
   * @private
   */
  _incrementCacheVersion(conversationId) {
    const current = this.cacheVersion.get(conversationId) || 0;
    this.cacheVersion.set(conversationId, current + 1);
  }

  /**
   * Get cache statistics
   */
  getCacheStats() {
    let totalMessages = 0;
    this.messageCache.forEach((messages) => {
      totalMessages += messages.length;
    });

    return {
      cachedConversations: this.messageCache.size,
      totalCachedMessages: totalMessages,
      maxPerConversation: this.maxMessagesPerConversation,
    };
  }
}

export default new MessageServiceV2();
