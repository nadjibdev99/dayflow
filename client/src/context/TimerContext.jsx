import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  prepareAudio,
  playBeep,
  askNotificationPermission,
  showNotification,
} from "../utils/notify";
import { useAuth } from "./AuthContext";
import { useToast } from "./ToastContext";
import { enqueueSession, syncSessions, makeSession } from "../utils/sessionQueue";

const TimerContext = createContext();
export const useTimer = () => useContext(TimerContext);

const STATE_KEY = "dayflow_timer";
const SETTINGS_KEY = "dayflow_timer_settings";
const TASK_PROMPT_KEY = "dayflow_task_completion_prompt";
const MODES = ["focus", "short", "long"];
const ROUNDS_BEFORE_LONG = 4;
const DEFAULT_SETTINGS = { focus: 25, short: 5, long: 15, sound: true };

// Reset (or leaving a paused session) saves the focused time only from this length up
export const MIN_SAVE_MINUTES = 30;
const MIN_SAVE_MS = MIN_SAVE_MINUTES * 60 * 1000;

export const MODE_LABELS = {
  focus: "Focus",
  short: "Short break",
  long: "Long break",
};

const durationMs = (mode, settings) => settings[mode] * 60 * 1000;

const readJSON = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
};

const loadSettings = () => {
  const saved = readJSON(SETTINGS_KEY) || {};
  const settings = { ...DEFAULT_SETTINGS };
  for (const mode of MODES) {
    const v = Number(saved[mode]);
    if (v >= 1 && v <= 180) settings[mode] = v;
  }
  if (typeof saved.sound === "boolean") settings.sound = saved.sound;
  return settings;
};

// focus -> short break (or long break after every 4th focus), break -> focus
const nextOf = (mode, round) => {
  if (mode === "focus") {
    const newRound = round + 1;
    return {
      mode: newRound % ROUNDS_BEFORE_LONG === 0 ? "long" : "short",
      round: newRound,
    };
  }
  return { mode: "focus", round: mode === "long" ? 0 : round };
};

// Pure function: the timer state after a session ended
const finish = (s, settings) => {
  const next = nextOf(s.mode, s.round);
  return {
    ...s,
    mode: next.mode,
    round: next.round,
    status: "idle",
    endTime: null,
    totalMs: null,
    taskId: null,
    taskTitle: "",
    taskUserId: null,
    remainingMs: durationMs(next.mode, settings),
  };
};

// save a finished FOCUS session (breaks are never saved)
const recordFocus = (s, settings) => {
  if (s.mode !== "focus") return;
  const ms = s.totalMs || durationMs("focus", settings);
  enqueueSession(
    makeSession({
      label: s.label,
      minutes: ms / 60000,
      endTime: s.endTime,
      taskId: s.taskId,
    })
  );
};

const loadTimer = (settings) => {
  const base = {
    mode: "focus",
    status: "idle",
    endTime: null,
    totalMs: null,
    remainingMs: durationMs("focus", settings),
    label: "",
    taskId: null,
    taskTitle: "",
    taskUserId: null,
    round: 0,
  };

  const saved = readJSON(STATE_KEY);
  if (!saved || !MODES.includes(saved.mode)) return base;

  const s = { ...base, ...saved };

  if (s.status === "running") {
    if (typeof s.endTime !== "number") return base;
    // the session ended while the page was closed: save it and finish silently
    if (s.endTime <= Date.now()) {
      recordFocus(s, settings);
      if (s.mode === "focus" && s.taskId) {
        localStorage.setItem(
          TASK_PROMPT_KEY,
          JSON.stringify({
            taskId: s.taskId,
            title: s.taskTitle || s.label,
            userId: s.taskUserId,
          })
        );
      }
      return finish(s, settings);
    }
  }
  if (s.status === "idle") s.remainingMs = durationMs(s.mode, settings);

  return s;
};

