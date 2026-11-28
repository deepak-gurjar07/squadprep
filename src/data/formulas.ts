import type { ExamType } from '@/types/exam';
import type { DiagramKey } from '@/components/formula-diagrams';

/**
 * Formula sheets, authored per exam.
 *
 * Deliberately static rather than DB-backed: this content is authored by one
 * person, changes rarely, and is the whole payload of an SEO + print page —
 * shipping it in the bundle means it renders with no fetch, no spinner and no
 * empty-state flash, and prints reliably because the full sheet is always in
 * the DOM.
 *
 * The shape is intentionally flat and column-like so that moving to a table
 * later is an insert script plus swapping the import for a hook, with no
 * component changes.
 *
 * `latex` holds the formula body only, without $ delimiters — the page wraps
 * it for display. Topic strings match the blueprint topics in
 * exam-templates.ts so a formula lines up with practice on that topic.
 */
export interface Formula {
  /** Stable, human-readable id. Unique within an exam. */
  id: string;
  /** Blueprint topic, e.g. 'Algebra' — must match exam-templates.ts. */
  topic: string;
  /** Grouping within a topic, e.g. 'Quadratic Equations'. */
  subtopic: string;
  /** What the formula is called or what it computes. */
  name: string;
  /** LaTeX body, no surrounding $ delimiters. */
  latex: string;
  /** Optional condition or caveat, e.g. a validity constraint. */
  note?: string;
  /** Optional labelled figure, keyed into the diagram registry. */
  diagram?: DiagramKey;
}

export interface FormulaSheet {
  exam: ExamType;
  /** Paper/subject this sheet covers, e.g. 'Elementary Mathematics'. */
  subject: string;
  title: string;
  description: string;
  formulas: Formula[];
}

