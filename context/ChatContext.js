import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
} from "react";
import { AppState } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import AsyncStorage from "@react-native-async-storage/async-storage";
import EnhancedStorageService from "../utils/storageEnhanced";
import connectionManager from "../utils/connectionManager";
import socketService from "../utils/socketService";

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
  const [pendingInvitation, setPendingInvitation] = useState(null); // { visible: boolean, group: Group }

  // Initialize on mount - Load from AsyncStorage
  useEffect(() => {
    initializeChat();

    const subscription = AppState.addEventListener("change", async (nextAppState) => {
      // If returning to foreground ("active")
      if (nextAppState === "active") {
        try {
          console.log("[ChatContext] Returned to foreground. Wiping messages (Contacts preserved).");
          // Wipe from local storage (excluding Contacts and Vault)
          await EnhancedStorageService.clearAllChatData();
          // Clear React state (Messages/Unread) but keep groups
          setMessages({});
          setUnreadCounts({});
        } catch (e) {
          console.error("Error wiping data on resume:", e);
        }
      }
    });

    return () => {
      subscription.remove();
    };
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

      let normalizedPhone = null;
      if (userPhone) {
        normalizedPhone = socketService.normalizePhoneNumber(userPhone);
        setCurrentUserPhone(normalizedPhone);
      }

      // Load ALL groups from storage
      const allStoredGroups = await EnhancedStorageService.getGroups();

      // Filter groups where user is a member (by phone number)
      const userGroups = normalizedPhone
        ? allStoredGroups.filter((group) => {
          // Check if user's phone is in group members
          if (Array.isArray(group.members)) {
            return group.members.some((member) => {
              // Handle both string phone and object with phoneNumber property
              const memberPhone =
                typeof member === "string" ? member : member.phoneNumber;
              return socketService.normalizePhoneNumber(memberPhone) === normalizedPhone;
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

  // Add listeners for incoming group sync events
  useEffect(() => {
    const unsubAdded = connectionManager.on("group_added", async (data) => {
      try {
        const { group } = data;
        // Check if we already have it
        const currentGroups = await EnhancedStorageService.getGroups();
        const isInReactState = groups.find((g) => g.id === group.id) || currentGroups.find((g) => g.id === group.id);

        // Even if SQLite has it due to connectionManager saving it fractions of a millisecond earlier,
        // we must still push it to React State so the screen updates for Person B!
        // We only save to SQLite if it's genuinely missing from the DB.
        if (!currentGroups.find((g) => g.id === group.id)) {
          await EnhancedStorageService.saveGroup(group);
        }

        const rawPhone = connectionManager.getPhoneNumber() || await AsyncStorage.getItem("userPhoneNumber");
        const userPhone = socketService.normalizePhoneNumber(rawPhone);

        const isMember = group.members.some(
          (m) => socketService.normalizePhoneNumber(m.phoneNumber || m) === userPhone
        );

        const myStatus = group.members.find(
          (m) => socketService.normalizePhoneNumber(m.phoneNumber || m) === userPhone
        )?.status;

        if (isMember) {
          if (myStatus === 'pending') {
            console.log("[ChatContext] 🔔 Received group invitation:", group.name);
            setPendingInvitation({ visible: true, group });
          } else {
            // Update React State so the UI populates immediately
            setGroups((prev) => {
              if (prev.find(g => g.id === group.id)) return prev;
              return [group, ...prev];
            });
            setMessages((prev) => {
              if (prev[group.id]) return prev;
              return { ...prev, [group.id]: [] };
            });
          }
        }
      } catch (err) {
        console.error("[ChatContext] Failed to process group_added", err);
      }
    });

    const unsubUpdated = connectionManager.on("group_updated", async (data) => {
      try {
        const { group } = data;
        console.log("[ChatContext] Received updated group via socket:", group.name);
        const rawUserPhone =
          connectionManager.getPhoneNumber() ||
          (await AsyncStorage.getItem("userPhoneNumber"));
        const userPhone = socketService.normalizePhoneNumber(rawUserPhone);

        const isMember = !!userPhone && Array.isArray(group.members)
          ? group.members.some((m) => socketService.normalizePhoneNumber(m.phoneNumber || m) === userPhone)
          : false;

        if (!isMember) {
          // User was removed from the group: purge locally so it disappears immediately.
          await EnhancedStorageService.deleteGroup(group.id);
          setGroups((prev) => prev.filter((g) => g.id !== group.id));
          setMessages((prev) => {
            const copy = { ...prev };
            delete copy[group.id];
            return copy;
          });
          return;
        }

        await EnhancedStorageService.updateGroup(group.id, group);
        setGroups((prev) =>
          prev.map((g) => (g.id === group.id ? { ...g, ...group } : g)),
        );
      } catch (err) {
        console.error("[ChatContext] Failed to process group_updated", err);
      }
    });

    const unsubDeleted = connectionManager.on("group_deleted", async (data) => {
      try {
        const { groupId } = data;
        console.log("[ChatContext] Received group_deleted via socket for ID:", groupId);
        
        // Remove from storage
        await EnhancedStorageService.deleteGroup(groupId);
        
        // Update state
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
      } catch (err) {
        console.error("[ChatContext] Failed to process group_deleted", err);
      }
    });

    const unsubWipe = connectionManager.on("wipe_data", () => {
      console.log("[ChatContext] 🧹 Received wipe_data request. Clearing messages UI.");
      setMessages({});
      setUnreadCounts({});
    });

    return () => {
      unsubAdded();
      unsubUpdated();
      unsubDeleted();
      unsubWipe();
    };
  }, []);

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

  const acceptGroupInvitation = useCallback(async (group) => {
    try {
      console.log("[ChatContext] Accepting group invitation:", group.name);
      
      const updatedMembers = group.members.map(m => {
        if (socketService.normalizePhoneNumber(m.phoneNumber || m) === currentUserPhone) {
          return { ...m, status: 'accepted' };
        }
        return m;
      });

      const updatedGroup = { ...group, members: updatedMembers };

      // Save locally
      await EnhancedStorageService.saveGroup(updatedGroup);
      
      // Update UI state
      setGroups(prev => [updatedGroup, ...prev]);
      setMessages(prev => ({ ...prev, [group.id]: [] }));
      setPendingInvitation(null);

      // Broadcast update to other members
      try {
        await connectionManager.updateGroupMembers(updatedGroup);
      } catch (err) {
        console.warn("[ChatContext] Failed to broadcast group acceptance:", err);
      }

    } catch (error) {
      console.error("[ChatContext] Accept invitation error:", error);
    }
  }, [currentUserPhone]);

  const declineGroupInvitation = useCallback(async (group) => {
    try {
      console.log("[ChatContext] Declining group invitation:", group.name);
      
      const updatedMembers = group.members.map(m => {
        if (socketService.normalizePhoneNumber(m.phoneNumber || m) === currentUserPhone) {
          return { ...m, status: 'declined' };
        }
        return m;
      });

      const updatedGroup = { ...group, members: updatedMembers };
      setPendingInvitation(null);

      // Broadcast decline to other members
      try {
        await connectionManager.updateGroupMembers(updatedGroup);
      } catch (err) {
        console.warn("[ChatContext] Failed to broadcast group decline:", err);
      }
    } catch (error) {
      console.error("[ChatContext] Decline invitation error:", error);
    }
  }, [currentUserPhone]);

  // Message operations
  const addMessage = useCallback(
    async (groupId, messageData) => {
      try {
        const message = {
          id: messageData.id || EnhancedStorageService.generateId(),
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
    pendingInvitation,
    setPendingInvitation,

    // Group operations
    createGroup,
    updateGroup,
    deleteGroup,
    acceptGroupInvitation,
    declineGroupInvitation,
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
    clearMessagesForChat: useCallback((chatId) => {
      setMessages((prev) => {
        const copy = { ...prev };
        delete copy[chatId];
        return copy;
      });
      setUnreadCounts((prev) => {
        const copy = { ...prev };
        delete copy[chatId];
        return copy;
      });
    }, []),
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
