import dns from "node:dns";
import mongoose from "mongoose";

export const DEFAULT_DB_NAME = "KrikbuzzLiveDB";
const DEFAULT_ATLAS_DNS_SERVERS = ["8.8.8.8", "8.8.4.4"];
const LOOPBACK_DNS = new Set(["127.0.0.1", "::1"]);

const DB_STATES = {
  0: "disconnected",
  1: "connected",
  2: "connecting",
  3: "disconnecting",
};

let listenersAttached = false;

/**
 * Redacts credentials from any MongoDB URI that might appear in log messages.
 */
const redactUri = (text = "") =>
  String(text).replace(
    /(mongodb(?:\+srv)?:\/\/)([^@\s/]+)@/gi,
    "$1<redacted>@"
  );

/**
 * Configures Node.js DNS servers before establishing a MongoDB Atlas SRV connection.
 * Fixes Windows/c-ares environments where dns.getServers() defaults to 127.0.0.1
 * and causes `querySrv ECONNREFUSED`.
 */
export const configureDNS = (mongoUri = process.env.MONGO_URI || "") => {
  if (process.env.DNS_SERVERS) {
    const customServers = process.env.DNS_SERVERS.split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (customServers.length > 0) {
      dns.setServers(customServers);
      console.log(`[DB] Using configured DNS servers: ${customServers.join(", ")}`);
      return customServers;
    }
  }

  if (!isAtlasURI(mongoUri)) {
    return dns.getServers();
  }

  const currentServers = dns.getServers();
  const onlyLoopback =
    currentServers.length === 0 ||
    currentServers.every((server) => LOOPBACK_DNS.has(server));

  if (onlyLoopback) {
    dns.setServers(DEFAULT_ATLAS_DNS_SERVERS);
    console.log(
      `[DB] Default DNS (${currentServers.join(", ") || "none"}) cannot resolve Atlas SRV records; switched Node.js DNS to ${DEFAULT_ATLAS_DNS_SERVERS.join(", ")}.`
    );
    return DEFAULT_ATLAS_DNS_SERVERS;
  }

  return currentServers;
};

/**
 * Attaches Mongoose connection lifecycle listeners once (never logs credentials).
 */
const attachConnectionListeners = () => {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on("error", (err) => {
    console.error(`[DB] Mongoose connection error: ${redactUri(err.message)}`);
  });

  mongoose.connection.on("disconnected", () => {
    console.warn("[DB] MongoDB disconnected.");
  });

  mongoose.connection.on("reconnected", () => {
    console.log(
      `[DB] MongoDB reconnected: ${mongoose.connection.host} (db: ${mongoose.connection.name})`
    );
  });
};

/**
 * Returns the configured MongoDB database name.
 */
export const getDBName = () => process.env.DB_NAME || DEFAULT_DB_NAME;

/**
 * Checks whether the configured MONGO_URI looks like a MongoDB Atlas SRV URI.
 */
export const isAtlasURI = (uri = process.env.MONGO_URI || "") =>
  uri.startsWith("mongodb+srv://");

/**
 * Establishes a reusable MongoDB Atlas connection using Mongoose.
 * Always selects KrikbuzzLiveDB (or DB_NAME) as the database name.
 */
export const connectDB = async ({ strict = false } = {}) => {
  const mongoUri = process.env.MONGO_URI;
  const dbName = getDBName();

  if (!mongoUri) {
    const message = "MONGO_URI is not defined in environment variables.";
    if (strict) {
      throw new Error(message);
    }
    console.warn(`[DB] ${message} Continuing without database connection.`);
    return null;
  }

  configureDNS(mongoUri);
  attachConnectionListeners();

  if (!isAtlasURI(mongoUri)) {
    console.warn(
      "[DB] MONGO_URI does not use mongodb+srv:// (MongoDB Atlas). Multi-document transactions require a replica set such as MongoDB Atlas."
    );
  }

  try {
    const conn = await mongoose.connect(mongoUri, {
      dbName,
      serverSelectionTimeoutMS: 10000,
    });
    console.log(
      `[DB] MongoDB connected: ${conn.connection.host} (db: ${conn.connection.name})`
    );
    return conn;
  } catch (error) {
    console.error(`[DB] MongoDB connection error: ${redactUri(error.message)}`);
    if (strict) {
      throw error;
    }
    return null;
  }
};

/**
 * Gracefully closes the active MongoDB connection.
 */
export const disconnectDB = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
    console.log("[DB] MongoDB connection closed.");
  }
};

/**
 * Returns the human-readable Mongoose connection state.
 */
export const getDBStatus = () => {
  return DB_STATES[mongoose.connection.readyState] || "unknown";
};
