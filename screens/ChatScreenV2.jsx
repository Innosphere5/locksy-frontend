import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  StatusBar,
  FlatList,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  Keyboard,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useIsFocused } from "@react-navigation/native";
import { useChat } from "../context/ChatContext";
import { useSocket } from "../hooks/useSocket";
import MessageBubble from "../components/MessageBubble";
import TypingIndicator from "../components/TypingIndicator";
import EnhancedStorageService from "../utils/storageEnhanced";
import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * ChatScreen - Real-time group chat
 *
 * Features:
 * - Load messages from AsyncStorage instantly
 * - Real-time message sync via Socket.IO
 * - Typing indicators
 * - Auto-scroll to latest message
 * - Message input with emoji support
 * - Keyboard avoiding view
 * - Sender name in group messages
 */

const SOCKET_SERVER_URL = "http://192.168.1.2:3000"; // Update with your server URL

const ChatScreen = ({ navigation, route }) => {
  const { groupId, groupName, groupColor } = route.params;
  const isFocused = useIsFocused();

  // Chat state
  const {
    getMessages,
    addMessage,
    getTypingUsers,
    clearUnreadCount,
    currentUserId,
  } = useChat();

  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [typingUsers, setTypingUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [userName, setUserName] = useState("User");

  // Refs
  const flatListRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const isTypingRef = useRef(false);

  // Socket setup
  const { connect, disconnect, isConnected, emitGroupMessage, onGroupCreated } =
    useSocket(SOCKET_SERVER_URL, currentUserId, userName);

  // Load initial data from AsyncStorage
  useEffect(() => {
    const loadChatData = async () => {
      try {
        setLoading(true);

        // Load user name
        const storedUserName = await AsyncStorage.getItem("userName");
        if (storedUserName) {
          setUserName(storedUserName);
        }

        // Load messages from AsyncStorage (instant load)
        const cachedMessages =
          await EnhancedStorageService.getMessages(groupId);
        setMessages(cachedMessages);

        // Clear unread count
        await clearUnreadCount(groupId);

        setLoading(false);
      } catch (error) {
        console.error("[ChatScreen] Load data error:", error);
        setLoading(false);
      }
    };

    loadChatData();
  }, [groupId, clearUnreadCount]);

  const { clearMessagesForChat } = useChat();

  // AUTO-DELETE: Purge messages on exit
  useEffect(() => {
    return () => {
      if (groupId) {
        console.log(`[ChatScreenV2] 🛡️ Leaving chat ${groupId}. Purging messages.`);
        EnhancedStorageService.clearChatMessages(groupId);
        clearMessagesForChat(groupId);
      }
    };
  }, [groupId, clearMessagesForChat]);

  // Connect to socket when screen is focused
  useFocusEffect(
    useCallback(() => {
      // Only connect if socket is not already connected
      if (!isConnected()) {
        connect();
      }

      return () => {
        // Optionally disconnect on blur - but usually keep connection alive
        // disconnect();
      };
    }, [connect, isConnected]),
  );

  // Listen to real-time messages
  useEffect(() => {
    const setupMessageListener = async () => {
      // In a real implementation, you would listen to socket messages here
      // For now, we'll implement the message via addMessage from context
    };

    setupMessageListener();
  }, [groupId]);

  // Update typing users from context
  useEffect(() => {
    const updateTyping = () => {
      const typersFromContext = getTypingUsers(groupId);
      setTypingUsers(typersFromContext);
    };

    updateTyping();

    const interval = setInterval(updateTyping, 500);
    return () => clearInterval(interval);
  }, [groupId, getTypingUsers]);

  // Scroll to bottom when messages change
  useEffect(() => {
    if (messages.length > 0) {
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 100);
    }
  }, [messages]);

  // Handle input text change
  const handleInputChange = (text) => {
    setInputText(text);

    // Send typing indicator
    if (!isTypingRef.current && text.length > 0 && isConnected()) {
      isTypingRef.current = true;
      // Emit typing indicator (in real implementation)
    }

    // Clear existing timeout
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    // Set timeout to stop typing indicator
    typingTimeoutRef.current = setTimeout(() => {
      if (isTypingRef.current && isConnected()) {
        isTypingRef.current = false;
        // Emit stop typing indicator (in real implementation)
      }
    }, 3000);
  };

  // Send message
  const handleSendMessage = async () => {
    if (!inputText.trim()) {
      return;
    }

    setIsSending(true);

    try {
      // Add message to local state immediately (optimistic update)
      const newMessage = {
        id: EnhancedStorageService.generateId(),
        groupId,
        text: inputText.trim(),
        senderId: currentUserId,
        senderName: userName,
        createdAt: new Date().getTime(),
      };

      setMessages((prev) => [...prev, newMessage]);
      setInputText("");

      // Save to AsyncStorage
      await EnhancedStorageService.saveMessage(groupId, newMessage);

      // Emit via socket (if connected)
      if (isConnected()) {
        emitGroupMessage(groupId, inputText.trim());
      }

      // Update context
      await addMessage(groupId, {
        id: newMessage.id,
        text: inputText.trim(),
        senderId: currentUserId,
        senderName: userName,
      });

      // Stop typing indicator
      isTypingRef.current = false;
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
    } catch (error) {
      console.error("[ChatScreen] Send message error:", error);
      // Let the user retry later by updating the local message state
      setMessages((prev) =>
        prev.map((m) =>
          m.id === newMessage.id ? { ...m, isError: true } : m
        )
      );
      Alert.alert("Error", "Failed to send message");
    } finally {
      setIsSending(false);
    }
  };

  // Handle message resend
  const handleResend = async (failedMessage) => {
    try {
      // Clear error state optimistically
      setMessages((prev) =>
        prev.map((m) =>
          m.id === failedMessage.id ? { ...m, isError: false } : m
        )
      );

      // Emit via socket (if connected)
      if (isConnected()) {
        emitGroupMessage(groupId, failedMessage.text);
      } else {
        throw new Error("Socket disconnected");
      }

      console.log("[ChatScreen] ✅ Message resent successfully");
    } catch (error) {
      console.error("[ChatScreen] Resend failed:", error);
      // Reset to error state
      setMessages((prev) =>
        prev.map((m) =>
          m.id === failedMessage.id ? { ...m, isError: true } : m
        )
      );
    }
  };

  // Handle message deletion
  const handleDelete = async (messageId) => {
    Alert.alert("Delete Message", "Remove this message?", [
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          // Optimistic local deletion
          setMessages((prev) => prev.filter((m) => m.id !== messageId));
          try {
            // NOTE: Add your socket delete emit here or via your connection manager
            await EnhancedStorageService.deleteMessage(groupId, messageId);
          } catch (error) {
            console.error("[ChatScreen] Delete error:", error);
          }
        }
      },
      { text: "Cancel", style: "cancel" }
    ]);
  };

  // Render message item
  const renderMessage = ({ item, index }) => {
    const isOwnMessage = item.senderId === currentUserId;
    const showSenderName = !isOwnMessage;

    return (
      <MessageBubble
        message={item}
        isOwn={isOwnMessage}
        showSenderName={showSenderName}
        index={index}
        totalMessages={messages.length}
        onResend={() => handleResend(item)}
        onDelete={() => handleDelete(item.id)}
      />
    );
  };

  // Render header
  const renderHeader = () => (
    <View style={styles.headerContainer}>
      <TouchableOpacity
        style={styles.backButton}
        onPress={() => navigation.goBack()}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
      >
        <Ionicons name="chevron-back" size={28} color="#2563EB" />
      </TouchableOpacity>

      <View style={styles.headerInfo}>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {groupName}
        </Text>
        {isConnected() && (
          <View style={styles.statusBadge}>
            <View style={styles.statusDot} />
            <Text style={styles.statusText}>Connected</Text>
          </View>
        )}
      </View>

      <TouchableOpacity
        style={styles.infoButton}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
      >
        <Ionicons name="information-circle-outline" size={24} color="#2563EB" />
      </TouchableOpacity>
    </View>
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
        {renderHeader()}
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#2563EB" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      {renderHeader()}

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.contentContainer}
        keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
      >
        {/* Messages List */}
        <FlatList
          ref={flatListRef}
          data={messages}
          renderItem={renderMessage}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.messagesList}
          onEndReachedThreshold={0.5}
          scrollIndicatorInsets={{ right: 1 }}
          ListEmptyComponent={
            <View style={styles.emptyMessages}>
              <Ionicons
                name="chatbubble-ellipses-outline"
                size={60}
                color="#BDC3C7"
              />
              <Text style={styles.emptyText}>No messages yet</Text>
              <Text style={styles.emptySubtext}>
                Start the conversation by sending a message
              </Text>
            </View>
          }
        />

        {/* Typing Indicator */}
        {typingUsers.length > 0 && <TypingIndicator users={typingUsers} />}

        {/* Input Area */}
        <View style={styles.inputContainer}>
          {/* Message Input */}
          <View style={styles.inputBox}>
            <TextInput
              style={styles.textInput}
              placeholder="Message..."
              placeholderTextColor="#95A5A6"
              value={inputText}
              onChangeText={handleInputChange}
              multiline
              maxLength={500}
              editable={!isSending}
            />

            {/* Emoji Button */}
            <TouchableOpacity
              style={styles.emojiButton}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.emojiText}>😊</Text>
            </TouchableOpacity>
          </View>

          {/* Send Button */}
          <TouchableOpacity
            style={[
              styles.sendButton,
              {
                opacity: inputText.trim().length === 0 || isSending ? 0.5 : 1,
              },
            ]}
            onPress={handleSendMessage}
            disabled={inputText.trim().length === 0 || isSending}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            {isSending ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Ionicons name="send" size={20} color="#FFFFFF" />
            )}
          </TouchableOpacity>
        </View>

        {/* Connection Status */}
        {!isConnected() && (
          <View style={styles.offlineBanner}>
            <Ionicons name="wifi-outline" size={16} color="#F39C12" />
            <Text style={styles.offlineText}>
              Offline - Messages will sync when connected
            </Text>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  headerContainer: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#E8EEF1",
    backgroundColor: "#FFFFFF",
  },
  backButton: {
    padding: 8,
  },
  headerInfo: {
    flex: 1,
    marginLeft: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#2C3E50",
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 4,
    gap: 4,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#27AE60",
  },
  statusText: {
    fontSize: 11,
    color: "#27AE60",
    fontWeight: "500",
  },
  infoButton: {
    padding: 8,
  },
  contentContainer: {
    flex: 1,
    backgroundColor: "#F7F9FC",
  },
  messagesList: {
    flexGrow: 1,
    paddingVertical: 12,
    justifyContent: "flex-end",
  },
  emptyMessages: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 20,
  },
  emptyText: {
    fontSize: 18,
    fontWeight: "600",
    color: "#7F8C8D",
    marginTop: 12,
  },
  emptySubtext: {
    fontSize: 13,
    color: "#95A5A6",
    marginTop: 6,
    textAlign: "center",
  },
  inputContainer: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 12,
    paddingVertical: 12,
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#E8EEF1",
    gap: 8,
  },
  inputBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F0F3F6",
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  textInput: {
    flex: 1,
    fontSize: 15,
    color: "#2C3E50",
    maxHeight: 100,
    paddingVertical: 8,
  },
  emojiButton: {
    padding: 6,
  },
  emojiText: {
    fontSize: 20,
  },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#2563EB",
    justifyContent: "center",
    alignItems: "center",
    elevation: 2,
    shadowColor: "#2563EB",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
  },
  offlineBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FEF5E7",
    paddingVertical: 8,
    paddingHorizontal: 12,
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: "#F39C12",
  },
  offlineText: {
    fontSize: 12,
    color: "#D68910",
    fontWeight: "500",
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
});

export default ChatScreen;
