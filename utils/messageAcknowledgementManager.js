/**
 * Message Acknowledgement Utility
 *
 * Handles:
 * - Message ID deduplication
 * - Acknowledgement tracking
 * - Delivery status management
 * - Retry logic for failed acknowledgements
 * - Message ID generation and validation
 */

class MessageAcknowledgementManager {
  constructor() {
    this.acknowledgedMessageIds = new Set(); // Track acknowledged messages
    this.pendingAcknowledgements = new Map(); // messageId → timeout
    this.messageIdMap = new Map(); // clientMessageId → serverMessageId
    this.deliveryStatusMap = new Map(); // messageId → status
  }

  /**
   * Generate unique message ID
   * @returns {string} UUID-like message ID
   */
  generateMessageId() {
    return `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Register a sent message
   * @param {string} messageId - Message ID from client
   * @param {string} conversationId - Conversation ID
   * @returns {object} Registered message info
   */
  registerMessage(messageId, conversationId) {
    if (!messageId || !conversationId) {
      throw new Error("messageId and conversationId are required");
    }

    // Initialize delivery status
    this.deliveryStatusMap.set(messageId, "sending");

    console.log(
      `[MessageAckMgr] Registered message: ${messageId} in conv ${conversationId}`,
    );

    return {
      messageId,
      conversationId,
      status: "sending",
      registeredAt: new Date().toISOString(),
    };
  }

  /**
   * Mark message as sent (server received it)
   * @param {string} messageId - Message ID
   * @param {boolean} delivered - Whether it was delivered to receiver
   */
  markAsSent(messageId, delivered = false) {
    const status = delivered ? "sent" : "pending";
    this.deliveryStatusMap.set(messageId, status);

    console.log(
      `[MessageAckMgr] Message marked as sent: ${messageId} (delivered: ${delivered})`,
    );

    return {
      messageId,
      status,
      markedAt: new Date().toISOString(),
    };
  }

  /**
   * Mark message as delivered (receiver got it)
   * @param {string} messageId - Message ID
   * @param {string} acknowledgedAt - Timestamp of acknowledgement
   */
  markAsDelivered(messageId, acknowledgedAt = null) {
    // Check for duplicate acknowledgement
    if (this.acknowledgedMessageIds.has(messageId)) {
      console.log(
        `[MessageAckMgr] Duplicate acknowledgement ignored: ${messageId}`,
      );
      return {
        messageId,
        status: "delivered",
        isDuplicate: true,
      };
    }

    // Mark as acknowledged
    this.acknowledgedMessageIds.add(messageId);
    this.deliveryStatusMap.set(messageId, "delivered");

    // Clear any pending acknowledgement timeout
    if (this.pendingAcknowledgements.has(messageId)) {
      clearTimeout(this.pendingAcknowledgements.get(messageId));
      this.pendingAcknowledgements.delete(messageId);
    }

    console.log(`[MessageAckMgr] Message delivered: ${messageId}`);

    return {
      messageId,
      status: "delivered",
      acknowledgedAt: acknowledgedAt || new Date().toISOString(),
      isDuplicate: false,
    };
  }

  /**
   * Mark message as failed
   * @param {string} messageId - Message ID
   * @param {string} error - Error message
   */
  markAsFailed(messageId, error = null) {
    this.deliveryStatusMap.set(messageId, "failed");

    console.log(`[MessageAckMgr] Message failed: ${messageId}`);

    return {
      messageId,
      status: "failed",
      error: error || "Unknown error",
      failedAt: new Date().toISOString(),
    };
  }

  /**
   * Get delivery status of a message
   * @param {string} messageId - Message ID
   * @returns {string|null} Status or null if not found
   */
  getDeliveryStatus(messageId) {
    return this.deliveryStatusMap.get(messageId) || null;
  }

  /**
   * Check if message was acknowledged
   * @param {string} messageId - Message ID
   * @returns {boolean} True if acknowledged
   */
  isAcknowledged(messageId) {
    return this.acknowledgedMessageIds.has(messageId);
  }

  /**
   * Check if message ID is valid format
   * @param {string} messageId - Message ID to validate
   * @returns {boolean} True if valid
   */
  isValidMessageId(messageId) {
    if (!messageId || typeof messageId !== "string") {
      return false;
    }

    // Check for our format: msg_timestamp_random
    const pattern = /^msg_\d+_[a-z0-9]+$/i;
    return pattern.test(messageId);
  }

  /**
   * Register pending acknowledgement (for retry logic)
   * @param {string} messageId - Message ID
   * @param {function} retryCallback - Function to call if ack times out
   * @param {number} timeout - Timeout in ms (default 30s)
   */
  registerPendingAcknowledgement(messageId, retryCallback, timeout = 30000) {
    // Clear any existing timeout
    if (this.pendingAcknowledgements.has(messageId)) {
      clearTimeout(this.pendingAcknowledgements.get(messageId));
    }

    // Set new timeout
    const timeoutId = setTimeout(() => {
      console.warn(`[MessageAckMgr] Acknowledgement timeout for: ${messageId}`);

      if (typeof retryCallback === "function") {
        retryCallback();
      }

      this.pendingAcknowledgements.delete(messageId);
    }, timeout);

    this.pendingAcknowledgements.set(messageId, timeoutId);

    console.log(
      `[MessageAckMgr] Pending ack registered for: ${messageId} (timeout: ${timeout}ms)`,
    );
  }

  /**
   * Get all pending acknowledgements
   * @returns {Array} Array of message IDs awaiting acknowledgement
   */
  getPendingAcknowledgements() {
    return Array.from(this.pendingAcknowledgements.keys());
  }

  /**
   * Batch acknowledge messages
   * @param {Array} messageIds - Array of message IDs to acknowledge
   * @returns {object} Acknowledgement result
   */
  batchAcknowledge(messageIds) {
    const results = {
      successful: [],
      duplicates: [],
      failed: [],
    };

    if (!Array.isArray(messageIds)) {
      console.warn("[MessageAckMgr] batchAcknowledge: invalid input");
      return results;
    }

    messageIds.forEach((messageId) => {
      if (this.acknowledgedMessageIds.has(messageId)) {
        results.duplicates.push(messageId);
      } else {
        try {
          this.markAsDelivered(messageId);
          results.successful.push(messageId);
        } catch (error) {
          results.failed.push({ messageId, error: error.message });
        }
      }
    });

    console.log(
      `[MessageAckMgr] Batch acknowledged: ${results.successful.length} successful, ${results.duplicates.length} duplicates, ${results.failed.length} failed`,
    );

    return results;
  }

  /**
   * Get statistics
   * @returns {object} Stats object
   */
  getStats() {
    return {
      totalAcknowledged: this.acknowledgedMessageIds.size,
      pendingAcknowledgements: this.pendingAcknowledgements.size,
      trackedMessages: this.deliveryStatusMap.size,
      statusBreakdown: this._getStatusBreakdown(),
    };
  }

  /**
   * Get breakdown of message statuses
   * @private
   * @returns {object} Status counts
   */
  _getStatusBreakdown() {
    const breakdown = {
      sending: 0,
      sent: 0,
      pending: 0,
      delivered: 0,
      failed: 0,
    };

    this.deliveryStatusMap.forEach((status) => {
      if (breakdown.hasOwnProperty(status)) {
        breakdown[status]++;
      }
    });

    return breakdown;
  }

  /**
   * Clear acknowledgement data (e.g., on logout)
   */
  clear() {
    this.acknowledgedMessageIds.clear();

    // Clear pending timeouts
    this.pendingAcknowledgements.forEach((timeoutId) => {
      clearTimeout(timeoutId);
    });
    this.pendingAcknowledgements.clear();

    this.messageIdMap.clear();
    this.deliveryStatusMap.clear();

    console.log("[MessageAckMgr] Cleared all acknowledgement data");
  }
}

export default new MessageAcknowledgementManager();
