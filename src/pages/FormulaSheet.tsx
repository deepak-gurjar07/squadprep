import { useMemo } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import SEO from '@/components/SEO';
import JsonLd, { buildBreadcrumbJsonLd } from '@/components/JsonLd';
import LatexRenderer from '@/components/LatexRenderer';
import { examSlugToType, examTypeToSlug } from '@/lib/exam-routing';
import { getFormulaSheet, groupFormulas } from '@/data/formulas';
import { DIAGRAMS } from '@/components/formula-diagrams';

export default function FormulaSheetPage() {
  const { examSlug } = useParams();
  const exam = examSlugToType(examSlug);
  const sheet = exam ? getFormulaSheet(exam) : null;

  const grouped = useMemo(
    () => (sheet ? groupFormulas(sheet.formulas) : []),
    [sheet],
  );

  // Unknown exam slug, or an exam with no sheet authored yet: send them to the
  // hub rather than rendering an empty page.
  if (!exam) return <Navigate to="/exams" replace />;
  if (!sheet) return <Navigate to={`/exams/${examTypeToSlug(exam)}`} replace />;

  const canonicalSlug = examTypeToSlug(exam);

  return (
    <div className="min-h-[calc(100vh-3.5rem)] py-8 print:py-0">
      <SEO
        title={sheet.title}
        description={sheet.description}
        keywords={`${exam} formula sheet, ${exam} maths formulas, ${exam} ${sheet.subject} formulas, ${exam} algebra formulas, ${exam} trigonometry formulas, ${exam} formula list PDF, SquadPrep`}
      />
      <JsonLd
        id={`breadcrumb-formulas-${canonicalSlug}`}
        data={buildBreadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Exams', path: '/exams' },
          { name: exam, path: `/exams/${canonicalSlug}` },
          { name: 'Formula Sheet', path: `/exams/${canonicalSlug}/formulas` },
        ])}
      />

      <div className="container mx-auto px-4 max-w-5xl print:max-w-none print:px-0">
        {/* Screen header. Hidden in print — the print header below replaces it. */}
        <div className="mb-8 no-print">
          <p className="text-xs uppercase tracking-wide text-muted-foreground mb-2">
            <Link to={`/exams/${canonicalSlug}`} className="hover:text-primary transition-colors">
              {exam} Exam Hub
            </Link>
          </p>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h1 className="text-3xl font-bold text-heading">{sheet.title}</h1>
              <p className="text-sm text-muted-foreground mt-2 max-w-2xl">
                {sheet.description}
              </p>
            </div>
            <Button
              onClick={() => window.print()}
              variant="outline"
              className="shrink-0 gap-2"
            >
              <Printer className="w-4 h-4" />
              Print / Save as PDF
            </Button>
          </div>
          <p className="text-xs text-muted-foreground mt-4">
            {sheet.formulas.length} formulas · {grouped.length} topics · Prints on A4
          </p>
        </div>

        {/* Print-only header: compact, one line, no navigation. */}
        <div className="print-only mb-4">
          <h1 className="text-base font-bold">{sheet.title}</h1>
          <p className="text-[9pt] text-muted-foreground">
            {sheet.subject} · squadprep.in
          </p>
        </div>

        {/* Two columns in print to halve the page count; single column on
            screen where vertical space is free. */}
        <div className="space-y-10 print:space-y-0 print:columns-2 print:gap-6">
          {grouped.map((topicGroup) => (
            <section key={topicGroup.topic}>
              <h2 className="text-xl font-semibold text-heading mb-4 pb-2 border-b border-border print:text-[12pt] print:mb-2 print:pb-1 print:break-after-avoid print:break-inside-avoid">
                {topicGroup.topic}
              </h2>

              <div className="space-y-6 print:space-y-2">
                {topicGroup.subtopics.map((subGroup) => (
                  <div key={subGroup.subtopic}>
                    <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3 print:text-[9pt] print:mb-1 print:text-black print:break-after-avoid">
                      {subGroup.subtopic}
                    </h3>

                    <div className="grid gap-3 sm:grid-cols-2 print:block print:space-y-1.5">
                      {subGroup.formulas.map((formula) => (
                        <div
                          key={formula.id}
                          className="print-avoid-break border border-border rounded-lg p-4 bg-card print:border-0 print:rounded-none print:p-0 print:bg-transparent"
                        >
                          <p className="text-xs font-medium text-muted-foreground mb-2 print:text-[8pt] print:mb-0.5 print:text-black">
                            {formula.name}
                          </p>
                          <LatexRenderer
                            content={`$${formula.latex}$`}
                            className="text-foreground print:text-black"
                          />
                          {formula.diagram && (() => {
                            const Diagram = DIAGRAMS[formula.diagram];
                            return (
                              <div className="mt-3 flex justify-center text-muted-foreground print:mt-1 print:text-black print:justify-start">
                                <Diagram className="print:max-w-[110px]" />
                              </div>
                            );
                          })()}
                          {formula.note && (
                            <LatexRenderer
                              content={formula.note}
                              className="text-xs text-muted-foreground mt-2 print:text-[7.5pt] print:mt-0.5"
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>

        {/* Practice link — meaningless on paper. */}
        <div className="mt-10 no-print border border-border rounded-lg p-5 bg-card">
          <h2 className="text-base font-semibold text-heading mb-1">
            Practice these topics
          </h2>
          <p className="text-sm text-muted-foreground mb-4">
            Knowing the formula is half of it. Try topic-wise questions on {sheet.subject}.
          </p>
          <Button asChild variant="outline">
            <Link to={`/exams/${canonicalSlug}/topic-wise-mocks`}>
              Topic-wise Mocks
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
