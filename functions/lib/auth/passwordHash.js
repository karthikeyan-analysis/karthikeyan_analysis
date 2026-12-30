"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.hashPassword = hashPassword;
exports.isHashedPassword = isHashedPassword;
exports.verifyPassword = verifyPassword;
const crypto = __importStar(require("crypto"));
const SCRYPT_PREFIX = "scrypt";
const KEY_LEN = 64;
const SALT_BYTES = 16;
/** Hash a plaintext password with Node scrypt + random salt. */
function hashPassword(password) {
    const clean = password.trim();
    const salt = crypto.randomBytes(SALT_BYTES).toString("hex");
    const derived = crypto.scryptSync(clean, salt, KEY_LEN).toString("hex");
    return `${SCRYPT_PREFIX}$${salt}$${derived}`;
}
function isHashedPassword(value) {
    return typeof value === "string" && value.startsWith(`${SCRYPT_PREFIX}$`);
}
/** Constant-time password verification supporting scrypt hashes and legacy plaintext fallback. */
function verifyPassword(password, storedHash, legacyPlaintext) {
    const candidate = password.trim();
    if (!candidate)
        return false;
    if (storedHash && isHashedPassword(storedHash)) {
        const parts = storedHash.split("$");
        if (parts.length !== 3)
            return false;
        const [, salt, expectedHex] = parts;
        if (!salt || !expectedHex)
            return false;
        try {
            const expected = Buffer.from(expectedHex, "hex");
            const actual = crypto.scryptSync(candidate, salt, expected.length);
            if (actual.length !== expected.length)
                return false;
            return crypto.timingSafeEqual(actual, expected);
        }
        catch {
            return false;
        }
    }
    // Fallback for unmigrated legacy records until migration script is run.
    if (legacyPlaintext) {
        const a = Buffer.from(candidate, "utf8");
        const b = Buffer.from(legacyPlaintext.trim(), "utf8");
        if (a.length !== b.length)
            return false;
        return crypto.timingSafeEqual(a, b);
    }
    return false;
}
