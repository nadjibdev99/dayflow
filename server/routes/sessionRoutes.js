import express from "express";
import {
  createSession,
  getStats,
  relabelSessions,
  updateSessionGroupLabel,
  updateSessionLabel,
} from "../controllers/sessionController.js";
import auth from "../middleware/auth.js";

const router = express.Router();

router.use(auth);

router.post("/", createSession);
router.get("/stats", getStats);
router.put("/relabel", relabelSessions);
router.put("/group-label", updateSessionGroupLabel);
router.put("/:id/label", updateSessionLabel);

export default router;