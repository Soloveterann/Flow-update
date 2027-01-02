import {useCallback, useLayoutEffect, useRef} from 'react';
import {Repeat} from 'lucide-react';
import {useIosWheelPhysics} from '../../hooks/useIosWheelPhysics';
import {useHapticEnabled} from '../../state/HapticContext';

export interface CycleRepsWheelProps {
  cycleReps: number;
  targetReps: number;
  onSelectMultiple: (reps: number) => void;
}

const ITEM_HEIGHT = 34;
const CYLINDER_RADIUS = 84;
const ANGLE_STEP_DEG = 22;

function applyItemTransform(el: HTMLDivElement, delta: number) {
  const absDelta = Math.abs(delta);
  if (absDelta > 4.2) {
    el.style.visibility = 'hidden';
    el.style.opacity = '0';
    return;
  }
  const angleDeg = -delta * ANGLE_STEP_DEG;
  const angleRad = (angleDeg * Math.PI) / 180;
  const yPx = Math.sin(-angleRad) * CYLINDER_RADIUS;
  const zPx = (Math.cos(angleRad) - 1) * CYLINDER_RADIUS;
  const opacity = Math.max(0, 1 - absDelta * 0.29);
  const scale = Math.max(0.76, 1 - absDelta * 0.065);
  const isSelected = absDelta < 0.44;
  el.style.visibility = 'visible';
  el.style.transform = `translate3d(0, calc(-50% + ${yPx.toFixed(2)}px), ${zPx.toFixed(2)}px) rotateX(${angleDeg.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
  el.style.opacity = opacity.toFixed(3);
  el.classList.toggle('is-selected', isSelected);
  el.setAttribute('aria-hidden', String(!isSelected));
}

/**
 * Apple iOS UIPickerView-style 3D cylindrical drum for Drill cycle multiples.
 * Keeps the bold "Reps" header and icon tucked inside the drum so the wheel
 * box aligns flush with the neighboring Play and Restart buttons.
 */
export function CycleRepsWheel({
  cycleReps,
  targetReps,
  onSelectMultiple,
}: CycleRepsWheelProps) {
  const hapticsOn = useHapticEnabled();
  const safeCycle = Math.max(1, cycleReps);
  const currentMult = Math.max(1, Math.round(targetReps / safeCycle));
  const itemRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  const handleChangeMult = useCallback(
    (nextMult: number) => {
      onSelectMultiple(Math.max(1, nextMult) * safeCycle);
    },
    [onSelectMultiple, safeCycle],
  );

  const handleVisualFrame = useCallback((pos: number) => {
    itemRefs.current.forEach((el, mult) => {
      applyItemTransform(el, mult - pos);
    });
  }, []);

  const wheel = useIosWheelPhysics({
    value: currentMult,
    min: 1,
    max: null,
    itemHeight: ITEM_HEIGHT,
    onChange: handleChangeMult,
    hapticsOn,
    liveChange: true,
    tapDeadbandPx: 14,
    enableStepTap: true,
    onVisualFrame: handleVisualFrame,
  });

  const centerIdx = Math.max(1, Math.round(wheel.visualPos));
  const visibleMults: number[] = [];
  for (let offset = -4; offset <= 4; offset += 1) {
    const candidate = centerIdx + offset;
    if (candidate >= 1) visibleMults.push(candidate);
  }

  useLayoutEffect(() => {
    handleVisualFrame(wheel.visualPosRef.current);
  }, [centerIdx, safeCycle, handleVisualFrame, wheel.visualPosRef]);

  return (
    <div
      role="spinbutton"
      tabIndex={0}
      aria-label="Target reps per set in cycle multiples. Flick, drag, scroll, or tap top or bottom half."
      aria-valuemin={safeCycle}
      aria-valuenow={currentMult * safeCycle}
      aria-valuetext={`${currentMult}× cycle, ${currentMult * safeCycle} reps`}
      onPointerDown={wheel.handlePointerDown}
      onPointerMove={wheel.handlePointerMove}
      onPointerUp={wheel.handlePointerUp}
      onPointerCancel={wheel.handlePointerCancel}
      onWheel={wheel.handleWheel}
      onKeyDown={ev => wheel.handleKeyDown(ev, false)}
      className={`ios-drum reps-wheel shrink-0 h-full ${wheel.isDragging ? 'is-dragging' : ''}`}
    >
      <div className="ios-drum-header" aria-hidden="true">
        <Repeat className="w-3.5 h-3.5 t-accent shrink-0 stroke-[2.5]" />
        <span className="text-[11.5px] font-extrabold tracking-tight t-text leading-none">Reps</span>
      </div>
      <div className="ios-drum-lens" aria-hidden="true" />
      <div className="ios-drum-stage">
        {visibleMults.map(mult => (
          <div
            key={mult}
            ref={el => {
              if (el) {
                itemRefs.current.set(mult, el);
                applyItemTransform(el, mult - wheel.visualPosRef.current);
              } else {
                itemRefs.current.delete(mult);
              }
            }}
            aria-hidden={mult !== centerIdx}
            className={`ios-drum-item ${mult === centerIdx ? 'is-selected' : ''}`}
          >
            <span className="tabular-nums">{mult}×</span>
            <span className="opacity-40" aria-hidden="true">·</span>
            <span className="tabular-nums">{mult * safeCycle}</span>
          </div>
        ))}
      </div>
      <div className="ios-drum-fade-top" aria-hidden="true" />
      <div className="ios-drum-fade-bot" aria-hidden="true" />
    </div>
  );
}
