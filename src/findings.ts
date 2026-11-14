// What the pull request reviewer returns, and the refusal of anything else. One schema serves both sides: Claude Code
// holds the reviewer's output to it, and the workflow validates against it before posting. What a schema can't say,
// that each finding cites a line the head has and that the verdict follows from the findings, is checked here after.
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { Ajv } from 'ajv';
import { physicalLines } from '@looms/checks/lines';

export const SEVERITIES = ['blocker', 'major', 'minor'] as const;
export const VERDICTS = ['approve', 'fix_first', 'reject', 'not_reviewed'] as const;
export type Severity = (typeof SEVERITIES)[number];
export type Verdict = (typeof VERDICTS)[number];

/** GitHub refuses a commit status description longer than this, and a not_reviewed reason becomes one. */
const STATUS_DESCRIPTION_LIMIT = 140;

/** A finding's text fields, each with the description the reviewer reads in the schema. */
const FINDING_TEXT = {
  path: 'Repository-relative path of the file in the pull request head, as the diff names it.',
  rule: 'The written rule broken, named with its source: shared rules, reviewer house style or repository AGENTS.md. '
    + 'For a minor finding no rule covers, the rule you propose.',
  problem: 'What is wrong at this line.',
  failure: 'A concrete scenario in which this fails, or misleads a caller or reader.',
  fix: 'The change that resolves it.',
} as const;
type TextField = keyof typeof FINDING_TEXT;
const TEXT_FIELDS = Object.keys(FINDING_TEXT) as TextField[];

export type Finding = Record<TextField, string> & { severity: Severity; line: number };
type Assessment = { findings: Finding[]; unverified: string[] };
export type Review = Assessment & (
  { verdict: Exclude<Verdict, 'not_reviewed'> } | { verdict: 'not_reviewed'; reason: string });
/** The output as the schema admits it, before the checks that follow from the verdict. */
type Output = Assessment & { verdict: Verdict; reason?: string };

/** The severities that block a merge. A review that reports any of them cannot approve. */
const BLOCKING: ReadonlySet<Severity> = new Set(['blocker', 'major']);

const text = (description: string) => ({ type: 'string', minLength: 1, description });

export const findingsSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['verdict', 'findings', 'unverified'],
  properties: {
    verdict: {
      type: 'string', enum: VERDICTS,
      description: 'approve only when no blocker or major finding remains; reject when the approach itself must '
        + 'change; fix_first otherwise; not_reviewed when you could not read what judging the change needs.',
    },
    reason: {
      ...text('With not_reviewed only, and then required: why, on one line. It becomes the commit status.'),
      maxLength: STATUS_DESCRIPTION_LIMIT,
      pattern: '^[^\\r\\n]*$',
    },
    unverified: {
      type: 'array',
      items: text('Something judging the change needs that you could not check here, such as captures or a skill.'),
    },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['severity', 'line', ...TEXT_FIELDS],
        properties: {
          severity: { type: 'string', enum: SEVERITIES },
          line: {
            type: 'integer', minimum: 1, description: 'Line number in the pull request head version of the file.',
          },
          ...Object.fromEntries(TEXT_FIELDS.map(field => [field, text(FINDING_TEXT[field])])),
        },
      },
    },
  },
};

/** Where every refusal names the part refused, as a JSON pointer from it. */
const OUTPUT = 'review output';
const ajv = new Ajv();
const isOutput = ajv.compile<Output>(findingsSchema);

/** Every refusal after the schema's: the part refused, and what it must be instead. */
const refuse = (pointer: string, expected: string): never => {
  throw new Error(`${OUTPUT}${pointer} must be ${expected}.`);
};

/** Refuses a finding unless it cites a line of a file in the head. */
function checkCitation(finding: Finding, pointer: string, head: string): void {
  const file = path.resolve(head, finding.path);
  if (path.relative(head, file).startsWith('..')) refuse(`${pointer}/path`, `inside the head, not ${finding.path}`);
  if (!existsSync(file) || !statSync(file).isFile()) {
    refuse(`${pointer}/path`, `a file in the head, not ${finding.path}`);
  }
  const last = physicalLines(readFileSync(file, 'utf8')).length;
  if (finding.line > last) refuse(`${pointer}/line`, `at most ${last}, the last line of ${finding.path}`);
}

function parse(json: string): unknown {
  try {
    return JSON.parse(json);
  } catch {
    return refuse('', 'JSON');
  }
}

/** Reads the reviewer's output, checking each finding against the pull request head at `head`. */
export function readReview(json: string, head: string): Review {
  const output = parse(json);
  if (!isOutput(output)) throw new Error(ajv.errorsText(isOutput.errors, { dataVar: OUTPUT }));
  const { verdict, reason, findings, unverified } = output;
  findings.forEach((finding, index) => checkCitation(finding, `/findings/${index}`, head));
  if (verdict === 'not_reviewed') {
    return reason === undefined ? refuse('/reason', 'given when the verdict is not_reviewed')
      : { verdict, reason, findings, unverified };
  }
  if (reason !== undefined) refuse('/reason', 'left out unless the verdict is not_reviewed');
  const blocking = findings.filter(({ severity }) => BLOCKING.has(severity)).length;
  if ((verdict === 'approve') !== (blocking === 0)) {
    refuse('/verdict', `${blocking ? 'fix_first or reject' : 'approve'} with ${blocking} blocker and major findings`);
  }
  return { verdict, findings, unverified };
}
