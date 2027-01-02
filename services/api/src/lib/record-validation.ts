import { z } from "zod";
import { contactPhoneSchema } from "./validation";

export const memberSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(12).max(128),
  phone: contactPhoneSchema,
  feeId: z.string().cuid().nullable().optional(),
});

export const trainerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(12).max(128),
  phone: contactPhoneSchema,
});

export const memberUpdateSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()).optional(),
    password: z.string().min(12).max(128).optional(),
    phone: contactPhoneSchema.optional(),
    feeId: z.string().cuid().nullable().optional(),
    status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
  })
  .refine((value) => Object.keys(value).length > 0);

export const trainerUpdateSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()).optional(),
    password: z.string().min(12).max(128).optional(),
    phone: contactPhoneSchema.optional(),
    status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
  })
  .refine((value) => Object.keys(value).length > 0);
