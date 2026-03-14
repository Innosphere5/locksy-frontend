import React, { useRef, useState, useEffect } from "react";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { Ionicons } from "@expo/vector-icons";
import { View, Platform, AppState, StyleSheet, Text } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import EnhancedStorageService from "./utils/storageEnhanced";

// Context
import { ChatProvider } from "./context/ChatContext";

// Screens
import SplashScreen from "./screens/SplashScreen";
import SetupPasswordScreen from "./screens/SetupPasswordScreen";
import PhoneSetupScreen from "./screens/PhoneSetupScreen";
import IdentityScreen from "./screens/IdentityScreen";
import ProfileScreen from "./screens/ProfileScreen";
import DeviceIdScreen from "./screens/DeviceIdScreen";
import NewGroupScreenV2 from "./screens/NewGroupScreenV2";
import ChatListScreen from "./screens/ChatListScreen";
import GroupsScreen from "./screens/GroupsScreen";
import GroupListScreenV2 from "./screens/GroupListScreenV2";
import GroupChatScreen from "./screens/GroupChatScreen";
import ChatScreenV2 from "./screens/ChatScreenV2";
import VaultScreen from "./screens/VaultScreen";
import PrivacySecurityScreen from "./screens/PrivacySecurityScreen";
import ChatDetailScreen from "./screens/ChatDetailScreen";
import ContactPickerScreen from "./screens/Contactpickerscreen";
import VaultCategoryScreen from "./screens/VaultCategoryScreen";
import GroupInfoScreen from "./screens/GroupInfoScreen";
import GroupAdminScreen from "./screens/GroupAdminScreen";

// Components
import InvitationPopup from "./components/InvitationPopup";

// Hooks
import { useChat } from "./context/ChatContext";

// Services
import connectionManager from "./utils/connectionManager";
import { cleanupOldMedia } from "./utils/mediaCache";

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

// Custom Tab Bar Icon Component
const TabBarIcon = ({ name, focused, color, size }) => {
  return (
    <View style={{ alignItems: "center", justifyContent: "center" }}>
      <Ionicons
        name={focused ? name : `${name}-outline`}
        size={size}
        color={color}
      />
    </View>
  );
};

// Wrapper component that initializes connection when MainTabs loads
const MainTabsWrapper = ({ navigation }) => {
  useEffect(() => {
    const initializeConnection = async () => {
      try {
        const phoneNumber = await AsyncStorage.getItem("userPhoneNumber");
        if (phoneNumber) {
          console.log("[App] Initializing connection with phone:", phoneNumber);
          await connectionManager.initialize(phoneNumber);
        }
      } catch (error) {
        console.error("[App] Error initializing connection:", error);
      }

      // Automatically background-clean media older than 7 days
      try {
        await cleanupOldMedia();
      } catch (cleanErr) {
        console.log("[App] Cleanup passed with error", cleanErr);
      }
    };

    initializeConnection();

    // Listen for connection changes but remove the call listener

    // Cleanup on unmount
    return () => {

      // Don't disconnect - keep connection alive
      // connectionManager.disconnect();
    };
  }, [navigation]);

  return <MainTabs />;
};

// Main Tab Navigator
const MainTabs = () => {
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: "#2563eb",
        tabBarInactiveTintColor: "#9ca3af",
        tabBarStyle: {
          height: Platform.OS === "ios" ? 90 : 75,
          paddingBottom: Platform.OS === "ios" ? 30 : 15,
          paddingTop: 10,
          backgroundColor: "#ffffff",
          borderTopWidth: 0,
          position: "absolute",
          bottom: 20,
          left: 20,
          right: 20,
          borderRadius: 35,
          elevation: 15,
          shadowColor: "#000",
          shadowOffset: { width: 0, height: 10 },
          shadowOpacity: 0.15,
          shadowRadius: 20,
        },
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: "600",
          marginTop: 4,
        },
      }}
    >
      <Tab.Screen
        name="Chats"
        component={ChatListScreen}
        options={{
          tabBarIcon: ({ focused, color, size }) => (
            <TabBarIcon
              name="chatbubbles"
              focused={focused}
              color={color}
              size={size}
            />
          ),
          tabBarBadge: 3,
          tabBarBadgeStyle: {
            backgroundColor: "#2563eb",
            fontSize: 10,
            fontWeight: "700",
          },
        }}
      />
      <Tab.Screen
        name="Groups"
        component={GroupListScreenV2}
        options={{
          tabBarIcon: ({ focused, color, size }) => (
            <TabBarIcon
              name="people"
              focused={focused}
              color={color}
              size={size}
            />
          ),
        }}
      />
      <Tab.Screen
        name="Vault"
        component={VaultScreen}
        options={{
          tabBarIcon: ({ focused, color, size }) => (
            <TabBarIcon
              name="lock-closed"
              focused={focused}
              color={color}
              size={size}
            />
          ),
        }}
      />
    </Tab.Navigator>
  );
};

