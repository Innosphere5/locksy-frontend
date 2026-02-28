import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  Alert,
  ScrollView,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as SecureStore from "expo-secure-store";
import * as Clipboard from "expo-clipboard";

const DeviceIdScreen = ({ navigation }) => {
  const [deviceId, setDeviceId] = useState("");
  const [phoneSocketId, setPhoneSocketId] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    loadDeviceInfo();
  }, []);

  const loadDeviceInfo = async () => {
    try {
      let id = await SecureStore.getItemAsync("locksy_client_id");
      if (!id) {
        // Generate if not exists
        id = `device_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        await SecureStore.setItemAsync("locksy_client_id", id);
      }
      setDeviceId(id);
    } catch (error) {
      console.error("Error loading device ID:", error);
      Alert.alert("Error", "Failed to load device info");
    }
  };

  const copyToClipboard = async (text) => {
    try {
      await Clipboard.setStringAsync(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      Alert.alert("Error", "Failed to copy to clipboard");
    }
  };

  const regenerateDeviceId = () => {
    Alert.alert(
      "Regenerate Device ID",
      "This will create a new internal device ID for server registration.\n\nYou don't need to share this with contacts anymore!",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Regenerate",
          style: "destructive",
          onPress: async () => {
            try {
              const newId = `device_${Date.now()}_${Math.random()
                .toString(36)
                .substr(2, 9)}`;
              await SecureStore.setItemAsync("locksy_client_id", newId);
              setDeviceId(newId);
              Alert.alert(
                "Success",
                "Device ID regenerated. Your device will use the new ID for server registration.",
              );
            } catch (error) {
              Alert.alert("Error", "Failed to regenerate device ID");
            }
          },
        },
      ],
    );
  };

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
          <Ionicons name="chevron-back" size={28} color="#1f2937" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Device Info</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Info Card - New System */}
        <View style={styles.infoCard}>
          <View style={styles.infoIcon}>
            <Ionicons name="phone-portrait" size={32} color="#10b981" />
          </View>
          <Text style={styles.infoTitle}>Phone-Based Messaging</Text>
          <Text style={styles.infoText}>
            Contacts are now added using phone numbers. No need to share Device
            IDs anymore - just add contacts from your phone and start messaging!
          </Text>
        </View>

        {/* How It Works */}
        <View style={styles.instructionsSection}>
          <Text style={styles.sectionLabel}>How It Works</Text>
          <View style={styles.instructionItem}>
            <View style={styles.stepNumber}>
              <Text style={styles.stepNumberText}>1</Text>
            </View>
            <Text style={styles.instructionText}>
              Select a contact from your phone
            </Text>
          </View>

          <View style={styles.instructionItem}>
            <View style={styles.stepNumber}>
              <Text style={styles.stepNumberText}>2</Text>
            </View>
            <Text style={styles.instructionText}>
              Click "Add to Chats" - that's it!
            </Text>
          </View>

          <View style={styles.instructionItem}>
            <View style={styles.stepNumber}>
              <Text style={styles.stepNumberText}>3</Text>
            </View>
            <Text style={styles.instructionText}>
              Start sending messages in real-time
            </Text>
          </View>
        </View>

        {/* Device Registration ID Section */}
        <View style={styles.deviceIdSection}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionLabel}>Server Registration ID</Text>
            <Text style={styles.sectionSubtext}>
              (Used internally for server registration)
            </Text>
          </View>
          <View style={styles.deviceIdBox}>
            <Text style={styles.deviceIdText}>{deviceId}</Text>
            <TouchableOpacity
              style={styles.copyButton}
              onPress={() => copyToClipboard(deviceId)}
              activeOpacity={0.7}
            >
              <Ionicons
                name={copied ? "checkmark" : "copy"}
                size={20}
                color={copied ? "#10b981" : "#3b82f6"}
              />
            </TouchableOpacity>
          </View>
          <Text style={styles.copied}>{copied && "✓ Copied!"}</Text>
          <Text style={styles.note}>
            ℹ️ This is your device's internal registration ID. You don't need to
            share it with contacts anymore.
          </Text>
        </View>

        {/* What Changed */}
        <View style={styles.changesSection}>
          <Text style={styles.sectionLabel}>What Changed</Text>

          <View style={styles.changeItem}>
            <View style={styles.checkmark}>
              <Ionicons name="checkmark" size={20} color="#10b981" />
            </View>
            <View style={styles.changeText}>
              <Text style={styles.changeTitle}>Simpler Contacts</Text>
              <Text style={styles.changeDesc}>
                No need to copy and paste Device IDs
              </Text>
            </View>
          </View>

          <View style={styles.changeItem}>
            <View style={styles.checkmark}>
              <Ionicons name="checkmark" size={20} color="#10b981" />
            </View>
            <View style={styles.changeText}>
              <Text style={styles.changeTitle}>Phone-Based Routing</Text>
              <Text style={styles.changeDesc}>
                Messages route by contact phone number
              </Text>
            </View>
          </View>

          <View style={styles.changeItem}>
            <View style={styles.checkmark}>
              <Ionicons name="checkmark" size={20} color="#10b981" />
            </View>
            <View style={styles.changeText}>
              <Text style={styles.changeTitle}>Real-Time Messaging</Text>
              <Text style={styles.changeDesc}>
                Instant delivery when both are online
              </Text>
            </View>
          </View>
        </View>

        {/* Regenerate Button */}
        <TouchableOpacity
          style={styles.regenerateButton}
          onPress={regenerateDeviceId}
          activeOpacity={0.85}
        >
          <Ionicons name="refresh" size={20} color="#ef4444" />
          <Text style={styles.regenerateText}>Regenerate Device ID</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#f3f4f6",
  },
  backButton: {
    padding: 8,
    marginLeft: -8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#1f2937",
  },
  headerSpacer: {
    width: 40,
  },
  content: {
    padding: 16,
    paddingBottom: 32,
  },
  infoCard: {
    backgroundColor: "#dcfce7",
    borderRadius: 12,
    padding: 16,
    marginBottom: 24,
    alignItems: "center",
    borderLeftWidth: 4,
    borderLeftColor: "#10b981",
  },
  infoIcon: {
    marginBottom: 8,
  },
  infoTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#1f2937",
    marginBottom: 8,
  },
  infoText: {
    fontSize: 14,
    color: "#6b7280",
    textAlign: "center",
    lineHeight: 20,
  },
  deviceIdSection: {
    marginBottom: 24,
  },
  sectionHeader: {
    marginBottom: 12,
  },
  sectionLabel: {
    fontSize: 14,
    fontWeight: "700",
    color: "#1f2937",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  sectionSubtext: {
    fontSize: 12,
    color: "#9ca3af",
    marginTop: 4,
  },
  deviceIdBox: {
    backgroundColor: "#f9fafb",
    borderRadius: 8,
    padding: 16,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  deviceIdText: {
    fontSize: 13,
    color: "#1f2937",
    fontFamily: "monospace",
    flex: 1,
    marginRight: 8,
  },
  copyButton: {
    padding: 8,
    marginRight: -8,
  },
  copied: {
    fontSize: 12,
    color: "#10b981",
    marginTop: 8,
    fontWeight: "600",
  },
  note: {
    fontSize: 12,
    color: "#9ca3af",
    marginTop: 12,
    lineHeight: 18,
    fontStyle: "italic",
  },
  instructionsSection: {
    marginBottom: 24,
  },
  instructionItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 16,
  },
  stepNumber: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#10b981",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  stepNumberText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#ffffff",
  },
  instructionText: {
    flex: 1,
    fontSize: 14,
    color: "#6b7280",
    lineHeight: 20,
    marginTop: 2,
  },
  changesSection: {
    marginBottom: 24,
  },
  changeItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 16,
    backgroundColor: "#f0fdf4",
    padding: 12,
    borderRadius: 8,
  },
  checkmark: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#10b981",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
    flexShrink: 0,
  },
  changeText: {
    flex: 1,
  },
  changeTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: "#1f2937",
    marginBottom: 2,
  },
  changeDesc: {
    fontSize: 12,
    color: "#6b7280",
  },
  regenerateButton: {
    backgroundColor: "#fee2e2",
    borderRadius: 8,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  regenerateText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#ef4444",
    marginLeft: 8,
  },
});

export default DeviceIdScreen;
