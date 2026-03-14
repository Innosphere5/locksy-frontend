import React, { useState, useEffect } from "react";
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
import EnhancedStorageService from "../utils/storageEnhanced";

const PrivacySecurityScreen = ({ navigation }) => {
  const [invisibleMode, setInvisibleMode] = useState(false);
  const [appLock, setAppLock] = useState(false);
  const [failedLoginProtection, setFailedLoginProtection] = useState(false);
  const [chatAutoClose, setChatAutoClose] = useState('5m');
  const [selfDestruct, setSelfDestruct] = useState('30d');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    const settings = await EnhancedStorageService.getPrivacySettings();
    setInvisibleMode(settings.invisibleMode || false);
    setAppLock(settings.appLock || false);
    setFailedLoginProtection(settings.failedLoginProtection || false);
    setChatAutoClose(settings.chatAutoClose || '5m');
    setSelfDestruct(settings.selfDestruct || '30d');
    setIsLoading(false);
  };

  const updateSetting = async (key, value) => {
    await EnhancedStorageService.updatePrivacySettings({ [key]: value });
  };

  const CHAT_AUTO_CLOSE_OPTIONS = ['immediate', '1m', '5m', '10m', 'never'];
  const SELF_DESTRUCT_OPTIONS = ['none', '1d', '7d', '30d'];

  const cycleChatAutoClose = () => {
    const idx = CHAT_AUTO_CLOSE_OPTIONS.indexOf(chatAutoClose);
    const nextVal = CHAT_AUTO_CLOSE_OPTIONS[(idx + 1) % CHAT_AUTO_CLOSE_OPTIONS.length] || '5m';
    setChatAutoClose(nextVal);
    updateSetting('chatAutoClose', nextVal);
  };

  const cycleSelfDestruct = () => {
    const idx = SELF_DESTRUCT_OPTIONS.indexOf(selfDestruct);
    const nextVal = SELF_DESTRUCT_OPTIONS[(idx + 1) % SELF_DESTRUCT_OPTIONS.length] || 'none';
    setSelfDestruct(nextVal);
    updateSetting('selfDestruct', nextVal);
  };

  const formatOption = (opt) => {
    if (opt === 'immediate') return 'Immediate';
    if (opt === '1m') return '1 min';
    if (opt === '5m') return '5 mins';
    if (opt === '10m') return '10 mins';
    if (opt === '1d') return '1 day';
    if (opt === '7d') return '7 days';
    if (opt === '30d') return '30 days';
    if (opt === 'none') return 'None (Disabled)';
    if (opt === 'never') return 'Never';
    return opt;
  };

  const handleWipeStorage = () => {
    Alert.alert(
      "Wipe Local Storage",
      "All messages, keys, and media are stored locally. This action is irreversible.\n\nAre you sure you want to continue?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Wipe All Data",
          style: "destructive",
          onPress: async () => {
            const success = await EnhancedStorageService.wipeAllData();
            if (success) {
              Alert.alert("Success", "All data has been wiped. Restarting app...");
              navigation.reset({
                index: 0,
                routes: [{ name: "Splash" }],
              });
            } else {
              Alert.alert("Error", "Failed to wipe some data. Please reinstall the app for a clean start.");
            }
          },
        },
      ],
    );
  };

  const ToggleSwitch = ({ value, onValueChange }) => (
    <TouchableOpacity
      style={[styles.toggle, value && styles.toggleActive]}
      onPress={() => onValueChange(!value)}
      activeOpacity={0.8}
    >
      <View style={[styles.toggleKnob, value && styles.toggleKnobActive]} />
    </TouchableOpacity>
  );

  if (isLoading) {
    return (
      <View style={[styles.container, { justifyContent: "center", alignItems: "center" }]}>
        <ActivityIndicator size="large" color="#2563eb" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          activeOpacity={0.7}
        >
          <Ionicons name="chevron-back" size={28} color="#2563eb" />
          <Text style={styles.backText}>Settings</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Privacy & Security</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Visibility & Protection */}
        <Text style={styles.sectionTitle}>VISIBILITY & PROTECTION</Text>

        <View style={styles.settingCard}>
          <View style={[styles.settingIcon, { backgroundColor: "#dbeafe" }]}>
            <Ionicons name="eye-off" size={24} color="#2563eb" />
          </View>
          <View style={styles.settingContent}>
            <Text style={styles.settingTitle}>Invisible Mode</Text>
            <Text style={styles.settingSubtitle}>
              Hide online status and typing info
            </Text>
          </View>
          <ToggleSwitch
            value={invisibleMode}
            onValueChange={(val) => {
              setInvisibleMode(val);
              updateSetting('invisibleMode', val);
            }}
          />
        </View>

        <View style={styles.settingCard}>
          <View style={[styles.settingIcon, { backgroundColor: "#dbeafe" }]}>
            <Ionicons name="finger-print" size={24} color="#2563eb" />
          </View>
          <View style={styles.settingContent}>
            <Text style={styles.settingTitle}>App Lock</Text>
            <Text style={styles.settingSubtitle}>
              Biometric / Device Authentication
            </Text>
          </View>
          <ToggleSwitch
            value={appLock}
            onValueChange={(val) => {
              setAppLock(val);
              updateSetting('appLock', val);
            }}
          />
        </View>

        <View style={styles.settingCard}>
          <View style={[styles.settingIcon, { backgroundColor: "#fee2e2" }]}>
            <Ionicons name="shield-checkmark" size={24} color="#ef4444" />
          </View>
          <View style={styles.settingContent}>
            <Text style={styles.settingTitle}>Failed Login Protection</Text>
            <Text style={styles.settingSubtitle}>
              Force new password after 5 attempts
            </Text>
          </View>
          <ToggleSwitch
            value={failedLoginProtection}
            onValueChange={(val) => {
              setFailedLoginProtection(val);
              updateSetting('failedLoginProtection', val);
            }}
          />
        </View>

        {/* Automated Privacy */}
        <Text style={styles.sectionTitle}>AUTOMATED PRIVACY</Text>

        <TouchableOpacity style={styles.settingCard} activeOpacity={0.7} onPress={cycleChatAutoClose}>
          <View style={[styles.settingIcon, { backgroundColor: "#f3f4f6" }]}>
            <Ionicons name="time-outline" size={24} color="#6b7280" />
          </View>
          <View style={styles.settingContent}>
            <Text style={styles.settingTitle}>Chat Auto-Close</Text>
            <Text style={styles.settingSubtitle}>Lock app after {formatOption(chatAutoClose)}</Text>
          </View>
          <Ionicons name="swap-horizontal" size={20} color="#d1d5db" />
        </TouchableOpacity>

        <TouchableOpacity style={styles.settingCard} activeOpacity={0.7} onPress={cycleSelfDestruct}>
          <View style={[styles.settingIcon, { backgroundColor: "#f3f4f6" }]}>
            <Ionicons name="trash-outline" size={24} color="#6b7280" />
          </View>
          <View style={styles.settingContent}>
            <Text style={styles.settingTitle}>Self-Destruction</Text>
            <Text style={styles.settingSubtitle}>Wipe data after {formatOption(selfDestruct)} inactivity</Text>
          </View>
          <Ionicons name="swap-horizontal" size={20} color="#d1d5db" />
        </TouchableOpacity>

        <View style={styles.infoBox}>
          <Text style={styles.infoText}>
            Privacy settings are applied locally to this device and take effect immediately.
          </Text>
        </View>



        {/* Wipe Data */}
        <TouchableOpacity
          style={styles.wipeButton}
          onPress={handleWipeStorage}
          activeOpacity={0.85}
        >
          <Ionicons name="close-circle" size={20} color="#ffffff" />
          <Text style={styles.wipeButtonText}>Wipe Local Storage Now</Text>
        </TouchableOpacity>

        <Text style={styles.wipeWarning}>
          All messages, keys, and media are stored locally. This action is
          irreversible.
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
    paddingBottom: 20,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
  },
  backButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginBottom: 12,
    alignSelf: "flex-start",
  },
  backText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#2563eb",
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: "800",
    color: "#111827",
    letterSpacing: -0.5,
  },
  scrollContent: {
    paddingVertical: 20,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: "800",
    color: "#6b7280",
    paddingHorizontal: 20,
    marginBottom: 12,
    marginTop: 8,
    letterSpacing: 1,
  },
  settingCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: "#f3f4f6",
    marginBottom: 1,
  },
  settingIcon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 14,
  },
  settingContent: {
    flex: 1,
  },
  settingTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#111827",
    marginBottom: 3,
  },
  settingSubtitle: {
    fontSize: 13,
    color: "#6b7280",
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
  infoBox: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    padding: 16,
    marginHorizontal: 20,
    marginTop: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  infoText: {
    fontSize: 13,
    color: "#6b7280",
    lineHeight: 19,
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
    marginHorizontal: 20,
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
    letterSpacing: 0.3,
  },
  wipeWarning: {
    fontSize: 12,
    color: "#9ca3af",
    textAlign: "center",
    paddingHorizontal: 20,
    lineHeight: 18,
    fontWeight: "500",
    marginBottom: 20,
  },
});

export default PrivacySecurityScreen;
