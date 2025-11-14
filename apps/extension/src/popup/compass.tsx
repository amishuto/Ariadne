import type { FC } from 'react';
import type { Position } from '@context-compass/engine';

type CompassProps = {
  position: Position | null;
};

export const Compass: FC<CompassProps> = ({ position }) => {
  const size = 220;
  const radius = size / 2 - 20;
  const hue = position ? 120 * position.evidence : 200;
  const angle = (position?.diversity ?? 0.5) * 360;
  const point = polar(angle, (position?.recency ?? 0.5) * radius, size / 2);
  return (
    <svg width={size} height={size} role="img" aria-label="現在地コンパス">
      <circle cx={size / 2} cy={size / 2} r={radius} fill="#0b1220" stroke="#1e293b" />
      {[0, 60, 120, 180, 240, 300].map((deg) => (
        <line key={deg} x1={size / 2} y1={size / 2} x2={polar(deg, radius, size / 2).x} y2={polar(deg, radius, size / 2).y} stroke="#1f2937" strokeDasharray="2 4" />
      ))}
      <circle cx={point.x} cy={point.y} r={10} fill={`hsl(${hue},70%,60%)`} />
      <text x={point.x + 12} y={point.y} fill="#cbd5f5" fontSize={12}>
        {position?.topic ?? 'n/a'} / {position?.stance ?? 'neutral'}
      </text>
    </svg>
  );
};

function polar(angle: number, radius: number, center: number) {
  const rad = ((angle - 90) * Math.PI) / 180;
  return {
    x: center + radius * Math.cos(rad),
    y: center + radius * Math.sin(rad)
  };
}
