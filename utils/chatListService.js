import AsyncStorage from "@react-native-async-storage/async-storage";

const STORAGE_KEYS = {
  CHAT_CONTACTS: "@secure_chat_contacts_", // Store all contacts
  ACTIVE_CHATS: "@secure_chat_active_", // Store active chat list (what's displayed)
  VAULTED_CHATS: "@secure_chat_vaulted_", // Store vaulted chats
  USER_PRESENCE: "@secure_chat_presence_", // Store online/offline status
};

/**
 * Chat List Service - Manages real chat contacts (not dummy data)
 * Only displays users that have been selected/contacted
 */
class ChatListService {
  constructor() {
    this.chatCache = null;
    this.presenceCache = {};
  }

  /**
   * Add a contact to chat list (when user initiates or receives message)
   * @param {Object} contact - Contact object { id, name, avatar, userId }
   * @returns {Promise<Object>} Updated contact
   */
  async addChatContact(contact) {
    try {
      const contacts = await this.getAll();

      // Check if already exists
      const existing = contacts.find((c) => c.id === contact.id);
      if (existing) {
        return existing;
      }

      const newContact = {
        ...contact,
        id: contact.id || `chat_${Date.now()}`,
        addedAt: new Date().toISOString(),
        lastMessageTime: null,
        lastMessage: null,
        unreadCount: 0,
        online: false,
      };

      contacts.push(newContact);
      await this._saveContacts(contacts);
      this.chatCache = contacts;

      return newContact;
    } catch (error) {
      console.error("[ChatListService] Error adding contact:", error);
      throw error;
    }
  }

  /**
   * Move a contact to vault
   * @param {string} contactId - Contact ID
   * @returns {Promise<boolean>} Success status
   */
  async vaultChat(contactId) {
    try {
      const contacts = await this.getAll();
      const chatToVault = contacts.find((c) => c.id === contactId);

      if (!chatToVault) return false;

      // Add to vaulted
      const vaultedKey = STORAGE_KEYS.VAULTED_CHATS + "list";
      const vaultedJson = await AsyncStorage.getItem(vaultedKey);
      const vaulted = vaultedJson ? JSON.parse(vaultedJson) : [];

      if (!vaulted.find(c => c.id === contactId)) {
        vaulted.unshift({
          ...chatToVault,
          vaultedAt: new Date().toISOString()
        });
        await AsyncStorage.setItem(vaultedKey, JSON.stringify(vaulted));
      }

      // Remove from active
      const filtered = contacts.filter((c) => c.id !== contactId);
      await this._saveContacts(filtered);
      this.chatCache = filtered;

      return true;
    } catch (error) {
      console.error("[ChatListService] Error vaulting chat:", error);
      return false;
    }
  }

  /**
   * Get all vaulted chats
   * @returns {Promise<Array>} Vaulted chats
   */
  async getVaultedChats() {
    try {
      const key = STORAGE_KEYS.VAULTED_CHATS + "list";
      const json = await AsyncStorage.getItem(key);
      return json ? JSON.parse(json) : [];
    } catch (error) {
      console.error("[ChatListService] Error getting vaulted chats:", error);
      return [];
    }
  }

  /**
   * Purge expired vaulted direct chats (15-day retention policy)
   * @returns {Promise<number>} Number of purged items
   */
  async purgeExpiredVault() {
    try {
      const vaultedChats = await this.getVaultedChats();
      const now = new Date().getTime();
      const FIFTEEN_DAYS_MS = 15 * 24 * 60 * 60 * 1000;

      const unexpired = vaultedChats.filter(c => {
        const vaultedTime = c.vaultedAt ? new Date(c.vaultedAt).getTime() : 0;
        return (now - vaultedTime) < FIFTEEN_DAYS_MS;
      });

      const purgedCount = vaultedChats.length - unexpired.length;

      if (purgedCount > 0) {
        console.log(`[ChatListService] Purging ${purgedCount} expired vaulted chats.`);
        const key = STORAGE_KEYS.VAULTED_CHATS + "list";
        await AsyncStorage.setItem(key, JSON.stringify(unexpired));

        // Delete messages associated with purged chats
        const expired = vaultedChats.filter(c => {
          const vaultedTime = c.vaultedAt ? new Date(c.vaultedAt).getTime() : 0;
          return (now - vaultedTime) >= FIFTEEN_DAYS_MS;
        });

        for (const c of expired) {
          const messagesKey = `@secure_chat_messages_${c.id}`;
          await AsyncStorage.removeItem(messagesKey);
        }
      }

      return purgedCount;
    } catch (error) {
      console.error("[ChatListService] Purge expired vault error:", error);
      return 0;
    }
  }

