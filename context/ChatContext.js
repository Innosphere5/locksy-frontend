import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
} from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import EnhancedStorageService from "../utils/storageEnhanced";

/**
 * ChatContext - Manages global group chat state and real-time synchronization
 *
 * Features:
 * - Manages groups list and messages
 * - Handles real-time socket events
 * - Caches data in AsyncStorage
 * - Provides typing indicators
 * - Manages unread counts
 */

export const ChatContext = createContext();

export const ChatProvider = ({ children }) => {
  // State
  const [groups, setGroups] = useState([]);
  const [messages, setMessages] = useState({}); // { groupId: [messages] }
  const [typingUsers, setTypingUsers] = useState({}); // { groupId: [userIds] }
  const [unreadCounts, setUnreadCounts] = useState({}); // { groupId: count }
  const [loading, setLoading] = useState(true);
  const [currentUserId, setCurrentUserId] = useState(null);
  const [currentUserPhone, setCurrentUserPhone] = useState(null);

  // Initialize on mount - Load from AsyncStorage
  useEffect(() => {
    initializeChat();
  }, []);

  const initializeChat = async () => {
    try {
      setLoading(true);

      // Load user ID and phone number
      const userId = await AsyncStorage.getItem("userId");
      const userPhone = await AsyncStorage.getItem("userPhoneNumber");

      if (userId) {
        setCurrentUserId(userId);
      }
      if (userPhone) {
        setCurrentUserPhone(userPhone);
      }

      // Load ALL groups from storage
      const allStoredGroups = await EnhancedStorageService.getGroups();

      // Filter groups where user is a member (by phone number)
      const userGroups = userPhone
        ? allStoredGroups.filter((group) => {
            // Check if user's phone is in group members
            if (Array.isArray(group.members)) {
              return group.members.some((member) => {
                // Handle both string phone and object with phoneNumber property
                const memberPhone =
                  typeof member === "string" ? member : member.phoneNumber;
                return memberPhone === userPhone;
              });
            }
            return false;
          })
        : [];

      setGroups(userGroups);

      // Load messages for each group
      const messagesData = {};
      for (const group of userGroups) {
        messagesData[group.id] = await EnhancedStorageService.getMessages(
          group.id,
        );
      }
      setMessages(messagesData);

      setLoading(false);
    } catch (error) {
      console.error("[ChatContext] Initialize error:", error);
      setLoading(false);
    }
  };

  // Group operations
  const createGroup = useCallback(
    async (groupData) => {
      try {
        const newGroup = {
          ...groupData,
          id: EnhancedStorageService.generateId(),
          createdAt: new Date().getTime(),
          adminId: currentUserId,
          members: groupData.members || [],
        };

        const savedGroup = await EnhancedStorageService.saveGroup(newGroup);
        setGroups((prev) => [savedGroup, ...prev]);
        setMessages((prev) => ({ ...prev, [savedGroup.id]: [] }));

        return savedGroup;
      } catch (error) {
        console.error("[ChatContext] Create group error:", error);
        throw error;
      }
    },
    [currentUserId],
  );

  const updateGroup = useCallback(async (groupId, updates) => {
    try {
      const updated = await EnhancedStorageService.updateGroup(
        groupId,
        updates,
      );
      setGroups((prev) =>
        prev.map((g) => (g.id === groupId ? { ...g, ...updates } : g)),
      );
      return updated;
    } catch (error) {
      console.error("[ChatContext] Update group error:", error);
      throw error;
    }
  }, []);

  const deleteGroup = useCallback(async (groupId) => {
    try {
      await EnhancedStorageService.deleteGroup(groupId);
      setGroups((prev) => prev.filter((g) => g.id !== groupId));
      setMessages((prev) => {
        const copy = { ...prev };
        delete copy[groupId];
        return copy;
      });
      setUnreadCounts((prev) => {
        const copy = { ...prev };
        delete copy[groupId];
        return copy;
      });
    } catch (error) {
      console.error("[ChatContext] Delete group error:", error);
      throw error;
    }
  }, []);

  // Message operations
  const addMessage = useCallback(
    async (groupId, messageData) => {
      try {
        const message = {
          id: EnhancedStorageService.generateId(),
          groupId,
          text: messageData.text,
          senderId: messageData.senderId || currentUserId,
          senderName: messageData.senderName || "Unknown",
          createdAt: new Date().getTime(),
          read: false,
        };

        // Save to storage
        await EnhancedStorageService.saveMessage(groupId, message);

        // Update local state
        setMessages((prev) => ({
          ...prev,
          [groupId]: [...(prev[groupId] || []), message],
        }));

        // Update group last message
        await updateGroup(groupId, {
          lastMessage: message.text.substring(0, 50),
          lastMessageTime: new Date().getTime(),
        });

        return message;
      } catch (error) {
        console.error("[ChatContext] Add message error:", error);
        throw error;
      }
    },
    [currentUserId, updateGroup],
  );

  const getMessages = useCallback(
    (groupId) => {
      return messages[groupId] || [];
    },
    [messages],
  );

  // Typing indicators
  const setGroupTypingUser = useCallback((groupId, userId, isTyping) => {
    setTypingUsers((prev) => {
      const groupTypers = prev[groupId] || [];
      if (isTyping) {
        if (!groupTypers.includes(userId)) {
          return { ...prev, [groupId]: [...groupTypers, userId] };
        }
      } else {
        return {
          ...prev,
          [groupId]: groupTypers.filter((id) => id !== userId),
        };
      }
      return prev;
    });
  }, []);

  const getTypingUsers = useCallback(
    (groupId) => {
      return typingUsers[groupId] || [];
    },
    [typingUsers],
  );

  // Unread management
  const setUnreadCount = useCallback((groupId, count) => {
    setUnreadCounts((prev) => ({ ...prev, [groupId]: count }));
  }, []);

  const incrementUnreadCount = useCallback((groupId) => {
    setUnreadCounts((prev) => ({
      ...prev,
      [groupId]: (prev[groupId] || 0) + 1,
    }));
  }, []);

  const clearUnreadCount = useCallback((groupId) => {
    setUnreadCounts((prev) => ({ ...prev, [groupId]: 0 }));
  }, []);

  const getUnreadCount = useCallback(
    (groupId) => {
      return unreadCounts[groupId] || 0;
    },
    [unreadCounts],
  );

  // Utility functions
  const getGroupById = useCallback(
    (groupId) => {
      return groups.find((g) => g.id === groupId);
    },
    [groups],
  );

  const getAllGroups = useCallback(() => {
    return groups;
  }, [groups]);

  const getTotalUnreadCount = useCallback(() => {
    return Object.values(unreadCounts).reduce((sum, count) => sum + count, 0);
  }, [unreadCounts]);

  const value = {
    // State
    groups,
    messages,
    typingUsers,
    unreadCounts,
    loading,
    currentUserId,
    currentUserPhone,

    // Group operations
    createGroup,
    updateGroup,
    deleteGroup,
    getGroupById,
    getAllGroups,

    // Message operations
    addMessage,
    getMessages,

    // Typing indicators
    setGroupTypingUser,
    getTypingUsers,

    // Unread management
    setUnreadCount,
    incrementUnreadCount,
    clearUnreadCount,
    getUnreadCount,
    getTotalUnreadCount,

    // Utilities
    initializeChat,
  };

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
};

export const useChat = () => {
  const context = useContext(ChatContext);
  if (!context) {
    throw new Error("useChat must be used within ChatProvider");
  }
  return context;
};
