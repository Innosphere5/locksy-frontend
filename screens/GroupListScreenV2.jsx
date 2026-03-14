import React, { useState, useCallback, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  StatusBar,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  Alert,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { useChat } from "../context/ChatContext";
import GroupItem from "../components/GroupItem";
import EnhancedStorageService from "../utils/storageEnhanced";


/**
 * GroupListScreen - Displays all groups with real-time updates
 *
 * Features:
 * - Pixel-perfect group list from AsyncStorage cache
 * - Instant UI load from local data
 * - Pull-to-refresh
 * - Unread counts
 * - Create new group button
 * - Modern gradient header
 * - Empty state UI
 */

const GroupListScreen = ({ navigation }) => {
  const {
    groups,
    loading,
    getUnreadCount,
    getTotalUnreadCount,
    initializeChat,
  } = useChat();

  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  // Load groups when screen focuses
  useFocusEffect(
    useCallback(() => {
      loadGroups();
    }, []),
  );

  const loadGroups = async () => {
    try {
      await initializeChat();
    } catch (error) {
      console.error("[GroupListScreen] Load error:", error);
      Alert.alert("Error", "Failed to load groups");
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await loadGroups();
    } finally {
      setRefreshing(false);
    }
  };

  const handleGroupPress = (group) => {
    // Mark messages as read
    EnhancedStorageService.clearUnreadCount(group.id);

    navigation.navigate("GroupChat", {
      groupId: group.id,
      groupName: group.name,
      groupAvatar: group.avatar || null,
      groupColor: group.color,
      members: group.members?.length || 0,
    });
  };

  const handleCreateGroup = () => {
    navigation.navigate("NewGroup");
  };

  const handleGroupLongPress = (group) => {
    Alert.alert("Group Options", `Options for ${group.name}`, [
      {
        text: "Cancel",
        onPress: () => { },
        style: "cancel",
      },
      {
        text: "Delete",
        onPress: async () => {
          Alert.alert(
            "Delete Group?",
            `Are you sure you want to delete "${group.name}"?`,
            [
              {
                text: "Cancel",
                style: "cancel",
              },
              {
                text: "Delete",
                onPress: async () => {
                  try {
                    // Move to vault instead of permanent deletion
                    await EnhancedStorageService.vaultGroup(group.id);
                    await loadGroups();
                  } catch (error) {
                    Alert.alert("Error", "Failed to delete group");
                  }
                },
                style: "destructive",
              },
            ],
          );
        },
        style: "destructive",
      },
    ]);
  };

  const filteredGroups = groups.filter((group) =>
    group.name.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  const renderGroupItem = ({ item }) => (
    <GroupItem
      group={item}
      unreadCount={getUnreadCount(item.id)}
      onPress={() => handleGroupPress(item)}
      onAvatarPress={() => navigation.navigate("GroupAdmin", { groupId: item.id })}
      onLongPress={() => handleGroupLongPress(item)}
    />
  );

  const renderEmpty = () => (
    <View style={styles.emptyContainer}>
      <Ionicons name="chatbubbles-outline" size={80} color="#BDC3C7" />
      <Text style={styles.emptyTitle}>No Groups Yet</Text>
      <Text style={styles.emptySubtitle}>
        Create or join a group to start chatting
      </Text>
      <TouchableOpacity
        style={styles.createFirstButton}
        onPress={handleCreateGroup}
      >
        <Ionicons name="add-circle" size={24} color="#FFFFFF" />
        <Text style={styles.createFirstButtonText}>Create First Group</Text>
      </TouchableOpacity>
    </View>
  );

  const renderHeader = () => (
    <View style={styles.headerContainer}>
      {/* Top Header Bar */}
      <View style={styles.topHeader}>
        <View>
          <Text style={styles.headerTitle}>Messages</Text>
          <Text style={styles.headerSubtitle}>
            {groups.length} {groups.length === 1 ? "group" : "groups"}
          </Text>
        </View>

        <View style={styles.headerRight}>
          {getTotalUnreadCount() > 0 && (
            <View style={styles.unreadIndicator}>
              <Text style={styles.unreadIndicatorText}>
                {getTotalUnreadCount()}
              </Text>
            </View>
          )}
          <TouchableOpacity
            style={styles.createButton}
            onPress={handleCreateGroup}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="add-circle" size={28} color="#2563EB" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Search Bar */}
      {groups.length > 0 && (
        <View style={styles.searchContainer}>
          <Ionicons
            name="search"
            size={20}
            color="#95A5A6"
            style={styles.searchIcon}
          />
          <Text style={styles.searchPlaceholder}>Search groups...</Text>
        </View>
      )}
    </View>
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#2563EB" />
          <Text style={styles.loadingText}>Loading groups...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      {groups.length === 0 ? (
        <View style={styles.fullContainer}>
          {renderHeader()}
          {renderEmpty()}
        </View>
      ) : (
        <FlatList
          ListHeaderComponent={renderHeader}
          data={filteredGroups}
          renderItem={renderGroupItem}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              colors={["#2563EB"]}
              tintColor="#2563EB"
            />
          }
          ListEmptyComponent={
            searchQuery ? (
              <View style={styles.emptyContainer}>
                <Ionicons name="search-outline" size={60} color="#BDC3C7" />
                <Text style={styles.emptyTitle}>No Results Found</Text>
                <Text style={styles.emptySubtitle}>
                  Try searching with different keywords
                </Text>
              </View>
            ) : null
          }
          scrollIndicatorInsets={{ right: 1 }}
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F7F9FC",
  },
  fullContainer: {
    flex: 1,
  },
  headerContainer: {
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#E8EEF1",
  },
  topHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: "700",
    color: "#2C3E50",
    letterSpacing: -0.5,
  },
  headerSubtitle: {
    fontSize: 12,
    color: "#95A5A6",
    marginTop: 2,
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  unreadIndicator: {
    backgroundColor: "#E74C3C",
    borderRadius: 12,
    minWidth: 28,
    height: 28,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 6,
  },
  unreadIndicatorText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
  createButton: {
    padding: 6,
  },
  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F0F3F6",
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 10,
    height: 42,
  },
  searchIcon: {
    marginRight: 10,
  },
  searchPlaceholder: {
    fontSize: 14,
    color: "#95A5A6",
  },
  listContent: {
    paddingVertical: 8,
    paddingBottom: 120,
    flexGrow: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  loadingText: {
    marginTop: 12,
    fontSize: 16,
    color: "#7F8C8D",
  },
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 20,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: "#2C3E50",
    marginTop: 16,
    textAlign: "center",
  },
  emptySubtitle: {
    fontSize: 14,
    color: "#7F8C8D",
    marginTop: 8,
    textAlign: "center",
    lineHeight: 20,
  },
  createFirstButton: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#2563EB",
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 12,
    marginTop: 24,
    gap: 8,
    elevation: 3,
    shadowColor: "#2563EB",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  createFirstButtonText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#FFFFFF",
  },
});

export default GroupListScreen;
