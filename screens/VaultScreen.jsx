import React, { useState, useCallback } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  ScrollView,
  Platform,
  Alert,
  ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import EnhancedStorageService from "../utils/storageEnhanced";
import { getVaultMedia } from "../utils/mediaCache";
import chatListService from "../utils/chatListService";
import * as ScreenCapture from "expo-screen-capture";

const VaultScreen = ({ navigation }) => {
  ScreenCapture.usePreventScreenCapture();
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    photos: 0,
    videos: 0,
    chats: 0,
    files: 0,
    totalSize: "0 B"
  });
  const [activities, setActivities] = useState([]);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const media = await getVaultMedia();
      const vaultedGroups = await EnhancedStorageService.getVaultedGroups();
      const vaultedDirect = await chatListService.getVaultedChats();
      const allVaultedChats = [...vaultedGroups, ...vaultedDirect];

      const totalMediaCount = media.photos.length + media.videos.length + media.files.length;
      let totalSizeBytes = 0;
      [...media.photos, ...media.videos, ...media.files].forEach(item => {
        totalSizeBytes += (item.size || 0);
      });

      const formatSize = (bytes) => {
        if (bytes === 0) return '0 B';
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
      };

      setStats({
        photos: media.photos.length,
        videos: media.videos.length,
        chats: allVaultedChats.length,
        files: media.files.length,
        totalSize: formatSize(totalSizeBytes),
        totalAssets: totalMediaCount + allVaultedChats.length
      });

      // Simple activity logic: show last 3 items
      const allItems = [
        ...media.photos.map(p => ({ ...p, type: 'photo', icon: 'image' })),
        ...media.videos.map(v => ({ ...v, type: 'video', icon: 'videocam' })),
        ...allVaultedChats.map(c => ({ ...c, type: 'chat', icon: 'chatbubbles', name: c.name }))
      ].sort((a, b) => (b.atime || b.vaultedAt) - (a.atime || b.vaultedAt));

      setActivities(allItems.slice(0, 3).map(item => ({
        id: item.name || item.id,
        title: item.type === 'chat' ? `Vaulted Chat: ${item.name}` : `New ${item.type} added`,
        subtitle: `${item.type.charAt(0).toUpperCase() + item.type.slice(1)} • Secured`,
        icon: item.icon,
        iconColor: "#10b981"
      })));

    } catch (error) {
      console.error("[VaultScreen] Load error:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const handleWipeAll = () => {
    Alert.alert(
      "EXTREME CAUTION",
      "This will permanently delete ALL your chats, media, identity and password. The app will restart to factory settings. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "WIPE EVERYTHING",
          style: "destructive",
          onPress: async () => {
            const success = await EnhancedStorageService.wipeAllData();
            if (success) {
              Alert.alert("Success", "All data has been wiped. Restarting app...");
              // In Expo/React Native, we usually navigate to the starting screen
              // or force a reload. For now, let's go back to splash/setup.
              navigation.reset({
                index: 0,
                routes: [{ name: "Splash" }],
              });
            } else {
              Alert.alert("Error", "Failed to wipe some data. Please reinstall the app for a clean start.");
            }
          }
        }
      ]
    );
  };

  const categories = [
    {
      id: "photos",
      name: "Photos",
      icon: "images",
      iconBg: "#dbeafe",
      iconColor: "#2563eb",
      count: stats.photos,
      timeLeft: stats.photos > 0 ? "Protected" : "Empty",
    },
    {
      id: "videos",
      name: "Videos",
      icon: "videocam",
      iconBg: "#fce7f3",
      iconColor: "#db2777",
      count: stats.videos,
      timeLeft: stats.videos > 0 ? "Protected" : "Empty",
    },
    {
      id: "chats",
      name: "Chats",
      icon: "chatbubbles",
      iconBg: "#fef3c7",
      iconColor: "#d97706",
      count: stats.chats,
      timeLeft: stats.chats > 0 ? "Protected" : "Empty",
    },
    {
      id: "files",
      name: "Files",
      icon: "document-text",
      iconBg: "#d1fae5",
      iconColor: "#059669",
      count: stats.files,
      timeLeft: stats.files > 0 ? "Protected" : "Empty",
    },
  ];

  const handleCategoryPress = (category) => {
    navigation.navigate("VaultCategory", {
      categoryType: category.id,
      categoryName: category.name
    });
  };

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
            <Text style={styles.statValue}>{stats.totalAssets || 0}</Text>
            <Text style={styles.statLabel}>Total Assets</Text>
          </View>

          <View style={styles.statCard}>
            <View style={[styles.statIcon, { backgroundColor: "#fef3c7" }]}>
              <Ionicons name="cloud-upload" size={24} color="#d97706" />
            </View>
            <Text style={styles.statValue}>{stats.totalSize}</Text>
            <Text style={styles.statLabel}>Storage Used</Text>
            <View style={styles.storageBar}>
              <View style={styles.storageBarFill} />
            </View>
          </View>
        </View>

        {/* Protected Categories */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>PROTECTED CATEGORIES</Text>
        </View>

        <View style={styles.categoriesGrid}>
          {categories.map((category) => (
            <TouchableOpacity
              key={category.id}
              style={styles.categoryCard}
              activeOpacity={0.8}
              onPress={() => handleCategoryPress(category)}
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
                  name="shield-checkmark"
                  size={14}
                  color="#2563eb"
                />
                <Text style={styles.categoryTime}>
                  {category.count} items
                </Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>

        {/* Recent Activity */}
        <Text style={styles.sectionTitle}>RECENT ACTIVITY</Text>

        {activities.length === 0 ? (
          <View style={styles.emptyActivity}>
            <Text style={styles.emptyActivityText}>No recent activity</Text>
          </View>
        ) : (
          activities.map((activity) => (
            <TouchableOpacity
              key={activity.id}
              style={styles.activityItem}
              activeOpacity={0.7}
            >
              <View
                style={[
                  styles.activityIcon,
                  { backgroundColor: "#f0fdf4" },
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
          ))
        )}

        {/* Wipe Data Button */}
        <TouchableOpacity
          style={styles.wipeButton}
          activeOpacity={0.85}
          onPress={handleWipeAll}
        >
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
    paddingBottom: 120,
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
  emptyActivity: {
    padding: 24,
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    marginBottom: 20
  },
  emptyActivityText: {
    color: '#9ca3af',
    fontSize: 14,
    fontWeight: '500'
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
