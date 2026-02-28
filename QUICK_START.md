# QUICK START - Group Chat System

Follow these steps to get the group chat system running in 5 minutes.

## 1️⃣ Prerequisites

- Node.js installed (for Socket.IO server)
- Device/emulator with Expo app
- IP address of your development machine

## 2️⃣ Start the Development Server

**Terminal 1 - Backend (Socket.IO Server)**

```bash
cd secure-chat
node utils/socketServer.js
```

Output should show:

```
🚀 Socket.IO Server running on port 3000
📍 URL: http://localhost:3000
Waiting for client connections...
```

## 3️⃣ Update Client URL

**Find your machine's IP address:**

**Windows:**

```bash
ipconfig  # Look for IPv4 Address under your network
# Example: 192.168.1.100
```

**Mac/Linux:**

```bash
ifconfig  # Look for inet address
# Example: 192.168.1.100
```

**Update in ChatScreenV2.jsx (line 25):**

```javascript
const SOCKET_SERVER_URL = "http://192.168.1.100:3000";
// Replace 192.168.1.100 with your actual IP
```

## 4️⃣ Start the Expo App

**Terminal 2 - Frontend (React Native)**

```bash
cd secure-chat
npm start
# or
expo start
```

Then:

- Press `w` for web preview (to test)
- Press `a` for Android emulator
- Press `i` for iOS simulator
- Scan QR code on physical device

## 5️⃣ Test the App

1. **Create a Group**
   - Tap "create first group" button
   - Fill in group name
   - (Members optional for testing)
   - Tap Create

2. **Send a Message**
   - Tap the group
   - Type in message input
   - Tap send button
   - Message appears immediately

3. **Test Real-time**
   - Open app on 2+ devices
   - Send message from one
   - See it appear on all in real-time

4. **Test Offline Mode**
   - After loading, disconnect from internet
   - Messages still work locally
   - Green "Connected" indicator shows status

## 🔧 Common Issues

### "Failed to connect to server"

- ❌ Check Socket.IO server is running
- ❌ Check IP address is correct
- ❌ Check firewall isn't blocking port 3000
- ✅ Use `localhost:3000` for web, actual IP for device

### "No groups appearing"

- ✅ Create first group after app loads
- ✅ Groups persist in AsyncStorage
- ✅ Check browser console for errors

### "Messages not syncing"

- ✅ Check server console shows connections
- ✅ Verify SOCKET_SERVER_URL is correct
- ✅ Check phone network can reach server

### "App crashes on startup"

- ✅ Check ChatContext is imported in App.js
- ✅ Check navigation routes are correct
- ✅ Clear AsyncStorage: DevTools in Expo

## 📋 Verification Checklist

- [ ] Socket.IO server running (check terminal)
- [ ] Server URL updated with correct IP
- [ ] App loads without errors
- [ ] Can create a group
- [ ] Can send a message
- [ ] Group appears in list
- [ ] Message appears in chat
- [ ] Status shows "Connected"
- [ ] Pull-to-refresh works
- [ ] Unread badge appears

## 🎯 Next Steps

After everything works:

1. **Test on Real Device**
   - Build APK for Android
   - Build IPA for iOS
   - Test on multiple devices

2. **Connect to Production Server**
   - Update SOCKET_SERVER_URL
   - Deploy Node.js server
   - Set up HTTPS/SSL

3. **Customize for Your App**
   - Change colors in components
   - Add your branding
   - Update navigation flows
   - Add more socket events

4. **Deploy**
   - Build production app
   - Submit to app stores
   - Monitor server performance

## 📚 File Reference

**Key Files to Understand:**

- `App.js` - Main app with navigation
- `context/ChatContext.js` - Global state management
- `hooks/useSocket.js` - Socket.IO integration
- `screens/GroupListScreenV2.jsx` - Groups list UI
- `screens/ChatScreenV2.jsx` - Chat UI
- `utils/storageEnhanced.js` - Local storage
- `utils/socketServer.js` - Backend server

**Don't Need to Touch:**

- Old GroupsScreen.jsx (using V2)
- Old GroupChatScreen.jsx (using V2)
- Old storage.js (using Enhanced version)

## 🚀 Quick Commands

```bash
# Start server
node secure-chat/utils/socketServer.js

# Start Expo
cd secure-chat && npm start

# View device logs
npm start -- -c

# Clear cache and rebuild
expo start -c

# Build APK (Android)
expo build:android

# Build IPA (iOS)
expo build:ios
```

## 💬 Debugging Tips

**Check Socket.IO Connection:**

```javascript
// Add to ChatScreenV2.jsx
console.log("[DEBUG] Socket connected:", isConnected());
console.log("[DEBUG] Messages:", getMessages(groupId));
```

**Check AsyncStorage:**

```javascript
// Run in browser console
AsyncStorage.getAllKeys().then((keys) => console.log(keys));
```

**View Server Events:**

```bash
# Socket.IO server logs all connections
# Check terminal where server is running
```

## 🔐 Important Security Notes

**For Development:**

- Socket.IO server is open (no auth)
- Messages not encrypted
- Suitable for testing only

**For Production:**

- Add user authentication
- Implement message encryption
- Use HTTPS/WSS (secure WebSocket)
- Add rate limiting
- Validate all inputs
- Add database

---

**You're ready to go! 🎉**

Have fun building! If you get stuck, check GROUP_CHAT_README.md for detailed docs.
