/**
 * messageService.js
 * Phone-Number Based Message Persistence (AsyncStorage)
 *
 * Stores:
 * - messages:phone → All messages from/to a phone contact
 * - pending:phone → Messages waiting to be sent
 * - messageHistory → List of all phone contacts we've messaged
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import { cacheMessageMedia } from "./mediaCache";

const KEYS = {
  messages: (phoneNumber) => `messages:${phoneNumber}`,
  pending: (phoneNumber) => `pending:${phoneNumber}`,
  messageHistory: "@message_history", // List of all phone numbers we've chatted with
  offlineQueue: "@offline_queue", // Queue of unsent messages
};

class MessageService {
  /**
   * Save a message to local storage
   * @param {object} message - Message with: id, from, to, text, timestamp, isSent, etc
   */
  async saveMessage(message) {
    try {
      // Determine which phone number to use as the contact key
      // For sent messages, use the recipient (to)
      // For received messages, use the sender (from)
      let contactPhone;

      if (message.isSent) {
        // Sent message - store under recipient
        contactPhone = message.to || message.from;
      } else {
        // Received message - store under sender
        contactPhone = message.from || message.to;
      }

      if (!contactPhone) {
        console.warn("[MessageService] No phone in message", message);
        return false;
      }

      console.log(
        `[MessageService] Saving message for contact: ${contactPhone}`,
        {
          isSent: message.isSent,
          from: message.from,
          to: message.to,
        },
      );

      // Extract raw heavy base64 strings into physical on-device file blobs
      const cachedMessage = await cacheMessageMedia(message);

      // Load existing messages safely (purging 2MB+ crashed rows dynamically)
      let raw = null;
      try {
        raw = await AsyncStorage.getItem(KEYS.messages(contactPhone));
      } catch (e) {
        console.warn("[MessageService] Corrupted DB Row detected, purging history:", e);
        await AsyncStorage.removeItem(KEYS.messages(contactPhone));
      }
      const messages = raw ? JSON.parse(raw) : [];

      // Standardize timestamp and deduplicate by ID
      const timestamp = cachedMessage.timestamp || cachedMessage.createdAt || Date.now();
      const normalizedTimestamp = typeof timestamp === 'string' ? new Date(timestamp).getTime() : timestamp;

      const finalMessage = { ...cachedMessage, timestamp: normalizedTimestamp };
      const existingIndex = messages.findIndex((m) => m.id === finalMessage.id);

      if (existingIndex >= 0) {
        messages[existingIndex] = { ...messages[existingIndex], ...finalMessage };
      } else {
        messages.push(finalMessage);
      }

      // Keep only last 500 messages
      const trimmed = messages.slice(-500);

      // Save
      await AsyncStorage.setItem(
        KEYS.messages(contactPhone),
        JSON.stringify(trimmed),
      );

      // Add to history
      await this.addToHistory(contactPhone);

      return true;
    } catch (err) {
      console.error("[MessageService] saveMessage error:", err);
      return false;
    }
  }

  /**
   * Get messages with a contact
   * @param {string} phoneNumber - Contact phone number
   * @param {number} limit - Max messages to return
   */
  async getMessages(phoneNumber, limit = 50) {
    try {
      let raw = null;
      try {
        raw = await AsyncStorage.getItem(KEYS.messages(phoneNumber));
      } catch (e) {
        console.warn("[MessageService] Corrupted DB Row detected, purging history:", e);
        await AsyncStorage.removeItem(KEYS.messages(phoneNumber));
      }
      if (!raw) return [];
      const all = JSON.parse(raw);
      return all.slice(-limit);
    } catch (err) {
      console.error("[MessageService] getMessages error:", err);
      return [];
    }
  }

  /**
   * Mark a message as sent (remove from pending)
   * @param {string} messageId
   */
  async markMessageAsSent(messageId) {
    try {
      // Find and remove from all pending queues
      const queue = await this.getPendingMessages();
      const filtered = queue.filter((m) => m.id !== messageId);
      await AsyncStorage.setItem(KEYS.offlineQueue, JSON.stringify(filtered));
      return true;
    } catch (err) {
      console.error("[MessageService] markMessageAsSent error:", err);
      return false;
    }
  }

  /**
   * Mark a message as pending (waiting to send)
   * @param {string} messageId
   */
  async markMessageAsPending(messageId) {
    try {
      // Message already stored in pending, just ensure it's there
      return true;
    } catch (err) {
      console.error("[MessageService] markMessageAsPending error:", err);
      return false;
    }
  }

  /**
   * Get all pending messages
   */
  async getPendingMessages() {
    try {
      const raw = await AsyncStorage.getItem(KEYS.offlineQueue);
      return raw ? JSON.parse(raw) : [];
    } catch (err) {
      console.error("[MessageService] getPendingMessages error:", err);
      return [];
    }
  }

  /**
   * Add a message to pending queue
   */
  async addToPendingQueue(message) {
    try {
      const queue = await this.getPendingMessages();
      if (!queue.find((m) => m.id === message.id)) {
        queue.push(message);
        await AsyncStorage.setItem(KEYS.offlineQueue, JSON.stringify(queue));
      }
      return true;
    } catch (err) {
      console.error("[MessageService] addToPendingQueue error:", err);
      return false;
    }
  }

  /**
   * Add phone to message history
   */
  async addToHistory(phoneNumber) {
    try {
      const raw = await AsyncStorage.getItem(KEYS.messageHistory);
      const history = raw ? JSON.parse(raw) : [];
      if (!history.includes(phoneNumber)) {
        history.push(phoneNumber);
        await AsyncStorage.setItem(
          KEYS.messageHistory,
          JSON.stringify(history),
        );
      }
      return true;
    } catch (err) {
      console.error("[MessageService] addToHistory error:", err);
      return false;
    }
  }

  /**
   * Get message history (all phones we've chatted with)
   */
  async getMessageHistory() {
    try {
      const raw = await AsyncStorage.getItem(KEYS.messageHistory);
      return raw ? JSON.parse(raw) : [];
    } catch (err) {
      console.error("[MessageService] getMessageHistory error:", err);
      return [];
    }
  }

  /**
   * Clear all messages for a contact
   */
  async clearChat(phoneNumber) {
    try {
      await AsyncStorage.removeItem(KEYS.messages(phoneNumber));
      return true;
    } catch (err) {
      console.error("[MessageService] clearChat error:", err);
      return false;
    }
  }

  /**
   * Update a message
   */
  async updateMessage(phoneNumber, messageId, updates) {
    try {
      const raw = await AsyncStorage.getItem(KEYS.messages(phoneNumber));
      if (!raw) return false;
      const messages = JSON.parse(raw);
      const idx = messages.findIndex((m) => m.id === messageId);
      if (idx < 0) return false;
      messages[idx] = { ...messages[idx], ...updates };
      await AsyncStorage.setItem(
        KEYS.messages(phoneNumber),
        JSON.stringify(messages),
      );
      return true;
    } catch (err) {
      console.error("[MessageService] updateMessage error:", err);
      return false;
    }
  }

  /**
   * Delete a message
   */
  async deleteMessage(phoneNumber, messageId) {
    try {
      const raw = await AsyncStorage.getItem(KEYS.messages(phoneNumber));
      if (!raw) return false;
      const messages = JSON.parse(raw);
      const updatedMessages = messages.filter((m) => m.id !== messageId);
      await AsyncStorage.setItem(
        KEYS.messages(phoneNumber),
        JSON.stringify(updatedMessages),
      );
      return true;
    } catch (err) {
      console.error("[MessageService] deleteMessage error:", err);
      return false;
    }
  }
}

export default new MessageService();
