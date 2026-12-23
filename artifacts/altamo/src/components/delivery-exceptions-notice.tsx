import { useEffect, useState } from "react";
import {
  deliveryExceptions,
  formatDeliveryExceptionText,
  getMoscowDateKey,
  getMillisecondsUntilNextMoscowMidnight,
} from "@/lib/delivery-exceptions";

export function DeliveryExceptionsNotice({ className }: { className?: string }) {
  const [todayInMoscow, setTodayInMoscow] = useState(() => getMoscowDateKey(new Date()));

  useEffect(() => {
    let timer: number | undefined;

    const updateDateAndScheduleNextCheck = () => {
      const now = new Date();
      const currentMoscowDate = getMoscowDateKey(now);
      setTodayInMoscow(currentMoscowDate);
      if (timer !== undefined) window.clearTimeout(timer);
      if (!deliveryExceptions.some(({ date }) => date >= currentMoscowDate)) {
        timer = undefined;
        return;
      }
      timer = window.setTimeout(
        updateDateAndScheduleNextCheck,
        getMillisecondsUntilNextMoscowMidnight(now),
      );
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") updateDateAndScheduleNextCheck();
    };

    timer = window.setTimeout(
      updateDateAndScheduleNextCheck,
      getMillisecondsUntilNextMoscowMidnight(new Date()),
    );
    window.addEventListener("focus", updateDateAndScheduleNextCheck);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      window.removeEventListener("focus", updateDateAndScheduleNextCheck);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  const activeExceptions = deliveryExceptions.filter(({ date }) => date >= todayInMoscow);
  const text = formatDeliveryExceptionText(activeExceptions);
  if (!text) return null;

  return (
    <p className={className} data-testid="text-delivery-exceptions">
      {text}
    </p>
  );
}
