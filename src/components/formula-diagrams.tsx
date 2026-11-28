/**
 * Diagrams for the formula sheets.
 *
 * Plain inline SVG rather than a LaTeX drawing package: KaTeX typesets maths
 * only — TikZ and `picture` both fail to parse — and a diagramming library
 * would mean a new dependency plus image hosting. Inline SVG needs neither,
 * scales without blurring and prints as sharp vector line art.
 *
 * Conventions every diagram follows:
 *  - Stroke and text use `currentColor`, so a diagram inherits the surrounding
 *    text colour and therefore works in light mode, dark mode and print
 *    (where the print layer forces black) with no per-theme overrides.
 *  - `vector-effect="non-scaling-stroke"` keeps hairlines crisp at print DPI.
 *  - No fills except faint `currentColor` washes at low opacity, so a diagram
 *    costs almost no ink.
 *  - A viewBox plus `w-full h-auto` lets each diagram shrink into a narrow
 *    print column without clipping.
 */

interface DiagramProps {
  className?: string;
}

const SVG_BASE = 'w-full h-auto max-w-[190px] text-current';

function Svg({
  viewBox,
  children,
  className = '',
  label,
}: {
  viewBox: string;
  children: React.ReactNode;
  className?: string;
  label: string;
}) {
  return (
    <svg
      viewBox={viewBox}
      className={`${SVG_BASE} ${className}`}
      role="img"
      aria-label={label}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      vectorEffect="non-scaling-stroke"
    >
      {children}
    </svg>
  );
}

/** Shared text style — italic serif to match the maths, sized for small render. */
const LBL = {
  fill: 'currentColor',
  stroke: 'none',
  fontSize: 11,
  fontStyle: 'italic',
  fontFamily: 'KaTeX_Math, Times New Roman, serif',
} as const;

export function RightTriangle({ className }: DiagramProps) {
  return (
    <Svg viewBox="0 0 160 110" className={className} label="Right-angled triangle with base b, height h and hypotenuse c">
      <path d="M20 90 L140 90 L140 20 Z" />
      {/* Right-angle marker at the square corner. */}
      <path d="M128 90 L128 78 L140 78" strokeWidth={1} />
      <text x={75} y={104} {...LBL}>b</text>
      <text x={146} y={58} {...LBL}>h</text>
      <text x={72} y={50} {...LBL}>c</text>
    </Svg>
  );
}

export function Triangle({ className }: DiagramProps) {
  return (
    <Svg viewBox="0 0 160 110" className={className} label="Triangle with sides a, b, c and base b with height h">
      <path d="M15 90 L145 90 L100 20 Z" />
      {/* Altitude from the apex to the base. */}
      <path d="M100 20 L100 90" strokeDasharray="4 3" strokeWidth={1} />
      <path d="M100 82 L92 82 L92 90" strokeWidth={1} />
      <text x={72} y={104} {...LBL}>b</text>
      <text x={105} y={60} {...LBL}>h</text>
      <text x={44} y={50} {...LBL}>c</text>
      <text x={128} y={52} {...LBL}>a</text>
    </Svg>
  );
}

export function Circle({ className }: DiagramProps) {
  return (
    <Svg viewBox="0 0 160 130" className={className} label="Circle with radius r and diameter d">
      <circle cx={80} cy={65} r={48} />
      <circle cx={80} cy={65} r={1.6} fill="currentColor" />
      {/* Radius to the right, diameter across. */}
      <path d="M80 65 L128 65" />
      <path d="M32 65 L128 65" strokeDasharray="4 3" strokeWidth={1} />
      <text x={100} y={60} {...LBL}>r</text>
      <text x={52} y={60} {...LBL}>d</text>
    </Svg>
  );
}

export function Rectangle({ className }: DiagramProps) {
  return (
    <Svg viewBox="0 0 160 110" className={className} label="Rectangle with length l and breadth b">
      <rect x={20} y={22} width={120} height={66} />
      <text x={75} y={102} {...LBL}>l</text>
      <text x={146} y={60} {...LBL}>b</text>
    </Svg>
  );
}

export function Trapezium({ className }: DiagramProps) {
  return (
    <Svg viewBox="0 0 160 110" className={className} label="Trapezium with parallel sides a and b and height h">
      <path d="M20 90 L140 90 L112 24 L48 24 Z" />
      <path d="M48 24 L48 90" strokeDasharray="4 3" strokeWidth={1} />
      <path d="M48 82 L56 82 L56 90" strokeWidth={1} />
      <text x={76} y={18} {...LBL}>a</text>
      <text x={76} y={104} {...LBL}>b</text>
      <text x={54} y={60} {...LBL}>h</text>
    </Svg>
  );
}

export function Parallelogram({ className }: DiagramProps) {
  return (
    <Svg viewBox="0 0 160 110" className={className} label="Parallelogram with base b and height h">
      <path d="M15 90 L110 90 L145 26 L50 26 Z" />
      <path d="M50 26 L50 90" strokeDasharray="4 3" strokeWidth={1} />
      <path d="M50 82 L58 82 L58 90" strokeWidth={1} />
      <text x={68} y={104} {...LBL}>b</text>
      <text x={56} y={60} {...LBL}>h</text>
    </Svg>
  );
}

