import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * Chat Setup Helper
 *
 * Use this to initialize user data and test the chat system
 * Add to your app's initialization code
 */

class ChatSetupHelper {
  /**
   * Initialize a test user for development/testing
   * Call this after user authentication
   *
   * @param {Object} userData - { id, name, phoneNumber }
   * @returns {Promise<Object>} User data saved
   */
  static async initializeUser(userData) {
    try {
      const { id, name, phoneNumber } = userData;

      if (!id || !name) {
        throw new Error("Missing required user data: id, name");
      }

      // Save user data to AsyncStorage
      await Promise.all([
        AsyncStorage.setItem("userId", id),
        AsyncStorage.setItem("userName", name),
        phoneNumber && AsyncStorage.setItem("userPhoneNumber", phoneNumber),
      ]);

      console.log("[ChatSetup] User initialized:", name);

      return {
        id,
        name,
        phoneNumber,
        timestamp: new Date().getTime(),
      };
    } catch (error) {
      console.error("[ChatSetup] Initialize user error:", error);
      throw error;
    }
  }

  /**
   * Create test data for development
   * Fills app with sample groups and messages
   *
   * Usage:
   * if (__DEV__) {
   *   await ChatSetupHelper.createTestData();
   * }
   */
  static async createTestData() {
    try {
      const EnhancedStorageService = require("./storageEnhanced").default;

      // Create test groups
      const groups = [
        {
          id: "group_1",
          name: "React Native Devs",
          description: "Discuss React Native development",
          members: ["user1", "user2", "user3"],
          adminId: "user1",
          createdAt: new Date().getTime() - 86400000 * 7, // 7 days ago
          lastMessage: "Great work on the ui!",
          lastMessageTime: new Date().getTime() - 3600000,
          avatar: null,
        },
        {
          id: "group_2",
          name: "Project Team",
          description: "Main project communication",
          members: ["user1", "user2", "user4", "user5"],
          adminId: "user1",
          createdAt: new Date().getTime() - 86400000 * 30,
          lastMessage: "Meeting at 3pm tomorrow",
          lastMessageTime: new Date().getTime() - 1800000,
          avatar: null,
        },
        {
          id: "group_3",
          name: "General Chat",
          description: "Casual conversations",
          members: ["user1", "user2", "user3", "user4", "user6"],
          adminId: "user2",
          createdAt: new Date().getTime() - 86400000 * 60,
          lastMessage: "Anyone up for lunch?",
          lastMessageTime: new Date().getTime() - 7200000,
          avatar: null,
        },
      ];

      // Save groups
      for (const group of groups) {
        await EnhancedStorageService.saveGroup(group);

        // Create sample messages for each group
        const messages = [
          {
            id: "msg_1",
            groupId: group.id,
            text: "Hey everyone! How is the project going?",
            senderId: "user1",
            senderName: "Alice Johnson",
            createdAt: new Date().getTime() - 3600000 * 2,
          },
          {
            id: "msg_2",
            groupId: group.id,
            text: "Pretty good! Just finished the UI components.",
            senderId: "user2",
            senderName: "Bob Smith",
            createdAt: new Date().getTime() - 3600000,
          },
          {
            id: "msg_3",
            groupId: group.id,
            text: "Great work on the ui!",
            senderId: "user3",
            senderName: "Carol White",
            createdAt: new Date().getTime() - 1800000,
          },
        ];

        for (const msg of messages) {
          await EnhancedStorageService.saveMessage(group.id, msg);
        }
      }

      console.log("[ChatSetup] Test data created successfully");
      return { groupsCount: groups.length };
    } catch (error) {
      console.error("[ChatSetup] Create test data error:", error);
      throw error;
    }
  }

