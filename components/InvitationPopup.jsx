import React from "react";
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  Image,
  Dimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import connectionManager from "../utils/connectionManager";

const { width } = Dimensions.get("window");

/**
 * InvitationPopup - Stunning UI for group invitations
 * 
 * Shows:
 * - Group Name
 * - Group Logo (Avatar)
 * - Number of members
 * - Accept/Decline buttons
 */
const InvitationPopup = ({ visible, group, onAccept, onDecline }) => {
  if (!group) return null;

  const serverUrl = connectionManager.getServerUrl();
  const avatarUrl = group.avatar 
    ? (group.avatar.startsWith('http') ? group.avatar : `${serverUrl}${group.avatar}`) 
    : null;

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="fade"
      statusBarTranslucent
    >
      <View style={styles.overlay}>
        <View style={styles.container}>
          {/* Header with Icon */}
          <View style={styles.header}>
            <View style={styles.iconBadge}>
              <Ionicons name="people" size={30} color="#2563EB" />
            </View>
            <Text style={styles.headerTitle}>New Group Invitation</Text>
          </View>

          {/* Group Details */}
          <View style={styles.content}>
            <View style={styles.avatarContainer}>
              {avatarUrl ? (
                <Image source={{ uri: avatarUrl }} style={styles.avatar} />
              ) : (
                <View style={[styles.avatarPlaceholder, { backgroundColor: group.color || '#2563EB' }]}>
                  <Text style={styles.avatarText}>
                    {group.name ? group.name.charAt(0).toUpperCase() : 'G'}
                  </Text>
                </View>
              )}
            </View>
            
            <Text style={styles.groupName}>{group.name}</Text>
            <Text style={styles.memberCount}>
              {group.members ? group.members.length : 0} members
            </Text>
            
            <View style={styles.infoBox}>
              <Text style={styles.infoText}>
                You've been added to this group by {group.createdBy}. Accept to start chatting!
              </Text>
            </View>
          </View>

          {/* Actions */}
          <View style={styles.footer}>
            <TouchableOpacity 
              style={styles.declineButton} 
              onPress={onDecline}
              activeOpacity={0.7}
            >
              <Text style={styles.declineText}>Decline</Text>
            </TouchableOpacity>
            
            <TouchableOpacity 
              style={styles.acceptButton} 
              onPress={onAccept}
              activeOpacity={0.8}
            >
              <Text style={styles.acceptText}>Join Group</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.6)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  container: {
    width: "100%",
    maxWidth: 340,
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    padding: 24,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.1,
    shadowRadius: 20,
    elevation: 10,
  },
  header: {
    alignItems: "center",
    marginBottom: 20,
  },
  iconBadge: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "#EFF6FF",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 12,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#1F2937",
    letterSpacing: -0.5,
  },
  content: {
    alignItems: "center",
    width: "100%",
    marginBottom: 24,
  },
  avatarContainer: {
    width: 100,
    height: 100,
    borderRadius: 50,
    marginBottom: 16,
    overflow: "hidden",
    borderWidth: 4,
    borderColor: "#F3F4F6",
  },
  avatar: {
    width: "100%",
    height: "100%",
  },
  avatarPlaceholder: {
    width: "100%",
    height: "100%",
    justifyContent: "center",
    alignItems: "center",
  },
  avatarText: {
    fontSize: 40,
    fontWeight: "bold",
    color: "#FFFFFF",
  },
  groupName: {
    fontSize: 22,
    fontWeight: "700",
    color: "#111827",
    textAlign: "center",
    marginBottom: 4,
  },
  memberCount: {
    fontSize: 14,
    color: "#6B7280",
    marginBottom: 16,
  },
  infoBox: {
    backgroundColor: "#F9FAFB",
    borderRadius: 12,
    padding: 12,
    width: "100%",
  },
  infoText: {
    fontSize: 13,
    color: "#4B5563",
    textAlign: "center",
    lineHeight: 18,
  },
  footer: {
    flexDirection: "row",
    width: "100%",
    gap: 12,
  },
  declineButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: "#F3F4F6",
    justifyContent: "center",
    alignItems: "center",
  },
  declineText: {
    fontSize: 15,
    fontWeight: "600",
    color: "#4B5563",
  },
  acceptButton: {
    flex: 2,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: "#2563EB",
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#2563EB",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  acceptText: {
    fontSize: 15,
    fontWeight: "700",
    color: "#FFFFFF",
  },
});

export default InvitationPopup;
