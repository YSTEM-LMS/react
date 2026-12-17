/**
 * Guest User Schema
 * 
 * Stores lesson progress for non-authenticated users (guests).
 * Uses IP address as identifier to track progress across sessions.
 * 
 * Features:
 * - Tracks lesson completion by IP address
 * - Automatically expires after 24 hours (TTL index)
 * - Initializes with default lesson progress for all chess pieces
 * - Allows guests to try the platform without creating an account
 */

const mongoose = require("mongoose");

const guestSchema = new mongoose.Schema({
    ip: {
        type: String,
        required: true,
    },
    lessonsCompleted: {
        type: [
        {
            piece: String,
            lessonNumber: Number,
        },
        ],
        default: () => require("./defaultLessons"),
    },
        updatedAt: {
        type: Date,
        default: Date.now,
    },
        expiresAt: {
        type: Date,
        required: true,
    },
});

// TTL index to automatically delete documents 24 hours after `expiresAt`
guestSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("Guest", guestSchema);
