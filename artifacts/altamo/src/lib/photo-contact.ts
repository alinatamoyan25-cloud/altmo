// The rules live in the API so the Russian server can build them from its checkout.
export * from "../../../api-server/src/lib/photo-contact.ts";

import { PHOTO_MESSENGERS } from "../../../api-server/src/lib/photo-contact.ts";

/** WhatsApp is hidden until the shop's number works there: set to true to show it again. */
const WHATSAPP_ENABLED = false;

/** Channels offered to visitors; PHOTO_MESSENGERS stays complete for saved requests. */
export const VISIBLE_PHOTO_MESSENGERS = PHOTO_MESSENGERS.filter(([id]) => id !== "whatsapp" || WHATSAPP_ENABLED);