// Root Stack Navigator
export default function App() {
  const navigationRef = useRef(null);
  const appState = useRef(AppState.currentState);
  const [appStateVisible, setAppStateVisible] = useState(appState.current);

  return (
    <ChatProvider>
      <AppContent 
        navigationRef={navigationRef} 
        appState={appState} 
        appStateVisible={appStateVisible} 
        setAppStateVisible={setAppStateVisible} 
      />
    </ChatProvider>
  );
}

const AppContent = ({ navigationRef, appState, appStateVisible, setAppStateVisible }) => {
  const { pendingInvitation, acceptGroupInvitation, declineGroupInvitation } = useChat();

  useEffect(() => {
    // Check self-destruction upon initial load
    checkSelfDestruction();

    const subscription = AppState.addEventListener("change", (nextAppState) => {
      // Backgrounding
      if (appState.current.match(/active/) && nextAppState.match(/inactive|background/)) {
        EnhancedStorageService.updatePrivacySettings({ lastBackgroundTime: Date.now() });
      }

      // Foregrounding
      if (appState.current.match(/inactive|background/) && nextAppState === "active") {
        EnhancedStorageService.updatePrivacySettings({ lastActiveTime: Date.now() });
        checkAutoClose(navigationRef);
      }

      appState.current = nextAppState;
      setAppStateVisible(nextAppState);
    });

    return () => {
      subscription.remove();
    };
  }, []);

  const checkSelfDestruction = async () => {
    try {
      const settings = await EnhancedStorageService.getPrivacySettings();
      if (!settings.selfDestruct || settings.selfDestruct === 'none' || settings.selfDestruct === 'never') return;

      const lastActive = settings.lastActiveTime;
      if (!lastActive) {
        // First run or missing data, initialize it
        await EnhancedStorageService.updatePrivacySettings({ lastActiveTime: Date.now() });
        return;
      }

      const limits = {
        '1d': 24 * 60 * 60 * 1000,
        '7d': 7 * 24 * 60 * 60 * 1000,
        '30d': 30 * 24 * 60 * 60 * 1000,
      };

      const limit = limits[settings.selfDestruct];
      if (limit && Date.now() - lastActive > limit) {
        console.log("[App] Self destruction limit reached. PERMANENTLY WIPING ALL DATA.");
        const success = await EnhancedStorageService.wipeAllData();
        if (success && navigationRef.current) {
           navigationRef.current.reset({
             index: 0,
             routes: [{ name: 'Splash' }],
           });
        }
      } else {
        // Still active, update the timestamp
        await EnhancedStorageService.updatePrivacySettings({ lastActiveTime: Date.now() });
      }
    } catch (e) {
      console.warn("Self destruct check error", e);
    }
  };

  const checkAutoClose = async (navRef) => {
    try {
      const settings = await EnhancedStorageService.getPrivacySettings();
      if (!settings.chatAutoClose || settings.chatAutoClose === 'never') return;

      const lastBg = settings.lastBackgroundTime;
      if (!lastBg) return;

      const limits = {
        'immediate': 0,
        '1m': 60 * 1000,
        '5m': 5 * 60 * 1000,
        '10m': 10 * 60 * 1000,
      };

      const limit = limits[settings.chatAutoClose];
      if (limit !== undefined && Date.now() - lastBg > limit) {
        if (navRef.current) {
          console.log("[App] Auto close limit reached. Locking app.");
          // Clear background time so it doesn't keep triggering until next backgrounding
          await EnhancedStorageService.updatePrivacySettings({ lastBackgroundTime: null });
          
          navRef.current.reset({
            index: 0,
            routes: [{ name: 'SetupPassword' }],
          });
        }
      }
    } catch (e) {
      console.warn("Auto close check error", e);
    }
  };

  return (
    <>
      <NavigationContainer ref={navigationRef}>
        <Stack.Navigator
          initialRouteName="Splash"
          screenOptions={{
            headerShown: false,
            animation: "fade",
          }}
        >
          <Stack.Screen
            name="Splash"
            component={SplashScreen}
            options={{
              gestureEnabled: false,
            }}
          />
          <Stack.Screen
            name="SetupPassword"
            component={SetupPasswordScreen}
            options={{
              gestureEnabled: true,
              animation: "slide_from_right",
            }}
          />
          <Stack.Screen
            name="Identity"
            component={IdentityScreen}
            options={{
              gestureEnabled: true,
              animation: "slide_from_right",
            }}
          />
          <Stack.Screen
            name="PhoneSetup"
            component={PhoneSetupScreen}
            options={{
              gestureEnabled: false,
              animation: "slide_from_bottom",
            }}
          />
          <Stack.Screen
            name="Profile"
            component={ProfileScreen}
            options={{
              gestureEnabled: true,
              animation: "slide_from_right",
            }}
          />
          <Stack.Screen
            name="DeviceId"
            component={DeviceIdScreen}
            options={{
              gestureEnabled: true,
              animation: "slide_from_right",
            }}
          />
          <Stack.Screen
            name="MainTabs"
            component={MainTabsWrapper}
            options={{
              gestureEnabled: false,
            }}
          />
          <Stack.Screen
            name="NewGroup"
            component={NewGroupScreenV2}
            options={{
              gestureEnabled: true,
              animation: "slide_from_bottom",
              presentation: "modal",
            }}
          />
          <Stack.Screen
            name="GroupChat"
            component={GroupChatScreen}
            options={{
              headerBackTitleVisible: false,
            }}
          />
          <Stack.Screen
            name="ChatScreen"
            component={ChatScreenV2}
            options={{
              headerShown: false,
              gestureEnabled: true,
              animation: "slide_from_right",
            }}
          />
          <Stack.Screen
            name="PrivacySecurity"
            component={PrivacySecurityScreen}
            options={{
              gestureEnabled: true,
              animation: "slide_from_right",
            }}
          />
          <Stack.Screen
            name="ChatDetail"
            component={ChatDetailScreen}
            options={{
              gestureEnabled: true,
              animation: "slide_from_right",
            }}
          />
          <Stack.Screen
            name="ContactPicker"
            component={ContactPickerScreen}
            options={{
              gestureEnabled: true,
              animation: "slide_from_right",
            }}
          />
          <Stack.Screen
            name="VaultCategory"
            component={VaultCategoryScreen}
            options={{
              gestureEnabled: true,
              animation: "slide_from_right",
            }}
          />
          <Stack.Screen
            name="GroupInfo"
            component={GroupInfoScreen}
            options={{
              gestureEnabled: true,
              animation: "slide_from_right",
            }}
          />
          <Stack.Screen
            name="GroupAdmin"
            component={GroupAdminScreen}
            options={{
              gestureEnabled: true,
              animation: "slide_from_right",
            }}
          />
        </Stack.Navigator>
      </NavigationContainer>

      {/* Invitation Popup */}
      {pendingInvitation?.visible && (
        <InvitationPopup
          visible={pendingInvitation.visible}
          group={pendingInvitation.group}
          onAccept={() => acceptGroupInvitation(pendingInvitation.group)}
          onDecline={() => declineGroupInvitation(pendingInvitation.group)}
        />
      )}

      {/* App Switcher Blur Overlay */}
      {appStateVisible !== "active" && (
        <View style={styles.blurOverlay}>
          <Ionicons name="lock-closed" size={64} color="#ffffff" />
          <Text style={styles.blurText}>Locksy</Text>
        </View>
      )}
    </>
  );
};

const styles = StyleSheet.create({
  blurOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#2563eb', // Solid color to guarantee hiding content
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 9999,
  },
  blurText: {
    color: '#ffffff',
    fontSize: 24,
    fontWeight: '800',
    marginTop: 16,
    letterSpacing: -0.5,
  }
});
