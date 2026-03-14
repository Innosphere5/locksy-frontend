/**
 * 🔐 CHAT SYSTEM CONFIGURATION
 *
 * Centralized configuration for easy customization
 * Edit values here instead of scattered throughout the codebase
 */

// ============================================================================
// SERVER CONFIGURATION
// ============================================================================

export const SERVER_CONFIG = {
  // Socket.IO Server
  PORT: process.env.PORT || 3000,
  NODE_ENV: process.env.NODE_ENV || "development",
  HOST: process.env.HOST || "localhost",

  // CORS Settings
  CORS_ORIGIN: process.env.CORS_ORIGIN || "*",
  CORS_CREDENTIALS: true,

  // Socket.IO Options
  SOCKET_OPTIONS: {
    reconnection: true,
    reconnectionDelay: 2000,
    reconnectionAttempts: 5,
    transports: ["websocket", "polling"],
    pingInterval: 25000,
    pingTimeout: 20000,
    maxHttpBufferSize: 150 * 1024 * 1024, // 150MB
    allowEIO3: true,
  },

  // Message Settings
  MAX_MESSAGE_SIZE: 1000, // characters
  MAX_MESSAGES_PER_CHAT: 10000,
  MESSAGE_HISTORY_LIMIT: 50,

  // Performance
  RATE_LIMIT_WINDOW: 15 * 60 * 1000, // 15 minutes
  RATE_LIMIT_MAX: 100,
  CONNECTION_TIMEOUT: 5000,
};

// ============================================================================
// CLIENT CONFIGURATION (React Native/Expo)
// ============================================================================

export const CLIENT_CONFIG = {
  // Server Connection
  SOCKET_SERVER_URL:
    process.env.REACT_APP_SOCKET_SERVER || "http://192.168.1.2:3000",
  SOCKET_RECONNECTION_ATTEMPTS: 5,
  SOCKET_RECONNECTION_DELAY: 2000,

  // Encryption
  ENCRYPTION_KEY:
    process.env.REACT_APP_ENCRYPTION_KEY || "secure-chat-app-default-key-2024",
  ENCRYPTION_ALGORITHM: "AES-256",

  // Media Limits
  MAX_IMAGE_MB: 95,
  MAX_DOC_MB: 55,
  MAX_VIDEO_MB: 150, // 100-150 MB range for video uploads
  MAX_VIDEO_DURATION_SEC: 90,
  UPLOAD_THRESHOLD_MB: 5, // Upload via HTTP if larger than this

  // Message Settings
  MAX_MESSAGE_LENGTH: 1000,
  TYPING_TIMEOUT: 9000, // milliseconds
  MESSAGE_LOAD_LIMIT: 900,
  OFFLINE_QUEUE_TIMEOUT: 30000,

  // Storage
  CACHE_ENABLED: true,
  MAX_CACHED_MESSAGES: 500,
  CLEAR_CACHE_ON_LOGOUT: true,

  // UI Settings
  AUTO_SCROLL_TO_BOTTOM: true,
  SHOW_DELIVERY_STATUS: true,
  SHOW_READ_STATUS: true,
  SHOW_TYPING_INDICATOR: true,
  SHOW_ONLINE_STATUS: true,

  // Connection Parameters
  RECONNECTION_ENABLED: true,
  OFFLINE_MODE_ENABLED: true,
  SYNC_ON_RECONNECTION: true,

  // Debug Settings
  DEBUG_MODE: process.env.NODE_ENV === "development",
  LOG_SOCKET_EVENTS: true,
  LOG_MESSAGES: false, // Be careful with sensitive data
};

// ============================================================================
// SOCKET.IO EVENT NAMES (Constants)
// ============================================================================

export const SOCKET_EVENTS = {
  // Connection Events
  CONNECT: "connect",
  DISCONNECT: "disconnect",
  CONNECT_ERROR: "connect_error",
  RECONNECT: "reconnect",
  RECONNECTING: "reconnect_attempt",

  // Chat Events (Client → Server)
  JOIN_CHAT: "join_chat",
  SEND_MESSAGE: "send_message",
  MESSAGE_DELIVERED: "message_delivered",
  MESSAGE_READ: "message_read",
  TYPING: "typing",
  LOAD_HISTORY: "load_history",
  GET_ONLINE_USERS: "get_online_users",
  JOIN_ROOM: "join_room",

  // Chat Events (Server → Client)
  MESSAGE_RECEIVED: "message_received",
  DELIVERY_CONFIRMED: "message_delivered",
  READ_CONFIRMED: "message_read",
  USER_TYPING: "user_typing",
  USER_STOPPED_TYPING: "user_stopped_typing",
  USER_JOINED: "user_joined",
  USER_ONLINE_STATUS: "user_status_changed",
  SOCKET_ERROR: "error",
};

