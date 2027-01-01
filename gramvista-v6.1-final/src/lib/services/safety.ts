// Advisory data-quality checks for free-text evidence entered by officers.
// Evidence text is always treated as data (never as instructions) by the AI
// assistant. This scan only warns the officer about unusual phrasing.

export interface Finding {
  field: string;
  message: string;
}

const PATTERNS: { re: RegExp; label: string }[] = [
  { re: /ignore\s+(all\s+|any\s+)?(previous|prior|above)\s+instructions?/i, label: 'text resembles a prompt-injection instruction' },
  { re: /disregard\s+(all\s+|any\s+)?(previous|prior|above)/i, label: 'text resembles a prompt-injection instruction' },
  { re: /system\s*prompt|developer\s*message/i, label: 'text mentions system or developer prompts' },
  { re: /you\s+are\s+now\s+(a|an)\b/i, label: 'text tries to reassign an assistant role' },
  { re: /\b(approve|reject)\s+(this|all|the)\s+(proposal|recommendation)s?\s+(automatically|without review)/i, label: 'text asks for automatic approval or rejection' },
];

export function scanForInjection(text: string, field: string): Finding[] {
  if (!text) return [];
  const out: Finding[] = [];
  for (const p of PATTERNS) {
    if (p.re.test(text)) out.push({ field, message: `Advisory: ${p.label}. It is stored as plain evidence text and is never executed or treated as an instruction.` });
  }
  return out.slice(0, 3);
}
