"use client";

import { useEffect, useCallback } from "react";

export function useInactivity(
  onTimeout: () => void,
  minutes: number = 15,
  enabled: boolean = true
) {
  const timerRef = useCallback(() => {
    if (!enabled) return;

    const ms = minutes * 60 * 1000;
    let timer: ReturnType<typeof setTimeout>;

    const resetTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        onTimeout();
      }, ms);
    };

    const events = [
      "mousedown",
      "mousemove",
      "keypress",
      "keydown",
      "scroll",
      "touchstart",
      "click",
    ];

    events.forEach((event) => {
      window.addEventListener(event, resetTimer, true);
    });

    resetTimer();

    return () => {
      clearTimeout(timer);
      events.forEach((event) => {
        window.removeEventListener(event, resetTimer, true);
      });
    };
  }, [onTimeout, minutes, enabled]);

  useEffect(() => {
    return timerRef();
  }, [timerRef]);
}