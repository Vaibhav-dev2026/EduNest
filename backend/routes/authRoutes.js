import { Router } from "express";
import { login, signup, forgotPassword, resetPassword } from "../controllers/authController.js";
import { asyncHandler } from "../middleware/errorHandler.js";

const router = Router();

router.post("/login", asyncHandler(login));
router.post("/signup", asyncHandler(signup));
router.post("/forgot-password", asyncHandler(forgotPassword));
router.post("/reset-password", asyncHandler(resetPassword));

export default router;
