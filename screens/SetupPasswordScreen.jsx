import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Animated,
  Alert,
  ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as SecureStore from "expo-secure-store";
import * as Crypto from "expo-crypto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as LocalAuthentication from 'expo-local-authentication';
import EnhancedStorageService from "../utils/storageEnhanced";

const STORAGE_KEYS = {
  PASSWORD_HASH: "locksy_password_hash",
  PASSWORD_SALT: "locksy_password_salt",
  FAILED_ATTEMPTS: "locksy_failed_password_attempts",
  LOCKOUT_UNTIL: "locksy_lockout_until",
};

const SetupPasswordScreen = ({ navigation }) => {
  // State Management
  const [mode, setMode] = useState(null); // 'create' | 'login'
  const [isLoading, setIsLoading] = useState(true);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [focusedInput, setFocusedInput] = useState(null);
  const [error, setError] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutTimer, setLockoutTimer] = useState(0);
  const [appLockEnabled, setAppLockEnabled] = useState(false);
  const [failedLoginProtectionEnabled, setFailedLoginProtectionEnabled] = useState(true);

  // Refs
  const shakeAnimation = useRef(new Animated.Value(0)).current;
  const newPasswordRef = useRef(null);
  const confirmPasswordRef = useRef(null);
  const loginPasswordRef = useRef(null);

  // Route to next screen based on phone setup status
  const routeToNextScreen = async () => {
    try {
      const userPhone = await AsyncStorage.getItem("userPhoneNumber");

      if (userPhone) {
        // Phone already set - go directly to MainTabs
        console.log("[SetupPassword] Phone already set, going to MainTabs");
        navigation.navigate("MainTabs");
      } else {
        // Phone not set - go to PhoneSetup first
        console.log("[SetupPassword] Phone not set, going to PhoneSetup");
        navigation.navigate("PhoneSetup");
      }
    } catch (error) {
      console.error("[SetupPassword] Error checking phone:", error);
      // On error, go to PhoneSetup as safeguard
      navigation.navigate("PhoneSetup");
    }
  };

  // Check if password exists on mount
  useEffect(() => {
    checkPasswordExists();
    checkLockoutState();
    loadPrivacySettings();
  }, []);

  const loadPrivacySettings = async () => {
    try {
      const settings = await EnhancedStorageService.getPrivacySettings();
      setFailedLoginProtectionEnabled(settings.failedLoginProtection ?? true);
      
      if (settings.appLock) {
        setAppLockEnabled(true);
        if (mode === "login" || !mode) { // If mode is already known or checking
           const hasHardware = await LocalAuthentication.hasHardwareAsync();
           const isEnrolled = await LocalAuthentication.isEnrolledAsync();
           if (hasHardware && isEnrolled) {
             handleBiometricAuth();
           }
        }
      }
    } catch (e) {
      console.warn("Error loading privacy settings in lock screen", e);
    }
  };

  const checkAppLock = async () => {
     // Re-using logic in loadPrivacySettings
     await loadPrivacySettings();
  };

  const handleBiometricAuth = async () => {
    if (lockoutTimer > 0) {
      const minutes = Math.floor(lockoutTimer / 60);
      const seconds = lockoutTimer % 60;
      Alert.alert("Locked Out", `Please try again in ${minutes}:${seconds.toString().padStart(2, "0")}.`);
      return;
    }

    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock Locksy',
        fallbackLabel: 'Use Password',
        disableDeviceFallback: false,
      });

      if (result.success) {
        await resetLockout();
        try {
          let storedNickname = await SecureStore.getItemAsync("locksy_nickname");
          if (!storedNickname) storedNickname = await AsyncStorage.getItem("locksy_nickname");
          
          let storedCid = await SecureStore.getItemAsync("locksy_client_id");
          if (!storedCid) storedCid = await AsyncStorage.getItem("locksy_client_id");

          if (storedNickname || storedCid) {
            await routeToNextScreen();
          } else {
            navigation.navigate("Identity");
          }
        } catch (e) {
          console.warn("Error checking identity:", e);
          navigation.navigate("Identity");
        }
      }
    } catch (error) {
      console.warn("Biometric auth error", error);
    }
  };

  const checkLockoutState = async () => {
    try {
      const attemptsStr = await AsyncStorage.getItem(STORAGE_KEYS.FAILED_ATTEMPTS);
      if (attemptsStr) setFailedAttempts(parseInt(attemptsStr, 10));

      const lockoutStr = await AsyncStorage.getItem(STORAGE_KEYS.LOCKOUT_UNTIL);
      if (lockoutStr) {
        const lockoutTime = parseInt(lockoutStr, 10);
        const now = Date.now();
        if (lockoutTime > now) {
          setLockoutTimer(Math.ceil((lockoutTime - now) / 1000));
        } else {
          await resetLockout();
        }
      }
    } catch (e) {
      console.warn("Error reading lockout state", e);
    }
  };

  useEffect(() => {
    let interval;
    if (lockoutTimer > 0) {
      interval = setInterval(() => {
        setLockoutTimer((prev) => {
          if (prev <= 1) {
            clearInterval(interval);
            resetLockout();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [lockoutTimer]);

  const resetLockout = async () => {
    try {
      setFailedAttempts(0);
      setLockoutTimer(0);
      await AsyncStorage.removeItem(STORAGE_KEYS.FAILED_ATTEMPTS);
      await AsyncStorage.removeItem(STORAGE_KEYS.LOCKOUT_UNTIL);
      setError("");
    } catch (e) {
      console.warn("Error resetting lockout state", e);
    }
  };

  const checkPasswordExists = async () => {
    try {
      const passwordHash = await SecureStore.getItemAsync(
        STORAGE_KEYS.PASSWORD_HASH,
      );
      setMode(passwordHash ? "login" : "create");
    } catch (error) {
      console.error("Error checking password:", error);
      Alert.alert("Error", "Failed to check password status");
      setMode("create");
    } finally {
      setIsLoading(false);
    }
  };

  // Password validation for create mode
  const hasMinLength = newPassword.length >= 8;
  const hasMixedChars = /(?=.*[a-zA-Z])(?=.*[0-9])/.test(newPassword);
  const hasSpecialChar = /[!@#$%^&*(),.?":{}|<>]/.test(newPassword);
  const passwordsMatch =
    newPassword.length > 0 &&
    confirmPassword.length > 0 &&
    newPassword === confirmPassword;

  const isCreateFormValid =
    hasMinLength && hasMixedChars && hasSpecialChar && passwordsMatch;
  const isLoginFormValid = loginPassword.length > 0;

  // Hash password using expo-crypto
  const hashPassword = async (password, salt) => {
    try {
      const combinedString = password + salt;
      const hash = await Crypto.digestStringAsync(
        Crypto.CryptoDigestAlgorithm.SHA256,
        combinedString,
      );
      return hash;
    } catch (error) {
      console.error("Error hashing password:", error);
      throw error;
    }
  };

  // Generate random salt
  const generateSalt = async () => {
    try {
      const randomBytes = await Crypto.getRandomBytesAsync(16);
      return Array.from(randomBytes)
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    } catch (error) {
      console.error("Error generating salt:", error);
      throw error;
    }
  };

  // Handle password creation
  const handleCreatePassword = async () => {
    if (!isCreateFormValid) {
      triggerShakeAnimation();
      setError("Please meet all password requirements");
      return;
    }

    setIsProcessing(true);
    setError("");

    try {
      // Generate salt and hash password
      const salt = await generateSalt();
      const hashedPassword = await hashPassword(newPassword, salt);

      // Store securely
      await SecureStore.setItemAsync(
        STORAGE_KEYS.PASSWORD_HASH,
        hashedPassword,
      );
      await SecureStore.setItemAsync(STORAGE_KEYS.PASSWORD_SALT, salt);

      // Navigate to Identity and pass plaintext password for backup encryption
      navigation.navigate("Identity", { passwordPlain: newPassword });
    } catch (error) {
      console.error("Error creating password:", error);
      Alert.alert("Error", "Failed to create password. Please try again.", [
        { text: "OK" },
      ]);
    } finally {
      setIsProcessing(false);
    }
  };

  // Handle login
  const handleLogin = async () => {
    if (lockoutTimer > 0) {
      const minutes = Math.floor(lockoutTimer / 60);
      const seconds = lockoutTimer % 60;
      Alert.alert("Locked Out", `Please try again in ${minutes}:${seconds.toString().padStart(2, "0")}.`);
      return;
    }

    if (!isLoginFormValid) {
      triggerShakeAnimation();
      setError("Please enter your password");
      return;
    }

    setIsProcessing(true);
    setError("");

    try {
      // Retrieve stored hash and salt
      const storedHash = await SecureStore.getItemAsync(
        STORAGE_KEYS.PASSWORD_HASH,
      );
      const storedSalt = await SecureStore.getItemAsync(
        STORAGE_KEYS.PASSWORD_SALT,
      );

      if (!storedHash || !storedSalt) {
        throw new Error("Password data not found");
      }

      // Hash entered password with stored salt
      const enteredHash = await hashPassword(loginPassword, storedSalt);

      // Compare hashes
      if (enteredHash === storedHash) {
        // Clear password
        setLoginPassword("");
        await resetLockout();
        // If identity already created, skip Identity screen
        try {
          let storedNickname =
            await SecureStore.getItemAsync("locksy_nickname");
          if (!storedNickname) storedNickname = await AsyncStorage.getItem("locksy_nickname");

          let storedCid = await SecureStore.getItemAsync("locksy_client_id");
          if (!storedCid) storedCid = await AsyncStorage.getItem("locksy_client_id");

          if (storedNickname || storedCid) {
            // Route by phone setup status
            await routeToNextScreen();
          } else {
            navigation.navigate("Identity");
          }
        } catch (e) {
          console.warn("Error checking identity:", e);
          navigation.navigate("Identity");
        }
      } else {
        triggerShakeAnimation();

        const newAttempts = failedAttempts + 1;
        setFailedAttempts(newAttempts);
        await AsyncStorage.setItem(STORAGE_KEYS.FAILED_ATTEMPTS, newAttempts.toString());

        if (failedLoginProtectionEnabled) {
          if (newAttempts >= 5) {
            Alert.alert(
              "Security Alert", 
              "5 failed attempts reached. To protect your data, all local content has been wiped. Please setup a new password.",
              [{ 
                text: "OK", 
                onPress: async () => {
                  await EnhancedStorageService.wipeAllData();
                  setMode("create");
                  setLoginPassword("");
                  setFailedAttempts(0);
                  setError("");
                  navigation.reset({
                    index: 0,
                    routes: [{ name: "Splash" }],
                  });
                } 
              }]
            );
            return;
          }
          
          setError(`Incorrect password. ${5 - newAttempts} attempts remaining.`);
        } else {
          // Feature disabled: Just show simple error
          setError("Incorrect password. Please try again.");
          
          // Still implement a basic safety lockout (optional but recommended)
          if (newAttempts >= 5) {
            const lockoutTime = Date.now() + 5 * 60 * 1000; // 5 minutes
            await AsyncStorage.setItem(STORAGE_KEYS.LOCKOUT_UNTIL, lockoutTime.toString());
            setLockoutTimer(5 * 60);
            setError("Password limit reached. Please try again after 5 minutes.");
            Alert.alert("Password Limit Reached", "Too many failed attempts. Please try again after 5 minutes.");
          }
        }
        setLoginPassword("");
      }
    } catch (error) {
      console.error("Error during login:", error);
      Alert.alert("Error", "Failed to verify password. Please try again.", [
        { text: "OK" },
      ]);
    } finally {
      setIsProcessing(false);
    }
  };

  // Trigger shake animation
  const triggerShakeAnimation = () => {
    Animated.sequence([
      Animated.timing(shakeAnimation, {
        toValue: 10,
        duration: 50,
        useNativeDriver: true,
      }),
      Animated.timing(shakeAnimation, {
        toValue: -10,
        duration: 50,
        useNativeDriver: true,
      }),
      Animated.timing(shakeAnimation, {
        toValue: 10,
        duration: 50,
        useNativeDriver: true,
      }),
      Animated.timing(shakeAnimation, {
        toValue: 0,
        duration: 50,
        useNativeDriver: true,
      }),
    ]).start();
  };

  // Handle forgot password
  const handleForgotPassword = () => {
    Alert.alert(
      "Reset Password",
      "This will delete all your stored data. Are you sure you want to continue?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reset",
          style: "destructive",
          onPress: async () => {
            try {
              await SecureStore.deleteItemAsync(STORAGE_KEYS.PASSWORD_HASH);
              await SecureStore.deleteItemAsync(STORAGE_KEYS.PASSWORD_SALT);
              setMode("create");
              setLoginPassword("");
              setError("");
              Alert.alert(
                "Success",
                "Password reset. Please create a new password.",
              );
            } catch (error) {
              console.error("Error resetting password:", error);
              Alert.alert("Error", "Failed to reset password");
            }
          },
        },
      ],
    );
  };

  // Loading state
  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#2563eb" />
        <Text style={styles.loadingText}>Loading...</Text>
      </View>
    );
  }

  // Render create password mode
  const renderCreateMode = () => (
    <>
      {/* Progress Indicator */}
      <View style={styles.progressContainer}>
        <View style={styles.progressBar} />
        <View style={styles.progressBarInactive} />
        <View style={styles.progressBarInactive} />
      </View>

      {/* Shield Icon */}
      <View style={styles.iconContainer}>
        <View style={styles.iconBackground}>
          <Ionicons name="shield-checkmark" size={48} color="#2563eb" />
        </View>
      </View>

      {/* Title and Description */}
      <Text style={styles.title}>Create Access Password</Text>
      <Text style={styles.description}>
        This password unlocks your <Text style={styles.boldText}>Locksy</Text>
        {"\n"}vault. It is never sent to any server.
      </Text>

      {/* New Password Input */}
      <View style={styles.inputContainer}>
        <Text style={styles.inputLabel}>NEW PASSWORD</Text>
        <View
          style={[
            styles.inputWrapper,
            focusedInput === "new" && styles.inputWrapperFocused,
          ]}
          onStartShouldSetResponder={() => true}
          onResponderGrant={() => newPasswordRef.current?.focus()}
        >
          <TextInput
            ref={newPasswordRef}
            style={styles.input}
            value={newPassword}
            onChangeText={(text) => {
              setNewPassword(text);
              setError("");
            }}
            secureTextEntry={!showNewPassword}
            placeholder="Enter password"
            placeholderTextColor="#9ca3af"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="next"
            editable={!isProcessing}
            onFocus={() => setFocusedInput("new")}
            onBlur={() => setFocusedInput(null)}
            onSubmitEditing={() => confirmPasswordRef.current?.focus()}
          />
          <TouchableOpacity
            style={styles.eyeButton}
            onPress={() => setShowNewPassword(!showNewPassword)}
            activeOpacity={0.7}
            disabled={isProcessing}
          >
            <Ionicons
              name={showNewPassword ? "eye-outline" : "eye-off-outline"}
              size={22}
              color="#6b7280"
            />
          </TouchableOpacity>
        </View>
      </View>

      {/* Confirm Password Input */}
      <View style={styles.inputContainer}>
        <Text style={styles.inputLabel}>CONFIRM PASSWORD</Text>
        <View
          style={[
            styles.inputWrapper,
            focusedInput === "confirm" && styles.inputWrapperFocused,
            confirmPassword.length > 0 &&
            !passwordsMatch &&
            styles.inputWrapperError,
          ]}
          onStartShouldSetResponder={() => true}
          onResponderGrant={() => confirmPasswordRef.current?.focus()}
        >
          <TextInput
            ref={confirmPasswordRef}
            style={styles.input}
            value={confirmPassword}
            onChangeText={(text) => {
              setConfirmPassword(text);
              setError("");
            }}
            secureTextEntry={!showConfirmPassword}
            placeholder="Re-enter password"
            placeholderTextColor="#9ca3af"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="done"
            editable={!isProcessing}
            onFocus={() => setFocusedInput("confirm")}
            onBlur={() => setFocusedInput(null)}
            onSubmitEditing={handleCreatePassword}
          />
          <TouchableOpacity
            style={styles.eyeButton}
            onPress={() => setShowConfirmPassword(!showConfirmPassword)}
            activeOpacity={0.7}
            disabled={isProcessing}
          >
            <Ionicons
              name={showConfirmPassword ? "eye-outline" : "eye-off-outline"}
              size={22}
              color="#6b7280"
            />
          </TouchableOpacity>
        </View>
        {confirmPassword.length > 0 && !passwordsMatch && (
          <Text style={styles.errorText}>Passwords do not match</Text>
        )}
      </View>

      {/* Security Rules */}
      <View style={styles.rulesContainer}>
        <Text style={styles.rulesTitle}>SECURITY REQUIREMENTS</Text>

        <View style={styles.ruleItem}>
          <Ionicons
            name={hasMinLength ? "checkmark-circle" : "ellipse-outline"}
            size={22}
            color={hasMinLength ? "#10b981" : "#d1d5db"}
          />
          <Text
            style={[styles.ruleText, hasMinLength && styles.ruleTextActive]}
          >
            Minimum 8 characters
          </Text>
        </View>

        <View style={styles.ruleItem}>
          <Ionicons
            name={hasMixedChars ? "checkmark-circle" : "ellipse-outline"}
            size={22}
            color={hasMixedChars ? "#10b981" : "#d1d5db"}
          />
          <Text
            style={[styles.ruleText, hasMixedChars && styles.ruleTextActive]}
          >
            Mix of letters and numbers
          </Text>
        </View>

        <View style={styles.ruleItem}>
          <Ionicons
            name={hasSpecialChar ? "checkmark-circle" : "ellipse-outline"}
            size={22}
            color={hasSpecialChar ? "#10b981" : "#d1d5db"}
          />
          <Text
            style={[styles.ruleText, hasSpecialChar && styles.ruleTextActive]}
          >
            At least one special character
          </Text>
        </View>

        <View style={styles.ruleItem}>
          <Ionicons
            name={passwordsMatch ? "checkmark-circle" : "ellipse-outline"}
            size={22}
            color={passwordsMatch ? "#10b981" : "#d1d5db"}
          />
          <Text
            style={[styles.ruleText, passwordsMatch && styles.ruleTextActive]}
          >
            Passwords match
          </Text>
        </View>
      </View>

      {/* Error Message */}
      {error ? (
        <View style={styles.errorContainer}>
          <Ionicons name="alert-circle" size={18} color="#ef4444" />
          <Text style={styles.errorMessage}>{error}</Text>
        </View>
      ) : null}

      {/* Create Button */}
      <Animated.View
        style={[
          styles.buttonContainer,
          { transform: [{ translateX: shakeAnimation }] },
        ]}
      >
        <TouchableOpacity
          style={[
            styles.createButton,
            (!isCreateFormValid || isProcessing) && styles.createButtonDisabled,
          ]}
          onPress={handleCreatePassword}
          disabled={!isCreateFormValid || isProcessing}
          activeOpacity={0.85}
        >
          {isProcessing ? (
            <ActivityIndicator size="small" color="#ffffff" />
          ) : (
            <>
              <Text style={styles.createButtonText}>Continue</Text>
              <Ionicons name="arrow-forward" size={20} color="#ffffff" />
            </>
          )}
        </TouchableOpacity>
      </Animated.View>

      {/* Help Link */}
      <TouchableOpacity style={styles.helpLink} activeOpacity={0.7}>
        <Ionicons name="help-circle-outline" size={16} color="#2563eb" />
        <Text style={styles.helpLinkText}>Why do I need a password?</Text>
      </TouchableOpacity>
    </>
  );

  // Render login mode
  const renderLoginMode = () => (
    <>
      {/* Shield Icon */}
      <View style={[styles.iconContainer, styles.loginIconContainer]}>
        <View style={styles.iconBackground}>
          <Ionicons name="lock-closed" size={48} color="#2563eb" />
        </View>
      </View>

      {/* Title and Description */}
      <Text style={styles.title}>Welcome Back</Text>
      <Text style={styles.description}>
        Enter your password to unlock{"\n"}
        <Text style={styles.boldText}>Locksy</Text> vault
      </Text>

      {/* Login Password Input */}
      <View style={styles.inputContainer}>
        <Text style={styles.inputLabel}>PASSWORD</Text>
        <View
          style={[
            styles.inputWrapper,
            focusedInput === "login" && styles.inputWrapperFocused,
            error && styles.inputWrapperError,
          ]}
          onStartShouldSetResponder={() => true}
          onResponderGrant={() => loginPasswordRef.current?.focus()}
        >
          <TextInput
            ref={loginPasswordRef}
            style={styles.input}
            value={loginPassword}
            onChangeText={(text) => {
              setLoginPassword(text);
              setError("");
            }}
            secureTextEntry={!showLoginPassword}
            placeholder="Enter your password"
            placeholderTextColor="#9ca3af"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="done"
            editable={!isProcessing}
            onFocus={() => setFocusedInput("login")}
            onBlur={() => setFocusedInput(null)}
            onSubmitEditing={handleLogin}
            autoFocus
          />
          <TouchableOpacity
            style={styles.eyeButton}
            onPress={() => setShowLoginPassword(!showLoginPassword)}
            activeOpacity={0.7}
            disabled={isProcessing}
          >
            <Ionicons
              name={showLoginPassword ? "eye-outline" : "eye-off-outline"}
              size={22}
              color="#6b7280"
            />
          </TouchableOpacity>
        </View>
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
      </View>

      {/* Login Button */}
      <Animated.View
        style={[
          styles.buttonContainer,
          styles.loginButtonContainer,
          { transform: [{ translateX: shakeAnimation }] },
        ]}
      >
        <TouchableOpacity
          style={[
            styles.createButton,
            (!isLoginFormValid || isProcessing || lockoutTimer > 0) && styles.createButtonDisabled,
          ]}
          onPress={handleLogin}
          disabled={!isLoginFormValid || isProcessing || lockoutTimer > 0}
          activeOpacity={0.85}
        >
          {isProcessing ? (
            <ActivityIndicator size="small" color="#ffffff" />
          ) : (
            <>
              <Text style={styles.createButtonText}>
                {lockoutTimer > 0
                  ? `Try again in ${Math.floor(lockoutTimer / 60)}:${(lockoutTimer % 60).toString().padStart(2, "0")}`
                  : "Unlock"}
              </Text>
              {lockoutTimer === 0 && <Ionicons name="lock-open-outline" size={20} color="#ffffff" />}
            </>
          )}
        </TouchableOpacity>
      </Animated.View>

      {appLockEnabled && (
        <TouchableOpacity
          style={[
            styles.createButton,
            { backgroundColor: "#f3f4f6", marginTop: 16 },
            (isProcessing || lockoutTimer > 0) && styles.createButtonDisabled
          ]}
          onPress={handleBiometricAuth}
          disabled={isProcessing || lockoutTimer > 0}
          activeOpacity={0.85}
        >
          <Text style={[styles.createButtonText, { color: "#374151" }]}>Use Biometrics / Device PIN</Text>
          <Ionicons name="finger-print" size={20} color="#374151" />
        </TouchableOpacity>
      )}

      {/* Forgot Password Link */}
      <TouchableOpacity
        style={styles.helpLink}
        activeOpacity={0.7}
        onPress={handleForgotPassword}
        disabled={isProcessing}
      >
        <Ionicons name="key-outline" size={16} color="#ef4444" />
        <Text style={styles.forgotPasswordText}>Forgot Password?</Text>
      </TouchableOpacity>
    </>
  );

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={0}
    >
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {mode === "create" ? renderCreateMode() : renderLoginMode()}
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#ffffff",
  },
  loadingText: {
    marginTop: 12,
    fontSize: 16,
    color: "#6b7280",
    fontWeight: "500",
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: Platform.OS === "ios" ? 60 : 40,
    paddingBottom: 40,
  },
  progressContainer: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 40,
  },
  progressBar: {
    flex: 1,
    height: 4,
    backgroundColor: "#2563eb",
    borderRadius: 2,
  },
  progressBarInactive: {
    flex: 1,
    height: 4,
    backgroundColor: "#e5e7eb",
    borderRadius: 2,
  },
  iconContainer: {
    alignItems: "center",
    marginBottom: 28,
  },
  loginIconContainer: {
    marginTop: 40,
    marginBottom: 32,
  },
  iconBackground: {
    width: 96,
    height: 96,
    borderRadius: 24,
    backgroundColor: "#eff6ff",
    justifyContent: "center",
    alignItems: "center",
  },
  title: {
    fontSize: 28,
    fontWeight: "700",
    color: "#111827",
    textAlign: "center",
    marginBottom: 12,
    letterSpacing: -0.5,
  },
  description: {
    fontSize: 15,
    color: "#6b7280",
    textAlign: "center",
    lineHeight: 22,
    marginBottom: 36,
  },
  boldText: {
    fontWeight: "700",
    color: "#2563eb",
  },
  inputContainer: {
    marginBottom: 20,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#374151",
    marginBottom: 10,
    letterSpacing: 0.8,
  },
  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f9fafb",
    borderRadius: 14,
    borderWidth: 2,
    borderColor: "#e5e7eb",
    paddingHorizontal: 16,
    height: 56,
  },
  inputWrapperFocused: {
    backgroundColor: "#ffffff",
    borderColor: "#2563eb",
    shadowColor: "#2563eb",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 3,
  },
  inputWrapperError: {
    borderColor: "#ef4444",
    backgroundColor: "#fef2f2",
  },
  input: {
    flex: 1,
    fontSize: 16,
    color: "#111827",
    paddingRight: 8,
    fontWeight: "500",
  },
  eyeButton: {
    padding: 6,
  },
  errorText: {
    fontSize: 13,
    color: "#ef4444",
    marginTop: 6,
    marginLeft: 4,
    fontWeight: "500",
  },
  errorContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fef2f2",
    borderRadius: 12,
    padding: 14,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: "#fee2e2",
  },
  errorMessage: {
    fontSize: 14,
    color: "#ef4444",
    marginLeft: 8,
    fontWeight: "500",
    flex: 1,
  },
  rulesContainer: {
    marginTop: 8,
    marginBottom: 32,
    backgroundColor: "#f9fafb",
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  rulesTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: "#374151",
    marginBottom: 18,
    letterSpacing: 0.8,
  },
  ruleItem: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 14,
  },
  ruleText: {
    fontSize: 14,
    color: "#9ca3af",
    marginLeft: 12,
    fontWeight: "500",
  },
  ruleTextActive: {
    color: "#374151",
    fontWeight: "600",
  },
  buttonContainer: {
    marginBottom: 16,
  },
  loginButtonContainer: {
    marginTop: 16,
  },
  createButton: {
    backgroundColor: "#2563eb",
    borderRadius: 14,
    height: 56,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
    shadowColor: "#2563eb",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 6,
  },
  createButtonDisabled: {
    backgroundColor: "#93c5fd",
    shadowOpacity: 0.1,
    elevation: 2,
  },
  createButtonText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#ffffff",
    letterSpacing: 0.3,
  },
  helpLink: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
  },
  helpLinkText: {
    fontSize: 14,
    color: "#2563eb",
    fontWeight: "600",
  },
  forgotPasswordText: {
    fontSize: 14,
    color: "#ef4444",
    fontWeight: "600",
  },
});

export default SetupPasswordScreen;
