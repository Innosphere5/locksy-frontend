import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * Enhanced Storage Service for Group Chat
 *
 * Manages:
 * - Groups (CRUD operations)
 * - Messages per group
 * - Unread counts
 * - User metadata
 *
 * Data Structure:
 * - groups: Array<Group>
 * - messages:{groupId}: Array<Message>
 * - unread:{groupId}: number
 * - user:{key}: userData
 */

const STORAGE_KEYS = {
  GROUPS: "@locksy_groups",
  MESSAGES_PREFIX: "@locksy_messages",
  UNREAD_PREFIX: "@locksy_unread",
  USER_PREFIX: "@locksy_user",
};

class EnhancedStorageService {
  /**
   * Generate unique ID (UUID-like without external dependencies)
   * @returns {string} Unique ID
   */
  static generateId() {
    const timestamp = Date.now().toString(36);
    const randomStr = Math.random().toString(36).substring(2, 15);
    const randomStr2 = Math.random().toString(36).substring(2, 15);
    return `${timestamp}_${randomStr}_${randomStr2}`;
  }

  /**
   * Get relative time string
   * @param {number} timestamp - Milliseconds since epoch
   * @returns {string}
   */
  static getTimeAgo(timestamp) {
    const now = new Date().getTime();
    const diff = now - timestamp;
    const seconds = Math.floor(diff / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    if (seconds < 60) return "now";
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    if (days < 7) return `${days}d ago`;

    const date = new Date(timestamp);
    return date.toLocaleDateString();
  }

  /**
   * Get Time string (HH:MM format)
   * @param {number} timestamp - Milliseconds since epoch
   * @returns {string}
   */
  static getTimeString(timestamp) {
    const date = new Date(timestamp);
    const hours = String(date.getHours()).padStart(2, "0");
    const minutes = String(date.getMinutes()).padStart(2, "0");
    return `${hours}:${minutes}`;
  }

  /**
   * Get group initials for avatar
   * @param {string} name - Group name
   * @returns {string}
   */
  static getGroupInitials(name) {
    return name
      .split(" ")
      .slice(0, 2)
      .map((word) => word[0])
      .join("")
      .toUpperCase();
  }

  /**
   * Get avatar color based on group ID
   * @param {string} groupId
   * @returns {string}
   */
  static getAvatarColor(groupId) {
    const colors = [
      "#FF6B6B",
      "#4ECDC4",
      "#45B7D1",
      "#FFA07A",
      "#98D8C8",
      "#F7DC6F",
      "#BB8FCE",
      "#85C1E2",
      "#F8B88B",
      "#95E1D3",
    ];
    const hash = groupId.split("").reduce((acc, char) => {
      return acc + char.charCodeAt(0);
    }, 0);
    return colors[hash % colors.length];
  }

  // ============ GROUPS ============

  /**
   * Get all groups
   * @returns {Promise<Array>}
   */
  static async getGroups() {
    try {
      const data = await AsyncStorage.getItem(STORAGE_KEYS.GROUPS);
      return data ? JSON.parse(data) : [];
    } catch (error) {
      console.error("[StorageService] Get groups error:", error);
      return [];
    }
  }

  /**
   * Get group by ID
   * @param {string} groupId
   * @returns {Promise<Object|null>}
   */
  static async getGroupById(groupId) {
    try {
      const groups = await this.getGroups();
      return groups.find((g) => g.id === groupId) || null;
    } catch (error) {
      console.error("[StorageService] Get group by ID error:", error);
      return null;
    }
  }

  /**
   * Save new group
   * @param {Object} groupData
   * @returns {Promise<Object>}
   */
  static async saveGroup(groupData) {
    try {
      const groups = await this.getGroups();

      const newGroup = {
        id: groupData.id || this.generateId(),
        name: groupData.name,
        description: groupData.description || "",
        members: groupData.members || [],
        adminId: groupData.adminId,
        createdAt: groupData.createdAt || new Date().getTime(),
        lastMessage: null,
        lastMessageTime: null,
        avatar: groupData.avatar || null,
        color: this.getAvatarColor(groupData.id || this.generateId()),
      };

      groups.unshift(newGroup);
      await AsyncStorage.setItem(STORAGE_KEYS.GROUPS, JSON.stringify(groups));

      // Initialize empty messages array for this group
      await AsyncStorage.setItem(
        `${STORAGE_KEYS.MESSAGES_PREFIX}_${newGroup.id}`,
        JSON.stringify([]),
      );

      return newGroup;
    } catch (error) {
      console.error("[StorageService] Save group error:", error);
      throw error;
    }
  }

  /**
   * Update group
   * @param {string} groupId
   * @param {Object} updates
   * @returns {Promise<Object>}
   */
  static async updateGroup(groupId, updates) {
    try {
      const groups = await this.getGroups();
      const index = groups.findIndex((g) => g.id === groupId);

      if (index === -1) {
        throw new Error("Group not found");
      }

      groups[index] = {
        ...groups[index],
        ...updates,
        updatedAt: new Date().getTime(),
      };

      await AsyncStorage.setItem(STORAGE_KEYS.GROUPS, JSON.stringify(groups));
      return groups[index];
    } catch (error) {
      console.error("[StorageService] Update group error:", error);
      throw error;
    }
  }

  /**
   * Delete group
   * @param {string} groupId
   * @returns {Promise<boolean>}
   */
  static async deleteGroup(groupId) {
    try {
      const groups = await this.getGroups();
      const filtered = groups.filter((g) => g.id !== groupId);

      await AsyncStorage.setItem(STORAGE_KEYS.GROUPS, JSON.stringify(filtered));
      await AsyncStorage.removeItem(
        `${STORAGE_KEYS.MESSAGES_PREFIX}_${groupId}`,
      );
      await AsyncStorage.removeItem(`${STORAGE_KEYS.UNREAD_PREFIX}_${groupId}`);

      return true;
    } catch (error) {
      console.error("[StorageService] Delete group error:", error);
      return false;
    }
  }

  // ============ MESSAGES ============

  /**
   * Get messages for group
   * @param {string} groupId
   * @returns {Promise<Array>}
   */
  static async getMessages(groupId) {
    try {
      const key = `${STORAGE_KEYS.MESSAGES_PREFIX}_${groupId}`;
      const data = await AsyncStorage.getItem(key);
      return data ? JSON.parse(data) : [];
    } catch (error) {
      console.error("[StorageService] Get messages error:", error);
      return [];
    }
  }

  /**
   * Save message
   * @param {string} groupId
   * @param {Object} messageData
   * @returns {Promise<Object>}
   */
  static async saveMessage(groupId, messageData) {
    try {
      const messages = await this.getMessages(groupId);

      const newMessage = {
        id: messageData.id || this.generateId(),
        groupId,
        text: messageData.text,
        senderId: messageData.senderId,
        senderName: messageData.senderName,
        createdAt: messageData.createdAt || new Date().getTime(),
        read: false,
      };

      messages.push(newMessage);

      const key = `${STORAGE_KEYS.MESSAGES_PREFIX}_${groupId}`;
      await AsyncStorage.setItem(key, JSON.stringify(messages));

      // Update group's last message
      await this.updateGroup(groupId, {
        lastMessage: newMessage.text.substring(0, 50),
        lastMessageTime: newMessage.createdAt,
      });

      return newMessage;
    } catch (error) {
      console.error("[StorageService] Save message error:", error);
      throw error;
    }
  }

  /**
   * Clear messages for group
   * @param {string} groupId
   * @returns {Promise<boolean>}
   */
  static async clearMessages(groupId) {
    try {
      const key = `${STORAGE_KEYS.MESSAGES_PREFIX}_${groupId}`;
      await AsyncStorage.removeItem(key);
      return true;
    } catch (error) {
      console.error("[StorageService] Clear messages error:", error);
      return false;
    }
  }

  // ============ UNREAD COUNTS ============

  /**
   * Get unread count for group
   * @param {string} groupId
   * @returns {Promise<number>}
   */
  static async getUnreadCount(groupId) {
    try {
      const key = `${STORAGE_KEYS.UNREAD_PREFIX}_${groupId}`;
      const count = await AsyncStorage.getItem(key);
      return parseInt(count, 10) || 0;
    } catch (error) {
      console.error("[StorageService] Get unread count error:", error);
      return 0;
    }
  }

  /**
   * Set unread count for group
   * @param {string} groupId
   * @param {number} count
   * @returns {Promise<boolean>}
   */
  static async setUnreadCount(groupId, count) {
    try {
      const key = `${STORAGE_KEYS.UNREAD_PREFIX}_${groupId}`;
      await AsyncStorage.setItem(key, String(count));
      return true;
    } catch (error) {
      console.error("[StorageService] Set unread count error:", error);
      return false;
    }
  }

  /**
   * Increment unread count
   * @param {string} groupId
   * @returns {Promise<number>}
   */
  static async incrementUnreadCount(groupId) {
    try {
      const current = await this.getUnreadCount(groupId);
      const newCount = current + 1;
      await this.setUnreadCount(groupId, newCount);
      return newCount;
    } catch (error) {
      console.error("[StorageService] Increment unread error:", error);
      return 0;
    }
  }

  /**
   * Clear unread count for group
   * @param {string} groupId
   * @returns {Promise<boolean>}
   */
  static async clearUnreadCount(groupId) {
    try {
      const key = `${STORAGE_KEYS.UNREAD_PREFIX}_${groupId}`;
      await AsyncStorage.removeItem(key);
      return true;
    } catch (error) {
      console.error("[StorageService] Clear unread error:", error);
      return false;
    }
  }

  // ============ USER DATA ============

  /**
   * Save user data
   * @param {string} key
   * @param {*} value
   * @returns {Promise<boolean>}
   */
  static async saveUserData(key, value) {
    try {
      const storageKey = `${STORAGE_KEYS.USER_PREFIX}_${key}`;
      await AsyncStorage.setItem(storageKey, JSON.stringify(value));
      return true;
    } catch (error) {
      console.error("[StorageService] Save user data error:", error);
      return false;
    }
  }

  /**
   * Get user data
   * @param {string} key
   * @returns {Promise<*>}
   */
  static async getUserData(key) {
    try {
      const storageKey = `${STORAGE_KEYS.USER_PREFIX}_${key}`;
      const data = await AsyncStorage.getItem(storageKey);
      return data ? JSON.parse(data) : null;
    } catch (error) {
      console.error("[StorageService] Get user data error:", error);
      return null;
    }
  }

  // ============ UTILITIES ============

  /**
   * Clear all chat data
   * @returns {Promise<boolean>}
   */
  static async clearAllChatData() {
    try {
      const allKeys = await AsyncStorage.getAllKeys();
      const keysToRemove = allKeys.filter(
        (key) =>
          key.startsWith(STORAGE_KEYS.GROUPS) ||
          key.startsWith(STORAGE_KEYS.MESSAGES_PREFIX) ||
          key.startsWith(STORAGE_KEYS.UNREAD_PREFIX),
      );

      await AsyncStorage.multiRemove(keysToRemove);
      return true;
    } catch (error) {
      console.error("[StorageService] Clear all data error:", error);
      return false;
    }
  }

  /**
   * Get storage stats
   * @returns {Promise<Object>}
   */
  static async getStorageStats() {
    try {
      const groups = await this.getGroups();
      let totalMessages = 0;

      for (const group of groups) {
        const msgs = await this.getMessages(group.id);
        totalMessages += msgs.length;
      }

      return {
        groupsCount: groups.length,
        messagesCount: totalMessages,
        groupsList: groups.map((g) => ({ id: g.id, name: g.name })),
      };
    } catch (error) {
      console.error("[StorageService] Get stats error:", error);
      return {};
    }
  }
}

export default EnhancedStorageService;
