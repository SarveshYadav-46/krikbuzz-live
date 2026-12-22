/**
 * Secure Admin Account Provisioning Script (Part 8).
 *
 * Reads ADMIN_EMAIL, ADMIN_PASSWORD, and optional ADMIN_NAME strictly from
 * environment variables (never hardcoded, never logged).
 *
 * Usage:
 *   $env:ADMIN_EMAIL="admin@example.com"
 *   $env:ADMIN_PASSWORD="YourStrongPassword123!"
 *   npm run provision-admin
 */
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)) });

import bcrypt from "bcryptjs";
import { connectDB, disconnectDB } from "../config/db.js";
import { getBcryptRounds } from "../config/authConfig.js";
import User, { normalizeEmail } from "../models/User.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MIN_ADMIN_PASSWORD_LENGTH = 10;

async function provisionAdmin() {
  const email = normalizeEmail(process.env.ADMIN_EMAIL);
  const password = process.env.ADMIN_PASSWORD || "";
  const name = (process.env.ADMIN_NAME || "Krikbuzz Admin").trim();

  if (!email || !EMAIL_PATTERN.test(email)) {
    throw new Error("ADMIN_EMAIL must be set to a valid email address.");
  }
  if (password.length < MIN_ADMIN_PASSWORD_LENGTH) {
    throw new Error(
      `ADMIN_PASSWORD must be set and at least ${MIN_ADMIN_PASSWORD_LENGTH} characters long.`
    );
  }
  if (name.length < 2 || name.length > 80) {
    throw new Error("ADMIN_NAME must be between 2 and 80 characters.");
  }

  await connectDB({ strict: true });

  try {
    const passwordHash = await bcrypt.hash(password, getBcryptRounds());
    const existing = await User.findOne({ email });

    if (existing) {
      existing.name = name;
      existing.passwordHash = passwordHash;
      existing.role = "admin";
      await existing.save();
      console.log(`[ADMIN] Updated existing account to admin role: ${email}`);
    } else {
      await User.create({
        name,
        email,
        passwordHash,
        role: "admin",
        isTestAccount: false,
      });
      console.log(`[ADMIN] Provisioned new admin account: ${email}`);
    }
  } finally {
    await disconnectDB();
  }
}

provisionAdmin().catch((error) => {
  console.error(`[ADMIN] Provisioning failed: ${error.message}`);
  process.exit(1);
});
