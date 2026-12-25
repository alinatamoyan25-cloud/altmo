// Contact rules of the «Дополнительные фотографии» request. Shared with the
// storefront (product dialog and checkout), so keep this file free of imports.
export const PHOTO_CONTACT_METHODS = [["phone", "Телефон"], ["email", "Электронная почта"]] as const;
export const PHOTO_MESSENGERS = [["telegram", "Telegram"], ["whatsapp", "WhatsApp"], ["max", "MAX"]] as const;
export const PHOTO_MESSAGE_LIMIT = 1000;

export type PhotoContact = {
  contactMethod: "phone" | "email";
  contactValue: string;
  messenger: "telegram" | "whatsapp" | "max" | null;
  message: string | null;
};

export type PhotoContactErrors = Partial<Record<"contactMethod" | "contactValue" | "messenger" | "message", string>>;

export function photoContactErrors(input: {
  contactMethod?: unknown;
  contactValue?: unknown;
  messenger?: unknown;
  message?: unknown;
}): PhotoContactErrors {
  const errors: PhotoContactErrors = {};
  const value = typeof input.contactValue === "string" ? input.contactValue.trim() : "";
  if (input.contactMethod !== "phone" && input.contactMethod !== "email") {
    errors.contactMethod = "Выберите способ связи";
    return errors;
  }
  if (!value) errors.contactValue = "Укажите контактные данные";
  else if (value.length > 254) errors.contactValue = "Слишком длинное значение";
  else if (input.contactMethod === "email") {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) errors.contactValue = "Укажите корректный адрес электронной почты";
  } else {
    const digits = value.replace(/\D/g, "");
    if (!/^[+\d\s().-]+$/.test(value) || digits.length < 7 || digits.length > 15) {
      errors.contactValue = "Укажите корректный номер телефона";
    }
  }
  if (input.contactMethod === "phone" && !PHOTO_MESSENGERS.some(([id]) => id === input.messenger)) {
    errors.messenger = "Выберите мессенджер";
  }
  if (input.message != null && (typeof input.message !== "string" || input.message.trim().length > PHOTO_MESSAGE_LIMIT)) {
    errors.message = "Сообщение должно быть короче 1000 символов";
  }
  return errors;
}

/** Returns the clean record to store, or null when the input is not acceptable. */
export function parsePhotoContact(input: unknown): PhotoContact | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  if (Object.keys(photoContactErrors(raw)).length > 0) return null;
  return {
    contactMethod: raw.contactMethod as PhotoContact["contactMethod"],
    contactValue: (raw.contactValue as string).trim(),
    messenger: raw.contactMethod === "phone" ? (raw.messenger as PhotoContact["messenger"]) : null,
    message: typeof raw.message === "string" && raw.message.trim() ? raw.message.trim() : null,
  };
}
