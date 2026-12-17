import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import {
  Dialog,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from "@/components/ui/dialog";
import logoWhite from "@assets/logo_white_1783689786646.webp";
import "./holiday-delivery-popup.css";

/**
 * Holiday promotion switch: set to false after New Year to disable this popup.
 * Keeping the component mounted preserves its entry timer during route changes.
 */
export const HOLIDAY_DELIVERY_POPUP_ENABLED = true;

const DISMISSAL_KEY = "altamo-holiday-delivery-dismissed-at-v5";
const DISMISSAL_TTL = 24 * 60 * 60 * 1000;
const ENTRY_DELAY = 12 * 1000;

function isRestrictedRoute(path: string) {
  const normalizedPath = path.split("?")[0].replace(/\/+$/, "") || "/";
  return normalizedPath === "/cart"
    || normalizedPath.startsWith("/cart/")
    || normalizedPath === "/checkout"
    || normalizedPath.startsWith("/checkout/");
}

function wasRecentlyDismissed() {
  try {
    const dismissedAt = Number(window.localStorage.getItem(DISMISSAL_KEY));
    if (!Number.isFinite(dismissedAt) || dismissedAt <= 0) return false;
    const age = Date.now() - dismissedAt;
    return age >= 0 && age < DISMISSAL_TTL;
  } catch {
    return false;
  }
}

export function HolidayDeliveryPopup() {
  const [location] = useLocation();
  const [timerElapsed, setTimerElapsed] = useState(false);
  const [open, setOpen] = useState(false);
  const hasShownRef = useRef(false);

  useEffect(() => {
    if (!HOLIDAY_DELIVERY_POPUP_ENABLED) return;
    const timer = window.setTimeout(() => setTimerElapsed(true), ENTRY_DELAY);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!HOLIDAY_DELIVERY_POPUP_ENABLED || !timerElapsed) return;
    if (isRestrictedRoute(location)) {
      setOpen(false);
      return;
    }
    if (!hasShownRef.current && !wasRecentlyDismissed()) {
      hasShownRef.current = true;
      setOpen(true);
    }
  }, [location, timerElapsed]);

  const dismiss = () => {
    try {
      window.localStorage.setItem(DISMISSAL_KEY, String(Date.now()));
    } catch {
      // The dialog still closes when storage is unavailable.
    }
    setOpen(false);
  };

  if (!HOLIDAY_DELIVERY_POPUP_ENABLED) return null;

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => {
      if (!nextOpen) dismiss();
      else setOpen(true);
    }}>
      <DialogPortal>
        <DialogOverlay className="holiday-delivery-overlay" />
        <DialogPrimitive.Content
          className="holiday-delivery-dialog"
          data-testid="dialog-holiday-delivery"
          aria-describedby="holiday-delivery-description"
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          <div className="holiday-delivery-frame">
            <div className="holiday-delivery-topline">
              <img className="holiday-delivery-logo" src={logoWhite} alt="ALTAMO" />
            </div>
            <DialogPrimitive.Close
              className="holiday-delivery-close"
              aria-label="Закрыть окно"
              data-testid="button-close-holiday-delivery"
            >
              <X aria-hidden="true" />
            </DialogPrimitive.Close>

            <div className="holiday-delivery-content">
              <DialogTitle className="holiday-delivery-title" data-testid="text-holiday-delivery-heading">
                Доставка день в день
              </DialogTitle>
              <DialogDescription
                id="holiday-delivery-description"
                className="holiday-delivery-copy"
                data-testid="text-holiday-delivery-body"
              >
                Мы знаем, как легко в предновогодней суете не успеть выбрать подарки для самых близких. Поэтому мы с радостью придём вам на помощь и доставим ваш подарок по Москве в день заказа.
              </DialogDescription>
              <p className="holiday-delivery-emphasis" data-testid="text-holiday-delivery-emphasis">
                Даже 31 декабря и 1 января!
              </p>
            </div>

            <div className="holiday-delivery-footer">
              <Link
                href="/payment-delivery?tab=delivery"
                className="holiday-delivery-link"
                onClick={() => {
                  dismiss();
                  window.dispatchEvent(new Event("altamo:select-delivery-tab"));
                }}
                data-testid="link-holiday-delivery-terms"
              >
                Условия доставки
              </Link>
              <p className="holiday-delivery-signature" data-testid="text-holiday-delivery-signature">
                С любовью, ALTAMO
              </p>
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  );
}

export default HolidayDeliveryPopup;
