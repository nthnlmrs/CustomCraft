import fs from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";
import dotenv from "dotenv";
import { z } from "zod";
import type { RawOrderSpecification } from "@customcraft/shared";
import {
  ORDER_SPECIFICATION_FIELDS,
  RawOrderSpecificationSchema,
  normalizeSpecificationRecord,
} from "@customcraft/shared";
import { loadBackendEnv } from "../apps/api/src/config/env.js";
import { mergeOrderSpecifications } from "../apps/api/src/domain/specification.js";
import { OpenAICompatibleClient } from "../apps/api/src/infrastructure/ai/openai-compatible.client.js";
import type { ExtractionStrategy } from "../apps/api/src/infrastructure/ai/system-prompt.js";
import { extractTurnsWithRegexBaseline } from "./baseline-regex.js";
import type {
  CaseEvaluationRecord,
  EvalDatasetItem,
  ModeEvaluationMetrics,
} from "./metrics.js";
import { EvalDatasetItemSchema, computeEvaluationMetrics } from "./metrics.js";

export type EvalMode =
  "regex-baseline" | "llm-zero-shot" | "llm-few-shot" | "llm-few-shot-repair";

export type DatasetSourceOption = "seed" | "captured" | "all";

interface CliOptions {
  limit?: number;
  modes: EvalMode[];
  datasetSource: DatasetSourceOption;
}

const ALL_MODES: readonly EvalMode[] = [
  "regex-baseline",
  "llm-zero-shot",
  "llm-few-shot",
  "llm-few-shot-repair",
];

function parseCliArgs(argv: readonly string[]): CliOptions {
  let limit: number | undefined;
  let modes: EvalMode[] = [...ALL_MODES];
  let datasetSource: DatasetSourceOption = "seed";

  for (const arg of argv) {
    if (arg.startsWith("--limit=")) {
      const raw = Number.parseInt(arg.slice("--limit=".length), 10);
      if (!Number.isInteger(raw) || raw <= 0) {
        throw new Error(
          `Nilai --limit tidak valid: ${arg}. Gunakan bilangan bulat positif.`
        );
      }
      limit = raw;
    } else if (arg.startsWith("--mode=")) {
      const val = arg.slice("--mode=".length).trim();
      if (val === "all") {
        modes = [...ALL_MODES];
      } else if ((ALL_MODES as readonly string[]).includes(val)) {
        modes = [val as EvalMode];
      } else {
        throw new Error(
          `Nilai --mode tidak valid: ${val}. Pilihan: regex-baseline | llm-zero-shot | llm-few-shot | llm-few-shot-repair | all.`
        );
      }
    } else if (arg.startsWith("--dataset=")) {
      const val = arg.slice("--dataset=".length).trim();
      if (val === "seed" || val === "captured" || val === "all") {
        datasetSource = val;
      } else {
        throw new Error(
          `Nilai --dataset tidak valid: ${val}. Pilihan: seed | captured | all.`
        );
      }
    }
  }

  return { limit, modes, datasetSource };
}

async function readDatasetFile(
  filePath: string,
  allowMissing: boolean
): Promise<EvalDatasetItem[]> {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    const json = JSON.parse(raw) as unknown;
    return z.array(EvalDatasetItemSchema).parse(json);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | undefined)?.code;
    if (allowMissing && code === "ENOENT") {
      return [];
    }
    throw err;
  }
}

async function loadSelectedDataset(
  rootDir: string,
  source: DatasetSourceOption,
  limit?: number
): Promise<EvalDatasetItem[]> {
  const seedPath = path.join(rootDir, "eval", "dataset.json");
  const capturedPath = path.join(rootDir, "eval", "captured-dataset.json");

  let items: EvalDatasetItem[] = [];
  if (source === "seed") {
    items = await readDatasetFile(seedPath, false);
  } else if (source === "captured") {
    items = await readDatasetFile(capturedPath, true);
  } else {
    const [seedItems, capturedItems] = await Promise.all([
      readDatasetFile(seedPath, false),
      readDatasetFile(capturedPath, true),
    ]);
    items = [...seedItems, ...capturedItems];
  }

  if (limit !== undefined) {
    return items.slice(0, limit);
  }
  return items;
}

function strategyForLlmMode(
  mode: Exclude<EvalMode, "regex-baseline">
): ExtractionStrategy {
  if (mode === "llm-zero-shot") {
    return "zero-shot";
  }
  if (mode === "llm-few-shot") {
    return "few-shot";
  }
  return "few-shot-repair";
}

