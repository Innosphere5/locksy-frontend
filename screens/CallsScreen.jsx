import React, { useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  FlatList,
  Platform,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";

const CallsScreen = ({ navigation }) => {
  const [activeTab, setActiveTab] = useState("all"); // all, missed, encrypted

  // Mock call data
  const calls = [
    {
      id: "1",
      name: "Cipher_X",
      avatar: "🔐",
      type: "incoming",
      status: "missed",
      encrypted: true,
      time: "10 min ago",
      date: "Today",
      duration: null,
    },
    {
      id: "2",
      name: "Ghost_Protocol",
      avatar: "👻",
      type: "outgoing",
      status: "completed",
      encrypted: true,
      time: "1:23 PM",
      date: "Today",
      duration: "12:34",
    },
    {
      id: "3",
      name: "Shadow_Agent",
      avatar: "🥷",
      type: "incoming",
      status: "completed",
      encrypted: true,
      time: "Yesterday",
      date: "Yesterday",
      duration: "5:12",
    },
    {
      id: "4",
      name: "Cryptic_Entity",
      avatar: "🎭",
      type: "outgoing",
      status: "missed",
      encrypted: false,
      time: "2 days ago",
      date: "Feb 7",
      duration: null,
    },
  ];

  const filteredCalls = calls.filter((call) => {
    if (activeTab === "missed") return call.status === "missed";
    if (activeTab === "encrypted") return call.encrypted;
    return true;
  });

  const renderCallItem = ({ item }) => (
    <TouchableOpacity style={styles.callItem} activeOpacity={0.7}>
      <View style={styles.avatarContainer}>
        <View style={styles.avatar}>
          <Text style={styles.avatarEmoji}>{item.avatar}</Text>
        </View>
        <View
          style={[
            styles.callTypeIcon,
            item.status === "missed" && styles.callTypeMissed,
          ]}
        >
          <Ionicons
            name={item.type === "incoming" ? "arrow-down" : "arrow-up"}
            size={12}
            color={item.status === "missed" ? "#ef4444" : "#10b981"}
          />
        </View>
      </View>

      <View style={styles.callContent}>
        <View style={styles.callHeader}>
          <View style={styles.nameRow}>
            <Text
              style={[
                styles.callName,
                item.status === "missed" && styles.callNameMissed,
              ]}
            >
              {item.name}
            </Text>
            {item.encrypted && (
              <Ionicons name="shield-checkmark" size={14} color="#10b981" />
            )}
          </View>
          <TouchableOpacity style={styles.callButton} activeOpacity={0.7}>
            <Ionicons name="call" size={20} color="#2563eb" />
          </TouchableOpacity>
        </View>

        <View style={styles.callInfo}>
          <Ionicons
            name={item.type === "incoming" ? "call-outline" : "call-outline"}
            size={14}
            color="#9ca3af"
          />
          <Text style={styles.callTime}>
            {item.duration || item.status === "missed" ? "Missed" : "Calling"}
          </Text>
          {item.duration && (
            <>
              <Text style={styles.callDot}>•</Text>
              <Text style={styles.callDuration}>{item.duration}</Text>
            </>
          )}
          <Text style={styles.callDot}>•</Text>
          <Text style={styles.callDate}>{item.time}</Text>
        </View>
      </View>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />

      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <Text style={styles.headerTitle}>Calls</Text>
          <TouchableOpacity style={styles.iconButton} activeOpacity={0.7}>
            <Ionicons name="search-outline" size={24} color="#1f2937" />
          </TouchableOpacity>
        </View>

        {/* Filter Tabs */}
        <View style={styles.tabContainer}>
          <TouchableOpacity
            style={[styles.tab, activeTab === "all" && styles.tabActive]}
            onPress={() => setActiveTab("all")}
            activeOpacity={0.7}
          >
            <Text
              style={[
                styles.tabText,
                activeTab === "all" && styles.tabTextActive,
              ]}
            >
              All
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, activeTab === "missed" && styles.tabActive]}
            onPress={() => setActiveTab("missed")}
            activeOpacity={0.7}
          >
            <Text
              style={[
                styles.tabText,
                activeTab === "missed" && styles.tabTextActive,
              ]}
            >
              Missed
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, activeTab === "encrypted" && styles.tabActive]}
            onPress={() => setActiveTab("encrypted")}
            activeOpacity={0.7}
          >
            <Ionicons
              name="shield-checkmark"
              size={16}
              color={activeTab === "encrypted" ? "#2563eb" : "#9ca3af"}
            />
            <Text
              style={[
                styles.tabText,
                activeTab === "encrypted" && styles.tabTextActive,
              ]}
            >
              Encrypted
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Calls List */}
      <FlatList
        data={filteredCalls}
        renderItem={renderCallItem}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.callList}
        showsVerticalScrollIndicator={false}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
      />

      {/* New Call FAB */}
      <TouchableOpacity style={styles.fab} activeOpacity={0.85}>
        <Ionicons name="keypad" size={26} color="#ffffff" />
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
  tabContainer: {
    flexDirection: "row",
    gap: 8,
  },
  tab: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: "#f9fafb",
    gap: 6,
  },
  tabActive: {
    backgroundColor: "#eff6ff",
    borderWidth: 1,
    borderColor: "#bfdbfe",
  },
  tabText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#9ca3af",
  },
  tabTextActive: {
    color: "#2563eb",
    fontWeight: "700",
  },
  callList: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  callItem: {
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
  callTypeIcon: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#d1fae5",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: "#ffffff",
  },
  callTypeMissed: {
    backgroundColor: "#fee2e2",
  },
  callContent: {
    flex: 1,
  },
  callHeader: {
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
  callName: {
    fontSize: 16,
    fontWeight: "700",
    color: "#111827",
  },
  callNameMissed: {
    color: "#ef4444",
  },
  callButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#eff6ff",
    justifyContent: "center",
    alignItems: "center",
  },
  callInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  callTime: {
    fontSize: 13,
    color: "#6b7280",
    fontWeight: "500",
  },
  callDot: {
    fontSize: 13,
    color: "#d1d5db",
  },
  callDuration: {
    fontSize: 13,
    color: "#6b7280",
    fontWeight: "600",
  },
  callDate: {
    fontSize: 13,
    color: "#9ca3af",
  },
  separator: {
    height: 1,
    backgroundColor: "#f3f4f6",
    marginLeft: 70,
  },
  fab: {
    position: "absolute",
    bottom: 24,
    right: 24,
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "#10b981",
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#10b981",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 8,
  },
});

export default CallsScreen;
