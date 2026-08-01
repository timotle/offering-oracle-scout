import { useEffect, useState } from "react";

const STEPS = [
  "Parsing offering memorandum",
  "Extracting rent roll & financials",
  "Benchmarking submarket comps",
  "Modeling returns and risks",
  "Drafting investment summary",
];

export function AnalysisLoader() {
  const [step, setStep] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 900);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="flex flex-col items-center rounded-2xl border bg-card px-6 py-12 shadow-[var(--shadow-card)]">
      <div className="relative size-16">
        <div className="absolute inset-0 rounded-full border-4 border-accent" />
        <div className="absolute inset-0 animate-spin rounded-full border-4 border-transparent border-t-brand-blue" />
      </div>
      <p className="mt-6 text-lg font-semibold text-navy">Analyzing your deal</p>
      <ul className="mt-5 w-full max-w-sm space-y-2">
        {STEPS.map((label, i) => (
          <li
            key={label}
            className={
              "flex items-center gap-3 text-sm transition-opacity " +
              (i <= step ? "text-navy opacity-100" : "text-muted-foreground opacity-50")
            }
          >
            <span
              className={
                "size-2 rounded-full " +
                (i < step ? "bg-success" : i === step ? "animate-pulse bg-brand-blue" : "bg-border")
              }
            />
            {label}
          </li>
        ))}
      </ul>
    </div>
  );
}