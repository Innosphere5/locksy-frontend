# WHATSAPP-STYLE GROUP CHAT - Setup & How It Works

This implementation creates a WhatsApp-like group chat system where:

1. Groups are created by admins with phone numbers
2. Members automatically see groups when they open the app
3. Groups sync via phone numbers (not user IDs)
4. Real-time chat via Socket.IO

## How It Works

### User Identification

- Users are identified by **phone number**, not just user ID
- When user logs in, phone number is stored in AsyncStorage
- GroupListScreenV2 shows only groups where user's phone is a member

### Group Creation Flow

```
Admin → Taps "Create Group"
     ↓
Admin → Picks name + selects contacts from phone
     ↓
Admin → System extracts phone numbers from contacts
     ↓
Admin → Taps "Create Group"
     ↓
System → Saves group to AsyncStorage
     ↓
Socket Server → Notifies all members' phone rooms
     ↓
Members → See group appear in their list when they open app
✅ Done
```

### Member Authorization

- Groups stored in AsyncStorage with phone-based members array
- Only users whose phone matches members array see the group
- Automatic sync when app opens - no manual join needed

### Real-Time Chat

- When message is sent, it:
  1. Saves to local AsyncStorage immediately
  2. Emits via Socket.IO to server
  3. Server broadcasts to all connected clients
  4. Receivers see message appear instantly

## 🚀 Quick Setup (5 Minutes)

### Step 1: Start Backend Server

**In Terminal 1:**

```bash
cd secure-chat

# Install dependencies (if not already done)
npm install express http socket.io cors

# Start the server
node utils/socketServerV2.js
```

**Expected Output:**

```
============================================================
🚀 WhatsApp-Style Group Chat Server
============================================================
📍 Running on: http://0.0.0.0:3000
📍 Local: http://localhost:3000
📊 Health check: http://localhost:3000/health
📊 Status: http://localhost:3000/status
============================================================
⏳ Waiting for client connections...
```

### Step 2: Update Server URL

**Find your machine's IP:**

**Windows in PowerShell:**

```powershell
ipconfig
# Look for IPv4 Address under your network connection
# Example: 192.168.1.100
```

**Mac/Linux:**

```bash
ifconfig
# Look for inet address
# Example: 192.168.1.100
```

**Update in ChatScreenV2.jsx (line ~25):**

```javascript
const SOCKET_SERVER_URL = "http://192.168.1.100:3000";
// Replace with YOUR actual IP address
```

### Step 3: Start Frontend

**In Terminal 2:**

```bash
cd secure-chat
npm start
```

Press `a` for Android or `i` for iOS

### Step 4: Test the System

**Test on 2 Devices (or 2 simulators):**

**Device 1 (Admin):**

