const express = require("express");
const mongoose = require("mongoose");

const router = express.Router();

// Liveness: confirms that the HTTP server is responding.
router.get("/health", (req, res) => {
  res.set("Cache-Control", "no-store");
  return res.status(200).json({ status: "ok" });
});

// Readiness: confirms that Mongoose reports an active connection.
router.get("/ready", (req, res) => {
  res.set("Cache-Control", "no-store");

  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ status: "unavailable" });
  }

  return res.status(200).json({ status: "ok" });
});

module.exports = router;