  /**
   * Clear all chat data from AsyncStorage
   * WARNING: This will delete all groups and messages
   *
   * Usage:
   * await ChatSetupHelper.clearAllData();
   */
  static async clearAllData() {
    try {
      const keys = await AsyncStorage.getAllKeys();
      const keysToRemove = keys.filter(
        (key) => key.startsWith("@locksy_") || key.startsWith("@secure_chat_"),
      );

      await AsyncStorage.multiRemove(keysToRemove);
      console.log("[ChatSetup] All chat data cleared");
      return true;
    } catch (error) {
      console.error("[ChatSetup] Clear data error:", error);
      return false;
    }
  }

  /**
   * Get current setup status
   * Shows what's initialized and what's missing
   *
   * @returns {Promise<Object>} Status information
   */
  static async getSetupStatus() {
    try {
      const userId = await AsyncStorage.getItem("userId");
      const userName = await AsyncStorage.getItem("userName");

      const EnhancedStorageService = require("./storageEnhanced").default;
      const stats = await EnhancedStorageService.getStorageStats();

      return {
        initialized: !!(userId && userName),
        userId: userId || null,
        userName: userName || null,
        ...stats,
      };
    } catch (error) {
      console.error("[ChatSetup] Get status error:", error);
      return {
        initialized: false,
        error: error.message,
      };
    }
  }

  /**
   * Validate setup
   * Checks if everything is ready for chat
   *
   * @returns {Promise<Object>} Validation result with issues array
   */
  static async validateSetup() {
    try {
      const issues = [];

      // Check user is initialized
      const userId = await AsyncStorage.getItem("userId");
      const userName = await AsyncStorage.getItem("userName");

      if (!userId)
        issues.push({
          code: "NO_USER_ID",
          message: "User ID not set. Call initializeUser() first.",
          severity: "error",
        });

      if (!userName)
        issues.push({
          code: "NO_USER_NAME",
          message: "User name not set. Call initializeUser() first.",
          severity: "error",
        });

      // Check socket server (will fail on real device without server)
      // This is just a placeholder

      return {
        valid: issues.length === 0,
        issues,
        timestamp: new Date().getTime(),
      };
    } catch (error) {
      console.error("[ChatSetup] Validate error:", error);
      return {
        valid: false,
        issues: [{ code: "ERROR", message: error.message, severity: "error" }],
      };
    }
  }

  /**
   * Export current chat data for backup
   * Returns JSON that can be saved
   *
   * @returns {Promise<String>} JSON string of app data
   */
  static async exportData() {
    try {
      const EnhancedStorageService = require("./storageEnhanced").default;

      const groups = await EnhancedStorageService.getGroups();
      const userId = await AsyncStorage.getItem("userId");

      const allMessages = {};
      for (const group of groups) {
        allMessages[group.id] = await EnhancedStorageService.getMessages(
          group.id,
        );
      }

      const backup = {
        exportDate: new Date().toISOString(),
        userId,
        groups,
        messages: allMessages,
      };

      return JSON.stringify(backup, null, 2);
    } catch (error) {
      console.error("[ChatSetup] Export error:", error);
      throw error;
    }
  }

  /**
   * Import chat data from backup
   * Restores groups and messages
   *
   * @param {String} jsonData - JSON backup string
   * @returns {Promise<Object>} Import result
   */
  static async importData(jsonData) {
    try {
      const EnhancedStorageService = require("./storageEnhanced").default;
      const backup = JSON.parse(jsonData);

      let groupCount = 0;
      let messageCount = 0;

      // Import groups
      for (const group of backup.groups) {
        await EnhancedStorageService.saveGroup(group);
        groupCount++;
      }

      // Import messages
      for (const groupId in backup.messages) {
        for (const msg of backup.messages[groupId]) {
          await EnhancedStorageService.saveMessage(groupId, msg);
          messageCount++;
        }
      }

      console.log(
        `[ChatSetup] Imported ${groupCount} groups and ${messageCount} messages`,
      );

      return {
        success: true,
        groupCount,
        messageCount,
      };
    } catch (error) {
      console.error("[ChatSetup] Import error:", error);
      throw error;
    }
  }
}

export default ChatSetupHelper;
