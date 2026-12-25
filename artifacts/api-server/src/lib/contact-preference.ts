// How the buyer wants to be contacted. Shared with the storefront checkout.
import { photoContactErrors } from "./photo-contact.ts";

export const CONTACT_METHODS = [["phone", "По номеру телефона"], ["email", "По электронной почте"]] as const;
export const CONTACT_MESSENGERS = [["telegram", "Telegram"], ["max", "MAX"]] as const;

export type ContactPreference = {
  contactMethod: "phone" | "email";
  messenger: "telegram" | "max" | null;
  /** Empty when neither the chosen channel nor the carrier needs a number. */
  phone: string;
};

export type ContactErrors = Partial<Record<"contactMethod" | "phone" | "messenger", string>>;

/** СДЭК needs a number for the parcel even when the buyer prefers email. */
export function needsPhone(contactMethod: unknown, deliveryMethod: unknown): boolean {
  return contactMethod === "phone" || (contactMethod === "email" && deliveryMethod === "russia_cdek");
}

export function isValidPhone(value: unknown): value is string {
  return typeof value === "string"
    && value.trim().length <= 32
    && !photoContactErrors({ contactMethod: "phone", contactValue: value, messenger: "telegram" }).contactValue;
}

export function contactErrors(input: {
  contactMethod?: unknown;
  messenger?: unknown;
  phone?: unknown;
  deliveryMethod?: unknown;
}): ContactErrors {
  const errors: ContactErrors = {};
  if (input.contactMethod !== "phone" && input.contactMethod !== "email") {
    errors.contactMethod = "Выберите способ связи";
    return errors;
  }
  if (needsPhone(input.contactMethod, input.deliveryMethod) && !isValidPhone(input.phone)) {
    errors.phone = "Укажите корректный номер телефона";
  }
  if (input.contactMethod === "phone" && !CONTACT_MESSENGERS.some(([id]) => id === input.messenger)) {
    errors.messenger = "Выберите Telegram или MAX";
  }
  return errors;
}

/** The clean record to store, or null when the input is not acceptable. */
export function parseContactPreference(input: Parameters<typeof contactErrors>[0]): ContactPreference | null {
  if (Object.keys(contactErrors(input)).length > 0) return null;
  const contactMethod = input.contactMethod as ContactPreference["contactMethod"];
  return {
    contactMethod,
    messenger: contactMethod === "phone" ? (input.messenger as ContactPreference["messenger"]) : null,
    phone: needsPhone(contactMethod, input.deliveryMethod) ? (input.phone as string).trim() : "",
  };
}