  /**
   * Remove a contact from chat list (Permanently)
   * @param {string} contactId - Contact ID
   * @returns {Promise<boolean>} Success status
   */
  async removeChatContact(contactId) {
    try {
      // Remove from active
      const contacts = await this.getAll();
      const filtered = contacts.filter((c) => c.id !== contactId);
      await this._saveContacts(filtered);
      this.chatCache = filtered;

      // Remove from vaulted if it exists there
      const vaultedKey = STORAGE_KEYS.VAULTED_CHATS + "list";
      const vaultedJson = await AsyncStorage.getItem(vaultedKey);
      if (vaultedJson) {
        const vaulted = JSON.parse(vaultedJson);
        const filteredVaulted = vaulted.filter(c => c.id !== contactId);
        if (vaulted.length !== filteredVaulted.length) {
          await AsyncStorage.setItem(vaultedKey, JSON.stringify(filteredVaulted));
        }
      }

      // Also remove associated messages
      const messagesKey = `@secure_chat_messages_${contactId}`;
      await AsyncStorage.removeItem(messagesKey);

      return true;
    } catch (error) {
      console.error("[ChatListService] Error removing contact:", error);
      return false;
    }
  }

  /**
   * Get all chat contacts
   * @returns {Promise<Array>} All contacts
   */
  async getAll() {
    try {
      if (this.chatCache) {
        return this.chatCache;
      }

      const key = STORAGE_KEYS.ACTIVE_CHATS + "list";
      const json = await AsyncStorage.getItem(key);
      const contacts = json ? JSON.parse(json) : [];

      this.chatCache = contacts;
      return contacts;
    } catch (error) {
      console.error("[ChatListService] Error getting contacts:", error);
      return [];
    }
  }

  /**
   * Get a specific contact
   * @param {string} contactId - Contact ID
   * @returns {Promise<Object|null>} Contact object or null
   */
  async getContact(contactId) {
    try {
      const contacts = await this.getAll();
      return contacts.find((c) => c.id === contactId) || null;
    } catch (error) {
      console.error("[ChatListService] Error getting contact:", error);
      return null;
    }
  }

  /**
   * Update contact information
   * @param {string} contactId - Contact ID
   * @param {Object} updates - Fields to update
   * @returns {Promise<Object>} Updated contact
   */
  async updateContact(contactId, updates) {
    try {
      const contacts = await this.getAll();
      const index = contacts.findIndex((c) => c.id === contactId);

      if (index === -1) {
        throw new Error("Contact not found");
      }

      contacts[index] = {
        ...contacts[index],
        ...updates,
        updatedAt: new Date().toISOString(),
      };

      await this._saveContacts(contacts);
      this.chatCache = contacts;

      return contacts[index];
    } catch (error) {
      console.error("[ChatListService] Error updating contact:", error);
      throw error;
    }
  }

  /**
   * Update last message for a contact
   * @param {string} contactId - Contact ID
   * @param {string} lastMessage - Last message text
   * @param {string} lastMessageTime - Timestamp
   * @returns {Promise<Object>} Updated contact
   */
  async updateLastMessage(contactId, lastMessage, lastMessageTime) {
    return this.updateContact(contactId, {
      lastMessage,
      lastMessageTime: lastMessageTime || new Date().toISOString(),
    });
  }

  /**
   * Update unread count
   * @param {string} contactId - Contact ID
   * @param {number} count - Unread count
   * @returns {Promise<Object>} Updated contact
   */
  async updateUnreadCount(contactId, count) {
    return this.updateContact(contactId, { unreadCount: Math.max(0, count) });
  }

