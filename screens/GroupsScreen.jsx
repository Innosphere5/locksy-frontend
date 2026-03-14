import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  FlatList,
  Platform,
  RefreshControl,
  Alert,
  Image,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import EnhancedStorageService from "../utils/storageEnhanced";
import connectionManager from "../utils/connectionManager";
import AsyncStorage from "@react-native-async-storage/async-storage";
import socketService from "../utils/socketService";

const GroupsScreen = ({ navigation, route }) => {
  const [groups, setGroups] = useState([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [currentUserPhone, setCurrentUserPhone] = useState(null);

  /**
   * Load groups from AsyncStorage
   */
  const loadGroups = async () => {
    try {
      const storedGroups = await EnhancedStorageService.getGroups();
      setGroups(storedGroups);
    } catch (error) {
      console.error("Error loading groups:", error);
      Alert.alert("Error", "Failed to load groups");
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  const loadUserPhone = async () => {
    const phone = await AsyncStorage.getItem("userPhoneNumber");
    const normalizedPhone = connectionManager.getPhoneNumber() || (phone ? socketService.normalizePhoneNumber(phone) : null) || phone;
    setCurrentUserPhone(normalizedPhone);
  };

  /**
   * Load groups when screen comes into focus
   */
  useFocusEffect(
    useCallback(() => {
      loadGroups();
      loadUserPhone();
    }, []),
  );

  /**
   * Handle refresh
   */
  const handleRefresh = () => {
    setIsRefreshing(true);
    loadGroups();
  };

  /**
   * Navigate to group chat
   */
  const handleGroupPress = (group) => {
    // Mark messages as read
    EnhancedStorageService.clearUnreadCount(group.id);

    // Navigate to chat screen
    navigation.navigate("GroupChat", {
      groupId: group.id,
      groupName: group.name,
      groupAvatar: group.avatar,
      members: group.members,
    });
  };

  /**
   * Handle long press on group (delete option)
   */
  const handleGroupLongPress = (group) => {
    Alert.alert(
      "Group Options",
      `What would you like to do with "${group.name}"?`,
      [
        {
          text: "Delete Group",
          style: "destructive",
          onPress: () => handleDeleteGroup(group),
        },
        {
          text: "View Details",
          onPress: () => handleViewDetails(group),
        },
        {
          text: "Cancel",
          style: "cancel",
        },
      ],
    );
  };

  /**
   * Delete group
   */
  const handleDeleteGroup = (group) => {
    Alert.alert(
      "Delete Group",
      `Are you sure you want to delete "${group.name}"? This action cannot be undone.`,
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            const success = await EnhancedStorageService.deleteGroup(group.id);
            if (success) {
              loadGroups();
              Alert.alert("Success", "Group deleted successfully");
            } else {
              Alert.alert("Error", "Failed to delete group");
            }
          },
        },
      ],
    );
  };

  /**
   * View group details
   */
  const handleViewDetails = (group) => {
    Alert.alert(
      group.name,
      `Description: ${group.description}\n\nMembers: ${group.members}\nCreated: ${new Date(group.createdAt).toLocaleDateString()}\nPrivacy: ${group.isClosedGroup ? "Closed" : "Open"}\nApproval: ${group.requireApproval ? "Required" : "Not Required"}`,
      [{ text: "OK" }],
    );
  };

  /**
   * Render individual group item
   */
  const renderGroupItem = ({ item }) => (
    <TouchableOpacity
      style={styles.groupItem}
      activeOpacity={0.7}
      onPress={() => handleGroupPress(item)}
      onLongPress={() => handleGroupLongPress(item)}
      delayLongPress={500}
    >
      <TouchableOpacity
        style={styles.avatarContainer}
        onPress={() => {
          navigation.navigate("GroupAdmin", { groupId: item.id });
        }}
        activeOpacity={0.8}
      >
        {item.avatar ? (
          <Image source={{ uri: item.avatar.startsWith('/') ? `${connectionManager.getServerUrl()}${item.avatar}` : item.avatar }} style={styles.avatar} />
        ) : (
          <View style={[styles.avatar, { backgroundColor: item.color || '#f3f4f6' }]}>
            <Text style={styles.avatarEmoji}>
              {EnhancedStorageService.getGroupInitials(item.name)}
            </Text>
          </View>
        )}
        <View style={styles.encryptedBadge}>
          <Ionicons name="shield-checkmark" size={14} color="#10b981" />
        </View>
      </TouchableOpacity>

      <View style={styles.groupContent}>
        <View style={styles.groupHeader}>
          <View style={styles.nameRow}>
            <Text style={styles.groupName} numberOfLines={1}>
              {item.name}
            </Text>
            {item.encrypted && (
              <View style={styles.e2eBadge}>
                <Text style={styles.e2eText}>E2E</Text>
              </View>
            )}
          </View>
          <Text style={styles.groupTime}>{item.time}</Text>
        </View>

        <View style={styles.infoRow}>
          <View style={styles.membersInfo}>
            <Ionicons name="people-outline" size={14} color="#6b7280" />
            <Text style={styles.membersText}>
              {item.members} {item.members === 1 ? "member" : "members"}
            </Text>
          </View>
          {item.unread > 0 && (
            <View style={styles.unreadBadge}>
              <Text style={styles.unreadText}>{item.unread}</Text>
            </View>
          )}
        </View>

        <Text style={styles.lastMessage} numberOfLines={1}>
          {item.lastMessage || item.description}
        </Text>
      </View>
    </TouchableOpacity>
  );

  /**
   * Render empty state
   */
  const renderEmptyState = () => (
    <View style={styles.emptyContainer}>
      <View style={styles.emptyIconContainer}>
        <Ionicons name="people-outline" size={64} color="#d1d5db" />
      </View>
      <Text style={styles.emptyTitle}>No Groups Yet</Text>
      <Text style={styles.emptySubtitle}>
        Create your first secure group to get started
      </Text>
      <TouchableOpacity
        style={styles.emptyButton}
        onPress={() => navigation.navigate("NewGroup")}
        activeOpacity={0.8}
      >
        <Ionicons name="add-circle" size={20} color="#ffffff" />
        <Text style={styles.emptyButtonText}>Create Group</Text>
      </TouchableOpacity>
    </View>
  );

  /**
   * Render separator between items
   */
  const renderSeparator = () => <View style={styles.separator} />;

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />

      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <Text style={styles.headerTitle}>Groups</Text>
          <TouchableOpacity style={styles.iconButton} activeOpacity={0.7}>
            <Ionicons name="search-outline" size={24} color="#1f2937" />
          </TouchableOpacity>
        </View>

        {/* Info Banner */}
        <View style={styles.infoBanner}>
          <Ionicons name="shield-checkmark" size={20} color="#10b981" />
          <Text style={styles.infoText}>
            All groups use zero-trust encryption
          </Text>
        </View>
      </View>

      {/* Groups List */}
      <FlatList
        data={groups}
        renderItem={renderGroupItem}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[
          styles.groupList,
          groups.length === 0 && styles.groupListEmpty,
        ]}
        showsVerticalScrollIndicator={false}
        ItemSeparatorComponent={renderSeparator}
        ListEmptyComponent={!isLoading && renderEmptyState}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            colors={["#2563eb"]}
            tintColor="#2563eb"
          />
        }
      />

      {/* Create Group FAB */}
      <TouchableOpacity
        style={styles.fab}
        activeOpacity={0.85}
        onPress={() => navigation.navigate("NewGroup")}
      >
        <Ionicons name="add" size={28} color="#ffffff" />
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  header: {
    paddingTop: Platform.OS === "ios" ? 60 : 40,
    paddingHorizontal: 20,
    paddingBottom: 16,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#f3f4f6",
  },
  headerTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  headerTitle: {
    fontSize: 32,
    fontWeight: "800",
    color: "#111827",
    letterSpacing: -0.5,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#f9fafb",
    justifyContent: "center",
    alignItems: "center",
  },
  infoBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f0fdf4",
    borderRadius: 12,
    padding: 12,
    gap: 10,
    borderWidth: 1,
    borderColor: "#86efac",
  },
  infoText: {
    fontSize: 13,
    color: "#166534",
    fontWeight: "600",
    flex: 1,
  },
  groupList: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  groupListEmpty: {
    flexGrow: 1,
  },
  groupItem: {
    flexDirection: "row",
    paddingVertical: 16,
    alignItems: "flex-start",
  },
  avatarContainer: {
    position: "relative",
    marginRight: 14,
  },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 18,
    backgroundColor: "#f3f4f6",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: "#e5e7eb",
    overflow: "hidden",
  },
  avatarEmoji: {
    fontSize: 30,
  },
  encryptedBadge: {
    position: "absolute",
    bottom: -2,
    right: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#ffffff",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: "#ffffff",
  },
  groupContent: {
    flex: 1,
  },
  groupHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flex: 1,
    marginRight: 8,
  },
  groupName: {
    fontSize: 16,
    fontWeight: "700",
    color: "#111827",
    flexShrink: 1,
  },
  e2eBadge: {
    backgroundColor: "#d1fae5",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  e2eText: {
    fontSize: 10,
    fontWeight: "800",
    color: "#065f46",
    letterSpacing: 0.5,
  },
  groupTime: {
    fontSize: 13,
    color: "#9ca3af",
    fontWeight: "500",
  },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  membersInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  membersText: {
    fontSize: 13,
    color: "#6b7280",
    fontWeight: "500",
  },
  unreadBadge: {
    backgroundColor: "#2563eb",
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 6,
  },
  unreadText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#ffffff",
  },
  lastMessage: {
    fontSize: 14,
    color: "#6b7280",
    fontWeight: "500",
  },
  separator: {
    height: 1,
    backgroundColor: "#f3f4f6",
    marginLeft: 74,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 40,
    paddingBottom: 100,
  },
  emptyIconContainer: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: "#f3f4f6",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 24,
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: "800",
    color: "#111827",
    marginBottom: 8,
  },
  emptySubtitle: {
    fontSize: 15,
    color: "#6b7280",
    textAlign: "center",
    marginBottom: 24,
    lineHeight: 22,
  },
  emptyButton: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#2563eb",
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 12,
    gap: 8,
    shadowColor: "#2563eb",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  emptyButtonText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#ffffff",
  },
  fab: {
    position: "absolute",
    bottom: 24,
    right: 24,
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "#2563eb",
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#2563eb",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 8,
  },
});

export default GroupsScreen;
