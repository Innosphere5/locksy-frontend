import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  FlatList,
  StatusBar,
  ActivityIndicator,
  Alert,
  Platform,
} from "react-native";
import * as Contacts from "expo-contacts";
import { useNavigation } from "@react-navigation/native";
import Ionicons from "@expo/vector-icons/Ionicons";
import chatListService from "../utils/chatListService";

const ContactPickerScreen = ({ route }) => {
  const navigation = useNavigation();
  const [contacts, setContacts] = useState([]);
  const [filteredContacts, setFilteredContacts] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [hasPermission, setHasPermission] = useState(false);

  // Normalize phone numbers to international format
  const normalizePhoneNumber = (phone) => {
    if (!phone) return "";
    const digits = phone.replace(/\D/g, "");
    if (digits.length >= 11) return `+${digits}`;
    if (digits.length === 10) return `+91${digits}`;
    return `+${digits}`;
  };

  // Request contacts permission on mount
  useEffect(() => {
    requestContactsPermission();
  }, []);

  // Filter contacts when search query changes
  useEffect(() => {
    if (!searchQuery.trim()) {
      setFilteredContacts(contacts);
      return;
    }

    const query = searchQuery.toLowerCase();
    const filtered = contacts.filter((contact) => {
      const nameMatch = contact.name?.toLowerCase().includes(query);
      const phoneMatch = contact.phoneNumbers?.some((phone) =>
        phone.number?.replace(/\s+/g, "").includes(query.replace(/\s+/g, "")),
      );
      return nameMatch || phoneMatch;
    });

    setFilteredContacts(filtered);
  }, [searchQuery, contacts]);

  // Request contacts permission
  const requestContactsPermission = async () => {
    try {
      const { status } = await Contacts.requestPermissionsAsync();
      setHasPermission(status === "granted");

      if (status === "granted") {
        loadContacts();
      } else {
        setLoading(false);
      }
    } catch (error) {
      console.error("Permission request error:", error);
      setLoading(false);
    }
  };

  // Load all contacts from device
  const loadContacts = async () => {
    try {
      setLoading(true);
      const { data } = await Contacts.getContactsAsync({
        fields: [Contacts.Fields.Name, Contacts.Fields.PhoneNumbers],
        sort: Contacts.SortTypes.FirstName,
      });

      if (data.length > 0) {
        // Filter contacts with phone numbers only
        const validContacts = data.filter(
          (contact) =>
            contact.name &&
            contact.phoneNumbers &&
            contact.phoneNumbers.length > 0,
        );

        setContacts(validContacts);
        setFilteredContacts(validContacts);
      }
    } catch (error) {
      console.error("Error loading contacts:", error);
      Alert.alert("Error", "Failed to load contacts. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  // Handle contact selection - add to chat list and navigate to chat
  const handleSelectContact = async (contact) => {
    const onSelectContacts = route?.params?.onSelectContacts;
    const phoneNumber = contact.phoneNumbers?.[0]?.number || "";
    const normalizedPhone = normalizePhoneNumber(phoneNumber);

    if (!normalizedPhone) {
      Alert.alert("Error", "Contact has no valid phone number");
      return;
    }

    if (onSelectContacts) {
      // Mode: Selection for external callback (e.g. GroupInfo)
      onSelectContacts([{
        name: contact.name,
        phoneNumber: normalizedPhone
      }]);
      navigation.goBack();
      return;
    }

    try {
      // Add contact to chat list if not already there
      const chatContact = {
        id: contact.id,
        name: contact.name,
        phoneNumber: normalizedPhone,
        avatar: getContactInitials(contact.name),
      };

      await chatListService.addChatContact(chatContact);

      // Navigate to ChatDetailScreen with phone number
      navigation.navigate("ChatDetail", {
        chat: {
          id: contact.id,
          name: contact.name,
          phoneNumber: normalizedPhone,
          isNewChat: true,
        },
      });
    } catch (error) {
      console.error("Error adding contact to chat list:", error);
      Alert.alert("Error", "Failed to add contact to chat list");
    }
  };

  // Get initials from contact name
  const getContactInitials = (name) => {
    if (!name) return "?";
    const parts = name.split(" ").filter(Boolean);
    if (parts.length === 1) return parts[0][0].toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  // Render individual contact item
  const renderContactItem = ({ item }) => {
    const phoneNumber = item.phoneNumbers?.[0]?.number || "";
    const normalizedPhone = normalizePhoneNumber(phoneNumber);

    return (
      <TouchableOpacity
        style={styles.contactItem}
        activeOpacity={0.7}
        onPress={() => handleSelectContact(item)}
      >
        <View style={styles.contactLeft}>
          <View style={styles.avatarContainer}>
            <View style={styles.initialsContainer}>
              <Text style={styles.initials}>
                {getContactInitials(item.name)}
              </Text>
            </View>
          </View>

          <View style={styles.contactInfo}>
            <Text style={styles.contactName} numberOfLines={1}>
              {item.name}
            </Text>
            <Text style={styles.contactPhone} numberOfLines={1}>
              {normalizedPhone}
            </Text>
          </View>
        </View>

        <Ionicons name="chevron-forward" size={20} color="#d1d5db" />
      </TouchableOpacity>
    );
  };

  // Render list header
  const renderHeader = () => (
    <View style={styles.listHeader}>
      <Text style={styles.sectionTitle}>Contacts</Text>
      <Text style={styles.sectionSubtitle}>
        {filteredContacts.length} contact
        {filteredContacts.length !== 1 ? "s" : ""}
      </Text>
    </View>
  );

  // Render empty state
  const renderEmpty = () => (
    <View style={styles.emptyContainer}>
      <Ionicons name="people-outline" size={56} color="#d1d5db" />
      <Text style={styles.emptyTitle}>
        {searchQuery ? "No Contacts Found" : "No Contacts"}
      </Text>
      <Text style={styles.emptySubtitle}>
        {searchQuery
          ? "Try a different search term"
          : "Add contacts to your device to start chatting"}
      </Text>
    </View>
  );

  // Show permission screen if no permission
  if (!hasPermission && !loading) {
    return (
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.headerButton}
            onPress={() => navigation.goBack()}
          >
            <Ionicons name="chevron-back" size={28} color="#1f2937" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Select Contact</Text>
          <View style={styles.headerButton} />
        </View>

        <View style={styles.permissionContainer}>
          <View style={styles.permissionIcon}>
            <Ionicons name="lock-closed" size={48} color="#2563eb" />
          </View>
          <Text style={styles.permissionTitle}>Permission Needed</Text>
          <Text style={styles.permissionText}>
            We need access to your contacts to start chatting.
          </Text>
          <TouchableOpacity
            style={styles.permissionButton}
            onPress={requestContactsPermission}
          >
            <Text style={styles.permissionButtonText}>Grant Permission</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.headerButton}
          onPress={() => navigation.goBack()}
        >
          <Ionicons name="chevron-back" size={28} color="#1f2937" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Select Contact</Text>
        <TouchableOpacity
          style={styles.headerButton}
          onPress={() => {
            setLoading(true);
            loadContacts();
          }}
        >
          <Ionicons name="refresh-outline" size={24} color="#1f2937" />
        </TouchableOpacity>
      </View>

      {/* Search Bar */}
      <View style={styles.searchContainer}>
        <Ionicons name="search-outline" size={20} color="#9ca3af" />
        <TextInput
          style={styles.searchInput}
          placeholder="Search contacts..."
          placeholderTextColor="#9ca3af"
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity onPress={() => setSearchQuery("")}>
            <Ionicons name="close-circle" size={20} color="#9ca3af" />
          </TouchableOpacity>
        )}
      </View>

      {/* Contacts List */}
      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#2563eb" />
          <Text style={styles.loadingText}>Loading contacts...</Text>
        </View>
      ) : (
        <FlatList
          data={filteredContacts}
          renderItem={renderContactItem}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={renderHeader}
          ListEmptyComponent={renderEmpty}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
        />
      )}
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
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: Platform.OS === "ios" ? 60 : 40,
    paddingHorizontal: 16,
    paddingBottom: 16,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
  },
  headerButton: {
    width: 40,
    height: 40,
    justifyContent: "center",
    alignItems: "center",
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#111827",
    flex: 1,
    textAlign: "center",
  },
  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#f3f4f6",
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: "#111827",
    fontWeight: "500",
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: 16,
  },
  loadingText: {
    fontSize: 15,
    color: "#6b7280",
    fontWeight: "500",
  },
  listHeader: {
    paddingVertical: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#111827",
    marginBottom: 4,
  },
  sectionSubtitle: {
    fontSize: 13,
    color: "#6b7280",
    fontWeight: "500",
  },
  listContent: {
    paddingHorizontal: 16,
  },
  contactItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
    backgroundColor: "#ffffff",
  },
  contactLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
  },
  avatarContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    marginRight: 12,
    overflow: "hidden",
  },
  initialsContainer: {
    width: "100%",
    height: "100%",
    backgroundColor: "#e0e7ff",
    justifyContent: "center",
    alignItems: "center",
  },
  initials: {
    fontSize: 16,
    fontWeight: "700",
    color: "#4f46e5",
  },
  contactInfo: {
    flex: 1,
  },
  contactName: {
    fontSize: 15,
    fontWeight: "600",
    color: "#111827",
    marginBottom: 3,
  },
  contactPhone: {
    fontSize: 12,
    color: "#6b7280",
    fontWeight: "500",
  },
  separator: {
    height: 1,
    backgroundColor: "#f3f4f6",
    marginLeft: 60,
  },
  emptyContainer: {
    paddingVertical: 80,
    alignItems: "center",
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#374151",
    marginTop: 16,
    marginBottom: 8,
  },
  emptySubtitle: {
    fontSize: 14,
    color: "#9ca3af",
    fontWeight: "500",
    textAlign: "center",
    paddingHorizontal: 40,
  },
  permissionContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 40,
  },
  permissionIcon: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: "#eff6ff",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 24,
  },
  permissionTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: "#111827",
    marginBottom: 12,
    textAlign: "center",
  },
  permissionText: {
    fontSize: 15,
    color: "#6b7280",
    fontWeight: "500",
    textAlign: "center",
    lineHeight: 22,
    marginBottom: 32,
  },
  permissionButton: {
    backgroundColor: "#2563eb",
    paddingHorizontal: 32,
    paddingVertical: 14,
    borderRadius: 12,
  },
  permissionButtonText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#ffffff",
  },
});

export default ContactPickerScreen;
