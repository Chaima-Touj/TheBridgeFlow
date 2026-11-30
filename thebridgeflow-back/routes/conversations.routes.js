import express from "express";
import {
  getConversations,
  getConversationMessages,
  getStudents,
  uploadFileMessage,
} from "../controllers/conversations.controller.js";
import { protect }            from "../middleware/auth.middleware.js";
import { uploadMessageFile }  from "../middleware/upload.middleware.js";

const router = express.Router();

router.get("/",                          protect, getConversations);
router.get("/students",                  protect, getStudents);
router.get("/:conversationId/messages", protect, getConversationMessages);

router.post(
  "/upload",
  protect,
  (req, res, next) => {
    uploadMessageFile(req, res, (err) => {
      // Erreur transmise telle quelle : le middleware d'erreurs formate les
      // erreurs Multer (413 en français avec la taille maximale réelle).
      if (err) return next(err.name === "MulterError" || err.statusCode ? err : Object.assign(err, { statusCode: 400 }));
      next();
    });
  },
  uploadFileMessage
);

export default router;