// ============================================================================
// LOCAL STORAGE KEYS
// ============================================================================

export const STORAGE_KEYS = {
  CHAT_MESSAGES: "@secure_chat_messages_",
  CHAT_METADATA: "@secure_chat_metadata_",
  DELIVERY_CACHE: "@secure_chat_delivery_cache_",
  USER_SETTINGS: "@secure_chat_user_settings_",
  APP_STATE: "@secure_chat_app_state_",
};

// ============================================================================
// CUSTOM COLORS & THEMES
// ============================================================================

export const THEME = {
  // Primary Colors
  PRIMARY: "#2563eb", // Blue
  PRIMARY_LIGHT: "#dbeafe",
  PRIMARY_DARK: "#1e40af",

  // Status Colors
  SUCCESS: "#10b981", // Green
  WARNING: "#f59e0b", // Amber
  ERROR: "#ef4444", // Red
  INFO: "#3b82f6", // Light blue

  // Neutral Colors
  TEXT_PRIMARY: "#111827",
  TEXT_SECONDARY: "#6b7280",
  TEXT_LIGHT: "#9ca3af",
  TEXT_DISABLED: "#d1d5db",

  BACKGROUND: "#ffffff",
  BACKGROUND_ALT: "#f9fafb",
  BORDER: "#e5e7eb",

  // Message Bubble Colors
  SENT_BUBBLE: "#2563eb",
  SENT_TEXT: "#ffffff",
  RECEIVED_BUBBLE: "#ffffff",
  RECEIVED_TEXT: "#111827",
  RECEIVED_BORDER: "#e5e7eb",

  // Status Indicators
  ONLINE: "#10b981",
  OFFLINE: "#9ca3af",
  AWAY: "#f59e0b",

  // Special
  ENCRYPTION_BADGE: "#d1fae5",
  ENCRYPTION_TEXT: "#065f46",
  TIMER_BANNER: "#fef3c7",
  TIMER_TEXT: "#92400e",
};

// ============================================================================
// ENCRYPTION CONFIGURATION
// ============================================================================

export const ENCRYPTION_CONFIG = {
  // AES-256 algorithm
  ALGORITHM: "AES",
  KEY_SIZE: 256,

  // Key derivation (if implementing)
  KDF_ITERATIONS: 10000,
  KDF_ALGORITHM: "PBKDF2",

  // HMAC for integrity
  HMAC_ALGORITHM: "SHA256",

  // Encryption defaults
  DEFAULT_KEY: "secure-chat-app-default-key-2024",

  // Per-user encryption (production)
  USE_USER_SPECIFIC_KEYS: false, // TODO: Set to true in production
};

// ============================================================================
// API ENDPOINTS (if needed)
// ============================================================================

export const API_ENDPOINTS = {
  // Health checks
  HEALTH: "/health",
  STATS: "/stats",

  // Authentication (when implemented)
  LOGIN: "/api/auth/login",
  LOGOUT: "/api/auth/logout",
  REGISTER: "/api/auth/register",
  REFRESH_TOKEN: "/api/auth/refresh",

  // Chat endpoints
  CHATS: "/api/chats",
  CHAT_DETAIL: "/api/chats/:chatId",
  MESSAGES: "/api/chats/:chatId/messages",
  USERS: "/api/users",
  USER_STATUS: "/api/users/:userId/status",
};

// ============================================================================
// VALIDATION RULES
// ============================================================================

export const VALIDATION_RULES = {
  // Message validation
  MESSAGE: {
    MIN_LENGTH: 1,
    MAX_LENGTH: 1000,
    ALLOWED_TYPES: ["text", "file", "image", "audio"],
  },

  // User validation
  USER: {
    USERNAME_MIN: 3,
    USERNAME_MAX: 50,
    PASSWORD_MIN: 8,
    FULL_NAME_MAX: 100,
  },

  // Chat validation
  CHAT: {
    NAME_MIN: 1,
    NAME_MAX: 100,
    DESCRIPTION_MAX: 500,
  },

  // File validation
  FILE: {
    MAX_SIZE: 150 * 1024 * 1024, // 150MB (video 100-150 MB range)
    ALLOWED_TYPES: [
      "image/jpeg",
      "image/png",
      "image/gif",
      "application/pdf",
      "text/plain",
    ],
  },
};

// ============================================================================
// LOGGING CONFIGURATION
// ============================================================================

