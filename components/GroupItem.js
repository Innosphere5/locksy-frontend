import React from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Image,
  Animated,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import EnhancedStorageService from "../utils/storageEnhanced";
import connectionManager from "../utils/connectionManager";

/**
 * GroupItem - Rendered in FlatList for group list
 *
 * Features:
 * - Avatar with group initials
 * - Group name and last message
 * - Timestamp
 * - Unread badge
 * - Modern styling with shadows
 */

const GroupItem = ({ group, unreadCount = 0, onPress, onLongPress, onAvatarPress }) => {
  const initials = EnhancedStorageService.getGroupInitials(group.name);
  const avatarColor =
    group.color || EnhancedStorageService.getAvatarColor(group.id);
  const timeAgo = group.lastMessageTime
    ? EnhancedStorageService.getTimeAgo(group.lastMessageTime)
    : "now";

  const resolveAvatarUri = (avatar) => {
    if (!avatar) return null;
    if (typeof avatar !== "string") return null;
    if (avatar.startsWith("file://")) return avatar;
    if (avatar.startsWith("http://") || avatar.startsWith("https://")) return avatar;
    // Server returns path-only URLs like /uploads/...
    if (avatar.startsWith("/")) return `${connectionManager.getServerUrl()}${avatar}`;
    return avatar;
  };

  const avatarUri = resolveAvatarUri(group.avatar);

  return (
    <TouchableOpacity
      style={styles.container}
      onPress={onPress}
      onLongPress={onLongPress}
      activeOpacity={0.7}
    >
      {/* Avatar */}
      <TouchableOpacity
        onPress={onAvatarPress}
        activeOpacity={0.8}
        style={[
          styles.avatar,
          {
            backgroundColor: avatarColor,
          },
        ]}
      >
        {avatarUri ? (
          <Image source={{ uri: avatarUri }} style={styles.avatarImage} />
        ) : (
          <Text style={styles.avatarText}>{initials}</Text>
        )}
      </TouchableOpacity>

      {/* Group Info */}
      <View style={styles.infoContainer}>
        <View style={styles.headerRow}>
          <Text style={styles.groupName} numberOfLines={1}>
            {group.name}
          </Text>
          <Text style={styles.timestamp}>{timeAgo}</Text>
        </View>

        <View style={styles.messageRow}>
          <Text style={styles.lastMessage} numberOfLines={1}>
            {group.lastMessage || "No messages yet"}
          </Text>

          {/* Unread Badge */}
          {unreadCount > 0 && (
            <View style={styles.unreadBadge}>
              <Text style={styles.unreadText}>
                {unreadCount > 99 ? "99+" : unreadCount}
              </Text>
            </View>
          )}
        </View>
      </View>

      {/* Right Arrow */}
      <Ionicons
        name="chevron-forward"
        size={24}
        color="#BDC3C7"
        style={styles.arrow}
      />
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 16,
    marginHorizontal: 8,
    marginVertical: 4,
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
    elevation: 3,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
  },
  avatarImage: {
    width: "100%",
    height: "100%",
    borderRadius: 28,
  },
  avatarText: {
    fontSize: 20,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  infoContainer: {
    flex: 1,
    justifyContent: "center",
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  groupName: {
    fontSize: 16,
    fontWeight: "600",
    color: "#2C3E50",
    flex: 1,
  },
  timestamp: {
    fontSize: 12,
    color: "#95A5A6",
    marginLeft: 8,
  },
  messageRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  lastMessage: {
    fontSize: 13,
    color: "#7F8C8D",
    flex: 1,
  },
  unreadBadge: {
    backgroundColor: "#E74C3C",
    borderRadius: 12,
    minWidth: 24,
    height: 24,
    justifyContent: "center",
    alignItems: "center",
    marginLeft: 8,
    paddingHorizontal: 6,
  },
  unreadText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "700",
  },
  arrow: {
    marginLeft: 8,
  },
});

export default GroupItem;