1. Log in with a phone number (e.g., +919876543210)
2. Tap "Create Group"
3. Enter group name: "Test Group"
4. Tap "Add from Contacts"
5. Select contacts (including Device 2's phone number)
6. Tap "Create Group"

**Device 2 (Member):**

1. Log in with the contact's phone number (e.g., +919876543201)
2. Open "Groups" tab
3. **Group appears automatically!** ✅
4. Tap to open and start chatting

## 📋 System Features

### Phone-Number-Based Groups

```javascript
// Group structure:
{
  id: "uuid",
  name: "Test Group",
  members: [
    { phoneNumber: "+919876543210", name: "Admin", isAdmin: true },
    { phoneNumber: "+919876543201", name: "Member1" },
    { phoneNumber: "+919876543202", name: "Member2" }
  ],
  adminPhone: "+919876543210",
  createdAt: 1234567890,
  // ... other fields
}
```

### Automatic Group Discovery

- When app loads, ChatContext checks user's phone
- Filters all groups to find ones with user's phone in members
- Shows ONLY groups the user is part of
- Works offline - groups persist in AsyncStorage

### Real-Time Sync

- Groups created by admin broadcast to all members' phone rooms
- Socket.IO rooms: `phone_{phoneNumber}`
- Each user joins their own room on connection
- Server notifies them of new groups they're added to

## 🔌 Socket Events

### Group Creation

```javascript
client.emit("group:create", {
  id: "group_123",
  name: "Test Group",
  members: [
    { phoneNumber: "+919876543210", name: "Admin" },
    { phoneNumber: "+919876543201", name: "Member1" },
  ],
  adminPhone: "+919876543210",
  adminName: "Admin",
});

// Server broadcasts to phone_+919876543210 and phone_+919876543201
server.emit("group:created", { ...group_data });
```

### User Registration

```javascript
client.emit("user:register", {
  userId: "user_123",
  userName: "John Doe",
  phoneNumber: "+919876543210",
});

// Server stores and joins user to: phone_+919876543210
```

### Group Messages

```javascript
client.emit("group:message", {
  groupId: "group_123",
  text: "Hello everyone!",
  senderId: "user_123",
  senderName: "John Doe",
  phoneNumber: "+919876543210",
});
```

## 📁 Key Files

**Frontend:**

- `screens/NewGroupScreenV2.jsx` - WhatsApp-style group creation
- `screens/GroupListScreenV2.jsx` - Phone-based group filtering
- `screens/ChatScreenV2.jsx` - Real-time chat
- `context/ChatContext.js` - Phone-based group filtering
- `hooks/useSocket.js` - Socket.IO integration

**Backend:**

- `utils/socketServerV2.js` - Phone-number-based server

## 🧪 Testing Checklist

- [ ] Server starts without errors
- [ ] Client connects to server
- [ ] Admin can create group
- [ ] Group appears on member's device
- [ ] No manual "join" needed
- [ ] Can send/receive messages
- [ ] Messages persist after close
- [ ] Works offline
- [ ] Typing indicator shows/hides

## 💡 How Members See Groups

### Database Flow

```
Admin Creates Group
   ↓
Group saved to AsyncStorage with:
   members: [
     { phoneNumber: "member1_phone", ... },
     { phoneNumber: "member2_phone", ... }
   ]
   ↓
Socket broadcasts:
   group:created → phone_member1_phone room
   group:created → phone_member2_phone room
   ↓
Member Opens App
   ↓
ChatContext:
   1. Loads user's phone from AsyncStorage
   2. Loads ALL groups from AsyncStorage
   3. Filters: keep only groups where user.phone in group.members
   4. Shows filtered groups in UI
   ↓
Member Sees Group in List ✅ AUTOMATIC!
```

## 🔧 Troubleshooting

### "Group doesn't appear on member's device"

- ✅ Check member's phone number is exactly in group.members
- ✅ Check user's logged-in phone number matches one in group
- ✅ Check socket connection is active
- ✅ Restart app to sync

### "Can't pick contacts"

- ✅ Grant contacts permission when prompted
- ✅ Contacts must have phone numbers saved
- ✅ Use actual phone numbers (not placeholders)

### "Messages not syncing"

- ✅ Check socket server is running
- ✅ Verify IP address in SOCKET_SERVER_URL
- ✅ Check firewall allows port 3000
- ✅ Look at server console for errors

### "App crashes on startup"

- ✅ Check ChatProvider wraps Navigation in App.js
- ✅ Check NewGroupScreenV2 is imported correctly
- ✅ Check no syntax errors in modified files
- ✅ Clear app cache and restart

## 📊 Server Health Check

**Check if server is running:**

```bash
curl http://localhost:3000/health
```

**Response:**

```json
{
  "status": "ok",
  "timestamp": "2026-02-28T10:30:00.000Z",
  "connectedUsers": 2,
  "groups": 3
}
```

**View live status:**

```bash
curl http://localhost:3000/status
```

## 🎯 What's Different from Regular Chat

| Feature          | Regular     | WhatsApp-Style    |
| ---------------- | ----------- | ----------------- |
| User ID          | String ID   | Phone Number      |
| Group Storage    | Flat array  | Filtered by phone |
| Member Addition  | Manual join | Automatic         |
| Group Visibility | All see all | Only members see  |
| Discovery        | Manual      | Automatic on open |
| Notifications    | Manual      | Automatic         |

## 🚀 Production Notes

For production deployment:

1. **Use HTTPS/WSS**
   - Update URL to wss://your-domain.com
   - Get SSL certificate

2. **Add Authentication**
   - Verify phone numbers via SMS/OTP
   - Validate tokens on socket connection

3. **Database**
   - Store groups in MongoDB/Firebase
   - Persist messages in database
   - Backup user data

4. **Rate Limiting**
   - Limit message creation
   - Prevent spam
   - Validate inputs

5. **Security**
   - Sanitize all inputs
   - Encrypt messages
   - Validate phone numbers

## 📞 For Help

Check provided documentation:

- `GROUP_CHAT_README.md` - Detailed system docs
- `QUICK_START.md` - Basic setup (this file)
- Code comments in implementation

---

**Enjoy your WhatsApp-style group chat! 🎉**
