import React, { useState, useCallback } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  Platform,
  Alert,
  ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import socketService from "../utils/socketService";

/**
 * PhoneSetupScreen - Set user's phone number on first app launch
 *
 * This runs ONCE at app startup, not in the chat screen
 * After setup, user never sees this again
 */
const PhoneSetupScreen = ({ navigation }) => {
  const [phoneInput, setPhoneInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  // Save phone number to storage
  const handleContinue = useCallback(async () => {
    try {
      if (!phoneInput.trim()) {
        Alert.alert("Error", "Please enter a phone number");
        return;
      }

      setIsLoading(true);

      // Normalize phone number
      const normalized = socketService.normalizePhoneNumber(phoneInput);
      if (!normalized) {
        Alert.alert("Invalid", "Invalid phone number format");
        setIsLoading(false);
        return;
      }

      console.log("[PhoneSetup] Saving phone:", normalized);

      // Save to AsyncStorage
      await AsyncStorage.setItem("userPhoneNumber", normalized);

      // Verify it was saved
      const verify = await AsyncStorage.getItem("userPhoneNumber");
      if (verify !== normalized) {
        throw new Error("Phone number verification failed");
      }

      console.log("[PhoneSetup] ✅ Phone saved:", normalized);

      // Navigate to main app
      navigation.replace("MainTabs");
    } catch (error) {
      console.error("[PhoneSetup] Error:", error);
      Alert.alert("Error", "Failed to save phone number: " + error.message);
      setIsLoading(false);
    }
  }, [phoneInput, navigation]);

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />

      <View style={styles.content}>
        {/* Icon */}
        <View style={styles.iconContainer}>
          <Ionicons name="phone-portrait" size={64} color="#2563eb" />
        </View>

        {/* Title */}
        <Text style={styles.title}>Set Your Phone Number</Text>
        <Text style={styles.subtitle}>
          Each device needs a unique phone number to send and receive messages
        </Text>

        {/* Input */}
        <View style={styles.inputSection}>
          <Text style={styles.label}>Enter Your Phone Number:</Text>
          <TextInput
            style={styles.input}
            placeholder="+918765432100"
            placeholderTextColor="#d1d5db"
            value={phoneInput}
            onChangeText={setPhoneInput}
            keyboardType="phone-pad"
            editable={!isLoading}
            autoFocus
          />
          <Text style={styles.hint}>
            Format: +XXXXXXXXXXX (include country code)
          </Text>
        </View>

        {/* Continue Button */}
        <TouchableOpacity
          style={[styles.button, isLoading && { opacity: 0.6 }]}
          onPress={handleContinue}
          disabled={isLoading}
        >
          {isLoading ? (
            <ActivityIndicator size="small" color="#ffffff" />
          ) : (
            <Text style={styles.buttonText}>Continue</Text>
          )}
        </TouchableOpacity>

        {/* Info Box */}
        <View style={styles.infoBox}>
          <Ionicons
            name="information-circle"
            size={20}
            color="#2563eb"
            style={styles.infoIcon}
          />
          <Text style={styles.infoText}>
            You'll use this number to chat with your contacts. You can change it
            later in settings.
          </Text>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  content: {
    flex: 1,
    paddingHorizontal: 20,
    paddingVertical: 40,
    justifyContent: "center",
  },
  iconContainer: {
    alignItems: "center",
    marginBottom: 24,
  },
  title: {
    fontSize: 28,
    fontWeight: "700",
    color: "#111827",
    textAlign: "center",
    marginBottom: 12,
  },
  subtitle: {
    fontSize: 15,
    color: "#6b7280",
    textAlign: "center",
    marginBottom: 32,
    lineHeight: 22,
  },
  inputSection: {
    marginBottom: 32,
  },
  label: {
    fontSize: 14,
    fontWeight: "600",
    color: "#374151",
    marginBottom: 12,
  },
  input: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: "#111827",
    marginBottom: 8,
  },
  hint: {
    fontSize: 12,
    color: "#9ca3af",
    fontWeight: "500",
    marginTop: 8,
  },
  button: {
    backgroundColor: "#2563eb",
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 32,
  },
  buttonText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "600",
  },
  infoBox: {
    backgroundColor: "#eff6ff",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "flex-start",
  },
  infoIcon: {
    marginRight: 12,
    marginTop: 2,
  },
  infoText: {
    flex: 1,
    fontSize: 12,
    color: "#1e40af",
    lineHeight: 18,
    fontWeight: "500",
  },
});

export default PhoneSetupScreen;
