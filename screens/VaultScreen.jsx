import React from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  ScrollView,
  Platform,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";

const VaultScreen = ({ navigation }) => {
  const categories = [
    {
      id: "1",
      name: "Photos",
      icon: "images",
      iconBg: "#dbeafe",
      iconColor: "#2563eb",
      count: 1248,
      timeLeft: "12 days left",
      warning: false,
    },
    {
      id: "2",
      name: "Videos",
      icon: "videocam",
      iconBg: "#fce7f3",
      iconColor: "#db2777",
      count: 86,
      timeLeft: "8 days left",
      warning: true,
    },
    {
      id: "3",
      name: "Chats",
      icon: "chatbubbles",
      iconBg: "#fef3c7",
      iconColor: "#d97706",
      count: 2456,
      timeLeft: "48 hours",
      warning: true,
    },
    {
      id: "4",
      name: "Files",
      icon: "document-text",
      iconBg: "#d1fae5",
      iconColor: "#059669",
      count: 342,
      timeLeft: "15 days left",
      warning: false,
    },
  ];

  const recentActivity = [
    {
      id: "1",
      type: "add",
      title: "New item added",
      subtitle: "Encrypted image • 2m ago",
      icon: "checkmark-circle",
      iconColor: "#10b981",
    },
    {
      id: "2",
      type: "purge",
      title: "Auto-purge completed",
      subtitle: "12 Cached Files • 1h ago",
      icon: "trash",
      iconColor: "#ef4444",
    },
  ];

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
            <TouchableOpacity style={styles.iconButton} activeOpacity={0.7}>
              <Ionicons name="search-outline" size={24} color="#1f2937" />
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
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Title */}
        <Text style={styles.pageTitle}>Secure Vault</Text>

        {/* Stats Cards */}
        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <View style={styles.statIcon}>
              <Ionicons name="shield-checkmark" size={24} color="#2563eb" />
            </View>
            <Text style={styles.statValue}>1,248</Text>
            <Text style={styles.statLabel}>Total Assets</Text>
          </View>

          <View style={styles.statCard}>
            <View style={[styles.statIcon, { backgroundColor: "#fef3c7" }]}>
              <Ionicons name="cloud-upload" size={24} color="#d97706" />
            </View>
            <Text style={styles.statValue}>4.2 GB</Text>
            <Text style={styles.statLabel}>Storage</Text>
            <View style={styles.storageBar}>
              <View style={styles.storageBarFill} />
            </View>
          </View>
        </View>

        {/* Protected Categories */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>PROTECTED CATEGORIES</Text>
          <TouchableOpacity activeOpacity={0.7}>
            <Text style={styles.editButton}>Edit</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.categoriesGrid}>
          {categories.map((category) => (
            <TouchableOpacity
              key={category.id}
              style={styles.categoryCard}
              activeOpacity={0.8}
            >
              <View
                style={[
                  styles.categoryIcon,
                  { backgroundColor: category.iconBg },
                ]}
              >
                <Ionicons
                  name={category.icon}
                  size={28}
                  color={category.iconColor}
                />
              </View>
              <Text style={styles.categoryName}>{category.name}</Text>
              <View style={styles.categoryInfo}>
                <Ionicons
                  name={category.warning ? "warning" : "time-outline"}
                  size={14}
                  color={category.warning ? "#f59e0b" : "#2563eb"}
                />
                <Text
                  style={[
                    styles.categoryTime,
                    category.warning && styles.categoryTimeWarning,
                  ]}
                >
                  {category.timeLeft}
                </Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>

        {/* Recent Activity */}
        <Text style={styles.sectionTitle}>RECENT ACTIVITY</Text>

        {recentActivity.map((activity) => (
          <TouchableOpacity
            key={activity.id}
            style={styles.activityItem}
            activeOpacity={0.7}
          >
            <View
              style={[
                styles.activityIcon,
                {
                  backgroundColor:
                    activity.type === "add" ? "#f0fdf4" : "#fef2f2",
                },
              ]}
            >
              <Ionicons
                name={activity.icon}
                size={20}
                color={activity.iconColor}
              />
            </View>
            <View style={styles.activityContent}>
              <Text style={styles.activityTitle}>{activity.title}</Text>
              <Text style={styles.activitySubtitle}>{activity.subtitle}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#d1d5db" />
          </TouchableOpacity>
        ))}

        {/* Wipe Data Button */}
        <TouchableOpacity style={styles.wipeButton} activeOpacity={0.85}>
          <Ionicons name="flash" size={20} color="#ffffff" />
          <Text style={styles.wipeButtonText}>WIPE ALL DATA</Text>
        </TouchableOpacity>

        <Text style={styles.wipeWarning}>
          ZERO-SERVER TRUST • PURGE IS LOCAL AND PERMANENT
        </Text>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f9fafb",
  },
  header: {
    paddingTop: Platform.OS === "ios" ? 60 : 40,
    paddingHorizontal: 20,
    paddingBottom: 16,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
  },
  headerTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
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
  scrollContent: {
    paddingHorizontal: 20,
    paddingVertical: 20,
  },
  pageTitle: {
    fontSize: 32,
    fontWeight: "800",
    color: "#111827",
    marginBottom: 20,
    letterSpacing: -0.5,
  },
  statsRow: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 28,
  },
  statCard: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  statIcon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: "#eff6ff",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 12,
  },
  statValue: {
    fontSize: 24,
    fontWeight: "800",
    color: "#111827",
    marginBottom: 4,
  },
  statLabel: {
    fontSize: 13,
    color: "#6b7280",
    fontWeight: "600",
  },
  storageBar: {
    height: 4,
    backgroundColor: "#f3f4f6",
    borderRadius: 2,
    marginTop: 12,
    overflow: "hidden",
  },
  storageBarFill: {
    width: "65%",
    height: "100%",
    backgroundColor: "#d97706",
    borderRadius: 2,
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: "800",
    color: "#6b7280",
    letterSpacing: 1,
  },
  editButton: {
    fontSize: 14,
    fontWeight: "700",
    color: "#2563eb",
  },
  categoriesGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 28,
  },
  categoryCard: {
    width: "48%",
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  categoryIcon: {
    width: 56,
    height: 56,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 12,
  },
  categoryName: {
    fontSize: 16,
    fontWeight: "700",
    color: "#111827",
    marginBottom: 8,
  },
  categoryInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  categoryTime: {
    fontSize: 12,
    color: "#2563eb",
    fontWeight: "600",
  },
  categoryTimeWarning: {
    color: "#f59e0b",
  },
  activityItem: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  activityIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  activityContent: {
    flex: 1,
  },
  activityTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#111827",
    marginBottom: 3,
  },
  activitySubtitle: {
    fontSize: 13,
    color: "#6b7280",
    fontWeight: "500",
  },
  wipeButton: {
    flexDirection: "row",
    backgroundColor: "#ef4444",
    borderRadius: 14,
    height: 56,
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
    marginTop: 24,
    marginBottom: 12,
    shadowColor: "#ef4444",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 6,
  },
  wipeButtonText: {
    fontSize: 16,
    fontWeight: "800",
    color: "#ffffff",
    letterSpacing: 0.5,
  },
  wipeWarning: {
    fontSize: 11,
    fontWeight: "700",
    color: "#9ca3af",
    textAlign: "center",
    letterSpacing: 0.5,
    marginBottom: 20,
  },
});

export default VaultScreen;
