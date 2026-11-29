"use client";

import { useEffect } from "react";

/**
 * Browsers change a focused number box's value when you scroll the mouse wheel over it,
 * which silently edits quantities and rates. This takes focus off the box when the wheel
 * is used on it, so the value stays put and the page scrolls normally instead.
 * Mounted once in the root layout, so it covers every number input in the app.
 */
export function NoWheelOnNumbers() {
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      const el = e.target;
      if (el instanceof HTMLInputElement && el.type === "number" && el === document.activeElement) el.blur();
    };
    document.addEventListener("wheel", onWheel, { passive: true, capture: true });
    return () => document.removeEventListener("wheel", onWheel, { capture: true });
  }, []);
  return null;
}
