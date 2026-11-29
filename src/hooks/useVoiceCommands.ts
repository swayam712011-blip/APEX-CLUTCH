import { useCallback, useEffect, useRef, useState } from 'react';
import type { Gear } from '../types/sim';

export type VoiceCommand =
  | { type: 'shift_up' }
  | { type: 'shift_down' }
  | { type: 'ignition' }
  | { type: 'gear'; gear: Gear };

export interface VoiceFeedback {
  label: string;
  tone: 'info' | 'ok' | 'error';
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}

interface SpeechRecognitionInstance extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onstart: ((ev: Event) => void) | null;
  onend: ((ev: Event) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

interface WindowWithSpeech extends Window {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
}

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as WindowWithSpeech;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const COMMAND_PATTERN =
  /\b(?:shift\s*up|upshift|up\s*shift|gear\s*up|next\s*gear|shift\s*down|downshift|down\s*shift|gear\s*down|previous\s*gear|lower\s*gear|ignition|start\s*engine|crank\s*engine|crank\s*starter|engine\s*start|neutral\s*gear|gear\s*neutral|gear\s*n|neutral|reverse\s*gear|gear\s*reverse|gear\s*r|reverse|tenth\s*gear|10th\s*gear|gear\s*10|gear\s*ten|ten\s*gear|tenth|10th|ninth\s*gear|9th\s*gear|gear\s*9|gear\s*nine|ninth|9th|eighth\s*gear|8th\s*gear|gear\s*8|gear\s*eight|eighth|8th|seventh\s*gear|7th\s*gear|gear\s*7|gear\s*seven|seventh|7th|sixth\s*gear|6th\s*gear|gear\s*6|gear\s*six|sixth|6th|fifth\s*gear|5th\s*gear|gear\s*5|gear\s*five|fifth|5th|fourth\s*gear|forth\s*gear|4th\s*gear|gear\s*4|gear\s*four|gear\s*for|fourth|forth|4th|third\s*gear|3rd\s*gear|gear\s*3|gear\s*three|third|3rd|second\s*gear|2nd\s*gear|gear\s*2|gear\s*two|gear\s*to|gear\s*too|second|2nd|first\s*gear|1st\s*gear|gear\s*1|gear\s*one|first|1st)\b/gi;

function mapPhraseToCommand(phrase: string): VoiceCommand | null {
  const norm = phrase.toLowerCase().replace(/\s+/g, ' ').trim();

  if (
    norm === 'shift up' ||
    norm === 'shiftup' ||
    norm === 'upshift' ||
    norm === 'up shift' ||
    norm === 'gear up' ||
    norm === 'next gear'
  ) {
    return { type: 'shift_up' };
  }
  if (
    norm === 'shift down' ||
    norm === 'shiftdown' ||
    norm === 'downshift' ||
    norm === 'down shift' ||
    norm === 'gear down' ||
    norm === 'previous gear' ||
    norm === 'lower gear'
  ) {
    return { type: 'shift_down' };
  }
  if (
    norm === 'ignition' ||
    norm === 'start engine' ||
    norm === 'crank engine' ||
    norm === 'crank starter' ||
    norm === 'engine start'
  ) {
    return { type: 'ignition' };
  }

  if (
    norm === 'neutral' ||
    norm === 'neutral gear' ||
    norm === 'gear neutral' ||
    norm === 'gear n'
  ) {
    return { type: 'gear', gear: 'N' };
  }
  if (
    norm === 'reverse' ||
    norm === 'reverse gear' ||
    norm === 'gear reverse' ||
    norm === 'gear r'
  ) {
    return { type: 'gear', gear: 'R' };
  }
  if (
    norm === 'tenth' ||
    norm === 'tenth gear' ||
    norm === '10th' ||
    norm === '10th gear' ||
    norm === 'gear 10' ||
    norm === 'gear ten' ||
    norm === 'ten gear'
  ) {
    return { type: 'gear', gear: '10' };
  }
  if (
    norm === 'ninth' ||
    norm === 'ninth gear' ||
    norm === '9th' ||
    norm === '9th gear' ||
    norm === 'gear 9' ||
    norm === 'gear nine'
  ) {
    return { type: 'gear', gear: '9' };
  }
  if (
    norm === 'eighth' ||
    norm === 'eighth gear' ||
    norm === '8th' ||
    norm === '8th gear' ||
    norm === 'gear 8' ||
    norm === 'gear eight'
  ) {
    return { type: 'gear', gear: '8' };
  }
  if (
    norm === 'seventh' ||
    norm === 'seventh gear' ||
    norm === '7th' ||
    norm === '7th gear' ||
    norm === 'gear 7' ||
    norm === 'gear seven'
  ) {
    return { type: 'gear', gear: '7' };
  }
  if (
    norm === 'sixth' ||
    norm === 'sixth gear' ||
    norm === '6th' ||
    norm === '6th gear' ||
    norm === 'gear 6' ||
    norm === 'gear six'
  ) {
    return { type: 'gear', gear: '6' };
  }
  if (
    norm === 'fifth' ||
    norm === 'fifth gear' ||
    norm === '5th' ||
    norm === '5th gear' ||
    norm === 'gear 5' ||
    norm === 'gear five'
  ) {
    return { type: 'gear', gear: '5' };
  }
  if (
    norm === 'fourth' ||
    norm === 'fourth gear' ||
    norm === 'forth' ||
    norm === 'forth gear' ||
    norm === '4th' ||
    norm === '4th gear' ||
    norm === 'gear 4' ||
    norm === 'gear four' ||
    norm === 'gear for'
  ) {
    return { type: 'gear', gear: '4' };
  }
  if (
    norm === 'third' ||
    norm === 'third gear' ||
    norm === '3rd' ||
    norm === '3rd gear' ||
    norm === 'gear 3' ||
    norm === 'gear three'
  ) {
    return { type: 'gear', gear: '3' };
  }
  if (
    norm === 'second' ||
    norm === 'second gear' ||
    norm === '2nd' ||
    norm === '2nd gear' ||
    norm === 'gear 2' ||
    norm === 'gear two' ||
    norm === 'gear to' ||
    norm === 'gear too'
  ) {
    return { type: 'gear', gear: '2' };
  }
  if (
    norm === 'first' ||
    norm === 'first gear' ||
    norm === '1st' ||
    norm === '1st gear' ||
    norm === 'gear 1' ||
    norm === 'gear one'
  ) {
    return { type: 'gear', gear: '1' };
  }
  return null;
}

function getCommandKey(cmd: VoiceCommand): string {
  return cmd.type === 'gear' ? `gear:${cmd.gear}` : cmd.type;
}

function formatCommandLabel(cmd: VoiceCommand): string {
  if (cmd.type === 'shift_up') return 'Voice: Shift Up';
  if (cmd.type === 'shift_down') return 'Voice: Shift Down';
  if (cmd.type === 'ignition') return 'Voice: Ignition';
  if (cmd.gear === 'N') return 'Voice: Neutral (N)';
  if (cmd.gear === 'R') return 'Voice: Reverse (R)';
  return `Voice: Gear ${cmd.gear}`;
}

interface UseVoiceCommandsOptions {
  active: boolean; // true only while phase === 'playing' && !hasOpenModal && !showPortraitGuard
  autoListen?: boolean; // true while clutch is clicked/latched or held
  onCommand: (command: VoiceCommand) => void;
}

export interface UseVoiceCommandsResult {
  supported: boolean;
  enabled: boolean;
  autoListening: boolean;
  listening: boolean;
  feedback: VoiceFeedback | null;
  toggle: () => void;
}

export function useVoiceCommands({
  active,
  autoListen = false,
  onCommand,
}: UseVoiceCommandsOptions): UseVoiceCommandsResult {
  const supported = getSpeechRecognitionCtor() !== null;
  const [manualEnabled, setManualEnabled] = useState(false);
  const [autoListenActive, setAutoListenActive] = useState(false);
  const [autoBlocked, setAutoBlocked] = useState(false);
  const [listening, setListening] = useState(false);
  const [feedback, setFeedback] = useState<VoiceFeedback | null>(null);

  const onCommandRef = useRef(onCommand);
  onCommandRef.current = onCommand;

  const autoOffTimerRef = useRef<number | undefined>(undefined);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const restartTimerRef = useRef<number | undefined>(undefined);
  const feedbackTimerRef = useRef<number | undefined>(undefined);
  const consumedLengthByResultRef = useRef<Map<number, number>>(new Map());
  const lastFiredAtRef = useRef<Map<string, number>>(new Map());

  const showFeedback = useCallback((next: VoiceFeedback, durationMs = 2400) => {
    setFeedback(next);
    if (feedbackTimerRef.current !== undefined) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback(null);
    }, durationMs);
  }, []);

  // Keep mic active while clutch is pressed/latched, with a short 400ms tail so final words don't clip
  useEffect(() => {
    if (!supported || !active) {
      if (autoOffTimerRef.current !== undefined) {
        window.clearTimeout(autoOffTimerRef.current);
        autoOffTimerRef.current = undefined;
      }
      setAutoListenActive(false);
      return;
    }

    if (autoListen) {
      if (autoOffTimerRef.current !== undefined) {
        window.clearTimeout(autoOffTimerRef.current);
        autoOffTimerRef.current = undefined;
      }
      setAutoListenActive(true);
    } else if (autoListenActive) {
      autoOffTimerRef.current = window.setTimeout(() => {
        autoOffTimerRef.current = undefined;
        setAutoListenActive(false);
      }, 420);
    }
  }, [active, autoListen, autoListenActive, supported]);

  const effectiveAutoListen = autoListenActive && !autoBlocked;
  const shouldListen = supported && active && (manualEnabled || effectiveAutoListen);
  const shouldListenRef = useRef(false);
  shouldListenRef.current = shouldListen;

  const manualEnabledRef = useRef(manualEnabled);
  manualEnabledRef.current = manualEnabled;

  const toggle = useCallback(() => {
    if (!supported) {
      showFeedback(
        {
          label: 'SpeechRecognition is unavailable in this browser',
          tone: 'error',
        },
        3200,
      );
      return;
    }

    setAutoBlocked(false);
    setManualEnabled((prev) => {
      const next = !prev;
      if (next) {
        showFeedback(
          {
            label: "Voice On — Say 'First Gear', 'Second Gear', 'Shift Up', or 'Ignition'",
            tone: 'info',
          },
          3400,
        );
      } else {
        setFeedback(null);
      }
      return next;
    });
  }, [showFeedback, supported]);

  useEffect(() => {
    if (!shouldListen) {
      if (restartTimerRef.current !== undefined) {
        window.clearTimeout(restartTimerRef.current);
        restartTimerRef.current = undefined;
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.onend = null;
          recognitionRef.current.stop();
        } catch {
          // Ignore stop errors when recognition already ended
        }
        recognitionRef.current = null;
      }
      setListening(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    let cancelled = false;
    let fatalError = false;

    const fireCommand = (cmd: VoiceCommand) => {
      const key = getCommandKey(cmd);
      const now = performance.now();
      const prev = lastFiredAtRef.current.get(key) ?? 0;
      if (now - prev >= 260) {
        lastFiredAtRef.current.set(key, now);
        onCommandRef.current(cmd);
        showFeedback({ label: formatCommandLabel(cmd), tone: 'ok' }, 1800);
      }
    };

    const startInstance = () => {
      if (cancelled || !shouldListenRef.current) return;

      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-US';
      rec.maxAlternatives = 3;

      rec.onstart = () => {
        if (cancelled) return;
        consumedLengthByResultRef.current.clear();
        setListening(true);
      };

      rec.onresult = (event) => {
        if (cancelled) return;

        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          if (!result || result.length === 0) continue;

          const primaryTranscript = result[0]?.transcript ?? '';
          const prevConsumed = consumedLengthByResultRef.current.get(i) ?? 0;

          let matchedInPrimary = false;
          if (primaryTranscript.length > prevConsumed) {
            const slice = primaryTranscript.slice(prevConsumed);
            COMMAND_PATTERN.lastIndex = 0;
            let match: RegExpExecArray | null;
            let lastEnd = prevConsumed;

            while ((match = COMMAND_PATTERN.exec(slice)) !== null) {
              const cmd = mapPhraseToCommand(match[0]);
              lastEnd = prevConsumed + match.index + match[0].length;
              if (cmd) {
                matchedInPrimary = true;
                fireCommand(cmd);
              }
            }

            if (matchedInPrimary) {
              consumedLengthByResultRef.current.set(i, lastEnd);
            }
          }

          // Fallback: check secondary speech alternatives if primary didn't match yet
          if (!matchedInPrimary && prevConsumed === 0) {
            for (let alt = 1; alt < result.length; alt += 1) {
              const altTranscript = result[alt]?.transcript ?? '';
              COMMAND_PATTERN.lastIndex = 0;
              const altMatch = COMMAND_PATTERN.exec(altTranscript);
              if (altMatch) {
                const cmd = mapPhraseToCommand(altMatch[0]);
                if (cmd) {
                  consumedLengthByResultRef.current.set(i, primaryTranscript.length);
                  fireCommand(cmd);
                  break;
                }
              }
            }
          }
        }
      };

      rec.onerror = (event) => {
        if (cancelled) return;
        const err = event.error;
        if (err === 'not-allowed' || err === 'service-not-allowed') {
          fatalError = true;
          const wasManual = manualEnabledRef.current;
          setManualEnabled(false);
          setAutoBlocked(true);
          setListening(false);
          if (wasManual) {
            showFeedback(
              {
                label: 'Microphone permission denied for voice commands',
                tone: 'error',
              },
              3500,
            );
          }
        } else if (err === 'audio-capture') {
          fatalError = true;
          const wasManual = manualEnabledRef.current;
          setManualEnabled(false);
          setAutoBlocked(true);
          setListening(false);
          if (wasManual) {
            showFeedback(
              {
                label: 'No microphone detected on this device',
                tone: 'error',
              },
              3500,
            );
          }
        }
      };

      rec.onend = () => {
        if (cancelled) return;
        setListening(false);
        recognitionRef.current = null;
        if (!fatalError && shouldListenRef.current) {
          restartTimerRef.current = window.setTimeout(() => {
            startInstance();
          }, 220);
        }
      };

      recognitionRef.current = rec;
      try {
        rec.start();
      } catch {
        setListening(false);
      }
    };

    startInstance();

    return () => {
      cancelled = true;
      if (restartTimerRef.current !== undefined) {
        window.clearTimeout(restartTimerRef.current);
        restartTimerRef.current = undefined;
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.onend = null;
          recognitionRef.current.stop();
        } catch {
          // Ignore stop errors during cleanup
        }
        recognitionRef.current = null;
      }
      setListening(false);
    };
  }, [active, shouldListen, showFeedback]);

  useEffect(() => {
    return () => {
      if (autoOffTimerRef.current !== undefined) {
        window.clearTimeout(autoOffTimerRef.current);
      }
      if (feedbackTimerRef.current !== undefined) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  return {
    supported,
    enabled: manualEnabled,
    autoListening: effectiveAutoListen && !manualEnabled,
    listening,
    feedback,
    toggle,
  };
}
