import {useMemo} from 'react';
import type {LearnStatus} from '../../types';
import {
  buildFibonacciSphere,
  projectTesseractVertex,
  TESSERACT_EDGES,
  TESSERACT_VERTICES,
} from './tesseractMath';

export interface Core4DFallbackProps {
  statuses: LearnStatus[];
  className?: string;
}

/** Static, theme-aware inline SVG tesseract used when WebGL is unavailable or loading. */
export function Core4DFallback({statuses, className = ''}: Core4DFallbackProps) {
  const {nodes, edges, caseDots} = useMemo(() => {
    const tmp = {x: 0, y: 0, z: 0, wDepth: 0.5};
    const projected = TESSERACT_VERTICES.map(v => {
      projectTesseractVertex(v, 0.58, 0.42, 0.24, 3.15, 36, tmp);
      return {x: 160 + tmp.x, y: 160 + tmp.y, z: tmp.z, wDepth: tmp.wDepth};
    });
    const edgeList = TESSERACT_EDGES.map(([a, b], idx) => ({
      id: idx,
      p1: projected[a],
      p2: projected[b],
      depth: (projected[a].wDepth + projected[b].wDepth) * 0.5,
    }));
    const sphere = buildFibonacciSphere(41).map((pt, idx) => ({
      id: idx,
      x: 160 + pt.x * 114,
      y: 160 + pt.y * 114 * 0.96,
      z: pt.z,
      status: statuses[idx] || 'Not Learned',
    }));
    return {nodes: projected, edges: edgeList, caseDots: sphere};
  }, [statuses]);

  return (
    <svg
      viewBox="0 0 320 320"
      className={`w-full h-full select-none ${className}`}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="f2l-core4d-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--t-accent)" stopOpacity="0.28" />
          <stop offset="52%" stopColor="var(--t-accent)" stopOpacity="0.08" />
          <stop offset="100%" stopColor="var(--t-accent)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="160" cy="160" r="142" fill="url(#f2l-core4d-glow)" />
      <ellipse
        cx="160"
        cy="160"
        rx="128"
        ry="48"
        transform="rotate(-18 160 160)"
        fill="none"
        stroke="var(--t-accent)"
        strokeOpacity="0.26"
        strokeWidth="1"
      />
      <ellipse
        cx="160"
        cy="160"
        rx="116"
        ry="58"
        transform="rotate(24 160 160)"
        fill="none"
        stroke="var(--t-accent)"
        strokeOpacity="0.18"
        strokeWidth="1"
      />
      {edges.map(e => (
        <line
          key={e.id}
          x1={e.p1.x}
          y1={e.p1.y}
          x2={e.p2.x}
          y2={e.p2.y}
          stroke="var(--t-accent)"
          strokeWidth={e.depth > 0.55 ? 1.5 : 0.9}
          strokeOpacity={0.28 + e.depth * 0.58}
        />
      ))}
      {nodes.map((n, idx) => (
        <circle
          key={idx}
          cx={n.x}
          cy={n.y}
          r={1.7 + n.wDepth * 1.4}
          fill="var(--t-accent)"
          fillOpacity={0.45 + n.wDepth * 0.5}
        />
      ))}
      {caseDots.map(dot => {
        const isLearned = dot.status === 'Learned';
        const isLearning = dot.status === 'Learning';
        const color = isLearned
          ? 'var(--st-learned-line)'
          : isLearning
            ? 'var(--st-learning-line)'
            : 'var(--st-not-learned-line)';
        const baseOpacity = isLearned ? 0.95 : isLearning ? 0.8 : 0.34;
        const depthFade = 0.55 + (dot.z + 1) * 0.225;
        return (
          <circle
            key={dot.id}
            cx={dot.x}
            cy={dot.y}
            r={isLearned ? 3.2 : isLearning ? 2.6 : 1.7}
            fill={color}
            fillOpacity={Math.min(1, baseOpacity * depthFade)}
          />
        );
      })}
    </svg>
  );
}
