import React, { useEffect, useRef, useCallback } from "react";
import {
  View,
  StyleSheet,
  StatusBar,
  Dimensions,
} from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEventListener } from "expo";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";

// ─── Constants ────────────────────────────────────────────────────────────────

/** Safety net: navigate forward if video never fires `playToEnd` */
const FALLBACK_TIMEOUT_MS = 8000;

/** Source is a square 560×560 video — aspect ratio 1:1 */
const VIDEO_ASPECT_RATIO = 1;

// ─── Component ────────────────────────────────────────────────────────────────

const SplashScreen = ({ navigation }) => {
  const insets = useSafeAreaInsets();
  const hasNavigatedRef = useRef(false);
  const fallbackTimerRef = useRef(null);

  // ── Player setup (expo-video) ──────────────────────────────────────────────
  // useVideoPlayer is lifecycle-safe: auto-released on unmount
  const player = useVideoPlayer(
    require("../assets/locksy.mp4"),
    (p) => {
      p.loop = false;
      p.muted = false;          // keep original audio
      p.audioMixingMode = "mixWithOthers"; // don't interrupt user's music
      p.play();
    }
  );

  // ── Navigation guard (runs exactly once) ──────────────────────────────────
  const navigateForward = useCallback(async () => {
    if (hasNavigatedRef.current) return;
    hasNavigatedRef.current = true;

    if (fallbackTimerRef.current) {
      clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }

    try {
      const userPhone = await AsyncStorage.getItem("userPhoneNumber");
      if (userPhone) {
        console.log("[Splash] Phone already set → SetupPassword");
      } else {
        console.log("[Splash] No phone set → SetupPassword");
      }
      navigation.replace("SetupPassword");
    } catch (error) {
      console.error("[Splash] AsyncStorage error:", error);
      navigation.replace("SetupPassword");
    }
  }, [navigation]);

  // ── Fallback timer ─────────────────────────────────────────────────────────
  useEffect(() => {
    fallbackTimerRef.current = setTimeout(() => {
      console.warn("[Splash] Fallback timer fired — video did not complete");
      navigateForward();
    }, FALLBACK_TIMEOUT_MS);

    return () => {
      if (fallbackTimerRef.current) {
        clearTimeout(fallbackTimerRef.current);
      }
    };
  }, [navigateForward]);

  // ── Listen for video end using expo-video's event system ──────────────────
  // `playToEnd` fires exactly once when the video reaches the end
  useEventListener(player, "playToEnd", () => {
    navigateForward();
  });

  // ── Error fallback via statusChange ───────────────────────────────────────
  useEventListener(player, "statusChange", ({ status, error }) => {
    if (status === "error") {
      console.error("[Splash] Player error:", error?.message);
      // Don't navigate immediately — let the fallback timer handle it
      // so minor transient errors don't cause jarring instant navigation
    }
  });

  // ── Responsive sizing ──────────────────────────────────────────────────────
  const { width: screenWidth, height: screenHeight } = Dimensions.get("window");
  const usableWidth = screenWidth - insets.left - insets.right;

  // Fit inside layout: max 80% of usable width, max 45% of screen height
  const videoSize = Math.min(usableWidth * 0.8, screenHeight * 0.45);

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <View
      style={[
        styles.container,
        {
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      <StatusBar
        barStyle="dark-content"
        backgroundColor="#f5f5f5"
        translucent={false}
      />

      <View
        style={[
          styles.videoWrapper,
          {
            width: videoSize,
            height: videoSize / VIDEO_ASPECT_RATIO,
            borderRadius: 20,
          },
        ]}
      >
        <VideoView
          player={player}
          style={styles.video}
          contentFit="contain"       // preserves 1:1 ratio, no cropping
          nativeControls={false}     // hide system playback controls
          allowsFullscreen={false}   // splash screen should never go fullscreen
          allowsPictureInPicture={false}
        />
      </View>
    </View>
  );
};

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f5f5f5",
    justifyContent: "center",
    alignItems: "center",
  },
  videoWrapper: {
    overflow: "hidden",
    backgroundColor: "#f5f5f5",
    // iOS shadow
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.10,
    shadowRadius: 16,
    // Android elevation
    elevation: 6,
  },
  video: {
    flex: 1,
  },
});

export default SplashScreen;