const CDS_MATHS: Formula[] = [
  // ---- Algebra · Algebraic Identities ----
  {
    id: 'cds-alg-sum-sq',
    topic: 'Algebra',
    subtopic: 'Algebraic Identities',
    name: 'Square of a sum',
    latex: '(a+b)^2 = a^2 + 2ab + b^2',
  },
  {
    id: 'cds-alg-diff-sq',
    topic: 'Algebra',
    subtopic: 'Algebraic Identities',
    name: 'Square of a difference',
    latex: '(a-b)^2 = a^2 - 2ab + b^2',
  },
  {
    id: 'cds-alg-diff-of-squares',
    topic: 'Algebra',
    subtopic: 'Algebraic Identities',
    name: 'Difference of squares',
    latex: 'a^2 - b^2 = (a+b)(a-b)',
  },
  {
    id: 'cds-alg-sum-sq-three',
    topic: 'Algebra',
    subtopic: 'Algebraic Identities',
    name: 'Square of a trinomial',
    latex: '(a+b+c)^2 = a^2+b^2+c^2+2(ab+bc+ca)',
  },
  {
    id: 'cds-alg-cube-sum',
    topic: 'Algebra',
    subtopic: 'Algebraic Identities',
    name: 'Cube of a sum',
    latex: '(a+b)^3 = a^3 + b^3 + 3ab(a+b)',
  },
  {
    id: 'cds-alg-cube-diff',
    topic: 'Algebra',
    subtopic: 'Algebraic Identities',
    name: 'Cube of a difference',
    latex: '(a-b)^3 = a^3 - b^3 - 3ab(a-b)',
  },
  {
    id: 'cds-alg-sum-cubes',
    topic: 'Algebra',
    subtopic: 'Algebraic Identities',
    name: 'Sum of cubes',
    latex: 'a^3 + b^3 = (a+b)(a^2 - ab + b^2)',
  },
  {
    id: 'cds-alg-diff-cubes',
    topic: 'Algebra',
    subtopic: 'Algebraic Identities',
    name: 'Difference of cubes',
    latex: 'a^3 - b^3 = (a-b)(a^2 + ab + b^2)',
  },
  {
    id: 'cds-alg-three-cubes',
    topic: 'Algebra',
    subtopic: 'Algebraic Identities',
    name: 'Sum of three cubes',
    latex: 'a^3+b^3+c^3-3abc = (a+b+c)(a^2+b^2+c^2-ab-bc-ca)',
    note: 'If $a+b+c=0$, then $a^3+b^3+c^3 = 3abc$.',
  },

  // ---- Algebra · Quadratic Equations ----
  {
    id: 'cds-alg-quad-roots',
    topic: 'Algebra',
    subtopic: 'Quadratic Equations',
    name: 'Quadratic formula',
    latex: 'x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}',
    note: 'For $ax^2+bx+c=0$, $a \\neq 0$.',
  },
  {
    id: 'cds-alg-quad-discriminant',
    topic: 'Algebra',
    subtopic: 'Quadratic Equations',
    name: 'Discriminant',
    latex: 'D = b^2 - 4ac',
    note: '$D>0$: real and distinct. $D=0$: real and equal. $D<0$: complex conjugates.',
  },
  {
    id: 'cds-alg-quad-sum-roots',
    topic: 'Algebra',
    subtopic: 'Quadratic Equations',
    name: 'Sum of roots',
    latex: '\\alpha + \\beta = -\\frac{b}{a}',
  },
  {
    id: 'cds-alg-quad-product-roots',
    topic: 'Algebra',
    subtopic: 'Quadratic Equations',
    name: 'Product of roots',
    latex: '\\alpha\\beta = \\frac{c}{a}',
  },
  {
    id: 'cds-alg-quad-reconstruct',
    topic: 'Algebra',
    subtopic: 'Quadratic Equations',
    name: 'Equation from its roots',
    latex: 'x^2 - (\\alpha+\\beta)x + \\alpha\\beta = 0',
  },

  // ---- Algebra · Indices and Surds ----
  {
    id: 'cds-alg-indices-product',
    topic: 'Algebra',
    subtopic: 'Indices and Surds',
    name: 'Product of powers',
    latex: 'a^m \\cdot a^n = a^{m+n}',
  },
  {
    id: 'cds-alg-indices-quotient',
    topic: 'Algebra',
    subtopic: 'Indices and Surds',
    name: 'Quotient of powers',
    latex: '\\frac{a^m}{a^n} = a^{m-n}',
  },
  {
    id: 'cds-alg-indices-power',
    topic: 'Algebra',
    subtopic: 'Indices and Surds',
    name: 'Power of a power',
    latex: '(a^m)^n = a^{mn}',
  },
  {
    id: 'cds-alg-indices-negative',
    topic: 'Algebra',
    subtopic: 'Indices and Surds',
    name: 'Negative exponent',
    latex: 'a^{-n} = \\frac{1}{a^n}',
    note: '$a \\neq 0$.',
  },
  {
    id: 'cds-alg-indices-fractional',
    topic: 'Algebra',
    subtopic: 'Indices and Surds',
    name: 'Fractional exponent',
    latex: 'a^{m/n} = \\sqrt[n]{a^m}',
  },

  // ---- Algebra · Logarithms ----
  {
    id: 'cds-alg-log-product',
    topic: 'Algebra',
    subtopic: 'Logarithms',
    name: 'Log of a product',
    latex: '\\log_a(mn) = \\log_a m + \\log_a n',
  },
  {
    id: 'cds-alg-log-quotient',
    topic: 'Algebra',
    subtopic: 'Logarithms',
    name: 'Log of a quotient',
    latex: '\\log_a\\left(\\frac{m}{n}\\right) = \\log_a m - \\log_a n',
  },
  {
    id: 'cds-alg-log-power',
    topic: 'Algebra',
    subtopic: 'Logarithms',
    name: 'Log of a power',
    latex: '\\log_a(m^n) = n\\log_a m',
  },
  {
    id: 'cds-alg-log-base-change',
    topic: 'Algebra',
    subtopic: 'Logarithms',
    name: 'Change of base',
    latex: '\\log_a m = \\frac{\\log_b m}{\\log_b a}',
  },

  // ---- Algebra · Progressions ----
  {
    id: 'cds-alg-ap-nth',
    topic: 'Algebra',
    subtopic: 'Progressions',
    name: 'AP — nth term',
    latex: 'a_n = a + (n-1)d',
  },
  {
    id: 'cds-alg-ap-sum',
    topic: 'Algebra',
    subtopic: 'Progressions',
    name: 'AP — sum of n terms',
    latex: 'S_n = \\frac{n}{2}\\left[2a + (n-1)d\\right] = \\frac{n}{2}(a + l)',
    note: '$l$ is the last term.',
  },
  {
    id: 'cds-alg-gp-nth',
    topic: 'Algebra',
    subtopic: 'Progressions',
    name: 'GP — nth term',
    latex: 'a_n = ar^{n-1}',
  },
  {
    id: 'cds-alg-gp-sum',
    topic: 'Algebra',
    subtopic: 'Progressions',
    name: 'GP — sum of n terms',
    latex: 'S_n = \\frac{a(1-r^n)}{1-r}',
    note: '$r \\neq 1$.',
  },
  {
    id: 'cds-alg-gp-infinite',
    topic: 'Algebra',
    subtopic: 'Progressions',
    name: 'GP — infinite sum',
    latex: 'S_\\infty = \\frac{a}{1-r}',
    note: 'Valid only when $|r| < 1$.',
  },
  {
    id: 'cds-alg-sum-naturals',
    topic: 'Algebra',
    subtopic: 'Progressions',
    name: 'Sum of first n natural numbers',
    latex: '\\sum_{k=1}^{n} k = \\frac{n(n+1)}{2}',
  },
  {
    id: 'cds-alg-sum-squares',
    topic: 'Algebra',
    subtopic: 'Progressions',
    name: 'Sum of first n squares',
    latex: '\\sum_{k=1}^{n} k^2 = \\frac{n(n+1)(2n+1)}{6}',
  },
  {
    id: 'cds-alg-sum-cubes-series',
    topic: 'Algebra',
    subtopic: 'Progressions',
    name: 'Sum of first n cubes',
    latex: '\\sum_{k=1}^{n} k^3 = \\left[\\frac{n(n+1)}{2}\\right]^2',
  },

  // ---- Trigonometry · Fundamental Identities ----
  {
    id: 'cds-trig-pythagorean',
    topic: 'Trigonometry',
    subtopic: 'Fundamental Identities',
    name: 'Pythagorean identity',
    latex: '\\sin^2\\theta + \\cos^2\\theta = 1',
  },
  {
    id: 'cds-trig-sec-tan',
    topic: 'Trigonometry',
    subtopic: 'Fundamental Identities',
    name: 'Secant–tangent identity',
    latex: '1 + \\tan^2\\theta = \\sec^2\\theta',
  },
  {
    id: 'cds-trig-cosec-cot',
    topic: 'Trigonometry',
    subtopic: 'Fundamental Identities',
    name: 'Cosecant–cotangent identity',
    latex: '1 + \\cot^2\\theta = \\csc^2\\theta',
  },
  {
    id: 'cds-trig-reciprocal',
    topic: 'Trigonometry',
    subtopic: 'Fundamental Identities',
    name: 'Reciprocal ratios',
    latex: '\\csc\\theta = \\frac{1}{\\sin\\theta}, \\quad \\sec\\theta = \\frac{1}{\\cos\\theta}, \\quad \\cot\\theta = \\frac{1}{\\tan\\theta}',
  },
  {
    id: 'cds-trig-quotient',
    topic: 'Trigonometry',
    subtopic: 'Fundamental Identities',
    name: 'Quotient ratios',
    latex: '\\tan\\theta = \\frac{\\sin\\theta}{\\cos\\theta}, \\quad \\cot\\theta = \\frac{\\cos\\theta}{\\sin\\theta}',
  },

  // ---- Trigonometry · Compound Angles ----
  {
    id: 'cds-trig-sin-sum',
    topic: 'Trigonometry',
    subtopic: 'Compound Angles',
    name: 'Sine of a sum',
    latex: '\\sin(A+B) = \\sin A\\cos B + \\cos A\\sin B',
  },
  {
    id: 'cds-trig-sin-diff',
    topic: 'Trigonometry',
    subtopic: 'Compound Angles',
    name: 'Sine of a difference',
    latex: '\\sin(A-B) = \\sin A\\cos B - \\cos A\\sin B',
  },
  {
    id: 'cds-trig-cos-sum',
    topic: 'Trigonometry',
    subtopic: 'Compound Angles',
    name: 'Cosine of a sum',
    latex: '\\cos(A+B) = \\cos A\\cos B - \\sin A\\sin B',
  },
  {
    id: 'cds-trig-cos-diff',
    topic: 'Trigonometry',
    subtopic: 'Compound Angles',
    name: 'Cosine of a difference',
    latex: '\\cos(A-B) = \\cos A\\cos B + \\sin A\\sin B',
  },
  {
    id: 'cds-trig-tan-sum',
    topic: 'Trigonometry',
    subtopic: 'Compound Angles',
    name: 'Tangent of a sum',
    latex: '\\tan(A+B) = \\frac{\\tan A + \\tan B}{1 - \\tan A\\tan B}',
  },
  {
    id: 'cds-trig-tan-diff',
    topic: 'Trigonometry',
    subtopic: 'Compound Angles',
    name: 'Tangent of a difference',
    latex: '\\tan(A-B) = \\frac{\\tan A - \\tan B}{1 + \\tan A\\tan B}',
  },

  // ---- Trigonometry · Multiple Angles ----
  {
    id: 'cds-trig-sin-2a',
    topic: 'Trigonometry',
    subtopic: 'Multiple Angles',
    name: 'Sine of a double angle',
    latex: '\\sin 2A = 2\\sin A\\cos A = \\frac{2\\tan A}{1+\\tan^2 A}',
  },
  {
    id: 'cds-trig-cos-2a',
    topic: 'Trigonometry',
    subtopic: 'Multiple Angles',
    name: 'Cosine of a double angle',
    latex: '\\cos 2A = \\cos^2 A - \\sin^2 A = 2\\cos^2 A - 1 = 1 - 2\\sin^2 A',
  },
  {
    id: 'cds-trig-tan-2a',
    topic: 'Trigonometry',
    subtopic: 'Multiple Angles',
    name: 'Tangent of a double angle',
    latex: '\\tan 2A = \\frac{2\\tan A}{1 - \\tan^2 A}',
  },
  {
    id: 'cds-trig-sin-3a',
    topic: 'Trigonometry',
    subtopic: 'Multiple Angles',
    name: 'Sine of a triple angle',
    latex: '\\sin 3A = 3\\sin A - 4\\sin^3 A',
  },
  {
    id: 'cds-trig-cos-3a',
    topic: 'Trigonometry',
    subtopic: 'Multiple Angles',
    name: 'Cosine of a triple angle',
    latex: '\\cos 3A = 4\\cos^3 A - 3\\cos A',
  },

  // ---- Trigonometry · Standard Values ----
  {
    id: 'cds-trig-standard-table',
    topic: 'Trigonometry',
    subtopic: 'Standard Values',
    name: 'Values at standard angles',
    latex: '\\begin{array}{c|c|c|c|c|c} \\textbf{ } & \\textbf{0°} & \\textbf{30°} & \\textbf{45°} & \\textbf{60°} & \\textbf{90°} \\\\ \\hline \\sin & 0 & \\frac{1}{2} & \\frac{1}{\\sqrt{2}} & \\frac{\\sqrt{3}}{2} & 1 \\\\ \\cos & 1 & \\frac{\\sqrt{3}}{2} & \\frac{1}{\\sqrt{2}} & \\frac{1}{2} & 0 \\\\ \\tan & 0 & \\frac{1}{\\sqrt{3}} & 1 & \\sqrt{3} & \\infty \\end{array}',
  },

  // ---- Trigonometry · Heights and Distances ----
  {
    id: 'cds-trig-sine-rule',
    topic: 'Trigonometry',
    subtopic: 'Heights and Distances',
    name: 'Sine rule',
    latex: '\\frac{a}{\\sin A} = \\frac{b}{\\sin B} = \\frac{c}{\\sin C} = 2R',
    note: '$R$ is the circumradius.',
  },
  {
    id: 'cds-trig-cosine-rule',
    topic: 'Trigonometry',
    subtopic: 'Heights and Distances',
    name: 'Cosine rule',
    latex: '\\cos A = \\frac{b^2 + c^2 - a^2}{2bc}',
  },
  {
    id: 'cds-trig-area-triangle',
    topic: 'Trigonometry',
    subtopic: 'Heights and Distances',
    name: 'Area of a triangle',
    latex: '\\text{Area} = \\frac{1}{2}ab\\sin C',
  },

  // ---- Geometry · Triangles ----
  {
    id: 'cds-geo-angle-sum',
    topic: 'Geometry',
    subtopic: 'Triangles',
    name: 'Angle sum of a triangle',
    latex: '\\angle A + \\angle B + \\angle C = 180^\\circ',
    diagram: 'triangle',
  },
  {
    id: 'cds-geo-exterior-angle',
    topic: 'Geometry',
    subtopic: 'Triangles',
    name: 'Exterior angle',
    latex: '\\text{Exterior angle} = \\text{sum of interior opposite angles}',
  },
  {
    id: 'cds-geo-pythagoras',
    topic: 'Geometry',
    subtopic: 'Triangles',
    name: 'Pythagoras theorem',
    latex: 'c^2 = a^2 + b^2',
    note: 'Right-angled triangle; $c$ is the hypotenuse.',
    diagram: 'rightTriangle',
  },
  {
    id: 'cds-geo-similar',
    topic: 'Geometry',
    subtopic: 'Triangles',
    name: 'Similar triangles',
    latex: '\\frac{a_1}{a_2} = \\frac{b_1}{b_2} = \\frac{c_1}{c_2}',
    note: 'Ratio of areas is the square of the ratio of corresponding sides.',
  },
  {
    id: 'cds-geo-midpoint-theorem',
    topic: 'Geometry',
    subtopic: 'Triangles',
    name: 'Mid-point theorem',
    latex: 'DE \\parallel BC, \\quad DE = \\frac{1}{2}BC',
    note: '$D$, $E$ are mid-points of $AB$, $AC$.',
  },
  {
    id: 'cds-geo-centroid',
    topic: 'Geometry',
    subtopic: 'Triangles',
    name: 'Centroid divides median',
    latex: 'AG : GD = 2 : 1',
    note: 'The three medians meet at the centroid $G$.',
  },
  {
    id: 'cds-geo-inradius',
    topic: 'Geometry',
    subtopic: 'Triangles',
    name: 'Inradius',
    latex: 'r = \\frac{\\text{Area}}{s}',
    note: '$s = \\frac{a+b+c}{2}$ is the semi-perimeter.',
  },
  {
    id: 'cds-geo-circumradius',
    topic: 'Geometry',
    subtopic: 'Triangles',
    name: 'Circumradius',
    latex: 'R = \\frac{abc}{4 \\times \\text{Area}}',
  },

  // ---- Geometry · Circles ----
  {
    id: 'cds-geo-perp-chord',
    topic: 'Geometry',
    subtopic: 'Circles',
    name: 'Perpendicular from centre bisects chord',
    latex: 'AM = MB',
    note: 'The perpendicular dropped from the centre to a chord bisects it.',
    diagram: 'circleChord',
  },
  {
    id: 'cds-geo-chord-length',
    topic: 'Geometry',
    subtopic: 'Circles',
    name: 'Length of a chord',
    latex: '\\text{Chord} = 2\\sqrt{r^2 - d^2}',
    note: '$d$ is the distance from the centre to the chord.',
  },
  {
    id: 'cds-geo-central-angle',
    topic: 'Geometry',
    subtopic: 'Circles',
    name: 'Angle at the centre',
    latex: '\\angle AOB = 2\\,\\angle APB',
    note: 'The angle at the centre is twice the angle at the circumference on the same arc.',
    diagram: 'inscribedAngle',
  },
  {
    id: 'cds-geo-semicircle-angle',
    topic: 'Geometry',
    subtopic: 'Circles',
    name: 'Angle in a semicircle',
    latex: '\\angle APB = 90^\\circ',
    note: 'Any angle in a semicircle is a right angle.',
  },
  {
    id: 'cds-geo-cyclic-quad',
    topic: 'Geometry',
    subtopic: 'Circles',
    name: 'Cyclic quadrilateral',
    latex: '\\angle A + \\angle C = \\angle B + \\angle D = 180^\\circ',
    note: 'Opposite angles are supplementary.',
  },
  {
    id: 'cds-geo-tangent-radius',
    topic: 'Geometry',
    subtopic: 'Circles',
    name: 'Tangent and radius',
    latex: '\\text{Tangent} \\perp \\text{radius at the point of contact}',
  },
  {
    id: 'cds-geo-tangent-length',
    topic: 'Geometry',
    subtopic: 'Circles',
    name: 'Length of a tangent',
    latex: 'L = \\sqrt{d^2 - r^2}',
    note: '$d$ is the distance from the external point to the centre.',
  },

  // ---- Geometry · Polygons ----
  {
    id: 'cds-geo-polygon-interior',
    topic: 'Geometry',
    subtopic: 'Polygons',
    name: 'Sum of interior angles',
    latex: '(n-2) \\times 180^\\circ',
  },
  {
    id: 'cds-geo-polygon-exterior',
    topic: 'Geometry',
    subtopic: 'Polygons',
    name: 'Sum of exterior angles',
    latex: '360^\\circ',
    note: 'True for any convex polygon, whatever the number of sides.',
  },
  {
    id: 'cds-geo-polygon-each-interior',
    topic: 'Geometry',
    subtopic: 'Polygons',
    name: 'Each interior angle (regular)',
    latex: '\\frac{(n-2) \\times 180^\\circ}{n}',
  },
  {
    id: 'cds-geo-polygon-diagonals',
    topic: 'Geometry',
    subtopic: 'Polygons',
    name: 'Number of diagonals',
    latex: '\\frac{n(n-3)}{2}',
  },

  // ---- Mensuration · Areas (2D) ----
  {
    id: 'cds-men-area-rectangle',
    topic: 'Mensuration',
    subtopic: 'Areas (2D)',
    name: 'Rectangle',
    latex: 'A = l \\times b, \\quad P = 2(l+b)',
    diagram: 'rectangle',
  },
  {
    id: 'cds-men-area-square',
    topic: 'Mensuration',
    subtopic: 'Areas (2D)',
    name: 'Square',
    latex: 'A = a^2, \\quad P = 4a, \\quad d = a\\sqrt{2}',
  },
  {
    id: 'cds-men-area-triangle',
    topic: 'Mensuration',
    subtopic: 'Areas (2D)',
    name: 'Triangle',
    latex: 'A = \\frac{1}{2} \\times b \\times h',
    diagram: 'triangle',
  },
  {
    id: 'cds-men-area-heron',
    topic: 'Mensuration',
    subtopic: 'Areas (2D)',
    name: 'Triangle — Heron\u2019s formula',
    latex: 'A = \\sqrt{s(s-a)(s-b)(s-c)}',
    note: '$s = \\frac{a+b+c}{2}$.',
  },
  {
    id: 'cds-men-area-equilateral',
    topic: 'Mensuration',
    subtopic: 'Areas (2D)',
    name: 'Equilateral triangle',
    latex: 'A = \\frac{\\sqrt{3}}{4}a^2, \\quad h = \\frac{\\sqrt{3}}{2}a',
  },
  {
    id: 'cds-men-area-parallelogram',
    topic: 'Mensuration',
    subtopic: 'Areas (2D)',
    name: 'Parallelogram',
    latex: 'A = b \\times h',
    diagram: 'parallelogram',
  },
  {
    id: 'cds-men-area-rhombus',
    topic: 'Mensuration',
    subtopic: 'Areas (2D)',
    name: 'Rhombus',
    latex: 'A = \\frac{1}{2} d_1 d_2',
    note: '$d_1$, $d_2$ are the diagonals.',
  },
  {
    id: 'cds-men-area-trapezium',
    topic: 'Mensuration',
    subtopic: 'Areas (2D)',
    name: 'Trapezium',
    latex: 'A = \\frac{1}{2}(a+b) \\times h',
    note: '$a$, $b$ are the parallel sides.',
    diagram: 'trapezium',
  },
  {
    id: 'cds-men-area-circle',
    topic: 'Mensuration',
    subtopic: 'Areas (2D)',
    name: 'Circle',
    latex: 'A = \\pi r^2, \\quad C = 2\\pi r',
    diagram: 'circle',
  },
  {
    id: 'cds-men-area-sector',
    topic: 'Mensuration',
    subtopic: 'Areas (2D)',
    name: 'Sector',
    latex: 'A = \\frac{\\theta}{360^\\circ} \\times \\pi r^2, \\quad l = \\frac{\\theta}{360^\\circ} \\times 2\\pi r',
  },
  {
    id: 'cds-men-area-ring',
    topic: 'Mensuration',
    subtopic: 'Areas (2D)',
    name: 'Ring (annulus)',
    latex: 'A = \\pi(R^2 - r^2)',
  },

  // ---- Mensuration · Solids (3D) ----
  {
    id: 'cds-men-cube',
    topic: 'Mensuration',
    subtopic: 'Solids (3D)',
    name: 'Cube',
    latex: 'V = a^3, \\quad \\text{TSA} = 6a^2, \\quad d = a\\sqrt{3}',
  },
  {
    id: 'cds-men-cuboid',
    topic: 'Mensuration',
    subtopic: 'Solids (3D)',
    name: 'Cuboid',
    latex: 'V = lbh, \\quad \\text{TSA} = 2(lb+bh+hl)',
    note: 'Diagonal $= \\sqrt{l^2+b^2+h^2}$.',
    diagram: 'cuboid',
  },
  {
    id: 'cds-men-cylinder',
    topic: 'Mensuration',
    subtopic: 'Solids (3D)',
    name: 'Cylinder',
    latex: 'V = \\pi r^2 h, \\quad \\text{CSA} = 2\\pi r h',
    note: 'TSA $= 2\\pi r(r+h)$.',
    diagram: 'cylinder',
  },
  {
    id: 'cds-men-cone',
    topic: 'Mensuration',
    subtopic: 'Solids (3D)',
    name: 'Cone',
    latex: 'V = \\frac{1}{3}\\pi r^2 h, \\quad \\text{CSA} = \\pi r l',
    note: 'Slant height $l = \\sqrt{r^2+h^2}$; TSA $= \\pi r(r+l)$.',
    diagram: 'cone',
  },
  {
    id: 'cds-men-sphere',
    topic: 'Mensuration',
    subtopic: 'Solids (3D)',
    name: 'Sphere',
    latex: 'V = \\frac{4}{3}\\pi r^3, \\quad \\text{SA} = 4\\pi r^2',
    diagram: 'sphere',
  },
  {
    id: 'cds-men-hemisphere',
    topic: 'Mensuration',
    subtopic: 'Solids (3D)',
    name: 'Hemisphere',
    latex: 'V = \\frac{2}{3}\\pi r^3, \\quad \\text{CSA} = 2\\pi r^2',
    note: 'TSA $= 3\\pi r^2$.',
  },
  {
    id: 'cds-men-prism',
    topic: 'Mensuration',
    subtopic: 'Solids (3D)',
    name: 'Prism',
    latex: 'V = \\text{base area} \\times h',
  },
  {
    id: 'cds-men-pyramid',
    topic: 'Mensuration',
    subtopic: 'Solids (3D)',
    name: 'Pyramid',
    latex: 'V = \\frac{1}{3} \\times \\text{base area} \\times h',
  },
];