export function TimerProvider({ children }) {
  const { user } = useAuth();
  const { show } = useToast();
  const [settings, setSettings] = useState(loadSettings);
  const [timer, setTimer] = useState(() => loadTimer(loadSettings()));
  const [taskPrompt, setTaskPrompt] = useState(() => {
    const saved = readJSON(TASK_PROMPT_KEY);
    return saved && typeof saved.taskId === "string" ? saved : null;
  });
  const [now, setNow] = useState(Date.now());
  // goes up every time sessions were sent to the server, so pages can refresh their numbers
  const [syncTick, setSyncTick] = useState(0);

  const timerRef = useRef(timer);
  const settingsRef = useRef(settings);

  const update = useCallback((next) => {
    timerRef.current = next;
    setTimer(next);
  }, []);

  const syncAndNotify = useCallback(async () => {
    await syncSessions();
    setSyncTick((t) => t + 1);
  }, []);

  // send pending sessions when the app loads or the user logs in
  useEffect(() => {
    if (user) syncAndNotify();
  }, [user, syncAndNotify]);

  // save the timer on every change, so a refresh restores it
  useEffect(() => {
    localStorage.setItem(STATE_KEY, JSON.stringify(timer));
  }, [timer]);

  useEffect(() => {
    window.addEventListener("pointerdown", prepareAudio, { once: true });
    window.addEventListener("keydown", prepareAudio, { once: true });
    return () => {
      window.removeEventListener("pointerdown", prepareAudio);
      window.removeEventListener("keydown", prepareAudio);
    };
  }, []);

  // A focus session that was started but not finished (reset or abandoned):
  // it counts only if you focused at least MIN_SAVE_MINUTES.
  const saveIfLongEnough = useCallback(
    (s) => {
      if (s.mode !== "focus" || s.status === "idle" || !s.totalMs) return;

      const remaining =
        s.status === "running" ? Math.max(0, s.endTime - Date.now()) : s.remainingMs;
      const elapsed = s.totalMs - remaining;
      if (elapsed < MIN_SAVE_MS) return;

      enqueueSession(
        makeSession({
          label: s.label,
          minutes: elapsed / 60000,
          endTime: Date.now(),
          taskId: s.taskId,
        })
      );
      syncAndNotify();
      show(`Session saved: ${Math.round(elapsed / 60000)} min of focus`);
    },
    [syncAndNotify, show]
  );

  const dismissTaskPrompt = useCallback(() => {
    localStorage.removeItem(TASK_PROMPT_KEY);
    setTaskPrompt(null);
  }, []);

  const startTaskFocus = useCallback(
    (task) => {
      const s = timerRef.current;
      if (!task?.isFocusTask) {
        show("Enable the focus timer for this task first.");
        return false;
      }
      if (s.status === "running") {
        show("Pause or finish the current timer before starting a task.");
        return false;
      }

      saveIfLongEnough(s);
      update({
        ...s,
        mode: "focus",
        status: "idle",
        endTime: null,
        totalMs: null,
        remainingMs: durationMs("focus", settingsRef.current),
        label: task.title,
        taskId: task._id,
        taskTitle: task.title,
        taskUserId: String(task.user),
      });
      return true;
    },
    [saveIfLongEnough, show, update]
  );

  const complete = useCallback(() => {
    const s = timerRef.current;
    if (s.status !== "running") return; // guard against firing twice

    if (s.mode === "focus" && s.taskId) {
      const prompt = {
        taskId: s.taskId,
        title: s.taskTitle || s.label,
        userId: s.taskUserId,
      };
      localStorage.setItem(TASK_PROMPT_KEY, JSON.stringify(prompt));
      setTaskPrompt(prompt);
    }

    if (settingsRef.current.sound) playBeep();
    showNotification(
      s.mode === "focus" ? "Focus session done 🍅" : "Break is over",
      s.mode === "focus" ? "Time for a break." : "Ready to focus?"
    );

    recordFocus(s, settingsRef.current);
    syncAndNotify();

    update(finish(s, settingsRef.current));
  }, [update, syncAndNotify]);

  // The interval only redraws the screen. The real time comes from endTime.
  useEffect(() => {
    if (timer.status !== "running") return;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= timerRef.current.endTime) complete();
    }, 250);
    return () => clearInterval(id);
  }, [timer.status, complete]);

  const start = useCallback(() => {
    const s = timerRef.current;
    if (s.status === "running") return;
    prepareAudio();
    askNotificationPermission();
    const t = Date.now();
    setNow(t);
    update({
      ...s,
      status: "running",
      endTime: t + s.remainingMs,
      // remember the full length of this session (kept across pause/resume)
      totalMs: s.status === "idle" ? s.remainingMs : s.totalMs || s.remainingMs,
    });
  }, [update]);

  const pause = useCallback(() => {
    const s = timerRef.current;
    if (s.status !== "running") return;
    if (s.endTime <= Date.now()) {
      complete();
      return;
    }
    update({
      ...s,
      status: "paused",
      remainingMs: Math.max(0, s.endTime - Date.now()),
      endTime: null,
    });
  }, [complete, update]);

  const toggle = useCallback(() => {
    if (timerRef.current.status === "running") pause();
    else start();
  }, [start, pause]);

  const reset = useCallback(() => {
    const s = timerRef.current;
    if (s.status === "running" && s.endTime <= Date.now()) {
      complete();
      return;
    }
    saveIfLongEnough(s);
    update({
      ...s,
      status: "idle",
      endTime: null,
      totalMs: null,
      remainingMs: durationMs(s.mode, settingsRef.current),
      label: "",
      taskId: null,
      taskTitle: "",
      taskUserId: null,
    });
  }, [complete, update, saveIfLongEnough]);

  const switchMode = useCallback(
    (mode) => {
      const s = timerRef.current;
      if (s.status === "running" || !MODES.includes(mode)) return;
      saveIfLongEnough(s); // only matters when a paused focus session is abandoned
      update({
        ...s,
        mode,
        status: "idle",
        endTime: null,
        totalMs: null,
        remainingMs: durationMs(mode, settingsRef.current),
        taskId: null,
        taskTitle: "",
        taskUserId: null,
      });
    },
    [update, saveIfLongEnough]
  );

  const setLabel = useCallback(
    (label) => update({ ...timerRef.current, label }),
    [update]
  );

  const updateSettings = useCallback(
    (partial) => {
      const next = { ...settingsRef.current, ...partial };
      settingsRef.current = next;
      setSettings(next);
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));

      const s = timerRef.current;
      if (s.status === "idle") {
        update({ ...s, remainingMs: durationMs(s.mode, next) });
      }
    },
    [update]
  );

  const remainingMs =
    timer.status === "running" ? Math.max(0, timer.endTime - now) : timer.remainingMs;

  const totalSeconds = Math.ceil(remainingMs / 1000);
  const timeText = `${String(Math.floor(totalSeconds / 60)).padStart(2, "0")}:${String(
    totalSeconds % 60
  ).padStart(2, "0")}`;

  useEffect(() => {
    document.title =
      timer.status === "running" ? `${timeText} · ${MODE_LABELS[timer.mode]}` : "DayFlow";
  }, [timer.status, timer.mode, timeText]);

  return (
    <TimerContext.Provider
      value={{
        ...timer,
        remainingMs,
        timeText,
        settings,
        syncTick,
        taskPrompt,
        rounds: ROUNDS_BEFORE_LONG,
        start,
        pause,
        toggle,
        reset,
        switchMode,
        startTaskFocus,
        dismissTaskPrompt,
        setLabel,
        updateSettings,
      }}
    >
      {children}
    </TimerContext.Provider>
  );
}