async function evaluateMode(
  mode: EvalMode,
  dataset: readonly EvalDatasetItem[],
  aiClient: OpenAICompatibleClient | null
): Promise<{
  metrics: ModeEvaluationMetrics;
  records: CaseEvaluationRecord[];
}> {
  const records: CaseEvaluationRecord[] = [];

  for (const item of dataset) {
    if (mode === "regex-baseline") {
      const start = performance.now();
      const predicted = extractTurnsWithRegexBaseline(item.turns);
      const latencyMs = Math.round((performance.now() - start) * 100) / 100;

      records.push({
        id: item.id,
        category: item.category,
        expected: item.expectedSpecification,
        predicted,
        firstAttemptValid: true,
        finalValid: true,
        repaired: false,
        latencyMs,
        outOfCatalogFields: item.outOfCatalogFields,
      });
      continue;
    }

    if (!aiClient) {
      throw new Error("Klien AI belum diinisialisasi untuk mode evaluasi LLM.");
    }

    const strategy = strategyForLlmMode(mode);
    let mergedSpec: RawOrderSpecification = {
      quantity: null,
      color: null,
      material: null,
      customizationMethod: null,
      logoPosition: null,
      logoWidthCm: null,
    };

    let allFirstAttemptValid = true;
    let allFinalValid = true;
    let anyRepaired = false;
    let totalLatencyMs = 0;

    for (const turn of item.turns) {
      const turnMeta = await aiClient.extractWithMetadata(turn, strategy);
      totalLatencyMs += turnMeta.latencyMs;

      if (!turnMeta.firstAttemptValid) {
        allFirstAttemptValid = false;
      }
      if (turnMeta.repaired) {
        anyRepaired = true;
      }

      if (turnMeta.specification === null || turnMeta.errorCode !== null) {
        allFinalValid = false;
        break;
      }

      const normalizedIncoming = RawOrderSpecificationSchema.parse(
        normalizeSpecificationRecord(turnMeta.specification)
      );
      mergedSpec = mergeOrderSpecifications(mergedSpec, normalizedIncoming);
    }

    records.push({
      id: item.id,
      category: item.category,
      expected: item.expectedSpecification,
      predicted: allFinalValid ? mergedSpec : null,
      firstAttemptValid: allFirstAttemptValid,
      finalValid: allFinalValid,
      repaired: !allFirstAttemptValid && anyRepaired && allFinalValid,
      latencyMs: Math.round(totalLatencyMs * 100) / 100,
      outOfCatalogFields: item.outOfCatalogFields,
    });
  }

  return {
    metrics: computeEvaluationMetrics(records),
    records,
  };
}

function pct(rate: number): string {
  return `${(rate * 100).toFixed(1)}%`;
}

