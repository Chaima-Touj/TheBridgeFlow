import User from "../models/users.model.js";
import asyncHandler from "../utils/asyncHandler.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_PATTERN = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d\s])\S{8,128}$/;

function fail(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  throw error;
}

export const getPfePackStaff = asyncHandler(async (_req, res) => {
  const staff = await User.find({ role: "pfe-staff" })
    .select("name email isActive createdAt lastLoginAt")
    .sort({ createdAt: -1 })
    .lean();
  res.json(staff);
});

export const createPfePackStaff = asyncHandler(async (req, res) => {
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = req.body?.password;
  if (!name || name.length > 120 || !email || !EMAIL_PATTERN.test(email)) {
    fail("Saisissez un nom et une adresse e-mail valides.");
  }
  if (typeof password !== "string" || !PASSWORD_PATTERN.test(password)) {
    fail("Le mot de passe doit contenir 8 à 128 caractères, une majuscule, un chiffre et un caractère spécial.");
  }
  if (await User.exists({ email })) fail("Cette adresse e-mail est déjà utilisée.", 409);

  try {
    const [staff] = await User.create([{
      name,
      email,
      password,
      role: "pfe-staff",
      isVerified: true,
      isActive: true,
    }]);
    res.status(201).json({
      staff: {
        _id: staff._id,
        name: staff.name,
        email: staff.email,
        isActive: staff.isActive,
        createdAt: staff.createdAt,
      },
    });
  } catch (error) {
    if (error.code === 11000) fail("Cette adresse e-mail est déjà utilisée.", 409);
    throw error;
  }
});

export const updatePfePackStaffStatus = asyncHandler(async (req, res) => {
  if (typeof req.body?.isActive !== "boolean") fail("Le statut du compte est invalide.");
  const staff = await User.findOneAndUpdate(
    { _id: req.params.id, role: "pfe-staff" },
    { $set: { isActive: req.body.isActive } },
    { new: true, runValidators: true },
  ).select("name email isActive createdAt lastLoginAt").lean();
  if (!staff) fail("Compte Pack PFE introuvable.", 404);
  res.json({ staff });
});