export function Sphere({ className }: DiagramProps) {
  return (
    <Svg viewBox="0 0 160 130" className={className} label="Sphere of radius r">
      <circle cx={80} cy={65} r={48} />
      {/* Equator ellipse gives the ball its solid read. */}
      <ellipse cx={80} cy={65} rx={48} ry={16} strokeDasharray="4 3" strokeWidth={1} />
      <path d="M80 65 L128 65" />
      <circle cx={80} cy={65} r={1.6} fill="currentColor" />
      <text x={100} y={60} {...LBL}>r</text>
    </Svg>
  );
}

export function Cylinder({ className }: DiagramProps) {
  return (
    <Svg viewBox="0 0 140 140" className={className} label="Cylinder of radius r and height h">
      <ellipse cx={70} cy={28} rx={42} ry={14} />
      <path d="M28 28 L28 108" />
      <path d="M112 28 L112 108" />
      <path d="M28 108 A42 14 0 0 0 112 108" />
      <path d="M28 108 A42 14 0 0 1 112 108" strokeDasharray="4 3" strokeWidth={1} />
      <path d="M70 28 L112 28" strokeWidth={1} />
      <text x={86} y={24} {...LBL}>r</text>
      <text x={118} y={72} {...LBL}>h</text>
    </Svg>
  );
}

export function Cone({ className }: DiagramProps) {
  return (
    <Svg viewBox="0 0 140 140" className={className} label="Cone of radius r, height h and slant height l">
      <path d="M70 18 L28 106" />
      <path d="M70 18 L112 106" />
      <ellipse cx={70} cy={106} rx={42} ry={14} />
      {/* Vertical axis and base radius. */}
      <path d="M70 18 L70 106" strokeDasharray="4 3" strokeWidth={1} />
      <path d="M70 106 L112 106" strokeWidth={1} />
      <path d="M70 98 L78 98 L78 106" strokeWidth={1} />
      <text x={58} y={70} {...LBL}>h</text>
      <text x={90} y={120} {...LBL}>r</text>
      <text x={96} y={62} {...LBL}>l</text>
    </Svg>
  );
}

export function Cuboid({ className }: DiagramProps) {
  return (
    <Svg viewBox="0 0 160 130" className={className} label="Cuboid of length l, breadth b and height h">
      <rect x={20} y={40} width={90} height={62} />
      <path d="M20 40 L48 18 L138 18 L110 40" />
      <path d="M138 18 L138 80 L110 102" />
      <path d="M48 18 L48 80 L138 80" strokeDasharray="4 3" strokeWidth={1} />
      <path d="M20 102 L48 80" strokeDasharray="4 3" strokeWidth={1} />
      <text x={60} y={116} {...LBL}>l</text>
      <text x={4} y={74} {...LBL}>h</text>
      <text x={126} y={38} {...LBL}>b</text>
    </Svg>
  );
}

export function CircleChord({ className }: DiagramProps) {
  return (
    <Svg viewBox="0 0 160 130" className={className} label="Circle with a chord and the perpendicular from the centre bisecting it">
      <circle cx={80} cy={65} r={48} />
      <circle cx={80} cy={65} r={1.6} fill="currentColor" />
      {/* Chord plus the perpendicular from the centre, which bisects it. */}
      <path d="M42 94 L118 94" />
      <path d="M80 65 L80 94" strokeDasharray="4 3" strokeWidth={1} />
      <path d="M80 86 L88 86 L88 94" strokeWidth={1} />
      <text x={70} y={58} {...LBL}>O</text>
      <text x={34} y={90} {...LBL}>A</text>
      <text x={122} y={90} {...LBL}>B</text>
    </Svg>
  );
}

export function InscribedAngle({ className }: DiagramProps) {
  return (
    <Svg viewBox="0 0 160 130" className={className} label="Angle at the centre is twice the angle at the circumference on the same arc">
      <circle cx={80} cy={65} r={48} />
      <circle cx={80} cy={65} r={1.6} fill="currentColor" />
      {/* Arc AB subtends an angle at the centre O and at the point P. */}
      <path d="M44 96 L80 65 L116 96" />
      <path d="M44 96 L80 17 L116 96" strokeWidth={1} />
      <text x={70} y={78} {...LBL}>O</text>
      <text x={74} y={14} {...LBL}>P</text>
      <text x={34} y={104} {...LBL}>A</text>
      <text x={120} y={104} {...LBL}>B</text>
    </Svg>
  );
}

/** Diagram registry — a formula references one by key. */
export const DIAGRAMS = {
  rightTriangle: RightTriangle,
  triangle: Triangle,
  circle: Circle,
  rectangle: Rectangle,
  trapezium: Trapezium,
  parallelogram: Parallelogram,
  sphere: Sphere,
  cylinder: Cylinder,
  cone: Cone,
  cuboid: Cuboid,
  circleChord: CircleChord,
  inscribedAngle: InscribedAngle,
} as const;

export type DiagramKey = keyof typeof DIAGRAMS;