function renderSummaryMarkdown(params: {
  generatedAt: string;
  datasetSource: DatasetSourceOption;
  totalCases: number;
  modelName: string;
  resultsByMode: Record<string, ModeEvaluationMetrics>;
}): string {
  const lines: string[] = [
    "# Laporan Evaluasi Ekstraksi CustomCraft",
    "",
    `- **Waktu Evaluasi**: ${params.generatedAt}`,
    `- **Sumber Dataset**: \`${params.datasetSource}\` (${params.totalCases} kasus)`,
    `- **Model Konfigurasi**: \`${params.modelName}\``,
    "",
    "## Ringkasan Utama antar Mode",
    "",
    "| Mode | 1st Schema Valid | Final Schema Valid | Repair Recovery | Exact Record Match | False Fill Rate | OOC Rejection | Avg Latency (ms) | P95 Latency (ms) |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
  ];

  for (const [mode, m] of Object.entries(params.resultsByMode)) {
    lines.push(
      `| \`${mode}\` | ${pct(m.firstAttemptSchemaValidityRate)} | ${pct(m.finalSchemaValidityRate)} | ${pct(m.repairRecoveryRate)} | ${pct(m.exactRecordMatchRate)} | ${pct(m.falseFillRate)} | ${pct(m.outOfCatalogRejectionRate)} | ${m.latency.avgMs.toFixed(1)} | ${m.latency.p95Ms.toFixed(1)} |`
    );
  }

  lines.push("", "## Rincian Per-Field (Precision / Recall / F1 / ExactMatch)", "");

  for (const [mode, m] of Object.entries(params.resultsByMode)) {
    lines.push(`### Mode: \`${mode}\``, "");
    lines.push("| Field | Precision | Recall | F1 | ExactMatch |");
    lines.push("| --- | ---: | ---: | ---: | ---: |");
    for (const field of ORDER_SPECIFICATION_FIELDS) {
      const fm = m.perField[field];
      lines.push(
        `| \`${field}\` | ${pct(fm.precision)} | ${pct(fm.recall)} | ${pct(fm.f1)} | ${pct(fm.exactMatch)} |`
      );
    }
    lines.push("");
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

function printTerminalSummaryTable(
  resultsByMode: Record<string, ModeEvaluationMetrics>
): void {
  const rows = Object.entries(resultsByMode).map(([mode, m]) => ({
    Mode: mode,
    Cases: m.totalCases,
    "1stValid": pct(m.firstAttemptSchemaValidityRate),
    FinalValid: pct(m.finalSchemaValidityRate),
    RepairRec: pct(m.repairRecoveryRate),
    ExactMatch: pct(m.exactRecordMatchRate),
    FalseFill: pct(m.falseFillRate),
    OOCReject: pct(m.outOfCatalogRejectionRate),
    "Avg(ms)": m.latency.avgMs,
    "P95(ms)": m.latency.p95Ms,
  }));

  console.table(rows);
}

async function main(): Promise<void> {
  const rootDir = path.resolve(__dirname, "..");
  dotenv.config({ path: path.join(rootDir, "apps", "api", ".env") });
  dotenv.config({ path: path.join(rootDir, ".env") });

  const cli = parseCliArgs(process.argv.slice(2));
  const dataset = await loadSelectedDataset(rootDir, cli.datasetSource, cli.limit);

  if (dataset.length === 0) {
    console.warn(
      `[Eval] Dataset '${cli.datasetSource}' kosong (0 kasus). Tidak ada kasus yang dievaluasi.`
    );
    return;
  }

  const requiresLlm = cli.modes.some((mode) => mode !== "regex-baseline");
  let aiClient: OpenAICompatibleClient | null = null;
  let modelLabel = "n/a (regex-only)";

  if (requiresLlm) {
    const env = loadBackendEnv(process.env);
    modelLabel = env.AI_MODEL;
    aiClient = new OpenAICompatibleClient({
      baseURL: env.AI_BASE_URL,
      apiKey: env.AI_API_KEY,
      model: env.AI_MODEL,
      timeoutMs: env.AI_TIMEOUT_MS,
    });
  }

  console.info(
    `[Eval] Menjalankan evaluasi (${dataset.length} kasus, dataset=${cli.datasetSource}, modes=${cli.modes.join(", ")})...`
  );

  const resultsByMode: Record<string, ModeEvaluationMetrics> = {};
  const casesByMode: Record<string, CaseEvaluationRecord[]> = {};

  for (const mode of cli.modes) {
    console.info(`[Eval] Mode aktif: ${mode}`);
    const evaluated = await evaluateMode(mode, dataset, aiClient);
    resultsByMode[mode] = evaluated.metrics;
    casesByMode[mode] = evaluated.records;
  }

  printTerminalSummaryTable(resultsByMode);

  const generatedAt = new Date().toISOString();
  const resultsDir = path.join(rootDir, "eval", "results");
  await fs.mkdir(resultsDir, { recursive: true });

  const reportPayload = {
    generatedAt,
    datasetSource: cli.datasetSource,
    totalCases: dataset.length,
    model: modelLabel,
    summaryByMode: resultsByMode,
    recordsByMode: casesByMode,
  };

  const summaryMarkdown = renderSummaryMarkdown({
    generatedAt,
    datasetSource: cli.datasetSource,
    totalCases: dataset.length,
    modelName: modelLabel,
    resultsByMode,
  });

  const reportJsonPath = path.join(resultsDir, "latest-report.json");
  const summaryMdPath = path.join(resultsDir, "latest-summary.md");

  await Promise.all([
    fs.writeFile(reportJsonPath, `${JSON.stringify(reportPayload, null, 2)}\n`, "utf8"),
    fs.writeFile(summaryMdPath, summaryMarkdown, "utf8"),
  ]);

  console.info(`[Eval] Laporan disimpan ke:`);
  console.info(`  - ${reportJsonPath}`);
  console.info(`  - ${summaryMdPath}`);
}

main().catch((err) => {
  const safeMsg = err instanceof Error ? err.message : "Eksekusi evaluasi gagal.";
  console.error(`[Eval Error] ${safeMsg}`);
  process.exit(1);
});
