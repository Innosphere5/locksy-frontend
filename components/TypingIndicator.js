import React, { useEffect, useRef } from "react";
import { View, Text, StyleSheet, Animated } from "react-native";

/**
 * TypingIndicator - Animated typing indicator
 *
 * Shows animated dots when users are typing
 */

const TypingIndicator = ({ users = [] }) => {
  const dot1Anim = useRef(new Animated.Value(0)).current;
  const dot2Anim = useRef(new Animated.Value(0)).current;
  const dot3Anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (users.length === 0) {
      return;
    }

    // Animation sequence for typing dots
    Animated.loop(
      Animated.sequence([
        Animated.timing(dot1Anim, {
          toValue: -8,
          duration: 300,
          useNativeDriver: true,
        }),
        Animated.parallel([
          Animated.timing(dot1Anim, {
            toValue: 0,
            duration: 300,
            useNativeDriver: true,
          }),
          Animated.timing(dot2Anim, {
            toValue: -8,
            duration: 300,
            useNativeDriver: true,
          }),
        ]),
        Animated.parallel([
          Animated.timing(dot2Anim, {
            toValue: 0,
            duration: 300,
            useNativeDriver: true,
          }),
          Animated.timing(dot3Anim, {
            toValue: -8,
            duration: 300,
            useNativeDriver: true,
          }),
        ]),
        Animated.timing(dot3Anim, {
          toValue: 0,
          duration: 300,
          useNativeDriver: true,
        }),
      ]),
    ).start();
  }, [users.length, dot1Anim, dot2Anim, dot3Anim]);

  if (users.length === 0) {
    return null;
  }

  const userName = users[0];
  const otherCount = users.length - 1;

  return (
    <View style={styles.container}>
      <View style={styles.bubble}>
        <Text style={styles.text}>
          {userName}
          {otherCount > 0 && ` +${otherCount}`}{" "}
          {users.length === 1 ? "is" : "are"} typing
        </Text>

        <View style={styles.dotsContainer}>
          <Animated.View
            style={[
              styles.dot,
              {
                transform: [{ translateY: dot1Anim }],
              },
            ]}
          />
          <Animated.View
            style={[
              styles.dot,
              {
                transform: [{ translateY: dot2Anim }],
              },
            ]}
          />
          <Animated.View
            style={[
              styles.dot,
              {
                transform: [{ translateY: dot3Anim }],
              },
            ]}
          />
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    paddingHorizontal: 12,
    marginVertical: 8,
  },
  bubble: {
    backgroundColor: "#E8EEF1",
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    maxWidth: "85%",
  },
  text: {
    fontSize: 13,
    color: "#2C3E50",
    fontWeight: "500",
    marginRight: 8,
  },
  dotsContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#95A5A6",
  },
});

export default TypingIndicator;
