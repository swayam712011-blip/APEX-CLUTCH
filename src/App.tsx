import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Play, Wrench, Users, Volume2, VolumeX, RotateCcw, Trophy, Film, Disc3 } from 'lucide-react';
import type {
  CarSpecId,
  ClientWsMessage,
  EnvironmentConfig,
  Gear,
  GhostFrame,
  GhostLapRecord,
  RemotePlayerTelemetry,
  ReplayFrame,
  RoomState,
  SavedReplay,
  ServerWsMessage,
  TelemetrySnapshot,
  TimeOfDay,
  TrackDefinition,
  WeatherCondition,
  WheelConfig,
} from './types/sim';
import {
  PRESET_TRACKS,
  buildSampledTrack,
  deleteCustomTrack,
  loadCustomTracks,
  saveCustomTrack,
  type SampledTrack,
} from './sim/trackSystem';
import { CAR_SPECS, CarPhysics, type CarInputState } from './sim/carPhysics';
import { AudioEngine } from './sim/audioEngine';
import { ThreeWorld, type CameraMode, type ProjectedTag } from './sim/ThreeWorld';
import { TrackRubberField } from './sim/trackRubber';
import { createDefaultWheelConfig } from './sim/wheelManager';
import {
  GhostRecorder,
  clearGhostForTrack,
  computeGhostDeltaMs,
  createEmptyGhostFrame,
  getGhostForTrack,
  sampleGhostAtTimeInto,
  saveBestGhostIfFaster,
} from './sim/ghostSystem';
import {
  ReplayRecorder,
  deleteSavedReplay,
  loadSavedReplays,
  persistReplay,
  sampleReplayAtTime,
} from './sim/replaySystem';
import { DrivingHud, formatLapTime } from './components/DrivingHud';
import type { RemoteMapBlip } from './components/TrackMapOverlay';
import { TrackEditorModal } from './components/TrackEditorModal';
import { MultiplayerModal } from './components/MultiplayerModal';
import { ReplayModal } from './components/ReplayModal';
import { ReplayHud, REPLAY_CAMERAS } from './components/ReplayHud';
import { WheelManagerModal } from './components/WheelManagerModal';
import { LandscapeGuard } from './components/LandscapeGuard';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { useViewportProfile } from './hooks/useViewportProfile';
import { useVoiceCommands, type VoiceCommand } from './hooks/useVoiceCommands';

type GamePhase = 'title' | 'playing' | 'paused' | 'finished' | 'replay';

