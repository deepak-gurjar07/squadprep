import type { ReactNode } from 'react';
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from '@/components/ui/accordion';
import { ExternalLink, Info } from 'lucide-react';
import { EXAM_INFO } from '@/data/examInfo';
import {
  ALLOWANCE_CATEGORIES,
  BENEFITS_CAVEAT,
  CAREER_GROWTH,
  PAY_ON_COMMISSION,
  POST_SERVICE,
} from '@/data/examBenefits';
import type { ExamType } from '@/types/exam';

interface ExamInfoSectionProps {
  exam: ExamType;
}

// Renders inline [label](url) markdown links inside an otherwise-plain string.
// Only handles this minimal pattern; everything else is treated as text.
function renderInlineLinks(text: string) {
  const pattern = /\[([^\]]+)\]\(([^)]+)\)/g;
  const out: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) out.push(text.slice(lastIndex, match.index));
    out.push(
      <a
        key={`lnk-${key++}`}
        href={match[2]}
        target="_blank"
        rel="noopener noreferrer"
        className="text-primary hover:text-primary/80 underline"
      >
        {match[1]}
      </a>,
    );
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) out.push(text.slice(lastIndex));
  return out;
}

export default function ExamInfoSection({ exam }: ExamInfoSectionProps) {
  const info = EXAM_INFO[exam];

  return (
    <section className="mt-12">
      <div className="mb-4">
        <h2 className="text-xl font-semibold text-foreground">About the {exam} Exam</h2>
        <p className="text-sm text-muted-foreground mt-1">
          {info.fullName} — conducted by {info.conductedBy}. {info.frequencyPerYear}.
        </p>
      </div>

      <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 p-3 mb-5 text-xs text-foreground/80">
        <Info className="w-4 h-4 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
        <p>
          The information below is a general overview meant for orientation only. Eligibility limits, exam pattern and syllabus can change between notifications. Always verify the exact rules against the latest{' '}
          <a
            href={info.conductingBodyUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="underline text-primary hover:text-primary/80"
          >
            official notification
          </a>{' '}
          before applying.
        </p>
      </div>

      <Accordion type="multiple" className="border border-border rounded-lg bg-card divide-y divide-border">
        <AccordionItem value="overview" className="border-b-0 px-4">
          <AccordionTrigger className="text-base hover:no-underline">Overview</AccordionTrigger>
          <AccordionContent>
            <p className="text-sm text-muted-foreground leading-relaxed">{info.overview}</p>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="eligibility" className="border-b-0 px-4">
          <AccordionTrigger className="text-base hover:no-underline">Eligibility at a glance</AccordionTrigger>
          <AccordionContent>
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="font-medium text-foreground mb-0.5">Nationality</dt>
                <dd className="text-muted-foreground leading-relaxed">{info.eligibility.nationality}</dd>
              </div>
              <div>
                <dt className="font-medium text-foreground mb-0.5">Age</dt>
                <dd className="text-muted-foreground leading-relaxed">{renderInlineLinks(info.eligibility.age)}</dd>
              </div>
              <div>
                <dt className="font-medium text-foreground mb-0.5">Education</dt>
                <dd className="text-muted-foreground leading-relaxed">{info.eligibility.education}</dd>
              </div>
              {info.eligibility.physical && (
                <div>
                  <dt className="font-medium text-foreground mb-0.5">Physical & medical standards</dt>
                  <dd className="text-muted-foreground leading-relaxed">{info.eligibility.physical}</dd>
                </div>
              )}
              {info.eligibility.other && (
                <div>
                  <dt className="font-medium text-foreground mb-0.5">Other</dt>
                  <dd className="text-muted-foreground leading-relaxed">{info.eligibility.other}</dd>
                </div>
              )}
            </dl>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="pattern" className="border-b-0 px-4">
          <AccordionTrigger className="text-base hover:no-underline">Exam pattern</AccordionTrigger>
          <AccordionContent>
            <p className="text-sm text-muted-foreground mb-3 leading-relaxed">{info.examPattern.summary}</p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border border-border rounded-md">
                <thead className="bg-muted/40">
                  <tr>
                    <th className="text-left font-medium text-foreground px-3 py-2">Paper</th>
                    <th className="text-left font-medium text-foreground px-3 py-2">Questions</th>
                    <th className="text-left font-medium text-foreground px-3 py-2">Marks</th>
                    <th className="text-left font-medium text-foreground px-3 py-2">Duration</th>
                  </tr>
                </thead>
                <tbody>
                  {info.examPattern.papers.map((paper) => (
                    <tr key={paper.name} className="border-t border-border">
                      <td className="px-3 py-2 align-top">
                        <div className="text-foreground">{paper.name}</div>
                        {paper.notes && <div className="text-xs text-muted-foreground mt-0.5">{paper.notes}</div>}
                      </td>
                      <td className="px-3 py-2 align-top text-muted-foreground whitespace-nowrap">{paper.questions}</td>
                      <td className="px-3 py-2 align-top text-muted-foreground whitespace-nowrap">{paper.marks}</td>
                      <td className="px-3 py-2 align-top text-muted-foreground whitespace-nowrap">{paper.duration}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-sm text-muted-foreground mt-3">
              <span className="font-medium text-foreground">Negative marking: </span>
              {info.examPattern.negativeMarking}
            </p>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="syllabus" className="border-b-0 px-4">
          <AccordionTrigger className="text-base hover:no-underline">Syllabus overview</AccordionTrigger>
          <AccordionContent>
            <ul className="space-y-3 text-sm">
              {info.syllabus.map((s) => (
                <li key={s.paper}>
                  <div className="font-medium text-foreground mb-0.5">{s.paper}</div>
                  <p className="text-muted-foreground leading-relaxed">{s.topics}</p>
                </li>
              ))}
            </ul>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="selection" className="border-b-0 px-4">
          <AccordionTrigger className="text-base hover:no-underline">Selection process</AccordionTrigger>
          <AccordionContent>
            <ol className="list-decimal pl-5 space-y-2 text-sm text-muted-foreground leading-relaxed">
              {info.selectionStages.map((stage, i) => (
                <li key={i}>{stage}</li>
              ))}
            </ol>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="benefits" className="border-b-0 px-4">
          <AccordionTrigger className="text-base hover:no-underline">Pay, perks & career</AccordionTrigger>
          <AccordionContent>
            <div className="space-y-6 text-sm">
              {info.trainingNote && (
                <div>
                  <h3 className="font-medium text-foreground mb-1">During training</h3>
                  <p className="text-muted-foreground leading-relaxed">{info.trainingNote}</p>
                </div>
              )}

              <div>
                <h3 className="font-medium text-foreground mb-2">Pay on commissioning</h3>
                <p className="text-muted-foreground leading-relaxed mb-2">
                  Officers commissioned through {exam} are placed on the 7th Central Pay Commission pay matrix. Time-bound promotions in the first ~13 years of service progress through the levels below; promotions beyond Colonel-equivalent are selection-based.
                </p>
                <p className="text-xs text-muted-foreground leading-relaxed mb-3">
                  Figures shown are <strong className="text-foreground">basic pay only</strong>. In-hand salary is higher — Military Service Pay (₹15,500/month for officers) is added on top of basic, along with Dearness Allowance, HRA and posting-dependent allowances.
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm border border-border rounded-md">
                    <thead className="bg-muted/40">
                      <tr>
                        <th className="text-left font-medium text-foreground px-3 py-2">Rank (Army / Navy / Air Force)</th>
                        <th className="text-left font-medium text-foreground px-3 py-2">Pay matrix</th>
                      </tr>
                    </thead>
                    <tbody>
                      {PAY_ON_COMMISSION.map((row) => (
                        <tr key={row.rank} className="border-t border-border">
                          <td className="px-3 py-2 align-top">
                            <div className="text-foreground">{row.rank}</div>
                            {row.notes && <div className="text-xs text-muted-foreground mt-0.5">{row.notes}</div>}
                          </td>
                          <td className="px-3 py-2 align-top text-muted-foreground whitespace-nowrap">{row.level}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h3 className="font-medium text-foreground mb-2">Allowances</h3>
                <p className="text-muted-foreground leading-relaxed mb-2">
                  Officers receive several allowances on top of basic pay. Categories below are stable; the actual amounts revise from time to time and depend on rank, posting, and current government rules.
                </p>
                <ul className="list-disc pl-5 space-y-1.5 text-muted-foreground leading-relaxed">
                  {ALLOWANCE_CATEGORIES.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>

              <div>
                <h3 className="font-medium text-foreground mb-2">Career growth</h3>
                <ul className="list-disc pl-5 space-y-1.5 text-muted-foreground leading-relaxed">
                  {CAREER_GROWTH.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>

              <div>
                <h3 className="font-medium text-foreground mb-2">After service</h3>
                <ul className="list-disc pl-5 space-y-1.5 text-muted-foreground leading-relaxed">
                  {POST_SERVICE.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>

              <p className="text-xs text-muted-foreground/90 italic border-l-2 border-amber-500/50 pl-3 leading-relaxed">
                {BENEFITS_CAVEAT}
              </p>
            </div>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="links" className="border-b-0 px-4">
          <AccordionTrigger className="text-base hover:no-underline">Official resources</AccordionTrigger>
          <AccordionContent>
            <ul className="space-y-2 text-sm">
              {info.officialLinks.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-primary hover:text-primary/80"
                  >
                    {link.label}
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground mt-3">
              External links open in a new tab. SquadPrep is not affiliated with these organisations.
            </p>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </section>
  );
}
