const { z } = require("zod");

const idSchema = z.string().uuid();
const emailSchema = z
  .string()
  .trim()
  .email()
  .max(254)
  .transform((value) => value.toLowerCase());
const passwordSchema = z
  .string()
  .min(12)
  .max(72)
  .refine((value) => Buffer.byteLength(value, "utf8") <= 72, "Password must be 72 UTF-8 bytes or fewer.");
const keywordSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .refine((value) => !/[\u0000-\u001f\u007f]/.test(value), "Control characters are not allowed.");

module.exports = {
  idSchema,
  emailSchema,
  passwordSchema,
  keywordSchema,
};
