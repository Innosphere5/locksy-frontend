import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  FlatList,
  Platform,
  Image,
  Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as SecureStore from "expo-secure-store";
import { useFocusEffect } from "@react-navigation/native";
import chatListService from "../utils/chatListService";
import EnhancedStorageService from "../utils/storageEnhanced";
import connectionManager from "../utils/connectionManager";

const ChatListScreen = ({ navigation }) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [stealthMode, setStealthMode] = useState(false);
  const [headerAvatar, setHeaderAvatar] = useState(null);
  const [chats, setChats] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadAvatar = async () => {
      try {
        const uri = await SecureStore.getItemAsync("locksy_avatar_uri");
        if (uri) setHeaderAvatar(uri);
      } catch (e) {
        console.warn("Failed to load header avatar", e);
      }
    };
    loadAvatar();

    const unsubWipe = connectionManager.on("wipe_data", () => {
      console.log("[ChatListScreen] 🧹 Received wipe_data request. Clearing chats.");
      setChats([]);
    });

    return () => {
      unsubWipe();
    };
  }, []);

  // Load chats when screen comes into focus
  useFocusEffect(
    useCallback(() => {
      loadChats();
      loadStealthSettings();
    }, []),
  );

  const loadStealthSettings = async () => {
    const settings = await EnhancedStorageService.getPrivacySettings();
    setStealthMode(settings.invisibleMode || false);
  };

  const handleToggleStealth = async () => {
    const newValue = !stealthMode;
    setStealthMode(newValue);
    await EnhancedStorageService.updatePrivacySettings({ invisibleMode: newValue });

    // Attempt rapid reconnection to apply invisible state on server side
    try {
      const phone = connectionManager.getPhoneNumber();
      if (phone) {
        connectionManager.disconnect();
        setTimeout(() => {
          connectionManager.initialize(phone);
        }, 500);
      }
    } catch (e) {
      console.warn("Could not reconnect immediately", e);
    }
  };

  const loadChats = async () => {
    try {
      setLoading(true);
      // Load real chats from chatListService (no more dummy data)
      const realChats = await chatListService.getSortedChats();
      setChats(realChats);
    } catch (error) {
      console.error("Error loading chats:", error);
      Alert.alert("Error", "Failed to load chats");
    } finally {
      setLoading(false);
    }
  };

  const deleteChat = async (chatId) => {
    Alert.alert(
      "Delete Chat",
      "Are you sure you want to delete this chat? This action cannot be undone.",
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              // Move to vault instead of permanent deletion
              await chatListService.vaultChat(chatId);
              loadChats(); // Refresh the list
            } catch (error) {
              console.error("Error deleting chat:", error);
              Alert.alert("Error", "Failed to delete chat");
            }
          },
        },
      ],
    );
  };

  const filteredChats = chats.filter((chat) =>
    chat.name.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  const renderChatItem = ({ item }) => (
    <TouchableOpacity
      style={styles.chatItem}
      activeOpacity={0.7}
      onPress={() => navigation.navigate("ChatDetail", { chat: item })}
      onLongPress={() => {
        // Show options on long press
        Alert.alert("Chat Options", `Manage chat with ${item.name}`, [
          {
            text: "Delete Chat",
            style: "destructive",
            onPress: () => deleteChat(item.id),
          },
          {
            text: "Cancel",
            style: "cancel",
          },
        ]);
      }}
    >
      <View style={styles.avatarContainer}>
        <View style={styles.avatar}>
          <Text style={styles.avatarEmoji}>{item.avatar}</Text>
        </View>
        {item.online && <View style={styles.onlineIndicator} />}
      </View>

      <View style={styles.chatContent}>
        <View style={styles.chatHeader}>
          <View style={styles.nameRow}>
            <Text style={styles.chatName}>{item.name}</Text>
            {item.encrypted && (
              <Ionicons name="lock-closed" size={14} color="#10b981" />
            )}
          </View>
          <Text style={styles.chatTime}>{item.time}</Text>
        </View>

        <View style={styles.messageRow}>
          <Text style={styles.lastMessage} numberOfLines={1}>
            {item.lastMessage}
          </Text>
          {item.unread > 0 && (
            <View style={styles.unreadBadge}>
              <Text style={styles.unreadText}>{item.unread}</Text>
            </View>
          )}
        </View>
      </View>
    </TouchableOpacity>
  );

  const renderEmptyState = () => (
    <View style={styles.emptyContainer}>
      <View style={styles.emptyIcon}>
        <Ionicons name="chatbubbles-outline" size={64} color="#d1d5db" />
      </View>
      <Text style={styles.emptyTitle}>No Chats Yet</Text>
      <Text style={styles.emptySubtitle}>
        Add contacts to start secure conversations
      </Text>
      <TouchableOpacity
        style={styles.emptyButton}
        onPress={() => navigation.navigate("ContactPicker")}
        activeOpacity={0.85}
      >
        <Ionicons name="people" size={20} color="#ffffff" />
        <Text style={styles.emptyButtonText}>Add Contact</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />

      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <View style={styles.logoContainer}>
            <Ionicons name="lock-closed" size={24} color="#2563eb" />
            <Text style={styles.headerTitle}>Locksy</Text>
          </View>
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.iconButton}
              activeOpacity={0.7}
              onPress={() => navigation.navigate("Profile")}
            >
              <Ionicons
                name="person-circle-outline"
                size={24}
                color="#1f2937"
              />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.iconButton}
              activeOpacity={0.7}
              onPress={() => navigation.navigate("PrivacySecurity")}
            >
              <Ionicons name="settings-outline" size={24} color="#1f2937" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Stealth Mode Toggle */}
        <View style={styles.stealthModeContainer}>
          <View style={styles.stealthModeLeft}>
            <View style={styles.stealthIcon}>
              <Ionicons name="eye-off" size={18} color="#2563eb" />
            </View>
            <View>
              <Text style={styles.stealthTitle}>Stealth Mode</Text>
              <Text style={styles.stealthSubtitle}>
                Peer-to-peer encryption active
              </Text>
            </View>
          </View>
          <TouchableOpacity
            style={[styles.toggle, stealthMode && styles.toggleActive]}
            onPress={handleToggleStealth}
            activeOpacity={0.8}
          >
            <View
              style={[
                styles.toggleKnob,
                stealthMode && styles.toggleKnobActive,
              ]}
            />
          </TouchableOpacity>
        </View>
      </View>

      {/* Search Bar */}
      <View style={styles.searchContainer}>
        <View style={styles.searchBar}>
          <Ionicons name="search-outline" size={20} color="#9ca3af" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search contacts or messages"
            placeholderTextColor="#9ca3af"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery("")}>
              <Ionicons name="close-circle" size={20} color="#9ca3af" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Chat List */}
      <FlatList
        data={filteredChats}
        renderItem={renderChatItem}
        keyExtractor={(item) => item.id}
        contentContainerStyle={
          filteredChats.length === 0 ? styles.emptyListContent : styles.chatList
        }
        showsVerticalScrollIndicator={false}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListEmptyComponent={renderEmptyState}
        refreshing={loading}
        onRefresh={loadChats}
      />

      {/* New Chat Button */}
      <TouchableOpacity
        style={styles.fab}
        activeOpacity={0.85}
        onPress={() => navigation.navigate("ContactPicker")}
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
    marginBottom: 20,
  },
  logoContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: "800",
    color: "#111827",
    letterSpacing: -0.5,
  },
  headerActions: {
    flexDirection: "row",
    gap: 8,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#f9fafb",
    justifyContent: "center",
    alignItems: "center",
  },
  stealthModeContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#eff6ff",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#bfdbfe",
  },
  stealthModeLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  stealthIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#ffffff",
    justifyContent: "center",
    alignItems: "center",
  },
  stealthTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#1e40af",
    marginBottom: 2,
  },
  stealthSubtitle: {
    fontSize: 12,
    color: "#60a5fa",
    fontWeight: "500",
  },
  toggle: {
    width: 52,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#d1d5db",
    padding: 2,
    justifyContent: "center",
  },
  toggleActive: {
    backgroundColor: "#10b981",
  },
  toggleKnob: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#ffffff",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  toggleKnobActive: {
    transform: [{ translateX: 24 }],
  },
  searchContainer: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: "#ffffff",
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f9fafb",
    borderRadius: 12,
    paddingHorizontal: 16,
    height: 48,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: "#111827",
    fontWeight: "500",
  },
  chatList: {
    paddingHorizontal: 20,
    paddingBottom: 110,
  },
  emptyListContent: {
    flexGrow: 1,
  },
  chatItem: {
    flexDirection: "row",
    paddingVertical: 14,
    alignItems: "center",
  },
  avatarContainer: {
    position: "relative",
    marginRight: 14,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#f3f4f6",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: "#e5e7eb",
  },
  avatarEmoji: {
    fontSize: 28,
  },
  onlineIndicator: {
    position: "absolute",
    bottom: 2,
    right: 2,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: "#10b981",
    borderWidth: 2,
    borderColor: "#ffffff",
  },
  chatContent: {
    flex: 1,
  },
  chatHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  chatName: {
    fontSize: 16,
    fontWeight: "700",
    color: "#111827",
  },
  chatTime: {
    fontSize: 13,
    color: "#9ca3af",
    fontWeight: "500",
  },
  messageRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  lastMessage: {
    flex: 1,
    fontSize: 14,
    color: "#6b7280",
    fontWeight: "500",
    marginRight: 8,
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
  separator: {
    height: 1,
    backgroundColor: "#f3f4f6",
    marginLeft: 70,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 40,
  },
  emptyIcon: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: "#f9fafb",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 24,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: "#111827",
    marginBottom: 8,
  },
  emptySubtitle: {
    fontSize: 15,
    color: "#6b7280",
    fontWeight: "500",
    textAlign: "center",
    marginBottom: 32,
    lineHeight: 22,
  },
  emptyButton: {
    flexDirection: "row",
    backgroundColor: "#2563eb",
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
    gap: 8,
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

export default ChatListScreen;
