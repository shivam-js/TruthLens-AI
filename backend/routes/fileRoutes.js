import express from "express";
import multer from "multer";
import { analyzeUploadedFile } from "../controllers/fileController.js";

const router = express.Router();

const upload = multer({
  dest: "uploads/",
  limits: {
    fileSize: 12 * 1024 * 1024, // 12 MB max
  },
  fileFilter: (req, file, cb) => {
    const allowed = [
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Unsupported document format. Upload a PDF or DOCX file."));
    }
  },
});

router.post("/analyze", upload.single("file"), analyzeUploadedFile);

export default router;