  /**
   * Increment unread count
   * @param {string} contactId - Contact ID
   * @returns {Promise<Object>} Updated contact
   */
  async incrementUnreadCount(contactId) {
    try {
      const contact = await this.getContact(contactId);
      if (!contact) throw new Error("Contact not found");

      const newCount = (contact.unreadCount || 0) + 1;
      return this.updateUnreadCount(contactId, newCount);
    } catch (error) {
      console.error("[ChatListService] Error incrementing unread:", error);
      throw error;
    }
  }

  /**
   * Clear unread count
   * @param {string} contactId - Contact ID
   * @returns {Promise<Object>} Updated contact
   */
  async clearUnreadCount(contactId) {
    return this.updateUnreadCount(contactId, 0);
  }

  /**
   * Update user online/offline status
   * @param {string} contactId - Contact ID
   * @param {boolean} online - Online status
   * @returns {Promise<Object>} Updated contact
   */
  async setContactOnlineStatus(contactId, online) {
    return this.updateContact(contactId, {
      online,
      lastSeen: online ? null : new Date().toISOString(),
    });
  }

  /**
   * Get all online contacts
   * @returns {Promise<Array>} Online contacts
   */
  async getOnlineContacts() {
    try {
      const contacts = await this.getAll();
      return contacts.filter((c) => c.online);
    } catch (error) {
      console.error("[ChatListService] Error getting online contacts:", error);
      return [];
    }
  }

  /**
   * Search contacts by name
   * @param {string} query - Search query
   * @returns {Promise<Array>} Matching contacts
   */
  async searchContacts(query) {
    try {
      if (!query || query.trim() === "") {
        return this.getAll();
      }

      const contacts = await this.getAll();
      const lowerQuery = query.toLowerCase();

      return contacts.filter(
        (c) =>
          c.name?.toLowerCase().includes(lowerQuery) ||
          c.userId?.toLowerCase().includes(lowerQuery),
      );
    } catch (error) {
      console.error("[ChatListService] Error searching contacts:", error);
      return [];
    }
  }

  /**
   * Get sorted chat list (by last message time)
   * @returns {Promise<Array>} Sorted contacts
   */
  async getSortedChats() {
    try {
      const contacts = await this.getAll();

      return contacts.sort((a, b) => {
        const timeA = a.lastMessageTime ? new Date(a.lastMessageTime) : 0;
        const timeB = b.lastMessageTime ? new Date(b.lastMessageTime) : 0;
        return timeB - timeA;
      });
    } catch (error) {
      console.error("[ChatListService] Error sorting chats:", error);
      return [];
    }
  }

  /**
   * Get unread message count across all chats
   * @returns {Promise<number>} Total unread count
   */
  async getTotalUnreadCount() {
    try {
      const contacts = await this.getAll();
      return contacts.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
    } catch (error) {
      console.error("[ChatListService] Error getting unread count:", error);
      return 0;
    }
  }

  /**
   * Clear all chats (logout)
   * @returns {Promise<void>}
   */
  async clearAll() {
    try {
      const key = STORAGE_KEYS.ACTIVE_CHATS + "list";
      await AsyncStorage.removeItem(key);
      this.chatCache = null;
      this.presenceCache = {};
    } catch (error) {
      console.error("[ChatListService] Error clearing chats:", error);
    }
  }

  /**
   * Export chat list
   * @returns {Promise<Object>} Exported data
   */
  async exportChatList() {
    try {
      const contacts = await this.getAll();
      return {
        exportedAt: new Date().toISOString(),
        contactCount: contacts.length,
        contacts,
      };
    } catch (error) {
      console.error("[ChatListService] Error exporting chat list:", error);
      return null;
    }
  }

  /**
   * Private: Save contacts to storage
   * @param {Array} contacts - Contacts to save
   */
  async _saveContacts(contacts) {
    try {
      const key = STORAGE_KEYS.ACTIVE_CHATS + "list";
      await AsyncStorage.setItem(key, JSON.stringify(contacts || []));
    } catch (error) {
      console.error("[ChatListService] Error saving contacts:", error);
      throw error;
    }
  }
}

export default new ChatListService();
