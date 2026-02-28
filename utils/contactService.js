import chatListService from "./chatListService";

/**
 * Contact Service - Manages adding device contacts to chat list
 * Uses Device ID exchange for real-time messaging
 */
class ContactService {
  /**
   * Add a device contact to chat list using Device ID
   * Both devices must exchange their locksy_client_id for this to work
   * @param {Object} deviceContact - Contact from device (from expo-contacts)
   * @param {string} recipientDeviceId - The recipient's locksy_client_id
   * @returns {Promise<Object>} Added chat contact
   */
  async addContactWithDeviceId(deviceContact, recipientDeviceId) {
    try {
      // Validate Device ID format
      if (!recipientDeviceId || recipientDeviceId.trim().length === 0) {
        throw new Error("Recipient Device ID is required");
      }

      // Extract useful info from device contact
      const contactName = deviceContact.name || "Unknown";
      const contactPhone = deviceContact.phoneNumbers?.[0]?.number || "";
      const contactEmail = deviceContact.emails?.[0]?.email || "";

      // Use the provided Device ID directly
      const socketUserId = recipientDeviceId.trim();
      const chatId = `chat_${socketUserId}`;

      console.log("[ContactService] Adding contact with Device ID:", {
        name: contactName,
        socketUserId,
        chatId,
      });

      const chatContact = {
        id: chatId,
        socketUserId: socketUserId, // Recipient's actual locksy_client_id
        name: contactName,
        avatar: this._getAvatarFromName(contactName),
        userId: socketUserId, // Same as socketUserId
        phoneNumber: contactPhone,
        email: contactEmail,
        online: false,
        encrypted: true,
      };

      // Add to chat list
      const result = await chatListService.addChatContact(chatContact);
      console.log("[ContactService] ✅ Contact added successfully:", result);
      return result;
    } catch (error) {
      console.error("[ContactService] Error adding contact:", error);
      throw error;
    }
  }

  /**
   * Generate avatar emoji from name
   * @param {string} name - User name
   * @returns {string} Emoji
   */
  _getAvatarFromName(name) {
    const emojis = ["👤", "🧑", "👨", "👩", "🕵️", "🧔", "👨‍🦱", "👨‍🦲", "👩‍🦰"];
    const index = (name.charCodeAt(0) || 0) % emojis.length;
    return emojis[index];
  }
}

export default new ContactService();
