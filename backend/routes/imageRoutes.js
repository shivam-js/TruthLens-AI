import express from "express";
import multer from "multer";
import { analyzeImageClaim } from "../controllers/imageController.js";

const router = express.Router();

const upload = multer({
  dest: "uploads/",
  limits: {
    fileSize: 8 * 1024 * 1024, // 8 MB max
  },
  fileFilter: (req, file, cb) => {
    const allowed = ["image/png", "image/jpeg", "image/jpg", "image/webp", "image/bmp"];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Unsupported image format. Upload PNG, JPG, WEBP, or BMP."));
    }
  },
});

router.post("/analyze", upload.single("image"), analyzeImageClaim);

export default router;
