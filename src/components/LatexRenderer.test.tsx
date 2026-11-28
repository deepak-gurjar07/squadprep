import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import LatexRenderer from './LatexRenderer';

const chemistryMatchList = String.raw`Match List-I with List-II and select the correct answer using the code given below the Lists :$$\begin{array}{|l|l|}\hline \textbf{List-I (Compound/Molecule)} & \textbf{List-II (Shape of Molecule)} \\ \hline \text{A. } \mathrm{CH_3F} & \text{1. Trigonal planar} \\ \hline \text{B. HCHO} & \text{2. Tetrahedral} \\ \hline \text{C. HCN} & \text{3. Trigonal pyramidal} \\ \hline \text{D. } \mathrm{NH_3} & \text{4. Linear} \\ \hline \end{array}$$<br>Code : A B C D`;

describe('LatexRenderer structured array tables', () => {
  it('renders the chemistry match-list as a table with formulas in its cells', () => {
    const { container } = render(<LatexRenderer content={chemistryMatchList} />);
    const table = screen.getByRole('table');

    expect(within(table).getAllByRole('row')).toHaveLength(5);
    expect(within(table).getByText('List-I (Compound/Molecule)')).toBeInTheDocument();
    expect(within(table).getByText('List-II (Shape of Molecule)')).toBeInTheDocument();
    expect(table.querySelectorAll('.katex')).toHaveLength(2);
    expect(table.querySelector('annotation')?.textContent).toBe(String.raw`\mathrm{CH_3F}`);
    expect(container.textContent).not.toContain('<table');
    expect(container.textContent).toContain('Code : A B C D');
  });

  it('renders text-only array cells without unnecessarily invoking KaTeX', () => {
    const content = String.raw`$$\begin{array}{|l|l|}\hline \textbf{Item} & \textbf{Category} \\ \hline \text{A. Oxygen} & \text{1. Element} \\ \hline \end{array}$$`;
    render(<LatexRenderer content={content} />);
    const table = screen.getByRole('table');

    expect(within(table).getByText('A. Oxygen')).toBeInTheDocument();
    expect(within(table).getByText('1. Element')).toBeInTheDocument();
    expect(table.querySelector('.katex')).not.toBeInTheDocument();
  });

  it('supports more than two columns instead of depending on one fixed column specification', () => {
    const content = String.raw`$$\begin{array}{|l|c|r|}\hline \textbf{A} & \textbf{B} & \textbf{C} \\ \hline \text{one} & \text{two} & \mathrm{x_3} \\ \hline \end{array}$$`;
    render(<LatexRenderer content={content} />);
    const rows = within(screen.getByRole('table')).getAllByRole('row');

    expect(within(rows[1]).getAllByRole('cell')).toHaveLength(3);
    expect(rows[1].querySelectorAll('.katex')).toHaveLength(1);
  });

  it('continues to render explicitly delimited math outside tables', () => {
    const { container } = render(<LatexRenderer content={String.raw`The value is $x^2$.`} />);

    expect(container.querySelector('.katex')).toBeInTheDocument();
    expect(container.textContent).toContain('The value is');
  });

  it('restores formulas after parsing numbered statement lists', () => {
    const content = String.raw`If $\frac{ay-bx}{c}=\frac{cx-az}{b}=\frac{bz-cy}{a}$, then which statements are correct?
1. $\frac{x}{a}=\frac{y}{b}$
2. $\frac{x+y+z}{a+b+c}=\frac{z}{c}$`;
    const { container } = render(<LatexRenderer content={content} />);
    const statements = screen.getAllByRole('listitem');

    expect(statements).toHaveLength(2);
    expect(container.querySelectorAll('.katex')).toHaveLength(3);
    expect(container.textContent).not.toContain('MATH1');
    expect(container.textContent).not.toContain('MATH2');
  });

  it('sanitizes legacy HTML content outside structured tables', () => {
    const { container } = render(
      <LatexRenderer content={'Safe <strong>text</strong><img src=x onerror="alert(1)">'} />,
    );

    expect(container.querySelector('strong')).toHaveTextContent('text');
    expect(container.querySelector('img')).not.toBeInTheDocument();
  });
});
