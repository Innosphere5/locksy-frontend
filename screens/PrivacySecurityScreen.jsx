import React, { useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  ScrollView,
  Platform,
  Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";

const PrivacySecurityScreen = ({ navigation }) => {
  const [invisibleMode, setInvisibleMode] = useState(true);
  const [appLock, setAppLock] = useState(false);
  const [failedLoginProtection, setFailedLoginProtection] = useState(false);
  const [eraseMetadata, setEraseMetadata] = useState(true);
  const [killSessions, setKillSessions] = useState(true);
  const [alertContacts, setAlertContacts] = useState(false);

  const handleWipeStorage = () => {
    Alert.alert(
      "Wipe Local Storage",
      "All messages, keys, and media are stored locally. This action is irreversible.\n\nAre you sure you want to continue?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Wipe All Data",
          style: "destructive",
          onPress: () => {
            // Handle wipe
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
            onValueChange={setInvisibleMode}
          />
        </View>

        <View style={styles.settingCard}>
          <View style={[styles.settingIcon, { backgroundColor: "#dbeafe" }]}>
            <Ionicons name="finger-print" size={24} color="#2563eb" />
          </View>
          <View style={styles.settingContent}>
            <Text style={styles.settingTitle}>App Lock</Text>
            <Text style={styles.settingSubtitle}>
              Require FaceID or Passcode
            </Text>
          </View>
          <ToggleSwitch value={appLock} onValueChange={setAppLock} />
        </View>

        <View style={styles.settingCard}>
          <View style={[styles.settingIcon, { backgroundColor: "#fee2e2" }]}>
            <Ionicons name="shield-checkmark" size={24} color="#ef4444" />
          </View>
          <View style={styles.settingContent}>
            <Text style={styles.settingTitle}>Failed Login Protection</Text>
            <Text style={styles.settingSubtitle}>
              Wipe data after 3 attempts
            </Text>
          </View>
          <ToggleSwitch
            value={failedLoginProtection}
            onValueChange={setFailedLoginProtection}
          />
        </View>

        {/* Automated Privacy */}
        <Text style={styles.sectionTitle}>AUTOMATED PRIVACY</Text>

        <TouchableOpacity style={styles.settingCard} activeOpacity={0.7}>
          <View style={[styles.settingIcon, { backgroundColor: "#f3f4f6" }]}>
            <Ionicons name="time-outline" size={24} color="#6b7280" />
          </View>
          <View style={styles.settingContent}>
            <Text style={styles.settingTitle}>Chat Auto-Close</Text>
            <Text style={styles.settingSubtitle}>5 mins</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color="#d1d5db" />
        </TouchableOpacity>

        <TouchableOpacity style={styles.settingCard} activeOpacity={0.7}>
          <View style={[styles.settingIcon, { backgroundColor: "#f3f4f6" }]}>
            <Ionicons name="trash-outline" size={24} color="#6b7280" />
          </View>
          <View style={styles.settingContent}>
            <Text style={styles.settingTitle}>Self-Destruction</Text>
            <Text style={styles.settingSubtitle}>30 days</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color="#d1d5db" />
        </TouchableOpacity>

        <View style={styles.infoBox}>
          <Text style={styles.infoText}>
            Data will be permanently erased after the set period of inactivity.
          </Text>
        </View>

        {/* Emergency Protocols */}
        <Text style={styles.sectionTitle}>EMERGENCY PROTOCOLS</Text>

        <View style={styles.panicCard}>
          <View style={styles.panicHeader}>
            <View style={[styles.settingIcon, { backgroundColor: "#fee2e2" }]}>
              <Ionicons name="megaphone" size={24} color="#ef4444" />
            </View>
            <Text style={styles.panicTitle}>Panic Button</Text>
          </View>
          <Text style={styles.panicDescription}>
            Define actions to take when the panic button is triggered from the
            quick settings or lock screen gesture.
          </Text>

          <View style={styles.protocolItem}>
            <Text style={styles.protocolLabel}>Erase All Metadata</Text>
            <ToggleSwitch
              value={eraseMetadata}
              onValueChange={setEraseMetadata}
            />
          </View>

          <View style={styles.protocolItem}>
            <Text style={styles.protocolLabel}>Kill Active Sessions</Text>
            <ToggleSwitch
              value={killSessions}
              onValueChange={setKillSessions}
            />
          </View>

          <View style={styles.protocolItem}>
            <Text style={styles.protocolLabel}>Alert Trusted Contacts</Text>
            <ToggleSwitch
              value={alertContacts}
              onValueChange={setAlertContacts}
            />
          </View>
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
  panicCard: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 20,
    marginHorizontal: 20,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: "#fee2e2",
  },
  panicHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
    gap: 12,
  },
  panicTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#111827",
  },
  panicDescription: {
    fontSize: 13,
    color: "#6b7280",
    lineHeight: 19,
    marginBottom: 20,
    fontWeight: "500",
  },
  protocolItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
    borderTopWidth: 1,
    borderColor: "#f3f4f6",
  },
  protocolLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: "#374151",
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
