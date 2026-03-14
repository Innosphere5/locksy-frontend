import React from "react";
import { View, Text, StyleSheet, TouchableOpacity, Alert } from "react-native";
import EnhancedStorageService from "../utils/storageEnhanced";

/**
 * MessageBubble - Individual message component for chat
 *
 * Features:
 * - Sender/receiver differentiation
 * - Sender name for group chats
 * - Timestamp
 * - Modern bubble styling
 * - RTL/LTR support ready
 */

const MessageBubble = ({
  message,
  isOwn = false,
  showSenderName = false,
  index = 0,
  totalMessages = 1,
  onResend,
  onDelete,
}) => {
  // Determine if this message is adjacent to same sender
  const isContinuous = false; // Can be enhanced with message list logic

  const timeString = EnhancedStorageService.getTimeString(message.createdAt);

  const handleLongPress = () => {
    const options = [];
    const actions = [];

    if (isOwn) {
      if (message.isError && onResend) {
        options.push({ text: "🔄 Resend", onPress: onResend });
      }
      if (onDelete) {
        options.push({
          text: "🗑️ Delete",
          style: "destructive",
          onPress: onDelete,
        });
      }
    }

    if (options.length === 0) return;

    options.push({ text: "Cancel", style: "cancel" });

    Alert.alert("Message Options", "Choose an action", options);
  };

  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onLongPress={handleLongPress}
      style={[
        styles.container,
        {
          justifyContent: isOwn ? "flex-end" : "flex-start",
        },
      ]}
    >
      <View
        style={[
          styles.bubble,
          {
            backgroundColor: isOwn ? "#2563EB" : "#E8EEF1",
            borderTopLeftRadius: isOwn ? 18 : isContinuous ? 6 : 18,
            borderTopRightRadius: isOwn ? (isContinuous ? 6 : 18) : 18,
            borderBottomLeftRadius: 18,
            borderBottomRightRadius: 18,
            marginTop: isContinuous ? 2 : 8,
            borderWidth: message.isError ? 1 : 0,
            borderColor: message.isError ? "#E74C3C" : "transparent",
          },
        ]}
      >
        {/* Sender name for group chats */}
        {showSenderName && !isOwn && (
          <Text
            style={[
              styles.senderName,
              { color: isOwn ? "#90CAF9" : "#2563EB" },
            ]}
          >
            {message.senderName}
          </Text>
        )}

        {/* Message text */}
        <Text
          style={[
            styles.messageText,
            {
              color: isOwn ? "#FFFFFF" : "#2C3E50",
            },
          ]}
        >
          {message.text}
        </Text>

        {/* Timestamp & Status */}
        <View style={styles.footerContainer}>
          <Text
            style={[
              styles.timestamp,
              {
                color: isOwn ? "rgba(255,255,255,0.7)" : "#95A5A6",
              },
            ]}
          >
            {timeString}
          </Text>
          {isOwn && message.isError && (
            <Text style={styles.errorText}> • Failed</Text>
          )}
        </View>
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    marginVertical: 2,
    paddingHorizontal: 12,
    width: "100%",
  },
  bubble: {
    maxWidth: "85%",
    paddingVertical: 10,
    paddingHorizontal: 12,
    elevation: 1,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
  },
  senderName: {
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 4,
  },
  messageText: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "500",
  },
  timestamp: {
    fontSize: 11,
    fontWeight: "400",
  },
  footerContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 4,
  },
  errorText: {
    fontSize: 11,
    color: "#FFCDD2",
    fontWeight: "500",
  },
});

export default MessageBubble;