const CAMERA_CYCLE: CameraMode[] = ['chase', 'hood', 'bumper'];

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);

  const [phase, setPhase] = useState<GamePhase>('title');
  const [showTrackEditor, setShowTrackEditor] = useState(false);
  const [showMultiplayer, setShowMultiplayer] = useState(false);
  const [showReplayModal, setShowReplayModal] = useState(false);
  const [showWheelManager, setShowWheelManager] = useState(false);

  const [wheelConfig, setWheelConfig] = useState<WheelConfig>(() => createDefaultWheelConfig());

  const [savedReplays, setSavedReplays] = useState<SavedReplay[]>(() => loadSavedReplays());
  const [activeReplay, setActiveReplay] = useState<SavedReplay | null>(null);
  const [replayTimeMs, setReplayTimeMs] = useState(0);
  const [replayPlaying, setReplayPlaying] = useState(true);
  const [replaySpeed, setReplaySpeed] = useState(1);
  const [replayCamera, setReplayCamera] = useState<CameraMode>('trackside');
  const [replayFrame, setReplayFrame] = useState<ReplayFrame | null>(null);

  const [savedCustomTracks, setSavedCustomTracks] = useState<TrackDefinition[]>(() =>
    loadCustomTracks(),
  );
  const [activeTrack, setActiveTrack] = useState<TrackDefinition>(PRESET_TRACKS[0]);
  const [sampledTrack, setSampledTrack] = useState<SampledTrack>(() =>
    buildSampledTrack(PRESET_TRACKS[0]),
  );

  const [environment, setEnvironment] = useState<EnvironmentConfig>({
    weather: 'clear',
    timeOfDay: 'midday',
    dynamicCycle: false,
  });

  const [carSpec, setCarSpec] = useState<CarSpecId>('gt-coupe');
  const [carColor, setCarColor] = useState<string>(CAR_SPECS['gt-coupe'].defaultColor);
  const [playerName, setPlayerName] = useState<string>('Driver 01');

  const [cameraMode, setCameraMode] = useState<CameraMode>('chase');
  const [muted, setMuted] = useState(false);
  const [hudCollapsed, setHudCollapsed] = useState(false);

  // Multiplayer WebSocket state
  const [wsConnected, setWsConnected] = useState(false);
  const [localPlayerId, setLocalPlayerId] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [mpError, setMpError] = useState<string | null>(null);
  const [projectedTags, setProjectedTags] = useState<ProjectedTag[]>([]);
  const [remoteMapBlips, setRemoteMapBlips] = useState<RemoteMapBlip[]>([]);

  // Ghost Car state & refs (single-player personal-best overlay)
  const [ghostEnabled, setGhostEnabled] = useState(true);
  const [activeGhost, setActiveGhost] = useState<GhostLapRecord | null>(() =>
    getGhostForTrack(PRESET_TRACKS[0].id),
  );
  const [ghostDeltaMs, setGhostDeltaMs] = useState<number | null>(null);
  const [ghostWorldPos, setGhostWorldPos] = useState<{ x: number; z: number } | null>(null);
  const [ghostToast, setGhostToast] = useState<string | null>(null);
  const [autoSteer, setAutoSteer] = useState(false);
  const [allowPortrait, setAllowPortrait] = useState(false);
  const [clutchLatched, setClutchLatched] = useState(false);
  const [clutchPressedActive, setClutchPressedActive] = useState(false);

  const viewport = useViewportProfile();
  const showPortraitGuard = viewport.isMobilePortraitBlocked && !allowPortrait;

  // Simulation refs isolated from React re-renders
  const phaseRef = useRef<GamePhase>('title');
  const portraitBlockedRef = useRef(viewport.isMobilePortraitBlocked);
  const showModalRef = useRef(false);
  const sampledTrackRef = useRef<SampledTrack>(sampledTrack);
  const envRef = useRef<EnvironmentConfig>(environment);
  const carSpecRef = useRef<CarSpecId>(carSpec);
  const wheelConfigRef = useRef<WheelConfig>(wheelConfig);
  const rubberFieldRef = useRef<TrackRubberField>(new TrackRubberField(340, 32));
  const headlightManualRef = useRef<boolean | null>(null);
  const roomRef = useRef<RoomState | null>(null);
  const localPlayerIdRef = useRef<string | null>(null);
  const cameraModeRef = useRef<CameraMode>('chase');
  const remoteTelemetriesRef = useRef<Map<string, RemotePlayerTelemetry>>(new Map());
  const wsRef = useRef<WebSocket | null>(null);
  const worldRef = useRef<ThreeWorld | null>(null);
  const audioRef = useRef<AudioEngine>(new AudioEngine());

  // Ghost recording & sampling refs
  const ghostRecorderRef = useRef<GhostRecorder>(new GhostRecorder());
  const ghostEnabledRef = useRef<boolean>(true);
  const activeGhostRef = useRef<GhostLapRecord | null>(activeGhost);
  const ghostSampleBufRef = useRef<GhostFrame>(createEmptyGhostFrame());
  const ghostToastTimerRef = useRef<number | undefined>(undefined);

  // Replay recording & playback refs
  const recorderRef = useRef<ReplayRecorder>(new ReplayRecorder());
  const activeReplayRef = useRef<SavedReplay | null>(null);
  const replayTimeMsRef = useRef(0);
  const replayPlayingRef = useRef(true);
  const replaySpeedRef = useRef(1);
  const replayCameraRef = useRef<CameraMode>('trackside');
  const preReplaySnapshotRef = useRef<{
    returnPhase: GamePhase;
    track: TrackDefinition;
    env: EnvironmentConfig;
    carColor: string;
  } | null>(null);

  const inputRef = useRef<CarInputState>({
    throttle: false,
    brake: false,
    steerLeft: false,
    steerRight: false,
    clutchHeld: false,
    handbrake: false,
    autoSteer: false,
    manualClutchOverride: null,
    manualThrottleOverride: null,
    manualBrakeOverride: null,
  });
  const keyControlsRef = useRef({ steerLeft: false, steerRight: false, handbrake: false });
  const touchControlsRef = useRef({ steerLeft: false, steerRight: false, handbrake: false });
  const clutchLatchedRef = useRef(false);

  const physicsRef = useRef<CarPhysics | null>(null);
  if (!physicsRef.current) {
    physicsRef.current = new CarPhysics(carSpec, {
      onGearShift: () => {
        audioRef.current.playGearShiftClack();
      },
      onGearGrind: () => {
        audioRef.current.playGearGrind();
        worldRef.current?.triggerShake(0.28);
      },
      onStall: () => {
        audioRef.current.playStallChug();
        worldRef.current?.triggerShake(0.35);
      },
      onStarterCrank: () => {
        audioRef.current.playStarterCrank();
      },
      onBackfire: () => {
        audioRef.current.playBackfire();
        worldRef.current?.triggerBackfireFlash();
      },
      onCollision: (intensity) => {
        audioRef.current.playCollision(intensity);
        worldRef.current?.triggerShake(intensity);
      },
      onLapComplete: (lapTimeMs, newLap) => {
        recorderRef.current.onLapCompleted(lapTimeMs);
        const activeRoom = roomRef.current;
        if (!activeRoom && physicsRef.current) {
          const completedFrames = ghostRecorderRef.current.consumeCompletedLap(
            lapTimeMs,
            physicsRef.current,
          );
          if (completedFrames) {
            const trackId = sampledTrackRef.current.definition.id;
            const res = saveBestGhostIfFaster(
              trackId,
              carSpecRef.current,
              lapTimeMs,
              completedFrames,
            );
            if (res.saved) {
              activeGhostRef.current = res.record;
              setActiveGhost(res.record);
              setGhostToast(`New Best Lap Ghost Saved — ${formatLapTime(lapTimeMs)}`);
              if (ghostToastTimerRef.current) {
                window.clearTimeout(ghostToastTimerRef.current);
              }
              ghostToastTimerRef.current = window.setTimeout(() => {
                setGhostToast(null);
              }, 3800);
            }
          }
        } else {
          ghostRecorderRef.current.reset();
        }
        if (activeRoom && wsRef.current?.readyState === WebSocket.OPEN) {
          const msg: ClientWsMessage = {
            type: 'player:lap',
            lapTimeMs,
            lap: newLap,
          };
          wsRef.current.send(JSON.stringify(msg));
        }
        if (newLap > sampledTrackRef.current.definition.totalLaps) {
          phaseRef.current = 'finished';
          setPhase('finished');
        }
      },
      onWheelCompoundAutoChange: (compound) => {
        setWheelConfig((prev) => {
          const next = { ...prev, compound };
          wheelConfigRef.current = next;
          worldRef.current?.setWheelAppearance(next.rimStyle, next.rimFinish, compound);
          return next;
        });
      },
    });
    physicsRef.current.resetOnTrack(sampledTrack, 0);
  }

  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>(() =>
    physicsRef.current!.getTelemetry(activeTrack.totalLaps),
  );

  useEffect(() => {
    phaseRef.current = phase;
    if (worldRef.current) {
      if (phase === 'title') {
        worldRef.current.setCameraMode('orbit');
      } else if (phase === 'replay') {
        worldRef.current.setCameraMode(replayCameraRef.current);
      } else {
        worldRef.current.setCameraMode(cameraModeRef.current);
      }
    }
  }, [phase]);

  useEffect(() => {
    showModalRef.current =
      showTrackEditor || showMultiplayer || showReplayModal || showWheelManager;
  }, [showTrackEditor, showMultiplayer, showReplayModal, showWheelManager]);

  useEffect(() => {
    portraitBlockedRef.current = showPortraitGuard;
    if (showPortraitGuard) {
      keyControlsRef.current = { steerLeft: false, steerRight: false, handbrake: false };
      touchControlsRef.current = { steerLeft: false, steerRight: false, handbrake: false };
      clutchLatchedRef.current = false;
      setClutchLatched(false);
      setClutchPressedActive(false);
      inputRef.current.throttle = false;
      inputRef.current.brake = false;
      inputRef.current.steerLeft = false;
      inputRef.current.steerRight = false;
      inputRef.current.clutchHeld = false;
      inputRef.current.handbrake = false;
      inputRef.current.manualClutchOverride = null;
      inputRef.current.manualThrottleOverride = null;
      inputRef.current.manualBrakeOverride = null;
    }
  }, [showPortraitGuard]);

  useEffect(() => {
    roomRef.current = room;
  }, [room]);

  useEffect(() => {
    localPlayerIdRef.current = localPlayerId;
  }, [localPlayerId]);

  const applyEnvironment = useCallback((next: EnvironmentConfig) => {
    envRef.current = next;
    setEnvironment(next);
    physicsRef.current?.setWeather(next.weather);
    worldRef.current?.setEnvironment(next);
  }, []);

  const sendWs = useCallback((msg: ClientWsMessage) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(msg));
    }
  }, []);

  const loadTrackIntoWorld = useCallback((track: TrackDefinition, gridSlot = 0) => {
    const nextSampled = buildSampledTrack(track);
    sampledTrackRef.current = nextSampled;
    setActiveTrack(track);
    setSampledTrack(nextSampled);
    rubberFieldRef.current.reset();
    worldRef.current?.buildTrackScene(nextSampled);
    worldRef.current?.syncTrackRubber(rubberFieldRef.current);
    physicsRef.current?.resetOnTrack(nextSampled, gridSlot);
    recorderRef.current.reset();
    ghostRecorderRef.current.reset();
    const trackGhost = getGhostForTrack(track.id);
    activeGhostRef.current = trackGhost;
    setActiveGhost(trackGhost);
    setGhostDeltaMs(null);
    setGhostWorldPos(null);
    worldRef.current?.updateGhostCar(null, false, 0, 0, 0);
    if (physicsRef.current) {
      setTelemetry(physicsRef.current.getTelemetry(track.totalLaps));
    }
  }, []);

  // WebSocket Multiplayer Connection
  useEffect(() => {
    let closedByUnmount = false;
    let reconnectTimer: number | undefined;

    const connect = () => {
      if (closedByUnmount) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        setMpError(null);
      };

      ws.onmessage = (ev) => {
        let msg: ServerWsMessage;
        try {
          msg = JSON.parse(String(ev.data)) as ServerWsMessage;
        } catch {
          return;
        }

        if (msg.type === 'ws:welcome') {
          setLocalPlayerId(msg.playerId);
        } else if (msg.type === 'room:joined') {
          setLocalPlayerId(msg.playerId);
          setRoom(msg.room);
          setMpError(null);
          if (msg.room.environment) applyEnvironment(msg.room.environment);
          const mySlot = Math.max(
            0,
            msg.room.players.findIndex((p) => p.id === msg.playerId),
          );
          loadTrackIntoWorld(msg.room.track, mySlot);
        } else if (msg.type === 'room:state') {
          const prev = roomRef.current;
          setRoom(msg.room);
          if (msg.room.environment) applyEnvironment(msg.room.environment);

          if (
            !prev ||
            prev.track.id !== msg.room.track.id ||
            prev.track.nodes.length !== msg.room.track.nodes.length
          ) {
            const mySlot = Math.max(
              0,
              msg.room.players.findIndex((p) => p.id === localPlayerIdRef.current),
            );
            loadTrackIntoWorld(msg.room.track, mySlot);
          }

          if (prev?.status !== 'countdown' && msg.room.status === 'countdown') {
            const mySlot = Math.max(
              0,
              msg.room.players.findIndex((p) => p.id === localPlayerIdRef.current),
            );
            physicsRef.current?.resetOnTrack(sampledTrackRef.current, mySlot);
            setShowMultiplayer(false);
            setShowTrackEditor(false);
            phaseRef.current = 'playing';
            setPhase('playing');
          }

          worldRef.current?.updateGantryLights(
            msg.room.countdownSec,
            msg.room.status === 'countdown' || msg.room.status === 'racing',
          );
        } else if (msg.type === 'room:left') {
          setRoom(null);
          remoteTelemetriesRef.current.clear();
          setProjectedTags([]);
          setRemoteMapBlips([]);
          ghostRecorderRef.current.reset();
        } else if (msg.type === 'room:error') {
          setMpError(msg.message);
        } else if (msg.type === 'player:telemetry') {
          remoteTelemetriesRef.current.set(msg.telemetry.id, msg.telemetry);
        } else if (msg.type === 'player:disconnected') {
          remoteTelemetriesRef.current.delete(msg.playerId);
        } else if (msg.type === 'track:rubberFull') {
          rubberFieldRef.current.applyServerFull(msg.segments, msg.lanes, msg.data);
          worldRef.current?.syncTrackRubber(rubberFieldRef.current);
        } else if (msg.type === 'track:rubberDelta') {
          rubberFieldRef.current.applyServerDelta(msg.segments, msg.lanes, msg.updates);
          worldRef.current?.syncTrackRubber(rubberFieldRef.current);
        } else if (msg.type === 'track:rubberReset') {
          rubberFieldRef.current.reset();
          worldRef.current?.syncTrackRubber(rubberFieldRef.current);
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closedByUnmount) {
          reconnectTimer = window.setTimeout(connect, 2000);
        }
      };
    };

    connect();

    return () => {
      closedByUnmount = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [applyEnvironment, loadTrackIntoWorld]);

  // Mount Three.js 3D Viewport ONCE inside isolated ref container
  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    let hudAccum = 0;
    let netAccum = 0;

    const world = new ThreeWorld(
      mountEl,
      carColor,
      (dt) => {
        const curPhase = phaseRef.current;

        // REPLAY PLAYBACK MODE
        if (curPhase === 'replay' && activeReplayRef.current) {
          const rep = activeReplayRef.current;
          if (replayPlayingRef.current) {
            const nextT = replayTimeMsRef.current + dt * 1000 * replaySpeedRef.current;
            if (nextT >= rep.durationMs) {
              replayTimeMsRef.current = rep.durationMs;
              replayPlayingRef.current = false;
              setReplayPlaying(false);
              setReplayTimeMs(rep.durationMs);
            } else {
              replayTimeMsRef.current = nextT;
            }
          }

          const frame = sampleReplayAtTime(rep, replayTimeMsRef.current);
          world.updatePlayerCar(
            frame.x,
            frame.y,
            frame.z,
            frame.yaw,
            frame.pitch,
            frame.roll,
            frame.roadPitch,
            frame.bankRoll,
            frame.steerAngle,
            frame.wheelSpinAngle,
            frame.brake > 0.1,
            frame.headlightsOn,
            frame.damage,
            frame.speedKmh,
            dt,
          );

          if (replayPlayingRef.current) {
            const wetWeather =
              rep.environment.weather === 'rain' || rep.environment.weather === 'storm';
            if (
              frame.wheelSpinSlip > 0.28 ||
              (frame.surface === 'offtrack' && frame.speedKmh > 18) ||
              (wetWeather && frame.speedKmh > 38 && Math.random() < 0.45)
            ) {
              const rx = Math.cos(frame.yaw) * 0.85;
              const rz = -Math.sin(frame.yaw) * 0.85;
              const bx = Math.sin(frame.yaw) * 1.3;
              const bz = Math.cos(frame.yaw) * 1.3;
              world.emitSmoke(frame.x + bx - rx, frame.y, frame.z + bz - rz, 0, 0, 0.85);
              world.emitSmoke(frame.x + bx + rx, frame.y, frame.z + bz + rz, 0, 0, 0.85);
            }
            if (frame.damage.engine > 0.38 && Math.random() < frame.damage.engine * 0.5) {
              const fx = -Math.sin(frame.yaw) * 1.5;
              const fz = -Math.cos(frame.yaw) * 1.5;
              world.emitSmoke(
                frame.x + fx,
                frame.y + 0.72,
                frame.z + fz,
                0,
                0,
                0.7 + frame.damage.engine * 0.6,
              );
            }
            const repRain =
              rep.environment.weather === 'storm'
                ? 1.0
                : rep.environment.weather === 'rain'
                  ? 0.55
                  : 0;
            audioRef.current.updateContinuous(
              frame.rpm,
              frame.throttle,
              frame.ignitionOn,
              frame.stalled,
              frame.wheelSpinSlip,
              frame.speedKmh,
              repRain,
              frame.gear,
              frame.clutch,
            );
          } else {
            audioRef.current.updateContinuous(0, 0, false, false, 0, 0, 0, 'N', 0);
          }

          hudAccum += dt;
          if (hudAccum >= 0.033) {
            hudAccum = 0;
            setReplayTimeMs(replayTimeMsRef.current);
            setReplayFrame(frame);
          }
          return;
        }

        const phys = physicsRef.current!;
        const track = sampledTrackRef.current;
        const curRoom = roomRef.current;
        const blockedByPortrait = portraitBlockedRef.current;

        inputRef.current.steerLeft =
          keyControlsRef.current.steerLeft || touchControlsRef.current.steerLeft;
        inputRef.current.steerRight =
          keyControlsRef.current.steerRight || touchControlsRef.current.steerRight;
        inputRef.current.handbrake =
          keyControlsRef.current.handbrake || touchControlsRef.current.handbrake;

        const freezeCar =
          blockedByPortrait ||
          curPhase !== 'playing' ||
          showModalRef.current ||
          (curRoom !== null && curRoom.status === 'countdown');

        if (curPhase === 'playing' && !showModalRef.current && !blockedByPortrait) {
          phys.step(dt, inputRef.current, track, freezeCar, rubberFieldRef.current);
          rubberFieldRef.current.applyRainWash(dt, envRef.current.weather);
          world.syncTrackRubber(rubberFieldRef.current);
          if (!freezeCar) {
            recorderRef.current.recordStep(dt, phys);
            if (!curRoom) {
              ghostRecorderRef.current.recordStep(phys);
            }
          }
        } else if (curPhase === 'title') {
          phys.rpm = phys.spec.idleRpm + Math.sin(performance.now() * 0.004) * 18;
        }

        // Single-player Ghost Car overlay update
        let ghostVisibleNow = false;
        if (
          curPhase === 'playing' &&
          !curRoom &&
          ghostEnabledRef.current &&
          activeGhostRef.current
        ) {
          ghostVisibleNow = sampleGhostAtTimeInto(
            activeGhostRef.current,
            phys.currentLapMs,
            ghostSampleBufRef.current,
          );
          world.updateGhostCar(
            ghostVisibleNow ? ghostSampleBufRef.current : null,
            ghostVisibleNow,
            phys.x,
            phys.y,
            phys.z,
          );
        } else {
          world.updateGhostCar(null, false, 0, 0, 0);
        }

        const speedKmh = Math.round(Math.abs(phys.getForwardSpeed()) * 3.6);
        const isBraking = phys.brake > 0.1 || inputRef.current.handbrake;

        const autoLights = world.isDarkOrLowVis();
        const headlightsOn =
          headlightManualRef.current !== null ? headlightManualRef.current : autoLights;
        phys.headlightsOn = headlightsOn;

        world.updatePlayerCar(
          phys.x,
          phys.y,
          phys.z,
          phys.yaw,
          phys.pitch,
          phys.roll,
          phys.roadPitch,
          phys.bankRoll,
          phys.steerAngle,
          phys.wheelSpinAngle,
          isBraking,
          headlightsOn,
          phys.damage,
          speedKmh,
          dt,
        );

        // Tire smoke, wet road spray, and damaged engine radiator steam/smoke
        if (curPhase === 'playing') {
          const wetWeather =
            envRef.current.weather === 'rain' || envRef.current.weather === 'storm';
          if (
            phys.wheelSpinSlip > 0.28 ||
            phys.lateralSlip > 0.32 ||
            (phys.surface === 'offtrack' && speedKmh > 18) ||
            (wetWeather && speedKmh > 38 && Math.random() < 0.45)
          ) {
            const rx = Math.cos(phys.yaw) * 0.85;
            const rz = -Math.sin(phys.yaw) * 0.85;
            const bx = Math.sin(phys.yaw) * 1.3;
            const bz = Math.cos(phys.yaw) * 1.3;
            world.emitSmoke(phys.x + bx - rx, phys.y, phys.z + bz - rz, phys.vx, phys.vz, 0.85);
            world.emitSmoke(phys.x + bx + rx, phys.y, phys.z + bz + rz, phys.vx, phys.vz, 0.85);
          }

          if (phys.damage.engine > 0.38 && Math.random() < phys.damage.engine * 0.5) {
            const fx = -Math.sin(phys.yaw) * 1.5;
            const fz = -Math.cos(phys.yaw) * 1.5;
            world.emitSmoke(
              phys.x + fx,
              phys.y + 0.72,
              phys.z + fz,
              phys.vx * 0.5,
              phys.vz * 0.5,
              0.7 + phys.damage.engine * 0.6,
            );
          }
        }

        // Continuous engine, tire & rain audio
        const rainIntensity =
          envRef.current.weather === 'storm'
            ? 1.0
            : envRef.current.weather === 'rain'
              ? 0.55
              : 0;
        if (curPhase === 'playing' && !showModalRef.current && !blockedByPortrait) {
          audioRef.current.updateContinuous(
            phys.rpm,
            phys.throttle,
            phys.ignitionOn,
            phys.stalled,
            Math.max(phys.wheelSpinSlip, phys.lateralSlip),
            speedKmh,
            rainIntensity,
            phys.gear,
            phys.clutch,
          );
        } else {
          audioRef.current.updateContinuous(0, 0, false, false, 0, 0, 0, 'N', 0);
        }

        let tags: ProjectedTag[] = [];
        if (curRoom) {
          tags = world.syncRemotePlayers(
            curRoom.players,
            remoteTelemetriesRef.current,
            localPlayerIdRef.current,
            dt,
          );
        }

        netAccum += dt;
        if (curRoom && netAccum >= 0.05 && wsRef.current?.readyState === WebSocket.OPEN) {
          netAccum = 0;
          const msg: ClientWsMessage = {
            type: 'player:telemetry',
            progress: phys.progress,
            telemetry: {
              x: phys.x,
              y: phys.y,
              z: phys.z,
              yaw: phys.yaw,
              pitch: phys.pitch,
              roll: phys.roll,
              speedKmh,
              steerAngle: phys.steerAngle,
              wheelSpin: phys.wheelSpinAngle,
              rpm: Math.round(phys.rpm),
              gear: phys.gear,
              braking: isBraking,
              headlightsOn,
            },
          };
          wsRef.current.send(JSON.stringify(msg));
        }

        hudAccum += dt;
        if (hudAccum >= 0.033) {
          hudAccum = 0;
          setTelemetry(phys.getTelemetry(track.definition.totalLaps));
          if (curRoom) {
            setProjectedTags(tags);
            const blips: RemoteMapBlip[] = [];
            for (const p of curRoom.players) {
              if (p.id === localPlayerIdRef.current) continue;
              const rt = remoteTelemetriesRef.current.get(p.id);
              if (rt) {
                blips.push({ id: p.id, name: p.name, color: p.color, x: rt.x, z: rt.z });
              }
            }
            setRemoteMapBlips(blips);
            setGhostDeltaMs(null);
            setGhostWorldPos(null);
          } else if (curPhase === 'playing' && ghostEnabledRef.current && activeGhostRef.current) {
            setRemoteMapBlips([]);
            setGhostDeltaMs(
              computeGhostDeltaMs(activeGhostRef.current, phys.currentLapMs, phys.progress),
            );
            setGhostWorldPos(
              ghostVisibleNow
                ? { x: ghostSampleBufRef.current.x, z: ghostSampleBufRef.current.z }
                : null,
            );
          } else {
            setRemoteMapBlips([]);
            setGhostDeltaMs(null);
            setGhostWorldPos(null);
          }
        }
      },
      () => {
        if (phaseRef.current === 'playing') {
          audioRef.current.playThunder();
        }
      },
    );

    worldRef.current = world;
    world.buildTrackScene(sampledTrackRef.current);
    world.syncTrackRubber(rubberFieldRef.current);
    world.setWheelAppearance(
      wheelConfigRef.current.rimStyle,
      wheelConfigRef.current.rimFinish,
      wheelConfigRef.current.compound,
    );
    world.setEnvironment(envRef.current);
    world.setCameraMode(phaseRef.current === 'title' ? 'orbit' : cameraModeRef.current);
    world.startLoop();

    return () => {
      if (ghostToastTimerRef.current) {
        window.clearTimeout(ghostToastTimerRef.current);
      }
      world.dispose();
      worldRef.current = null;
    };
  }, []);

  useEffect(() => {
    worldRef.current?.setPlayerColor(carColor);
  }, [carColor]);

  useEffect(() => {
    carSpecRef.current = carSpec;
    physicsRef.current?.setSpec(carSpec);
  }, [carSpec]);

  useEffect(() => {
    wheelConfigRef.current = wheelConfig;
    physicsRef.current?.setWheelConfig(wheelConfig);
    worldRef.current?.setWheelAppearance(
      wheelConfig.rimStyle,
      wheelConfig.rimFinish,
      wheelConfig.compound,
    );
  }, [wheelConfig]);

  const startDriving = useCallback(() => {
    audioRef.current.unlock();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    phaseRef.current = 'playing';
    setPhase('playing');
    worldRef.current?.setCameraMode(cameraModeRef.current);
  }, []);

  const cycleCamera = useCallback(() => {
    const idx = CAMERA_CYCLE.indexOf(cameraModeRef.current);
    const next = CAMERA_CYCLE[(idx + 1) % CAMERA_CYCLE.length];
    cameraModeRef.current = next;
    setCameraMode(next);
    if (phaseRef.current === 'playing') {
      worldRef.current?.setCameraMode(next);
    }
  }, []);

  const toggleMute = useCallback(() => {
    audioRef.current.unlock();
    const next = !audioRef.current.isMuted();
    audioRef.current.setMuted(next);
    setMuted(next);
  }, []);

  const toggleHeadlights = useCallback(() => {
    const cur = physicsRef.current?.headlightsOn ?? false;
    headlightManualRef.current = !cur;
  }, []);

  const repairCar = useCallback(() => {
    physicsRef.current?.repairAll();
    if (physicsRef.current) {
      setTelemetry(physicsRef.current.getTelemetry(sampledTrackRef.current.definition.totalLaps));
    }
  }, []);

  const handleResetTrackRubber = useCallback(() => {
    rubberFieldRef.current.reset();
    worldRef.current?.syncTrackRubber(rubberFieldRef.current);
    if (roomRef.current && roomRef.current.hostId === localPlayerIdRef.current) {
      sendWs({ type: 'room:resetRubber' });
    }
    if (physicsRef.current) {
      setTelemetry(physicsRef.current.getTelemetry(sampledTrackRef.current.definition.totalLaps));
    }
  }, [sendWs]);

  const handleSwapSingleWheel = useCallback((index: number) => {
    physicsRef.current?.swapWheel(index);
    if (physicsRef.current) {
      setTelemetry(physicsRef.current.getTelemetry(sampledTrackRef.current.definition.totalLaps));
    }
  }, []);

  const handleSwapAllWheels = useCallback(() => {
    physicsRef.current?.swapAllWheels();
    if (physicsRef.current) {
      setTelemetry(physicsRef.current.getTelemetry(sampledTrackRef.current.definition.totalLaps));
    }
  }, []);

  const toggleGhost = useCallback(() => {
    setGhostEnabled((prev) => {
      const next = !prev;
      ghostEnabledRef.current = next;
      if (!next) {
        worldRef.current?.updateGhostCar(null, false, 0, 0, 0);
        setGhostDeltaMs(null);
        setGhostWorldPos(null);
      }
      return next;
    });
  }, []);

  const handleClearGhost = useCallback(() => {
    clearGhostForTrack(sampledTrackRef.current.definition.id);
    activeGhostRef.current = null;
    setActiveGhost(null);
    setGhostDeltaMs(null);
    setGhostWorldPos(null);
    worldRef.current?.updateGhostCar(null, false, 0, 0, 0);
  }, []);

  const toggleAutoSteer = useCallback(() => {
    setAutoSteer((prev) => {
      const next = !prev;
      inputRef.current.autoSteer = next;
      if (physicsRef.current) {
        physicsRef.current.autoSteer = next;
        setTelemetry(physicsRef.current.getTelemetry(sampledTrackRef.current.definition.totalLaps));
      }
      return next;
    });
  }, []);

  const resetCar = useCallback(() => {
    const mySlot = roomRef.current
      ? Math.max(
          0,
          roomRef.current.players.findIndex((p) => p.id === localPlayerIdRef.current),
        )
      : 0;
    physicsRef.current?.resetOnTrack(sampledTrackRef.current, mySlot);
    recorderRef.current.reset();
    ghostRecorderRef.current.reset();
    setGhostDeltaMs(null);
    setGhostWorldPos(null);
    if (physicsRef.current) {
      setTelemetry(physicsRef.current.getTelemetry(sampledTrackRef.current.definition.totalLaps));
    }
  }, []);

  const handleSaveReplay = useCallback(
    (source: 'last-lap' | 'current', customName: string): SavedReplay | null => {
      const built = recorderRef.current.buildSavedReplay(
        source,
        customName,
        activeTrack,
        envRef.current,
        carSpec,
        carColor,
      );
      if (!built) return null;
      const updated = persistReplay(built);
      setSavedReplays(updated);
      return built;
    },
    [activeTrack, carColor, carSpec],
  );

  const startReplay = useCallback(
    (replay: SavedReplay) => {
      audioRef.current.unlock();
      if (phaseRef.current !== 'replay') {
        const returnPhase: GamePhase =
          phaseRef.current === 'playing' ? 'paused' : phaseRef.current;
        preReplaySnapshotRef.current = {
          returnPhase,
          track: activeTrack,
          env: { ...envRef.current },
          carColor,
        };
      }

      const repSampled = buildSampledTrack(replay.track);
      worldRef.current?.clearRemotePlayers();
      worldRef.current?.updateGhostCar(null, false, 0, 0, 0);
      worldRef.current?.buildTrackScene(repSampled);
      worldRef.current?.setEnvironment(replay.environment);
      worldRef.current?.setPlayerColor(replay.carColor);

      activeReplayRef.current = replay;
      setActiveReplay(replay);
      replayTimeMsRef.current = 0;
      setReplayTimeMs(0);
      setReplayFrame(replay.frames[0]);
      replayPlayingRef.current = true;
      setReplayPlaying(true);
      replaySpeedRef.current = 1;
      setReplaySpeed(1);
      replayCameraRef.current = 'trackside';
      setReplayCamera('trackside');
      worldRef.current?.setCameraMode('trackside');

      setShowReplayModal(false);
      setShowTrackEditor(false);
      setShowMultiplayer(false);
      phaseRef.current = 'replay';
      setPhase('replay');
    },
    [activeTrack, carColor],
  );

  const exitReplay = useCallback(() => {
    audioRef.current.updateContinuous(0, 0, false, false, 0, 0, 0);
    const snap = preReplaySnapshotRef.current;
    activeReplayRef.current = null;
    setActiveReplay(null);
    preReplaySnapshotRef.current = null;

    if (snap) {
      const restoredSampled = buildSampledTrack(snap.track);
      sampledTrackRef.current = restoredSampled;
      worldRef.current?.buildTrackScene(restoredSampled);
      worldRef.current?.setEnvironment(snap.env);
      worldRef.current?.setPlayerColor(snap.carColor);
      const nextPhase = snap.returnPhase;
      phaseRef.current = nextPhase;
      setPhase(nextPhase);
      worldRef.current?.setCameraMode(
        nextPhase === 'title' ? 'orbit' : cameraModeRef.current,
      );
    } else {
      phaseRef.current = 'title';
      setPhase('title');
      worldRef.current?.setCameraMode('orbit');
    }
  }, []);

  const selectReplayCamera = useCallback((mode: CameraMode) => {
    replayCameraRef.current = mode;
    setReplayCamera(mode);
    if (phaseRef.current === 'replay') {
      worldRef.current?.setCameraMode(mode);
    }
  }, []);

  const cycleReplayCamera = useCallback(() => {
    const idx = REPLAY_CAMERAS.findIndex((c) => c.id === replayCameraRef.current);
    const next = REPLAY_CAMERAS[(idx + 1) % REPLAY_CAMERAS.length].id;
    selectReplayCamera(next);
  }, [selectReplayCamera]);

  const toggleReplayPlay = useCallback(() => {
    audioRef.current.unlock();
    const rep = activeReplayRef.current;
    if (!rep) return;
    if (!replayPlayingRef.current && replayTimeMsRef.current >= rep.durationMs - 20) {
      replayTimeMsRef.current = 0;
      setReplayTimeMs(0);
    }
    const next = !replayPlayingRef.current;
    replayPlayingRef.current = next;
    setReplayPlaying(next);
  }, []);

  const seekReplay = useCallback((ms: number) => {
    const rep = activeReplayRef.current;
    if (!rep) return;
    const clamped = Math.max(0, Math.min(rep.durationMs, ms));
    replayTimeMsRef.current = clamped;
    setReplayTimeMs(clamped);
    setReplayFrame(sampleReplayAtTime(rep, clamped));
  }, []);

  const handleRequestShift = useCallback((gear: Gear) => {
    audioRef.current.unlock();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const clutchActive = inputRef.current.clutchHeld || clutchLatchedRef.current;
    physicsRef.current?.requestShift(gear, clutchActive);
    if (physicsRef.current) {
      setTelemetry(physicsRef.current.getTelemetry(sampledTrackRef.current.definition.totalLaps));
    }
  }, []);

  const handleShiftUp = useCallback(() => {
    audioRef.current.unlock();
    const clutchActive = inputRef.current.clutchHeld || clutchLatchedRef.current;
    physicsRef.current?.shiftUp(clutchActive);
    if (physicsRef.current) {
      setTelemetry(physicsRef.current.getTelemetry(sampledTrackRef.current.definition.totalLaps));
    }
  }, []);

  const handleShiftDown = useCallback(() => {
    audioRef.current.unlock();
    const clutchActive = inputRef.current.clutchHeld || clutchLatchedRef.current;
    physicsRef.current?.shiftDown(clutchActive);
    if (physicsRef.current) {
      setTelemetry(physicsRef.current.getTelemetry(sampledTrackRef.current.definition.totalLaps));
    }
  }, []);

  const handleSetClutchLatch = useCallback((latched: boolean) => {
    audioRef.current.unlock();
    clutchLatchedRef.current = latched;
    setClutchLatched(latched);
    inputRef.current.manualClutchOverride = latched ? 1 : null;
    if (physicsRef.current) {
      physicsRef.current.clutch = latched ? 1 : 0;
      setTelemetry(physicsRef.current.getTelemetry(sampledTrackRef.current.definition.totalLaps));
    }
  }, []);

  const handleCrankIgnition = useCallback(() => {
    audioRef.current.unlock();
    physicsRef.current?.crankIgnition();
  }, []);

  const handleVoiceCommand = useCallback((command: VoiceCommand) => {
    audioRef.current.unlock();
    const phys = physicsRef.current;
    if (!phys || phaseRef.current !== 'playing') return;
    const clutchActive =
      inputRef.current.clutchHeld || clutchLatchedRef.current || phys.clutch >= 0.62;
    if (command.type === 'shift_up') {
      phys.shiftUp(clutchActive);
    } else if (command.type === 'shift_down') {
      phys.shiftDown(clutchActive);
    } else if (command.type === 'ignition') {
      phys.crankIgnition();
    } else if (command.type === 'gear') {
      phys.requestShift(command.gear, clutchActive);
    }
    setTelemetry(phys.getTelemetry(sampledTrackRef.current.definition.totalLaps));
  }, []);

  const voice = useVoiceCommands({
    active:
      phase === 'playing' &&
      !showTrackEditor &&
      !showMultiplayer &&
      !showReplayModal &&
      !showWheelManager &&
      !showPortraitGuard,
    autoListen: clutchPressedActive || clutchLatched,
    onCommand: handleVoiceCommand,
  });

  const handlePedalOverride = useCallback(
    (pedal: 'clutch' | 'brake' | 'throttle', value: number | null) => {
      audioRef.current.unlock();
      if (pedal === 'clutch') {
        if (value === null) {
          if (!clutchLatchedRef.current) {
            inputRef.current.manualClutchOverride = null;
          }
          setClutchPressedActive(false);
        } else {
          inputRef.current.manualClutchOverride = value;
          setClutchPressedActive(value >= 0.35);
        }
      }
      if (pedal === 'brake') inputRef.current.manualBrakeOverride = value;
      if (pedal === 'throttle') inputRef.current.manualThrottleOverride = value;
    },
    [],
  );

  const handleTouchSteer = useCallback((dir: 'left' | 'right', active: boolean) => {
    audioRef.current.unlock();
    if (dir === 'left') touchControlsRef.current.steerLeft = active;
    if (dir === 'right') touchControlsRef.current.steerRight = active;
  }, []);

  const handleTouchHandbrake = useCallback((active: boolean) => {
    audioRef.current.unlock();
    touchControlsRef.current.handbrake = active;
  }, []);

  const handleEnvironmentChange = useCallback(
    (next: EnvironmentConfig) => {
      headlightManualRef.current = null; // Re-enable smart auto-headlights on condition change
      applyEnvironment(next);
      if (roomRef.current && roomRef.current.hostId === localPlayerIdRef.current) {
        sendWs({ type: 'room:updateEnvironment', environment: next });
      }
    },
    [applyEnvironment, sendWs],
  );

  // Keyboard Controls
  useEffect(() => {
    const clearHeld = () => {
      keyControlsRef.current = { steerLeft: false, steerRight: false, handbrake: false };
      touchControlsRef.current = { steerLeft: false, steerRight: false, handbrake: false };
      setClutchPressedActive(false);
      inputRef.current.throttle = false;
      inputRef.current.brake = false;
      inputRef.current.steerLeft = false;
      inputRef.current.steerRight = false;
      inputRef.current.clutchHeld = false;
      inputRef.current.handbrake = false;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) {
        return;
      }

      audioRef.current.unlock();

      if (phaseRef.current === 'title' && !showModalRef.current && e.code === 'Enter') {
        e.preventDefault();
        startDriving();
        return;
      }

      if (e.code === 'Escape') {
        e.preventDefault();
        if (showWheelManager) {
          setShowWheelManager(false);
          return;
        }
        if (showReplayModal) {
          setShowReplayModal(false);
          return;
        }
        if (showTrackEditor) {
          setShowTrackEditor(false);
          return;
        }
        if (showMultiplayer) {
          setShowMultiplayer(false);
          return;
        }
        if (phaseRef.current === 'replay') {
          exitReplay();
          return;
        }
        if (phaseRef.current === 'playing') {
          clearHeld();
          phaseRef.current = 'paused';
          setPhase('paused');
        } else if (phaseRef.current === 'paused') {
          phaseRef.current = 'playing';
          setPhase('playing');
        }
        return;
      }

      if (phaseRef.current === 'replay' && !showModalRef.current) {
        if (!e.repeat) {
          switch (e.code) {
            case 'Space':
              e.preventDefault();
              toggleReplayPlay();
              break;
            case 'KeyV':
              cycleReplayCamera();
              break;
            case 'ArrowLeft':
              e.preventDefault();
              seekReplay(replayTimeMsRef.current - 3000);
              break;
            case 'ArrowRight':
              e.preventDefault();
              seekReplay(replayTimeMsRef.current + 3000);
              break;
            case 'KeyM':
              toggleMute();
              break;
            case 'KeyH':
              setHudCollapsed((v) => !v);
              break;
          }
        }
        return;
      }

      if (phaseRef.current !== 'playing' || showModalRef.current) return;

      switch (e.code) {
        case 'KeyW':
        case 'ArrowUp':
          inputRef.current.throttle = true;
          break;
        case 'KeyS':
        case 'ArrowDown':
          inputRef.current.brake = true;
          break;
        case 'KeyA':
        case 'ArrowLeft':
          keyControlsRef.current.steerLeft = true;
          break;
        case 'KeyD':
        case 'ArrowRight':
          keyControlsRef.current.steerRight = true;
          break;
        case 'Space':
        case 'ShiftLeft':
        case 'KeyC':
          e.preventDefault();
          inputRef.current.clutchHeld = true;
          if (clutchLatchedRef.current) {
            clutchLatchedRef.current = false;
            setClutchLatched(false);
            inputRef.current.manualClutchOverride = null;
          }
          setClutchPressedActive(true);
          break;
        case 'KeyB':
          keyControlsRef.current.handbrake = true;
          break;
      }

      if (!e.repeat) {
        const phys = physicsRef.current;
        if (!phys) return;
        const clutchHeld = inputRef.current.clutchHeld;
        let shiftedOrCranked = false;
        switch (e.code) {
          case 'Digit1':
          case 'Numpad1':
            phys.requestShift('1', clutchHeld);
            shiftedOrCranked = true;
            break;
          case 'Digit2':
          case 'Numpad2':
            phys.requestShift('2', clutchHeld);
            shiftedOrCranked = true;
            break;
          case 'Digit3':
          case 'Numpad3':
            phys.requestShift('3', clutchHeld);
            shiftedOrCranked = true;
            break;
          case 'Digit4':
          case 'Numpad4':
            phys.requestShift('4', clutchHeld);
            shiftedOrCranked = true;
            break;
          case 'Digit5':
          case 'Numpad5':
            phys.requestShift('5', clutchHeld);
            shiftedOrCranked = true;
            break;
          case 'Digit6':
          case 'Numpad6':
            phys.requestShift('6', clutchHeld);
            shiftedOrCranked = true;
            break;
          case 'Digit7':
          case 'Numpad7':
            phys.requestShift('7', clutchHeld);
            shiftedOrCranked = true;
            break;
          case 'Digit8':
          case 'Numpad8':
            phys.requestShift('8', clutchHeld);
            shiftedOrCranked = true;
            break;
          case 'Digit9':
          case 'Numpad9':
            phys.requestShift('9', clutchHeld);
            shiftedOrCranked = true;
            break;
          case 'Digit0':
          case 'Numpad0':
            phys.requestShift('10', clutchHeld);
            shiftedOrCranked = true;
            break;
          case 'KeyN':
            phys.requestShift('N', clutchHeld);
            shiftedOrCranked = true;
            break;
          case 'KeyR':
          case 'Backquote':
            phys.requestShift('R', clutchHeld);
            shiftedOrCranked = true;
            break;
          case 'KeyE':
            phys.shiftUp(clutchHeld);
            shiftedOrCranked = true;
            break;
          case 'KeyQ':
            phys.shiftDown(clutchHeld);
            shiftedOrCranked = true;
            break;
          case 'KeyI':
            phys.crankIgnition();
            shiftedOrCranked = true;
            break;
          case 'KeyV':
            cycleCamera();
            break;
          case 'KeyM':
            toggleMute();
            break;
          case 'KeyL':
            toggleHeadlights();
            break;
          case 'KeyG':
            if (!roomRef.current) toggleGhost();
            break;
          case 'KeyT':
            toggleAutoSteer();
            break;
          case 'KeyK':
            voice.toggle();
            break;
          case 'KeyF':
            repairCar();
            break;
          case 'KeyH':
            setHudCollapsed((v) => !v);
            break;
          case 'Backspace':
            resetCar();
            break;
        }
        if (shiftedOrCranked) {
          setTelemetry(phys.getTelemetry(sampledTrackRef.current.definition.totalLaps));
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      switch (e.code) {
        case 'KeyW':
        case 'ArrowUp':
          inputRef.current.throttle = false;
          break;
        case 'KeyS':
        case 'ArrowDown':
          inputRef.current.brake = false;
          break;
        case 'KeyA':
        case 'ArrowLeft':
          keyControlsRef.current.steerLeft = false;
          break;
        case 'KeyD':
        case 'ArrowRight':
          keyControlsRef.current.steerRight = false;
          break;
        case 'Space':
        case 'ShiftLeft':
        case 'KeyC':
          inputRef.current.clutchHeld = false;
          setClutchPressedActive(false);
          break;
        case 'KeyB':
          keyControlsRef.current.handbrake = false;
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearHeld);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearHeld);
    };
  }, [
    cycleCamera,
    cycleReplayCamera,
    exitReplay,
    repairCar,
    resetCar,
    seekReplay,
    showMultiplayer,
    showReplayModal,
    showTrackEditor,
    showWheelManager,
    startDriving,
    toggleAutoSteer,
    toggleGhost,
    toggleHeadlights,
    toggleMute,
    toggleReplayPlay,
    voice.toggle,
  ]);

  const handleSaveCustomTrack = (track: TrackDefinition) => {
    const updated = saveCustomTrack(track);
    setSavedCustomTracks(updated);
    loadTrackIntoWorld(track, 0);
    if (room && localPlayerId && room.hostId === localPlayerId) {
      sendWs({ type: 'room:updateTrack', track });
    }
    setShowTrackEditor(false);
    startDriving();
  };

  const handleProfileChange = (name: string, color: string, spec: CarSpecId) => {
    setPlayerName(name);
    setCarColor(color);
    setCarSpec(spec);
    if (room) {
      sendWs({ type: 'room:updatePlayer', playerName: name, color, carSpec: spec });
    }
  };

  return (
    <div className="relative w-screen h-[100dvh] overflow-hidden bg-[#0B0D10]">
      {/* Isolated Full-Viewport 3D WebGL Canvas */}
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

      {/* TITLE SCREEN OVERLAY */}
      {phase === 'title' && (
        <div
          className={`pointer-events-none fixed inset-0 z-10 flex flex-col justify-between overflow-y-auto ${
            viewport.isCompactLandscape
              ? 'p-3 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))]'
              : viewport.isNarrowPortrait
                ? 'p-3'
                : 'p-6 sm:p-10 lg:p-12'
          }`}
        >
          <div
            className={`pointer-events-auto bg-[#0B0D10]/88 border border-white/12 rounded-xl shadow-2xl ${
              viewport.isCompactLandscape
                ? 'w-full max-w-3xl mx-auto my-auto p-3.5 grid grid-cols-[1.2fr_1fr] gap-3.5 items-center'
                : viewport.isNarrowPortrait
                  ? 'w-full max-w-md mx-auto my-auto p-4'
                  : 'max-w-md p-6'
            }`}
          >
            <div>
              <svg
                viewBox="0 0 360 66"
                className={
                  viewport.isCompactLandscape
                    ? 'w-48 h-auto'
                    : viewport.isNarrowPortrait
                      ? 'w-56 h-auto'
                      : 'w-72 h-auto'
                }
                aria-label="Apex Clutch Manual Car Simulator"
              >
                <rect x="0" y="8" width="5" height="46" fill="#F59E0B" />
                <text
                  x="16"
                  y="37"
                  fill="#F8FAFC"
                  fontFamily="Chakra Petch, sans-serif"
                  fontWeight="700"
                  fontSize="32"
                  letterSpacing="2.5"
                >
                  APEX CLUTCH
                </text>
                <text
                  x="18"
                  y="55"
                  fill="#94A3B8"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                  fontWeight="500"
                  fontSize="11.5"
                  letterSpacing="1.6"
                >
                  PURE MANUAL TRANSMISSION SIMULATOR
                </text>
              </svg>

              {!viewport.isCompactLandscape && (
                <p className="mt-3 text-sm text-zinc-300 leading-relaxed">
                  Full manual gearbox with clutch bite-point physics, dynamic weather grip, mechanical collision damage, custom circuits, and live multiplayer.
                </p>
              )}

              {/* Car, Track, Weather & Time Selectors */}
              <div className={`${viewport.isCompactLandscape ? 'mt-2 grid grid-cols-2 gap-1.5' : 'mt-4 grid grid-cols-2 gap-2.5'}`}>
                <div>
                  <label className="block text-[10px] sm:text-[11px] text-zinc-400 mb-0.5 sm:mb-1">
                    Manual Machine
                  </label>
                  <select
                    value={carSpec}
                    onChange={(e) => {
                      const id = e.target.value as CarSpecId;
                      setCarSpec(id);
                      setCarColor(CAR_SPECS[id].defaultColor);
                    }}
                    className={`w-full px-2 bg-[#141820] border border-white/15 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400 ${
                      viewport.isCompactLandscape ? 'py-1.5' : 'py-2 px-2.5'
                    }`}
                  >
                    {Object.values(CAR_SPECS).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] sm:text-[11px] text-zinc-400 mb-0.5 sm:mb-1">
                    Circuit
                  </label>
                  <select
                    value={activeTrack.id}
                    onChange={(e) => {
                      const found = [...PRESET_TRACKS, ...savedCustomTracks].find(
                        (t) => t.id === e.target.value,
                      );
                      if (found) loadTrackIntoWorld(found, 0);
                    }}
                    className={`w-full px-2 bg-[#141820] border border-white/15 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400 ${
                      viewport.isCompactLandscape ? 'py-1.5' : 'py-2 px-2.5'
                    }`}
                  >
                    {[...PRESET_TRACKS, ...savedCustomTracks].map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] sm:text-[11px] text-zinc-400 mb-0.5 sm:mb-1">
                    Weather
                  </label>
                  <select
                    value={environment.weather}
                    onChange={(e) =>
                      handleEnvironmentChange({
                        ...environment,
                        weather: e.target.value as WeatherCondition,
                      })
                    }
                    className={`w-full px-2 bg-[#141820] border border-white/15 rounded-lg text-xs text-white capitalize focus:outline-none focus:border-amber-400 ${
                      viewport.isCompactLandscape ? 'py-1.5' : 'py-2 px-2.5'
                    }`}
                  >
                    <option value="clear">Clear (Dry)</option>
                    <option value="fog">Dense Fog</option>
                    <option value="rain">Rain (Wet)</option>
                    <option value="storm">Thunderstorm</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] sm:text-[11px] text-zinc-400 mb-0.5 sm:mb-1">
                    Time of Day
                  </label>
                  <select
                    value={environment.dynamicCycle ? 'cycle' : environment.timeOfDay}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === 'cycle') {
                        handleEnvironmentChange({ ...environment, dynamicCycle: true });
                      } else {
                        handleEnvironmentChange({
                          ...environment,
                          timeOfDay: val as TimeOfDay,
                          dynamicCycle: false,
                        });
                      }
                    }}
                    className={`w-full px-2 bg-[#141820] border border-white/15 rounded-lg text-xs text-white capitalize focus:outline-none focus:border-amber-400 ${
                      viewport.isCompactLandscape ? 'py-1.5' : 'py-2 px-2.5'
                    }`}
                  >
                    <option value="dawn">Dawn</option>
                    <option value="midday">Midday</option>
                    <option value="dusk">Dusk</option>
                    <option value="night">Night</option>
                    <option value="cycle">Dynamic Cycle</option>
                  </select>
                </div>
              </div>

              <label
                className={`flex items-center justify-between px-3 bg-[#141820] border border-white/12 rounded-lg text-xs text-zinc-200 cursor-pointer ${
                  viewport.isCompactLandscape ? 'mt-2 py-1.5' : 'mt-3 py-2'
                }`}
              >
                <div>
                  <span className="font-semibold text-white">Auto-Steering Assist</span>
                  {!viewport.isCompactLandscape && (
                    <span className="text-[11px] text-zinc-400 ml-2">
                      (Focus on clutch &amp; manual gears)
                    </span>
                  )}
                </div>
                <input
                  type="checkbox"
                  checked={autoSteer}
                  onChange={toggleAutoSteer}
                  className="accent-emerald-400 cursor-pointer"
                />
              </label>
            </div>

            <div className={viewport.isCompactLandscape ? 'flex flex-col gap-2' : 'mt-3.5 flex flex-col gap-2.5'}>
              <button
                onClick={startDriving}
                className={`w-full flex items-center justify-center gap-2 px-5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-sm transition-colors cursor-pointer ${
                  viewport.isCompactLandscape ? 'py-2.5' : 'py-3'
                }`}
              >
                <Play className="w-4 h-4 fill-current" />
                Start Driving
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setShowTrackEditor(true)}
                  className={`flex items-center justify-center gap-1.5 px-2.5 rounded-lg bg-[#161B24] hover:bg-[#1E2531] border border-white/12 text-xs font-semibold text-zinc-100 transition-colors cursor-pointer ${
                    viewport.isCompactLandscape ? 'py-2' : 'py-2.5'
                  }`}
                >
                  <Wrench className="w-3.5 h-3.5 text-amber-400" />
                  Track Builder
                </button>
                <button
                  onClick={() => setShowMultiplayer(true)}
                  className={`flex items-center justify-center gap-1.5 px-2.5 rounded-lg bg-[#161B24] hover:bg-[#1E2531] border border-white/12 text-xs font-semibold text-zinc-100 transition-colors cursor-pointer ${
                    viewport.isCompactLandscape ? 'py-2' : 'py-2.5'
                  }`}
                >
                  <Users className="w-3.5 h-3.5 text-amber-400" />
                  Multiplayer
                </button>
                <button
                  onClick={() => setShowWheelManager(true)}
                  className={`flex items-center justify-center gap-1.5 px-2.5 rounded-lg bg-[#161B24] hover:bg-[#1E2531] border border-white/12 text-xs font-semibold text-zinc-100 transition-colors cursor-pointer ${
                    viewport.isCompactLandscape ? 'py-2' : 'py-2.5'
                  }`}
                >
                  <Disc3 className="w-3.5 h-3.5 text-amber-400" />
                  Wheel Manager
                </button>
                <button
                  onClick={() => setShowReplayModal(true)}
                  className={`flex items-center justify-center gap-1.5 px-2.5 rounded-lg bg-[#161B24] hover:bg-[#1E2531] border border-white/12 text-xs font-semibold text-zinc-100 transition-colors cursor-pointer ${
                    viewport.isCompactLandscape ? 'py-2' : 'py-2.5'
                  }`}
                >
                  <Film className="w-3.5 h-3.5 text-amber-400" />
                  Replays ({savedReplays.length})
                </button>
              </div>

              <PWAInstallButton compact={viewport.isCompactLandscape} className="w-full" />

              {viewport.isCompactLandscape && (
                <div className="flex items-center justify-between gap-2 pt-0.5 text-[10px] text-zinc-400">
                  <span>Touch Cockpit + Full Manual H-Gate</span>
                  <button
                    onClick={toggleMute}
                    className="p-1.5 rounded-lg bg-[#161B24] border border-white/12 text-zinc-200 hover:text-white cursor-pointer shrink-0"
                    title="Toggle Sound"
                  >
                    {muted ? (
                      <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>

          {!viewport.isCompactLandscape && (
            <div className="flex items-center justify-between gap-2.5 sm:gap-4 mt-2">
              <div className="pointer-events-auto bg-[#0B0D10]/85 border border-white/10 rounded-lg px-3 sm:px-4 py-1.5 sm:py-2 text-[11px] sm:text-xs text-zinc-300">
                {viewport.showTouchControls
                  ? 'Touch Steer · Drag Clutch/Brake/Gas · Tap 1–10 H-Gate · Voice [K]'
                  : 'WASD Steer/Gas · Space Clutch · 1–0 / N / R Shift · K Voice · I Ignition · F Repair · V Camera'}
              </div>
              <button
                onClick={toggleMute}
                className="pointer-events-auto p-2.5 rounded-lg bg-[#0B0D10]/85 border border-white/12 text-zinc-200 hover:text-white cursor-pointer shrink-0"
                title="Toggle Sound"
              >
                {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
          )}
        </div>
      )}

      {/* ACTIVE DRIVING HUD */}
      {phase === 'playing' && (
        <DrivingHud
          telemetry={telemetry}
          sampledTrack={sampledTrack}
          trackDef={activeTrack}
          environment={environment}
          cameraMode={cameraMode}
          muted={muted}
          hudCollapsed={hudCollapsed}
          room={room}
          localPlayerId={localPlayerId}
          projectedTags={projectedTags}
          onCycleCamera={cycleCamera}
          onToggleMute={toggleMute}
          onToggleHeadlights={toggleHeadlights}
          onToggleHudCollapsed={() => setHudCollapsed((v) => !v)}
          onChangeEnvironment={handleEnvironmentChange}
          onRepairCar={repairCar}
          onPauseMenu={() => {
            phaseRef.current = 'paused';
            setPhase('paused');
          }}
          onResetCar={resetCar}
          onRequestShift={handleRequestShift}
          onShiftUp={handleShiftUp}
          onShiftDown={handleShiftDown}
          onCrankIgnition={handleCrankIgnition}
          onPedalOverride={handlePedalOverride}
          clutchLatched={clutchLatched}
          onSetClutchLatch={handleSetClutchLatch}
          onTouchSteer={handleTouchSteer}
          onTouchHandbrake={handleTouchHandbrake}
          onOpenReplays={() => setShowReplayModal(true)}
          wheelAutoEnabled={wheelConfig.autoEnabled}
          onOpenWheelManager={() => setShowWheelManager(true)}
          onResetTrackRubber={handleResetTrackRubber}
          ghostEnabled={ghostEnabled}
          ghostLapMs={activeGhost?.lapTimeMs ?? null}
          ghostDeltaMs={ghostDeltaMs}
          ghostWorldPos={ghostWorldPos}
          ghostToast={ghostToast}
          onToggleGhost={toggleGhost}
          onClearGhost={handleClearGhost}
          autoSteer={autoSteer}
          onToggleAutoSteer={toggleAutoSteer}
          remoteMapBlips={remoteMapBlips}
          voiceSupported={voice.supported}
          voiceEnabled={voice.enabled}
          voiceAutoListening={voice.autoListening}
          voiceListening={voice.listening}
          voiceFeedback={voice.feedback}
          onToggleVoice={voice.toggle}
        />
      )}

      {/* REPLAY PLAYBACK HUD */}
      {phase === 'replay' && activeReplay && replayFrame && (
        <ReplayHud
          replay={activeReplay}
          frame={replayFrame}
          currentTimeMs={replayTimeMs}
          playing={replayPlaying}
          playbackSpeed={replaySpeed}
          cameraMode={replayCamera}
          muted={muted}
          hudCollapsed={hudCollapsed}
          onTogglePlay={toggleReplayPlay}
          onSeek={seekReplay}
          onChangeSpeed={(spd) => {
            replaySpeedRef.current = spd;
            setReplaySpeed(spd);
          }}
          onSelectCamera={selectReplayCamera}
          onToggleMute={toggleMute}
          onToggleHudCollapsed={() => setHudCollapsed((v) => !v)}
          onExitReplay={exitReplay}
        />
      )}

      {/* PAUSE / FINISH MODAL */}
      {(phase === 'paused' || phase === 'finished') && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-[#07090C]/88 p-3 sm:p-4">
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto bg-[#11151C] border border-white/15 rounded-xl p-4 sm:p-6 space-y-3.5 sm:space-y-5">
            <div className="flex items-center gap-3">
              {phase === 'finished' && <Trophy className="w-6 h-6 text-amber-400" />}
              <div>
                <h2 className="font-display text-2xl font-bold text-white">
                  {phase === 'finished' ? 'Checkered Flag' : 'Session Paused'}
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {activeTrack.name} · <span className="capitalize">{environment.weather}</span> ·{' '}
                  <span className="capitalize">{environment.timeOfDay}</span>
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 p-3.5 bg-[#0B0E14] border border-white/10 rounded-lg">
              <div>
                <div className="text-[11px] text-zinc-400">Best Lap</div>
                <div className="font-mono-num text-lg font-bold text-emerald-400">
                  {formatLapTime(telemetry.bestLapMs)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-400">Last Lap</div>
                <div className="font-mono-num text-lg font-bold text-white">
                  {formatLapTime(telemetry.lastLapMs)}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                onClick={() => {
                  if (phase === 'finished') resetCar();
                  startDriving();
                }}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-sm cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                {phase === 'finished' ? 'Drive Another Session' : 'Resume Driving'}
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={() => {
                    resetCar();
                    startDriving();
                  }}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#161B24] hover:bg-[#1E2531] border border-white/12 text-xs font-medium text-zinc-200 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restart Grid
                </button>
                <button
                  onClick={() => {
                    repairCar();
                    startDriving();
                  }}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#161B24] hover:bg-[#1E2531] border border-white/12 text-xs font-medium text-zinc-200 cursor-pointer"
                >
                  <Wrench className="w-3.5 h-3.5 text-emerald-400" />
                  Pit Repair
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={() => setShowTrackEditor(true)}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#161B24] hover:bg-[#1E2531] border border-white/12 text-xs font-medium text-zinc-200 cursor-pointer"
                >
                  <Wrench className="w-3.5 h-3.5 text-amber-400" />
                  Track Builder
                </button>
                <button
                  onClick={() => setShowMultiplayer(true)}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#161B24] hover:bg-[#1E2531] border border-white/12 text-xs font-medium text-zinc-200 cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5 text-amber-400" />
                  Multiplayer
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={() => setShowWheelManager(true)}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg bg-[#161B24] hover:bg-[#1E2531] border border-white/12 text-xs font-semibold text-zinc-100 cursor-pointer"
                >
                  <Disc3 className="w-3.5 h-3.5 text-amber-400" />
                  Wheel Manager
                </button>
                <button
                  onClick={() => setShowReplayModal(true)}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-xs font-semibold text-amber-300 cursor-pointer"
                >
                  <Film className="w-3.5 h-3.5" />
                  Replays
                </button>
              </div>

              <PWAInstallButton variant="subtle" className="w-full" />

              <button
                onClick={() => {
                  phaseRef.current = 'title';
                  setPhase('title');
                }}
                className="w-full py-2 px-3 rounded-lg bg-white/8 hover:bg-white/15 text-xs font-medium text-zinc-300 cursor-pointer"
              >
                Title Screen
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CUSTOM TRACK EDITOR MODAL */}
      {showTrackEditor && (
        <TrackEditorModal
          initialTrack={activeTrack}
          savedTracks={savedCustomTracks}
          onClose={() => setShowTrackEditor(false)}
          onSaveAndDrive={handleSaveCustomTrack}
          onSelectTrack={(t) => loadTrackIntoWorld(t, 0)}
          onDeleteTrack={(id) => setSavedCustomTracks(deleteCustomTrack(id))}
        />
      )}

      {/* MULTIPLAYER LOBBY MODAL */}
      {showMultiplayer && (
        <MultiplayerModal
          wsConnected={wsConnected}
          room={room}
          localPlayerId={localPlayerId}
          errorMsg={mpError}
          playerName={playerName}
          carColor={carColor}
          carSpec={carSpec}
          activeTrack={activeTrack}
          savedCustomTracks={savedCustomTracks}
          onChangeProfile={handleProfileChange}
          onCreateRoom={(roomName) => {
            sendWs({
              type: 'room:create',
              roomName,
              playerName,
              color: carColor,
              carSpec,
              track: activeTrack,
              environment,
            });
          }}
          onJoinRoom={(code) => {
            sendWs({
              type: 'room:join',
              code,
              playerName,
              color: carColor,
              carSpec,
            });
          }}
          onLeaveRoom={() => sendWs({ type: 'room:leave' })}
          onToggleReady={() => {
            const me = room?.players.find((p) => p.id === localPlayerId);
            sendWs({ type: 'room:updatePlayer', ready: !me?.ready });
          }}
          onSelectRoomTrack={(track) => sendWs({ type: 'room:updateTrack', track })}
          onSelectRoomEnvironment={handleEnvironmentChange}
          onStartRace={() => sendWs({ type: 'room:startRace' })}
          onClose={() => setShowMultiplayer(false)}
        />
      )}

      {/* TELEMETRY REPLAY MODAL */}
      {showReplayModal && (
        <ReplayModal
          savedReplays={savedReplays}
          hasLastLap={recorderRef.current.hasLastCompletedLap()}
          lastLapTimeMs={recorderRef.current.getLastCompletedLapTimeMs()}
          currentFrameCount={recorderRef.current.getCurrentFrameCount()}
          currentTrackName={activeTrack.name}
          onSaveReplay={handleSaveReplay}
          onWatchReplay={startReplay}
          onDeleteReplay={(id) => setSavedReplays(deleteSavedReplay(id))}
          onClose={() => setShowReplayModal(false)}
        />
      )}

      {/* AUTO WHEEL MANAGER MODAL */}
      {showWheelManager && (
        <WheelManagerModal
          config={wheelConfig}
          wheels={telemetry.wheels}
          weather={environment.weather}
          onChangeConfig={setWheelConfig}
          onSwapSingleWheel={handleSwapSingleWheel}
          onSwapAllWheels={handleSwapAllWheels}
          onClose={() => setShowWheelManager(false)}
        />
      )}

      {/* MOBILE PORTRAIT ORIENTATION PROMPT (Landscape Recommended, Optional Portrait Cockpit) */}
      {showPortraitGuard && (
        <LandscapeGuard onContinuePortrait={() => setAllowPortrait(true)} />
      )}

      {/* OFFLINE CONNECTIVITY INDICATOR */}
      <OfflineIndicator />
    </div>
  );
}
