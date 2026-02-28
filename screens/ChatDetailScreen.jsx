import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  FlatList,
  Platform,
  KeyboardAvoidingView,
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system/legacy";
import messageService from "../utils/messageService";
import connectionManager from "../utils/connectionManager";

/**
 * ChatDetailScreen - Phone-Number-Based Device-to-Device Messaging
 *
 * Uses global ConnectionManager which is initialized when app starts
 * - Connection is maintained throughout app lifetime
 * - Messages are sent through the global socket
 * - Offline messages are queued and sent when online
 */

const ChatDetailScreen = ({ navigation, route }) => {
  const { chat } = route.params || {};

  // Default fallback if no chat provided
  const chatData = chat || {
    id: "demo",
    name: "Contact",
    phoneNumber: "+919876543210",
    isNewChat: true,
  };

  const [messages, setMessages] = useState([]);
  const [messageText, setMessageText] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState("loading");
  const [isLoading, setIsLoading] = useState(true);
  const [selectedImages, setSelectedImages] = useState([]);
  const [showImagePreview, setShowImagePreview] = useState(false);

  const flatListRef = useRef(null);
  const unsubscribeRef = useRef([]);

  // Format time for display
  const formatTime = (timestamp) => {
    const date = new Date(timestamp);
    return date.toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  };

  // Pick image with file size validation (max 5MB)
  const handlePickImage = useCallback(async () => {
    try {
      const { status } =
        await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== "granted") {
        Alert.alert(
          "Permission Denied",
          "We need access to your photo library to send images.",
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: [ImagePicker.MediaType.Image],
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.8,
      });

      if (!result.canceled) {
        const imageUri = result.assets[0].uri;

        // Get file size
        const fileInfo = await FileSystem.getInfoAsync(imageUri);
        const fileSizeInMB = fileInfo.size / (1024 * 1024);

        if (fileSizeInMB > 5) {
          Alert.alert(
            "File Too Large",
            `Image is ${fileSizeInMB.toFixed(2)}MB. Maximum allowed size is 5MB.`,
          );
          return;
        }

        // Convert to base64 for storage
        const base64 = await FileSystem.readAsStringAsync(imageUri, {
          encoding: FileSystem.EncodingType.Base64,
        });

        setSelectedImages((prev) => [
          ...prev,
          {
            id: `img_${Date.now()}`,
            uri: imageUri,
            base64,
            size: fileSizeInMB,
          },
        ]);
        setShowImagePreview(true);
      }
    } catch (error) {
      console.error("[ChatDetail] Error picking image:", error);
      Alert.alert("Error", "Failed to pick image. Please try again.");
    }
  }, []);

  // Remove selected image from preview
  const handleRemoveImage = useCallback((imageId) => {
    setSelectedImages((prev) => prev.filter((img) => img.id !== imageId));
  }, []);

  // Load message history from local storage
  const loadMessages = useCallback(async () => {
    try {
      setIsLoading(true);
      const storedMessages = await messageService.getMessages(
        chatData.phoneNumber,
      );
      console.log(
        `[ChatDetail] Loaded ${storedMessages.length} messages from storage`,
      );
      setMessages(storedMessages);
    } catch (error) {
      console.error("[ChatDetail] Error loading messages:", error);
    } finally {
      setIsLoading(false);
    }
  }, [chatData.phoneNumber]);

  // Initialize on mount - load messages and setup listeners
  useEffect(() => {
    console.log("[ChatDetail] Screen mounted for:", chatData.phoneNumber);

    loadMessages();

    return () => {
      console.log("[ChatDetail] Screen unmounted");
    };
  }, [chatData.phoneNumber, loadMessages]);

  // Setup socket listeners for incoming messages
  useEffect(() => {
    // Listen for new messages from this contact
    const unsubscribeMessage = connectionManager.on(
      "new_message",
      async (message) => {
        console.log("[ChatDetail] 📨 New message from:", message.from);
        console.log("[ChatDetail] Message object:", message);
        console.log(
          "[ChatDetail] Images in message:",
          message.images?.length || 0,
        );

        // Only process if it's from the contact we're viewing
        if (message.from === chatData.phoneNumber) {
          const receivedMessage = {
            id: message.id || `msg_${Date.now()}`,
            text: message.text || "",
            images: message.images || [],
            isSent: false,
            from: message.from,
            timestamp: message.timestamp || new Date().toISOString(),
            delivered: true,
            read: false,
          };

          console.log(
            "[ChatDetail] Processing received message with",
            receivedMessage.images.length,
            "images",
          );

          // Add to display
          setMessages((prev) => {
            // Avoid duplicates
            if (prev.find((m) => m.id === receivedMessage.id)) {
              console.log("[ChatDetail] Ignoring duplicate message");
              return prev;
            }
            return [...prev, receivedMessage];
          });

          // Store in local storage
          try {
            await messageService.saveMessage(receivedMessage);
          } catch (error) {
            console.error("[ChatDetail] Error saving received message:", error);
          }
        }
      },
    );

    // Listen for connection status changes
    const unsubscribeStatus = connectionManager.on(
      "connection_status",
      (data) => {
        console.log("[ChatDetail] Connection status:", data.status);
        setConnectionStatus(data.status);
      },
    );

    // Assume connected if not explicitly told otherwise
    if (connectionManager.isConnected()) {
      setConnectionStatus("connected");
    }

    return () => {
      unsubscribeMessage();
      unsubscribeStatus();
    };
  }, [chatData.phoneNumber]);

  // Auto-scroll to latest message
  useEffect(() => {
    if (messages.length > 0) {
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 100);
    }
  }, [messages]);

  // Send message through global connection manager
  const handleSend = useCallback(async () => {
    if (!messageText.trim() && selectedImages.length === 0) return;

    const text = messageText.trim();
    // Extract images BEFORE clearing state
    const imagesToSend = selectedImages.map((img) => img.base64);

    console.log(
      "[ChatDetail] 🖼️ Images to send:",
      imagesToSend.length,
      "images",
    );
    imagesToSend.forEach((img, idx) => {
      console.log(
        `[ChatDetail] Image ${idx + 1} size: ${(img.length / 1024).toFixed(2)}KB`,
      );
    });

    setMessageText("");
    setSelectedImages([]);
    setShowImagePreview(false);
    setIsSending(true);

    // Create optimistic message
    const messageId = `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const sentMessage = {
      id: messageId,
      text,
      images: imagesToSend,
      isSent: true,
      from: connectionManager.getPhoneNumber(),
      to: chatData.phoneNumber,
      timestamp: new Date().toISOString(),
      delivered: false,
      pending: false,
    };

    // Show immediately
    setMessages((prev) => [...prev, sentMessage]);

    try {
      console.log("[ChatDetail] 📤 Sending message to:", chatData.phoneNumber);
      console.log("[ChatDetail] Images to send:", imagesToSend.length);

      // Send through connection manager
      const result = await connectionManager.sendMessage(
        chatData.phoneNumber,
        text,
        imagesToSend,
      );

      // Update status
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? {
                ...m,
                delivered: result.delivered,
                pending: !result.delivered,
              }
            : m,
        ),
      );

      // Store in local storage
      try {
        await messageService.saveMessage(sentMessage);
      } catch (error) {
        console.error("[ChatDetail] Error saving sent message:", error);
      }
    } catch (error) {
      console.error("[ChatDetail] Send error:", error);

      // Mark as error
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId ? { ...m, error: true, pending: false } : m,
        ),
      );

      Alert.alert("Send Error", error.message);
    } finally {
      setIsSending(false);
    }
  }, [messageText, selectedImages]);

  // Render individual message
  const renderMessage = ({ item }) => {
    const isOwn = item.isSent;
    const hasImages = item.images && item.images.length > 0;

    return (
      <View
        style={[styles.messageRow, isOwn ? styles.sentRow : styles.receivedRow]}
      >
        <View
          style={[
            styles.messageBubble,
            isOwn ? styles.sentBubble : styles.receivedBubble,
          ]}
        >
          {/* Images Section */}
          {hasImages && (
            <ScrollView
              horizontal
              scrollEnabled={hasImages && item.images.length > 1}
              style={styles.imagesContainer}
            >
              {item.images.map((imageBase64, idx) => (
                <TouchableOpacity
                  key={`${item.id}_img_${idx}`}
                  activeOpacity={0.7}
                  onLongPress={() => {
                    Alert.alert("Delete Image", "Remove this image?", [
                      {
                        text: "Delete",
                        style: "destructive",
                        onPress: async () => {
                          try {
                            const updatedMessage = {
                              ...item,
                              images: item.images.filter((_, i) => i !== idx),
                            };
                            setMessages((prev) =>
                              prev.map((m) =>
                                m.id === item.id ? updatedMessage : m,
                              ),
                            );
                            await messageService.saveMessage(updatedMessage);
                            console.log("[ChatDetail] Image deleted");
                          } catch (error) {
                            console.error(
                              "[ChatDetail] Error deleting image:",
                              error,
                            );
                            Alert.alert("Error", "Failed to delete image");
                          }
                        },
                      },
                      { text: "Cancel", style: "cancel" },
                    ]);
                  }}
                >
                  <Image
                    source={{ uri: `data:image/jpeg;base64,${imageBase64}` }}
                    style={styles.messageImage}
                  />
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}

          {/* Text Section */}
          {item.text && (
            <Text
              style={[
                styles.messageText,
                isOwn ? styles.sentText : styles.receivedText,
              ]}
            >
              {item.text}
            </Text>
          )}

          <View style={styles.messageFooter}>
            <Text
              style={[
                styles.messageTime,
                isOwn ? styles.sentTime : styles.receivedTime,
              ]}
            >
              {formatTime(item.timestamp)}
            </Text>

            {isOwn && (
              <View style={styles.deliveryStatus}>
                {item.error ? (
                  <Ionicons name="alert-circle" size={12} color="#ef4444" />
                ) : item.pending ? (
                  <>
                    <Ionicons name="time-outline" size={12} color="#f97316" />
                  </>
                ) : item.delivered ? (
                  <Ionicons
                    name="checkmark-done-sharp"
                    size={12}
                    color="#2563eb"
                  />
                ) : (
                  <Ionicons
                    name="ellipsis-horizontal"
                    size={12}
                    color="#9ca3af"
                  />
                )}
              </View>
            )}
          </View>

          {isOwn && item.pending && (
            <Text style={styles.pendingLabel}>Pending...</Text>
          )}
        </View>
      </View>
    );
  };

  // Render empty message list
  const renderEmpty = () => (
    <View style={styles.emptyContainer}>
      <Ionicons name="chatbubble-ellipses-outline" size={48} color="#d1d5db" />
      <Text style={styles.emptyTitle}>No messages yet</Text>
      <Text style={styles.emptySubtitle}>
        Start the conversation with {chatData.name}
      </Text>
    </View>
  );

  // Render connection status bar
  const renderStatusBar = () => {
    if (connectionStatus === "connected") {
      return null;
    }

    let statusText = "";
    let statusColor = "#ef4444";

    switch (connectionStatus) {
      case "loading":
        statusText = "Initializing...";
        statusColor = "#f97316";
        break;
      case "disconnected":
        statusText = "Reconnecting...";
        statusColor = "#f97316";
        break;
      case "error":
        statusText = "Connection failed";
        statusColor = "#ef4444";
        break;
      default:
        return null;
    }

    return (
      <View style={[styles.statusBar, { backgroundColor: statusColor }]}>
        <Text style={styles.statusText}>{statusText}</Text>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
    >
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
        >
          <Ionicons name="chevron-back" size={28} color="#1f2937" />
        </TouchableOpacity>

        <View style={styles.headerInfo}>
          <Text style={styles.headerName}>{chatData.name}</Text>
          <Text style={styles.headerPhone}>{chatData.phoneNumber}</Text>
        </View>

        <View style={styles.headerIcons}>
          <TouchableOpacity style={styles.iconButton}>
            <Ionicons name="call-outline" size={24} color="#2563eb" />
          </TouchableOpacity>
          <TouchableOpacity style={styles.iconButton}>
            <Ionicons
              name="information-circle-outline"
              size={24}
              color="#2563eb"
            />
          </TouchableOpacity>
        </View>
      </View>

      {/* Status Bar */}
      {renderStatusBar()}

      {/* Messages List */}
      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#2563eb" />
          <Text style={styles.loadingText}>Loading messages...</Text>
        </View>
      ) : (
        <FlatList
          ref={flatListRef}
          data={messages}
          renderItem={renderMessage}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.messageList}
          ListEmptyComponent={renderEmpty}
          onEndReachedThreshold={0.5}
        />
      )}

      {/* Input Area */}
      <View style={styles.inputContainer}>
        {/* Image Preview */}
        {showImagePreview && selectedImages.length > 0 && (
          <View style={styles.imagePreviewContainer}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.imagePreviewScroll}
            >
              {selectedImages.map((image) => (
                <View key={image.id} style={styles.previewImageWrapper}>
                  <Image
                    source={{ uri: image.uri }}
                    style={styles.previewImage}
                  />
                  <TouchableOpacity
                    style={styles.removeImageButton}
                    onPress={() => handleRemoveImage(image.id)}
                  >
                    <Ionicons name="close-circle" size={24} color="#ef4444" />
                  </TouchableOpacity>
                  <Text style={styles.imageSizeLabel}>
                    {image.size.toFixed(2)}MB
                  </Text>
                </View>
              ))}
            </ScrollView>
          </View>
        )}

        <View style={styles.inputBox}>
          <TouchableOpacity
            style={styles.imageButton}
            onPress={handlePickImage}
          >
            <Ionicons name="image-outline" size={24} color="#2563eb" />
          </TouchableOpacity>

          <TextInput
            style={styles.textInput}
            placeholder="Type a message..."
            placeholderTextColor="#9ca3af"
            value={messageText}
            onChangeText={setMessageText}
            editable={!isLoading}
            multiline
            maxLength={5000}
          />

          <TouchableOpacity
            style={[
              styles.sendButton,
              (!messageText.trim() &&
                selectedImages.length === 0 &&
                styles.sendButtonDisabled) ||
                (isSending && styles.sendButtonDisabled),
            ]}
            onPress={handleSend}
            disabled={
              (!messageText.trim() && selectedImages.length === 0) || isSending
            }
          >
            {isSending ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Ionicons name="send" size={20} color="#ffffff" />
            )}
          </TouchableOpacity>
        </View>

        {connectionStatus !== "connected" && (
          <Text style={styles.connectionWarning}>
            Messages will send when connected
          </Text>
        )}
      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: Platform.OS === "ios" ? 60 : 40,
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
  },
  backButton: {
    padding: 8,
    marginRight: 12,
  },
  headerInfo: {
    flex: 1,
  },
  headerName: {
    fontSize: 18,
    fontWeight: "700",
    color: "#111827",
    marginBottom: 2,
  },
  headerPhone: {
    fontSize: 12,
    color: "#6b7280",
    fontWeight: "500",
  },
  headerIcons: {
    flexDirection: "row",
    gap: 12,
  },
  iconButton: {
    padding: 8,
  },
  statusBar: {
    paddingVertical: 8,
    alignItems: "center",
  },
  statusText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "600",
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: 16,
  },
  loadingText: {
    fontSize: 14,
    color: "#6b7280",
    fontWeight: "500",
  },
  messageList: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexGrow: 1,
    justifyContent: "flex-end",
  },
  messageRow: {
    marginVertical: 4,
    flexDirection: "row",
  },
  sentRow: {
    justifyContent: "flex-end",
  },
  receivedRow: {
    justifyContent: "flex-start",
  },
  messageBubble: {
    maxWidth: "75%",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
  },
  sentBubble: {
    backgroundColor: "#2563eb",
    borderBottomRightRadius: 4,
  },
  receivedBubble: {
    backgroundColor: "#f3f4f6",
    borderBottomLeftRadius: 4,
  },
  messageText: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "500",
  },
  sentText: {
    color: "#ffffff",
  },
  receivedText: {
    color: "#111827",
  },
  messageFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 4,
  },
  messageTime: {
    fontSize: 11,
    fontWeight: "500",
  },
  sentTime: {
    color: "#e0e7ff",
  },
  receivedTime: {
    color: "#9ca3af",
  },
  deliveryStatus: {
    marginLeft: 4,
  },
  pendingLabel: {
    fontSize: 9,
    color: "#f97316",
    fontWeight: "600",
    marginTop: 4,
    fontStyle: "italic",
  },
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: 12,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: "#374151",
  },
  emptySubtitle: {
    fontSize: 13,
    color: "#9ca3af",
    textAlign: "center",
    paddingHorizontal: 30,
  },
  inputContainer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    paddingBottom: Platform.OS === "ios" ? 28 : 12,
    backgroundColor: "#ffffff",
    borderTopWidth: 1,
    borderTopColor: "#e5e7eb",
  },
  inputBox: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 10,
  },
  textInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: "#111827",
    maxHeight: 100,
  },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#2563eb",
    justifyContent: "center",
    alignItems: "center",
  },
  sendButtonDisabled: {
    backgroundColor: "#d1d5db",
  },
  imageButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#f0f9ff",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#2563eb",
  },
  imagePreviewContainer: {
    backgroundColor: "#f9fafb",
    borderTopWidth: 1,
    borderTopColor: "#e5e7eb",
    paddingVertical: 12,
    marginBottom: 12,
  },
  imagePreviewScroll: {
    paddingHorizontal: 16,
  },
  previewImageWrapper: {
    marginRight: 12,
    alignItems: "center",
  },
  previewImage: {
    width: 80,
    height: 80,
    borderRadius: 8,
    backgroundColor: "#e5e7eb",
  },
  removeImageButton: {
    position: "absolute",
    top: -8,
    right: -8,
    backgroundColor: "#ffffff",
    borderRadius: 12,
  },
  imageSizeLabel: {
    fontSize: 10,
    color: "#6b7280",
    marginTop: 4,
    fontWeight: "500",
  },
  imagesContainer: {
    marginBottom: 8,
  },
  messageImage: {
    width: 200,
    height: 200,
    borderRadius: 8,
    marginBottom: 4,
    backgroundColor: "#e5e7eb",
  },
  connectionWarning: {
    fontSize: 11,
    color: "#ef4444",
    fontWeight: "500",
    marginTop: 8,
    textAlign: "center",
  },
});

export default ChatDetailScreen;
