import { useEffect, useRef, useCallback } from "react";
import { io } from "socket.io-client";
import { useChat } from "../context/ChatContext";

/**
 * useSocket - Custom hook for Socket.IO integration with group chat
 *
 * Features:
 * - Manages socket connection lifecycle
 * - Emits and listens to group chat events
 * - Auto-reconnection
 * - Real-time message synchronization
 * - Typing indicators
 *
 * Events:
 * - group:create -> group:created
 * - group:message -> updates messages
 * - group:typing -> typing indicators
 */

export const useSocket = (serverUrl, userId, userName) => {
  const socketRef = useRef(null);
  const { addMessage, setGroupTypingUser } = useChat();
  const isConnectingRef = useRef(false);

  // Connect to socket server
  const connect = useCallback(() => {
    if (socketRef.current?.connected || isConnectingRef.current) {
      console.log("[useSocket] Already connected or connecting");
      return;
    }

    if (!serverUrl || !userId) {
      console.warn("[useSocket] Missing serverUrl or userId");
      return;
    }

    isConnectingRef.current = true;

    try {
      console.log("[useSocket] Connecting to:", serverUrl);

      socketRef.current = io(serverUrl, {
        transports: ["websocket"],
        reconnection: true,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 5000,
        reconnectionAttempts: Infinity,
        forceNew: false,
      });

      // Connection established
      socketRef.current.on("connect", () => {
        console.log(
          "[useSocket] Connected with socketId:",
          socketRef.current.id,
        );
        isConnectingRef.current = false;

        // Register user with server
        socketRef.current.emit("user:register", {
          userId,
          userName,
        });
      });

      // Receive new group message
      socketRef.current.on("group:message", async (message) => {
        console.log("[useSocket] Received group message:", message);
        try {
          await addMessage(message.groupId, {
            text: message.text,
            senderId: message.senderId,
            senderName: message.senderName,
          });
        } catch (error) {
          console.error("[useSocket] Error adding message:", error);
        }
      });

      // Receive typing indicator
      socketRef.current.on("group:typing", (data) => {
        const { groupId, userId: typingUserId, isTyping } = data;
        setGroupTypingUser(groupId, typingUserId, isTyping);
      });

      // Connection error
      socketRef.current.on("connect_error", (error) => {
        console.error("[useSocket] Connection error:", error);
        isConnectingRef.current = false;
      });

      // Disconnection
      socketRef.current.on("disconnect", (reason) => {
        console.log("[useSocket] Disconnected:", reason);
        isConnectingRef.current = false;
      });
    } catch (error) {
      console.error("[useSocket] Connect error:", error);
      isConnectingRef.current = false;
    }
  }, [serverUrl, userId, userName, addMessage, setGroupTypingUser]);

  // Disconnect socket
  const disconnect = useCallback(() => {
    if (socketRef.current) {
      console.log("[useSocket] Disconnecting socket");
      socketRef.current.disconnect();
      socketRef.current = null;
    }
  }, []);

  // Emit message to group
  const emitGroupMessage = useCallback(
    (groupId, text) => {
      if (!socketRef.current?.connected) {
        console.warn("[useSocket] Socket not connected");
        return false;
      }

      socketRef.current.emit("group:message", {
        groupId,
        text,
        senderId: userId,
        senderName: userName,
        createdAt: new Date().getTime(),
      });

      return true;
    },
    [userId, userName],
  );

  // Emit typing indicator
  const emitTyping = useCallback(
    (groupId, isTyping = true) => {
      if (!socketRef.current?.connected) {
        return;
      }

      socketRef.current.emit("group:typing", {
        groupId,
        userId,
        userName,
        isTyping,
      });
    },
    [userId, userName],
  );

  // Create new group
  const emitCreateGroup = useCallback(
    (groupData) => {
      if (!socketRef.current?.connected) {
        console.warn("[useSocket] Socket not connected - cannot create group");
        return false;
      }

      socketRef.current.emit("group:create", {
        ...groupData,
        adminId: userId,
        adminName: userName,
        createdAt: new Date().getTime(),
      });

      return true;
    },
    [userId, userName],
  );

  // Listen to group created event
  const onGroupCreated = useCallback((callback) => {
    if (socketRef.current) {
      socketRef.current.on("group:created", callback);
    }
  }, []);

  // Get socket instance
  const getSocket = useCallback(() => {
    return socketRef.current;
  }, []);

  // Check if connected
  const isConnected = useCallback(() => {
    return socketRef.current?.connected || false;
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      // Don't disconnect on unmount - let the app manage the lifecycle
      // disconnect();
    };
  }, []);

  return {
    connect,
    disconnect,
    isConnected,
    getSocket,
    emitGroupMessage,
    emitTyping,
    emitCreateGroup,
    onGroupCreated,
  };
};
