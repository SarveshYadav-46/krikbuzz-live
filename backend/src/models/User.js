import mongoose from "mongoose";

export const USER_ROLES = ["fan", "admin"];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(email) {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Name is required."],
      trim: true,
      minlength: [2, "Name must be at least 2 characters."],
      maxlength: [80, "Name cannot exceed 80 characters."],
    },
    email: {
      type: String,
      required: [true, "Email is required."],
      unique: true,
      trim: true,
      lowercase: true,
      maxlength: [160, "Email cannot exceed 160 characters."],
      validate: {
        validator: (value) => EMAIL_PATTERN.test(value),
        message: "Please provide a valid email address.",
      },
    },
    passwordHash: {
      type: String,
      required: [true, "Password hash is required."],
      select: false,
    },
    role: {
      type: String,
      enum: USER_ROLES,
      default: "fan",
      required: true,
    },
    isTestAccount: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.__v;
        delete ret.passwordHash;
        return ret;
      },
    },
    toObject: {
      transform: (_doc, ret) => {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.__v;
        delete ret.passwordHash;
        return ret;
      },
    },
  }
);

export function toPublicUser(userDoc) {
  if (!userDoc) return null;
  return {
    id: String(userDoc._id || userDoc.id),
    name: userDoc.name,
    email: userDoc.email,
    role: userDoc.role,
  };
}

const User = mongoose.model("User", userSchema);

export default User;
