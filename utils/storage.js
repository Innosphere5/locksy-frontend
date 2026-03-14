import AsyncStorage from "@react-native-async-storage/async-storage";

const STORAGE_KEYS = {
  GROUPS: "@secure_chat_groups",
  MESSAGES: "@secure_chat_messages",
};

/**
 * Storage utility for managing groups and messages
 */
class StorageService {
  /**
   * Get all groups from storage
   * @returns {Promise<Array>} Array of group objects
   */
  static async getGroups() {
    try {
      const groupsJson = await AsyncStorage.getItem(STORAGE_KEYS.GROUPS);
      return groupsJson ? JSON.parse(groupsJson) : [];
    } catch (error) {
      console.error("Error getting groups:", error);
      return [];
    }
  }

  /**
   * Save a new group
   * @param {Object} group - Group object to save
   * @returns {Promise<Object>} Saved group with ID
   */
  static async saveGroup(group) {
    try {
      const groups = await this.getGroups();
      const newGroup = {
        ...group,
        id: this.generateId(),
        createdAt: new Date().toISOString(),
        lastMessage: null,
        time: "Just now",
        unread: 0,
        encrypted: true,
      };
      groups.unshift(newGroup); // Add to beginning
      await AsyncStorage.setItem(STORAGE_KEYS.GROUPS, JSON.stringify(groups));
      return newGroup;
    } catch (error) {
      console.error("Error saving group:", error);
      throw error;
    }
  }

  /**
   * Update an existing group
   * @param {string} groupId - Group ID
   * @param {Object} updates - Fields to update
   * @returns {Promise<Object>} Updated group
   */
  static async updateGroup(groupId, updates) {
    try {
      const groups = await this.getGroups();
      const groupIndex = groups.findIndex((g) => g.id === groupId);

      if (groupIndex === -1) {
        console.warn(`[StorageService] Group ${groupId} not found, couldn't update properties.`);
        return null;
      }

      groups[groupIndex] = {
        ...groups[groupIndex],
        ...updates,
        updatedAt: new Date().toISOString(),
      };

      await AsyncStorage.setItem(STORAGE_KEYS.GROUPS, JSON.stringify(groups));
      return groups[groupIndex];
    } catch (error) {
      console.error("Error updating group:", error);
      throw error;
    }
  }

  /**
   * Delete a group
   * @param {string} groupId - Group ID
   * @returns {Promise<boolean>}
   */
  static async deleteGroup(groupId) {
    try {
      const groups = await this.getGroups();
      const filteredGroups = groups.filter((g) => g.id !== groupId);
      await AsyncStorage.setItem(
        STORAGE_KEYS.GROUPS,
        JSON.stringify(filteredGroups),
      );

      // Also delete messages for this group
      await this.deleteMessages(groupId);
      return true;
    } catch (error) {
      console.error("Error deleting group:", error);
      return false;
    }
  }

  /**
   * Get messages for a specific group
   * @param {string} groupId - Group ID
   * @returns {Promise<Array>} Array of message objects
   */
  static async getMessages(groupId) {
    try {
      const messagesJson = await AsyncStorage.getItem(
        `${STORAGE_KEYS.MESSAGES}_${groupId}`,
      );
      return messagesJson ? JSON.parse(messagesJson) : [];
    } catch (error) {
      console.error("Error getting messages:", error);
      return [];
    }
  }

  /**
   * Save a new message
   * @param {string} groupId - Group ID
   * @param {Object} message - Message object
   * @returns {Promise<Object>} Saved message
   */
  static async saveMessage(groupId, message) {
    try {
      const messages = await this.getMessages(groupId);
      const newMessage = {
        ...message,
        id: this.generateId(),
        timestamp: new Date().toISOString(),
        read: false,
      };

      messages.push(newMessage);
      await AsyncStorage.setItem(
        `${STORAGE_KEYS.MESSAGES}_${groupId}`,
        JSON.stringify(messages),
      );

      // Update group's last message (fails softly if group doesn't exist yet)
      await this.updateGroup(groupId, {
        lastMessage: message.text.substring(0, 50),
        time: this.getTimeAgo(new Date()),
      });

      return newMessage;
    } catch (error) {
      console.error("Error saving message:", error);
      throw error;
    }
  }

  /**
   * Delete all messages for a group
   * @param {string} groupId - Group ID
   * @returns {Promise<boolean>}
   */
  static async deleteMessages(groupId) {
    try {
      await AsyncStorage.removeItem(`${STORAGE_KEYS.MESSAGES}_${groupId}`);
      return true;
    } catch (error) {
      console.error("Error deleting messages:", error);
      return false;
    }
  }

  /**
   * Mark messages as read
   * @param {string} groupId - Group ID
   * @returns {Promise<boolean>}
   */
  static async markMessagesAsRead(groupId) {
    try {
      await this.updateGroup(groupId, { unread: 0 });
      return true;
    } catch (error) {
      console.error("Error marking messages as read:", error);
      return false;
    }
  }

  /**
   * Generate unique ID
   * @returns {string}
   */
  static generateId() {
    return `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Get relative time string
   * @param {Date} date
   * @returns {string}
   */
  static getTimeAgo(date) {
    const seconds = Math.floor((new Date() - date) / 1000);

    if (seconds < 60) return "Just now";
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
    if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;
    return date.toLocaleDateString();
  }

  /**
   * Clear all data (use with caution)
   * @returns {Promise<boolean>}
   */
  static async clearAll() {
    try {
      await AsyncStorage.multiRemove([
        STORAGE_KEYS.GROUPS,
        STORAGE_KEYS.MESSAGES,
      ]);
      return true;
    } catch (error) {
      console.error("Error clearing storage:", error);
      return false;
    }
  }
}

export default StorageService;
