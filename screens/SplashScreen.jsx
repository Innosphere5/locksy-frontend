import React, { useEffect } from "react";
import { View, Image, StyleSheet, StatusBar, Dimensions } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

const { width, height } = Dimensions.get("window");

const SplashScreen = ({ navigation }) => {
  useEffect(() => {
    const checkSetup = async () => {
      try {
        // Check if phone number is already set
        const userPhone = await AsyncStorage.getItem("userPhoneNumber");

        const timer = setTimeout(() => {
          if (userPhone) {
            // Phone already set - go to password setup
            console.log("[Splash] Phone already set, going to SetupPassword");
            navigation.replace("SetupPassword");
          } else {
            // No phone set - will go to password setup first, then phone setup
            console.log("[Splash] No phone set, will prompt after password");
            navigation.replace("SetupPassword");
          }
        }, 2500);

        return () => clearTimeout(timer);
      } catch (error) {
        console.error("[Splash] Error checking phone:", error);
        // On error, go to password setup
        const timer = setTimeout(() => {
          navigation.replace("SetupPassword");
        }, 2500);
        return () => clearTimeout(timer);
      }
    };

    checkSetup();
  }, [navigation]);

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#f5f5f5" />
      <Image
        source={require("../assets/locksy.jpg")}
        style={styles.logo}
        resizeMode="contain"
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f5f5f5",
    justifyContent: "center",
    alignItems: "center",
  },
  logo: {
    width: width * 0.7,
    height: height * 0.15,
    maxWidth: 350,
    maxHeight: 120,
  },
});

export default SplashScreen;