export const LOGGING_CONFIG = {
  // Log levels
  LEVELS: {
    ERROR: "error",
    WARN: "warn",
    INFO: "info",
    DEBUG: "debug",
    TRACE: "trace",
  },

  // Console logging
  CONSOLE_ENABLED: true,
  CONSOLE_LEVEL: process.env.NODE_ENV === "development" ? "debug" : "info",

  // File logging
  FILE_ENABLED: true,
  LOG_DIR: "./logs",
  LOG_FILE: "app.log",
  ERROR_LOG_FILE: "error.log",

  // Socket event logging
  LOG_SOCKET_EVENTS: true,
  LOG_MESSAGE_CONTENT: false, // Be careful with sensitive data!
  LOG_USER_AUTH: true,

  // Performance logging
  LOG_RESPONSE_TIME: true,
  SLOW_QUERY_THRESHOLD: 1000, // milliseconds
};

// ============================================================================
// FEATURE FLAGS (For A/B Testing & Gradual Rollouts)
// ============================================================================

export const FEATURE_FLAGS = {
  // Chat features
  VIEW_ONCE_MESSAGES: true,
  MESSAGE_REACTIONS: false,
  MESSAGE_FORWARDING: true,
  MESSAGE_EDITING: false,
  MESSAGE_DELETION: true,

  // User features
  PUBLIC_PROFILES: false,
  PROFILE_PICTURES: true,
  STATUS_MESSAGES: false,
  LAST_SEEN: true,

  // Group features
  GROUP_CHAT: true,
  VIDEO_CALLS: false,
  VOICE_CALLS: false,
  SCREEN_SHARING: false,

  // Security features
  TWO_FACTOR_AUTH: false,
  BIOMETRIC_LOGIN: false,
  SESSION_MANAGEMENT: true,
  DEVICE_LOCK: false,

  // Premium features
  UNLIMITED_STORAGE: false,
  ADVANCED_SEARCH: false,
  CHAT_BACKUP: false,
  PRIORITY_SUPPORT: false,
};

// ============================================================================
// MOCK DATA FOR DEVELOPMENT
// ============================================================================

export const MOCK_DATA = {
  // Sample chats
  SAMPLE_CHATS: [
    {
      id: "chat_1",
      name: "Cipher_X",
      avatar: "🔐",
      online: true,
      encrypted: true,
    },
    {
      id: "chat_2",
      name: "Security Team",
      avatar: "👥",
      online: true,
      encrypted: true,
    },
  ],

  // Sample messages
  SAMPLE_MESSAGES: [
    {
      id: "msg_1",
      text: "Hello, this is a test message",
      isSent: false,
      timestamp: new Date(Date.now() - 5 * 60000).toISOString(),
      delivered: true,
      read: true,
    },
    {
      id: "msg_2",
      text: "This is my response",
      isSent: true,
      timestamp: new Date(Date.now() - 4 * 60000).toISOString(),
      delivered: true,
      read: true,
    },
  ],
};

// ============================================================================
// CONSTANTS
// ============================================================================

export const CONSTANTS = {
  // Time constants
  SECOND: 1000,
  MINUTE: 60 * 1000,
  HOUR: 60 * 60 * 1000,
  DAY: 24 * 60 * 60 * 1000,

  // Message limits
  MIN_MESSAGE_LENGTH: 1,
  MAX_MESSAGE_LENGTH: 1000,

  // Connection limits
  MAX_RECONNECT_ATTEMPTS: 5,
  RECONNECT_DELAY: 2000,
  CONNECTION_TIMEOUT: 5000,

  // Typing indicator
  TYPING_INDICATOR_TIMEOUT: 2000,

  // Pagination
  DEFAULT_PAGE_SIZE: 20,
  MAX_PAGE_SIZE: 100,

  // Cache
  CACHE_TTL: 24 * 60 * 60 * 1000, // 24 hours
  MAX_CACHE_SIZE: 1000,
};

// ============================================================================
// HELPER: Get config value with fallback
// ============================================================================

export const getConfig = (path, defaultValue) => {
  const parts = path.split(".");
  let value = { SERVER_CONFIG, CLIENT_CONFIG, THEME, CONSTANTS };

  for (const part of parts) {
    value = value?.[part];
    if (value === undefined) return defaultValue;
  }

  return value;
};

// ============================================================================
// EXPORT ALL
// ============================================================================

export default {
  SERVER_CONFIG,
  CLIENT_CONFIG,
  SOCKET_EVENTS,
  STORAGE_KEYS,
  THEME,
  ENCRYPTION_CONFIG,
  API_ENDPOINTS,
  VALIDATION_RULES,
  LOGGING_CONFIG,
  FEATURE_FLAGS,
  MOCK_DATA,
  CONSTANTS,
  getConfig,
};
