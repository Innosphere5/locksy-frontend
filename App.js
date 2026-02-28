import React from "react";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { Ionicons } from "@expo/vector-icons";
import { View, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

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
import CallsScreen from "./screens/CallsScreen";
import VaultScreen from "./screens/VaultScreen";
import PrivacySecurityScreen from "./screens/PrivacySecurityScreen";
import ChatDetailScreen from "./screens/ChatDetailScreen";
import ContactPickerScreen from "./screens/Contactpickerscreen";

// Services
import connectionManager from "./utils/connectionManager";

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
const MainTabsWrapper = () => {
  React.useEffect(() => {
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
    };

    initializeConnection();

    // Cleanup on unmount
    return () => {
      // Don't disconnect - keep connection alive
      // connectionManager.disconnect();
    };
  }, []);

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
          height: Platform.OS === "ios" ? 88 : 68,
          paddingBottom: Platform.OS === "ios" ? 28 : 12,
          paddingTop: 8,
          backgroundColor: "#ffffff",
          borderTopWidth: 1,
          borderTopColor: "#e5e7eb",
          elevation: 8,
          shadowColor: "#000",
          shadowOffset: { width: 0, height: -2 },
          shadowOpacity: 0.05,
          shadowRadius: 8,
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
        name="Calls"
        component={CallsScreen}
        options={{
          tabBarIcon: ({ focused, color, size }) => (
            <TabBarIcon
              name="call"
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
  return (
    <ChatProvider>
      <NavigationContainer>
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
        </Stack.Navigator>
      </NavigationContainer>
    </ChatProvider>
  );
}
