/**
 * Presence Manager - User Online/Offline Status Tracking
 *
 * Handles:
 * - Online/offline status tracking per user
 * - Presence caching and updates
 * - Last seen timestamps
 * - Presence history
 * - Presence state restoration after reconnection
 */

class PresenceManager {
  constructor() {
    this.userPresence = new Map(); // userId → presence info
    this.presenceHistory = new Map(); // userId → [presence events]
    this.listeners = {}; // event → Set of callbacks
    this.maxHistorySize = 100; // Max presence events per user
  }

  /**
   * Set user online
   * @param {string} userId - User ID
   * @param {object} metadata - Additional metadata
   * @returns {object} Presence info
   */
  setUserOnline(userId, metadata = {}) {
    if (!userId) return null;

    const presenceInfo = {
      userId,
      isOnline: true,
      lastSeenAt: new Date().toISOString(),
      lastOnlineAt: new Date().toISOString(),
      metadata: { ...metadata },
    };

    this.userPresence.set(userId, presenceInfo);
    this._addToHistory(userId, {
      status: "online",
      timestamp: presenceInfo.lastSeenAt,
      metadata,
    });

    console.log(`[PresenceManager] User online: ${userId}`);
    this.emit("user_online", { userId, presenceInfo });

    return presenceInfo;
  }

  /**
   * Set user offline
   * @param {string} userId - User ID
   * @returns {object} Presence info
   */
  setUserOffline(userId) {
    if (!userId) return null;

    const existing = this.userPresence.get(userId) || {};
    const presenceInfo = {
      userId,
      isOnline: false,
      lastSeenAt: new Date().toISOString(),
      lastOnlineAt: existing.lastOnlineAt || new Date().toISOString(),
      metadata: existing.metadata || {},
    };

    this.userPresence.set(userId, presenceInfo);
    this._addToHistory(userId, {
      status: "offline",
      timestamp: presenceInfo.lastSeenAt,
    });

    console.log(`[PresenceManager] User offline: ${userId}`);
    this.emit("user_offline", { userId, presenceInfo });

    return presenceInfo;
  }

  /**
   * Get presence info for a user
   * @param {string} userId - User ID
   * @returns {object|null} Presence info or null
   */
  getPresence(userId) {
    return this.userPresence.get(userId) || null;
  }

  /**
   * Check if user is online
   * @param {string} userId - User ID
   * @returns {boolean} True if online
   */
  isUserOnline(userId) {
    const presence = this.userPresence.get(userId);
    return presence?.isOnline || false;
  }

  /**
   * Get all online users
   * @param {Array<string>|null} userIds - Optional list of user IDs to filter
   * @returns {Array} Array of online user IDs
   */
  getOnlineUsers(userIds = null) {
    let users = Array.from(this.userPresence.values())
      .filter((p) => p.isOnline)
      .map((p) => p.userId);

    if (userIds && Array.isArray(userIds)) {
      users = users.filter((uid) => userIds.includes(uid));
    }

    return users;
  }

  /**
   * Get user's last seen time
   * @param {string} userId - User ID
   * @returns {string|null} ISO timestamp or null
   */
  getLastSeen(userId) {
    const presence = this.userPresence.get(userId);
    return presence?.lastSeenAt || null;
  }

  /**
   * Get time ago string for last seen
   * @param {string} userId - User ID
   * @returns {string} Human-readable time (e.g., "2 minutes ago")
   */
  getLastSeenText(userId) {
    const lastSeen = this.getLastSeen(userId);
    if (!lastSeen) return "never";

    const now = new Date();
    const then = new Date(lastSeen);
    const diffMs = now - then;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffMins < 1) return "just now";
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 30) return `${diffDays}d ago`;

    return then.toLocaleDateString();
  }

  /**
   * Batch update presence for multiple users
   * @param {Array} presenceUpdates - Array of { userId, isOnline, metadata }
   */
  batchUpdate(presenceUpdates) {
    if (!Array.isArray(presenceUpdates)) {
      console.warn("[PresenceManager] Invalid batch update input");
      return;
    }

    presenceUpdates.forEach(({ userId, isOnline, metadata }) => {
      if (isOnline) {
        this.setUserOnline(userId, metadata);
      } else {
        this.setUserOffline(userId);
      }
    });

    console.log(
      `[PresenceManager] Batch updated ${presenceUpdates.length} users`,
    );
  }

  /**
   * Get presence history for a user
   * @param {string} userId - User ID
   * @param {number} limit - Max events to return
   * @returns {Array} Presence history
   */
  getPresenceHistory(userId, limit = 20) {
    const history = this.presenceHistory.get(userId) || [];
    return history.slice(-limit);
  }

  /**
   * Get presence statistics
   * @returns {object} Stats object
   */
  getStats() {
    const online = this.getOnlineUsers().length;
    const total = this.userPresence.size;

    return {
      onlineCount: online,
      totalTracked: total,
      offlineCount: total - online,
      onlinePercentage: total > 0 ? Math.round((online / total) * 100) : 0,
    };
  }

  /**
   * Determine presence status indicator
   * @param {string} userId - User ID
   * @returns {string} Status: 'online', 'offline', 'away', 'unknown'
   */
  getUserStatus(userId) {
    const presence = this.userPresence.get(userId);
    if (!presence) return "unknown";

    if (presence.isOnline) return "online";

    // Check if offline for more than 5 minutes
    const lastSeen = new Date(presence.lastSeenAt);
    const now = new Date();
    const diffMins = (now - lastSeen) / 60000;

    if (diffMins > 5) return "offline";

    return "away";
  }

  /**
   * Subscribe to presence events
   * @param {string} event - Event name (user_online, user_offline, etc)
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
   * Emit presence event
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
            `[PresenceManager] Listener error for ${event}:`,
            error,
          );
        }
      });
    }
  }

  /**
   * Clear all presence data
   */
  clear() {
    this.userPresence.clear();
    this.presenceHistory.clear();
    console.log("[PresenceManager] Cleared all presence data");
  }

  /**
   * Export current presence state
   * @returns {object} Serializable presence state
   */
  exportState() {
    const state = {};
    this.userPresence.forEach((presence, userId) => {
      state[userId] = {
        userId: presence.userId,
        isOnline: presence.isOnline,
        lastSeenAt: presence.lastSeenAt,
        lastOnlineAt: presence.lastOnlineAt,
        metadata: presence.metadata,
      };
    });
    return state;
  }

  /**
   * Import presence state (e.g., after reconnection)
   * @param {object} state - Presence state object
   */
  importState(state) {
    if (!state || typeof state !== "object") {
      console.warn("[PresenceManager] Invalid state import");
      return;
    }

    Object.values(state).forEach((presence) => {
      if (presence.userId) {
        this.userPresence.set(presence.userId, presence);
      }
    });

    console.log("[PresenceManager] State imported");
  }

  // ─── Private Helper Methods ────────────────────────────────────────────

  /**
   * Add event to presence history
   * @private
   * @param {string} userId - User ID
   * @param {object} event - Event object
   */
  _addToHistory(userId, event) {
    if (!this.presenceHistory.has(userId)) {
      this.presenceHistory.set(userId, []);
    }

    const history = this.presenceHistory.get(userId);
    history.push(event);

    // Limit history size
    if (history.length > this.maxHistorySize) {
      history.shift();
    }
  }
}

export default new PresenceManager();