export const FORMULA_SHEETS: Partial<Record<ExamType, FormulaSheet>> = {
  CDS: {
    exam: 'CDS',
    subject: 'Elementary Mathematics',
    title: 'CDS Elementary Mathematics Formula Sheet',
    description:
      'Algebra and trigonometry formulas for CDS Elementary Mathematics, grouped by topic and built to print on a single sheet.',
    formulas: CDS_MATHS,
  },
};

export function getFormulaSheet(exam: ExamType): FormulaSheet | null {
  return FORMULA_SHEETS[exam] ?? null;
}

/** Groups a sheet's formulas by topic, then subtopic, preserving array order. */
export function groupFormulas(formulas: Formula[]): {
  topic: string;
  subtopics: { subtopic: string; formulas: Formula[] }[];
}[] {
  const topics: { topic: string; subtopics: { subtopic: string; formulas: Formula[] }[] }[] = [];

  for (const formula of formulas) {
    let topicGroup = topics.find((t) => t.topic === formula.topic);
    if (!topicGroup) {
      topicGroup = { topic: formula.topic, subtopics: [] };
      topics.push(topicGroup);
    }
    let subGroup = topicGroup.subtopics.find((s) => s.subtopic === formula.subtopic);
    if (!subGroup) {
      subGroup = { subtopic: formula.subtopic, formulas: [] };
      topicGroup.subtopics.push(subGroup);
    }
    subGroup.formulas.push(formula);
  }

  return topics;
}
