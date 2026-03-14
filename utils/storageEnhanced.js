import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import * as FileSystem from "expo-file-system/legacy";
import { cacheMessageMedia } from "./mediaCache";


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
  VAULTED_GROUPS: "@locksy_vaulted_groups",
  MESSAGES_PREFIX: "@locksy_messages",
  UNREAD_PREFIX: "@locksy_unread",
  USER_PREFIX: "@locksy_user",
  PRIVACY_SETTINGS: "@locksy_privacy_settings",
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

  // ============ PRIVACY SETTINGS ============

  /**
   * Get global privacy settings
   * @returns {Promise<Object>}
   */
  static async getPrivacySettings() {
    try {
      const data = await AsyncStorage.getItem(STORAGE_KEYS.PRIVACY_SETTINGS);
      return data ? JSON.parse(data) : {
        invisibleMode: false,
        appLock: false,
        failedLoginProtection: true,
        chatAutoClose: '5m', // 'immediate', '1m', '5m', '10m', 'never'
        selfDestruct: 'none', // 'none', '1d', '7d', '30d'
        lastBackgroundTime: null,
        lastActiveTime: new Date().getTime(),
      };
    } catch (error) {
      console.error("[StorageService] Get privacy settings error:", error);
      return {
        invisibleMode: false,
        appLock: false,
        failedLoginProtection: true,
        chatAutoClose: '5m',
        selfDestruct: 'none',
        lastBackgroundTime: null,
        lastActiveTime: new Date().getTime(),
      };
    }
  }

  /**
   * Update global privacy settings
   * @param {Object} updates
   * @returns {Promise<boolean>}
   */
  static async updatePrivacySettings(updates) {
    try {
      const current = await this.getPrivacySettings();
      const updated = { ...current, ...updates };
      await AsyncStorage.setItem(STORAGE_KEYS.PRIVACY_SETTINGS, JSON.stringify(updated));
      return true;
    } catch (error) {
      console.error("[StorageService] Update privacy settings error:", error);
      return false;
    }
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

      // Check for existing group (idempotency)
      const existingIndex = groups.findIndex(g => g.id === (groupData.id || groupData.groupId));
      if (existingIndex !== -1) {
        console.log(`[EnhancedStorageService] Group ${groupData.id} already exists, skipping save`);
        return groups[existingIndex];
      }

      const newGroup = {
        id: groupData.id || groupData.groupId || this.generateId(),
        name: groupData.name,
        description: groupData.description || "",
        members: groupData.members || [],
        adminPhone: groupData.adminPhone || null,
        createdAt: groupData.createdAt || new Date().getTime(),
        lastMessage: groupData.lastMessage || null,
        lastMessageTime: groupData.lastMessageTime || groupData.timestamp || null,
        avatar: groupData.avatar || null,
        color: groupData.color || this.getAvatarColor(groupData.id || this.generateId()),
        timestamp: groupData.timestamp || groupData.createdAt || new Date().getTime(),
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
        console.warn(`[EnhancedStorageService] Group ${groupId} not found, couldn't update.`);
        return null;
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
   * Delete group (permanently)
   * @param {string} groupId
   * @returns {Promise<boolean>}
   */
  static async deleteGroup(groupId) {
    try {
      const groups = await this.getGroups();
      const filtered = groups.filter((g) => g.id !== groupId);

      await AsyncStorage.setItem(STORAGE_KEYS.GROUPS, JSON.stringify(filtered));

      // Also check vaulted groups
      const vaultedGroups = await this.getVaultedGroups();
      const filteredVaulted = vaultedGroups.filter((g) => g.id !== groupId);
      if (vaultedGroups.length !== filteredVaulted.length) {
        await AsyncStorage.setItem(STORAGE_KEYS.VAULTED_GROUPS, JSON.stringify(filteredVaulted));
      }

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

  /**
   * Move group to vault instead of deleting
   * @param {string} groupId
   * @returns {Promise<boolean>}
   */
  static async vaultGroup(groupId) {
    try {
      const groups = await this.getGroups();
      const groupToVault = groups.find((g) => g.id === groupId);

      if (!groupToVault) return false;

      // Add to vaulted
      const vaultedGroups = await this.getVaultedGroups();
      if (!vaultedGroups.find(g => g.id === groupId)) {
        vaultedGroups.unshift({
          ...groupToVault,
          vaultedAt: new Date().getTime()
        });
        await AsyncStorage.setItem(STORAGE_KEYS.VAULTED_GROUPS, JSON.stringify(vaultedGroups));
      }

      // Remove from active
      const filtered = groups.filter((g) => g.id !== groupId);
      await AsyncStorage.setItem(STORAGE_KEYS.GROUPS, JSON.stringify(filtered));

      return true;
    } catch (error) {
      console.error("[StorageService] Vault group error:", error);
      return false;
    }
  }

  /**
   * Get all vaulted groups
   * @returns {Promise<Array>}
   */
  static async getVaultedGroups() {
    try {
      const data = await AsyncStorage.getItem(STORAGE_KEYS.VAULTED_GROUPS);
      return data ? JSON.parse(data) : [];
    } catch (error) {
      console.error("[StorageService] Get vaulted groups error:", error);
      return [];
    }
  }

  /**
   * Purge expired vaulted groups (15-day retention policy)
   * @returns {Promise<number>} Number of purged items
   */
  static async purgeExpiredVault() {
    try {
      const vaultedGroups = await this.getVaultedGroups();
      const now = new Date().getTime();
      const FIFTEEN_DAYS_MS = 15 * 24 * 60 * 60 * 1000;

      const unexpired = vaultedGroups.filter(g => {
        const vaultedTime = g.vaultedAt || g.timestamp || 0;
        return (now - vaultedTime) < FIFTEEN_DAYS_MS;
      });

      const purgedCount = vaultedGroups.length - unexpired.length;

      if (purgedCount > 0) {
        console.log(`[StorageService] Purging ${purgedCount} expired vaulted groups.`);
        await AsyncStorage.setItem(STORAGE_KEYS.VAULTED_GROUPS, JSON.stringify(unexpired));

        // Delete messages associated with purged groups
        const expired = vaultedGroups.filter(g => {
          const vaultedTime = g.vaultedAt || g.timestamp || 0;
          return (now - vaultedTime) >= FIFTEEN_DAYS_MS;
        });

        for (const g of expired) {
          await AsyncStorage.removeItem(`${STORAGE_KEYS.MESSAGES_PREFIX}_${g.id}`);
          await AsyncStorage.removeItem(`${STORAGE_KEYS.UNREAD_PREFIX}_${g.id}`);
        }
      }

      return purgedCount;
    } catch (error) {
      console.error("[StorageService] Purge expired vault error:", error);
      return 0;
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
      let data = null;
      try {
        data = await AsyncStorage.getItem(key);
      } catch (e) {
        console.warn("[StorageEnhanced] Corrupted DB Row detected, purging history:", e);
        await AsyncStorage.removeItem(key);
      }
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

      // Deduplication check: If message already exists by ID, don't re-save
      if (messageData.id && messages.find(m => m.id === messageData.id)) {
        console.log(`[EnhancedStorageService] Duplicate message ignored: ${messageData.id}`);
        return messages.find(m => m.id === messageData.id);
      }

      // Extract raw heavy base64 strings into physical on-device file blobs
      const cachedMessage = await cacheMessageMedia(messageData);

      const newMessage = {
        id: messageData.id || this.generateId(),
        groupId,
        text: messageData.text,
        images: cachedMessage.images || [],
        senderId: messageData.senderId,
        senderName: messageData.senderName,
        timestamp: messageData.timestamp || messageData.createdAt || new Date().getTime(),
        read: false,
      };

      messages.push(newMessage);

      const key = `${STORAGE_KEYS.MESSAGES_PREFIX}_${groupId}`;
      await AsyncStorage.setItem(key, JSON.stringify(messages));

      // Update group's last message (allow it to fail softly if the group hasn't arrived from socket yet)
      try {
        await this.updateGroup(groupId, {
          lastMessage: newMessage.text.substring(0, 50),
          lastMessageTime: newMessage.timestamp,
        });
      } catch (err) {
        console.warn(`[EnhancedStorageService] Failed to update group preview for ${groupId}`);
      }

      return newMessage;
    } catch (error) {
      console.error("[StorageService] Save message error:", error);
      throw error;
    }
  }

  /**
   * Delete a single message
   * @param {string} groupId
   * @param {string} messageId
   * @returns {Promise<boolean>}
   */
  static async deleteMessage(groupId, messageId) {
    try {
      const messages = await this.getMessages(groupId);
      const filtered = messages.filter((m) => m.id !== messageId);
      const key = `${STORAGE_KEYS.MESSAGES_PREFIX}_${groupId}`;
      await AsyncStorage.setItem(key, JSON.stringify(filtered));

      // Update group last message preview if we deleted the last message
      // (This is a simplified approach, a robust one would find the new last message)
      try {
        const groups = await this.getGroups();
        const groupIndex = groups.findIndex((g) => g.id === groupId);
        if (groupIndex !== -1 && groups[groupIndex].lastMessage) {
          // We optionally could update it to the last remaining message's text
          if (filtered.length > 0) {
            const lastMsg = filtered[filtered.length - 1];
            await this.updateGroup(groupId, {
              lastMessage: lastMsg.text ? lastMsg.text.substring(0, 50) : "Media message",
              lastMessageTime: lastMsg.timestamp,
            });
          } else {
            await this.updateGroup(groupId, {
              lastMessage: "No messages yet",
              lastMessageTime: new Date().getTime(),
            });
          }
        }
      } catch (err) { }

      return true;
    } catch (error) {
      console.error("[StorageService] Delete message error:", error);
      return false;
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

  /**
   * Clear ONLY ephemeral message data (Messages, active groups messages, 1-on-1 messages)
   * Deliberately PRESERVES:
   * - Contact List (@secure_chat_contacts_)
   * - Active Chat List UI (@secure_chat_active_)
   * - Group Metadata (@locksy_groups)
   * - Vaulted groups (@locksy_vaulted_groups)
   * - Vaulted direct chats (@secure_chat_vaulted_list)
   * - All file system media in FileSystem.documentDirectory (Vault assets)
   * - User Identity (userId, userPhoneNumber, userName)
   * - Security Settings (privacy settings, password hashes)
   * @returns {Promise<boolean>}
   */
  static async clearAllChatData() {
    try {
      console.log("[StorageService] Initiating selective message purge...");
      const allKeys = await AsyncStorage.getAllKeys();

      const keysToRemove = allKeys.filter(
        (key) => {
          // 1. Group Message Keys
          if (key.startsWith(STORAGE_KEYS.MESSAGES_PREFIX)) return true;
          if (key.startsWith(STORAGE_KEYS.UNREAD_PREFIX)) return true;

          // 2. 1-on-1 Message Keys (messageService.js)
          if (key.startsWith("messages:")) return true;
          if (key.startsWith("pending:")) return true;
          if (key === "@message_history") return true;
          if (key === "@offline_queue") return true;

          // 3. Chat List Service Keys - Messages only
          if (key.startsWith("@secure_chat_messages_")) return true;

          return false;
        }
      );

      if (keysToRemove.length > 0) {
        console.log(`[StorageService] Wiping ${keysToRemove.length} message data keys.`);
        await AsyncStorage.multiRemove(keysToRemove);
      }

      return true;
    } catch (error) {
      console.error("[StorageService] Clear message data error:", error);
      return false;
    }
  }

  /**
   * Permanently delete messages for a specific chat or group
   * @param {string} chatId 
   */
  static async clearChatMessages(chatId) {
    try {
      if (!chatId) return;
      console.log(`[StorageService] Purging messages for chat: ${chatId}`);

      const keys = [
        `${STORAGE_KEYS.MESSAGES_PREFIX}${chatId}`,
        `${STORAGE_KEYS.UNREAD_PREFIX}${chatId}`,
        `messages:${chatId}`,
        `@secure_chat_messages_${chatId}`
      ];

      await AsyncStorage.multiRemove(keys);
      return true;
    } catch (error) {
      console.error(`[StorageService] Error clearing messages for ${chatId}:`, error);
      return false;
    }
  }

  /**
   * WIPE ALL DATA (Nuclear Option)
   * Clears AsyncStorage, SecureStore, and FileSystem
   */
  static async wipeAllData() {
    try {
      console.log("[StorageService] STARTING GLOBAL WIPE...");

      // 1. Clear AsyncStorage
      await AsyncStorage.clear();

      // 2. Clear SecureStore (Password, Keys, etc.)
      const secureKeys = [
        "locksy_password_hash",
        "locksy_password_salt",
        "locksy_nickname",
        "locksy_client_id",
        "locksy_private_key",
        "locksy_public_key",
        "locksy_user_id",
        "locksy_auth_token",
        "locksy_avatar_uri",
        "locksy_password_enc",
        "userPhoneNumber",
        "userName",
        "has_phone_registered",
        "onboarding_completed"
      ];
      for (const key of secureKeys) {
        await SecureStore.deleteItemAsync(key).catch(() => { });
      }

      // 3. Clear FileSystem (Cached Media & Persistent Vault)
      const dirs = [FileSystem.documentDirectory, FileSystem.cacheDirectory];
      for (const dir of dirs) {
        if (!dir) continue;
        console.log(`[StorageService] Purging directory: ${dir}`);
        try {
          const dirInfo = await FileSystem.getInfoAsync(dir);
          if (dirInfo.exists) {
            const files = await FileSystem.readDirectoryAsync(dir);
            for (const file of files) {
              const fullPath = dir.endsWith('/') ? `${dir}${file}` : `${dir}/${file}`;
              await FileSystem.deleteAsync(fullPath, { idempotent: true }).catch(err => {
                console.warn(`[StorageService] Failed to delete ${fullPath}:`, err);
              });
            }
          }
        } catch (err) {
          console.warn(`[StorageService] Error reading directory ${dir}:`, err);
        }
      }

      // Bonus: Try to delete the entire document directory contents recursively if possible
      // (Some versions of expo-file-system might handle this better with deleteAsync on the root)
      // but we do it file-by-file above for maximum compatibility.

      console.log("[StorageService] GLOBAL WIPE COMPLETED");
      return true;
    } catch (error) {
      console.error("[StorageService] Error during wipe:", error);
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
